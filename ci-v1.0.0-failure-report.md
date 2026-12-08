# v1.0.0 GitHub Actions 失败诊断（2026-12-07）

仓库：Cc-kris/galley　触发提交：f49f5a59（tag v1.0.0 / main 同 SHA）

## 一、Release run 47825436005（tag v1.0.0）→ failure

| job | 结果 | 原因 |
|---|---|---|
| build (windows-2022, x86_64-pc-windows-msvc) | failure 6m39s | **真实编译错误 E0599** |
| build (macos-15, x86_64-apple-darwin) | cancelled | 矩阵 fail-fast 被 Windows 拖垮 |
| build (macos-15, aarch64-apple-darwin) | 运行中/终态见 run 页面 | — |

### Windows 真实错误（`Prepare CLI sidecar` 步骤，exit code 101）

```
error[E0599]: no associated function or constant named `new_v4` found for struct `Uuid`
  --> src\commands\ultraplan.rs:45:52
45 |         .join("temp").join("ultraplan").join(Uuid::new_v4().to_string());
```

### 根因（已用 cargo tree 双目标对比取证）

- `core/src/commands/ultraplan.rs:2` 写的是 `use sqlx::types::Uuid;`，`sqlx` 在 core/Cargo.toml 中
  声明为 `default-features = false, features = ["runtime-tokio","sqlite"]`，**不带 uuid 的 v4**。
- macOS 本机能过，是因为 `notify-rust` → `uuid feature "v4"`（`mac-notification-sys` 是 macOS 专属路径）把 v4 联邦上来了：
  `cargo tree -e features -i uuid`（host）里可见 `uuid feature "v4"`。
- `cargo tree -e features -i uuid --target x86_64-pc-windows-msvc` 里 uuid **只由 schemars 引入，无 v4** →
  Windows 上 `Uuid::new_v4()` 不存在。这就是「本地绿 / CI 红」的原因，属跨平台特性联邦差异，不是网络或缓存问题。

### 修法

1. `core/Cargo.toml` 显式加 `uuid = { version = "1", features = ["v4"] }`（不依赖传递依赖碰运气）。
2. `core/src/commands/ultraplan.rs` 的 `use sqlx::types::Uuid;` 改为 `use uuid::Uuid;`（直接引自新声明，语义等价，sqlx 的 Uuid 就是 uuid::Uuid 的再导出）。

## 二、Check run 47825438935（main push）→ failure

| job | 结果 |
|---|---|
| Workflow lint | success |
| Python runner | failure（Pytest） |
| Frontend and managed payload | failure（仅 vitest worker 启动抖动） |
| Core matrix | skipped（依赖上游失败） |

### 1) Python runner：5 条 IM 测试失败（已定位并修复）

失败用例：`runner/tests/test_im_platforms.py` 中
`test_channel_stub_gateway_closes_loop[qq/dingtalk/wecom]`、`test_channel_second_start_is_refused`、
`test_channel_stops_within_five_seconds`，断言 `assert 'error' == 'running'`。

根因（两步，都存在）：
1. 测试用 `env = dict(os.environ)` 派生子进程，**隐式依赖**调用方 shell 已导出 `GALLEY_RUNTIME_KIND=managed`。
   在 Galley 内部跑 pytest 时该变量在，CI（ubuntu）不在 → supervisor 直接
   `_emit(state="error", lastError="not a managed runtime")` 退出（managed_im_supervisor.py:1428）。
2. 补上 marker 后暴露第二个问题：supervisor 会 `os.chdir(managed_state_root)`（第 1097 行），
   而测试给的 `GALLEY_GA_STATE_ROOT=<state_dir>/ga-state` 目录**从未创建** →
   `FileNotFoundError` 被 `_redirect_logs` 写进 `state_dir/<platform>.log`，stdout 无状态行，
   测试只看到 "no status line" 空 stderr。

修复：`_spawn_channel` 中显式设置 `GALLEY_RUNTIME_KIND=managed`、先 `mkdir` 出 ga-state 目录再注入
`GALLEY_GA_STATE_ROOT`。

验证：清空宿主变量后运行（模拟 CI 干净环境）
`env -u GALLEY_RUNTIME_KIND -u GALLEY_GA_STATE_ROOT <py> -m pytest runner/tests/test_im_platforms.py -q`
→ **11 passed in 2.92s**（修复前 5 failed）。

### 2) Frontend：仅 1 个文件、且非断言失败

114 个测试文件 / 1087 条用例通过，只有 `ComposerModeEyebrow.test.tsx` 报
`Failed to start forks worker` —— vitest worker 进程启动失败，属 CI 资源抖动，重跑即绿。

## 三、结论与后续

- 阻断发布的**唯一真实代码缺陷**是 uuid/v4 缺失（Windows 编译失败）。
- CI 的 Python 失败是测试对宿主环境的隐式依赖（本分支新增测试引入，v0.6.6 无此文件，故旧版本是绿的）。
- tag v1.0.0 已推送，**不要移动/强推 tag**；修完发布 v1.0.1。
