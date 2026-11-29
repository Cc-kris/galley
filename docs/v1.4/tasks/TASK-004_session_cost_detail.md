# TASK-004 会话成本明细查询命令

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-004 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-003 **未实现**（本卡用插入夹具数据验证，落地后联调） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/db/cost_query.rs`（新建）
  2. `core/src/api.rs`、`core/src/db/api_impl.rs`、`core/src/commands/cost.rs`（新建）、`core/src/commands/mod.rs`
  3. `core/src/db/mod.rs`（挂载）
  4. 测试：`core/tests/cost_query_test.rs`（新建）
  5. 证据目录：`docs/v1.4/evidence/TASK-004/`
- **环境与测试**：`cd core && cargo test`；查询逻辑与「汇总结构」抽纯函数便于比对。
- **一句话任务**：给一个会话 ID，返回这个会话的 token 与成本明细（总量 + 按模型拆分 + 缺价轮次），供右栏成本卡直接用。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条；方案 §3.1.3「会话级明细」。
> "按会话精确累计 token 成本 + 跨会话汇总"

用户要能在一个会话里直接看到「这轮对话花了多少」，所以必须先有一个按会话聚合的查询，而不是让前端自己拉全部消息算。

## 1.2 页面结构
不适用（接口卡；界面在 TASK-007）

## 1.3 业务逻辑
1. `get_session_cost({ sessionId }) -> SessionCostDetail`：
   ```json
   {
     "sessionId": "s_123",
     "totalTokens": 123456,
     "totalCostMicros": 7890,
     "unpricedRounds": 2,
     "rounds": 18,
     "byModel": [
       { "modelId": "claude-sonnet-4-5", "tokens": 90000, "costMicros": 6000, "rounds": 12 },
       { "modelId": "gpt-5", "tokens": 33456, "costMicros": 1890, "rounds": 6 }
     ]
   }
   ```
2. 口径：
   - `totalTokens` = 输入 + 输出（缓存输入已含在输入内，不重复加）。
   - `totalCostMicros` = 所有 `cost_micros` 求和，`NULL` 不计入。
   - `unpricedRounds` = `cost_micros IS NULL AND model_id IS NOT NULL` 的 assistant 消息数。
   - `rounds` = 参与统计的 assistant 消息数。
   - `byModel` 按 `costMicros` 降序，同值按 `modelId` 升序（保证输出稳定，便于断言）。
3. 性能：单条 SQL 聚合（`GROUP BY model_id`）+ 一次总量查询，允许两次往返；`session_id` 必须走索引（TASK-001 已建）。
4. 会话不存在：返回 `Null`（`Option<SessionCostDetail>`），不返回全 0 结构。

## 1.4 文案
- 会话不存在 → 中文「这个会话还没有成本记录。」

## 1.5 边界与异常
- 会话无任何 assistant 消息：返回结构里 `rounds = 0`、数组为空（区别于「不存在」返回 null）。
- 全部缺价：`totalCostMicros = 0` 且 `unpricedRounds = rounds > 0`，前端据此显示「N 轮缺价」。
- 极大数据量：单会话 5 万条消息查询耗时 <= 200ms（本地 M 系列实测，写入证据）。

## 1.6 禁止事项
- 禁止在 Rust 侧拉全部消息到内存再聚合（必须 SQL 聚合）。
- 禁止把 `unpricedRounds` 混入 `rounds` 之外的其他口径（字段语义固定）。

# 第二部分：任务细项
1. 写 `core/src/db/cost_query.rs`：`SessionCostDetail` 结构 + 两条 SQL（按模型聚合、总量与缺价计数）；做完标志：`cargo check` 通过。
2. 补 `is_session_cost_empty` 判定与 `Option` 返回语义；做完标志：不存在会话返回 `None` 的用例通过。
3. `api.rs`/`api_impl.rs` 加 `get_session_cost`，`commands/cost.rs` 加同名 command 并注册；做完标志：命令可被 invoke。
4. 写 `core/tests/cost_query_test.rs`：插入 3 个模型共 18 条消息（含 2 条缺价），断言总量、拆分、排序、缺价计数。
5. 性能实测：造 5 万条消息，`EXPLAIN QUERY PLAN` + 计时，输出到 `docs/v1.4/evidence/TASK-004/perf.txt`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 总量与手算一致 | 18 条夹具：tokens 与 micros 误差 0 | `evidence/TASK-004/query-test.log` | 【单测】 |
| 2 | 按模型拆分条数正确 | 3/3 模型，排序稳定 | 测试断言数组顺序 | 【单测】 |
| 3 | 缺价轮次单独计数 | 2/2 条，且不计入 totalCost | 测试断言 `unpricedRounds=2` | 【单测】 |
| 4 | 不存在会话返回 null | 1/1 用例 | 测试断言 `is_none` | 【单测】 |
| 5 | 空会话返回 0 结构而非 null | 1/1 用例 | 测试断言 `rounds=0` 且 `Some` | 【单测】 |
| 6 | 5 万条消息查询 <= 200ms | 实测值写入证据（阈值 200ms） | `evidence/TASK-004/perf.txt` | 【脚本】 |
| 7 | 查询计划使用 `idx_messages_cost` | 计划输出含该索引名 | `evidence/TASK-004/perf.txt` | 【检查】 |
