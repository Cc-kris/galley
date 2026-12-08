1.0 is the first release with installers since 0.6.6. 1.0.0 was tagged but never shipped binaries; 1.0.1 is the build that actually installs.

## What's New

- A mode menu on the composer: Goal, 蜂群 (Hive), 吞噬 (Morphling), and 计划 (Plan). Pick a mode, set its option, then press 启用; the mode shows as a label above the input. Every mode works from an empty conversation.
- 蜂群 mode sends one goal to several workers and shows their conversation in a 群聊看板 on the right: worker replies are indented under the lead, each with its own icon, and any worker — or the whole group — can be stopped from the board.
- 计划 mode drafts the plan inside the conversation and pins the finished plan above the input for confirmation. Options are numbered, each with a one-line reason. Galley also opens the plan card on its own when a request is a multi-step task, and leaves short requests, questions, and bug reports alone. The judgement can be turned off in 设置 › 通用.
- A right rail with tabs for the usage board, the workspace file tree, and the session's tasks. Session cost is shown per conversation, and the price table is editable in Settings.
- Slash commands: `/model` switches model, `/export` saves the conversation, `/workspace` changes the working folder, `/continue` resumes an interrupted run, `/review` returns findings as a card, and `/plan` starts a plan.
- New channels: QQ, DingTalk, and WeCom, each with its own credential card and a live connection check, alongside WeChat.
- A task can be dispatched to a paired peer device and the result comes back. Pairing uses a short code shown on this machine.
- Scheduled tasks can be created and managed from the conversation.

## Under the Hood

- The four GA modes are expanded by the runner from the installed slash-command files, so a stale module cache can no longer silently drop a mode.
- Windows now builds: the updater artifacts carry a target triple, and the release workflow no longer depends on a local-only test environment.
- This is the first 1.0 build that produces installers; the 1.0.0 tag shipped source only.

## Installation Guide

### macOS

- [Download for Apple Silicon](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_macOS_aarch64.dmg)
- [Download for Intel](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_macOS_x64.dmg)

If macOS says Galley cannot be opened, run this in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/Galley.app
```

### Windows

- [Download for Windows](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_Windows_x64-setup.exe)

If Windows SmartScreen shows a warning, click "More info" -> "Run anyway".

**Full Changelog**: https://github.com/Cc-kris/galley/compare/v0.6.6...v1.0.1

---

1.0 是 0.6.6 之后第一个带安装包的版本。1.0.0 只打了 tag、没有发过安装包，1.0.1 才是真正能装的构建。

## What's New

- 输入框新增模式菜单：Goal、蜂群、吞噬、计划。选好模式、设好参数后点「启用」，模式会显示在输入框上方的标识条里；空会话也能直接用所有模式。
- 蜂群模式把一个目标派给多个 worker，右侧「群聊看板」里看它们的对话：worker 的发言缩进在主控之下，各有图标，可以单独停掉某个 worker，也可以直接结束整场群聊。
- 计划模式在对话里完成规划，最后的计划产物固定在输入框上方确认；选项带编号，每项一行理由。多步骤的请求会自动弹出计划卡，短请求、提问和 bug 反馈不会被误判。自动判断可在「设置 › 通用」里关掉。
- 右侧栏分页签：用量看板、工作区文件树、本会话的任务。每个会话显示自己的花费，模型价格表可以在设置里改。
- 斜杠命令：`/model` 切换模型，`/export` 导出对话，`/workspace` 切换工作目录，`/continue` 接上被打断的运行，`/review` 把审查结果做成卡片，`/plan` 开始做计划。
- 新增渠道：QQ、钉钉、企业微信，各自有凭据卡片和实时连接检测，与微信并列。
- 可以把任务派给已配对的另一台设备，结果会送回来。配对用本机显示的短码完成。
- 定时任务可以直接在对话里创建和管理。

## Under the Hood

- 四个 GA 模式改由 runner 按安装目录里的斜杠命令文件展开，过期的模块缓存不会再让某个模式静默失效。
- Windows 可以正常构建：更新包产物带上了目标三元组，发布流程不再依赖本机才有的测试环境。
- 这是 1.0 第一个产出安装包的构建；1.0.0 的 tag 只包含源码。

## 安装指南

### macOS

- [下载 Apple Silicon 版](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_macOS_aarch64.dmg)
- [下载 Intel 版](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_macOS_x64.dmg)

如果 macOS 提示无法打开 Galley，可以在终端执行：

```bash
xattr -dr com.apple.quarantine /Applications/Galley.app
```

### Windows

- [下载 Windows 版](https://github.com/Cc-kris/galley/releases/download/v1.0.1/Galley_1.0.1_Windows_x64-setup.exe)

如果 Windows SmartScreen 提示风险，点击「更多信息」->「仍要运行」。
