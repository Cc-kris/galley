# Round: 6 需求（2026-12-08）

仓库：/Users/mac/Documents/Dev/galley（main 线，gui=React/TS @ gui/src，core=Rust）

## 已定案的根因（有证据，勿重查）

### 需求 2/3：计划面板把普通输出当成计划
- 两个实例同时运行：
  - 正式 `/Applications/Galley.app` pid 13712 → `dist/assets/index-9FI8Jlf5.js`（旧 bundle）
  - 测试 `/Users/mac/Applications/Galley-v14-check.app` pid 43147 → `index-DjCq47tU.js`（已含 `h-[50vh]` 严格 fence）
- `gui/src/lib/ultraplan.ts`：
  - `parseVolunteeredPlan()` 严格：只认 ` ```ultraplan ` 且 bullets>1（hook 用这个，OK）
  - `parseUltraplanReply()` 宽松：fence → **任意 fenced block** → **裸 bullet 列表兜底**
- node 实测复现（/tmp/up.js）：把用户截图里的编号列表 / `!!!Error: HTTP 502 ...` 段落喂给两个解析器：
  - strict → `[]`（正确）
  - loose → 直接把 6 条需求、502 错误文本拆成“任务项”（错误）
- 结论：用户截图来自**正式版旧 bundle**，宽松解析是根因。v14-check 已修，但正式版没装。
- 待办：把 `parseUltraplanReply` 的兜底也收紧（只信 fence，最多保留“显式 fence 无语言”），并确认旧脏数据不会让卡片重现。

### 需求 1：三栏拖拽
- `MainView.tsx` L442-458：`<div className="relative flex min-h-0 flex-1">` → 中列 `<div className="relative flex min-h-0 flex-1 flex-col">`，**无 `min-w-0`、无最小宽度**。
- `RightRail.tsx`：`aside` 为 `relative shrink-0`，宽度经 `clampWidth()` 限制在 280–640。
- `right-rail-prefs.ts`：`RIGHT_RAIL_MIN_WIDTH=280 / MAX_WIDTH=640 / DEFAULT=360`，`snapWidth` 4px 取整。
- 现象解释：中列没 `min-w-0` 时 flex 子项按内容最小宽撑开 → 视觉上像被右栏“覆盖”；且无最小宽度 → 可被压到 0。
- 外三层：`AppShell.tsx` 用 react-resizable-panels，sidebar 14–30%，main ≥40%，窗口 min-w 960。
- 待办：中列 `min-w-0` + `minWidth`（如 480）+ 右栏宽度上限改为「容器宽 - 中列最小宽」动态；左栏（sidebar）已有 14% min，需确认拖到最小后停住。

### 需求 4/5：群聊历史 + 群聊绑定会话
- 待查：`f9937a9a feat(hive): add group chat` 是起点；`gui/src` 里群聊/store 结构。
- 目标：群聊与 session 绑定（A 会话的群聊/历史切到 B 不显示），并新增“群聊历史”入口。

### 需求 6：右上角入口三合一
- 现状：`RightRailTabs.tsx`（cost / workspace / task / session）。
- 目标：右上角为「工作区改动」「群聊」「浏览器（源文件 + 展示，源码可编辑）」三个入口。

## 施工纪律
- 不改 `/Applications/Galley.app`（13712 是用户的正式实例）。
- 改动落到源码 → `pnpm --filter gui test` + `tsc` → 构建 → 覆盖 v14-check 的 dist → 重启 v14-check（只退 43147 的进程）。
- 每步保持小步，先测再进下一步。