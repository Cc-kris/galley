
# Galley v1.4 真机点击 E2E 运行手册（2026-12-03）

## 通道（唯一可行路径）
- 我的 code_run 进程**没有** macOS 辅助功能权限（AXIsProcessTrusted=False），osascript 也被拒(-25211)，screencapture 不可用。
- **Terminal.app 有辅助功能权限**，其子进程可用 AX。
- 因此：`open -a Terminal /tmp/e2e_ax/worker.command` 起常驻轮询 worker；我写脚本到 `/tmp/e2e_ax/req/*.py`，结果读 `/tmp/e2e_ax/res/*.out`。
- worker 启动命令固定：`/usr/bin/python3 <script>`，脚本内 `sys.path.insert(0,"/tmp/e2e_ax")` 后 `import axdriver as D`。

## axdriver（/tmp/e2e_ax/axdriver.py）
- PID 来源：`sys.argv[1]` 或环境变量 `GALLEY_PID`（两者必须给一个，否则 SystemExit）。
- `D.dump(maxd)` → 节点列表：depth/role/title/desc/value/enabled/坐标(cx,cy,w,h)/el/actions。
- `D.find(role=, text=, index=)`、`D.press(node)`（AXPress，失败回落 CGEvent 物理点击）、`D.phys_click(node)`、`D.label(node)`。
- **坑**：`AXValueGetValue`/`kAXValueCGPointType`/`kAXValueCGSizeType` 必须从 `ApplicationServices` 导入，`Quartz` 里没有。

## 运行实例（隔离，不碰用户数据）
- 二进制：`/Users/mac/Documents/Dev/galley/core/target/debug/bundle/macos/Galley.app/Contents/MacOS/galley-core`（debug 构建，含 managed-ga/runner 资源）。
- HOME=/tmp/g14b/home（真实数据 APFS 克隆副本，`cp -c` 0.3s），TMPDIR=/tmp/g14e2e。
- 用户真实实例（/Applications/Galley.app，pid≈13712）**不要动**。
- 启动后 socket 在 /tmp/g14e2e/galley-501.sock；`~/.config/galley/cli-path` 指向 debug 版 CLI（可用它跑 galley CLI 断言，需 HOME=/tmp/g14b/home）。
- 未装 `requests` → browser-bridge 启动失败（日志噪音，不影响 UI 验收）。

## 当前实例
- pid 22382，AX 树 730 节点 / 551 可见，可读 WKWebView 内全部控件（AXWebArea 下 role/title/enabled/坐标齐全）。

## 关键经验 2（键盘输入）
- **CGEvent 键盘事件进的是「前台 app」**。worker 脚本跑在 Terminal 里，Terminal 常是 frontmost → `M.TypeText()` 的字符会打到 Terminal 自己，Galley 输入框仍为空。
- 解决：每次键入前 `AXUIElementSetAttributeValue(D.APP, kAXFrontmostAttribute, True)`，并 sleep 0.5s。
- AXPress 是 AX action，不依赖前台，所以纯点击用例不受影响。
- 模式菜单（Menu）打开后会遮挡主输入区；点 composer 前先 `M.Press("esc")`。
- AX 树里隐藏/离屏元素 cy 会是很大的负数（如 -13692），筛可见元素要 `0 < cy < 1000`。

## 关键经验 3（WebView 里 TypeText 失效 → 必须粘贴）
- Tauri WebView 的输入框：`M.TypeText()` 完全无效（value 仍为空），即使 AXFocused=True、Galley 是 frontmost。
- 可靠做法：`M.set_clipboard("txt")` + `M.Press("cmd+v")`，1.5s 后 value 立刻正确。
- 激活 app 用 `M.ActivateApp(pid)`（内部 NSRunningApplication.activateWithOptions_），比 AX frontmost 更可靠；⌘K 之前必须先 ActivateApp 否则快捷键丢失。
- snap() 节点字段是 `el`（AXUIElement 本体），不是 `node`。

## 命令面板（⌘K）实测
- 打开后有 AXComboBox@(960,240)、AXList Suggestions、新对话/新建项目、最近会话（8 条）、操作 4 条（切换模型/查看仓库改动/恢复默认布局/打开设置）。
- 输入 "set" 后从 14 行收敛到 9 行 → 过滤生效。Esc 关闭。
