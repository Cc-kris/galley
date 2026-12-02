# v1.4 缺口实现验收（2026-12-02）

范围：`docs/v1.4/coverage-gap-20261202.md` 列出的 12 条未实现项。文档类 3 条（A-01/A-02/A-03）按本轮指示不做，本轮完成 9 条代码缺口。

## 合并记录（主仓 `feature/ga-parity`）

| 分组 | 缺口 | 合并提交 | 落地位置 |
|---|---|---|---|
| W1 | F-08 / E-10 / F-09 | `774fa033` | `scripts/bundle-python.sh`、`scripts/check-bundled-python-managed-ga.sh`、`scripts/check-managed-ga-payload.mjs`、`runner/im_dependencies.py`、`runner/managed_im_supervisor.py`、`gui/src/components/screens/settings/im/RuntimeDependencyBlock.tsx` |
| W2 | B-04 | `506ab701` | `gui/src/lib/model-prices.ts`、`gui/src/components/screens/settings/SettingsPrices.tsx`、`core/src/db/message_cost.rs` |
| W3 | D-05 / D-07 / D-08 | `00a2e04c` | `core/src/commands/scheduled.rs`、`core/src/commands/agent_bbs.rs`、`core/src/db/agent_bbs.rs`、`gui/src/lib/agent-bbs.ts`、`gui/src/lib/ultraplan.ts`、`gui/src/components/conversation/UltraplanDialog.tsx` |
| W4 | D-12 / B-12 | `b0844b67` | `gui/src/components/conversation/ComposerModeMenu.tsx`、`gui/src/lib/modes.ts`、`gui/src/lib/cost-export.ts`、`gui/src/components/conversation/workspace/CostExportDialog.tsx`、`core/src/commands/cost.rs` |

合计 74 个文件、+4975 / -68 行。

## 验收结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `gui/node_modules/typescript/bin/tsc --noEmit` | 通过（0 error） |
| 前端单测 | `gui/node_modules/vitest/vitest.mjs run` | 128 文件 / 1132 测试全通过 |
| 前端构建 | `gui: npm run build` | 通过 |
| Core 测试 | `cargo test --manifest-path core/Cargo.toml` | 15 个测试组全通过，0 失败 |
| Runner 测试 | `pytest runner/tests`（Python 3.12 venv） | 581 通过；5 项失败为基线同款环境性失败（见下） |
| 打包校验 | `scripts/check-bundled-python-managed-ga.sh` | `managed GA import OK (bundle is bridge-ready)` / `OK` |
| 缺口探针 | `temp/galley_parallel/accept-probe.sh` | **15/15 PASS，0 FAIL** |

## 验收中发现并修复的问题

1. `gui/src/components/screens/scheduled/ScheduledTasksDialog.tsx`：`ScheduledTasksDialogProps` 漏声明 `onSelectSession`，`App.tsx` 传参导致 TS2322/TS2339。
2. `core/src/db/mod.rs`：只重导出 `AgentBbsPost`，漏 `AgentBbsReceipt`，`core/src/commands/agent_bbs.rs` 编译失败（E0422/E0425）。
3. 四个 worktree 缺 `core/python-bundle`（gitignored 资源），`cargo test` 编译期报缺资源；软链到主仓 bundle 后恢复正常。

## 已知非回归项

`runner/tests/test_im_platforms.py` 的 5 项失败（`test_channel_stub_gateway_closes_loop` ×3、`test_channel_second_start_is_refused`、`test_channel_stops_within_five_seconds`）在基线 `dfa53a89` 同一解释器下完全相同，属解释器/依赖环境问题，非本次改动引入。

## 遗留

- 文档类缺口 A-01/A-02/A-03 未做（本轮明确不做文档）。
- 探针判据必须按真实导出名/符号编写（例如 `RuntimeDependencyBlock`、`modeRequiresRuntime`），自拟关键词会产生假 FAIL。
