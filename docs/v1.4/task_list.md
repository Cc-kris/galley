# Galley v1.4 任务清单（task_list）

> 来源：`docs/v1.4/v1.4_technical_design_20261126_V1.md`（V3）+ `docs/v1.4/v1.4_feature_list_20261126_V1.md`（79 条）。
> 卡在 `docs/v1.4/tasks/`，一任务一 md；本表是唯一台账，卡文件必须与本表 ID 一一对应。
> 状态取值：`待开工` / `进行中` / `已验收` / `挂起`。

| 卡ID | 标题 | 优先级 | 卡类型 | 前置依赖及落地状态 | 主要落点 | 状态 |
|------|------|--------|--------|--------------------|----------|------|
| TASK-001 | 成本数据底座：messages 模型归属与价格表迁移 | P0 | DB 迁移卡 | 无 | `core/migrations/043_cost_model_pricing.sql` | 已完成（a485e9b4） |
| TASK-002 | 模型价格表读写命令与内置价目 | P0 | 后端接口卡 | TASK-001 未实现 | `core/src/db/pricing.rs`、`core/src/commands/*.rs` | 已完成（a485e9b4） |
| TASK-003 | 成本计算与缺价标记（写入时快照） | P0 | 后端接口卡 | TASK-001/002 未实现 | `core/src/db/message_cost.rs` | 已完成（a485e9b4） |
| TASK-004 | 会话成本明细查询命令 | P0 | 后端接口卡 | TASK-003 未实现 | `core/src/db/cost_query.rs` | 已完成（a485e9b4） |
| TASK-005 | 跨会话汇总查询与成本看板页面 | P0 | 页面卡 | TASK-004 未实现 | `core/src/db/cost_summary.rs`、`gui/src/components/conversation/workspace/CostPanel.tsx`、`settings/SettingsUsage.tsx` | 已完成（71dd4919；**2026-12-03 E2E 补接线**：`CostBoard` 原为无 import 的死代码，现由设置页「用量」分区挂载，`evidence/E2E-V14-FIX`） |
| TASK-006 | 右栏工作区外壳与四分区标签 | P0 | 页面卡 | 无 | `gui/src/components/layout/RightRail*.tsx` | 已完成（19fe22bd） |
| TASK-007 | 右栏成本分区 | P0 | 页面卡 | TASK-005/006 未实现 | `workspace/CostPanel.tsx`、`screens/MainView.tsx` | 已完成（af6e86bb；**2026-12-03 E2E 补接线**：`onViewSummary` 未透传导致「查看汇总」恒不渲染，现由 `MainView.onOpenUsageBoard` → 设置页用量分区，`evidence/E2E-V14-FIX`） |
| TASK-008 | 工作区注册表、文件树与任务/会话分区 | P1 | 页面卡 | TASK-006 未实现 | `workspace/WorkspacePanel.tsx`、`core/src/db/project.rs` | 已完成（06ff651e） |
| TASK-009 | 斜杠命令注册表与输入补全菜单 | P0 | 页面卡 | TASK-013 未实现（共用注册表） | `gui/src/lib/slash-commands.ts`、`ComposerSlashMenu.tsx` | 已完成（9fbec7dd） |
| TASK-010 | `/continue` 继续上次中断任务 | P0 | 功能卡 | TASK-009 未实现 | `gui/src/lib/continue-intent.ts`、`core/src/commands/session.rs` | 已完成（185bfca4） |
| TASK-011 | `/review` 代码审查命令 | P0 | 功能卡 | TASK-009 未实现 | `core/src/db/review.rs`、`gui/src/components/conversation/ReviewCard.tsx` | 已完成（3862d81d） |
| TASK-012 | `/model`、`/export`、`/workspace` 三命令 | P1 | 功能卡 | TASK-009 未实现 | `gui/src/lib/slash-commands.ts` 及相关面板 | 已完成（2fc7eee9） |
| TASK-013 | 模式注册表 `modes.ts` 与调用序列化纯函数 | P0 | 组件/工具卡 | 无 | `gui/src/lib/modes.ts`、`gui/src/lib/modes.test.ts` | 已验收（94dcc4a2，14 tests） |
| TASK-014 | 模式菜单：Goal 按钮改造 + 列出全部模式 | P0 | 页面卡 | TASK-013 已验收 | `gui/src/components/conversation/ComposerModeMenu.tsx`、`Composer.tsx` | 已验收（单测 18 用例 + DOM 快照：5 项且 Goal 可用、四 GA 模式 `aria-disabled=true`；2026-12-03 补**真机目视**：隔离实例 `GalleyE2E.app` 上点「模式」列 5 项/首项 Goal、四 GA 模式置灰、点条目+「启用」armed 并关菜单、ESC 解除 armed 全通过；证据 `docs/v1.4/evidence/TASK-014/e2e.md` + `e2e-realmenu.log`） |
| TASK-015 | 模式参数行与运行标记 | P1 | 页面卡 | TASK-013 已验收、TASK-014 已验收 | `ComposerModeEyebrow.tsx`、`ModeRunMarkers.tsx` | 已完成（a1457737，22 用例；5 份 DOM 快照） |
| TASK-016 | GA 门面补丁 `0030` 与四个 GA 模式转发 | P0 | 后端接口卡 | 无（GA 侧补丁与 Galley 主仓解耦） | `managed-ga/code/frontends/galley_facade.py`、`managed-ga/patches/0030-galley-facade.patch`、`runner/handlers.py` | 已验收（d69d8c6，33 单测 + GA 进程级 E2E；GUI 半程已在隔离实例真机跑通：点蜂群→2 个真实 worker→A/B 交付物，见 `evidence/TASK-016/e2e-gui.md`；途中发现并修复「武装态发送丢正文」缺陷，待重打包后复验） |

| TASK-017 | P2P 组网：本机服务、配对码、连接与节点列表 | P0 | 后端接口卡 | 无 | `core/src/p2p/mod.rs`、`gui/src/components/screens/settings/P2PSection.tsx` | 已验收（135be28b，17 用例 + 4 份证据；GUI 面板归 TASK-018） |
| TASK-018 | P2P 派活、结果回传与安全边界 | P0 | 功能卡 | TASK-017 未实现 | `core/src/p2p/dispatch.rs` | 已验收（提交 `feat(p2p): dispatch…`；7 单测 + 5 真实回环 + 7 面板用例；证据 `docs/v1.4/evidence/TASK-018`；桌面层命令注入待后续卡） |
| TASK-019 | IM 三平台注册表扩容与 QQ/钉钉/企微接入 | P0 | 后端接口卡 | 无 | `core/src/im_supervisor/mod.rs`、`runner/managed_im_supervisor.py` | 已交付（31 条 core 单测 + 10 条 runner 单测 + 3 平台桩网关闭环 + 明文 secret 命中 0；#8 真实平台联调待用户提供凭据；证据 `docs/v1.4/evidence/TASK-019`） |
| TASK-020 | IM 凭据、启停状态、降级与打包依赖 | P1 | 页面卡 | TASK-019 已交付 | `gui/src/components/screens/settings/im/*`、`core/src/im_supervisor/platform_config.rs` | 已交付（IM 分区 7 张卡片；59 条设置页单测 + core `im_supervisor` 48 条单测全绿；验收 #1-#8 全绿；证据 `docs/v1.4/evidence/TASK-020`；三平台真实凭据联调待用户提供） |
| TASK-023 | 横切：样式规范落地与双语文案 | P0 | 检查/工具卡 | 无 | `scripts/check-ui-style.mjs`、`scripts/check-i18n-keys.mjs`、`docs/v1.4/style-audit.md` | 已验收（7/7；`pnpm check:style` / `check:copy`；证据 `evidence/TASK-023`） |
| TASK-024 | 横切：性能、无障碍、日志脱敏与构建回归 | P1 | 检查/工具卡 | 无 | `scripts/`、`core/src/logging.rs` | 已验收（17/17，2026-12-02） |

| TASK-025 | 打包依赖：三平台 SDK 与组网加密库（F-08 + E-10） | P0 | 检查/后端工具卡 | TASK-019 已交付、TASK-020 已交付 | `scripts/bundle-python.sh`、`runner/im_dependencies.py`、`runner/tests/test_im_dependencies.py` | 已验收（774fa033，5/5 探针全绿；bundle 校验 OK；pytest 581 passed） |
| TASK-026 | IM 卡片运行时组件缺失降级态（F-09） | P1 | 页面卡 | TASK-025 已交付（`dependency_error` 契约冻结） | `gui/src/components/screens/settings/im/RuntimeDependencyBlock.tsx`、`RuntimeDependencyBlock.test.tsx`、`RuntimeDependencyBlock.click.test.tsx` | 已验收（774fa033，3/3 单测全绿；i18n 逐字一致） |
| TASK-027 | 设置页模型价格维护分区（B-04） | P1 | 页面卡 | TASK-002 已完成（价格命令齐全） | `gui/src/lib/model-prices.ts`、`gui/src/components/screens/settings/SettingsPrices.tsx`、`SettingsPrices.test.tsx` | 已验收（506ab701，4/4 单测全绿；tsc 0 error） |
| TASK-028 | `/scheduler` 定时任务斜杠命令（D-05） | P1 | 功能卡 | TASK-009 已完成（斜杠注册表就绪） | `gui/src/lib/slash-commands.ts`、`gui/src/lib/slash-actions.ts`（仅新增 `scheduler` 分支）、`slash-commands.test.ts`/`slash-actions.test.ts`（新增用例） | 已验收（00a2e04c，23/23 + 28/28 测试全绿） |
| TASK-029 | 模式菜单 GA 运行时置灰与提示（D-12） | P1 | 页面卡 | TASK-013 已验收（`MODE_IDS`/`requires:"ga-runtime"` 契约）、TASK-014 已验收 | `gui/src/lib/modes.ts`、`gui/src/components/conversation/ComposerModeMenu.tsx`、`ComposerModeMenu.test.tsx` | 已验收（b0844b67，4/4 单测全绿；tooltip 文案「需要 GA 运行时」） |
| TASK-030 | Agent BBS 公告板面板与未读标记（D-07） | P2 | 页面卡 | 无（GA 侧 `agent_bbs.py` 已就绪，GUI 从零搭建） | `gui/src/lib/agent-bbs.ts`、`gui/src/lib/agent-bbs.test.ts`、`gui/src/components/conversation/AgentBbsDialog.tsx`、`AgentBbsDialog.test.tsx`、`core/src/commands/agent_bbs.rs`、`core/src/db/agent_bbs.rs` | 已验收（00a2e04c，2+2 单测全绿；Rust `cargo test` 全绿） |
| TASK-031 | UltraPlan 计划卡片与回灌（D-08） | P2 | 页面卡 | 无（GA 侧 `ga_ultraplan.py` 已就绪，GUI 从零搭建） | `gui/src/lib/ultraplan.ts`、`gui/src/lib/ultraplan.test.ts`、`gui/src/components/conversation/UltraplanDialog.tsx`、`UltraplanDialog.test.tsx`、`core/src/commands/ultraplan.rs` | 已验收（00a2e04c，2+2 单测全绿；Rust `cargo test` 全绿；**2026-12-03 E2E 修真实点击缺陷**：BRIDGE 的 `[phase]/[done]` 诊断行污染 stdout 致 `Invalid GA UltraPlan result`，已改 `redirect_stdout(sys.stderr)`，`evidence/E2E-V14-FIX/ultraplan-bridge-before-after.txt`） |
| TASK-032 | 成本汇总 CSV/JSON 导出（B-12） | P2 | 页面卡 | TASK-005 已完成（成本数据链路已通） | `gui/src/lib/cost-export.ts`、`gui/src/lib/cost-export.test.ts`、`gui/src/components/conversation/workspace/CostExportDialog.tsx`、`core/src/commands/cost.rs`（仅新增 `export_cost_summary`） | 已验收（b0844b67，3/3 单测全绿；cost-export 导出「csv」分支已实现） |

## 批次建议

| 批次 | 卡 | 出口条件 |
|------|----|----------|
| 第 0 批（门禁与底座） | TASK-001、TASK-013、TASK-016、TASK-023 | 迁移可跑、注册表单测绿、GA 补丁可重放、样式检查脚本可跑 |
| 第 1 批（M1 成本） | TASK-002 → TASK-003 → TASK-004 → TASK-005 → TASK-007 | 成本链路端到端可查、右栏成本卡可见 |
| 第 2 批（M2 右栏与命令） | TASK-006 → TASK-008、TASK-009 → TASK-010/011/012 | 右栏可用、斜杠命令可用 |
| 第 3 批（M3 模式入口） | TASK-014 → TASK-015、TASK-016 联调 | Goal 按钮点开列 5 模式，四 GA 模式可发起 |
| 第 4 批（M4/M5） | TASK-017 → TASK-018、TASK-019 → TASK-020 | 组网、IM 各自可用 |
| 第 5 批（收口） | TASK-024 | 性能/无障碍/日志/构建全绿 |
| 第 6 批（v1.4 缺口收口） | TASK-025 ~ TASK-032（八卡并行） | 三平台 SDK/组网依赖打包校验 OK、F-09 降级态、价格分区、`/scheduler`、模式菜单置灰、Agent BBS、UltraPlan、CSV 导出全部落地；tsc 0 error / vitest 128 文件 1132 测全绿 / cargo 15 组全绿 / 探针 15/15 |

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
## 实施进度（2026-12-02 会话：v1.4 缺口收口）

九个代码缺口由 4 个 worker 并行实现，主仓 `feature/ga-parity` 分四组合入，整体验收通过。

| 提交 | 内容 | 验证证据 |
|------|------|----------|
| `774fa033` | TASK-025 三平台 SDK 与组网依赖打包校验 + TASK-026 F-09 依赖缺失降级态 | `bundle-python.sh` / `check-bundled-python-managed-ga.sh` 校验 OK；`pytest runner/tests` 581 passed（5 项失败与基线 `dfa53a89` 逐条相同）；`RuntimeDependencyBlock` 3 用例全绿 |
| `506ab701` | TASK-027 设置页模型价格维护分区（B-04） | `SettingsPrices.test.tsx` 4 用例全绿；`tsc --noEmit` 0 error |
| `00a2e04c` | TASK-028 `/scheduler`（D-05）+ TASK-030 Agent BBS（D-07）+ TASK-031 UltraPlan（D-08） | `slash-commands` 23 + `slash-actions` 28 + `agent-bbs` 2 + `AgentBbsDialog` 2 + `ultraplan` 2 + `UltraplanDialog` 2 用例全绿；`cargo test` 15 组全绿 |
| `b0844b67` | TASK-029 模式菜单 GA 运行时置灰（D-12）+ TASK-032 成本 CSV 导出（B-12） | `ComposerModeMenu` 4 + `cost-export` 3 用例全绿；`tsc --noEmit` 0 error |
| `88ddf3c1` | 整体验收留档 | `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；`vitest` 128 文件 / 1132 用例全绿；`vite build` OK；15 条探针 15/15 |

未做（按用户指示）：文档类 A-01/A-02/A-03。