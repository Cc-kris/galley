# open-astravia 逐模块调研 & 路线 D 修订（2026-10-21）

源码：`~/Documents/Dev/open-astravia` @ 1be4b58（Apache-2.0）｜galley：`~/Documents/Dev/galley` @ a9b2d49a

## 1. 模块地图（非测试 TS 行数）

| 模块 | 行数 | 作用 | 对 Sirius 的处理 |
|---|---|---|---|
| apps/desktop (Electron) | 24.8w | 主进程+渲染层 | 渲染层搬，主进程按需重写为 Rust/sidecar |
| ├ main/agent-teams | 1.1w | 多智能体团队编排 | GA 侧重做（内核级） |
| ├ main/plugins | 1.0w | 插件安装/激活/工具注册/权限 | 宿主核心，需移植 |
| ├ main/ipc | 9.7k | 全部 IPC 通道 | 只移植插件/宠物/SSH 用到的 |
| ├ main/remote-control | 6k | 手机远控 | 非需求，跳过 |
| ├ main/im-host | 4k | 微信/飞书/TG/Discord/Slack | galley 已有，跳过 |
| ├ main/ssh | 1.2k | SSH 远程项目 | 复刻（见 §4） |
| ├ main/pet + pet-window.ts | 1.1k | 桌宠窗口 | 复刻（见 §4） |
| ├ renderer/conversation | 3.4w | 对话流/输入栏/@引用 | 样式与组件搬 |
| ├ renderer/settings | 1.9w | 设置页 | 样式搬，内容按 galley |
| ├ renderer/plugins | 8k | 插件宿主（MF 加载/Slot/工具执行） | 原样搬 |
| packages/coding-agent | 5.9w | TS 智能体内核（goal/plan/todo/ask-user/知识库） | 不用，GA 替代；goal 设计参考 |
| packages/theme-ui + ui + theme-sdk | 4.8w+ | 组件库（radix+tailwind）+主题 | 原样搬，=需求1.1 |
| packages/runtime-core | 2.5w | Agent Host/Session Backend 抽象 | 不用（理由见 §3） |
| packages/runtime-ssh + ssh-transport | — | SSH 传输（OpenSSH ControlMaster） | 逻辑参考，Rust/Python 重写 |
| packages/agent-team / runtime-subagents | — | 团队/子智能体运行时 | GA 侧重做 |
| packages/plugins/plugin-sdk | 6k | 插件合同（PluginContext ~25 子 API） | 原样搬 |
| packages/plugins/presets（15 个） | ~9w | 设计/git/内容创作/浏览器/图表/生图… | 原样搬 |
| packages/ecosystem-adapter | 4.5k | Codex/Claude Code hook 兼容 | 可选 |
| packages/skill-presets | — | 内置 SKILL.md | 可转成 GA SOP |

## 2. 对路线 D 的补充（新发现）

1. **插件不只依赖 plugin-sdk**：MF 共享模块还有 `@astravia-org/ui`、`theme-ui/plugin-ui`、react/jsx-runtime，且 plugin-sdk 的 hooks 通过 host-bridge 读宿主 jotai atom（ADR-0023，`plugin-host-shim.ts` + `plugin-shared-modules.ts`）。→ 必须把 ui/theme-ui 一起搬进 galley gui，并实现 host-bridge（conversation/atoms），否则插件加载即报错。
2. **插件工具在 astravia 也跑在 renderer**：main 发 `PLUGIN_TOOL_REQUEST` 到 webContents（`ipc/session.ts:718`），renderer 未就绪返回 "Plugin host renderer is loading; retry"。→ 之前担心的"GUI 不开工具不可用"astravia 自己也存在，**1.0 不必做 headless sidecar**，照抄其"loading/unavailable 显式报错"语义即可（IM/定时任务调插件工具时清晰失败）。
3. **插件 → 智能体合同是 4 件套**：registerTool / registerSystemPromptProvider（每 turn 注入）/ registerContinuationProvider（续跑）/ registerHook（12 类事件，ADR-0064）。GA 侧需对应：动态工具分发 + system prompt 追加 + 续跑钩子 + 事件回调，都能挂在 `plugins/hooks.py` 注册表上，不改 GA 主提示词。
4. **command.spawn 长驻进程（ADR-0054）**：设计插件会起 vite dev server 做预览。→ Tauri 侧要实现受权限管控的进程驻留 + 端口回报，这是设计功能（需求1.4）的硬前置。
5. **插件 manifest 还声明 `providers.cli`（ADR-0098，API 1.4.0）**：插件可声明依赖的本机 CLI（探测/安装/验证）。git 插件依赖系统 git，需实现。
6. **宠物是纯事件驱动**：`pet-session-presentation-controller.ts` 只订阅 `SessionEvent`（agent_start/message_*/tool_execution_*/turn_end）→ 映射动画。→ galley 只要把 GA 事件翻成这 12 类事件，宠物渲染层（资源在 `apps/desktop/build/pet`）可以原样搬，窗口用 Tauri 透明置顶窗口重写 ~200 行。
7. **@引用（InputBarMention）**数据源来自插件 `inputParsers`（`ipc/plugin-input-parsers.ts`）+ 文件/会话/团队成员；随插件宿主一起搬。

## 3. 评估过的"更好方案"：路线 E（fork astravia，GA 作为 Session Backend）

runtime-core 的 `RuntimeHostSessionBackend.createAssembly` 只要求 9 个 port（turnControl.prompt/abort/continue、eventStream、historyReader…），理论上可以让 GA 作为一个 Backend 接进 astravia，整套 UI/插件/宠物/SSH/团队直接复用。

**否决理由（实测）**：desktop main 对 `@astravia/coding-agent` 有 ~70 处 import（session-extensions/plugin-runtime/host-services/composition/hooks），插件工具、goal、团队、SSH 执行边界都挂在 coding-agent 的 extension 上，不是挂在 runtime-core 通用 port 上。换成 GA 后这些全要重接，同时还要丢掉/重做 galley 的 Rust core（goal_engine、更新通道、IM、定时任务）。工作量 ≥ 路线 D，且失去 galley 现有 1.1GB 数据与发布链路。**结论：路线 D 仍最优**，E 只作为"借鉴其 port 划分"的设计参考。

## 4. 各需求在路线 D 下的落地（修订）

| 需求 | 方式 | 搬/重写 | 关键依据 |
|---|---|---|---|
| 1.1 样式组件 | 搬 `packages/ui`+`theme-ui`+`theme-sdk`，galley gui 换皮 | 搬 | 两边 React19+Vite7 |
| 1.2 智能体体系 | 团队/子智能体在 GA 侧实现（多 runner 进程+共享历史），UI 搬 renderer/agent-teams | UI 搬，内核重写 | agent-team 包可做协议参考 |
| 1.3 插件体系+全部插件+@引用 | 搬 renderer/plugins + plugin-sdk + 15 presets；Rust 实现权限/fs/command/storage/secrets；GA 加动态工具桥 | 前端搬，宿主后端重写 | §2.1-2.5,2.7 |
| 1.4 设计 | `astravia-ui-design` 插件原样搬 | 搬 | 依赖 command.spawn |
| 1.5 宠物 | 渲染+资源搬，Tauri 透明窗口重写，GA 事件→SessionEvent | 大部分搬 | §2.6 |
| 1.6 SSH | 按 ADR-0124 在 Rust 重写：系统 OpenSSH ControlMaster+askpass，cwd=`ssh://host/path`，禁止静默回退本地；GA 的 code_run/file_* 走远端 | 重写 ~1.5k | ADR-0124 |
| 1.7 git 配置 | `git` preset 插件 + providers.cli 探测系统 git | 搬 | ADR-0098 |
| 2/3 改名 Sirius + GitHub 地址 | 全仓替换 | — | 另列清单 |
| 4 Goal 目标维度 | galley `goal_engine.rs` 已支持 `budgetSeconds: null` + `<goal-status>complete` 停止；只需加"时间/目标"选择 UI，目标维度=budget null | 小改 | goal_engine.rs:103-121 |

## 5. 建议分期

- **P0（地基）**：搬 ui/theme 换皮（1.1）+ Goal 目标维度（4）+ 改名（2/3）——风险低、立刻见效。
- **P1（插件宿主）**：PluginContext 宿主 + GA 工具桥，用 git 插件做 PoC，打通后搬其余 presets（1.3/1.7）。
- **P2**：command.spawn → 设计插件（1.4）；宠物（1.5）。
- **P3**：SSH（1.6）；智能体团队（1.2）。
