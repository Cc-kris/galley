# Sirius v1.1.1 发版记录（2026-12-09）

补丁版，只承载 v1.1.0 之后的一个修复。产物全部在本机（Apple Silicon + Rosetta）构建，
GitHub mac runner 不可用，没有 CI 参与。

## 内容
唯一功能改动是 FTS 重复插入修复（commit `dd155ec4`）：迁移完成后再点一次
「同步新增数据」，原来会把 `messages_fts` 条目重复插一遍
（`INSERT OR IGNORE` 对无唯一约束的 FTS5 虚拟表无效 → 搜索结果重复）。
现在写入前按自然键过滤，重复点击安全。回归测试见
`core/src/legacy_migration.rs` 的 `reimport_does_not_duplicate_fts_rows`。

## 版本号（5 处，全部 1.1.0 → 1.1.1）
- `package.json`、`gui/package.json`、`core/tauri.conf.json`
- `core/Cargo.toml`、`cli/Cargo.toml`
- `core/Cargo.lock` 里 `galley-core` / `galley-cli` 的 version 行（容易漏，漏了 tauri 会报版本不符）

tag `v1.1.1` → commit `7c9c54f0`（`chore(release): v1.1.1`），远端 `Cc-kris/galley`。

## ⚠️ 出包必须带 updater config
**这是本轮最大的坑。** 不加 `--config tauri.updater.generated.conf.json` 时，
tauri 只产出 `.app` + `.dmg`，**不会**生成本版本号的 `*.app.tar.gz`；
而旧版本遗留的同名 `Sirius.app.tar.gz` 还躺在 `bundle/macos/` 里，
看上去“有产物”，实际内部 `Info.plist` 是上一版的 —— 自更新必然失败。

```bash
cd core
../gui/node_modules/.bin/tauri build --target <triple> --bundles app,dmg \
  --config tauri.updater.generated.conf.json
```

该 config 由 CI 的 workflow 动态生成（`.github/workflows/release.yml` 150 行附近），
内容是 `createUpdaterArtifacts: true` + updater `pubkey` + endpoint
（`raw.githubusercontent.com/Cc-kris/galley/galley-update-channel/updates/stable/latest.json`）。
本机已留一份在 `core/tauri.updater.generated.conf.json`，可直接复用；
注意本地这份的 `beforeBuildCommand` 被简化成了 `pnpm --dir gui build`，
**不包含** `prepare-cli-sidecar` —— 所以 sidecar 要单独先跑一次
（见下面完整链路）。

安全起见：每次出包前先 `rm -f core/target/<triple>/release/bundle/macos/*.tar.gz*`，
拿到产物后校验 `tar -xzOf ... Sirius.app/Contents/Info.plist | grep CFBundleShortVersionString`。

## 完整链路（每个架构跑一遍）
```bash
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/Documents/GAdocs/galley-release-key/galley.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""   # 密码必须显式置空，否则会等输入

./scripts/bundle-python.sh mac-arm64        # 或 mac-x64（x64 需 Rosetta）
./scripts/prepare-cli-sidecar.sh --target aarch64-apple-darwin
cd core && ../gui/node_modules/.bin/tauri build --target aarch64-apple-darwin \
  --bundles app,dmg --config tauri.updater.generated.conf.json
```
顺序不能反：`bundle-python` 决定打进包里的 Python 是哪套架构，`prepare-cli-sidecar`
补齐 `galley-<triple>`，两者都要在 `tauri build` 之前完成。**必须在 `core/` 目录里跑
tauri**，因为 `tauri.conf.json` 在这里、`frontendDist` 是相对它的 `../gui/dist`。

## 产物改名
- `.dmg`：`./scripts/rename-artifact.sh <triple>` 插入 `macOS` 段（它只处理 dmg）
- `*.app.tar.gz`：tauri 输出叫 `Sirius.app.tar.gz`（不含版本号），**必须手动改名**为
  `Sirius_1.1.1_macOS_<arch>.app.tar.gz`（`.sig` 一起改），否则 manifest 脚本匹配不到
- 架构后缀按 tauri 输出：`aarch64` / `x64`（**不是** `x86_64`）

## latest.json
`scripts/generate-tauri-update-manifest.mjs` 的 `PLATFORM_ARTIFACTS` 硬编码三个平台，
缺 Windows 的 `-setup.exe` 时直接 throw。本轮没有 Windows 包，
做法是**不改仓库脚本**，在临时副本里删掉 windows 条目，再放回 `scripts/` 下以隐藏文件名运行
（脚本用 `import.meta.url` 定位 `core/tauri.conf.json`，所以必须待在 `scripts/` 里）：

```bash
node scripts/.gen-manifest-mac-tmp.mjs --artifacts <dir> --repo Cc-kris/galley \
  --tag v1.1.1 --out <dir>/latest.json
```
生成的 manifest 只含 `darwin-aarch64` / `darwin-x86_64`，Windows 老客户端拿不到新版本，
对他们而言等同“本版不适用”。

## 上传
```bash
gh release create v1.1.1 --repo Cc-kris/galley --draft --title "Sirius v1.1.1" \
  --notes-file <notes> <7 个文件>
```
- **必须带 `--repo Cc-kris/galley`**：gh 的默认仓库是 `wangjc683/galley`（`gh repo view` 的输出），
  不带会报 `release not found` 或 403。
- `gh release create` 返回的 URL 可能显示 `untagged-<hash>`，那是 draft 的临时 URL；
  用 `gh release view v1.1.1 --repo Cc-kris/galley --json tagName,targetCommitish` 核对
  `tagName=v1.1.1` / `targetCommitish=main` 即可。

## 资产（7 个，draft 已上传，待手动 Publish）
| 文件 | 大小 |
| --- | --- |
| Sirius_1.1.1_macOS_aarch64.dmg | 100M |
| Sirius_1.1.1_macOS_aarch64.app.tar.gz (+.sig 404B) | 99M |
| Sirius_1.1.1_macOS_x64.dmg | 101M |
| Sirius_1.1.1_macOS_x64.app.tar.gz (+.sig 404B) | 99M |
| latest.json | 1.3K |

无 Windows 资产（v1.1.0 那一版有，本机没有 Windows 构建环境）。

## 验收证据
- 两个 tar.gz 内 `Sirius.app/Contents/Info.plist` 的 `CFBundleShortVersionString` 均为 `1.1.1`
- `Sirius.app/Contents/MacOS/Sirius` 的 `file` 输出分别是 `arm64` / `x86_64`
- latest.json 里两个平台的 signature 与本地 `.sig` 文件逐字节相同（base64 解码后含
  `trusted comment: timestamp:... file:Sirius.app.tar.gz`）
- latest.json 的 `url` 解码后的文件名与上传资产名逐一对应
- `gh release view` 显示 7 个资产全部 `state=uploaded`，大小与本地一致

## 后续动作（未做）
1. GitHub 上点 Publish（现在是 draft）
2. `galley-update-channel` 分支的 `updates/stable/latest.json` 需要换成这次的 manifest，
   否则老客户端不会收到更新提示
3. 若将来要 Windows 包，manifest 脚本不用改，把 exe 一起传上去重新生成即可
