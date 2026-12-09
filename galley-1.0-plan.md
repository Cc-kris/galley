# Galley 1.0 需求方案（终版 · 主线：插件宿主接入）

调研日期：2026-10-21（终版整合同日）
astravia 源码：`~/Documents/Dev/open-astravia`（main，29 包 + 7 app，4922 源文件）
galley 源码：`~/Documents/Dev/galley`（fork: Cc-kris/galley）

---

## 0. 核心架构结论（本轮调研的决定性发现）

**主线策略：以 galley 为主体（保留 GA 内核 + Python 工具生态 + 1.1GB 存量数据），新增一个「web 插件宿主」能力，把 astravia 中"不依赖内核"的模块当插件/组件直接接进来；少数"长在内核上"的模块才在 GA 侧复刻。**

判断依据是一次全仓库耦合扫描：检查每个模块是否 `import` 内核（`agent-loop` / `streamSimple` / `@astravia/agent`），结果是清晰的分界线——

### 0.1 不碰内核 → 可作为 galley 插件/组件「接入」（白拿）

| 模块 | 规模 | 依赖 | 接入方式 |
|---|---|---|---|
| 插件体系（plugin-sdk + externals） | ~1万行 | 通过 PluginContext（~24 子接口）调宿主 | 实现进程内 ctx 对象即可接入（非 HTTP） |
| 宠物（domains/pet） | 渲染层 ~1300 行（含窗口/事件映射共 ~2500 行） | 渲染层纯 React | 搬渲染层 + 自写「GA 事件→宠物状态」映射 |
| 主题/组件库（theme-ui 4.8万 + themes 6千） | ~5.4万行 | 完整组件实现（FilesPanelView/ConversationView 等）+ CSS tokens，非纯配置 | 作为插件 MF 共享模块接入（换皮顺带完成） |
| SSH（runtime-ssh/ssh-transport/ssh-helper） | ~5千行 | ssh-helper 为独立 Go 二进制 | 二进制可直接用 |

### 0.2 长在内核上 → 接不进来，只能在 GA 侧「复刻」

| 模块 | 规模 | 绑内核原因 |
|---|---|---|
| 智能体体系（agent-team + runtime-subagents） | ~5千行 | 绑 agent-loop 的 team/subagent 调度 |
| 对话前端（domains/conversation） | 3.4万行(非测试) | 直接消费内核事件流，绑其数据模型 |
| 批量任务/调度（batch-tasks/scheduler） | ~4.5千行 | 绑内核 + 其存储 |
| 设置/能力页（settings 2.3万 / abilities 1.3万） | ~3.6万行 | 绑其配置模型 |

### 0.3 插件宿主的真实机制（审核修订，已源码核实）

初版对插件宿主机制的判断**方向错了**，按审核报告（`plan_review_2026-10-21.md`，证据已逐一复核）更正：

1. **插件宿主不是 HTTP 服务**。`/api/v1` 是 Astravia **云端**网关，插件只能通过可选的 `ctx.gateway` 调用（仅 official 插件能拿到，ADR-0056）。插件调宿主走的是**进程内 `ctx` 对象**（PluginContext，约 24 个子接口：fs/command/storage/secrets/ai/agent/ui/services…），不是 6 类、更不是 HTTP。→ 「Rust 起本地 HTTP、实现 42 个端点」此路不通；要实现的是 PluginContext 这一进程内对象。
2. **iframe 沙箱跑不了这些插件**。插件是 **Module Federation remote**，在宿主**同一 realm** 加载（`domains/plugins/runtime/plugin-module-loader.ts`），共享 react / plugin-sdk / @astravia-org/ui / theme-ui 这些**单例**；plugin-sdk 的 hooks 经 host-bridge 直接读宿主 jotai atom（ADR-0023）；turn-card / activity-tab 等 slot 直接渲染进宿主 DOM。iframe 拿不到共享单例、slot 也跨不过 iframe。astravia 早年做过沙箱方案，已废弃并删除（ADR-0061 → 0091）。→ 必须照 astravia 走**同 realm MF 加载**，安全靠权限声明 + 用户授权，不靠沙箱隔离。
3. **git 插件存在**：`presets/git` = `@astravia/plugin-git`（约 7214 行，13 项权限，MF entry）。→ 需求 1.7 从「自建」改为「接入」，仅 1 处 `ctx.official`（官方私有 API）需补 stub。
4. **设计插件不是 cowart**：设计功能是 `presets/astravia-ui-design`（约 3.2 万行，依赖 command.spawn 常驻进程，ADR-0054）；cowart 是 tldraw 无限画布插件。需求 1.4 指哪一个需确认。
5. **主题/组件库是插件的前置依赖**（MF 共享模块含 `@astravia-org/ui` + `theme-ui/plugin-ui`），须与插件宿主层一起做——换皮顺带完成。

### 0.4 接入的真正工作量（修订后）

宿主层 = **MF 加载器 + 共享模块（ui/theme-ui/react 单例）+ PluginContext（用 Tauri invoke 实现 24 个子接口）+ GA 工具桥**。仍是本路线唯一的大头，但性质从"写一套 HTTP 服务"变为"在前端同 realm 复刻 MF 加载 + 用 Tauri command 实现 PluginContext 各接口"。**关键未验证项**：「同 realm MF 加载在 Tauri WebView 里能否顺利跑通」要等 P1 用 git 插件做 PoC 才能最终确认。

---

## 1. 逐条需求终版方案

### 1.1 前端组件和样式 → 【接入主题 + 复刻对话前端样式】

- **主题可直接搬**：`theme-ui`/`themes` 是数据驱动（一文件一套主题，共 8 套）+ CSS 变量，与内核无关。**但 theme-ui 实为完整组件实现（FilesPanelView/ConversationView 等，4.8 万行，非纯配置），且是插件的 MF 共享前置依赖，与宿主层同做（换皮顺带完成），不单列。**
- **对话前端样式要复刻**：conversation domain 非测试代码约 3.4 万行绑 astravia 数据模型，不能整搬。做法：保留 galley 组件骨架，把 astravia 的 tokens/配色/圆角/字体/装饰（ornament/cursor 特效）换入，逐页对齐 sidebar/会话列表/composer/settings 的**视觉**。
- 工作量：主题/组件库随宿主层（含 4.8 万行组件接入）；对话前端样式对齐为中-大。风险低。

### 1.2 智能体体系 → 【GA 内核不动，复刻周边】

- 核心仍是 GA（managed-ga），**不重写、不换**（保 Python 电脑控制 + 记忆 + SOP + skills）。
- 复刻周边（绑 astravia 内核，须自建）：agent-teams（多智能体编排）、abilities 页、skills 管理页。
- **剔除 batch-tasks / scheduler**：galley 已有定时任务、IM、更新器，再做就是两套（审核 B4）。
- 复用 galley 现有 `galley_worker_dispatch_sop`（ga_worker.py）思路做编排。
- 工作量：大。

### 1.3 插件体系 + 全部插件 + 输入框引用 → 【主线：建宿主契约接入】✅ 本方案核心

**策略：galley 实现 astravia 插件宿主契约（同 realm MF 加载 + 进程内 PluginContext），让 astravia 插件产物直接在 galley 跑。**

1. **建宿主层**（最大且最关键）：
   - **MF 加载器**：galley 前端（React19+Vite，与 astravia 同版本）实现 Module Federation 同 realm 加载，共享 react / plugin-sdk / @astravia-org/ui / theme-ui 单例。**不能用 iframe 沙箱**（拿不到共享单例、slot 跨不过 iframe，astravia 沙箱方案已废弃 ADR-0061→0091）。
   - **共享模块**：把 `@astravia-org/ui` + `theme-ui/plugin-ui` 作为共享模块先行接入（这也是换皮的前置，见 1.1）。
   - **PluginContext**：用 **Tauri invoke** 实现 ctx 约 24 个子接口（fs/command/storage/secrets/ai/agent/ui/services…），**不是起 HTTP 服务**（`/api/v1` 是云端网关 `ctx.gateway`，可选，仅 official 插件用，1.0 可不做）。
   - **GA 工具桥**：插件经 `ctx.agent.registerTool/registerSystemPromptProvider/registerContinuationProvider/registerHook`（12 类事件，ADR-0064）向智能体注册能力 → 需在 GA runner 层加动态外部工具分发（ga.py 现为固定 do_*，plugins/hooks.py 有事件注册表可挂）。GA 主提示词不动，runner 层要动。
2. **接入插件**：用 **git 插件做 PoC**（验证 MF 在 Tauri WebView 跑通）；之后按价值接 kanban、mobile-ui-preview、security-probe、chinese-chess、cowart、global-slot 等。
3. **界面未就绪处理**：插件工具在 renderer 执行（astravia 也是 main→renderer）。GUI 没开时（IM/定时任务触发），插件工具须返回明确的「宿主未就绪」，不悬挂。1.0 不做 headless sidecar。
4. **输入框引用能力**（@提及/引用条）：复刻 astravia conversation/input-bar 的 trigger model 到 galley composer，后端走现有文件引用 IPC。

工作量：宿主层为大（平台级，唯一硬骨头，含 MF 加载器 + 共享模块 + PluginContext + GA 工具桥）；接入单个插件为小-中。

### 1.4 设计功能 → 【随 1.3 接入，但需确认指哪个插件】✅

- **设计功能真身是 `presets/astravia-ui-design`**（约 3.2 万行），依赖 `command.spawn` 常驻进程（ADR-0054），宿主层须支持长驻进程。
- **cowart 是另一个 tldraw 无限画布插件**（改编自 zhongerxin/Cowart），不是设计功能。
- ⚠️ **需求 1.4 指的是哪一个需用户确认**（ui-design 还是 cowart 无限画布）。宿主契约（1.3）建好后两者都可作为插件接入。

### 1.5 宠物功能 → 【接入渲染层 + 自写事件映射】⚠️ 修正（不是直接搬）

- 渲染层（domains/pet，约 1307 行）确实只依赖 react/i18n，可搬。
- 但**驱动来自主进程** `pet-session-presentation-controller` 把 runtime-core `SessionEvent` 翻译成动作，加 pet-window/preload（命令通道、滚轮缩放）共约 2540 行。galley 要写 **「GA 事件 → 宠物状态」映射** + Tauri 透明窗口与事件通道。
- 宠物只订阅 SessionEvent，GA 事件翻成对应类别即可复用渲染层。
- 素材（apps/desktop/build/pet，8 个 webm）授权需单独确认（Apache-2.0 是否涵盖这些二进制素材）。
- 工作量：中（渲染可搬，事件映射+窗口要自写）。

### 1.6 远程主机 SSH → 【系统 OpenSSH + helper 后置】⚠️ 修正（不用 russh）

- `ssh-helper` 是**上传到远端主机**的可选 helper（断线后台任务存活、文件变更推送、条件写），**不替代本地传输层**。
- 本地传输按 ADR-0124 用**系统 OpenSSH**（ControlMaster + askpass，`cwd=ssh://host/path`，禁止静默回退本地）——才能原生支持 `~/.ssh/config`、ProxyJump、ssh-agent、FIDO。**不推荐 russh**（与 astravia 设计相反，丢这些配置）。
- ssh-helper 第二阶段原样复用（Go 二进制可直接编译）。
- GA 侧增加 ssh 工具（exec/文件传输）。
- 工作量：中-大。

### 1.7 Git 配置功能 → 【接入 git 插件】✅ 修正（不用自建）

- **git 插件存在**：`presets/git` = `@astravia/plugin-git`（约 7214 行，13 项权限，MF entry `dist/mf-manifest.json`）。
- 随 1.3 宿主建成后直接接入。**建议作为宿主层的首个 PoC 插件**（验证 MF 在 Tauri WebView 跑通）。
- 仅 1 处调用官方私有接口 `ctx.official`，接入时补一个 stub 替身。
- 工作量：小-中（远低于自建）。

### 2. 改名 galley → Sirius ✅ 简单但牵连发布链路

- gui/src 124 个文件含 "galley"；另有 Rust core（Bundle ID `app.galley`、tauri.conf.json、productName）、managed-ga、docs、CI、更新通道 URL。
- **审核建议（C4，采纳）**：一旦改 Bundle ID，`~/Library/Application Support/app.galley/` 整个目录要迁移（含 GA 的 managed-ga-state：memory/SOP）；Tauri updater 公钥和更新通道也绑定当前标识。**建议 1.0 只改「显示名 + 图标 + GitHub 地址」，内部标识（Bundle ID `app.galley`、数据目录、updater 配置）保持不变**——既零迁移风险，又便于继续合并上游 wangjc683/galley。
- 仓库改名 Cc-kris/galley → Cc-kris/sirius 可独立决定（GitHub 旧 URL 会重定向），但若改了，二进制烧死的更新通道 URL 要改并重发版。
- 工作量：小（只改显示层时），风险低。

### 3. GitHub 地址指向当前项目 ✅ 随第 2 条

- SettingsAbout / SettingsFeedback / SettingsIntegration + 更新通道 endpoint + README，改名脚本统一处理。

### 4. Goal 增加「目标维度」模式 ✅ 清晰可控（审核 B3 修订）

- **现状（比预想更接近）**：galley 已支持 `budgetSeconds: null`（GOAL_BUDGET_LADDER 末项即「不设上限」）+ 模型输出 `<goal-status>complete</goal-status>` 停止（goal_prompts.rs）。**目标维度 ≈ 预算 null + 一个模式选择 UI**，改动比初判小。
- **关键约束（`gui/src/lib/goals.ts` 已定规则）**：「不设上限是显式选择，永不作默认，因为花的是用户的 API 钱（PRD §6 裁决 2）」→ **目标维度必须保留续跑次数的安全上限，并在 UI 显示已用轮数和时长**，不能真无限跑。
- 方案：
  - 数据模型：`StartSessionGoalInput` 加 `mode: "time" | "objective"`；`time` 走原 budgetSeconds 逻辑。**加 mode 字段需做 DB migration。**
  - `objective` 模式：core 每次 idle 续跑时让 GA 自检「目标是否达成」，复用现有 completed 判定路径；同时保留续跑次数安全上限（防死循环+控费），UI 实时显示已用轮数/时长。
  - UI：点 Goal 图标/命令弹出「时间维度 / 目标维度」选择；时间维度走原选择器，目标维度只填目标描述 + 显示安全上限。
  - 改动面：core/src/socket_listener/goal_cmds.rs + goal_engine.rs 的 Decision + runner_manager + gui composer Goal 控件 + types/goal.ts + 一次 DB migration。**不动 GA。**
- 工作量：小-中。

---

## 2. 实施说明（单一大版本，由 AI 编写，无工期分期）

本版本作为 **一个整体大版本**交付，由 AI 编写，不做工期分期。下面只列**模块间的依赖顺序**（谁先谁后是技术依赖，不是排期）：

1. **插件宿主层是地基，必须先立**：MF 加载器 + 共享模块（`@astravia-org/ui` + `theme-ui`，换皮顺带完成）+ PluginContext（Tauri invoke）+ GA 工具桥。其余一切（插件、宠物、设计）都建立在它之上。
2. **最先跑通的验证件：git 插件**——用它做 PoC，验证「MF 同 realm 加载能否在 Tauri WebView 跑通」这一整条主线的命门。
3. **随后并行铺开**：其余 externals 插件、ui-design / cowart（设计）、宠物、对话前端样式复刻、智能体周边（agent-teams）、SSH——彼此依赖少，可同时推进。
4. **独立项随时可做**：显示名改 Sirius + GitHub 地址（只改显示层）、Goal 目标维度（含安全上限 + DB migration）——不依赖宿主层。

**主线变化说明**：初版把 1.3/1.4/1.5 都当"复刻/移植"，后确认可"接入"；本轮审核进一步修正——①插件宿主不是 HTTP 服务而是同 realm MF + 进程内 PluginContext；②iframe 沙箱不可行；③git/ui-design 都是现成插件可接入（1.7 不用自建、1.4 不用复刻）；④主题/组件库是插件前置依赖，与宿主层同做（换皮顺带完成）；⑤1.2 剔除批量任务/定时调度（galley 已有）。**净效果：真正仍需复刻的只剩「对话前端样式（1.1 复刻部分）」和「智能体周边（1.2 agent-teams）」两块；最大风险收敛为「MF 同 realm 加载能否在 Tauri WebView 跑通」这一未验证项（用 git 插件 PoC 回答）。**

## 3. 待拍板问题

1. **改名范围**：采纳「1.0 只改显示名/图标/GitHub 地址，Bundle ID 与内部标识保持不变」（零数据迁移、可继续合并上游）吗？还是要连 Bundle ID 一起改（需迁移 1.1GB 数据 + 重配 updater）？
2. **仓库改名** Cc-kris/galley → sirius？（旧更新通道 URL 失效，需发新版切换）
3. **插件宿主路线**：认可「同 realm Module Federation + PluginContext（Tauri invoke）」（非 HTTP、非 iframe 沙箱）吗？
4. **需求 1.4 设计功能**：指 `astravia-ui-design`（3.2 万行）还是 `cowart`（tldraw 无限画布）？
5. 是否认可「单一大版本、按依赖顺序推进、git 插件作首个 PoC」的推进方式？
6. 版权：astravia 为 Apache-2.0 + NOTICE，接入/复刻需在 Sirius 保留 NOTICE/署名；另宠物 8 个 webm 素材授权需单独确认。可以吗？
