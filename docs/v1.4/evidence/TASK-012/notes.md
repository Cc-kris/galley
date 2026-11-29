# TASK-012 证据说明（`/model`、`/export`、`/workspace`）

日期：2026-11-29
分支：`feature/ga-parity`（仓库 `/Users/mac/Documents/Dev/galley`）

## 1. 改动落点

| 文件 | 性质 | 内容 |
|---|---|---|
| `gui/src/lib/slash-actions.ts` | 新建（卡内允许） | 三条命令的本地执行逻辑：`runLocalCommand` / `dispatchLocalCommand` / `resolveModelPick` / `turnsToMarkdown` / `turnsToJson` / `exportFileName` / `runExportFlow` |
| `gui/src/lib/slash-actions.test.ts` | 新建（卡内允许） | 26 条单测，含本卡 8 条验收断言 |
| `gui/src/components/conversation/ModelPickerDialog.tsx` | 新建（卡内允许） | 模型选择弹层：列表 + 当前选中态 + 确认；无模型时提示「还没有配置模型。」并给「去设置」入口 |
| `gui/src/components/conversation/ExportDialog.tsx` | 新建（卡内允许） | 导出弹层：格式单选（Markdown / JSON）+ 范围单选（全部 / 最近 50 条）+ 确认 |
| `gui/src/App.tsx` | **超出卡内允许范围（必要）** | 提交入口拦截三条命令；`/export` 落盘流程；`/model` 选模接线 |
| `gui/src/components/screens/MainView.tsx` | **超出卡内允许范围（必要）** | 透传 `workspaceFocusTick` 到右栏 |
| `gui/src/components/layout/RightRail.tsx` | **超出卡内允许范围（必要）** | 接收 `focusSignal`，聚焦「工作区」分区并高亮「添加目录」按钮 1.5 秒；右栏收起时先展开 |
| `gui/src/i18n/locales/zh.ts` / `en.ts` | **超出卡内允许范围（必要）** | 卡片写的是 `gui/src/lib/i18n.tsx`，实际文案键在 `gui/src/i18n/locales/*.ts`（`copyForLanguage` 从这里取），故改在真实位置 |

范围偏离说明：卡内第 5 条允许改 `gui/src/lib/i18n.tsx`，但该文件只是 `copyForLanguage` 的调度层，键值表在 `gui/src/i18n/locales/zh.ts` 与 `en.ts`；`App.tsx` / `MainView.tsx` / `RightRail.tsx` 的改动是「命令真正生效」的必要接线，卡片第 5 步也明确要求「在 TASK-009 的发送钩子里按 name 分发」，故一并改动，均为增量接线，未改动既有行为。

## 2. 复用了哪些现有能力（未新造数据源）

- 模型列表：复用 `useRuntimeStore` 的 `llms`（现成 providers/模型配置）
- 切换会话模型：复用 `useRuntimeStore.selectLLMForSession`（只改 `byId[sid]`，不动全局默认）
- 导出内容来源：复用 `useMessagesStore` 的 `turns`（现成消息 store）
- 落盘：复用 Tauri `plugin-dialog` 的 `save` 与 `plugin-fs` 的 `writeTextFile`
- 工作区目录列表：复用 TASK-008 已落地的 `WorkspacePanel`（本卡只做聚焦/高亮）

## 3. 验收对照

| # | 断言 | 量化 | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 三条命令本地执行不产生消息 | 3/3 用例消息数 +0 | 通过 | `actions-test.log`（用例「keeps the message count at +0 for /model, /export and /workspace」） |
| 2 | Markdown 导出结构正确 | 4 类消息 4/4（标题/正文/代码块/分隔） | 通过 | `sample.md` |
| 3 | JSON 导出可解析且结构稳定 | 5/5 字段（sessionId/title/exportedAt/llmDisplayName/turns） | 通过 | `sample.json` |
| 4 | 切模型只影响当前会话 | 会话字段变化 + 全局默认变化 = 0 | 通过 | `actions-test.log`（用例「switches the model for the current session only」） |
| 5 | 空会话导出被拦截 | 1/1 用例不弹保存框 | 通过 | `actions-test.log`（用例「blocks an empty conversation before the save dialog」） |
| 6 | `/workspace` 触发右栏动作 | 动作次数 = 1 | 通过 | `actions-test.log`（用例「fires the right-rail action exactly once for /workspace」） |
| 7 | 导出文件名格式 | `galley-{标题}-{YYYYMMDD-HHmm}.md` | 通过 | `actions-test.log`（用例「builds the export file name」） |
| 8 | 样例文件非空且可解析 | 2/2 | 通过 | `sample.md` 257 B、`sample.json` 708 B，JSON 可 `json.load` |

## 4. 校验命令与结果

| 命令 | 结果 | 日志 |
|---|---|---|
| `cd gui && npx vitest run` | 113 文件 / 1062 用例全绿 | `actions-test.log` |
| `cd gui && npx tsc --noEmit` | 0 错误 | `typecheck.log` |
| `cd gui && npx eslint src --max-warnings 0` | 0 错误 0 警告 | `lint.log` |

本卡专项：`npx vitest run src/lib/slash-actions.test.ts` → 26/26 通过。

## 5. 已知边界

- `/export` 的「最近 50 条」按消息条数取尾部 50 条，不是按 token 或时间窗口。
- 导出内容只含当前内存里的 `turns`（已加载的会话历史），不做分页回捞数据库。
- `/model` 弹窗在模型列表为空时只给「去设置」入口，不做内置配置。
