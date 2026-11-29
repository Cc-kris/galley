-- TASK-001: cost data foundation.
--
-- Adds the three per-message columns cost accounting needs (all nullable:
-- historical rows must stay NULL rather than be guessed) and the price table
-- that later cards read/write.
--
-- Idempotent by construction: CREATE ... IF NOT EXISTS for the table and the
-- indexes. SQLite has no `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, so the
-- three ALTERs rely on the migration runner recording version 43 once.

ALTER TABLE messages ADD COLUMN model_id TEXT;
ALTER TABLE messages ADD COLUMN cost_micros INTEGER;
ALTER TABLE messages ADD COLUMN price_snapshot TEXT;

CREATE TABLE IF NOT EXISTS model_prices (
    pattern                TEXT PRIMARY KEY,
    input_per_mtok         REAL NOT NULL,
    output_per_mtok        REAL NOT NULL,
    cached_input_per_mtok  REAL,
    currency               TEXT NOT NULL DEFAULT 'USD',
    source                 TEXT NOT NULL,
    updated_at             TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_model ON messages(model_id);
CREATE INDEX IF NOT EXISTS idx_messages_cost ON messages(session_id, cost_micros);
