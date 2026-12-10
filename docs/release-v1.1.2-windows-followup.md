# v1.1.2 Windows 产物补齐（✅ 已完成 2026-12-10）

状态：**已完成**。Windows 安装包已发布并进入更新通道。

## 实际做法（已验证可复用）
`release.yml` 支持 `workflow_dispatch`，此时**只构建产物、不创建 Release**，因此可单独拿 Windows 产物：
```bash
gh workflow run Release --repo Cc-kris/galley --ref main
# 注意：两个 macos-15 job 会一直是 queued 直到 cancelled，不影响 Windows（fail-fast: false）
gh api "repos/Cc-kris/galley/actions/runs/<RUN_ID>/artifacts"   # 找到 galley-windows-2022-x64
gh api "repos/Cc-kris/galley/actions/artifacts/<ART_ID>/zip" > a.zip
```
产物：`Sirius_<ver>_Windows_x64-setup.exe`（NSIS）+ `.sig`。

之后：
```bash
gh release upload v1.1.2 <exe> <exe>.sig --repo Cc-kris/galley --clobber
# 把 exe+sig 放进本地产物目录，重新生成三平台 manifest
node scripts/generate-tauri-update-manifest.mjs --artifacts <dir> --repo Cc-kris/galley --tag v1.1.2 --out <dir>/latest.json
gh release upload v1.1.2 <dir>/latest.json --repo Cc-kris/galley --clobber
# 频道分支 worktree 更新 updates/stable|beta/latest.json 后 push
```

## 验证要点
- 三平台签名都要用 `msverify` 实测，并确认 manifest 的 `signature` 字段与 `.sig` 文件文本完全一致。
- `scripts/check-update-channel.mjs` 走 GitHub API，**未认证会 HTTP 403 限流**；此时改用
  `curl -sL https://raw.githubusercontent.com/Cc-kris/galley/galley-update-channel/updates/stable/latest.json` 验证。

---
（以下为原计划记录，已按上述流程执行完毕）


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
