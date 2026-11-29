//! TASK-001 — migration 043 (`043_cost_model_pricing.sql`) behaviour.
//!
//! Runs against a fresh in-memory pool, exactly like `db_test.rs`: apply
//! `001_init.sql`, seed a row so the migration has something to preserve, then
//! apply `043`. The migration must be additive — no existing row is lost, the
//! three new `messages` columns come up NULL — and it must create
//! `model_prices` with its seven columns plus the lookup index.

use sqlx::sqlite::SqlitePoolOptions;
use sqlx::{Row, SqlitePool};

const MIG_001: &str = include_str!("../migrations/001_init.sql");
const MIG_043: &str = include_str!("../migrations/043_cost_model_pricing.sql");

async fn pool() -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("open in-memory sqlite")
}

async fn exec(pool: &SqlitePool, sql: &str) {
    sqlx::raw_sql(sql).execute(pool).await.expect("run sql");
}

async fn columns(pool: &SqlitePool, table: &str) -> Vec<String> {
    let rows = sqlx::query(&format!("PRAGMA table_info({table})"))
        .fetch_all(pool)
        .await
        .expect("pragma table_info");
    rows.iter()
        .map(|r| r.get::<String, _>("name"))
        .collect::<Vec<_>>()
}

async fn seed_session_and_message(pool: &SqlitePool) {
    sqlx::query(
        "INSERT INTO sessions (id, title, status, cwd, created_at, updated_at, last_activity_at)
         VALUES ('s1', 'seed', 'idle', '/tmp', '2026-01-01', '2026-01-01', '2026-01-01')",
    )
    .execute(pool)
    .await
    .expect("seed session");
    sqlx::query(
        "INSERT INTO messages (id, session_id, turn_index, sequence, role, content, created_at)
         VALUES ('m1', 's1', 0, 1, 'assistant', 'hello', '2026-01-01')",
    )
    .execute(pool)
    .await
    .expect("seed message");
}

#[tokio::test]
async fn adds_cost_columns_without_touching_existing_rows() {
    let pool = pool().await;
    exec(&pool, MIG_001).await;
    seed_session_and_message(&pool).await;

    let before: i64 = sqlx::query("SELECT COUNT(*) AS c FROM messages")
        .fetch_one(&pool)
        .await
        .expect("count before")
        .get("c");
    assert_eq!(before, 1);

    exec(&pool, MIG_043).await;

    let cols = columns(&pool, "messages").await;
    for want in ["model_id", "cost_micros", "price_snapshot"] {
        assert!(cols.iter().any(|c| c == want), "messages missing {want}: {cols:?}");
    }

    let after: i64 = sqlx::query("SELECT COUNT(*) AS c FROM messages")
        .fetch_one(&pool)
        .await
        .expect("count after")
        .get("c");
    assert_eq!(after, before, "migration must not drop rows");

    let row = sqlx::query("SELECT model_id, cost_micros, price_snapshot FROM messages WHERE id = 'm1'")
        .fetch_one(&pool)
        .await
        .expect("select backfilled row");
    let model_id: Option<String> = row.get("model_id");
    let cost_micros: Option<i64> = row.get("cost_micros");
    let snapshot: Option<String> = row.get("price_snapshot");
    assert!(model_id.is_none(), "backfill must leave model_id NULL");
    assert!(cost_micros.is_none(), "backfill must leave cost NULL, not 0");
    assert!(snapshot.is_none(), "backfill must leave snapshot NULL");
}

#[tokio::test]
async fn creates_model_prices_with_seven_columns() {
    let pool = pool().await;
    exec(&pool, MIG_001).await;
    exec(&pool, MIG_043).await;

    let cols = columns(&pool, "model_prices").await;
    let expected = [
        "pattern",
        "input_per_mtok",
        "output_per_mtok",
        "cached_input_per_mtok",
        "currency",
        "source",
        "updated_at",
    ];
    assert_eq!(cols.len(), expected.len(), "unexpected column set: {cols:?}");
    for want in expected {
        assert!(cols.iter().any(|c| c == want), "model_prices missing {want}");
    }
}

#[tokio::test]
async fn pattern_is_primary_key_and_lookup_index_exists() {
    let pool = pool().await;
    exec(&pool, MIG_001).await;
    exec(&pool, MIG_043).await;

    sqlx::query(
        "INSERT INTO model_prices
           (pattern, input_per_mtok, output_per_mtok, cached_input_per_mtok, currency, source, updated_at)
         VALUES ('claude-sonnet-4-*', 3.0, 15.0, 0.3, 'USD', 'builtin', '2026-01-01')",
    )
    .execute(&pool)
    .await
    .expect("insert price row");

    // Same pattern twice must conflict on the primary key, proving the
    // upsert target the price writer relies on.
    let dup = sqlx::query(
        "INSERT INTO model_prices
           (pattern, input_per_mtok, output_per_mtok, currency, source, updated_at)
         VALUES ('claude-sonnet-4-*', 1.0, 1.0, 'USD', 'user', '2026-01-01')",
    )
    .execute(&pool)
    .await;
    assert!(dup.is_err(), "pattern must be unique (primary key)");

    // The two indexes 043 declares live on `messages` (attribution lookup and
    // per-session cost rollup), so check them where they are.
    let indexes: Vec<String> = sqlx::query("PRAGMA index_list(messages)")
        .fetch_all(&pool)
        .await
        .expect("index_list")
        .iter()
        .map(|r| r.get::<String, _>("name"))
        .collect();
    for want in ["idx_messages_model", "idx_messages_cost"] {
        assert!(indexes.iter().any(|n| n == want), "missing {want} in {indexes:?}");
    }
}
