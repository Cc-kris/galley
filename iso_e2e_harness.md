# Galley 隔离 E2E 实例（不碰正式版）

## 为什么
`/Applications/Galley.app` 是用户正在用的正式实例（galley-core PID 13712，宿主会话就在里面）。
任何验收都必须在隔离实例上做。单实例锁在 `$TMPDIR/galley-501.sock`，DB 路径在 `app_paths` 里写死为
`~/Library/Application Support/app.galley/workbench.db`（改 bundle id 不改它）。

## 怎么起（已验证 2026-12-03）
1. 复制 debug 产物并改身份：
   `cp -R core/target/debug/bundle/macos/Galley.app /tmp/e2e_ax/GalleyE2E.app`
   PlistBuddy 改 CFBundleIdentifier=app.galley.e2e / CFBundleName / CFBundleDisplayName，然后 `codesign --force --deep -s -`。
2. 启动（**必须直接执行二进制**，`open -n` 会秒退）：
   ```
   nohup env HOME=/tmp/e2e_ax/iso/home TMPDIR=/tmp/e2e_ax/iso/tmp \
     GALLEY_DB_PATH='/tmp/e2e_ax/iso/home/Library/Application Support/app.galley/workbench.db' \
     /tmp/e2e_ax/GalleyE2E.app/Contents/MacOS/galley-core > /tmp/e2e_ax/logs/e2e3.log 2>&1 &
   ```
3. 数据：想跳过 onboarding，用只读方式复制正式库：
   `sqlite3 'file:~/Library/Application Support/app.galley/workbench.db?mode=ro' ".backup '<iso>/workbench.db'"`

## AX 自动化（唯一可用通道）
直接跑 python 没有辅助功能权限（AXIsProcessTrusted=False / err -25211）。
必须 `open -a Terminal /tmp/e2e_ax/worker.command`，由 Terminal 继承授权，worker 轮询
`/tmp/e2e_ax/req/*.py` → `/tmp/e2e_ax/res/*.out`。脚本首行 `sys.argv=["x","<PID>"]`。
打开设置：AXPress 菜单栏 `GalleyE2E` → AXMenuItem `Settings…`（物理 Click 无效）。

## 坑
- 直接执行二进制时 `[browser-bridge] ... 内置内核目录不可用`，本机 IM autostart 也失败 —— 隔离实例的预期噪声。
- 隔离实例会覆盖 `~/.config/galley/cli-path`（HOME 隔离后只写隔离 home，安全）。
