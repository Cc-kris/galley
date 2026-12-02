# TASK-031 UltraPlan 计划卡片与回灌（D-08）

| TASK-031 | P2 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | 无（GA 侧 `ga_ultraplan.py` 已就绪，GUI 从零搭建） |

> 状态：已验收（合并 `00a2e04c`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：D-08（ultraplan 规划）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/ultraplan.ts`、`gui/src/lib/ultraplan.test.ts`
  2. `gui/src/components/conversation/UltraplanDialog.tsx`、`UltraplanDialog.test.tsx`
  3. `core/src/commands/ultraplan.rs`
  4. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 key）
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run`；`zsh -lc 'cargo test --manifest-path core/Cargo.toml ultraplan'`；`npx tsc --noEmit`。
- **一句话任务**：新建 UltraPlan 计划卡片（`UltraplanDialog`），支持目标输入 / 生成计划 / 勾选任务 / 回灌未完成项 / 导出 Markdown。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》D-08（仅作追溯标注，内容已完整）。
> 原文：`rg ultraplan gui/src` → 0；GA 侧 `ga_ultraplan.py` 已就绪｜缺计划卡片（勾选/回灌/导出）。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | 面板标题 | 「UltraPlan」 | i18n | 恒显示 |
| ② | 目标输入 | 文本框 + 「生成计划」按钮 | 本地状态 | 恒显示 |
| ③ | 计划列表 | 每项：勾选框 + 任务文本 | `createUltraplan(goal)` | 有 plan 时 |
| ④ | 执行入口 | 「执行未完成项」按钮 | 本地状态 | 有未完成项时 |
| ⑤ | 导出入口 | 「导出 Markdown」按钮 | `planToMarkdown(plan)` | 有 plan 时 |

异常四态：loading → 骨架屏；error → 错误条 + 重试；empty → 仅显示目标输入框；无权限 → 隐藏整面板。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 输入目标后点「生成计划」 | goal 非空 | 调 `createUltraplan(goal)`，渲染计划列表 |
| 勾选/取消勾选任务项 | 有 plan 时 | 本地更新 `done`，不发请求 |
| 点「执行未完成项」 | 存在 `done === false` | 调 `planToExecutionPrompt(plan)`，结果注入输入框 |
| 点「导出 Markdown」 | 有 plan 时 | 调 `planToMarkdown(plan)`，写入剪贴板/下载 |

## 1.4 业务逻辑

- `UltraplanTask` 字段：`id: string`、`text: string`、`done: boolean`。
- `Ultraplan` 字段：`goal: string`、`tasks: UltraplanTask[]`、`createdAt: string`。
- `createUltraplan(goal: string) -> Ultraplan`：按行拆分 goal 构造任务，`done` 初始全 false。
- `toggleUltraplanTask(plan, taskId) -> Ultraplan`：切换指定任务 `done`，返回新对象（不可变）。
- `planToExecutionPrompt(plan) -> string`：把所有未完成任务拼成可执行 prompt（换行分隔）。
- `planToMarkdown(plan) -> string`：格式化为 Markdown 列表（`- [ ]` / `- [x]`）。

## 1.5 视觉风格

复用 `AgentBbsDialog.tsx`（TASK-030）的对话框骨架与 `EmptyState.tsx`；不新造平行样式。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 面板标题 | UltraPlan |
| 目标占位符 | 输入目标；每行一项时，将直接作为计划任务 |
| 生成按钮 | 生成计划 |
| 重新生成按钮 | 重新生成 |
| 执行按钮 | 执行未完成项 |
| 导出按钮 | 导出 Markdown |
| 英文面板标题 | UltraPlan |
| 英文执行按钮 | Run unfinished items |

## 1.7 接口契约

- 本卡不新增 Tauri 命令（纯 GUI 前端逻辑，与 GA 侧 `ga_ultraplan.py` 解耦）。
- `planToExecutionPrompt` 输出为换行分隔的任务文本字符串，供输入框回灌。

## 1.8 边界与异常

- `goal` 为空：「生成计划」disabled，不调用 `createUltraplan`。
- 所有任务均完成：「执行未完成项」disabled（`plan.tasks.every(t => t.done)`）。
- 空 plan 调 `planToMarkdown`：返回空字符串，不抛异常。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不改 GA 侧 `ga_ultraplan.py`。
- 不做计划持久化（由 GA 侧负责，本卡仅前端）。
- 文案逐字照抄 1.6；测试失败不得改期望迎合实现。

# 第二部分：任务细项

第1步：新建 `gui/src/lib/ultraplan.ts`（`UltraplanTask` / `Ultraplan` 类型 + 四个纯函数）；做完标志：`tsc --noEmit` 通过。

第2步：编写 `ultraplan.test.ts`（2 用例：`createUltraplan` 结构 / `toggleUltraplanTask` 状态切换）；做完标志：2/2 通过。

第3步：新建 `core/src/commands/ultraplan.rs`（`create_ultraplan` / `toggle_ultraplan_task` 两条命令）；做完标志：`cargo test ultraplan` 全绿。

第4步：新建 `UltraplanDialog.tsx`（目标输入 + 计划列表 + 执行/导出按钮）；做完标志：可单独渲染。

第5步：编写 `UltraplanDialog.test.tsx`（2 用例：空 goal 禁用 / plan 渲染任务列表）；做完标志：2/2 通过。

第6步：补 zh/en 文案；跑 `tsc --noEmit`；做完标志：0 error。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | `ultraplan.test.ts` 2 用例全通过 | 2/2 PASS | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 2 | `UltraplanDialog.test.tsx` 2 用例全通过 | 2/2 PASS | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 3 | `planToExecutionPrompt` 只含未完成项 | 输出命中未完成任务数、命中已完成任务数 = 0 | `ultraplan.test.ts` 断言输出 | 载体：【单测】 |
| 4 | Rust `cargo test ultraplan` 全通过 | 0 FAIL | `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md` | 载体：【单测】 |
| 5 | 类型门禁 | `tsc --noEmit` 0 error | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


