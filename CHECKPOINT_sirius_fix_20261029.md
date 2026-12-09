# Sirius 1.0 修复轮 checkpoint（2026-10-29）

## 目标
修 10 个 FAIL + 6 个 PARTIAL，然后重跑 E2E。Repo `repo-v1.0`，branch `feature/sirius-v1.0`，HEAD `48ce733b`。

## 硬约束
- 不碰真实 `~/Library/Application Support/app.galley` DB，不对生产库启动 1.0 GUI/Core。
- 不杀非自己启动的进程，不读/移动私钥。
- worker 不 commit/push；收工用 `--stop <TASK>`，不要 `--clean` 影响其他 direct worker。

## Worker 派发坑（已踩）
- `ga_worker.py --task` 的 cwd 是 `managed-ga-state/temp`，不是任务目录。
- `--input` 必须写 **context.json 绝对路径**，否则 worker 会误读 temp 下最近的 context.json。
- 首次 5 个误派已 `--stop`，确认 18:25 后零文件改动，随后用绝对路径重启。

## 5 个 worker 与状态
| worker | 任务 | 模型 | 状态 |
|---|---|---|---|
| A_migration | 044 幂等 + 回归测试 | 5 | 运行中，cargo 冷编译 |
| B_brand | 品牌/链接 | 6 | **已完成**；链接已改 `Cc-kris/galley`；About 上游 label 错写成 `Built on Sirius`，需改回 `Galley` |
| C_packaging | updater/安装包 | 8 | 运行中；`core/tauri.conf.json` 已写 pubkey/endpoints，release matrix 未完成 |
| D_realloop | AC-28/29/30 真链路 | 13→2 | 前两次 SSE 403，已换模型 2 重启 |
| E_visual | AC-36 截图 | 4→9→0 | 运行中；`gui/e2e/ac36-visual.spec.ts` 已写，截图尚未产出 |

## 已确认事实
- 公钥（base64）：`/Users/mac/Documents/GAdocs/galley-release-key/galley.key.pub`
- updater endpoint 已配：`https://raw.githubusercontent.com/Cc-kris/galley/sirius-update-channel/updates/stable/latest.json`
- release workflow 校验分支为 `sirius-update-channel`。
- 源码 `migration_backup.rs` 已有 `preflight_sql_for` 044 幂等分支；A 新增 `core/tests/migration_044_idempotent_test.rs`。
- 安装态 `/Applications/Sirius.app` 仍是旧二进制；源码修完必须重建才能让 AC-17 安装态通过。
- 无 dmg/msi/AppImage；`bundle.targets` 已被 C 改为 `all`。

## 下一步
1. B 已收工：修正 About `label="Built on Sirius"` → `"Built on Galley"`，重跑 `brand-smoke.spec.ts`。
2. 等 A/C/D/E 收工，逐项 review diff + 跑定向测试。
3. 重建 Sirius.app（隔离数据目录），复跑升级 044。
4. 重跑全量 Playwright + Core/runner 测试，更新 `docs/v1.0/evidence/e2e-20261029/SIRIUS_1.0_E2E_VERIFICATION.md`。
