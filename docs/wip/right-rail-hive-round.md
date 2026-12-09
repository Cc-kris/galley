# 右栏 / 群聊 改造施工记录（main 线，gui/src）

## 现状结构（已核实）
- MainView.tsx 三栏；中列已加 min-w-0 + data-conversation-column
- right-rail-prefs.ts: MIN=280 MAX=640 DEFAULT=360，新增 CONVERSATION_MIN_WIDTH=420
- RightRail.tsx: 拖拽/窗口缩放时宽度上限 = 容器宽 - 420
- 群聊 = Hive BBS（非IM）：hive-board.ts invoke list_hive_instances/get_hive_board/post_hive_message，
  按 core 进程扫描 agent_bbs.py --cwd --port --key 分组；HiveBoardPane.tsx 5s 轮询
- 挂载：LocalFileWorkspace.tsx 的 hiveOpen useState + HiveBoardContext.Provider(给 header)
- 右上角：header/UtilityCluster.tsx = Hive(Users) + Changes + DisplayMenu + SOP + 设置
- LocalFileWorkspace 已有 sessionId，但 hiveOpen/hiveActiveCount 不按 session 隔离 ← 需求5根因

## 进度
1 ✅ 2 ✅ 3 ✅（tsc + 1088 tests 绿）
4 ✅ 5 ✅（tsc + 1198 tests 绿）
6 ✅ 全部完成（tsc + 1201 前端测试绿；已部署 v14-check 运行中）

### 6a 源码可编辑（✅ 完成，tsc + 1198 前端测试 + 7 条 Rust 测试绿）
- core/src/local_file.rs：LocalFileAction 新增 Write；LocalFileRequest 新增可选 content；
  写回只允许已存在的 text/markdown（markdown 也算，阅读面板主要在看它），
  仍受 MAX_TEXT_BYTES=2MB 限制、不接受"顺手创建新文件"，成功后直接回填 content 供前端当新基线
- gui/src/lib/local-files.ts：FileAction 加 "write"；accessLocalFile 带 content；新增 writeLocalFile()
- gui/src/components/conversation/reading/SourceEditor.tsx（新增）：草稿态 textarea，
  ⌘S 保存、还原按钮、未保存标记；保存失败保留草稿不丢字
- LocalFileWorkspace.tsx：header 加"编辑"铅笔按钮（仅文本类），源码模式下渲染 SourceEditor，
  保存后同步回 preview.content
- SourceEditor.test.tsx：4 条（保存/失败保留草稿/还原/未保存标记）
- 坑：vi.mock 里 writeLocalFile 与 accessLocalFile 同源时 mockImplementation 会被多次调用，
  用 mockImplementationOnce 才准

### 6b 右上角「浏览器」入口（✅ 完成）
- 新 lib/reading-panel-control.tsx：ReadingPanelContext { isOpen, available, lastPath, toggle(source) }
  —— 顶栏在会话列之外，只能通过 context 拿到阅读面板的开关与"最近打开的文件"
- LocalFileWorkspace：lastPath 按会话记（lastPathBySession），load() 成功后写入；
  readingControl 必须定义在 load 之后（否则 TS2448 used-before-declaration）；Provider 套在 HiveBoardContext 内
- 新 header/BrowserToggleButton.tsx（Phosphor Browser 图标，aria-pressed 表状态），
  在 UtilityCluster 里排在群聊按钮之前；开关顺序：工作区改动 → 浏览器 → 群聊 → 显示
- i18n 新增 browserPanel{open,close,noFile}（zh/en）；open 文案="浏览器：查看当前源文件与展示"
- TopBarIconButton 是原生 ButtonHTMLAttributes → 必须用 aria-label，不是 ariaLabel
- 测试坑：TooltipLabel 需要 Radix Provider；radix 会给 trigger 复制一个隐藏 button，
  所以断言用 container.querySelector('button[aria-pressed]')，别用 getByRole("button")；
  本项目没有全局 jest-dom matcher，用 .disabled / getAttribute 断言
- 部署：gui `npx vite build` → 覆盖
  ~/Applications/Sirius-v14-check.app/Contents/Resources/managed-ga/code/frontends/desktop/dist
  （旧目录改名 dist_bak_20261208 留底）→ kill -TERM 旧 pid → open -a 重开

### 6b 追补：顶栏入口不再有任何可用性限制（2026-12-08）
- 用户反馈「右上角只剩群聊+显示」→ 根因是两个入口按条件渲染（无仓库/无文件就不渲染）。
- 先改成常驻+置灰，用户再要求「把这两个限制解开，没必要」→ 现在：常驻、常可点。
- 点击语义：浏览器无 lastPath → 打开空面板（`localFiles.noFileOpen`）；工作区改动无仓库 → GitReviewPane 自带「选择仓库」。
- 代码清理：`changesAvailable` / `browserAvailable` 整条链（MainHeaderHost→MainHeader→UtilityCluster→两个按钮）全部移除，测试同步去掉旧 prop。
- 验证：`npx tsc --noEmit` 干净；vitest 135 文件 / 1201 用例全绿；bundle `index-WUwyK_LV.js` 含两条空状态文案；v14-check 重启为 pid 1863。
