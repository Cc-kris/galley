# galley-1.0-plan.md 审核（2026-10-21）

审核对象：`~/Documents/Dev/galley/galley-1.0-plan.md`（137 行终版）｜源码：open-astravia @1be4b58，galley @a9b2d49a

## A. 事实错误（会改变方案，已源码核实）

| # | 方案原文 | 实际 | 证据 | 影响 |
|---|---|---|---|---|
| A1 | §0.3-1「git 不是独立插件，须自建」 | 有。`packages/plugins/presets/git` = `@astravia/plugin-git`，6479 行，声明 13 项权限 | presets/git/plugin.json | 1.7 从「自建」改为「接入」，工作量大降。注意它用了 1 处 `ctx.official`（官方私有 API），需 stub |
| A2 | §1.4「cowart-astravia 即设计插件」 | 设计插件是 `presets/astravia-ui-design`（2.4 万行）；cowart 是 tldraw 无限画布（改编自 zhongerxin/Cowart） | cowart README；presets 目录 | 需求 1.4 指哪个要确认；ui-design 依赖 command.spawn 常驻进程（ADR-0054） |
| A3 | §0.1/§1.3「插件仅向宿主 /api/v1 发 HTTP；Rust 起本地 HTTP 实现 42 个端点」 | `/api/v1` 是 Astravia **云端服务**网关（`ctx.gateway?`，可选，ADR-0056）。插件调宿主走**进程内 `ctx` 对象**，不是 HTTP | plugin-sdk/src/gateway.ts:1-15；context.ts | 宿主契约方向错了：不需要 HTTP 服务；要实现的是 PluginContext（约 24 个子 API，不是 6 类） |
| A4 | §1.3「iframe 沙箱直接运行，无需重编译」 | 插件是 Module Federation remote，在宿主同一 realm 加载，共享 react/plugin-sdk/@astravia-org/ui/theme-ui 单例，plugin-sdk hooks 经 host-bridge 读宿主 jotai atom；turn-card/activity-tab 等 slot 直接渲染进宿主 DOM | plugin-module-loader.ts:56-94；plugin-shared-modules.ts；ADR-0023；沙箱方案 ADR-0061 已被 0091 废弃并删除 | iframe 拿不到共享单例，内联 slot 也跨不过 iframe → 必须照 astravia 走同 realm MF 加载，安全靠权限声明+用户授权 |

## B. 不准确 / 需修正

- B1 SSH：`ssh-helper` 是**上传到远端主机**的可选 helper（后台任务存活、文件变更推送、条件写），不替代本地传输层。「改用 russh 更推荐」与 ADR-0124 相反：系统 OpenSSH 才能原生支持 ~/.ssh/config、ProxyJump、ssh-agent、FIDO。建议本地用系统 ssh + ControlMaster + askpass，helper 第二阶段原样复用。
- B2 宠物：渲染层确实只依赖 react/i18n（1307 行），但驱动来自主进程 `pet-session-presentation-controller` 把 runtime-core `SessionEvent` 映射成动作，加上 pet-window 与 preload/pet.ts（命令通道、滚轮缩放），主进程侧合计 2540 行。galley 要写 GA 事件 → 宠物状态的映射，以及 Tauri 窗口和事件。不是「直接搬」。素材（apps/desktop/build/pet，8 个 webm）的授权需单独确认。
- B3 Goal：galley 已支持 `budgetSeconds: null`（GOAL_BUDGET_LADDER 末项就是不设上限）和 `<goal-status>complete</goal-status>` 停止（goal_prompts.rs:69）。目标维度 ≈ budget null + 模式选择 UI。但 lib/goals.ts:40 写明「不设上限是显式选择，永不作默认，因为花的是用户的 API 钱（PRD §6 裁决 2）」→ 目标维度必须保留续跑次数安全上限，并显示已用轮数和时长。改动面主要在 goal_engine.rs 的 Decision，加 mode 字段要做 DB migration。
- B4 §1.2 把 batch-tasks/scheduler 列为要复刻：galley 已有定时任务、IM、更新器，应剔除，避免做两套。
- B5 规模数字：conversation 非测试代码约 3.4 万行（方案写 5.8 万）；plugin-service-provider 为 1192 行（方案写 811），且它只是 `ctx.services`，不是整个宿主。

## C. 遗漏

- C1 主题/组件库是插件的**前置依赖**，不是独立的 P1 项：MF 共享模块里有 `@astravia-org/ui` 和 `theme-ui/plugin-ui`。分期要把它并入插件宿主前。
- C2 插件 → 智能体合同没写：registerTool / SystemPromptProvider / ContinuationProvider / 12 类 Hook（ADR-0064）。要让 GA 看到插件工具，需要在 GA runner 的工具注册与 hooks 处接线。「不动 GA」只适用于主提示词，runner 层要动。
- C3 插件工具在 renderer 执行（astravia 也是 main→PLUGIN_TOOL_REQUEST→renderer）。GUI 没开时（IM/定时任务触发），插件工具应返回明确的「宿主未就绪」，不要悬挂。
- C4 改名：bundle id 一改，`~/Library/Application Support/app.galley/` 整体要迁移，其中包括 GA 的 managed-ga-state（memory/SOP）。另外 Tauri updater 公钥和更新通道都绑定当前标识。建议先只改显示名、图标和 URL，内部标识保留，也便于继续合并上游 wangjc683/galley。

## D. 修订后的分期建议

- P0：显示名 Sirius + GitHub 地址；Goal 目标维度（含安全上限）
- P1：插件宿主 = MF 加载器 + 共享模块（含 ui/theme-ui，顺带完成换皮）+ PluginContext（Tauri invoke 实现）+ GA 工具桥；用 **git 插件** 做 PoC
- P2：ui-design（需 command.spawn）/ cowart / externals；宠物（GA 事件映射）
- P3：SSH（系统 OpenSSH，helper 后接）；智能体团队
