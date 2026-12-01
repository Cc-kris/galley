# TASK-021 交付摘要（设置页「桌面宠物」分区与总开关）

分支 `feature/ga-parity` · 仓库 `/Users/mac/Documents/Dev/galley` · 2026-12-01

## 一句话

设置页多了一个「桌面宠物」分区：一个总开关**默认关闭**，下面四项外观（体型 / 显示位置 / 在会话里出现 / 皮肤）在关闭时整体置灰；每次改动立刻把五个键全量写回偏好存储，开关本身走 300ms 去抖再通知运行时。

## 验收对照

| # | 断言 | 量化 | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 打开设置 → 侧栏出现「桌面宠物」 | 1 个入口 | **PASS** | `off-state.html` 顶部标题；`SettingsSidebar.tsx` 新增 `pet` 项 |
| 2 | 默认关闭，四项外观置灰 | 4 个 `aria-disabled="true"` | **PASS** | `off-state.html` |
| 3 | 打开后可编辑，关闭保持置灰语义 | 打开态 0 个置灰 | **PASS** | `on-state.html` |
| 4 | 每次改动全量写出 5 个键 | 5/5 键 | **PASS** | `pet-test.log`（`writes every key...`） |
| 5 | 开关连点去抖：5 次点击 → 1 次调用 | 1 次 | **PASS** | `pet-test.log`（`debounces...`） |
| 6 | 运行时抛错不崩，出降级小字 | 1/1 用例 | **PASS** | `pet-test.log`（`survives...`） |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | **PASS** | `style-grep.txt`（rg 退出码 1） |
| 8 | typecheck 与 lint 干净 | 两者退出码 0 | **PASS** | `typecheck.log` |

## 与卡片的偏差（三处，均已核对）

1. **多改了 `SettingsSidebar.tsx`**。卡片允许清单里只有 `Settings.tsx`，但侧栏条目与
   `SettingsTabButton` 就在侧栏文件里，不碰它无法新增入口。改动只加了一个按钮与 `Cat` 图标。
2. **皮肤用原生 `<select>`，不是分段控件**。卡片把它写成「下拉」，仓库也没有 Radix Select；
   样式沿用 `ScheduledTasksDialog` 里的 `appearance-none` 写法，颜色全部走 token。
3. **`onEnabledChange` 未接线**。卡片第 3 条明说 IPC 由 TASK-022 提供，本卡只调用注入的函数；
   `Settings.tsx` 目前不传它，分区内打一行 dev 日志并保持开关可用，IPC 就绪后由 TASK-022 接上。

## 测试与证据

`pet-prefs.test.ts` 6 条（空存储默认值 / 部分键 / 非法枚举回落 / 布尔字符串 / 全量写回键数 / 相等判断），
`PetSection.test.tsx` 6 条（jsdom + testing-library 真实点击，含 300ms 假定时器去抖与 Promise 拒绝降级）。
全量 gui 套件 121 文件 / 1118 用例全绿（回归零）。

| 文件 | 对应验收 |
|---|---|
| `off-state.html` | #2 #4（关闭态的 4 个 `aria-disabled`、开关 `aria-checked="false"`） |
| `on-state.html` | #2 #4（打开态 0 个置灰） |
| `pet-test.log` | #1 #3 #4 #5 #6 |
| `style-grep.txt` | #7 |
| `typecheck.log` | #8 |
