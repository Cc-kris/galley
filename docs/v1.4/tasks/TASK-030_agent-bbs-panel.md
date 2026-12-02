# TASK-030 Agent BBS 公告板面板与未读标记（D-07）

| TASK-030 | P2 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | 无（GA 侧 `agent_bbs.py` 已就绪，GUI 从零搭建） |

> 状态：已验收（合并 `00a2e04c`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：D-07（agent_bbs 公告板）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/agent-bbs.ts`、`gui/src/lib/agent-bbs.test.ts`
  2. `gui/src/components/conversation/AgentBbsDialog.tsx`、`AgentBbsDialog.test.tsx`
  3. `core/src/commands/agent_bbs.rs`、`core/src/db/agent_bbs.rs`、`core/src/db/mod.rs`（仅导出 `AgentBbsReceipt`）
  4. `core/migrations/046_agent_bbs.sql`
  5. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 key）
  6. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run`；`zsh -lc 'cargo test --manifest-path core/Cargo.toml agent_bbs'`；`npx tsc --noEmit`。
- **一句话任务**：新建 Agent BBS 公告板面板（`AgentBbsDialog`）与未读标记，支持列表展示 / 创建 / 已读操作。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》D-07（仅作追溯标注，内容已完整）。
> 原文：`rg agent_bbs gui/src` → 0；GA 侧 `agent_bbs.py` 已就绪｜缺 GUI 侧公告板面板与未读标记。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | 面板标题 | 「公告板」 | i18n `agentBbs.title` | 恒显示 |
| ② | 帖子列表 | 标题 / 发布者 / 时间 / 未读标记 | `list_agent_bbs()` | 列表非空 |
| ③ | 空态 | 「暂无公告」 | — | 列表为空 |
| ④ | 发布入口 | 「发布公告」按钮 | 本地新建表单 | 恒显示 |
| ⑤ | 未读红点 | 侧栏入口旁红点 | `unreadCount(posts, reader)` | 未读数 > 0 |

异常四态：loading → 骨架屏；error → 错误条 + 重试；empty → 空态；无权限 → 隐藏整面板。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 点侧栏「公告板」 | — | 打开 `AgentBbsDialog`，拉取列表 |
| 点未读帖子 | 该帖 `readAt === null` | 调 `mark_bbs_read`，红点计数 −1 |
| 点「发布公告」→「提交」 | 表单 title/body 非空 | 调 `create_agent_bbs`，成功后刷新列表并关闭表单 |

## 1.4 业务逻辑

- `partitionPosts(posts, reader) -> { unread, read }`：按当前读者是否已读分组。
- `unreadCount(posts, reader) -> number`：未读条数，用于红点。
- `createPost(title, body, author) -> AgentBbsPost`：本地构造新建预览对象。
- `markPartitionRead(posts, reader) -> posts`：返回已标记已读的新数组（不可变）。
- Tauri 命令：`list_agent_bbs()`、`create_agent_bbs({ title, body })` → `AgentBbsReceipt`、`mark_bbs_read({ id })`。
- `AgentBbsPost` 字段：`id`、`title`、`body`、`author`、`createdAt`、`readAt: string | null`。
- `AgentBbsReceipt` 字段：`ok: boolean`、`id?: string`、`error?: string`（由 `core/src/db/mod.rs` 导出）。

## 1.5 视觉风格

复用设置页对话框样式：空态用 `EmptyState.tsx`，对话框复用 `gui/src/components/ui/dialog.tsx`；不新造平行样式。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 面板标题 | 公告板 |
| 发布按钮 | 发布公告 |
| 提交按钮 | 提交 |
| 空态 | 暂无公告 |
| 英文面板标题 | Agent BBS |
| 英文发布按钮 | New post |
| 英文空态 | No announcements yet |

## 1.7 接口契约

- 本卡不新增后端接口（纯 GUI 面板，接已有 Tauri 命令）。
- `AgentBbsReceipt` 为 Rust → TS 共用契约：`ok: boolean`、`id?: string`、`error?: string`。

## 1.8 边界与异常

- 列表请求 error：显示错误条，保留已输入内容，可点「重试」。
- 发表内容为空：提交按钮 disabled，不发请求。
- 列表为空：显示空态，不渲染空表格。
- 重复标记已读：幂等，无副作用。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不改 GA 侧 `agent_bbs.py`。
- 不做置顶 / 删除 / 编辑（本卡不做）。
- 文案逐字照抄 1.6；测试失败不得改期望迎合实现。

# 第二部分：任务细项

第1步：新建 `core/src/db/agent_bbs.rs`、`core/src/commands/agent_bbs.rs`、迁移 `core/migrations/046_agent_bbs.sql`；在 `core/src/db/mod.rs` 导出 `AgentBbsReceipt`；做完标志：`cargo test agent_bbs` 全绿。

第2步：新建 `gui/src/lib/agent-bbs.ts`（`partitionPosts` / `unreadCount` / `markPartitionRead` / `createPost` 纯函数）；做完标志：可单独 import。

第3步：编写 `agent-bbs.test.ts`（2 用例：分组 / 计数）；做完标志：2/2 通过。

第4步：新建 `AgentBbsDialog.tsx`（列表 + 发布表单 + 未读红点）；做完标志：可单独渲染。

第5步：编写 `AgentBbsDialog.test.tsx`（2 用例：空态 / 未读红点）；做完标志：2/2 通过。

第6步：补 zh/en 文案；跑 `tsc --noEmit`；做完标志：0 error。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | Rust `cargo test agent_bbs` 全通过 | 0 FAIL | `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md` | 载体：【单测】 |
| 2 | `agent-bbs.test.ts` 2 用例全通过 | 2/2 PASS | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 3 | `AgentBbsDialog.test.tsx` 2 用例全通过 | 2/2 PASS | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 4 | 类型门禁 | `tsc --noEmit` 0 error | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


