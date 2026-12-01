# Galley v1.4 任务清单（task_list）

> 来源：`docs/v1.4/v1.4_technical_design_20261126_V1.md`（V2）+ `docs/v1.4/v1.4_feature_list_20261126_V1.md`（88 条）。
> 卡在 `docs/v1.4/tasks/`，一任务一 md；本表是唯一台账，卡文件必须与本表 ID 一一对应。
> 状态取值：`待开工` / `进行中` / `已验收` / `挂起`。

| 卡ID | 标题 | 优先级 | 卡类型 | 前置依赖及落地状态 | 主要落点 | 状态 |
|------|------|--------|--------|--------------------|----------|------|
| TASK-001 | 成本数据底座：messages 模型归属与价格表迁移 | P0 | DB 迁移卡 | 无 | `core/migrations/043_cost_model_pricing.sql` | 已完成（a485e9b4） |
| TASK-002 | 模型价格表读写命令与内置价目 | P0 | 后端接口卡 | TASK-001 未实现 | `core/src/db/pricing.rs`、`core/src/commands/*.rs` | 已完成（a485e9b4） |
| TASK-003 | 成本计算与缺价标记（写入时快照） | P0 | 后端接口卡 | TASK-001/002 未实现 | `core/src/db/message_cost.rs` | 已完成（a485e9b4） |
| TASK-004 | 会话成本明细查询命令 | P0 | 后端接口卡 | TASK-003 未实现 | `core/src/db/cost_query.rs` | 已完成（a485e9b4） |
| TASK-005 | 跨会话汇总查询与成本看板页面 | P0 | 页面卡 | TASK-004 未实现 | `core/src/db/cost_summary.rs`、`gui/src/components/conversation/workspace/CostPanel.tsx` | 已完成（71dd4919） |
| TASK-006 | 右栏工作区外壳与四分区标签 | P0 | 页面卡 | 无 | `gui/src/components/layout/RightRail*.tsx` | 已完成（19fe22bd） |
| TASK-007 | 右栏成本分区 | P0 | 页面卡 | TASK-005/006 未实现 | `workspace/CostPanel.tsx` | 已完成（af6e86bb） |
| TASK-008 | 工作区注册表、文件树与任务/会话分区 | P1 | 页面卡 | TASK-006 未实现 | `workspace/WorkspacePanel.tsx`、`core/src/db/project.rs` | 已完成（06ff651e） |
| TASK-009 | 斜杠命令注册表与输入补全菜单 | P0 | 页面卡 | TASK-013 未实现（共用注册表） | `gui/src/lib/slash-commands.ts`、`ComposerSlashMenu.tsx` | 已完成（9fbec7dd） |
| TASK-010 | `/continue` 继续上次中断任务 | P0 | 功能卡 | TASK-009 未实现 | `gui/src/lib/continue-intent.ts`、`core/src/commands/session.rs` | 已完成（185bfca4） |
| TASK-011 | `/review` 代码审查命令 | P0 | 功能卡 | TASK-009 未实现 | `core/src/db/review.rs`、`gui/src/components/conversation/ReviewCard.tsx` | 已完成（3862d81d） |
| TASK-012 | `/model`、`/export`、`/workspace` 三命令 | P1 | 功能卡 | TASK-009 未实现 | `gui/src/lib/slash-commands.ts` 及相关面板 | 已完成（2fc7eee9） |
| TASK-013 | 模式注册表 `modes.ts` 与调用序列化纯函数 | P0 | 组件/工具卡 | 无 | `gui/src/lib/modes.ts`、`gui/src/lib/modes.test.ts` | 已验收（94dcc4a2，14 tests） |
| TASK-014 | 模式菜单：Goal 按钮改造 + 列出全部模式 | P0 | 页面卡 | TASK-013 已验收 | `gui/src/components/conversation/ComposerModeMenu.tsx`、`Composer.tsx` | 进行中（菜单+接线已提交，待真机可见性验收） |
| TASK-015 | 模式参数行与运行标记 | P1 | 页面卡 | TASK-013 已验收、TASK-014 进行中 | `ComposerModeEyebrow.tsx`、`ModeRunMarkers.tsx` | 已完成（a1457737，22 用例；5 份 DOM 快照） |
| TASK-016 | GA 门面补丁 `0030` 与四个 GA 模式转发 | P0 | 后端接口卡 | 无（GA 侧补丁与 Galley 主仓解耦） | `managed-ga/code/frontends/galley_facade.py`、`managed-ga/patches/0030-galley-facade.patch`、`runner/handlers.py` | 已验收（d69d8c6，33 单测 + GA 进程级 E2E；GUI 半程待 TASK-014 联调） |

| TASK-017 | P2P 组网：本机服务、配对码、连接与节点列表 | P0 | 后端接口卡 | 无 | `core/src/p2p/mod.rs`、`gui/src/components/screens/settings/P2PSection.tsx` | 已验收（135be28b，17 用例 + 4 份证据；GUI 面板归 TASK-018） |
| TASK-018 | P2P 派活、结果回传与安全边界 | P0 | 功能卡 | TASK-017 未实现 | `core/src/p2p/dispatch.rs` | 已验收（提交 `feat(p2p): dispatch…`；7 单测 + 5 真实回环 + 7 面板用例；证据 `docs/v1.4/evidence/TASK-018`；桌面层命令注入待后续卡） |
| TASK-019 | IM 三平台注册表扩容与 QQ/钉钉/企微接入 | P0 | 后端接口卡 | 无 | `core/src/im_supervisor/mod.rs`、`runner/managed_im_supervisor.py` | 已交付（31 条 core 单测 + 10 条 runner 单测 + 3 平台桩网关闭环 + 明文 secret 命中 0；#8 真实平台联调待用户提供凭据；证据 `docs/v1.4/evidence/TASK-019`） |
| TASK-020 | IM 凭据、启停状态、降级与打包依赖 | P1 | 页面卡 | TASK-019 已交付 | `gui/src/components/screens/settings/im/*`、`core/src/im_supervisor/platform_config.rs` | 已交付（IM 分区 7 张卡片；59 条设置页单测 + core `im_supervisor` 48 条单测全绿；验收 #1-#8 全绿；证据 `docs/v1.4/evidence/TASK-020`；三平台真实凭据联调待用户提供） |
| TASK-021 | 桌面宠物设置分区与开关 | P0 | 页面卡 | 无 | `gui/src/components/screens/settings/pet/*` | 已交付（总开关默认关+五项偏好全量写回+300ms 去抖+4 行置灰；12 条分区单测，全量 1118 用例绿；证据 `docs/v1.4/evidence/TASK-021`；IPC 接线留给 TASK-022） |
| TASK-022 | 宠物渲染接线、皮肤、行为与会话菜单联动 | P1 | 功能卡 | TASK-021 未实现 | `runner/ipc.py`、`gui/src/lib/pet-prefs.ts` | 待开工 |
| TASK-023 | 横切：样式规范落地与双语文案 | P0 | 检查/工具卡 | 无 | `gui/src/lib/i18n.tsx`、`docs/v1.4/style-audit.md`（证据） | 待开工 |
| TASK-024 | 横切：性能、无障碍、日志脱敏与构建回归 | P1 | 检查/工具卡 | 无 | `scripts/`、`core/src/logging.rs` | 待开工 |

## 批次建议

| 批次 | 卡 | 出口条件 |
|------|----|----------|
| 第 0 批（门禁与底座） | TASK-001、TASK-013、TASK-016、TASK-023 | 迁移可跑、注册表单测绿、GA 补丁可重放、样式检查脚本可跑 |
| 第 1 批（M1 成本） | TASK-002 → TASK-003 → TASK-004 → TASK-005 → TASK-007 | 成本链路端到端可查、右栏成本卡可见 |
| 第 2 批（M2 右栏与命令） | TASK-006 → TASK-008、TASK-009 → TASK-010/011/012 | 右栏可用、斜杠命令可用 |
| 第 3 批（M3 模式入口） | TASK-014 → TASK-015、TASK-016 联调 | Goal 按钮点开列 5 模式，四 GA 模式可发起 |
| 第 4 批（M4/M5/M6） | TASK-017 → TASK-018、TASK-019 → TASK-020、TASK-021 → TASK-022 | 组网、IM、宠物各自可用 |
| 第 5 批（收口） | TASK-024 | 性能/无障碍/日志/构建全绿 |

## 实施进度（2026-11-29 会话）

| 提交 | 内容 | 验证证据 |
|------|------|----------|
| `94dcc4a2` | TASK-013 注册表 + TASK-014 菜单与 Composer 接线 | `pnpm exec tsc --noEmit` 无输出；`vitest run` 96 文件 / 920 用例全绿；`modes.test.ts` 14 用例 |
| `a1457737` | TASK-015 模式参数行与运行标记 | `vitest run` 115 文件 / 1084 用例全绿；本卡 2 文件 22 用例；`pnpm typecheck` 无输出；5 份 DOM 快照 + style-grep 新增行 0 命中 |
| `d69d8c6` | TASK-016 GA 门面补丁 0030 + runner 转发命令 | 补丁栈重放 exit 0；`check-managed-ga-payload.mjs` OK；`pytest runner/tests` 569 passed；GA 进程级 E2E：四模式真实 prompt 注入同一 agent + stop/status（`docs/v1.4/evidence/TASK-016/`） |
| `135be28b` | TASK-017 P2P 组网核心（本机 WS 服务、配对码、节点表与七命令） | `cargo test` 全量 28 套件 0 FAIL；本卡 17 用例全绿（含 1 条 `#[ignore]` 双进程回环，由 `capture.sh` 驱动）；`docs/v1.4/evidence/TASK-017/` 四份证据 + 复现脚本 |

实施期发现的**前置偏差**（后续卡需按此修正，勿再按原文路径写）：

1. 文案落点不是 `gui/src/lib/i18n.tsx`，而是 `gui/src/i18n/locales/{zh,en}.ts`（`i18n.tsx` 只是 re-export 入口）。
2. GA 四种模式在 CLI 侧只有**一个可选自由文本参数**：`/hive [target]`、`/conductor [task]`、`/morphling [target]`、`/autorun [seed]`（`managed-ga/code/frontends/slash_cmds.py`）。参数行是文本输入，不是枚举下拉。
3. Rust 侧任何 `cargo check/test` 之前必须先跑 `scripts/prepare-cli-sidecar.sh --profile debug`，否则 `tauri-build` 报 `resource path target/tauri-sidecars/galley-aarch64-apple-darwin doesn't exist` 而整体失败。这是**所有 Rust 卡的物理前置**。
