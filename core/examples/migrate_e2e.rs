//! Headless driver for the legacy (`app.galley` → `app.sirius`) data
//! migration, used to acceptance-test the real code path without the
//! GUI.
//!
//! The GUI command (`legacy_migration::run_legacy_migration`) does
//! exactly two extra things on top of this: it resolves the source and
//! target from the platform config dir, and it forwards progress to the
//! webview. Everything else — the row-by-row database import, the file
//! copy, the marker write — is the same `migrate_legacy_data` call.
//!
//! Usage:
//!   cargo run --example migrate_e2e -- <source-dir> <target-dir>
//!
//! `<target-dir>` is the Sirius config dir (`.../app.sirius`); the
//! example creates it, builds the current schema inside it and then
//! migrates. It never touches the real `app.sirius` unless you point it
//! there.

use std::path::PathBuf;

use sqlx::sqlite::SqliteConnectOptions;
use sqlx::SqlitePool;

use galley_core_lib::db::SqliteGalley;
use galley_core_lib::legacy_migration::migrate_legacy_data;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() != 2 {
        eprintln!("usage: migrate_e2e <source-dir> <target-dir>");
        std::process::exit(2);
    }
    let source = PathBuf::from(&args[0]);
    let target = PathBuf::from(&args[1]);

    if !source.join("workbench.db").is_file() {
        eprintln!("source has no workbench.db: {}", source.display());
        std::process::exit(2);
    }
    std::fs::create_dir_all(&target)?;
    let target_db = target.join("workbench.db");

    // A brand-new install: the schema is created by tauri-plugin-sql on
    // first launch, which `apply_all_migrations_for_tests` replays here
    // (same list, same order). A target that already has tables is a
    // second run (the sync case) — replaying the migrations would fail
    // with "table ... already exists", exactly like tauri-plugin-sql
    // would skip already-applied versions.
    let opts = SqliteConnectOptions::new()
        .filename(&target_db)
        .create_if_missing(true);
    let pool = SqlitePool::connect_with(opts).await?;
    let existing: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .fetch_one(&pool)
    .await?;
    if existing == 0 {
        galley_core_lib::apply_all_migrations_for_tests(&pool).await?;
        println!("fresh target: schema created");
    } else {
        println!("existing target: reusing schema ({existing} tables), this is a sync run");
    }

    let galley = SqliteGalley::from_pool(pool.clone());

    let sink = |percent: u32, phase: &str| {
        println!("progress {percent:3}% {phase}");
    };
    let rows = migrate_legacy_data(&galley, &source, &target, Some(&sink)).await?;

    println!("rows imported: {rows}");
    println!("marker: {}", target.join(".adopted-from-galley").is_file());
    Ok(())
}
