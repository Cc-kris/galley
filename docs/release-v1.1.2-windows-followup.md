# v1.1.2 补齐 Windows 产物的操作步骤（待 CI runner 恢复后执行）

一句话前提：本次 v1.1.2 只发布了两个 macOS 平台；Windows 产物缺失，需补。

## 判断 CI 是否恢复
```bash
gh run list --repo Cc-kris/galley --workflow Release --limit 3
# 观察 macOS / windows job 是否能分到 runner（不再 cancelled）
```

## 方式 A（推荐）：走官方 release 工作流
tag 已存在 `v1.1.2`，需补产时直接重跑该 tag 的 Release 工作流：
```bash
gh run list --repo Cc-kris/galley --workflow Release --limit 5   # 找到 v1.1.2 的 run id
gh run rerun <RUN_ID> --repo Cc-kris/galley
# 或 workflow_dispatch 指定 tag（若工作流支持）
```
产物会作为 draft/新资产出现，注意：**不要让它覆盖已发布的 macOS 资产**，
只把 Windows 的 `.msi`/`.exe`、`*.exe.sig`（或对应 updater 包）下载后补传：
```bash
gh release upload v1.1.2 <windows-artifacts...> --repo Cc-kris/galley --clobber
```
然后重新生成 `latest.json`（三平台）并替换 release 与频道两处：
```bash
node scripts/generate-tauri-update-manifest.mjs --artifacts <dir> --repo Cc-kris/galley --tag v1.1.2 --out <dir>/latest.json
gh release upload v1.1.2 <dir>/latest.json --repo Cc-kris/galley --clobber
```

## 方式 B：本地交叉构建（本机无法产出 Windows 包，只能借 GitHub runner）
本机是 macOS，无法构建 msvc 目标，故必须走方式 A 或一台 Windows 机器。

## 频道同步（必须做）
`galley-update-channel` 分支上 `updates/stable/latest.json` 与 `updates/beta/latest.json`
需替换成含三平台的新清单（本次是 commit `7c707205`，直接在 worktree 修改后推送即可）。
推送后等 ≥5 分钟（raw CDN 缓存 300s）再用 app 侧验证。

## 收尾验证
```bash
node scripts/check-update-channel.mjs --repo Cc-kris/galley --tag v1.1.2 --channel stable
# 补上 windows-x86_64 后才能通过（当前会报 missing）
```
验签仍用：
```bash
scripts/tools/minisign-verify-rs/target/release/msverify <pubkey> <sig> <artifact>
```
