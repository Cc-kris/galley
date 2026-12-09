# TASK-016 GUI 复验：E2E2 实例笔记（2026-12-03）

## 已验证事实
- 前端进二进制：`pnpm tauri build --debug` 后 `strings core/target/debug/bundle/macos/Galley.app/Contents/MacOS/galley-core | grep -o 'index-[A-Za-z0-9_-]*\.js'`
  → `index-DKaTxbPK.js`，与 `gui/dist/assets/` 最新产物一致。**判断包是否含最新前端，就比这个 hash**。
- 构建顺序（缺一不可）：`gui: vite build` → `bash scripts/prepare-cli-sidecar.sh --profile debug` → `pnpm tauri build --debug`
  （cargo 必须 `zsh -lc`；vite build 约 3 秒，tauri debug 约 2.5 分钟，需后台跑）。
- E2E 实例复制法：`ditto` 拷贝 → `PlistBuddy -c 'Set :CFBundleIdentifier app.galley.e2e2'` → `codesign --force --deep -s -`
  → 用新 Bundle ID 才能与正式 app.galley 并存且各写各的 TCC/prefs。
- 隔离启动（实测有效）：
  `open -n --env HOME=/tmp/e2e_ax/iso2/home --env TMPDIR=/tmp/e2e_ax/iso2/tmp --env PATH=<app>/Contents/Resources/python/bin:/usr/bin:/bin:/usr/sbin:/sbin <app>`
  → 自己建 workbench.db，不会碰正式 `~/Library/Application Support/app.galley`。
- iso2 初始化只拷 `managed-model-config`(24K) + `managed-ga-state`(992K)，**不拷 workbench.db(804MB)**。

## AX 驱动
- 直接 `python3 -c "import axdriver"` 拿不到树（nodes=1，role=None）——**当前进程无辅助功能信任**。
- 可用通道：`/tmp/e2e_ax/axworker2.command` 由 Terminal 启动（PID 12097），轮询 `/tmp/e2e_ax/req2/*.py`，
  执行结果写 `/tmp/e2e_ax/res2/<name>.out`，跑完移到 `/tmp/e2e_ax/done/`。**投递脚本 = 写入 req2 等出结果**。
- 窗口存在性可用 Quartz CGWindowListCopyWindowInfo 按 PID 过滤（无需 AX 信任）。
