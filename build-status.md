# v1.0.1 本地出包状态（2026-12-08 00:20 CST）

## ✅ arm64 完整成功
- 产物已收集：`artifacts/aarch64-apple-darwin/`
  - Galley_1.0.1_macOS_aarch64.dmg (98M)
  - Galley_1.0.1_macOS_aarch64.app.tar.gz (96M)
  - Galley_1.0.1_macOS_aarch64.app.tar.gz.sig (404B)
- dmg 内 Info.plist 版本已验证 = 1.0.1
- updater 签名私钥：`~/Documents/GAdocs/galley-release-key/galley.key`（空口令，pub 与 GitHub var MATCH）

## ✅ 构建命令（可复用）
```bash
cd /Users/mac/Documents/Dev/galley/gui
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/Documents/GAdocs/galley-release-key/galley.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
export GALLEY_UPDATER_PUBKEY="<gh var>"
export GALLEY_UPDATER_ENDPOINT="<gh var>"
export TAURI_ENV_TARGET_TRIPLE=<triple>
pnpm tauri build --target <triple> --config tauri.updater.generated.conf.json
```
- conf 必须写在 `core/tauri.updater.generated.conf.json`（repo .gitignore 已忽略）
- 前置：`./scripts/prepare-cli-sidecar.sh --target <triple>` + `./scripts/bundle-python.sh mac-arm64|mac-x64`
- 耗时：cargo 约 4-5 分钟

## ❌ x64 失败根因
- rustc 是 Homebrew 版 1.94.1，无 rustup，未装 x86_64-apple-darwin std（error E0463 can't find crate for core）
- Rosetta 已装（oahd 在）
- 修法：装 rustup + `rustup target add x86_64-apple-darwin`
- bundle-python mac-x64 正在下载 PBS（后台进行中）

## ⏳ Windows 下载
- artifact id=16072428692，zip 下载极慢（13M/64M）
- 后台 gh api .../artifacts/16072428692/zip 下载中

## ⏭ 剩余步骤
1. x64 构建（需 rustup target）
2. 等 Windows zip 下载完
3. 生成 latest.json
4. `gh release create v1.0.1 --draft`（tag 已存在，用 --draft）
5. 上传所有产物
6. `gh release edit v1.0.1 --draft=false --latest`
7. promote 通道

## ⚠ 关键约束
- 切勿删/移 tag v1.0.1
- commit a758419b 在 origin/main
