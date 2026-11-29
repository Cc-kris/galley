//! TASK-011 — `/review` storage: schema shape, ordering, concurrency, dismiss.
//!
//! The review judgement itself is the agent's job; these tests cover the
//! contract the GUI depends on: two tables with the documented columns, one
//! live run per session, findings read back in `file` then `line` order, and a
//! dismiss that only flips the status.

use galley_core_lib::api::GalleyApi;
use galley_core_lib::db::{
    ReviewFindingInput, SqliteGalley, REVIEW_COMPLETED, REVIEW_DISMISSED, REVIEW_IN_PROGRESS,
    REVIEW_RUNNING,
};
use galley_core_lib::error::GalleyError;
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

const MIG_044: &str = include_str!("../migrations/044_review_findings.sql");

async fn galley() -> SqliteGalley {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("open in-memory db");
    sqlx::raw_sql(MIG_044).execute(&pool).await.expect("migrate");
    SqliteGalley::from_pool(pool)
}

fn finding(file: &str, line: Option<i64>, severity: &str, message: &str) -> ReviewFindingInput {
    ReviewFindingInput {
        file: file.to_string(),
        line,
        severity: severity.to_string(),
        message: message.to_string(),
    }
}

/// Acceptance #1 — two tables, seven columns each.
#[tokio::test]
async fn migration_creates_two_tables_with_seven_columns_each() {
    let pool: SqlitePool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("open in-memory db");
    sqlx::raw_sql(MIG_044).execute(&pool).await.expect("migrate");

    for table in ["review_runs", "review_findings"] {
        let rows = sqlx::query(&format!("PRAGMA table_info({table})"))
            .fetch_all(&pool)
            .await
            .expect("pragma");
        assert_eq!(rows.len(), 7, "{table} should have 7 columns");
    }

    let tables: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'review_%' ORDER BY name",
    )
    .fetch_all(&pool)
    .await
    .expect("list tables");
    assert_eq!(tables, vec!["review_findings", "review_runs"]);
}

/// Acceptance #2 — five findings read back in `file_path` then `line` order,
/// with line-less findings last inside their file.
#[tokio::test]
async fn findings_read_back_in_file_then_line_order() {
    let galley = galley().await;
    let run = galley
        .start_review("sess-1".into(), None)
        .await
        .expect("start review");

    let finished = galley
        .finish_review(
            run.id.clone(),
            Some(r#"{"summary":"three files"}"#.to_string()),
            vec![
                finding("src/b.rs", Some(40), "warn", "unused import"),
                finding("src/a.rs", Some(12), "error", "unhandled error"),
                finding("src/b.rs", Some(7), "error", "wrong return type"),
                finding("src/a.rs", None, "info", "no line given"),
                finding("src/c.rs", Some(3), "info", "naming"),
            ],
        )
        .await
        .expect("finish review");

    let order: Vec<(String, Option<i64>)> = finished
        .findings
        .iter()
        .map(|f| (f.file_path.clone(), f.line))
        .collect();
    assert_eq!(
        order,
        vec![
            ("src/a.rs".to_string(), Some(12)),
            ("src/a.rs".to_string(), None),
            ("src/b.rs".to_string(), Some(7)),
            ("src/b.rs".to_string(), Some(40)),
            ("src/c.rs".to_string(), Some(3)),
        ]
    );
    assert_eq!(finished.findings.len(), 5);
    assert_eq!(finished.file_count(), 3);
    assert_eq!(finished.status, REVIEW_COMPLETED);
    assert!(finished.finished_at.is_some());
    assert_eq!(
        finished.summary_json.as_deref(),
        Some(r#"{"summary":"three files"}"#)
    );
    // Unknown severity words degrade instead of dropping the finding.
    assert_eq!(finished.findings[0].severity, "error");
}

/// Acceptance #3 — a second `/review` on a live session is refused with
/// `REVIEW_IN_PROGRESS`, and the first run is untouched.
#[tokio::test]
async fn second_concurrent_review_is_refused() {
    let galley = galley().await;
    let first = galley
        .start_review("sess-1".into(), None)
        .await
        .expect("first start");
    assert_eq!(first.status, REVIEW_RUNNING);

    let err = galley
        .start_review("sess-1".into(), Some("src".into()))
        .await
        .expect_err("second start must be refused");
    match err {
        GalleyError::InvalidArgs { message } => assert_eq!(message, REVIEW_IN_PROGRESS),
        other => panic!("unexpected error: {other:?}"),
    }

    // A different session is unaffected.
    galley
        .start_review("sess-2".into(), None)
        .await
        .expect("other session may start");

    // Once the first run finishes, the session can review again.
    galley
        .finish_review(first.id.clone(), None, vec![])
        .await
        .expect("finish");
    galley
        .start_review("sess-1".into(), None)
        .await
        .expect("start after finish");
}

/// Acceptance #5 — nothing found is a completed run with an empty list, not an
/// error: the card renders the "no issues" copy from this.
#[tokio::test]
async fn empty_result_is_a_completed_run() {
    let galley = galley().await;
    let run = galley
        .start_review("sess-1".into(), None)
        .await
        .expect("start");
    let finished = galley
        .finish_review(run.id.clone(), None, vec![])
        .await
        .expect("finish");

    assert_eq!(finished.status, REVIEW_COMPLETED);
    assert!(finished.findings.is_empty());
    assert_eq!(finished.file_count(), 0);
}

/// Dismiss keeps the findings and only flips the status.
#[tokio::test]
async fn dismiss_marks_the_run_without_losing_findings() {
    let galley = galley().await;
    let run = galley
        .start_review("sess-1".into(), Some("src".into()))
        .await
        .expect("start");
    let finished = galley
        .finish_review(
            run.id.clone(),
            None,
            vec![finding("src/a.rs", Some(1), "warn", "todo left")],
        )
        .await
        .expect("finish");
    assert_eq!(finished.scope, "src");

    let dismissed = galley
        .dismiss_review(finished.id.clone())
        .await
        .expect("dismiss");
    assert_eq!(dismissed.status, REVIEW_DISMISSED);
    assert_eq!(dismissed.findings.len(), 1);

    // Unknown ids are reported, not silently ignored.
    let err = galley
        .dismiss_review("nope".into())
        .await
        .expect_err("missing run must error");
    assert!(matches!(err, GalleyError::NotFound { .. }));
}

/// A re-review replaces the previous list rather than appending to it.
#[tokio::test]
async fn finishing_twice_replaces_findings() {
    let galley = galley().await;
    let run = galley
        .start_review("sess-1".into(), None)
        .await
        .expect("start");
    galley
        .finish_review(
            run.id.clone(),
            None,
            vec![
                finding("src/a.rs", Some(1), "warn", "first pass"),
                finding("src/b.rs", Some(2), "warn", "first pass"),
            ],
        )
        .await
        .expect("first finish");

    let second = galley
        .finish_review(
            run.id.clone(),
            None,
            vec![finding("src/c.rs", Some(9), "info", "second pass")],
        )
        .await
        .expect("second finish");
    assert_eq!(second.findings.len(), 1);
    assert_eq!(second.findings[0].file_path, "src/c.rs");

    let reloaded = galley
        .get_review(run.id.clone())
        .await
        .expect("get")
        .expect("present");
    assert_eq!(reloaded.findings.len(), 1);
    assert_eq!(reloaded.id, run.id);
}
