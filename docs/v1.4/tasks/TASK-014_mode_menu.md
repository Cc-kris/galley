# TASK-014 模式菜单：Goal 按钮改造 + 列出全部模式

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-014 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-013 **未实现**（菜单项数据源） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/conversation/ModeMenu.tsx`（新建）
  2. `gui/src/components/conversation/ModeMenu.test.tsx`（新建）
  3. `gui/src/components/conversation/ComposerActionSlot.tsx`（把 Target 按钮改为模式入口，保留原 Goal armed 的发送语义）
  4. `gui/src/components/conversation/Composer.tsx`（承载 armed 状态与发送时注入文本）
  5. `gui/src/lib/composer-mode.ts`（新建：armed 状态与发送注入的纯逻辑）+ `.test.ts`
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-014/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`、`pnpm lint`；菜单交互用 React Testing Library 断言 DOM 与回调。
- **一句话任务**：把输入框右侧的 Goal 按钮改成模式入口，点开列出五个模式（Goal 在第一位），选中后 armed 并在发送时注入对应文本。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户 2026-11-29 追加需求第 1 条；方案 §3.3.1。
> "把蜂群、hive、conductor等所有的模式，都收到聊天窗口，goal的入口，点击后列出所有模式，包括goal"

## 1.2 页面结构
1. 触发按钮：`ComposerActionSlot.tsx` 里的 `Target` 图标按钮（现状：Goal armed 时高亮、点击取消）。改造后：
   - 未选模式：`Target` 图标，tooltip `模式`。
   - 已选模式：图标换成该模式图标并高亮（`text-brand-strong`），tooltip 显示模式名。
2. 弹出层（Radix `Popover`）：宽度与输入框同宽（min 260px，max 380px），`side="top"`，`align="end"`，与 Composer 上沿间距 6px。
3. 菜单结构：
   - 顶部小字标题 `模式`（`text-[11px] uppercase tracking-[0.06em] text-ink-muted`）。
   - 五个条目：图标（14px）+ 名称 + 说明（`text-[11px] text-ink-muted`，单行省略）+ 右侧选中标记（`Check` 图标，仅 armed 项显示）。
   - 分隔线后一行提示：`选好模式后直接输入内容回车。`（`text-[11px] text-ink-muted`）。
4. 置灰项：`text-ink-muted` + 不响应点击 + tooltip 说明原因；运行中项显示「运行中」徽标。

## 1.3 业务逻辑
1. armed 状态存 Composer 局部 state（`armedMode: ModeId | null` + `modeParams`），并同步到 `composer-mode.ts` 的纯函数中计算发送内容。
2. 交互：
   - 点条目：未 armed 或点其它条目 → armed 为该模式、菜单关闭；点当前 armed 条目 → 取消 armed。
   - armed 变化时清空上一模式参数（恢复默认值）。
   - 互斥：任一时点只有一个 `armedMode`。
3. 发送注入：`buildSubmitPayload(armedMode, params, draftText)` 返回 `{ text }`：
   - `armedMode` 为空 → 原文。
   - `transport="native"`（goal）→ 原文 + 携带 `goalBudgetMinutes`（沿用现有 goal 参数传递方式，不改发送结构）。
   - `transport="ga"` → `serializeModeInvocation(...)` 结果 + 空格 + 原文（原文为空时不留尾随空格）。
4. 置灰条件：`requires="ga-runtime"` 且运行时状态非 ready（读现有运行时状态 store）；运行中（当前会话该模式在跑）禁止切换。
5. 键盘：菜单打开后 `↑/↓` 移动、`Enter` 选中、`Esc` 关闭；菜单项为 `role="menuitem"`，容器 `role="menu"`。

## 1.4 文案（逐字）
- 按钮 tooltip：`模式` / `Mode`
- 菜单标题：`模式` / `Modes`
- 底部提示：`选好模式后直接输入内容回车。` / `Pick a mode, then type and press Enter.`
- 置灰原因：`需要 GA 运行时` / `Requires the GA runtime`
- 运行中徽标：`运行中` / `Running`

## 1.5 边界与异常
- 运行时状态未知（首次启动未探测）：按未就绪处理（置灰），避免点了没反应。
- 菜单打开时输入框获得焦点：菜单保持打开（不因焦点移动关闭），点击外部才关闭。
- armed 状态下切换会话：armed 复位（模式不跨会话沿用）。
- 移除 armed 后再发送：发送原文，无前缀（1 条单测固定）。

## 1.6 禁止事项
- 禁止为每个模式单独做按钮/页面（必须一个入口 + 一个菜单）。
- 禁止自绘浮层（必须 Radix Popover），禁止自定义动画与阴影。
- 禁止把模式名硬编码在组件内（读 `MODES`）。

# 第二部分：任务细项
1. 写 `composer-mode.ts`：`armMode`、`clearMode`、`buildSubmitPayload`、`isModeDisabled`；做完标志：单测 7 条绿。
2. 写 `ModeMenu.tsx`：Popover + 五条目 + 键盘 + 置灰；做完标志：单测断言条目数、顺序、点击回调。
3. 改 `ComposerActionSlot.tsx`：按钮图标/tooltip 随 armed 变化，点击打开菜单；保留原「armed 时点击取消」语义映射到菜单项。
4. 改 `Composer.tsx`：持有 armed 状态、切会话复位、发送时用 `buildSubmitPayload`；做完标志：单测断言三种发送文本。
5. 接运行时状态置灰；做完标志：单测两分支（ready / 非 ready）。
6. 证据落盘：单测日志 + 菜单打开态 DOM 快照（含置灰项）。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 菜单列出 5 项且首项为 Goal | 5/5，首项 label 命中 | `evidence/TASK-014/menu-dom.html` | 【单测】 |
| 2 | 点击条目 armed 并关闭菜单 | 5/5 条目各 1 次 | `evidence/TASK-014/menu-test.log` | 【单测】 |
| 3 | 再次点击取消 armed | 1/1 用例 | 单测断言 | 【单测】 |
| 4 | 切换模式清空上一模式参数 | 3/3 用例参数回默认 | 单测断言 | 【单测】 |
| 5 | 四种发送文本正确（无模式/原生/GA 带参/GA 空参） | 4/4 逐字相等 | 单测断言 payload.text | 【单测】 |
| 6 | GA 运行时未就绪时四模式置灰 | 4/4 `aria-disabled=true` | `evidence/TASK-014/menu-dom.html` | 【单测】 |
| 7 | 切会话 armed 复位 | 1/1 用例 | 单测断言 | 【单测】 |
| 8 | 无自绘浮层与硬编码颜色 | 命中 0 处（无 `style={{`、无 `#`） | `evidence/TASK-014/style-grep.txt` | 【脚本】 |
| 9 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-014/typecheck.log` | 【检查】 |
