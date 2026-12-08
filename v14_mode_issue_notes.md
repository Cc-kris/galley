# v1.4 模式问题排查笔记（2026-12-04）

## 用户报告
验收包 Galley-v14-check：1) 没有「计划模式」；2) 除 Goal 外其他模式（hive/conductor/morphling/autorun）用不了。

## 代码事实（gui/src）
1. `lib/modes.ts` 的 `MODE_IDS` 只有 5 个：goal / hive / conductor / morphling / autorun。
   → **从来没有「计划模式」**。需求清单（docs/v1.4/v1.4_feature_list_20261126_V1.md）里
   模式卡是 D-09/D-10，只有上述 5 个；与「计划」相关的只有 D-08 `/ultraplan`（P2）。
2. 门控：`components/conversation/ComposerModeMenu.tsx:165`
   `runtimeBlocked = getMode(id).requires === "ga-runtime" && !gaRuntimeReady`
   → unavailable → aria-disabled + opacity-45 + 点击直接 return。
3. `gaRuntimeReady` 来自 `components/screens/MainView.tsx:225`：
   `activeSessionId ? useRuntimeStore.byId[activeSessionId]?.bridgeStatus : undefined` === "connected"。
   - 无 activeSessionId → undefined → false → 四模式全灰。
   - bridge 只在 `activateSession` 时 spawn（lifecycle-slice.ts:348-431），新会话首次进入前是 "idle"。
   - 所以**首次打开/新建会话时菜单里四个 GA 模式必然全灰**，Goal 仍可选（requires: null）。
4. 附加坑（项目记忆已记）：点菜单项只改 draft，必须再点「启用」才 setArmedMode。

## 待验证
- 隔离实例里 bridge 已 connected（ps 有 workbench_bridge pid 79862），此时菜单是否仍灰？
  → 若仍灰，说明 gaRuntimeReady 取的是「当前会话」的 bridge，而不是「任一会话」，或者桥
    connected 后 MainView 未重渲染。
- 「计划模式」是否要新增（GA 侧 ga.py 有原生 in_plan_mode / enter_plan_mode，但没有对应 UI 入口）。

## 环境
- 包：/Users/mac/Applications/Galley-v14-check.app（pid 75559，bundleID app.galley.v14）
- 隔离 HOME：~/Galley-v14-preview/home
- 隔离库：~/Galley-v14-preview/home/Library/Application Support/app.galley/workbench.db
- 源码仓库：/Users/mac/Documents/Dev/galley（分支 feature/ga-parity，HEAD a1c981d4）
- 脱敏坑：工具回显把字符串 "ga-runtime" 显示成 "n"，grep 结果不可信，需 python 直读文件。
