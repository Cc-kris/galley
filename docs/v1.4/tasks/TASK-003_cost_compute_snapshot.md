# TASK-003 成本计算与缺价标记（写入时快照）

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-003 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-001 **未实现**、TASK-002 **未实现**（本卡以内存假价格表跑单测，落地后联调） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/db/message_cost.rs`（新建：纯计算函数）
  2. `core/src/db/session.rs`（消息写入路径挂载计价，只加调用与三列写入）
  3. `core/src/db/mod.rs`（挂载模块）
  4. `core/src/db/rows.rs`（消息行结构补三个可选字段）
  5. 测试：`core/tests/message_cost_test.rs`（新建）
  6. 证据目录：`docs/v1.4/evidence/TASK-003/`
- **环境与测试**：`cd core && cargo test`；计算逻辑抽纯函数 `compute_cost(tokens, price) -> CostOutcome`，不读库即可测。
- **一句话任务**：在消息落库那一刻用当时单价算出这一轮的钱、连同单价快照写进 `messages`，缺价时明确标「未计价」而不是记 0。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条；方案 §3.1.3「写入时快照」。
> "按会话精确累计 token 成本 + 跨会话汇总"

成本必须按「当时的价格」计：用户以后改价，历史账不能变。缺价（新模型没配价）必须能看见，不能静默算成 0，否则汇总数字会骗人。

## 1.2 页面结构
不适用（本卡无界面；展示在 TASK-005/007）

## 1.3 业务逻辑
1. `compute_cost(tokens: TokenCounts, price: &PriceRow) -> CostOutcome`：
   - `TokenCounts { input, output, cached_input: Option<u64> }`。
   - 成本（单位 1e-6 美元，四舍五入到整数）：
     `cost = input_price * (input - cached) + cached_price * cached + output_price * output`，其中价格单位为「美元 / 百万 token」，计算时先算 `token * per_mtok` 再除 `1e6`，最后乘 `1e6` 转 micros 并 `round()`。
   - `cached_price` 为空时按 `input_price` 计。
2. `CostOutcome`：`Priced { micros, snapshotJson }` 或 `Unpriced { reason }`，`reason ∈ {"no_model_id", "no_price_row"}`。
3. 写入挂载：`core/src/db/session.rs` 插入 assistant 消息时：
   - 取本轮模型标识（现有 telemetry 的模型字段，若无则 `NULL` 并 `reason=no_model_id`）；
   - 调 `resolve_model_price`（TASK-002）拿价；
   - `Priced` → 写 `model_id`、`cost_micros`、`price_snapshot`；`Unpriced` → 写 `model_id`，`cost_micros = NULL`，`price_snapshot = NULL`。
4. 缺价行不参与成本求和，但计入「缺价轮次」计数（查询侧 TASK-004 统计 `cost_micros IS NULL AND model_id IS NOT NULL`）。

## 1.4 文案
不适用（无用户可见文案，仅错误枚举名）

## 1.5 边界与异常
- tokens 全 0：`Priced`，`micros = 0`（真实 0，区别于缺价 `NULL`）。
- `cached_input` 大于 `input`：按 `cached = input` 截断，不出现负成本（单测覆盖）。
- 价格为 0：允许，`micros = 0` 且 `source` 保留，便于识别「免费模型」。
- telemetry 缺失：`model_id = NULL`、`cost = NULL`，不抛错影响消息落库（消息写入必须成功）。

# 第二部分：任务细项
1. 写 `core/src/db/message_cost.rs`：`TokenCounts`、`CostOutcome`、`compute_cost`、`snapshot_json(price)`；做完标志：模块内单测 5 条绿。
2. `core/src/db/rows.rs` 消息行结构补 `model_id`、`cost_micros`、`price_snapshot` 三个 `Option` 字段，并更新读取 SQL；做完标志：`cargo check` 通过、旧查询不报列缺失。
3. `core/src/db/session.rs` 写入路径按 1.3.3 挂载（用 trait 注入价格解析，便于测试替身）；做完标志：插入一条带 telemetry 的消息后该行三列有值。
4. 写 `core/tests/message_cost_test.rs`：覆盖正常计价、缓存价为空、cached>input、价格为 0、缺 model_id 五种情况，以及「消息落库成功但成本为 NULL」。
5. 证据落盘：`cargo test` 日志 + 一条真实插入行的 `SELECT model_id, cost_micros, price_snapshot` 输出到 `docs/v1.4/evidence/TASK-003/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 正常计价结果与手算一致 | 5/5 用例误差 0 micros | `evidence/TASK-003/cost-test.log` | 【单测】 |
| 2 | 缓存价为空的模型按输入价计 | 与「缓存价=输入价」结果逐值相等 | 测试断言行 | 【单测】 |
| 3 | cached>input 不产生负成本 | 最小值 >= 0，用例 1/1 通过 | 测试断言 | 【单测】 |
| 4 | 缺价时 `cost_micros` 为 NULL 而非 0 | 1/1 用例：NULL 判定通过 | 测试中 `Option::is_none` 断言 | 【单测】 |
| 5 | 计价失败不影响消息落库 | 消息行数 +1 且写入返回 Ok | 集成测试断言 | 【单测】 |
| 6 | 快照 JSON 含 4 个键 | `input/output/cached/currency` 4/4 存在 | 测试输出快照字符串 | 【单测】 |
| 7 | core 全量测试无回归 | 退出码 0，0 FAIL | `evidence/TASK-003/cargo-test.log` | 【脚本】 |
