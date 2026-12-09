# 2026-10-31 撕裂库升级 FATAL 修复（进行中）

## 现象
用户真实库（账本 max=42 / 41 行，但 messages.client、sessions.client 已存在）升级 1.0 → 硬崩：
`[migration-guard] FATAL: safe_migration_43: execute SQL: error returned from database: (code: 1) duplicate column name: client`
应用完全无法启动。

## 根因
1. `apply_preflight_migration` 把 043..055 整段 SQL 一次性 execute，任何「对象已存在」都整体失败。
2. 幂等守卫 `ensure_message_session_client_migration` 排在预检之后，且只对 044 有特判。
3. 拆分后第一个语句带行首 `--` 注释，token 扫描看不到 `ALTER` → 修了拆分还得剥注释（本次踩到，第二遍才过）。

## 修复（core/src/migration_backup.rs）
- `split_sql_statements()`：按分号切，跳过引号/注释；**每句先过 `strip_leading_comments()`**。
- `preflight_conflict()`：识别 `ALTER TABLE t ADD COLUMN c` / `CREATE TABLE n` / `CREATE [UNIQUE] INDEX n`（不带 IF NOT EXISTS）已存在。
- `apply_preflight_migration`：无冲突 → 原路一次性执行（正常库字节级行为不变）；有冲突 → 逐句执行，跳过已存在对象并打 `[migration-guard] NN: already present (...)` 日志。
- 新增回归单测 `preflight_tolerates_objects_written_without_a_ledger_row`（断言用 050 的 `todos` 表，因为 047 会 drop `ledger_exclusions`）。

## 验证（真跑，不是读码）
- `cargo test --lib migration_backup::tests` → 28/28 通过。
- 真实库副本 /tmp/torn3（234 会话 / 46145 消息 / 账本 42-41 / client 列已在）用隔离 HOME 启动新 release：
  `[migration-guard] Applied { from: 42, to: 55 }` → `[socket] listening on ...` 无 FATAL。
- 升级后：max=55、ledger 54 行、sessions 234、messages 46195（启动后自身写入）、client 列各 1、`pragma quick_check`=ok。

## 环境坑
- setsid / nohup 后台写日志在本环境不生成文件 → 长命令直接前台跑，timeout ≤ 560s。
- 启动 core/GUI 必须带 `-ApplePersistenceIgnoreState YES`，否则卡 macOS 恢复窗口 NSAlert。
- 含 heredoc 的长脚本会被截断 → 写成 .py 文件再执行。
