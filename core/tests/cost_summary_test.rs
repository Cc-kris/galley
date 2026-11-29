//! TASK-005 — `query_cost_summary` rollups.
//!
//! Fixture (all `assistant`, all inside 2026-03):
//!
//! | day        | model  | project | tokens | cost_micros |
//! |------------|--------|---------|--------|-------------|
//! | 2026-03-01 | alpha  | P1      | 1000   | 100         |
//! | 2026-03-01 | beta   | P1      | 2000   | 200         |
//! | 2026-03-02 | alpha  | (none)  | 3000   | 300         |
//! | 2026-03-02 | gamma  | P2      | 4000   | NULL        |
//!
//! `gamma` has no price row, so it is the unpriced turn in every view.

use galley_core_lib::api::GalleyApi;
use galley_core_lib::db::{CostGroupBy, SqliteGalley, UNASSIGNED_PROJECT};
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

const MIG_001: &str = include_str!("../migrations/001_init.sql");
const MIG_028: &str = include_str!("../migrations/028_message_telemetry.sql");
const MIG_043: &str = include_str!("../migrations/043_cost_model_pricing.sql");

async fn pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("open in-memory db");
    for sql in [MIG_001, MIG_028, MIG_043] {
        sqlx::raw_sql(sql).execute(&pool).await.expect("migrate");
    }
    // Two projects: P1 exists, P2 is referenced by a session but we insert it
    // too (the FK-less schema allows either way; this keeps 未归属 unambiguous).
    for (id, name) in [("p1", "Project One"), ("p2", "Project Two")] {
        sqlx::query(
            "INSERT INTO projects (id, name, last_activity_at, created_at, updated_at) \
             VALUES (?, ?, '2026-03-02T00:00:00Z', '2026-03-01T00:00:00Z', '2026-03-02T00:00:00Z')",
        )
        .bind(id)
        .bind(name)
        .execute(&pool)
        .await
        .expect("seed project");
    }
    for (id, project) in [("s1", Some("p1")), ("s2", Some("p1")), ("s3", None), ("s4", Some("p2"))] {
        sqlx::query(
            "INSERT INTO sessions (id, project_id, title, status, cwd, last_activity_at, created_at, updated_at) \
             VALUES (?, ?, 't', 'idle', '/tmp', '2026-03-02T00:00:00Z', '2026-03-01T00:00:00Z', '2026-03-02T00:00:00Z')",
        )
        .bind(id)
        .bind(project)
        .execute(&pool)
        .await
        .expect("seed session");
    }

    struct Row<'a> {
        id: &'a str,
        session: &'a str,
        day: &'a str,
        model: &'a str,
        tokens: i64,
        cost: Option<i64>,
    }
    let rows = [
        Row { id: "m1", session: "s1", day: "2026-03-01", model: "alpha", tokens: 1000, cost: Some(100) },
        Row { id: "m2", session: "s2", day: "2026-03-01", model: "beta", tokens: 2000, cost: Some(200) },
        Row { id: "m3", session: "s3", day: "2026-03-02", model: "alpha", tokens: 3000, cost: Some(300) },
        Row { id: "m4", session: "s4", day: "2026-03-02", model: "gamma", tokens: 4000, cost: None },
    ];
    for (i, r) in rows.iter().enumerate() {
        sqlx::query(
            "INSERT INTO messages (id, session_id, turn_index, sequence, role, content, model_id, cost_micros, telemetry_json, created_at) \
             VALUES (?, ?, 0, ?, 'assistant', 'x', ?, ?, ?, ?)",
        )
        .bind(r.id)
        .bind(r.session)
        .bind(i as i64)
        .bind(r.model)
        .bind(r.cost)
        .bind(format!(
            "{{\"inputTokens\":{},\"outputTokens\":0}}",
            r.tokens
        ))
        .bind(format!("{}T10:00:00Z", r.day))
        .execute(&pool)
        .await
        .expect("seed message");
    }
    pool
}

async fn galley() -> SqliteGalley {
    SqliteGalley::from_pool(pool().await)
}

#[tokio::test]
async fn by_day_sorts_ascending_and_totals_add_up() {
    let g = galley().await;
    let s = g
        .query_cost_summary(
            CostGroupBy::Day,
            "2026-03-01".into(),
            "2026-03-02".into(),
        )
        .await
        .expect("summary");

    let keys: Vec<&str> = s.buckets.iter().map(|b| b.key.as_str()).collect();
    assert_eq!(keys, vec!["2026-03-01", "2026-03-02"], "day ascending");

    assert_eq!(s.buckets[0].tokens, 3000);
    assert_eq!(s.buckets[0].cost_micros, 300);
    assert_eq!(s.buckets[1].tokens, 7000);
    assert_eq!(s.buckets[1].cost_micros, 300);

    assert_eq!(s.total.tokens, 10_000);
    assert_eq!(s.total.cost_micros, 600, "NULL cost contributes nothing");
    assert_eq!(s.total.sessions, 4);
    assert_eq!(s.total.unpriced_rounds, 1);
}

#[tokio::test]
async fn by_model_sorts_cost_desc_and_warns_on_unpriced() {
    let g = galley().await;
    let s = g
        .query_cost_summary(CostGroupBy::Model, "2026-03-01".into(), "2026-03-31".into())
        .await
        .expect("summary");

    let keys: Vec<&str> = s.buckets.iter().map(|b| b.key.as_str()).collect();
    assert_eq!(keys, vec!["alpha", "beta", "gamma"], "cost desc, ties by key");

    let alpha = &s.buckets[0];
    assert_eq!((alpha.tokens, alpha.cost_micros, alpha.sessions), (4000, 400, 2));
    assert_eq!(alpha.unpriced_rounds, 0);

    let gamma = &s.buckets[2];
    assert_eq!(gamma.cost_micros, 0);
    assert_eq!(gamma.unpriced_rounds, 1, "unpriced turn counted, not costed");
}

#[tokio::test]
async fn by_project_buckets_missing_project_as_unassigned() {
    let g = galley().await;
    let s = g
        .query_cost_summary(CostGroupBy::Project, "2026-03-01".into(), "2026-03-31".into())
        .await
        .expect("summary");

    let keys: Vec<&str> = s.buckets.iter().map(|b| b.key.as_str()).collect();
    // Project One and 未归属 both cost 300; the tie breaks on key ascending,
    // and "未归属" (U+672A...) sorts after ASCII, so it lands second.
    assert_eq!(
        keys,
        vec!["Project One", UNASSIGNED_PROJECT, "Project Two"],
        "project buckets by cost desc, tie on key asc"
    );
    assert_eq!(s.buckets[0].cost_micros, 300);
    assert_eq!(s.buckets[1].cost_micros, 300);
    assert_eq!(s.buckets[2].cost_micros, 0, "gamma is unpriced");
    assert_eq!(s.buckets[2].unpriced_rounds, 1, "gamma (Project Two) is the unpriced turn");
    assert_eq!(s.buckets[1].unpriced_rounds, 0);
}

#[tokio::test]
async fn empty_window_returns_zero_buckets_not_error() {
    let g = galley().await;
    let s = g
        .query_cost_summary(CostGroupBy::Day, "2026-01-01".into(), "2026-01-02".into())
        .await
        .expect("summary");
    assert!(s.buckets.is_empty());
    assert_eq!(s.total.tokens, 0);
    assert_eq!(s.total.cost_micros, 0);
    assert_eq!(s.total.sessions, 0);
    assert_eq!(s.total.unpriced_rounds, 0);
}

#[tokio::test]
async fn invalid_ranges_are_rejected() {
    let g = galley().await;
    // inverted
    let err = g
        .query_cost_summary(CostGroupBy::Day, "2026-03-05".into(), "2026-03-01".into())
        .await
        .expect_err("inverted range must fail");
    assert!(err.to_string().contains("COST_RANGE_INVALID"), "{err}");

    // longer than a year
    let err = g
        .query_cost_summary(CostGroupBy::Day, "2025-01-01".into(), "2026-03-01".into())
        .await
        .expect_err("oversized range must fail");
    assert!(err.to_string().contains("COST_RANGE_TOO_LONG"), "{err}");

    // unparseable
    let err = g
        .query_cost_summary(CostGroupBy::Day, "2026-3-1".into(), "2026-03-02".into())
        .await
        .expect_err("bad format must fail");
    assert!(err.to_string().contains("COST_RANGE_INVALID"), "{err}");
}
