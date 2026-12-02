CREATE TABLE IF NOT EXISTS agent_bbs_receipts (
    post_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    read_by TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_agent_bbs_partition ON agent_bbs_receipts (session_id, topic);
