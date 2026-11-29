# TASK-010 `/continue` 继续上次中断任务

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-010 | P0 | 功能卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-009 **未实现**（菜单入口；命令本身可先按文本发送验证） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/continue-intent.ts`（新建：中断点识别纯函数）
  2. `gui/src/lib/continue-intent.test.ts`（新建）
  3. `gui/src/components/conversation/ContinuePromptCard.tsx`（新建：会话恢复提示条）
  4. `gui/src/components/conversation/ContinuePromptCard.test.tsx`（新建）
  5. `gui/src/lib/i18n.tsx`（新增文案键）
  6. 证据目录：`docs/v1.4/evidence/TASK-010/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`。
- **一句话任务**：识别会话里「上次没做完」的位置，并在用户发出 `/continue` 时把中断点作为上下文重述，让 agent 接着做而不是重头开始。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条；功能清单 C-11。
> "/continue（继续上次中断的任务）"

## 1.2 页面结构
1. 会话打开且检测到中断点时，消息列表底部出现一条提示条（非弹窗）：`上次任务未完成：{摘要}` + 右侧文字按钮 `继续`。
2. 点「继续」等价于在输入框填入 `/continue` 并聚焦（不自动发送）。
3. 中断点已完成后提示条消失，不重复出现。

## 1.3 业务逻辑
1. `detectInterrupt(messages, plan)` 纯函数返回 `{ at: number, summary: string, reason: "plan-open" | "tool-error" | "user-stop" } | null`：
   - `plan-open`：会话计划存在未完成条目（优先取最早未完成项）→ 摘要 = 该条目文本（截 40 字）。
   - `tool-error`：最后一条 assistant 消息含工具失败且之后无用户消息 → 摘要 = `{工具名} 执行失败`。
   - `user-stop`：最后一条用户消息后紧跟「用户中止」标记 → 摘要 = `已在执行中停止`。
   - 多个命中时优先级 `user-stop > tool-error > plan-open`（用户主动停的最准确）。
2. `/continue` 发送时，GUI 在消息前插入一条系统上下文块（不显示给用户为普通气泡，而是作为隐藏上下文）：包含中断摘要、最近 3 条消息 ID；由后端组 prompt 时读取。
3. 若无可识别中断点：发送后由 agent 自行判断，GUI 不额外注入（避免编造进度）。

## 1.4 文案（逐字）
- 提示条：`上次任务未完成：{摘要}` / `Unfinished work: {summary}`
- 按钮：`继续` / `Continue`
- 无中断点时发送 `/continue` 的系统回执：`没有找到可继续的片段，已按普通消息处理。` / `Nothing to resume; sent as a normal message.`

## 1.5 边界与异常
- 会话只有 1 条消息：不判中断。
- 计划条目文本超长：摘要截断加省略号，仍可点击继续。
- 用户连续点「继续」两次：第二次提示「已在继续同一任务。」，不重复注入上下文。
- 历史会话（无 plan 字段）：只走 `tool-error`/`user-stop` 判定。

## 1.6 禁止事项
- 禁止在 GUI 侧编造「上次做到了哪一步」的自然语言总结（摘要只能取自计划条目或工具名）。
- 禁止自动发送 `/continue`（必须用户手动回车）。
- 禁止把中断点信息写进数据库新表（本期只走消息上下文注入）。

# 第二部分：任务细项
1. 写 `continue-intent.ts`：`detectInterrupt` + `buildContinueContext`；做完标志：单测 6 条绿（三种原因、优先级、无命中、超长截断）。
2. 写 `ContinuePromptCard.tsx`：提示条 + 按钮回调；做完标志：单测渲染与点击填充。
3. 接入会话消息列表底部；做完标志：造一个含未完成计划的会话可见提示条。
4. 发送路径：在 `/continue` 发送时注入隐藏上下文（按现有消息结构里已有的 context 字段，没有则不加字段，仅把摘要作为前缀文本发送）；做完标志：单测断言发送 payload 含摘要文本。
5. 去重与「已继续」状态：会话内记忆标记（store 内不入库）；做完标志：二次点击不重复注入。
6. 证据落盘：单测日志 + 提示条 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 三种中断原因识别正确 | 3/3 用例 | `evidence/TASK-010/continue-test.log` | 【单测】 |
| 2 | 多命中时优先级正确 | 3/3 组合用例 | 单测断言 reason 取值 | 【单测】 |
| 3 | 无中断点返回 null 且不注入 | 1/1 用例 | 单测断言 payload 无摘要 | 【单测】 |
| 4 | 摘要超长截断到 40 字 | 1/1 用例（60 字输入 → 40 字输出） | 单测断言长度 | 【单测】 |
| 5 | 二次继续不重复注入 | 注入次数 = 1 | 单测 spy 计数 | 【单测】 |
| 6 | 提示条点击填充 `/continue` 不自动发送 | 1/1 用例：onSubmit 未调用 | 单测断言 | 【单测】 |
| 7 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-010/typecheck.log` | 【检查】 |
| 8 | 真实会话端到端可见提示条并按此续跑 | 1 次手工会话验证 | `evidence/TASK-010/e2e.md` | 【联调】TASK-009 |
