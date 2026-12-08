# Sirius 1.0 并行复测进度（2026-10-29）

- 代码：`/Users/mac/Documents/Dev/galley/repo-v1.0`，HEAD `48ce733b`，branch `feature/sirius-v1.0`（未 push）
- 安装候选：`Sirius.app` + `Sirius_1.0.0_aarch64.dmg`（构建 19:57 成功）
- 用户库：`~/Library/Application Support/app.galley/workbench.db`，schema 43，integrity ok

## 已确认

| 项 | 结果 | 证据 |
|---|---|---|
| Playwright E2E | **64/64 PASS，0 FAIL，两轮均 64/64** | `/Users/mac/Documents/Dev/galley/tasks/pw-e2e-1029/playwright.log`；已拷 `docs/v1.0/evidence/e2e-20261029/playwright-64-20261029.log` |
| Core 定向测试 | **98/98 PASS，10 个 binary rc=0** | `w_core/logs/02_tests_timeline.log`（goal_socket 9、cost 5、tag 3、migration054 23、migration055 6、prompt 7、brand 14、rollback、reconcile、run_end） |
| AC-05 | PASS（dmg 可挂载；隔离 HOME 启动建库/socket 稳定） | 测试副本改 bundle id 避开真实 Galley；`docs/v1.0/evidence/ac05-*` |
| AC-01/07/08/35/36 | PASS | `docs/v1.0/ac-audit-20261029.txt` |
| AC-13 | **BLOCKED**：origin 无 `sirius-update-channel`，配置 URL 404 | 同上；需用户授权 push 新 remote/branch |
| AC-26/33 | 风险：updater endpoint 404；未见 `.sig` 资产/双通道同字节 manifest 实证 | 待 `w_bundle` 最终结论 |

## 待收

- `w_core`：隔离 `real_goal_chain` 真实 runner→IPC 结果（AC-28/29/30）
- `w_bundle`：AC-06 icon 三项、AC-11 identifier/pubkey、AC-26/AC-33 通道与签名
- `w_cli`：AC-03/09/10/12/17/31 隔离 CLI/旧库；已确认 sidecar 的 9/201 拒绝、10/200 接受
- `w_pw64`：Run1/Run2 均 64/64，正在落盘报告

## 重要口径

- AC-06 必须三项同时成立，且真实构建/安装后桌面、关于、安装包、托盘均用 Sirius 图标；不能因文件存在提前 PASS。
- AC-09/26/33 需要真实双通道/旧客户端证据；本地 mock 不能替代，缺证据只能 PARTIAL/BLOCKED。
- AC-13 推送需用户授权，未推送前不得写 PASS。
- 收工用 `ga_worker.py --stop/--clean`，不 kill。
