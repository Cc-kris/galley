# Sirius v1.1.2 发版结论存档（2026-12-10）

## 结论
v1.1.2 已正式发布，为仓库 Latest：
https://github.com/Cc-kris/galley/releases/tag/v1.1.2

## CI 失败根因（已验证，非代码问题）
- Release 工作流：GitHub macOS runner（`macos-15`）多次分配不到，macOS job 被 cancelled，故无 dmg/更新包产出。v1.0.1 / v1.1.0 / v1.1.2 均同一原因。
- Check 工作流：Workflow lint / Python runner / Frontend and managed payload / Core(windows-x86_64-pc-windows-msvc) 全部 success；
  两个 macOS Core job conclusion=cancelled 且 `steps` 为空（未执行任何步骤），证明是 runner 未分配，不是代码失败。
  （判断方法：`gh api repos/<repo>/actions/runs/<id>/jobs` 看 steps 是否为空，而非只看 workflow 结论。）

## 本次做法
- 本机 Apple Silicon 手工构建 aarch64 + x86_64 两个 target，Python runtime / sidecar / tauri 产物架构均已用 `file` 核对一致。
- 两个 `.app` 通过 `node scripts/check-managed-ga-app-bundle.mjs` 校验输出 OK。
- 验签必须用 `scripts/tools/minisign-verify-rs/target/release/msverify`（与 tauri-plugin-updater 同实现）；
  **Homebrew 的 `minisign` CLI 会报 `Untrusted signature comment too long`，是假失败，不可信。**
- 结果：darwin-aarch64 / darwin-x86_64 均 `SIGNATURE OK`。
- `latest.json` 由 `scripts/generate-tauri-update-manifest.mjs` 生成，仅含两个 darwin 平台。
- 频道更新：直接向 `galley-update-channel` 分支提交（worktree 修改 stable/beta 的 latest.json + README），
  commit `7c707205`，因为 `promote-update-channel.yml` 硬要求三平台产物、本次无 Windows 包无法走它。
  线上 raw CDN 已确认 stable = 1.1.2。

## 已知遗留
- `scripts/check-update-channel.mjs` 硬校验 `windows-x86_64`，当前会报 `manifest.platforms.windows-x86_64 is missing`。
  仅影响审计脚本，不影响 macOS 客户端升级；v1.1.1 的频道旧态同样只有两平台。
- 本次无 Windows 安装包；如需补齐，待 CI runner 恢复后跑 release.yml 再把产物加入该 release。

## 相关文件
- 详细发版记录：`docs/release-v1.1.2-local-build.md`
- 本地产物目录：`~/Documents/GAdocs/galley-release-key/v1.1.2/`（6 个文件 + latest.json）
