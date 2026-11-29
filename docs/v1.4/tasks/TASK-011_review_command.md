# TASK-011 `/review` 代码审查命令

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-011 | P0 | 功能卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-009 **未实现**（菜单入口） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/db/review.rs`（新建：审查结果读写）
  2. `core/src/api.rs`、`core/src/db/api_impl.rs`、`core/src/commands/review.rs`（新建）、`core/src/commands/mod.rs`
  3. `core/migrations/044_review_findings.sql`（新建：审查结果表）
  4. `gui/src/components/conversation/ReviewCard.tsx`（新建：审查结果卡片）
  5. `gui/src/components/conversation/ReviewCard.test.tsx`（新建）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 测试：`core/tests/review_test.rs`（新建）
  8. 证据目录：`docs/v1.4/evidence/TASK-011/`
- **环境与测试**：`cd core && cargo test`、`cd gui && pnpm test`；审查「找问题」逻辑由 agent 完成，本卡负责「触发 + 存结果 + 展示」。
- **一句话任务**：`/review` 让 agent 审查当前工作区未提交改动，结果按「文件 → 问题清单」存库并以卡片展示，可定位到文件行。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条（原消息中该项被截断为「（代码审查命令）」）；功能清单 C-12。
> "（代码审查命令）"

## 1.2 页面结构
1. 触发：输入 `/review`（可带路径参数）回车 → 会话中出现一张「审查中」卡片（骨架），agent 开始工作。
2. 完成后卡片变为结果：顶部一行 `审查完成 · {n} 个问题 · {m} 个文件`；下方按文件分组，每组一行文件名（等宽）+ 问题条目（严重度点 + 一句话 + 行号按钮）。
3. 点行号：在右栏工作区打开该文件并滚动到行（工作区未就绪时用系统默认程序打开文件）。
4. 卡片底部两个文字按钮：`重新审查`、`忽略`（忽略后卡片折叠为一行）。

## 1.3 业务逻辑
1. 迁移 044：`review_runs(id, session_id, scope, status, created_at, finished_at, summary_json)`；`review_findings(id, run_id, file_path, line, severity, message, created_at)`。
2. 命令：`start_review({ sessionId, scope })`（scope 为可选路径，空则整个工作区）、`finish_review({ runId, summaryJson, findings })`、`get_review({ runId })`、`dismiss_review({ runId })`。
3. 严重度枚举：`error` / `warn` / `info`，颜色分别用 `text-brand-strong` / `text-ink` / `text-ink-muted`（不引入新色）。
4. agent 侧产出约定：结果必须为 JSON（`{summary, findings:[{file,line,severity,message}]}`），GUI 只解析不猜测；解析失败则卡片显示「审查结果格式无法解析」并保留原始文本折叠区。

## 1.4 文案（逐字）
- 审查中：`正在审查改动…` / `Reviewing changes…`
- 完成：`审查完成 · {n} 个问题 · {m} 个文件` / `Review complete · {n} issues · {m} files`
- 空结果：`没有发现问题。` / `No issues found.`
- 解析失败：`审查结果格式无法解析。` / `Couldn't parse the review result.`
- 按钮：`重新审查` `忽略` / `Review again` `Dismiss`

## 1.5 边界与异常
- 工作区无改动：完成卡片显示「没有改动可审查」。
- 审查超时（>300s）：状态置 `timeout`，卡片显示「审查超时，已停止。」+ 重新审查按钮。
- 同一会话并发两次 `/review`：第二次返回错误码 `REVIEW_IN_PROGRESS`，提示「已有一次审查在进行。」
- 行号缺失（agent 未给）：该条不显示行号按钮，不报错。

## 1.6 禁止事项
- 禁止 GUI 自行调用 diff/git 命令（改动范围由 core/agent 侧负责）。
- 禁止把审查结果写进消息正文（独立表 + 卡片）。
- 禁止新增颜色 token。

# 第二部分：任务细项
1. 写迁移 044 + 在 `core/src/db/mod.rs` 登记；做完标志：空库可建表，`PRAGMA table_info` 两张表列数正确。
2. 写 `core/src/db/review.rs` 四个函数 + `commands/review.rs` 四个 command；做完标志：`cargo test` 新用例绿。
3. core 单测：创建 run → 写入 5 条 findings → 查询排序（file 升序、line 升序）→ dismiss 后状态变更。
4. 写 `ReviewCard.tsx`：三态（审查中/完成/失败）+ 文件分组 + 行号按钮；做完标志：单测 4 条绿。
5. gui 单测：mock `get_review` 返回固定结果，断言问题数、文件分组数、空态、解析失败分支。
6. 证据落盘：两侧测试日志 + 卡片 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 迁移 044 两表建立 | 2/2 表、列数 7/7 | `evidence/TASK-011/schema.txt` | 【单测】 |
| 2 | findings 排序稳定 | 5 条按 file+line 升序，1/1 断言 | `evidence/TASK-011/review-test.log` | 【单测】 |
| 3 | 并发审查被拒 | 1/1 用例返回 `REVIEW_IN_PROGRESS` | core 测试断言 | 【单测】 |
| 4 | 卡片四态渲染正确 | 4/4 用例 | `evidence/TASK-011/review-card-test.log` | 【单测】 |
| 5 | 空结果走「没有发现问题」 | 1/1 用例 | 单测断言文本 | 【单测】 |
| 6 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-011/style-grep.txt` | 【脚本】 |
| 7 | 端到端：真实改动产出 problems > 0 | 1 次含 bug 的改动验证 | `evidence/TASK-011/e2e.md` | 【联调】TASK-009 |
