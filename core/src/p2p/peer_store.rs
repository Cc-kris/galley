//! Peer persistence (migration 045) + runtime reachability (card 细项 1, §1.5).
//!
//! The table has exactly the seven columns the card fixes. Reachability is
//! deliberately **not** a column: "心跳失败 3 次标记 offline（不删除记录）" is
//! process state, so it lives in a side map keyed by `device_id` and is merged
//! into [`Peer::status`] on read. That keeps the schema stable (no migration
//! churn) and makes `p2p_stop` trivially correct — the rows stay readable.

use std::collections::HashMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};

use super::{PeerStatus, P2pError, P2pErrorCode, Result, HEARTBEAT_MAX_FAILURES};

/// Migration SQL, applied by the test harness and by
/// `db_migrations::MIGRATIONS` in the app.
pub const MIGRATION_SQL: &str = include_str!("../../migrations/045_p2p_peers.sql");

/// One peer row. `status` is runtime-only (see module docs) and is always
/// `offline` for a row nobody has linked to in this process.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Peer {
    pub id: String,
    pub device_id: String,
    pub display_name: String,
    pub addr: String,
    /// ISO-8601 UTC; `None` until the first successful handshake.
    pub last_seen_at: Option<String>,
    pub trusted: bool,
    pub created_at: String,
    pub status: PeerStatus,
}

/// What a handshake tells us about the other machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeerUpsert {
    pub device_id: String,
    pub display_name: String,
    pub addr: String,
    pub last_seen_at: Option<String>,
    pub trusted: bool,
}

#[derive(Debug, Clone, Copy)]
struct LinkState {
    status: PeerStatus,
    failures: u32,
}

/// Owning handle for the peer table. `Clone` is not needed: the Tauri state
/// holds one and the pool inside is already `Arc`-shared.
pub struct PeerStore {
    pool: SqlitePool,
    links: Mutex<HashMap<String, LinkState>>,
}

impl PeerStore {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool, links: Mutex::new(HashMap::new()) }
    }

    /// Apply migration 045. Idempotent (`IF NOT EXISTS`), so both the app's
    /// migration runner and tests can call it.
    pub async fn migrate(&self) -> Result<()> {
        sqlx::raw_sql(MIGRATION_SQL)
            .execute(&self.pool)
            .await
            .map_err(|err| {
                P2pError::new(P2pErrorCode::PeerUnreachable, "cannot apply p2p migration")
                    .with_detail(err.to_string())
            })?;
        Ok(())
    }

    /// Insert-or-update by `device_id` (§1.5: 同一 device_id 重复加入 → 更新
    /// addr 与 last_seen，不产生重复行).
    pub async fn upsert(&self, peer: &PeerUpsert) -> Result<Peer> {
        let id = new_row_id();
        let created_at = now_iso();
        sqlx::query(
            "INSERT INTO p2p_peers (id, device_id, display_name, addr, last_seen_at, trusted, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(device_id) DO UPDATE SET
                 display_name = excluded.display_name,
                 addr = excluded.addr,
                 last_seen_at = COALESCE(excluded.last_seen_at, p2p_peers.last_seen_at),
                 trusted = MAX(p2p_peers.trusted, excluded.trusted)",
        )
        .bind(&id)
        .bind(&peer.device_id)
        .bind(&peer.display_name)
        .bind(&peer.addr)
        .bind(&peer.last_seen_at)
        .bind(i64::from(peer.trusted))
        .bind(&created_at)
        .execute(&self.pool)
        .await
        .map_err(db_err)?;

        let stored = self.get(&peer.device_id).await?.ok_or_else(|| {
            P2pError::new(P2pErrorCode::PeerUnreachable, "peer vanished after upsert")
        })?;
        self.mark_online(&stored.device_id);
        Ok(stored)
    }

    pub async fn get(&self, device_id: &str) -> Result<Option<Peer>> {
        let row = sqlx::query(
            "SELECT id, device_id, display_name, addr, last_seen_at, trusted, created_at
             FROM p2p_peers WHERE device_id = ?1",
        )
        .bind(device_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(row.map(|row| self.hydrate(row)))
    }

    /// Every known peer, most recently seen first (§1.3 5 — the panel sorts).
    pub async fn list(&self) -> Result<Vec<Peer>> {
        let rows = sqlx::query(
            "SELECT id, device_id, display_name, addr, last_seen_at, trusted, created_at
             FROM p2p_peers
             ORDER BY COALESCE(last_seen_at, created_at) DESC, device_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(rows.into_iter().map(|row| self.hydrate(row)).collect())
    }

    /// Remove a peer row and its runtime state. Returns whether a row existed.
    pub async fn forget(&self, device_id: &str) -> Result<bool> {
        let done = sqlx::query("DELETE FROM p2p_peers WHERE device_id = ?1")
            .bind(device_id)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        if let Ok(mut links) = self.links.lock() {
            links.remove(device_id);
        }
        Ok(done.rows_affected() > 0)
    }

    /// Runtime-only status flip; the row itself is untouched (§1.5).
    pub fn mark_online(&self, device_id: &str) {
        self.set_link(device_id, LinkState { status: PeerStatus::Online, failures: 0 });
    }

    pub fn mark_offline(&self, device_id: &str) {
        let failures = self
            .links
            .lock()
            .ok()
            .and_then(|links| links.get(device_id).map(|link| link.failures))
            .unwrap_or(0);
        self.set_link(device_id, LinkState { status: PeerStatus::Offline, failures });
    }

    /// One heartbeat outcome. A success resets the miss counter; the third
    /// consecutive miss flips the peer to `offline` (card 验收 #8). Returns
    /// the status after applying the result.
    pub fn record_heartbeat(&self, device_id: &str, ok: bool) -> PeerStatus {
        let next = {
            let mut links = match self.links.lock() {
                Ok(links) => links,
                Err(poisoned) => poisoned.into_inner(),
            };
            let entry = links
                .entry(device_id.to_string())
                .or_insert(LinkState { status: PeerStatus::Offline, failures: 0 });
            if ok {
                entry.failures = 0;
                entry.status = PeerStatus::Online;
            } else {
                entry.failures = entry.failures.saturating_add(1);
                if entry.failures >= HEARTBEAT_MAX_FAILURES {
                    entry.status = PeerStatus::Offline;
                }
            }
            entry.status
        };
        next
    }

    pub fn status_of(&self, device_id: &str) -> PeerStatus {
        self.links
            .lock()
            .ok()
            .and_then(|links| links.get(device_id).map(|link| link.status))
            .unwrap_or(PeerStatus::Offline)
    }

    fn set_link(&self, device_id: &str, state: LinkState) {
        match self.links.lock() {
            Ok(mut links) => {
                links.insert(device_id.to_string(), state);
            }
            Err(poisoned) => {
                poisoned.into_inner().insert(device_id.to_string(), state);
            }
        }
    }

    fn hydrate(&self, row: sqlx::sqlite::SqliteRow) -> Peer {
        let device_id: String = row.get("device_id");
        let status = self.status_of(&device_id);
        Peer {
            id: row.get("id"),
            device_id,
            display_name: row.get("display_name"),
            addr: row.get("addr"),
            last_seen_at: row.get("last_seen_at"),
            trusted: row.get::<i64, _>("trusted") != 0,
            created_at: row.get("created_at"),
            status,
        }
    }
}

/// Row ids are opaque local handles; the stable key is `device_id`.
fn new_row_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("p2p-{nanos:x}-{seq:x}")
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

fn db_err(err: sqlx::Error) -> P2pError {
    P2pError::new(P2pErrorCode::PeerUnreachable, "p2p peer store error")
        .with_detail(err.to_string())
}
