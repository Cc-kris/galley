# TASK-001 成本数据底座：messages 模型归属与价格表迁移

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-001 | P0 | DB 迁移卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无 |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/migrations/043_cost_model_pricing.sql`（新建）
  2. `core/src/db/mod.rs`（迁移登记处，需追加 043 一行）
  3. 测试：`core/tests/cost_migration_test.rs`（新建）
  4. 证据目录：`docs/v1.4/evidence/TASK-001/`（新建，放 `schema.txt`、`cargo-test.log`）
- **环境与测试**：Rust 迁移框架；`cd core && cargo test` 全部通过；迁移用 `sqlx` 迁移器按编号顺序执行，测试内用临时库跑「空库建表」与「旧库升级」两条路径。
- **一句话任务**：在 `core/migrations/043_cost_model_pricing.sql` 里给 `messages` 补模型与成本三列、新建 `model_prices` 价格表并建索引，让后续成本统计有处可写、有价可查。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条「按会话精确累计 token 成本和跨会话汇总需要做回来」；方案 §3.1.3 数据模型。
> "按会话精确累计 token 成本 + 跨会话汇总"

现状（实测）：`messages` 表只有迁移 028 引入的 `telemetry_json`，`MessageTelemetry` 里没有模型标识，历史消息无法判断用了哪个模型，也就无法算钱；仓库里没有任何价格表。

## 1.2 页面结构
不适用（DB 迁移卡，无界面）

## 1.3 业务逻辑
1. `messages` 增三列，全部可空，历史行保持 `NULL`（不猜测填充）：
   - `model_id TEXT`：本轮实际使用的模型标识（形如 `claude-sonnet-4-5`，与 providers 配置里的 model id 同字面量）。
   - `cost_micros INTEGER`：本轮总成本，单位 1e-6 美元，整数避免浮点误差。
   - `price_snapshot TEXT`：计价时的单价快照 JSON（输入/输出/缓存输入单价 + 币种 + 价格来源），事后改价不影响历史账。
2. 新表 `model_prices`：
   - `pattern TEXT PRIMARY KEY`：匹配键，支持 `*` 通配（如 `claude-*`），也允许精确模型名。
   - `input_per_mtok REAL NOT NULL`、`output_per_mtok REAL NOT NULL`、`cached_input_per_mtok REAL`（可为空表示按输入价计）。
   - `currency TEXT NOT NULL DEFAULT 'USD'`、`source TEXT NOT NULL`（`builtin` / `user`）、`updated_at TEXT NOT NULL`。
3. 索引：`CREATE INDEX idx_messages_model ON messages(model_id)`；`CREATE INDEX idx_messages_cost ON messages(session_id, cost_micros)` 供会话汇总。
4. 迁移必须幂等：使用 `CREATE TABLE IF NOT EXISTS`，加列通过迁移器一次性执行（不写 `ALTER TABLE ... IF NOT EXISTS` 依赖）。

## 1.4 文案
不适用（无用户可见文案）

## 1.5 边界与异常
- 旧库升级：已有 042 迁移的库升级后 `messages` 行数不变（升级前后 `SELECT COUNT(*)` 相等），新增三列值为 `NULL`。
- 空库新建：直接建到 043，`PRAGMA table_info(model_prices)` 返回 7 列。
- 重复执行：迁移器记录版本号，二次启动不重复执行（日志出现 0 条新增语句）。
- 降级：回滚脚本单列在证据目录，只做「drop index + 不动列」，因为 SQLite 不支持删列；不允许在回滚里重建表导致用户消息丢失。

## 1.6 禁止事项
- 禁止修改迁移 028~042 的任何历史文件。
- 禁止给 `model_id` 设默认值（如 `unknown`），必须是 `NULL`，避免污染统计口径。
- 禁止在本卡引入聚合查询或界面改动（属 TASK-004/005）。

# 第二部分：任务细项
1. 新建 `core/migrations/043_cost_model_pricing.sql`，按 1.3 顺序写 3 条 `ALTER TABLE messages ADD COLUMN`、1 条 `CREATE TABLE IF NOT EXISTS model_prices`、2 条 `CREATE INDEX IF NOT EXISTS`；做完标志：文件可被 sqlite3 直接执行无语法错误。
2. 在 `core/src/db/mod.rs` 的迁移清单里登记 043；做完标志：`cargo check` 通过且启动日志出现 043 已应用。
3. 新建 `core/tests/cost_migration_test.rs`：① 空库跑到最新版本，断言 `PRAGMA table_info` 列名集合；② 造一个 042 版本库、插 3 条消息、升级到 043，断言行数 3、三列为 NULL。
4. 把 `PRAGMA table_info(messages)`、`PRAGMA table_info(model_prices)`、`cargo test` 输出重定向到 `docs/v1.4/evidence/TASK-001/`；做完标志：两个文件存在且非空。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 空库迁移到 043 后 `messages` 含 `model_id`、`cost_micros`、`price_snapshot` 三列 | 3/3 列存在 | `evidence/TASK-001/schema.txt` 中含三行表信息 | 【单测】 |
| 2 | 042 旧库升级后消息条数不变 | 升级前=升级后=3，差 0 | 同一测试用例的双点位断言输出 | 【单测】 |
| 3 | `model_prices` 表存在且 7 列齐全 | 7/7 列 | `schema.txt` 的 `PRAGMA table_info(model_prices)` 段 | 【单测】 |
| 4 | 索引存在且被查询计划使用 | `EXPLAIN QUERY PLAN` 输出含 `idx_messages_model` | `evidence/TASK-001/plan.txt` | 【脚本】 |
| 5 | 二次启动不重复执行 043 | 重复执行语句数 = 0 | 启动日志两段比对（第二段无非空迁移输出） | 【检查】 |
| 6 | 全量 core 测试无回归 | `cargo test` 退出码 = 0，0 FAIL | `evidence/TASK-001/cargo-test.log` | 【脚本】 |
