# TASK-007 右栏成本分区

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-007 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-005 **未实现**（汇总跳转先置灰）、TASK-006 **未实现**（外壳先由卡内 mock 容器承接） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/conversation/workspace/CostPanel.tsx`（新建）
  2. `gui/src/components/conversation/workspace/CostPanel.test.tsx`（新建）
  3. `gui/src/lib/cost-format.ts`（复用 TASK-005 产物，只读取）
  4. `gui/src/lib/i18n.tsx`（新增文案键）
  5. 证据目录：`docs/v1.4/evidence/TASK-007/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`；mock `invoke('get_session_cost')` 返回固定结构。
- **一句话任务**：在右栏「成本」标签里显示当前会话的总 token、总成本、按模型小表与缺价提示，随会话切换自动刷新。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条 + 第 2 条；功能清单 B-11、C-05。
> "按会话精确累计 token 成本 + 跨会话汇总" / "右侧工作区要弄回来"

## 1.2 页面结构
1. 分区自上而下：
   - 汇总行：`总成本 $x.xxxx` + `总 token 123.4k`（两列，`tabular-nums`）。
   - 小表（无表头，三列）：模型 | token | 成本；最多显示 5 行，超出显示「还有 N 个模型」。
   - 缺价提示条（仅 `unpricedRounds > 0` 时出现）：`2 轮缺价` + 右侧文字按钮「补充价格」。
   - 底部一行小字按钮：「查看汇总」，跳到 TASK-005 的看板。
2. 数据未加载：显示 `skeleton` 两行；加载失败：一行错误文案 + 「重试」。

## 1.3 业务逻辑
1. 挂载与切会话时调用 `invoke('get_session_cost', { sessionId })`；会话 ID 变化用一个 `useEffect` 依赖，避免并发覆盖（请求序号比对，旧响应丢弃）。
2. 展示格式化复用 `formatCost`/`formatTokens`（TASK-005）。
3. `unpricedRounds > 0` 时点击「补充价格」跳到设置页「用量」分区的价格编辑（若 TASK-005 未落地则该按钮置灰 + tooltip「价格表未就绪」）。
4. 会话运行中（有流式消息）不主动轮询，只在消息数变化（store 里已有 messages 长度）时防抖 800ms 再刷。

## 1.4 文案（逐字）
- 汇总：`总成本` / `Total cost`；`总 token` / `Tokens`
- 空态：`这个会话还没有成本记录。` / `No cost recorded for this session yet.`
- 缺价：`{n} 轮缺价` / `{n} unpriced turns`；按钮 `补充价格` / `Add prices`
- 失败：`成本加载失败。` + `重试` / `Couldn't load cost.` + `Retry`
- 跳转：`查看汇总` / `View summary`

## 1.5 边界与异常
- 会话不存在（返回 null）：走空态，不显示 0。
- 模型名为空（历史消息 `model_id` 为 NULL）：小表里归为「未记录模型」一行，成本不计。
- 金额极大（> $1000）：仍按 4 位小数显示，不切科学计数法。
- 快速切会话：旧响应被丢弃（单测用延迟 Promise 验证）。

## 1.6 禁止事项
- 禁止在组件内直接 `fetch`/自造数据源，只能走 core 命令。
- 禁止另做一套表格样式（用现有 `grid` + `text-xs` 即可，不加边框卡片）。
- 禁止轮询定时器。

# 第二部分：任务细项
1. 写 `CostPanel.tsx` 骨架：三块（汇总/小表/提示）+ 三种状态（loading/empty/error）；做完标志：单测渲染出骨架。
2. 接 `invoke` 与请求序号防覆盖；做完标志：单测「慢响应后到不覆盖新会话数据」通过。
3. 接防抖刷新（依赖 messages 长度）；做完标志：单测断言 800ms 内多次变化只触发 1 次调用。
4. 补文案键（中英）；做完标志：`pnpm typecheck` 通过且无硬编码中文字符串（grep 假中文断言）。
5. 单测覆盖：有数据/空态/错误重试/缺价提示/超 5 模型折叠。
6. 证据落盘：单测日志 + 两种主题 DOM 快照到 `docs/v1.4/evidence/TASK-007/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 有数据时渲染汇总与小表 | 汇总 2 个数字 + 小表 5 行 | `evidence/TASK-007/panel-test.log` | 【单测】 |
| 2 | 空态与错误态分支正确 | 2/2 用例 | 单测断言 | 【单测】 |
| 3 | 缺价提示仅在有缺价时出现 | 2/2 用例（有/无各一） | 单测断言 | 【单测】 |
| 4 | 切会话丢弃旧响应 | 1/1 用例（延迟响应不覆盖） | 单测断言 | 【单测】 |
| 5 | 800ms 内多次数据变化只请求 1 次 | 调用次数 = 1 | 单测 spy 计数 | 【单测】 |
| 6 | 超 5 个模型显示折叠文案 | 1/1 用例，文本含剩余数 | 单测断言 | 【单测】 |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-007/style-grep.txt` | 【脚本】 |
| 8 | 真实会话端到端显示非零成本 | 1 次会话后总成本 > 0 | `evidence/TASK-007/e2e.md` | 【联调】TASK-003 |
