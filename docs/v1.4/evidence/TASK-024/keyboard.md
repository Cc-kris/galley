# 键盘走查 — TASK-024（七个新增界面）

环境：`pnpm --dir gui dev` @ http://localhost:5199，Chromium 1440×900，纯浏览器（无 Tauri IPC）。
方法：`Tab` 逐次按下并读取 `document.activeElement`，`Escape` 后检查浮层节点是否移除。
复现脚本：`docs/v1.4/evidence/TASK-024/keyboard-walk.py`。

| # | 界面 | Tab 可达 | 焦点留在浮层内 | Esc 可关 | 结论 |
|---|------|----------|----------------|----------|------|
| 1 | 模式菜单 composers.modes | 是（8 个停点） | 是 | 是 | PASS |
| 2 | 设置页 IM 三卡 settings.Channels | 是（10 个停点） | 是 | 是 | PASS |
| 3 | 设置页 P2P settings.Device Mesh | 是（10 个停点） | 是 | 是 | PASS |
| 4 | 右栏成本 rail.cost | SKIP | — | — | SKIP |
| 5 | 右栏工作区 rail.workspace | SKIP | — | — | SKIP |
| 6 | 右栏任务 rail.task | SKIP | — | — | SKIP |
| 7 | 右栏会话 rail.session | SKIP | — | — | SKIP |

## 明细

### 模式菜单（composers.modes）
菜单项 5 个：Goal、Hive、Conductor、Morphling、Autopilot
Tab 序列（含回环）：Hive → Conductor → Morphling → Autopilot → Goal → Hive → Conductor → Morphling

### 设置页 Channels
Tab 序列：Agent → Device Mesh → Runtime → Shortcuts → Feedback → About → Configure models first → Close → General → Models

### 设置页 Device Mesh
Tab 序列：Runtime → Shortcuts → Feedback → About → This device → Generate code → Pairing code → Address → Close → General

### 右栏四分区为何 SKIP
`RightRail` 挂在 `MainView` 内，只在有会话时渲染；纯浏览器模式没有 Tauri IPC，
`New chat` 创建不出会话（点击后下次打开仍无 `role=tablist`），因此右栏在 DevTools
协议下无法到达。收口时须在桌面端真实会话中补测这 4 项。
