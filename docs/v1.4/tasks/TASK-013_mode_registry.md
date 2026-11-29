# TASK-013 模式注册表 `modes.ts` 与调用序列化纯函数

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-013 | P0 | 组件/工具卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无 |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/modes.ts`（新建）
  2. `gui/src/lib/modes.test.ts`（新建）
  3. `gui/src/lib/i18n.tsx`（新增模式名称与说明的文案键）
  4. 证据目录：`docs/v1.4/evidence/TASK-013/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`、`pnpm lint`；本卡只产出纯数据与纯函数，无 UI。
- **一句话任务**：把「Goal / 蜂群 Hive / Conductor 编排 / Morphling 蒸馏 / 自主运行」五个模式的名称、图标、参数、传输方式集中登记，并提供把「模式 + 参数」拼成 `/<mode> <args>` 的纯函数。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户 2026-11-29 追加需求第 1 条；方案 §3.3.2。
> "把蜂群、hive、conductor等所有的模式，都收到聊天窗口，goal的入口，点击后列出所有模式，包括goal"

要把模式收进聊天窗口，前提是先有一份「模式清单」的单一真相源：菜单、输入框上方提示行、运行标记、斜杠补全全部读它，否则五处各写一份必然漂移。

## 1.2 页面结构
不适用（纯数据与纯函数模块，无界面）

## 1.3 业务逻辑
1. 类型：
   ```ts
   type ModeId = "goal" | "hive" | "conductor" | "morphling" | "autorun";
   interface ModeParamSpec {
     key: string;
     kind: "number" | "text" | "wheel" | "select";
     defaultValue: string | number | null;
     min?: number; max?: number; step?: number;
     optionsKey?: string;      // kind=select 时指向选项来源的 i18n/数据键
   }
   interface ModeSpec {
     id: ModeId;
     labelKey: string;
     descKey: string;
     icon: Icon;
     transport: "native" | "ga";
     gaSlash: string | null;
     params: ModeParamSpec[];
     mutexGroup: "mode";
     requires: "ga-runtime" | null;
     order: number;            // 菜单排序，Goal=10
   }
   ```
2. `MODES: ModeSpec[]` 五条，顺序固定 Goal、蜂群 Hive、Conductor、Morphling、自主运行；`goal.transport="native"`、`gaSlash=null`；其余四条 `transport="ga"`、`gaSlash` 分别为 `/hive`、`/conductor`、`/morphling`、`/autorun`。
3. 参数默认值：`goal` 为 `budgetMinutes`（`wheel`，默认 `null` 表示不限）；`hive` 为 `workers`（`number`，默认 3，min 1 max 16）+ `remote`（`select`，默认空=本机）；`conductor` 为 `task`（`text`，默认空）+ `script`（`text`，默认空）；`morphling` 为 `target`（`text`）；`autorun` 为 `seed`（`text`）。
4. `serializeModeInvocation(mode: ModeSpec, params: Record<string, unknown>) -> string`：
   - `transport="native"` 返回空字符串（原生模式不发斜杠文本）。
   - 否则返回 `"<gaSlash> <args>"`，`args` 按参数声明顺序拼接：`number` 直接数值、`text` 用引号包裹（内含引号转义为 `\"`）、空值跳过；全部为空时返回 `"<gaSlash>"`（无尾随空格）。
5. `getModeById(id)`、`getModeCommands()`（把 `transport="ga"` 的模式转成 TASK-009 的 `SlashCommand` 条目，`source="mode"`）。

## 1.4 文案（逐字，中英各一版）
- `goal`：`Goal` / `Goal`；说明 `设定目标后持续推进直到达成` / `Pursue a goal until it is reached`
- `hive`：`蜂群 Hive` / `Hive`；说明 `多 worker 并行协作完成同一目标` / `Run several workers on one goal`
- `conductor`：`Conductor 编排` / `Conductor`；说明 `多个 subagent 按剧本编排执行` / `Orchestrate subagents by a script`
- `morphling`：`Morphling 蒸馏` / `Morphling`；说明 `蒸馏或吞噬外部技能` / `Distill or absorb external skills`
- `autorun`：`自主运行` / `Autonomous`；说明 `自主循环执行直到收敛` / `Loop autonomously until converged`

## 1.5 边界与异常
- `serializeModeInvocation` 传未声明的参数键：忽略，不报错。
- `text` 参数含换行：替换为空格后拼接（避免破坏单行命令）。
- 参数为空字符串：跳过（不产生 `""` 空引号）。
- `select` 参数值不在选项内：按原值拼接，不校验（选项由控件保证）。

## 1.6 禁止事项
- 禁止在注册表里出现 UI 组件或 React hook（纯数据模块，便于单测）。
- 禁止五个模式以外新增 GA 模式（本期范围固定）。
- 禁止把 `goal` 的 `transport` 设为 `ga`（原生 Goal 是唯一真相源）。

# 第二部分：任务细项
1. 写 `modes.ts` 类型与 `MODES` 常量（五条，含图标引用）；做完标志：`pnpm typecheck` 通过。
2. 写 `serializeModeInvocation` 与 `getModeById`、`getModeCommands`；做完标志：纯函数单测 8 条绿。
3. 补 i18n 键（label/desc 各 5 条，中英）；做完标志：无硬编码中文。
4. 单测覆盖：Goal 返回空串、四模式带参/不带参、引号转义、换行替换、未知参数忽略、`getModeCommands` 产出 4 条。
5. 证据落盘：`pnpm test` 日志与 `MODES` 结构 JSON 打印。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 注册表含 5 个模式且顺序固定 | 5/5，首项为 goal | `evidence/TASK-013/modes.json` | 【单测】 |
| 2 | Goal 序列化为空串 | 1/1 用例输出 `""` | `evidence/TASK-013/modes-test.log` | 【单测】 |
| 3 | 四模式带参序列化正确 | 4/4 用例逐字相等 | 单测断言字符串 | 【单测】 |
| 4 | 空参数不产生尾随空格 | 1/1 用例（`/hive` 无空格） | 单测断言 | 【单测】 |
| 5 | 引号与换行转义正确 | 2/2 用例 | 单测断言 | 【单测】 |
| 6 | `getModeCommands` 产出 4 条且 source=mode | 4/4 | 单测断言 | 【单测】 |
| 7 | 文案键中英齐全 | 10/10 键存在 | `evidence/TASK-013/i18n-keys.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-013/typecheck.log` | 【检查】 |
