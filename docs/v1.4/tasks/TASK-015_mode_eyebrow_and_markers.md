# TASK-015 模式参数行与运行标记

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-015 | P1 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-013 **未实现**、TASK-014 **未实现**（armed 状态来源） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/conversation/ComposerModeEyebrow.tsx`（新建，从 `ComposerGoalEyebrow.tsx` 泛化而来）
  2. `gui/src/components/conversation/ComposerModeEyebrow.test.tsx`（新建）
  3. `gui/src/components/conversation/ModeRunMarkers.tsx`（新建，从 `GoalRunMarkers.tsx` 泛化）
  4. `gui/src/components/conversation/ModeRunMarkers.test.tsx`（新建）
  5. `gui/src/components/conversation/Composer.tsx`（用新模式行替换原 Goal eyebrow）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-015/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`。
- **一句话任务**：选中任何模式后，输入框上方显示「模式图标 + 模式名 + 该模式参数控件」，运行中在会话里显示可停止的模式标记。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户 2026-11-29 追加需求第 1 条；方案 §3.3.1「交互规则 2/8」。
> "把蜂群、hive、conductor等所有的模式，都收到聊天窗口，goal的入口，点击后列出所有模式，包括goal"

## 1.2 页面结构
1. 参数行（eyebrow，位于输入框正上方，高 24px）：
   - 左侧：模式图标（12px）+ 模式名（`text-[11px] font-medium uppercase tracking-[0.06em] text-brand-strong`）。
   - 右侧：该模式的参数控件（右对齐）：
     - Goal：预算轮盘按钮（沿用 `GoalCeilingWheel`，显示 `不限` 或 `30m`）。
     - 蜂群：worker 数（`SegmentedControl` 3/5/8 或数字微调）+ 远端下拉（`select`，选项来自 Hive remotes；为空时显示 `本机`）。
     - Conductor：任务名输入（宽 120px）+ 剧本按钮（点开小 popover 输入多行）。
     - Morphling：目标输入（宽 160px，占位 `URL 或技能名`）。
     - 自主运行：seed 输入（宽 120px，占位 `可选`）。
   - 最右：`X` 图标按钮取消 armed（等价于菜单再点一次）。
2. 运行标记（消息列表内）：
   - 形状沿用现有 Goal 运行标记：左侧模式图标 + 模式名 + 关键参数摘要（如 `蜂群 · 3 workers · 本机`）+ 右侧「停止」文字按钮。
   - 状态：`运行中`（脉冲点）、`已停止`（灰）、`已完成`（勾）。

## 1.3 业务逻辑
1. `ComposerModeEyebrow` props：`{ mode, params, onChange, onClear, disabled }`；按 `mode.params[].kind` 渲染对应控件，控件值变化回调 `onChange(key, value)`。
2. 参数校验：`number` 越界时 clamp 到 min/max 并在控件旁显示 1.5 秒提示（`1~16`）；`text` 超过 200 字截断。
3. `ModeRunMarkers` 数据源：会话运行态 store（goal 已有；GA 模式由 TASK-016 回传状态后写入同结构）；无数据时不渲染。
4. 停止：点「停止」调用现有停止能力（goal 走原生 stop；GA 模式走 facade `stop`），成功后标记变 `已停止`。
5. 同一会话多个历史标记按时间顺序堆叠，只保留最近 3 条可折叠。

## 1.4 文案（逐字）
- eyebrow：模式名同 TASK-013 文案；`不限` / `No limit`；`本机` / `Local`；占位 `URL 或技能名` / `URL or skill`、`可选` / `Optional`、`任务名` / `Task name`、`剧本` / `Script`
- 标记：`运行中` `已停止` `已完成` / `Running` `Stopped` `Done`；按钮 `停止` / `Stop`
- 越界提示：`范围 {min}~{max}` / `Range {min}–{max}`

## 1.5 边界与异常
- 参数为空且必填（hive.workers）：发送时用默认值 3，不阻断发送。
- 蜂群远端列表为空：下拉只有「本机」一项，不报错。
- 停止失败（facade 超时）：标记保持 `运行中` 并 toast「停止请求超时，稍后重试。」
- 运行标记数据缺失字段（旧会话）：只显示模式名，不显示参数摘要。

## 1.6 禁止事项
- 禁止为每个模式写一套独立参数组件文件（统一在 eyebrow 内按 `kind` 分支渲染）。
- 禁止新增颜色 token 表达状态（用既有 `text-brand-strong`/`text-ink-muted`）。
- 禁止在标记里放长文本按钮（停止按钮只用文字，不加边框）。

# 第二部分：任务细项
1. 从 `ComposerGoalEyebrow.tsx` 抽出通用结构 → 写 `ComposerModeEyebrow.tsx`（保留 Goal 轮盘为 `kind="wheel"` 分支）；做完标志：Goal armed 行为与改造前一致（回归用例 3 条）。
2. 写 `kind` 分支渲染：`number`（含 clamp）、`text`、`select`、`wheel`；做完标志：四类控件单测各 1 条。
3. 写 `ModeRunMarkers.tsx`：三态 + 停止回调 + 最近 3 条折叠；做完标志：单测 4 条绿。
4. 在 `Composer.tsx` 接入 eyebrow（替换 Goal 专用行，Goal 仍走同一组件）；做完标志：手选蜂群出现参数行。
5. 接停止能力（goal 原生 / GA facade 两分支，facade 未就绪时按钮置灰 + tooltip）；做完标志：单测断言两分支调用不同函数。
6. 证据落盘：单测日志 + 五种模式 eyebrow 的 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 五种模式 eyebrow 均可渲染 | 5/5 DOM 快照存在 | `evidence/TASK-015/eyebrow/*.html` | 【检查】 |
| 2 | Goal 行为回归 | 3/3 用例（轮盘显示/取消/预算传递） | `evidence/TASK-015/eyebrow-test.log` | 【单测】 |
| 3 | number 越界 clamp | 3/3 用例（低于/高于/正常） | 单测断言 | 【单测】 |
| 4 | text 超 200 字截断 | 1/1 用例长度 = 200 | 单测断言 | 【单测】 |
| 5 | 运行标记三态渲染 | 3/3 用例 | `evidence/TASK-015/marker-test.log` | 【单测】 |
| 6 | 停止按钮两分支调用正确 | 2/2 用例 | 单测 spy 断言 | 【单测】 |
| 7 | 历史标记最多 3 条 | 5 条数据渲染 3 条 | 单测断言 | 【单测】 |
| 8 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-015/style-grep.txt` | 【脚本】 |
