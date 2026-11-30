# TASK-019 交付摘要（QQ / 钉钉 / 企业微信接入）

## 验收对照
| # | 断言 | 结果 | 证据 |
|---|---|---|---|
| 1 | 三平台配置校验正确 | 8/8 绿（`channel_tests`） | `cargo-test.log` |
| 2 | 必填缺失报明确字段名 | appId / appSecret / token / aesKey 逐个按 GUI 名报出 | `cargo-test.log` + `pytest.log` |
| 3 | 启动注入 env 且不含明文 secret | 3/3 平台，明文 0 次 | `env-check.log` |
| 4 | 重复启动只保留 1 个进程 | 1/1（第二个进程 rc=1 + `already running`） | `pytest.log` |
| 5 | 收消息→回消息闭环 | 3/3 平台各 1 条 | `stub-gateway.log` |
| 6 | 日志脱敏 | canary 命中 0 次 | `log-scan.txt` |
| 7 | 优雅停止 5s 内退出 | 0.45s / 0.15s / 0.15s | `env-check.log` |
| 8 | 真实平台连通 | **未执行**（需真实凭据） | `e2e.md` |

## 改动文件
- `core/src/im_supervisor/platform_config.rs` — 三平台配置结构、必填校验、env 注入映射、8 条单测
- `core/src/im_supervisor/manager.rs` — 启停分支接入三平台
- `core/src/im_supervisor/mod.rs` — 平台枚举与命令
- `runner/managed_im_supervisor.py` — `CHANNEL_SPECS` 三平台入口、前缀键读取、mykeys 覆盖、脱敏表补三平台、桩网关
- `runner/tests/test_im_platforms.py`（新建）— 10 条用例

## 复跑命令
```bash
cd core && cargo test im_supervisor
uv run --no-project --with pytest --with requests python -m pytest runner/tests/test_im_platforms.py -v
uv run --no-project --with requests python docs/v1.4/evidence/TASK-019/run_evidence.py
```
