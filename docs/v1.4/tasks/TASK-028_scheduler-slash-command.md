# TASK-028 `/scheduler` 定时任务斜杠命令（D-05）

| TASK-028 | P1 | 功能卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-009 已完成（斜杠注册表就绪，`name:"scheduler"` 已注册） |

> 状态：已验收（合并 `00a2e04c`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：D-05（定时任务命令）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/slash-commands.ts`、`gui/src/lib/slash-actions.ts`（仅新增 `scheduler` 分支）
  2. `gui/src/components/screens/scheduled/ScheduledTasksDialog.tsx`（仅补充 `onSelectSession` 回调签名）
  3. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 `descScheduler` key）
  4. 测试文件：`gui/src/lib/slash-commands.test.ts`（新增用例）、`gui/src/lib/slash-actions.test.ts`（新增用例）
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run src/lib/slash-commands.test.ts src/lib/slash-actions.test.ts`；`npx tsc --noEmit`。
- **一句话任务**：注册 `/scheduler` 斜杠命令，解析无参数调用并打开「定时任务」对话框（`ScheduledTasksDialog`），由 core 侧已就绪的 `ScheduledTasksDialog` 承接展示。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》D-05（仅作追溯标注，内容已完整）。
> 原文：`rg scheduler gui/src/lib/slash-commands.ts` → 0；原生 `ScheduledTasksDialog.tsx` 存在但无斜杠入口｜缺命令注册与参数解析。

## 1.2 页面结构

不适用（对话框已在 `gui/src/components/screens/scheduled/ScheduledTasksDialog.tsx`，本卡只注册入口）。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 输入 `/scheduler` + 回车 | 当前在 composer 输入框 | 调用 `dispatchSlash("scheduler", null)`，打开 `ScheduledTasksDialog`，不做参数解析（无参数调用） |
| 输入 `/scheduler xxx` | 同第一行 | 同第一行（`args` 为 `xxx`，但本卡不处理，dialog 自行展示当前所有任务） |

## 1.4 业务逻辑

- 命令名 `scheduler` 已在 `slash-commands.ts:25` 的 `COMMAND_DEFINITIONS` 注册，`descKey: "scheduler"`、`source: "native"`。
- `descScheduler` 从 i18n 读取：`zh.ts` 中 `"scheduler": "定时任务"`（`gui/src/i18n/locales/zh.ts:52`）；英文对应 `"scheduler": "Scheduled Tasks"`。
- `slash-commands.ts` 的 `resolveCommand(input)` 对 `scheduler` 返回 `{ name: "scheduler", args: null }`（无参数）；`slash-actions.ts` 的 `executeSlash(name, args, client)` 对 `scheduler` 分支调用 `client.openScheduledTasksDialog()`（Tauri 事件或直接渲染，由 `composer-props.ts` 的 `openScheduledTasksDialog` 承接）。
- `ScheduledTasksDialogProps` 须包含 `onSelectSession?: (sessionId: string) => void`，供 dialog 内部「选择会话」功能回调使用（本卡完成回调签名接入，dialog 内部实现由原卡负责）。

## 1.5 视觉风格

不适用（本卡不新增 UI）。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 斜杠补全说明（zh） | 定时任务 |
| 斜杠补全说明（en） | Scheduled Tasks |
| 弹窗标题 | 定时任务（dialog 已有，不改动） |

## 1.7 接口契约

- `resolveCommand("/scheduler")` 返回 `{ name: "scheduler", args: null }`，`resolveCommand("/scheduler abc")` 返回 `{ name: "scheduler", args: "abc" }`。
- `executeSlash("scheduler", null, client)` 调用 `client.openScheduledTasksDialog()`（无参数）。
- `ScheduledTasksDialogProps.onSelectSession` 签名：`((sessionId: string) => void) | undefined`。
- 本卡不新增 Tauri 命令（dialog 内部调用链已存在）。

## 1.8 边界与异常

- [ ] `/scheduler` 空格后有内容：仍走 `scheduler` 分支，`args` 携带完整空格后字符串（dialog 自行决定是否展示）。
- [ ] `openScheduledTasksDialog` 未实现：静默无动作，不崩页。
- [ ] `ScheduledTasksDialogProps` 缺 `onSelectSession`：`tsc --noEmit` 报错 → 先行修复合并再验收。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不新增 Tauri 命令、不改动 dialog 内部交互逻辑。
- 不做定时任务的 CRUD（那是 dialog 内部已有功能，本卡只接斜杠入口）。
- 测试失败不得改期望迎合实现。

# 第二部分：任务细项

第1步：在 `zh.ts` / `en.ts` 补充 `descScheduler` key；做完标志：`pnpm check:copy` 通过。

第2步：在 `slash-commands.ts` 确认 `name:"scheduler"` 注册；做完标志：`resolveCommand("/scheduler")` 返回 `{ name:"scheduler", args:null }`。

第3步：在 `slash-actions.ts` 新增 `case "scheduler"` 分支，调用 `client.openScheduledTasksDialog()`；做完标志：`executeSlash("scheduler", null, mockClient)` 调用次数 = 1。

第4步：在 `composer-props.ts` 确认/补 `openScheduledTasksDialog` 事件发出；在 `ScheduledTasksDialog.tsx` 确认 `onSelectSession` 回调签名；做完标志：`tsc --noEmit` 0 error。

第5步：在 `slash-commands.test.ts` 新增 2 用例（无参数 / 有参数）；在 `slash-actions.test.ts` 新增 1 用例（scheduler 分支调用 openScheduledTasksDialog）；做完标志：25/25 + 29/29 通过。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | `resolveCommand("/scheduler")` 返回 `name="scheduler", args=null` | 返回值严格等于 `{ name:"scheduler", args:null }` | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 2 | `resolveCommand("/scheduler abc")` 仍走 scheduler 分支 | 返回值的 `name` 字段 = `"scheduler"` | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 3 | `executeSlash("scheduler", null, client)` 调用 `client.openScheduledTasksDialog()` 1 次 | 调用次数 = 1，不传参数 | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 4 | 类型门禁 | `tsc --noEmit` 0 error | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


