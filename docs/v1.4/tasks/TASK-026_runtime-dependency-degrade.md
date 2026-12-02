# TASK-026 IM 卡片运行时组件缺失降级态（F-09）

| TASK-026 | P1 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-020 已交付、TASK-025 已交付（`dependency_error` 契约冻结） |

> 状态：已验收（合并 `774fa033`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：F-09（依赖缺失降级）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/screens/settings/im/RuntimeDependencyBlock.tsx`
  2. `gui/src/components/screens/settings/im/PlatformChannelCard.tsx`
  3. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 key）
  4. 测试文件：`RuntimeDependencyBlock.test.tsx`、`RuntimeDependencyBlock.click.test.tsx`
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run`；`npx tsc --noEmit`；`pnpm check:style`；`pnpm check:copy`。
- **一句话任务**：在 IM 平台卡片上增加独立降级块——该平台 Python SDK 缺失时显示「运行时组件未安装」+ 说明文字 + 「打开安装包页面」按钮。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》F-09（仅作追溯标注，内容已完整）。
> 原文：`channel-error.ts:37` 有 `runtime_missing` 分支，但只在 IM 卡片错误态复用｜缺「该平台卡片显示『运行时组件未安装』+ 安装指引」的独立降级态。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | 降级标题 | 「运行时组件未安装」 | i18n `runtimeDependencyTitle` | 该平台 `lastError` 非空 |
| ② | 说明 | 「此平台所需的 Python SDK 缺失或版本不符。请手动安装指定版本后重试；应用不会自动安装。」 | i18n `runtimeDependencyHint` | 同第一行 |
| ③ | 安装入口 | 按钮「打开安装包页面」 | i18n `runtimeDependencyInstall` + 外链处理器 | 同第一行 |

异常四态：loading → 不渲染降级块；error → 由既有 `channel-error` 分支处理，不叠加降级块；empty → 不渲染；无权限 → 不适用。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 点击「打开安装包页面」 | 降级块可见 | 调用传入的外链处理器打开安装包页面；不改变平台启停状态 |
| 切换到其它平台卡片 | — | 只有缺依赖的平台显示降级块，其余卡片正常 |

防连点：点击后按钮进入 disabled 视觉，同帧内重复点击被忽略。

## 1.4 业务逻辑

- 判定规则：`lastError` 非空即判定该平台缺依赖，降级块只在该平台卡片内渲染。
- 文案固定为 i18n 三条 key，不复用 `channel-error.ts:37` 的通用文案。
- 降级块不阻塞卡片其余控件（开关与凭据输入仍可用），只提示缺组件。
- 安装入口为外链动作，不调用任何 Tauri 命令。

## 1.5 视觉风格

复用设置页既有卡片样式（`PlatformChannelCard.tsx` 的 `bg-raised`、`rounded-lg` 与内边距）；不得新造平行样式，不得改主题。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 降级标题 | 运行时组件未安装 |
| 降级说明 | 此平台所需的 Python SDK 缺失或版本不符。请手动安装指定版本后重试；应用不会自动安装。 |
| 安装按钮 | 打开安装包页面 |
| 英文标题 | Runtime components are not installed |
| 英文说明 | The Python SDK this platform needs is missing or the wrong version. Install the exact version and retry; the app will not install it for you. |
| 英文按钮 | Open the installer page |

## 1.7 接口契约

- 组件契约：`RuntimeDependencyBlock({ platform, lastError, copy })`，无返回值；`copy` 为三条文案对象。
- 跨卡契约：错误文案来源为 TASK-025 的 `dependency_error(platform)`，经 supervisor 错误字段透传，`lastError` 字符串原样展示。
- 本卡不调用任何接口。

## 1.8 边界与异常

- [ ] `lastError` 为空字符串：按「无错误」处理，不渲染降级块。
- [ ] 平台未知：不渲染降级块，不抛异常。
- [ ] 外链处理器缺失：按钮 disabled，不崩页。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不改既有 `channel-error` 通用分支语义、不动 7 张卡片的既有布局。
- 不做自动安装、不做 pip 调用（安装由用户手动完成）。
- 文案逐字照抄 1.6，不得自拟；卡与代码冲突 → 停下报告 lead。

# 第二部分：任务细项

第1步：在 `zh.ts` / `en.ts` 增加三条 key；做完标志：`pnpm check:copy` 通过。

第2步：新建 `RuntimeDependencyBlock.tsx`，按 1.2 渲染三要素，`lastError` 为空返回 null；做完标志：组件可单独渲染。

第3步：在 `PlatformChannelCard.tsx` 接入降级块（仅该平台卡片内）；做完标志：其余卡片无变化。

第4步：编写 `RuntimeDependencyBlock.test.tsx`（2 用例：有错误渲染 / 无错误不渲染）；做完标志：2/2 通过。

第5步：编写 `RuntimeDependencyBlock.click.test.tsx`（1 用例：点击按钮触发外链回调且不改启停）；做完标志：1/1 通过。

第6步：跑 `tsc --noEmit`、相关 vitest、`pnpm check:style`；做完标志：0 error、全通过。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | 有 `lastError` 时渲染三要素（标题/说明/按钮） | 3 个文案节点命中 = 3/3 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 2 | 无 `lastError` 时不渲染 | `queryByText("运行时组件未安装")` = null | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 3 | 点击「打开安装包页面」调用外链回调且启停状态不变 | 回调调用次数 = 1，开关值前后一致 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 4 | 双语文案逐字一致、无缺 key | `pnpm check:copy` 退出码 0、缺 key 数 = 0 | `docs/v1.4/evidence/PAR-F08E10F09/i18n-final.txt` | 载体：【脚本】 |
| 5 | 类型与样式门禁 | `tsc --noEmit` 0 error、`pnpm check:style` 0 违规 | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


