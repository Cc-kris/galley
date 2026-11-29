//! TASK-011 — `/review` result storage.
//!
//! The review itself is run by the agent (it reads the diff and writes a
//! JSON payload); this module only owns the store: one `review_runs` row per
//! invocation and one `review_findings` row per issue, so the card in the
//! conversation can be rebuilt from the database on reload and the result
//! never leaks into the message body.
//!
//! Two rules the tests pin down:
//!
//! * **One live run per session.** `start_review_db` refuses with
//!   [`REVIEW_IN_PROGRESS`] while a `running` row exists for that session, so
//!   double-firing `/review` cannot fork two agents on one workspace.
//! * **Stable reading order.** Findings come back ordered by `file_path`,
//!   then `line` (findings without a line sort last), then insertion id, so
//!   the card renders the same list every time it is reopened.

use serde::{Deserialize, Serialize};
use sqlx::Row;

use super::helpers::chrono_now_iso;
use super::SqliteGalley;
use crate::error::{GalleyError, Result};

/// Run status values stored in `review_runs.status`.
pub const REVIEW_RUNNING: &str = "running";
pub const REVIEW_COMPLETED: &str = "completed";
pub const REVIEW_FAILED: &str = "failed";
pub const REVIEW_TIMEOUT: &str = "timeout";
pub const REVIEW_DISMISSED: &str = "dismissed";

/// Error marker for a second concurrent `/review` on one session. Carried as
/// [`GalleyError::InvalidArgs`] so the transport keeps its 5-variant shape;
/// the command layer rewrites the message into an `error: REVIEW_IN_PROGRESS`
/// envelope the GUI can match on.
pub const REVIEW_IN_PROGRESS: &str = "REVIEW_IN_PROGRESS";

/// One issue reported by the agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewFinding {
    pub id: String,
    pub run_id: String,
    pub file_path: String,
    /// `None` when the agent did not give a line — the card then renders no
    /// line button instead of failing.
    pub line: Option<i64>,
    /// `error` / `warn` / `info`.
    pub severity: String,
    pub message: String,
    pub created_at: String,
}

/// A finding as reported by the agent, before it is stored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewFindingInput {
    pub file: String,
    pub line: Option<i64>,
    #[serde(default)]
    pub severity: String,
    pub message: String,
}

/// One review run plus its findings, ready for the card.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRun {
    pub id: String,
    pub session_id: String,
    /// Path the review was limited to; empty means the whole workspace.
    pub scope: String,
    pub status: String,
    pub created_at: String,
    pub finished_at: Option<String>,
    /// Raw agent payload, kept so the card can show it when parsing fails.
    pub summary_json: Option<String>,
    pub findings: Vec<ReviewFinding>,
}

impl ReviewRun {
    /// Distinct files touched by the findings — the `{m}` in the header.
    pub fn file_count(&self) -> usize {
        let mut files: Vec<&str> = self.findings.iter().map(|f| f.file_path.as_str()).collect();
        files.sort_unstable();
        files.dedup();
        files.len()
    }
}

/// Normalises the agent's severity word onto the three the card can paint.
/// Unknown words degrade to `info` rather than dropping the finding.
pub fn normalize_severity(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "error" | "err" | "critical" | "blocker" => "error",
        "warn" | "warning" | "minor" => "warn",
        _ => "info",
    }
    .to_string()
}

/// Sort key matching the SQL ordering, exposed for tests and for callers that
/// assemble a run in memory.
pub fn sort_findings(findings: &mut [ReviewFinding]) {
    findings.sort_by(|a, b| {
        a.file_path
            .cmp(&b.file_path)
            .then(match (a.line, b.line) {
                (Some(x), Some(y)) => x.cmp(&y),
                (Some(_), None) => std::cmp::Ordering::Less,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (None, None) => std::cmp::Ordering::Equal,
            })
            .then(a.id.cmp(&b.id))
    });
}

fn new_review_id(prefix: &str) -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let micros = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros();
    format!("{prefix}_{micros:x}{seq:x}")
}

impl SqliteGalley {
    /// Opens a run for `session_id`. Fails with [`REVIEW_IN_PROGRESS`] when a
    /// run for the same session is still `running`.
    pub(super) async fn start_review_db(
        &self,
        session_id: &str,
        scope: Option<&str>,
    ) -> Result<ReviewRun> {
        let live: Option<String> = sqlx::query_scalar(
            "SELECT id FROM review_runs WHERE session_id = ? AND status = ? LIMIT 1",
        )
        .bind(session_id)
        .bind(REVIEW_RUNNING)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_sqlx_err)?;
        if live.is_some() {
            return Err(GalleyError::InvalidArgs {
                message: REVIEW_IN_PROGRESS.to_string(),
            });
        }

        let id = new_review_id("rev");
        let now = chrono_now_iso();
        let scope = scope.map(str::trim).unwrap_or("").to_string();
        sqlx::query(
            "INSERT INTO review_runs (id, session_id, scope, status, created_at, \
                finished_at, summary_json) VALUES (?, ?, ?, ?, ?, NULL, NULL)",
        )
        .bind(&id)
        .bind(session_id)
        .bind(&scope)
        .bind(REVIEW_RUNNING)
        .bind(&now)
        .execute(&self.pool)
        .await
        .map_err(map_sqlx_err)?;

        Ok(ReviewRun {
            id,
            session_id: session_id.to_string(),
            scope,
            status: REVIEW_RUNNING.to_string(),
            created_at: now,
            finished_at: None,
            summary_json: None,
            findings: Vec::new(),
        })
    }

    /// Stores the agent's verdict for `run_id` and returns the finished run.
    /// An empty `findings` list is a completed run with nothing to show — the
    /// card renders "no issues" for it.
    pub(super) async fn finish_review_db(
        &self,
        run_id: &str,
        summary_json: Option<&str>,
        findings: &[ReviewFindingInput],
    ) -> Result<ReviewRun> {
        let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
        let exists: Option<String> =
            sqlx::query_scalar("SELECT id FROM review_runs WHERE id = ? LIMIT 1")
                .bind(run_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
        if exists.is_none() {
            return Err(GalleyError::NotFound {
                message: format!("review run {run_id} not found"),
            });
        }

        let now = chrono_now_iso();
        // Re-running a review replaces the previous findings wholesale so a
        // stale issue list can never survive a re-review.
        sqlx::query("DELETE FROM review_findings WHERE run_id = ?")
            .bind(run_id)
            .execute(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

        for finding in findings {
            let file = finding.file.trim();
            if file.is_empty() {
                continue;
            }
            let message = finding.message.trim();
            if message.is_empty() {
                continue;
            }
            sqlx::query(
                "INSERT INTO review_findings (id, run_id, file_path, line, severity, \
                    message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(new_review_id("rf"))
            .bind(run_id)
            .bind(file)
            .bind(finding.line)
            .bind(normalize_severity(&finding.severity))
            .bind(message)
            .bind(&now)
            .execute(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
        }

        sqlx::query(
            "UPDATE review_runs SET status = ?, finished_at = ?, summary_json = ? WHERE id = ?",
        )
        .bind(REVIEW_COMPLETED)
        .bind(&now)
        .bind(summary_json)
        .bind(run_id)
        .execute(&mut *tx)
        .await
        .map_err(map_sqlx_err)?;

        tx.commit().await.map_err(map_sqlx_err)?;

        self.get_review_db(run_id)
            .await?
            .ok_or_else(|| GalleyError::NotFound {
                message: format!("review run {run_id} not found"),
            })
    }

    /// One run with its findings in reading order.
    pub(super) async fn get_review_db(&self, run_id: &str) -> Result<Option<ReviewRun>> {
        let row = sqlx::query(
            "SELECT id, session_id, scope, status, created_at, finished_at, summary_json \
             FROM review_runs WHERE id = ? LIMIT 1",
        )
        .bind(run_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_sqlx_err)?;
        let Some(row) = row else { return Ok(None) };

        let mut run = ReviewRun {
            id: row.try_get("id").map_err(map_sqlx_err)?,
            session_id: row.try_get("session_id").map_err(map_sqlx_err)?,
            scope: row.try_get("scope").map_err(map_sqlx_err)?,
            status: row.try_get("status").map_err(map_sqlx_err)?,
            created_at: row.try_get("created_at").map_err(map_sqlx_err)?,
            finished_at: row.try_get("finished_at").map_err(map_sqlx_err)?,
            summary_json: row.try_get("summary_json").map_err(map_sqlx_err)?,
            findings: Vec::new(),
        };
        run.findings = self.review_findings_db(&run.id).await?;
        Ok(Some(run))
    }

    /// Collapses the card. Findings are kept (the run can still be inspected
    /// or re-run) — only the status changes.
    pub(super) async fn dismiss_review_db(&self, run_id: &str) -> Result<ReviewRun> {
        let updated = sqlx::query("UPDATE review_runs SET status = ? WHERE id = ?")
            .bind(REVIEW_DISMISSED)
            .bind(run_id)
            .execute(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
        if updated.rows_affected() == 0 {
            return Err(GalleyError::NotFound {
                message: format!("review run {run_id} not found"),
            });
        }
        self.get_review_db(run_id)
            .await?
            .ok_or_else(|| GalleyError::NotFound {
                message: format!("review run {run_id} not found"),
            })
    }

    async fn review_findings_db(&self, run_id: &str) -> Result<Vec<ReviewFinding>> {
        let rows = sqlx::query(
            "SELECT id, run_id, file_path, line, severity, message, created_at \
             FROM review_findings WHERE run_id = ? \
             ORDER BY file_path ASC, COALESCE(line, 9223372036854775807) ASC, id ASC",
        )
        .bind(run_id)
        .fetch_all(&self.pool)
        .await
        .map_err(map_sqlx_err)?;

        let mut out = Vec::with_capacity(rows.len());
        for row in rows {
            out.push(ReviewFinding {
                id: row.try_get("id").map_err(map_sqlx_err)?,
                run_id: row.try_get("run_id").map_err(map_sqlx_err)?,
                file_path: row.try_get("file_path").map_err(map_sqlx_err)?,
                line: row.try_get("line").map_err(map_sqlx_err)?,
                severity: row.try_get("severity").map_err(map_sqlx_err)?,
                message: row.try_get("message").map_err(map_sqlx_err)?,
                created_at: row.try_get("created_at").map_err(map_sqlx_err)?,
            });
        }
        Ok(out)
    }
}

fn map_sqlx_err(e: sqlx::Error) -> GalleyError {
    GalleyError::DbUnavailable {
        message: e.to_string(),
    }
}
