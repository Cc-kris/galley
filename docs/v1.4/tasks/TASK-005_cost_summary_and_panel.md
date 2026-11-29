# TASK-005 跨会话汇总查询与成本看板页面

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-005 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-004 **未实现**（查询侧先按结构 mock，落地后联调） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/db/cost_summary.rs`（新建：跨会话汇总）
  2. `core/src/api.rs`、`core/src/db/api_impl.rs`、`core/src/commands/cost.rs`（追加 command）
  3. `gui/src/components/conversation/workspace/CostBoard.tsx`（新建：看板页面）
  4. `gui/src/components/conversation/workspace/CostBoard.test.tsx`（新建）
  5. `gui/src/lib/cost-format.ts`（新建：金额/千分位格式化纯函数）+ `cost-format.test.ts`
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-005/`
- **环境与测试**：`cd gui && pnpm test`（vitest）、`pnpm typecheck`、`pnpm lint`；`cd core && cargo test`。
- **一句话任务**：提供「按天 / 按模型 / 按项目」三个维度的跨会话成本汇总命令，并在界面里做成一张能切维度的成本看板，样式复用 Galley 现有分段切换与列表样式。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条；功能清单 B-09/B-10/B-13。
> "按会话精确累计 token 成本 + 跨会话汇总"

## 1.2 页面结构
1. 看板位于设置页新增的「用量」分区（与「模型」「运行环境」同级），也可从右栏成本分区点「查看汇总」跳入。
2. 自上而下：① 时间范围行（今日 / 7 天 / 30 天 / 自定义）；② 维度切换（`分段切换` 组件：按天 / 按模型 / 按项目）；③ 汇总卡（总成本 + 总 token + 会话数 + 缺价轮次）；④ 明细表（维度 | token | 成本 | 会话数）；⑤ 底部口径说明一行小字。
3. 明细表为空时显示空态文案，不显示空表格。

## 1.3 业务逻辑
1. `query_cost_summary({ groupBy, from, to }) -> CostSummary`：
   - `groupBy ∈ {"day","model","project"}`；`from/to` 为 ISO 日期（含当天边界：`>= from 00:00`, `< to 次日 00:00`）。
   - 返回 `{ buckets: [{ key, tokens, costMicros, sessions, unpricedRounds }], total: {...} }`；
   - `key` 语义：`day` 为 `YYYY-MM-DD`、`model` 为模型标识、`project` 为项目名（无项目归入 `未归属`）。
   - 排序：`day` 升序，`model`/`project` 按成本降序。
2. 前端格式化：`formatCost(micros)` → `$0.0123`（>=0.01 保留 4 位；<0.01 保留 6 位）；`formatTokens(n)` → 千分位，超过 1e6 显示 `1.2M`。
3. 图（本期不做图表库）：仅用横向条（宽度百分比 = 该桶成本 / 最大桶成本），用现有 `bg-elevated` + `bg-brand-strong` 两色，不引第三方图表库。
4. 口径说明文案固定一行：`按会话记录的价格快照统计；与上游账单可能因四舍五入、缓存计价差异而不同。`

## 1.4 文案（逐字，中英各一版）
- 分区标题：`用量` / `Usage`
- 汇总卡：`总成本`·`总 token`·`会话数`·`缺价轮次` / `Total cost`·`Tokens`·`Sessions`·`Unpriced turns`
- 维度：`按天`·`按模型`·`按项目` / `By day`·`By model`·`By project`
- 空态：`这段时间还没有用量记录。` / `No usage in this period yet.`
- 口径：见 1.3.4 原文。

## 1.5 边界与异常
- 起止日期倒置：命令返回错误码 `COST_RANGE_INVALID`，界面提示「结束日期要晚于开始日期。」
- 无数据：`buckets = []`，界面走空态。
- 缺价轮次 > 0：汇总卡该数字用 `text-brand-strong` 强调，并在明细表底部提示「存在缺价模型，可在模型价格里补充」。
- 自定义范围超过 366 天：拒绝并提示「时间范围最多一年。」

## 1.6 禁止事项
- 禁止引入图表库（recharts/echarts 等）。
- 禁止在页面里写死颜色（只能用 `text-ink`、`text-ink-muted`、`bg-elevated`、`bg-brand-strong` 等既有 token）。
- 禁止自行把 `micros` 除以 1e6 后做浮点累加（累加在 core 侧整数完成，前端只做展示格式化）。

# 第二部分：任务细项
1. core：写 `cost_summary.rs`（三条分组 SQL + 范围校验），并在 `commands/cost.rs` 注册 `query_cost_summary`；做完标志：`cargo test` 新用例绿。
2. core 单测：造 3 天、2 模型、2 项目共 12 条消息，断言三种分组结果与排序。
3. gui：写 `cost-format.ts` 两个纯函数 + 单测（0、0.000001、1.2345、1234567 四个边界）。
4. gui：写 `CostBoard.tsx`，用 `segmented-control` 做维度切换、`tooltip` 解释口径、`scroll-fade` 包明细表；全部文案走 `useCopy()`。
5. gui 单测：mock `invoke` 返回固定 `CostSummary`，断言汇总卡 4 个数字、明细行数、空态分支、日期倒置的错误提示。
6. 证据落盘：`pnpm test` 日志、`cargo test` 日志、看板深色/浅色各一张截图路径（无录屏权限时改为 DOM 快照 HTML）到 `docs/v1.4/evidence/TASK-005/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 三种分组的桶数与手算一致 | 3/3 维度，桶数分别 3/2/2 | `evidence/TASK-005/core-cost-summary.log` | 【单测】 |
| 2 | 排序规则稳定 | day 升序、其余成本降序，2/2 断言 | 同一测试用例 | 【单测】 |
| 3 | 金额格式化 4 个边界正确 | 4/4 期望字符串逐字相等 | `evidence/TASK-005/format-test.log` | 【单测】 |
| 4 | 看板渲染 4 个汇总数字 | 4/4 与 mock 值相等 | `evidence/TASK-005/gui-test.log` | 【单测】 |
| 5 | 空态与错误分支各 1 条 | 2/2 用例通过 | 同一测试文件 | 【单测】 |
| 6 | 无硬编码颜色值与内联样式 | 新增文件中 `#`/`rgb(`/`style={{` 命中 0 处 | `evidence/TASK-005/style-grep.txt` | 【脚本】 |
| 7 | 类型与 lint 干净 | `pnpm typecheck`、`pnpm lint` 退出码 0 | `evidence/TASK-005/typecheck.log` | 【检查】 |
| 8 | 端到端：真实库有数据时看板显示非零 | 1 次真实会话后总成本 > 0 | `evidence/TASK-005/e2e.md` | 【联调】TASK-003 |
