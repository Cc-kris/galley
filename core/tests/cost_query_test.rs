//! TASK-004 — `get_session_cost` against a hand-computed fixture.
//!
//! 18 assistant turns over 3 models, two of them unpriced (no price row), so
//! one test pins every number the card asserts:
//!
//! | model             | rounds | tokens/turn | cost/turn |
//! |-------------------|--------|-------------|-----------|
//! | claude-sonnet-4-5 | 12     | 1100        | 500       |
//! | gpt-5             | 4      | 5000        | 400       |
//! | mystery-1         | 2      | 2000        | NULL      |
//!
//! totals: tokens 37 200, cost 7 600, unpriced 2, rounds 18.

use galley_core_lib::api::GalleyApi;
use galley_core_lib::db::SqliteGalley;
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
        .expect("open in-memory sqlite");
    for sql in [MIG_001, MIG_028, MIG_043] {
        sqlx::raw_sql(sql).execute(&pool).await.expect("apply migration");
    }
    let now = "2026-01-01T00:00:00Z";
    sqlx::query(
        "INSERT INTO sessions (id, title, status, last_activity_at, created_at, updated_at)
         VALUES (?, ?, 'idle', ?, ?, ?)",
    )
    .bind("s_cost")
    .bind("cost fixture")
    .bind(now)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .expect("seed session");
    pool
}

async fn insert_turn(
    pool: &SqlitePool,
    seq: i64,
    model: Option<&str>,
    input: i64,
    output: i64,
    cost: Option<i64>,
) {
    let telemetry = format!(r#"{{"inputTokens":{input},"outputTokens":{output}}}"#);
    sqlx::query(
        "INSERT INTO messages
           (id, session_id, turn_index, sequence, role, content, created_at,
            telemetry_json, model_id, cost_micros)
         VALUES (?, 's_cost', 1, ?, 'assistant', 'x', '2026-01-01T00:00:00Z', ?, ?, ?)",
    )
    .bind(format!("m{seq}"))
    .bind(seq)
    .bind(telemetry)
    .bind(model)
    .bind(cost)
    .execute(pool)
    .await
    .expect("insert message");
}

async fn seed_fixture(pool: &SqlitePool) {
    let mut seq = 0;
    for _ in 0..12 {
        insert_turn(pool, seq, Some("claude-sonnet-4-5"), 1000, 100, Some(500)).await;
        seq += 1;
    }
    for _ in 0..4 {
        insert_turn(pool, seq, Some("gpt-5"), 5000, 0, Some(400)).await;
        seq += 1;
    }
    for _ in 0..2 {
        insert_turn(pool, seq, Some("mystery-1"), 2000, 0, None).await;
        seq += 1;
    }
}

fn galley_with(pool: SqlitePool) -> SqliteGalley {
    SqliteGalley::from_pool(pool)
}

#[tokio::test]
async fn totals_match_hand_computation() {
    let pool = pool().await;
    seed_fixture(&pool).await;
    let detail = galley_with(pool)
        .get_session_cost("s_cost".into())
        .await
        .expect("query ok")
        .expect("session exists");

    assert_eq!(detail.rounds, 18);
    assert_eq!(detail.total_tokens, 37_200);
    assert_eq!(detail.total_cost_micros, 7_600);
    assert_eq!(detail.unpriced_rounds, 2);
}

#[tokio::test]
async fn per_model_split_is_sorted_by_cost_desc() {
    let pool = pool().await;
    seed_fixture(&pool).await;
    let detail = galley_with(pool)
        .get_session_cost("s_cost".into())
        .await
        .unwrap()
        .unwrap();

    let ids: Vec<&str> = detail.by_model.iter().map(|s| s.model_id.as_str()).collect();
    assert_eq!(ids, vec!["claude-sonnet-4-5", "gpt-5", "mystery-1"]);
    assert_eq!(detail.by_model[0].rounds, 12);
    assert_eq!(detail.by_model[0].tokens, 13_200);
    assert_eq!(detail.by_model[1].tokens, 20_000);
    // Unpriced slice still reports its tokens, with zero cost.
    assert_eq!(detail.by_model[2].cost_micros, 0);
    assert_eq!(detail.by_model[2].rounds, 2);
}

#[tokio::test]
async fn missing_session_is_none_and_empty_session_is_zeroed() {
    let pool = pool().await;
    let galley = galley_with(pool);

    // No such session → None (not a zeroed struct).
    assert!(galley.get_session_cost("nope".into()).await.unwrap().is_none());

    // `s_cost` exists but has no assistant turns yet → Some(zeroed).
    let detail = galley
        .get_session_cost("s_cost".into())
        .await
        .unwrap()
        .expect("session exists");
    assert_eq!(detail.rounds, 0);
    assert!(detail.by_model.is_empty());
    assert_eq!(detail.total_cost_micros, 0);
    assert_eq!(detail.total_tokens, 0);
    assert!(galley_core_lib::db::is_session_cost_empty(&detail));
}
