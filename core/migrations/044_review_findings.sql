-- TASK-011: `/review` results.
--
-- One row per review run (7 columns), plus one row per finding (7 columns).
-- Findings are kept out of the message body: the card reads them from here.
-- `status` is one of `running` / `completed` / `failed` / `timeout` /
-- `dismissed`; `summary_json` stores the agent's raw payload so the GUI can
-- show it when the structured parse fails.

CREATE TABLE IF NOT EXISTS review_runs (
    id TEXT PRIMARY KEY,
   session_id TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    finished_at TEXT,
    summary_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_review_runs_session
    ON review_runs (session_id, created_at);

CREATE TABLE IF NOT EXISTS review_findings (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    line INTEGER,
    severity TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_review_findings_run
    ON review_findings (run_id, file_path, line);
