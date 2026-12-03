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

## 五、剩余验证（需重启应用后补）

桌面壳在 11:23 启动，早于 13:14 的新构建，正在运行的实例仍是旧前端/旧二进制。三处修复的
**点击复验**必须在重启后的新实例上做：

1. 设置页侧栏出现「用量」，点击后成本看板（导出按钮、区间切换、按会话/模型列表）可交互。
2. 右栏「成本」分区出现「查看汇总」，点击后落到设置页「用量」分区。
3. `/ultraplan` → 填目标 → 「生成计划」，不再报 `Invalid GA UltraPlan result`，直接出计划卡片。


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

UltraPlan 修复的前后对照（同一 bridge 脚本、同一环境变量）：
`ultraplan-bridge-before-after.txt` —— 修复前 stdout 非纯 JSON，修复后 `stdout_is_pure_json=True`。
