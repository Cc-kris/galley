# v1.4 本机验收包说明

> 目的：让你能在本机双击打开一个 **v1.4 构建**，亲手验收；同时**完全不动**正在使用的正式 Galley。

## 一、怎么打开

- 应用位置：`~/Applications/Galley-v14-check.app`
- 打开方式：Finder 里双击，或

```bash
open -na ~/Applications/Galley-v14-check.app
```

- 应用名显示为 **Galley v1.4**，Dock / 菜单栏与正式版并存，互不影响。
- 关掉就是退出这个验收实例，不会碰正式版数据。

## 二、和正式版怎么隔离的

| 维度 | 正式 Galley | v1.4 验收实例 |
| --- | --- | --- |
| 应用 | `/Applications/Galley.app` | `~/Applications/Galley-v14-check.app` |
| Bundle ID | `app.galley` | `app.galley.v14` |
| HOME | `/Users/mac` | `~/Galley-v14-preview/home` |
| 数据库 | `~/Library/.../app.galley/workbench.db` | `~/Galley-v14-preview/home/Library/.../workbench.db` |
| 单实例 socket | `$TMPDIR/galley-501.sock` | `~/Galley-v14-preview/tmp/galley-501.sock` |
| 智能体引擎状态 | `.../managed-ga-state`（正式） | `.../Galley-v14-preview/home/.../managed-ga-state` |

实现方式：`Contents/MacOS/galley-core` 是一个小的原生启动器（Mach-O，非脚本 —— 用 shell 脚本作主可执行文件会被 LaunchServices 以 error -54 拒绝），它在 `execv` 真正二进制前设置 `HOME` / `TMPDIR` / `USER` 并清掉 `GALLEY_DB_PATH`。因此全程**没有任何路径回落到正式库**。

## 三、已排除的两个争抢风险

1. **飞书 / 微信长连接**（重要）
   首版验收实例把 `prefs` 里的 IM 配置原样带过来，启动后以同一个飞书 App ID 建了长连接，会和正式实例抢同一个 bot。
   已修：隔离库的 `prefs` 中 `im_supervisor_wechat`、`im_supervisor_feishu` 均置 `enabled=false, autoStart=false`，并删除 `im_supervisor_feishu_config`；隔离区的 `managed-ga-state/im` 目录已清除。
   复验：重启后只拉起 `managed_browser_bridge`，无任何 IM supervisor。

2. **浏览器控制**
   隔离实例的 browser bridge 无任何 TCP/socket 外连，不会抢占正式实例或本会话的 CDP 控制。

## 四、验收前已核实的健康项

- 主进程存活，`lsappinfo` 显示 `bundleID=app.galley.v14`、Foreground；WebKit 内容进程已起。
- 用该实例**自己的 socket** 实发 `sessions.list`，返回 `ok:true` 且能读到会话列表 —— 说明内核真正在跑，不是"进程挂着但没服务"。
- 隔离库数据就绪：模型 18 条、密钥 9 条、schema 版本 46（与正式库同版本），开箱即可对话。
- 前端确实是 v1.4 构建：`gui/dist` 构建于 12-04 10:07（晚于 HEAD 提交 12-03 22:45，且工作区干净），二进制 10:30 嵌入，`grep` 二进制可命中 `index-DKaTxbPK.js`。
- 正式库 `quick_check` = ok，size 与构建前一致（808,751,104 字节），未被本次操作改写。

## 五、版本号说明

应用内版本号仍显示 **0.6.6**：v1.4 是需求/迭代代号，本轮没有改 `core/tauri.conf.json` 的 `version` 字段。要区分请看 bundle 名 **Galley v1.4** 与 Bundle ID `app.galley.v14`。

## 六、已知限制

- 本机未授予屏幕录制权限，所以验收包**无法用截图/CGWindowList 做窗口级取证**，上面的健康检查是靠 `lsappinfo` + `lsof` + socket 实调 + 数据库核对完成的。你人工看界面是没问题的。
- 验收实例的 `tray.rs` 相比 HEAD 只有 6 行注释差异（无逻辑变化），属工作区未提交的注释补充，不影响行为。

## 七、怎么重来 / 怎么清理

重新构建（在仓库内）：

```bash
cd /Users/mac/Documents/Dev/galley/core
../gui/node_modules/.bin/tauri build --bundles app \
  --config '{"build":{"beforeBuildCommand":"","beforeDevCommand":""}}'
```

彻底清除验收实例（应用 + 隔离数据）：

```bash
rm -rf ~/Applications/Galley-v14-check.app ~/Galley-v14-preview
```

正式 Galley 不受影响。
