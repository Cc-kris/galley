-- TASK-017: P2P mesh peers.
--
-- Seven columns exactly as the card fixes them (§1.3 5):
--   id, device_id UNIQUE, display_name, addr, last_seen_at, trusted, created_at
-- `last_seen_at` is NULL until the first successful handshake. Reachability
-- (online/offline) is intentionally NOT stored here: heartbeat misses are
-- process state, and "标记 offline 不删除记录" only requires the row to survive.
-- `device_id` carries the UNIQUE constraint so re-joining the same machine
-- upserts instead of duplicating (§1.5).

CREATE TABLE IF NOT EXISTS p2p_peers (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    addr TEXT NOT NULL,
    last_seen_at TEXT,
    trusted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_p2p_peers_last_seen
    ON p2p_peers (last_seen_at DESC);
