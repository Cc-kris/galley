# v1.1.2：自动更新「开发版未连接更新通道」根因与修复（2026-12-11）

## 根因（已闭环）
`core/src/app_update.rs` 的 `updater_inputs()` 原先**只读编译期环境变量**
`option_env!("GALLEY_UPDATER_PUBKEY")` / `option_env!("GALLEY_UPDATER_ENDPOINT")`，
只有 CI（release.yml）会注入它们。本地与官方 v1.1.2 构建都没注入 → 返回 None
→ `AppUpdateCheckResult::Unconfigured` → 前端显示「开发版未连接更新通道」。

而二进制里其实**已经烘焙了** `plugins.updater` 配置（来自
`core/tauri.updater.generated.conf.json`，tauri 的 `generate_context!` 会把它编进二进制）：
- pubkey 与 endpoints 字符串在 `strings` 输出里各出现 1 次
- 证据：官方 v1.1.2 的 `Sirius` md5 `08101f7011c4e652442b520f5aa107b0`
  与本地 `core/target/aarch64-apple-darwin/release/Sirius.app` **完全相同**
  → 官方包同样没有 env 注入，装上仍然是「开发版」。**下载官方包不能解决问题。**

## 修复
`updater_inputs(app)` 改为：先看 env，为空则回退读 `app.config().plugins.0["updater"]`
（`pubkey` 字符串 + `endpoints[0]`），返回 `(String, String)`。
`check_available_update` / `updater_configured` 签名同步改为接收 `&AppHandle`。
`cargo check` 通过（45.7s，仅存既有 dead_code warning）。

## 构建（本地 Apple Silicon）
```
scripts/bundle-python.sh mac-arm64          # 必须 arm64！之前是 x86_64
scripts/prepare-cli-sidecar.sh --target aarch64-apple-darwin
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/Documents/GAdocs/galley-release-key/galley.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
cd core && ../gui/node_modules/.bin/tauri build --target aarch64-apple-darwin \
  --bundles app,dmg --config tauri.updater.generated.conf.json
```
无全局 cargo-tauri，用 `gui/node_modules/.bin/tauri`（2.11.1）。

产物：`core/target/aarch64-apple-darwin/release/bundle/{macos,dmg}/`
- Sirius.app / Sirius.app.tar.gz / .tar.gz.sig（签名成功）
- Sirius_1.1.2_aarch64.dmg
- 新二进制 md5 `ca5c54c4f2a97c6b06efc2a314600186`
- 版本 1.1.2，bundle id `app.sirius`
- 包内 managed-ga 三个文件 md5 与源码一致（含 agent_loop 别名 / ga 嗅探 / llmcore image）

## 待办
1. 安装新包（覆盖 /Applications/Sirius.app）
2. 发版后更新 `galley-update-channel` 分支的 `updates/stable/latest.json` 指向新 manifest
3. 老客户端（1.1.1）因同一 bug 不会自动收到→需要用户手动装一次 1.1.2，之后才能自动更新
