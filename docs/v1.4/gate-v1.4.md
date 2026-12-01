# v1.4 门禁口径与结果（TASK-024）

三道门禁 + 构建回归，共 17 行。全部可重复执行，不修改产品代码、不自动改阈值。

| 编号 | 项 | 阈值 | 结果 | 备注 |
|------|----|------|------|------|
| P1 | 右栏成本分区 rail.cost | render ≤300ms / interact ≤100ms | SKIP | `RightRail` 需已打开会话才渲染；纯浏览器模式无 IPC 建不出会话 |
| P2 | 右栏工作区分区 rail.workspace | render ≤300ms / interact ≤100ms | SKIP | 同上 |
| P3 | 右栏任务分区 rail.task | render ≤300ms / interact ≤100ms | SKIP | 同上 |
| P4 | 右栏会话分区 rail.session | render ≤300ms / interact ≤100ms | SKIP | 同上 |
| P5 | 模式菜单 composer.modes | render ≤300ms | PASS 46.2ms | 3 次中位数；建卡轮 51.3ms，两轮均 ≤60ms |
| P6 | 设置页 IM 三卡 settings.Channels | interact ≤100ms | PASS 59.8ms | 热切换（壳已打开）取中位数；建卡轮 65.4ms |
| P7 | 设置页 P2P settings.Device Mesh | interact ≤100ms | PASS 63.1ms | 同上；建卡轮 69.1ms |
| A1 | 可读名称 | 新增可交互元素须有 aria-label / 可见文本 | PASS | `fixtures/a11y-bad` 命中，`a11y-good` 零误报，真实 9 文件 0 新增 |
| A2 | role 与 aria 状态 | Switch/SegmentedControl 须有 role 与 aria-checked/aria-pressed | PASS | `SegmentedControl` 内部已带 role=radiogroup + aria-checked，规则认此来源 |
| A3 | 浮层 Esc 与焦点循环 | 菜单/对话框须 Esc 可关且 Tab 焦点不回落到页面 | PASS | keyboard.md：模式菜单 5 项循环且焦点不出菜单 |
| A4 | 焦点可见 | 不得 outline:none 且无替代 | PASS(基线) | 4 条存量命中均来自 TASK-015 的 ComposerModeEyebrow，已登记基线；新增即失败 |
| L1 | 日志脱敏 | core/src+runner 不得直出 secret 变量 | PASS | 113 文件 0 泄漏；2/2 样例命中；豁免 0 ≤ 5 |
| B1 | typecheck | `pnpm typecheck` | PASS | exit 0 |
| B2 | lint | `pnpm lint` | FAIL | exit 1：`P2PSection.tsx:326` react-hooks/set-state-in-effect（TASK-018 引入，早于本卡） |
| B3 | test | `pnpm --dir gui test` | PASS | 119 文件 / 1106 测试全过 |
| B4 | cargo test | `cargo test --manifest-path core/Cargo.toml` | PASS | exit 0 |
| B5 | payload | `node scripts/check-managed-ga-payload.mjs` | PASS | exit 0 |

共 17 行（7 性能 + 4 无障碍 + 1 脱敏 + 5 构建）。

## 执行入口

```
python3 scripts/perf-v14-panels.py --runs 3          # 七处面板耗时，render/interact 双阈值
node scripts/check-a11y.mjs                        # 四条无障碍规则
node scripts/check-a11y.mjs --dir <fixture>        # 样例模式：不套基线，如实报错
node scripts/check-log-secrets.mjs                 # 日志脱敏 + 豁免统计
docs/v1.4/evidence/TASK-024/build-gate.sh          # 一次跑五条构建并汇总
```

## 口径说明

- **render** 指冷开一个分区（含首帧），阈值 300ms；**interact** 指壳已打开后的热切换，阈值 100ms。
  两者混测会把「打开设置壳」的成本算到每个分区头上，故按类型分别限值。
- 性能一律取 3 次中位数；超标时打印三次明细供人工判断，脚本不改阈值。
- 面板尚不可达时记 `SKIP` 而非失败，但收口必须全绿：右栏四项须在桌面端真实会话中补测。
- 无障碍 A4 采用**基线**而非豁免注释：按 `文件+规则` 记录当前存量条数，
  多一条即失败，少一条也失败（提示基线过期须收紧）。基线只登记 TASK-015 的
  `ComposerModeEyebrow.tsx` 4 条 `outline-none`，本版新增界面 0 条。
- 脱敏豁免沿用行内注释 `// log-allow: <具体原因>`，总数须 ≤5 且理由不得含糊。

## 证据

| 文件 | 内容 |
|---|---|
| `evidence/TASK-024/perf.log` | 七项面板耗时（建卡时） |
| `evidence/TASK-024/e2e-perf.log` | 七项面板耗时（收口复测） |
| `evidence/TASK-024/a11y-samples.log` | 坏/好样例与真实文件集三次运行 |
| `evidence/TASK-024/log-secrets.log` | 脱敏样例与真实扫描 |
| `evidence/TASK-024/build-all.log` | 五条构建原始输出与退出码 |
| `evidence/TASK-024/keyboard.md` | 七界面 Tab/Esc 走查 |
| `evidence/TASK-024/fixtures/` | a11y 与脱敏的正负样例 |

## 未完成与风险

- **构建五条未全绿**：`pnpm lint` 失败于 `gui/src/components/screens/settings/P2PSection.tsx:326`，
  `useEffect` 内同步 `setState`。该文件由 TASK-018 提交（92da1355）引入，`git status` 显示未被我改动，
  且不在本卡允许改动范围内，故未擅自修改。需由 P2P 卡或收口任务修复后，五条才可声明全绿。
- **右栏四项 SKIP**：性能与键盘走查均无法在纯浏览器下覆盖，须桌面端补测。
- 性能脚本依赖本地 dev server；CI 中需自行提供 `--base`。
