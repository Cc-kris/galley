# TASK-009 斜杠命令注册表与输入补全菜单

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-009 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-013 **未实现**（模式命令项先按注册表接口留空实现，TASK-013 落地后接入） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/slash-commands.ts`（新建：命令注册表 + 匹配纯函数）
  2. `gui/src/lib/slash-commands.test.ts`（新建）
  3. `gui/src/components/conversation/ComposerSlashMenu.tsx`（新建：补全菜单）
  4. `gui/src/components/conversation/ComposerSlashMenu.test.tsx`（新建）
  5. `gui/src/components/conversation/Composer.tsx`（接入菜单：输入 `/` 触发、键盘上下选择、Enter 填充）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-009/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`；匹配逻辑为纯函数，单测直接跑。
- **一句话任务**：在输入框里打 `/` 就弹出命令菜单，键盘可选、回车填充，命令清单集中登记在 `slash-commands.ts` 一处。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条；功能清单 C-10。
> "右侧工作区要弄回来，/continue（继续上次中断的任务）、（代码审查命令）"

## 1.2 页面结构
1. 触发：输入框内容以 `/` 开头，且 `/` 位于行首或空白后；菜单浮在输入框上方（`Popover` 定位到 Composer 上沿 8px）。
2. 菜单项：图标 + 命令名（等宽字体）+ 一句话说明（右对齐，`text-ink-muted`）；最多显示 6 项，超出滚动（`scroll-fade`）。
3. 选中项有背景 `bg-elevated`；键盘 `↑/↓` 移动、`Tab` 或 `Enter` 填充、`Esc` 关闭。
4. 无匹配时显示一行「没有匹配的命令」+ 提示可继续输入按回车原样发送。

## 1.3 业务逻辑
1. 注册表条目结构：
   ```ts
   interface SlashCommand {
     name: string;            // 不含斜杠，如 "continue"
     argsHint: string;        // 如 "[目标]"，无参数为 ""
     descKey: string;         // i18n key，中英各一句
     icon: Icon;              // Phosphor
     source: "native" | "ga" | "mode";
     disabledReason?: "ga-runtime" | null;
   }
   ```
2. 首批登记 8 条：`continue`、`review`、`model`、`export`、`workspace`（native）、`update`、`autorun`、`morphling`（ga）；`source="mode"` 的条目由 TASK-013 注册表提供，`getSlashCommands()` 时合并（同一 name 去重，native 优先）。
3. 匹配：`filterCommands(commands, query)` —— 前缀匹配优先，其次包含匹配；大小写不敏感；返回列表按 `prefix` 分组再按 name 字典序。
4. 填充：选中后把输入框内容替换为 `/<name> `（带尾随空格）并聚焦，光标在末尾；不自动发送。
5. 发送判定：用户回车时若输入以 `/` 开头且命令存在于注册表，按普通文本发送（由后端/GA 解析），GUI 不做命令拦截（保持与 GA 斜杠语义一致）。

## 1.4 文案（逐字）
- 标题行（菜单顶部小字）：`命令` / `Commands`
- 说明（逐条）：`继续上一次被中断的任务` / `Resume the interrupted task`；`审查当前工作区的改动` / `Review changes in the workspace`；`切换本轮模型` / `Switch model for this turn`；`导出当前会话` / `Export this session`；`管理工作区目录` / `Manage workspace folders`；`更新 GA 运行时组件` / `Update GA runtime components`；`进入自主运行模式` / `Enter autonomous mode`；`启用 Morphling 蒸馏` / `Enable Morphling distillation`
- 无匹配：`没有匹配的命令` / `No matching commands`

## 1.5 边界与异常
- 输入 `/` 后紧跟空格：不弹菜单（视为普通文本）。
- 输入 `/c` 有唯一匹配：仍显示菜单（不做自动填充），避免误触。
- 菜单打开时点击输入框外：关闭菜单，保留输入。
- 中文输入法组合中（`compositionstart`~`compositionend`）：不触发菜单，避免打断候选词。

## 1.6 禁止事项
- 禁止在 Composer 里散写命令名字符串（一律读注册表）。
- 禁止菜单拦截发送或劫持回车做命令执行（本期只做文本填充）。
- 禁止新增浮层动画。

# 第二部分：任务细项
1. 写 `slash-commands.ts`：类型、`NATIVE_COMMANDS`（5 条）、`GA_COMMANDS`（3 条）、`filterCommands`；做完标志：单测 6 条绿（前缀/包含/大小写/空查询/无匹配/去重）。
2. 写 `ComposerSlashMenu.tsx`：列表渲染 + 键盘操作 + 选中态；做完标志：单测断言方向键与回车回调参数。
3. 接 Composer：在 onChange 里解析当前 token 是否 `/xxx`，控制菜单开关；处理 composition 事件；做完标志：手打 `/` 出现菜单、`Esc` 关闭。
4. 合并 mode 来源（TASK-013 未落地时 `getSlashCommands()` 直接返回静态 8 条 + 空数组）；做完标志：函数签名与测试固定。
5. 补文案键中英；做完标志：无硬编码中文（grep 断言）。
6. 证据落盘：单测日志 + 菜单 DOM 快照到 `docs/v1.4/evidence/TASK-009/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 匹配函数 6 种场景结果正确 | 6/6 用例 | `evidence/TASK-009/slash-test.log` | 【单测】 |
| 2 | 注册表首批 8 条命令齐全 | 8/8 name 命中 | 单测断言列表长度与 name 集合 | 【单测】 |
| 3 | 键盘上下移动与回车填充 | 3 次按键 3/3 回调参数正确 | 单测断言 `onFill` 入参 | 【单测】 |
| 4 | 输入 `/` 触发、`/ ` 不触发、Esc 关闭 | 3/3 用例 | 单测断言菜单可见性 | 【单测】 |
| 5 | 中文输入法组合期不触发 | 1/1 用例（composition 事件序列） | 单测断言菜单保持关闭 | 【单测】 |
| 6 | 回车不拦截发送 | 1/1 用例：`/continue` 原样进入发送回调 | 单测断言 onSubmit 入参 | 【单测】 |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-009/style-grep.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-009/typecheck.log` | 【检查】 |
