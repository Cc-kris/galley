//! TASK-004 — per-session cost detail, straight out of SQL.
//!
//! Two facts drive this module's shape:
//!
//! * token counts live in `messages.telemetry_json` (`inputTokens` /
//!   `outputTokens`, camelCase because [`MessageTelemetry`] is serialised
//!   with `rename_all = "camelCase"`), not in dedicated columns;
//! * prices land in `messages.cost_micros` (TASK-003), `NULL` when the model
//!   had no price row — that `NULL` is the only "unpriced" signal.
//!
//! So aggregation happens in SQLite (`json_extract` + `GROUP BY model_id`) and
//! never by pulling every message into Rust, which the card forbids. The only
//! Rust-side work is ordering the already-small grouped result.

use super::*;
use serde::{Deserialize, Serialize};
use sqlx::Row;

/// One model's slice of a session's spend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCostSlice {
    pub model_id: String,
    pub tokens: i64,
    pub cost_micros: i64,
    pub rounds: i64,
}

/// Everything the right-rail cost card needs for one session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionCostDetail {
    pub session_id: String,
    /// input + output over every priced-or-priced-attempted turn. Cached input
    /// is already inside `inputTokens`, so it is not added again.
    pub total_tokens: i64,
    /// Sum of `cost_micros`; `NULL` rows contribute nothing.
    pub total_cost_micros: i64,
    /// Turns that had a model but no price row.
    pub unpriced_rounds: i64,
    /// Assistant turns that carried a model id (the statisticable ones).
    pub rounds: i64,
    pub by_model: Vec<ModelCostSlice>,
}

/// Stable ordering the card asks for: cost descending, then model id
/// ascending. Kept as a pure function so the assertion is about *this*
/// ordering and not about SQLite's incidental row order.
pub fn sort_slices(slices: &mut [ModelCostSlice]) {
    slices.sort_by(|a, b| {
        b.cost_micros
            .cmp(&a.cost_micros)
            .then_with(|| a.model_id.cmp(&b.model_id))
    });
}

/// A session with no statisticable turns still answers with a zeroed struct
/// (not `None`) — `None` is reserved for "no such session".
pub fn is_session_cost_empty(detail: &SessionCostDetail) -> bool {
    detail.rounds == 0 && detail.by_model.is_empty()
}

impl SqliteGalley {
    pub(super) async fn session_cost_detail_db(
        &self,
        session_id: &str,
    ) -> Result<Option<SessionCostDetail>> {
        let exists: Option<i64> = sqlx::query_scalar("SELECT 1 FROM sessions WHERE id = ?")
            .bind(session_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
        if exists.is_none() {
            return Ok(None);
        }

        // One round-trip for the totals, one for the per-model split.
        const TOKENS: &str = "COALESCE(json_extract(telemetry_json, '$.inputTokens'), 0) \
                              + COALESCE(json_extract(telemetry_json, '$.outputTokens'), 0)";
        let totals_sql = format!(
            "SELECT COUNT(*) AS rounds, \
                    COALESCE(SUM(CASE WHEN cost_micros IS NULL THEN 1 ELSE 0 END), 0) AS unpriced, \
                    COALESCE(SUM(cost_micros), 0) AS cost, \
                    COALESCE(SUM({TOKENS}), 0) AS tokens \
             FROM messages \
             WHERE session_id = ? AND role = 'assistant' AND model_id IS NOT NULL"
        );
        let totals = sqlx::query(&totals_sql)
            .bind(session_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
        let rounds: i64 = totals.try_get("rounds").unwrap_or(0);
        let unpriced_rounds: i64 = totals.try_get("unpriced").unwrap_or(0);
        let total_cost_micros: i64 = totals.try_get("cost").unwrap_or(0);
        let total_tokens: i64 = totals.try_get("tokens").unwrap_or(0);

        let by_model_sql = format!(
            "SELECT model_id, \
                    COALESCE(SUM({TOKENS}), 0) AS tokens, \
                    COALESCE(SUM(cost_micros), 0) AS cost, \
                    COUNT(*) AS rounds \
             FROM messages \
             WHERE session_id = ? AND role = 'assistant' AND model_id IS NOT NULL \
             GROUP BY model_id"
        );
        let mut by_model: Vec<ModelCostSlice> = sqlx::query(&by_model_sql)
            .bind(session_id)
            .fetch_all(&self.pool)
            .await
            .map_err(map_sqlx_err)?
            .iter()
            .map(|r| ModelCostSlice {
                model_id: r.try_get::<String, _>("model_id").unwrap_or_default(),
                tokens: r.try_get("tokens").unwrap_or(0),
                cost_micros: r.try_get("cost").unwrap_or(0),
                rounds: r.try_get("rounds").unwrap_or(0),
            })
            .collect();
        sort_slices(&mut by_model);

        Ok(Some(SessionCostDetail {
            session_id: session_id.to_string(),
            total_tokens,
            total_cost_micros,
            unpriced_rounds,
            rounds,
            by_model,
        }))
    }
}
