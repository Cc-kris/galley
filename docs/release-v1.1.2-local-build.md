# Sirius v1.1.2 本地构建发版记录

日期：2026-12-10
版本：1.1.2（tag `v1.1.2` → commit `6c82cc96`）

## 为什么本地构建

GitHub Actions 的 macOS runner（`macos-15`）持续容量不足，`Release` 工作流在
v1.0.1 / v1.1.0 / v1.1.2 均未能分配 runner，macOS job 被取消，无法产出 dmg / updater 包。
因此本次两个 macOS 架构的产物在本地 Apple Silicon 机器上手工构建并上传。

同一轮 `Check` 工作流的结论：`Workflow lint` / `Python runner` / `Frontend and managed payload` /
`Core (x86_64-pc-windows-msvc)` 全部 success；两个 macOS `Core` job 因未分配到 runner 被
cancelled（无任何步骤执行），属于基础设施问题，非代码失败。

## 构建步骤

```bash
# aarch64
rustup target add aarch64-apple-darwin x86_64-apple-darwin
pnpm run build:managed-ga            # Python managed 运行时与 runner 资源
pnpm --dir core tauri build --target aarch64-apple-darwin
pnpm --dir core tauri build --target x86_64-apple-darwin
```

Sidecar `galley` 与内置 `python3.11` 分别以对应目标架构编译，已用 `file` 核对架构一致；
两个 `.app` 均通过 `node scripts/check-managed-ga-app-bundle.mjs` 校验（输出 `OK`）。

## 签名与清单

- updater 私钥：`minisign` / tauri 内置签名器（密钥位于 `galley-release-key/`，仅引用未读取）。
- 每个平台生成 `.app.tar.gz` 与 `.app.tar.gz.sig`；`latest.json` 由
  `scripts/generate-tauri-update-manifest.mjs` 生成，仅包含 `darwin-aarch64`、`darwin-x86_64`
  （本次无 Windows 安装包）。
- 验签使用 `scripts/tools/minisign-verify-rs`（`msverify`），与 `tauri-plugin-updater`
  同一实现。注意：Homebrew 的 `minisign` CLI 无法验证 tauri 产物（会报
  `Untrusted signature comment too long`），不要用。

验签结果：

```
darwin-aarch64: SIGNATURE OK
darwin-x64:     SIGNATURE OK
```

## 发布

- GitHub Release：https://github.com/Cc-kris/galley/releases/tag/v1.1.2
  资产：两个 `.dmg`、两个 `.app.tar.gz`、两个 `.sig`、`latest.json`。
- 更新频道 `galley-update-channel` 已提升：`updates/stable/latest.json` 与
  `updates/beta/latest.json` 均指向 `1.1.2`（commit `7c707205`）。
  因本次缺 Windows 平台条目，官方 `scripts/check-update-channel.mjs` 会报
  `manifest.platforms.windows-x86_64 is missing`；这只影响审计脚本，客户端 macOS 更新正常。
  已通过 Raw CDN 确认线上 `stable/latest.json` 版本为 `1.1.2`。

## 用户侧安装提示

macOS 首次打开：

```bash
xattr -dr com.apple.quarantine /Applications/Sirius.app
```
