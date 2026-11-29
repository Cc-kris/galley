# TASK-008 工作区注册表、文件树与任务/会话分区

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-008 | P1 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-006 **未实现**（外壳 mock） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/conversation/workspace/WorkspacePanel.tsx`（新建）
  2. `gui/src/components/conversation/workspace/TaskPanel.tsx`（新建）
  3. `gui/src/components/conversation/workspace/SessionPanel.tsx`（新建）
  4. `gui/src/components/conversation/workspace/FileTree.tsx`（新建）
  5. `gui/src/lib/workspaces.ts`（新建：注册表读写 + 路径规范化纯函数）+ `.test.ts`
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 测试：`WorkspacePanel.test.tsx`、`FileTree.test.tsx`（新建）
  8. 证据目录：`docs/v1.4/evidence/TASK-008/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`；文件系统读取用现有 core 命令（若仓库已有目录列举命令则复用，不新增命令）。
- **一句话任务**：右栏「工作区」里能登记/移除项目目录并展示文件树，「任务」显示当前会话的计划条目，「会话」列出本机会话并支持摘要。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条；功能清单 C-06/C-07/C-08。
> "右侧工作区要弄回来"

## 1.2 页面结构
1. 工作区分区：顶部一行「添加目录」按钮（`FolderOpen` 图标）+ 已登记目录列表（每项：目录名 + 路径 + 两个图标按钮：在文件管理器打开、移除）；点目录展开文件树（懒加载，展开一层读一层）。
2. 点击文件：若为文本类（<1MB）在右栏内预览前 200 行；否则提示「文件较大，已用系统默认程序打开」。
3. 任务分区：当前会话的计划条目列表（读会话 plan/todo 数据源，若无则空态）；每条含状态点（待办/进行中/完成）与文本。
4. 会话分区：本机会话列表（标题 + 相对时间 + 消息数），点击切换当前会话；顶部搜索框按标题过滤。
5. 三个分区共用顶部小标题风格（`text-[11px] uppercase tracking-[0.06em] text-ink-muted`）。

## 1.3 业务逻辑
1. `workspaces.ts`：`normalizePath`（去尾斜杠、`~` 展开、相对转绝对）、`addWorkspace(list, path)`（去重、最多 12 个）、`removeWorkspace`。
2. 持久化：与右栏 prefs 同机制（本地存储），键 `rightRail.workspaces`（字符串数组）、`rightRail.expandedPaths`（展开状态数组）。
3. 文件树：每层最多渲染 200 项，超出提示「还有 N 项未显示」；目录名后缀 `/`，隐藏以 `.` 开头的项（除非勾选「显示隐藏文件」，本期不做开关，直接隐藏）。
4. 任务分区数据源：读当前会话已有的计划数据（若 store 无该字段，则本卡只渲染空态并在卡片头标注依赖，不新造数据源）。
5. 会话列表：复用现有会话 store 的数据，不新增查询。

## 1.4 文案（逐字）
- `添加目录` / `Add folder`；`移除` / `Remove`；`在访达中显示` / `Reveal in Finder`
- 工作区空态：`还没有登记目录。添加一个项目文件夹开始。` / `No folders yet. Add a project folder to start.`
- 任务空态：`这个会话还没有计划。` / `No plan in this session yet.`
- 会话搜索占位：`搜索会话` / `Search sessions`
- 文件过大：`文件较大，已用系统默认程序打开。` / `Large file opened in the default app.`

## 1.5 边界与异常
- 目录不存在（被删除）：列表项显示为灰色 + 文案「目录不存在」，点击展开给提示不崩溃。
- 重复添加同一路径：不新增，列表项短暂高亮（300ms）。
- 权限不足读取目录：该项显示「无法读取」并保留在列表。
- 第 13 个目录：按钮置灰 + tooltip「最多登记 12 个目录」。

## 1.6 禁止事项
- 禁止在 GUI 侧直接调用 Node/tauri `fs` 读目录而绕过现有命令层（保持一条 IO 通道）。
- 禁止新建独立的文件树组件库。
- 禁止把会话列表做成右侧二级弹窗。

# 第二部分：任务细项
1. 写 `workspaces.ts` 三个纯函数 + 单测 5 条（规范化、去重、上限、移除、空列表）。
2. 写 `FileTree.tsx`：懒加载 + 200 项上限 + 点击回调；单测用假目录数据。
3. 写 `WorkspacePanel.tsx`：登记列表 + 展开 + 文件预览区；接 `workspaces.ts`。
4. 写 `TaskPanel.tsx`：读计划数据，空态兜底；不新增数据源。
5. 写 `SessionPanel.tsx`：列表 + 搜索过滤（纯前端 filter，单测 3 条）。
6. 文案键中英补齐；证据落盘单测日志 + 三个分区 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 路径规范化 4 种输入结果正确 | 4/4 期望字符串相等 | `evidence/TASK-008/workspaces-test.log` | 【单测】 |
| 2 | 重复添加不新增且高亮 | 列表长度 1，二次添加后仍 1 | 单测断言 | 【单测】 |
| 3 | 超过 12 个目录按钮置灰 | 12/12 后置灰，1/1 用例 | 单测断言 | 【单测】 |
| 4 | 文件树单层最多 200 项 | 造 250 项：渲染 200 + 提示 1 行 | `evidence/TASK-008/tree-test.log` | 【单测】 |
| 5 | 任务分区无数据走空态 | 1/1 用例 | 单测断言 | 【单测】 |
| 6 | 会话搜索过滤正确 | 3/3 用例（命中/不命中/空查询） | 单测断言 | 【单测】 |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-008/style-grep.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-008/typecheck.log` | 【检查】 |
