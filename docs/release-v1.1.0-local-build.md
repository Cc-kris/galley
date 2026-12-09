# Sirius v1.1.0 发版进度与坑位记录（2026-12-09）

## 已完成
- PR #2 合并 → merge commit `b299d908`（main 顶端）
- 版本一致性：5 个文件 = 1.1.0（`zsh -lc 'node scripts/check-version-consistency.mjs --tag=v1.1.0'`）
- annotated tag `v1.1.0` 已推 origin → 触发 Release run **48306535923**

## 核心阻塞：GitHub macOS runner 不可分配
- Release run 48306535923 中两个 macOS job 均 **steps=0**、排队整 15 分钟（12:54:34→13:09:36）被判 `cancelled`
- check.yml 中 `Core (x86_64-apple-darwin)` 连续 3 次同现象
- workflow 里**没有** timeout-minutes，仓库是 public、无分支保护
- 结论：GitHub 侧 macos-15 runner 容量问题，与代码无关
- 后果：release job `needs: build` 不会运行 → 不会有 Release，也不会有任何产物

## 本机出包路线（正在走）
### 环境坑（务必记住）
1. PATH 上的 `cargo`/`rustc` 是 **Homebrew 1.94.1**，sysroot **只有 aarch64**
   → 交叉编译必须 `export PATH="$HOME/.cargo/bin:$PATH"`（rustup 1.100.1，含 x86_64-apple-darwin std）
2. `node`/`pnpm` 只在 `zsh -lc` 登录 shell 可见（/usr/local/bin, /opt/homebrew/bin）
3. **updater 签名**：`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 若不设置，tauri 会尝试**交互式读取密码** → 报
   `failed to decode secret key: incorrect updater private key password: Device not configured (os error 6)`
   → 必须显式 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""`（该密钥无密码）
4. updater 签名私钥：`/Users/mac/Documents/GAdocs/galley-release-key/galley.key`（348 字符 base64 单行）
   公钥 `.pub` 与仓库 var `GALLEY_UPDATER_PUBKEY` **完全一致**（已校验 MATCH）
5. 仓库 vars：`GALLEY_UPDATER_PUBKEY`、`GALLEY_UPDATER_ENDPOINT`
   （endpoint = https://raw.githubusercontent.com/Cc-kris/galley/galley-update-channel/updates/stable/latest.json）

### 构建步骤（release.yml macOS 等价）
1. `./scripts/bundle-python.sh mac-arm64` / `mac-x64`（产物在 core/python-bundle/python）
2. `node scripts/check-managed-ga-payload.mjs`
3. `./scripts/prepare-cli-sidecar.sh --target <target>`
4. 写 `core/tauri.updater.generated.conf.json`：
   ```json
   {"build":{"beforeBuildCommand":"pnpm --dir gui build"},
    "bundle":{"createUpdaterArtifacts":true},
    "plugins":{"updater":{"pubkey":"<var>","endpoints":["<var>"]}}}
   ```
5. `cd gui && TAURI_ENV_TARGET_TRIPLE=<target> pnpm tauri build --target <target> --config tauri.updater.generated.conf.json`
6. `node scripts/check-managed-ga-app-bundle.mjs core/target/<target>/release/bundle/macos/Galley.app`
   （注意：本机产物名是 `Sirius.app`，脚本可能硬编码 Galley → 需确认）
7. `./scripts/rename-artifact.sh <target>`
8. 收集：dmg + `*.app.tar.gz` + `*.app.tar.gz.sig` → 应命名为
   `Sirius_<version>_macOS_<arch>.app.tar.gz(.sig)`

### 已产出（aarch64）
- `core/target/aarch64-apple-darwin/release/bundle/dmg/Sirius_1.1.0_aarch64.dmg`（96M）✅
- `core/target/aarch64-apple-darwin/release/bundle/macos/Sirius.app.tar.gz`（95M）✅
- `core/target/aarch64-apple-darwin/release/bundle/macos/Sirius.app.tar.gz.sig` ✅（空密码签名成功）

## Windows
- CI Windows job 正常运行中（31 steps），产物将由 CI 上传 artifact

## 备份
- `backup/pre-clean-1.1` = `077df9c2`，勿删
