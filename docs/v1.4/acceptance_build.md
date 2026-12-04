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

**只想换前端逻辑、不想整包重签时（2026-12-04 实际做法）**：验收包的 `Contents/MacOS/galley-core`
是一个很薄的包装器，它做完隔离环境（`HOME`/`TMPDIR` 指向 `~/Galley-v14-preview`）后
`execv` 同目录的 `galley-core.real`；**前端静态资源是编译进 `galley-core.real` 的**，磁盘上没有
可替换的 `dist/` 目录。

```bash
# 1. 先构建前端，再让 tauri 重新嵌入（约 4 分钟，release 增量编译）
cd /Users/mac/Documents/Dev/galley/gui && pnpm build
cd ../core && ../gui/node_modules/.bin/tauri build --bundles app \
  --config '{"build":{"beforeBuildCommand":"","beforeDevCommand":""}}'

# 2. 只搬二进制，保留包装器（包装器里写死了隔离 HOME，不能覆盖）
N=~/Documents/Dev/galley/core/target/release/bundle/macos/Galley.app
A=~/Applications/Galley-v14-check.app
cp "$N/Contents/MacOS/galley-core" "$A/Contents/MacOS/galley-core.real"
cp "$N/Contents/MacOS/galley"      "$A/Contents/MacOS/galley"
codesign --force --deep --sign - "$A"
```

校验替换是否生效（**不要**去包内找 `index-*.js`，只能从二进制里 grep）：

```bash
grep -a -o 'index-[A-Za-z0-9_-]\{8\}\.js' "$A/Contents/MacOS/galley-core.real" | sort -u
```

彻底清除验收实例（应用 + 隔离数据）：

```bash
rm -rf ~/Applications/Galley-v14-check.app ~/Galley-v14-preview
```

正式 Galley 不受影响。

## 九、2026-12-04 三次反馈修复（本次重建内容）

用户反馈：①计划模式的「生成计划」其实不做规划 ②吞噬技能（Morphling）会直接进 Hive。

| 反馈 | 根因 | 修法 |
| --- | --- | --- |
| 计划卡片不规划 | 「生成计划」只按行切分用户输入，单行时编造三条通用任务，从不问模型 | 卡片改为向本会话发严格格式的规划指令，按 turns 基线解析回复里的 ```ultraplan 围栏块回填任务；`PLAN_WAIT_MS` 超时或解析不到任务时明确报错，不再伪造计划 |
| Morphling 直接进 Hive | `morphling_sop.md` 第 37 行写着「Morphling 任务应通过 Goal Hive 执行」，模型照做 | SOP 的「执行方式」改为默认在当前会话执行，长程可并行的任务才**提议** Hive 并等用户同意；`build_morphling_prompt` 同步加一句同样的约束 |

重建步骤与第七节相同（`pnpm build` → `tauri build` → 只搬 `galley-core` / `galley-core.real` → `codesign --force --deep --sign -`）。
本次新增的 SOP 与提示词是数据文件，除了重新打包，也直接同步到了：

- 包内：`Contents/Resources/managed-ga/state-seed/memory/morphling_sop.md`、`.../code/frontends/slash_cmds.py`
- 隔离实例运行态：`~/Galley-v14-preview/home/Library/Application Support/app.galley/managed-ga-state/memory/morphling_sop.md`

校验新前端是否真的装进包里（**不要**去包内找 `index-*.js`，只能从二进制 grep）：

```bash
grep -a -o 'index-[A-Za-z0-9_-]\{8\}\.js' ~/Applications/Galley-v14-check.app/Contents/MacOS/galley-core.real | sort -u
# 应与 gui/dist/assets/index-*.js 同名
```

回滚：包里留有 `Contents/MacOS/galley-core.real.bak-1204-1554`（上一版二进制），
覆盖回 `galley-core.real` 后重新 `codesign --force --deep --sign -` 即可。


## 八、2026-12-04 二次反馈修复（本次重建内容）

用户验收发现两处问题，已修复并重新打进验收包（commit `1e09ce8c`）：

| 反馈 | 根因 | 修法 |
| --- | --- | --- |
| 没有「计划模式」 | 模式注册表里根本没有 plan 条目 | `modes.ts` 加 plan（`/ultraplan`），补 i18n、参数规格、图标与名称映射 |
| 除 Goal 外模式全是灰的、点不动 | ①`gaRuntimeReady` 绑在 `session.bridgeStatus === "connected"`，bridge 要等首条消息才 spawn，新会话永远 false；空屏连这个 prop 都没收到 ②点菜单行只填 draft，还要再点右下角「启用」 | ①新增 `lib/ga-runtime-ready.ts`，按 runtime 判定（managed 恒真 / external 看 gaPath），MainView 与 EmptyState 都改用它 ②单击模式行即武装并关菜单 |

验收时请按这个顺序看：

1. **欢迎页（未发任何消息）**点模式按钮 → Goal / 计划 / 蜂群 / Conductor / Morphling / 自主运行 六项应当**全部可点**（不再是灰的）。
2. 点「计划」→ 菜单立刻关闭、输入框上方出现「模式 计划」眉标（不需要再点「启用」）。
3. 输入一个目标后回车 → 打开 UltraPlan 卡片，而不是把 `/ultraplan …` 当正文发给模型。
4. 同理试「蜂群」→ 回车后正文随 `/hive` 参数送达（此链路此前已在隔离实例端到端验过）。
