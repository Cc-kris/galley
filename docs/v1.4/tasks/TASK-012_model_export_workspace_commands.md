# TASK-012 `/model`、`/export`、`/workspace` 三命令

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-012 | P1 | 功能卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-009 **未实现**（菜单入口）、TASK-008 **未实现**（工作区列表，本卡先读预填存储） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/slash-actions.ts`（新建：三条命令的本地执行逻辑）
  2. `gui/src/lib/slash-actions.test.ts`（新建）
  3. `gui/src/components/conversation/ModelPickerDialog.tsx`（新建，若已有同类模型选择弹层则复用其组件并在卡内注明复用点）
  4. `gui/src/components/conversation/ExportDialog.tsx`（新建）
  5. `gui/src/lib/i18n.tsx`（新增文案键）
  6. 证据目录：`docs/v1.4/evidence/TASK-012/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`。
- **一句话任务**：三条本地命令都有真实效果——`/model` 弹模型选择、`/export` 导出当前会话、`/workspace` 管理登记目录，全部走现有核心能力不新造数据源。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条；功能清单 C-13/C-14/C-15。
> "右侧工作区要弄回来，/continue、代码审查命令"（其余命令为还原 GA 侧同名能力的补齐项）

## 1.2 页面结构
1. `/model`：弹出模型选择对话框（列表 + 当前选中态 + 确认）。确认后：本轮及后续轮使用该模型；对话框内一行提示「只影响这个会话」。
2. `/export`：弹出导出对话框（格式单选 `Markdown` / `JSON`、范围单选 `全部` / `最近 50 条`），确认后走系统保存对话框。
3. `/workspace`：不弹框，直接在右栏「工作区」分区聚焦目录列表并高亮「添加目录」按钮 1.5 秒；右栏收起时先展开。

## 1.3 业务逻辑
1. `/model`：读现有 providers/模型配置（复用现有 store），确认后调用现有「切换会话模型」能力（若已存在同义命令则复用，不新增后端命令）；无可用模型时提示「还没有配置模型。」并给出跳设置入口。
2. `/export`：从现有消息 store 取消息 → 转 Markdown（角色小标题 + 正文 + 代码块保留）或 JSON（原样结构）→ 走现有保存对话框（Tauri dialog）落盘；文件名 `galley-{会话标题}-{YYYYMMDD-HHmm}.md`。
3. `/workspace`：见 1.2.3；若右栏不可用（窗口过窄）则提示「先放大窗口。」
4. 三条命令执行后：输入框内的 `/model` 等文本被清空（不发送成消息）；若用户带参数（如 `/export json`）则直接使用该参数跳过对话框对应选择。

## 1.4 文案（逐字）
- `/model` 标题：`这个会话使用哪个模型` / `Model for this session`；确认 `使用` / `Use`；提示 `只影响这个会话。` / `Affects this session only.`
- `/export` 标题：`导出会话` / `Export session`；格式 `Markdown` `JSON`；范围 `全部` `最近 50 条`；确认 `导出` / `Export`
- 导出成功 toast：`已导出到 {文件名}` / `Exported to {file}`
- `/workspace` 无右栏：`先放大窗口再管理工作区。` / `Widen the window to manage folders.`
- 无模型：`还没有配置模型。` + `去设置` / `No models configured.` + `Open settings`

## 1.5 边界与异常
- 空会话 `/export`：提示「这个会话还没有内容。」不弹保存框。
- 保存目录无权限：提示「无法写入这个位置，换一个目录。」
- `/model` 选择与当前相同：直接关闭，不产生请求。
- `/workspace` 连续触发：高亮动画只跑一次，不叠加定时器。

## 1.6 禁止事项
- 禁止为 `/export` 新写文件写入通道（必须走现有保存对话框 + 现有文件写命令）。
- 禁止 `/model` 改全局默认模型（只改本会话）。
- 禁止三条命令在注册表里重复登记（统一由 TASK-009 注册表提供条目，本卡只实现执行体）。

# 第二部分：任务细项
1. 写 `slash-actions.ts`：`runSlashAction(name, args, ctx)` 分发三条命令；做完标志：单测 6 条绿（三条正常 + 三条异常）。
2. 实现 `/model`：复用现有模型 store 与切换能力，新建或复用选择弹层；做完标志：选择后会话 store 的模型字段变更。
3. 实现 `/export`：写 `toMarkdown` / `toJson` 两个纯函数 + 单测（含代码块、含图片消息）；接保存对话框。
4. 实现 `/workspace`：通过右栏 store 展开并高亮；做完标志：单测断言 store 动作被调用。
5. 把三条命令从「发送文本」改为「本地执行 + 清空输入」（在 TASK-009 的发送钩子里按 name 分发）；做完标志：输入 `/model` 回车不再产生消息。
6. 证据落盘：单测日志 + 导出样例文件（一个 md、一个 json）。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 三条命令均本地执行不产生消息 | 3/3 用例消息数 +0 | `evidence/TASK-012/actions-test.log` | 【单测】 |
| 2 | Markdown 导出结构正确 | 4 类消息 4/4 断言（标题/正文/代码块/分隔） | `evidence/TASK-012/sample.md` | 【单测】 |
| 3 | JSON 导出字段完整 | 5/5 字段存在 | `evidence/TASK-012/sample.json` | 【单测】 |
| 4 | 切模型只改当前会话 | 全局默认值不变（差 0） | 单测断言两个 store 字段 | 【单测】 |
| 5 | 空会话导出被拦截 | 1/1 用例 | 单测断言未调用保存对话框 | 【单测】 |
| 6 | `/workspace` 调用右栏展开动作 | 动作次数 = 1 | 单测 spy 计数 | 【单测】 |
| 7 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-012/typecheck.log` | 【检查】 |
| 8 | 真实导出文件可打开 | 2/2 文件非空且可解析 | 证据目录两个样例文件 | 【检查】 |
