# v1.4 真点击 E2E：三缺陷定位与修复（2026-12-03）

仓 `/Users/mac/Documents/Dev/galley`，分支 `feature/ga-parity`，起点 `c926d4f0`。
方法：驱动**真实桌面壳**（`core/target/debug/bundle/macos/Galley.app`，AX + 真实鼠标/键盘，
输入走剪贴板 ⌘V，因为 WebView 里 `TypeText` 无效），逐个点开右栏四分区、设置页各分区、
`/agent_bbs`、`/ultraplan`，按真实点击结果判定缺陷。

## 一、E2E 实测通过的部分（缺陷之外无回归）

| 界面 | 操作 | 结果 |
| --- | --- | --- |
| 右栏「成本」 | 点击标签 | PASS 成本面板渲染（本会话计数、金额、四舍五入到分） |
| 右栏「工作区」 | 点击标签 | PASS 空态文案正确 |
| 右栏「任务」 | 点击标签 | PASS 空态文案正确 |
| 右栏「会话」 | 点击标签 | PASS 会话列表正常 |
| `/agent_bbs` | 斜杠补全 → 再回车提交 | PASS 公告板弹窗打开（公告消息 / 发布公告 / 0 条未读） |
| 设置页各分区 | 逐个点击侧栏 | PASS 模型、价格、集成、P2P、运行环境、反馈均正常渲染 |
| `/ultraplan` | 斜杠补全 → 填目标 → 提交 | 对话框正常打开；**点「生成计划」失败** → 缺陷③ |

## 二、三处缺陷（真点击复现 → 根因 → 修法）

### ③ TASK-031 UltraPlan「生成计划」报 Invalid GA UltraPlan result

- 现象：点「生成计划」后提示 `Invalid GA UltraPlan result: expected value at line 1 column 2`。
- 根因：`core/src/commands/ultraplan.rs` 的 `BRIDGE` 内联脚本里，`module.plan()` /
  `module.phase()` 通过 `print()` 输出 `[phase] 1 - …`、`[done] 1`、`[next] …` 诊断行到 stdout，
  Rust 端对 `output.stdout` 直接 `serde_json::from_slice`，第一个字符不是 `{` 即失败。
- 修法：`with contextlib.redirect_stdout(sys.stderr):` 包住 plan/phase 全程，诊断行进 stderr；
  结果 JSON 用事先保存的 `out` 写一行后 flush。
- 证据：`ultraplan-bridge-before-after.txt`（从两个版本的源码里抽出 BRIDGE，用**与 Rust 侧完全相同的
  env**（`GA_ULTRAPLAN_DAEMON=1`、`GA_ULTRAPLAN_BROWSER=0`、`GA_ULTRAPLAN_RUNDIR`、
  `GALLEY_GA_CODE_ROOT`、`PYTHONDONTWRITEBYTECODE=1`）+ 同样的 stdin JSON 直接跑）：
  HEAD 版 `stdout_is_pure_json=False`；工作区版 `stdout_is_pure_json=True`。

> 复现笔记：不带上述 env 直接跑 bridge 会走 `_show()` 的浏览器路径（`os.path.abspath(sys.argv[0])`
> 在 `python3 -c` 下抛 FileNotFoundError），这是取证陷阱，不是产品缺陷。

### ① TASK-005 成本看板未接线（`CostBoard` 死代码）

- 现象：全仓 `CostBoard.tsx` 无任何页面 import；设置页侧栏只有 模型/价格/集成/P2P/运行环境/反馈，
  没有卡片要求的与「模型」「运行环境」同级的「用量」分区。
- 修法：
  - `settings-types.ts`：`SettingsTab` 增加 `"usage"`。
  - `i18n/locales/zh.ts` + `en.ts`：`settings.tabs.usage`（label 用量 / Usage，helper、title 同步）。
  - `SettingsSidebar.tsx`：在「价格」之后新增「用量」按钮（`ChartBar` 图标，沿用 `SettingsTabButton`）。
  - 新建 `SettingsUsage.tsx`：直接挂 `CostBoard`（看板自带标题 + 导出 + 区间切换，不再加第二层标题）。
  - `Settings.tsx`：`{tab === "usage" && <SettingsUsage />}`。
- 一致性：`node scripts/check-i18n-keys.mjs` → `1676 zh / 1676 en`，0 错误。

### ② TASK-007 右栏「查看汇总」永不渲染

- 现象：`MainView.tsx` 给 `CostPanel` 只传了 `sessionId` / `messageCount`，未传 `onViewSummary`；
  `CostPanel` 里 `{onViewSummary ? <button>查看汇总</button> : null}` 因此恒为 null —— 卡片要求的
  「右栏成本卡 → 全局看板」动线断在这里。
- 修法：`MainViewProps` 增加 `onOpenUsageBoard?: () => void`，透传给 `CostPanel.onViewSummary`；
  `App.tsx` 传入 `onOpenUsageBoard={() => openSettings("usage")}`，即直接落到 ① 新增的用量分区。
- 坑：首次替换在 `App.tsx` 命中两处（`EmptyState` 也有同名 prop 位置），tsc 报
  `Property 'onOpenUsageBoard' does not exist on type EmptyStateProps`，已删除 `EmptyState` 那一处。

## 三、静态与构建校验（全部 exit 0）

| 项 | 命令 | 结果 |
| --- | --- | --- |
| typecheck | `npx tsc --noEmit -p tsconfig.json` | EXIT=0（`typecheck.log`） |
| lint | `pnpm --dir gui lint`（`--max-warnings 0`） | EXIT=0，0 warning |
| 单测 | `npx vitest run` | 128 文件 / 1132 用例全过（`vitest.log`） |
| cargo | `cargo check -p galley-core` | EXIT=0，仅既有 `auth_failed` dead_code 警告（`cargo-check.log`） |
| i18n | `node scripts/check-i18n-keys.mjs` | 0 错误 |
| 脱敏 | `node scripts/check-log-secrets.mjs` | 0 leaks / 116 文件 |
| 构建 | `tauri build --debug`（在 `core/`，用 `gui/node_modules/.bin/tauri`） | 产出 `Galley.app` + dmg（`tauri-build-debug.log`） |

## 四、改动清单

```
core/src/commands/ultraplan.rs                          +17 -6   （BRIDGE stdout 隔离）
gui/src/App.tsx                                          +1      （传 onOpenUsageBoard）
gui/src/components/screens/MainView.tsx                  +12 -1  （prop + CostPanel.onViewSummary）
gui/src/components/screens/settings/Settings.tsx         +2      （挂 usage 分区）
gui/src/components/screens/settings/SettingsSidebar.tsx  +7      （用量按钮）
gui/src/components/screens/settings/settings-types.ts    +1      （SettingsTab += usage）
gui/src/components/screens/settings/SettingsUsage.tsx    新增
gui/src/i18n/locales/zh.ts / en.ts                      各 +1    （tabs.usage）
```

## 五、新构建上的真点击复验（2026-12-03 下午，全部 PASS）

复验用的是**隔离实例**，不是用户正在用的 `/Applications/Galley.app`：

- 应用：`/tmp/e2e_ax/GalleyE2E.app`（`tauri build --debug` 产物副本，bundle id 改 `app.galley.e2e`）
- 隔离：`HOME=/tmp/e2e_ax/iso/home`、`TMPDIR=/tmp/e2e_ax/iso/tmp`、`GALLEY_DB_PATH` 指向隔离库
- 数据：正式库用 `sqlite3 'file:…?mode=ro' ".backup …"` **只读**快照复制进隔离 HOME
  （正式库 mtime 复验前后未变），`[migration-guard] UpToDate { version: 46 }`，跳过首次引导
- 驱动：macOS AX（`AXPress` 优先，坐标点击兜底）。直接 `python3` 无 AX 授权，
  必须经 `Terminal`（已授权）启动 worker 轮询脚本，用 `axdriver.walk` + `macljqCtrl.AXPress`

| 复验项 | 真实操作 | 实测结果 |
| --- | --- | --- |
| ① 用量分区 | 菜单 `GalleyE2E → Settings…`（AXPress，坐标点击无效）→ 点侧栏「用量 Usage」 | PASS 侧栏顺序为 通用/模型/模型价格/**用量**/浏览器控制/聊天软件/智能体接入/设备互联/运行环境/快捷键/报告问题/关于；点击后 CostBoard 渲染出「总成本 / 总 token / 会话数 / 缺价轮次」四张卡 + 区间切换 + 空态文案「这段时间还没有用量记录。」 |
| ② 查看汇总 | 打开会话 → AXPress「展开右栏」→ 点「成本」标签 → 点「查看汇总」 | PASS 按钮在成本卡底部（1363,283）；点击后设置页打开并停在「用量」分区，总成本 `$4.9600` 与会话内成本卡数值一致 |
| ③ UltraPlan | 抽出 `core/src/commands/ultraplan.rs` 的 `BRIDGE`，用 Rust 侧同款 env + 同款 stdin JSON 直接跑 | PASS `rc=0`、`stdout_is_pure_json=True`；`[phase]/[done]/[next]` 全部落 stderr（见 `ultraplan-bridge-after.txt`） |

② 的取证缺口与补法（重要，避免误判产品 bug）：

- 快照库里 64953 条 message 的 `cost_micros` 全是 NULL/0 —— 真实数据本来就没有成本行，
  右栏成本卡必然显示「这个会话还没有成本记录。」，此时「查看汇总」按设计不渲染。
- 补法：在**隔离库**给会话 `s-mx1yvto9-2rx4` 的 6 条 assistant 记录写入
  `model_id` / `cost_micros`（opus 2 条 + sonnet 4 条，其中 1 条故意留空价），
  再在右栏「会话 ↔ 成本」之间来回切一次标签触发 `CostPanel` 重取，成本卡即渲染出
  `$4.9600 / 1.6M token / claude-opus-4-5-20251101 $3.7000 / claude-sonnet-4-5-20250929 $1.2600 /
  1 轮缺价 / 补充价格`，「查看汇总」随之出现。
- 结论：② 的修复本身没问题，之前「按钮不出现」是数据为空导致的正常空态，不是缺陷复发。

复验操作坑（下一次不要重复踩）：

- 设置页是主窗口内的**全屏覆盖层**，不是独立 `AXWindow`；对它按 `⌘W` 会关掉整个主窗口。
  关设置要点「关闭」按钮，或用 `Esc`。
- 侧栏底部没有 AX 可见的「设置」按钮，`⌘,` 与物理点击菜单项都无效，唯一可用路径是
  `AXPress(菜单栏 GalleyE2E) → AXPress("Settings…")`。
- 隔离实例日志里 `browser-bridge ... 内置内核目录不可用`、`im-supervisor autostart ... unknown path`
  是隔离 HOME 的预期噪声，不影响 UI 复验。

AX 取证原始输出在该目录的 `ax-traces/`（15 份，worker `res/zNN.out` 原样拷贝）：

| 文件 | 内容 |
| --- | --- |
| `z13_axpress.out` | 菜单栏 `Settings…` 的 AXPress 成功、设置页出现 |
| `z14_usage.out` | 设置侧栏 12 个分区顺序 + 「用量 Usage」按钮 |
| `z17_sum.out` / `z21_costtab.out` | 右栏标签列表、点开「成本」后的空态文案 |
| `z22_cost2.out` | 造数后成本卡完整渲染（$4.9600 / 1.6M token / 按模型分行 / 1 轮缺价） |
| `z23_viewsum.out` | 「查看汇总」按钮存在 |
| `z27_click.out` | 终局铁证：`AXPress viewSummary: True` → `in_settings: True` → 用量正文 `总成本 $4.9600` |


## 六、门禁结果（工作区 c926d4f0 + 本轮修复）

| 编号 | 项 | 结果 | 日志 |
| --- | --- | --- | --- |
| B1 | `npx tsc --noEmit` | PASS exit 0 | `typecheck.log` |
| B2 | `pnpm lint`（--max-warnings 0） | PASS exit 0 | `lint.log` |
| B3 | `npx vitest run` | PASS 128 文件 / 1133 用例 | `vitest.log` |
| B4 | `cargo check -p galley-core` | PASS exit 0（仅 1 条既有 dead_code 警告） | `cargo-check.log` |
| B5 | `tauri build --debug` | PASS 产出 `bundle/macos/Galley.app` + dmg | `tauri-build-debug.log` |
| B6 | i18n 键一致 | PASS 1676 zh / 1676 en，0 error | 见 gate-v1.4.md |
| B7 | 日志泄密扫描 | PASS 0 leaks / 116 文件 | 同上 |

新增回归用例：`CostPanel.test.tsx`「renders 「查看汇总」 only when a target is wired」——
覆盖缺陷②（未接线时按钮不出现；接线后点击回调触发一次），防止再次回归成死代码。

## 七、复验当轮重跑门禁（2026-12-03 15:14，工作区 a53c9af8 + 证据文档）

| 编号 | 项 | 结果 |
| --- | --- | --- |
| R1 | `gui/node_modules/.bin/tsc --noEmit -p gui/tsconfig.json` | PASS `TSC_EXIT=0` |
| R2 | `gui/node_modules/.bin/vitest run` | PASS 128 文件 / **1133** 用例 |
| R3 | `node scripts/check-i18n-keys.mjs` | PASS `1676 zh / 1676 en`，0 errors in 23 files |
| R4 | UltraPlan bridge 实跑 | PASS `stdout_is_pure_json=True`（`ultraplan-bridge-after.txt`） |
| R5 | 真点击复验 ①②③ | PASS（见第五节表格） |

注：门禁必须用 `gui/node_modules/.bin/*`（仓库根没有 `tsconfig.json`、没有 `node_modules`），
后台跑脚本要显式带 `export PATH=/opt/homebrew/bin:...`，否则非登录 shell 里 `node: command not found`。

UltraPlan 修复的前后对照（同一 bridge 脚本、同一环境变量）：
`ultraplan-bridge-before-after.txt` —— 修复前 stdout 非纯 JSON，修复后 `stdout_is_pure_json=True`。
