# TASK-029 模式菜单 GA 运行时置灰与提示（D-12）

| TASK-029 | P1 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-013 已验收（`MODE_IDS`/`requires:"ga-runtime"` 契约）、TASK-014 进行中 |

> 状态：已验收（合并 `b0844b67`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：D-12（模式入口置灰与禁用）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/modes.ts`（仅 `requires:"ga-runtime"` 字段确认，无新增代码）
  2. `gui/src/components/conversation/ComposerModeMenu.tsx`（置灰 + tooltip）
  3. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 `modeRequiresRuntime` key）
  4. 测试文件：`ComposerModeMenu.test.tsx`
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run src/components/conversation/ComposerModeMenu.test.tsx`；`npx tsc --noEmit`；`pnpm check:copy`。
- **一句话任务**：当 GA 运行时未就绪时，模式菜单中四个 GA 模式（Hive/Conductor/Morphling/Autorun）显示 `aria-disabled` 置灰态，鼠标悬停显示 tooltip「需要 GA 运行时」。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》D-12 + 技术方案 `:231`（仅作追溯标注，内容已完整）。
> 原文：「GA 未就绪时四个 GA 模式 `aria-disabled` + tooltip『需要 GA 运行时』」。
> `rg 'ga-runtime' gui/src` 仅命中 `slash-commands.ts:39` 的类型声明，无赋值与消费。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | GA 模式项 | Hive / Conductor / Morphling / Autorun 四个菜单项 | `modes.ts` `MODE_IDS` 中 `requires === "ga-runtime"` 的四个 ModeId | GA 运行时未就绪（`isGaRuntimeReady === false`） |
| ② | 置灰态 | `aria-disabled={true}` + 悬停 tooltip「需要 GA 运行时」 | i18n `modeRequiresRuntime` | 同第一行 |

异常四态：GA 就绪 → 正常可点击（`aria-disabled={false}`）；非 GA 模式（Goal 等） → 不受影响。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 鼠标悬停置灰项 | `isGaRuntimeReady === false` 时 | tooltip 显示「需要 GA 运行时」（zh）或 `modeRequiresRuntime`（en） |
| 点击置灰项 | — | 无动作（`disabled={true}` 拦截，函数顶部 `if (disabled) return;`） |
| GA 就绪后切换 | `isGaRuntimeReady` 从 false → true | 四个 GA 模式取消置灰，可正常点击 |
| 运行中状态 | `isGaRuntimeReady === true` 且任务执行中 | 运行中模式显示运行标记（由 TASK-015 已有逻辑承接） |

## 1.4 业务逻辑

- `ComposerModeMenu.tsx:36`：`isGaRuntimeReady` 取自 `useGaRuntime()` hook（或等效状态来源），四个 GA 模式项的 `requires === "ga-runtime"` 决定是否受此状态管控。
- `ComposerModeMenu.tsx:166`：GA 模式项的 `busy = disabled`（disabled 来源于 `isGaRuntimeReady`）；`ComposerModeMenu.tsx:168`：`tooltip = busy ? t("modeRequiresRuntime") : undefined`。
- `ComposerModeMenu.tsx:179`：非 GA 模式项的 `aria-disabled` 不受 `isGaRuntimeReady` 影响。
- `ComposerModeMenu.tsx:287` + `ComposerModeMenu.tsx:289`：主按钮 `disabled={disabled}` 且顶部 `if (disabled) return;`，GA 未就绪时主按钮不发起调用。
- i18n `modeRequiresRuntime`：「需要 GA 运行时」（zh）/ `modeRequiresRuntime` 原文（en）。

## 1.5 视觉风格

复用 `ComposerModeMenu.tsx` 既有置灰样式（`disabled` 类名对应样式已有），参考 `TASK-014` 的样式实现；不得新造平行样式。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 置灰 tooltip（zh） | 需要 GA 运行时 |
| 置灰 tooltip（en） | GA runtime is required to use this mode |

## 1.7 接口契约

- `isGaRuntimeReady: boolean` 来源于 `useGaRuntime()` hook，接口不变。
- `ModeSpec.requires === "ga-runtime"` 为契约标识（`modes.ts:36`），本卡不修改此字段，仅消费该字段。
- 本卡不新增 Tauri 命令。

## 1.8 边界与异常

- [ ] `isGaRuntimeReady` 为 `null`（初始态）：按「未就绪」处理，置灰显示。
- [ ] GA 模式被选中后 GA 才就绪：已选中项保持不变，新状态在下一次菜单打开时生效。
- [ ] `modeRequiresRuntime` key 缺失：Vitest 测试报 i18n 缺失，修复后再验收。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不改 `ModeSpec.requires` 字段、不改 `modes.ts` 导出函数。
- 不改 TASK-015 的「运行中」标记（已有，不碰）。
- 文案逐字照抄 1.6；测试失败不得改期望迎合实现。

# 第二部分：任务细项

第1步：确认 `ComposerModeMenu.tsx` 已接入 `useGaRuntime()` 并正确传递 `disabled`/`busy`/`tooltip` 到四个 GA 模式项；做完标志：类型检查通过。

第2步：确认四个 GA 模式项（`Hive`/`Conductor`/`Morphling`/`Autorun`）使用 `aria-disabled={unavailable}`，且 `unavailable` 受 `isGaRuntimeReady` 控制；非 GA 模式项不受影响；做完标志：单元测试通过。

第3步：在 `zh.ts` / `en.ts` 增加 `modeRequiresRuntime` key；做完标志：`pnpm check:copy` 通过。

第4步：运行 `ComposerModeMenu.test.tsx`（4 用例：GA 未就绪置灰 / GA 就绪正常 / 悬停显示 tooltip / 点击置灰项无调用）；做完标志：4/4 通过。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | GA 未就绪时四个 GA 模式项 `aria-disabled=true` | 4 个元素 `aria-disabled=true` | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 2 | GA 就绪时四个 GA 模式项 `aria-disabled=false` | 4 个元素 `aria-disabled=false` | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 3 | GA 未就绪时悬停置灰项显示「需要 GA 运行时」tooltip | tooltip 文本命中 = 1 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 4 | 点击置灰项无调用（`executeSlash` 调用次数 = 0） | 调用次数 = 0 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 5 | 双语文案无缺 key + 类型门禁 | `pnpm check:copy` 缺 key = 0、`tsc --noEmit` 0 error | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


