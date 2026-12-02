# 键盘走查 — TASK-024（七个新增界面）

环境：`pnpm --dir gui dev` @ http://localhost:5199，Chromium 1440×900，纯浏览器（无 Tauri IPC）。
方法：`Tab` 逐次按下并读取 `document.activeElement`，`Escape` 后检查浮层节点是否移除。
复现脚本：`docs/v1.4/evidence/TASK-024/keyboard-walk.py`（1-3）、
`docs/v1.4/evidence/TASK-024/keyboard-walk-rail.py`（4-7，走测量台 `/rail-probe.html`）。

| # | 界面 | Tab 可达 | 焦点留在浮层内 | Esc 可关 | 结论 |
|---|------|----------|----------------|----------|------|
| 1 | 模式菜单 composers.modes | 是（8 个停点） | 是 | 是 | PASS |
| 2 | 设置页 IM 三卡 settings.Channels | 是（10 个停点） | 是 | 是 | PASS |
| 3 | 设置页 P2P settings.Device Mesh | 是（10 个停点） | 是 | 是 | PASS |
| 4 | 右栏成本 rail.cost | 是（7 个停点） | 是 | 是 | PASS |
| 5 | 右栏工作区 rail.workspace | 是（9 个停点） | 是 | 是 | PASS |
| 6 | 右栏任务 rail.task | 是（7 个停点） | 是 | 是 | PASS |
| 7 | 右栏会话 rail.session | 是（9 个停点） | 是 | 是 | PASS |

## 明细

### 模式菜单（composers.modes）
菜单项 5 个：Goal、Hive、Conductor、Morphling、Autopilot
Tab 序列（含回环）：Hive → Conductor → Morphling → Autopilot → Goal → Hive → Conductor → Morphling

### 设置页 Channels
Tab 序列：Agent → Device Mesh → Runtime → Shortcuts → Feedback → About → Configure models first → Close → General → Models

### 设置页 Device Mesh
Tab 序列：Runtime → Shortcuts → Feedback → About → This device → Generate code → Pairing code → Address → Close → General

### 右栏四分区（rail.cost / workspace / task / session）
`RightRail` 挂在 `MainView` 内，只在有会话时渲染；纯浏览器模式没有 Tauri IPC，
`New chat` 创建不出会话，因此应用本体 `/` 到不了右栏。改用测量台
`http://localhost:5199/rail-probe.html`（`gui/rail-probe.html` + 
`gui/src/dev/rail-probe.tsx`）：挂真实 `RightRail` 容器与四个真实面板组件，
只注入桩数据（成本 fetcher、目录列表、任务条目、会话列表），不含业务捷径。

四个分区逐项实测（`keyboard-rail.json`）：
- roving tabindex：选中项 `aria-selected="true"` 且 `tabindex="0"`，其余 `-1`；
- `arrow-right` 切到下一个分区、`arrow-left` 回到原分区、`Home`/`End` 到首/末分区，
  焦点跟随选中项；
- 每个选中的 tab 都被 `aria-controls` 指向真实存在的 `role="tabpanel"`；
- Tab 走查期间焦点停点全部落在 `aside` 内且都有可读名称（会话分区搜索框此前只有
  placeholder，已补 `aria-label`，`SessionPanel.tsx`）；
- 窄视口（<900px）抽屉模式：backdrop 存在，`Escape` 后抽屉关闭且 backdrop 移除。

## 结论
7/7 界面 Tab 可达、焦点不逃逸、Esc 可关。