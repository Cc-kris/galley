# TASK-010 验收证据：/continue 继续上次中断任务

## 自动化执行

```
cd gui
pnpm exec vitest run src/lib/continue-intent.test.ts \
  src/components/conversation/ContinuePromptCard.test.tsx
pnpm exec tsc --noEmit
pnpm exec eslint src/lib/continue-intent.ts src/lib/continue-intent.test.ts \
  src/components/conversation/ContinuePromptCard.tsx \
  src/components/conversation/ContinuePromptCard.test.tsx src/i18n/locales
```

产物：`continue-test.log`（14 用例）、`typecheck.log`、`lint.log`、`dom-snapshot.html`、
`style-grep.txt`。

## 逐条对应

| # | 断言 | 实测 |
|---|------|------|
| 1 | 四种中断源各识别一次 | 4/4：tool-error / stopped / plan-open / interrupted |
| 2 | 多种同时存在按 工具失败 > 计划未完成 > 用户停止 > 连接中断 | 2 组组合断言通过（共两两叠加） |
| 3 | 无中断点返回 null 且 payload 为空 | `detectInterrupt` → null；`buildContinueContext(null)` → `{ text: null }`，摘要不注入 |
| 4 | 摘要超长截断到 40 字 | 60 字输入 → 40 字，末位为 `…` |
| 5 | 二次继续不重复注入 | `createContinueTracker().claim` 同一 `session#at` 第二次返回 false，spy 计数 = 1 |
| 6 | 提示条点击只填充不发送 | 组件测试在 `<form onSubmit>` 内点击按钮，`onSubmit` 未被调用，`onContinue` 调用 1 次 |
| 7 | typecheck 与 lint 干净 | `EXIT=0` / `EXIT=0` |
| 8 | 真实会话端到端 | 见下节（等 TASK-011 之后统一做一次整体会话验证） |

## 设计要点

- `detectInterrupt` 只看"最后一条助手消息之后发生的事"，不做语义猜测；四种来源
  都有明确数据依据（工具失败记录 / 运行状态 / 计划项状态 / 连接断开标志）。
- 摘要只允许来自**已对用户可见的内容**（计划项文案、失败的带工具名），不重新
  概括用户输入，避免"编造进度"。
- `buildContinueContext` 产出隐藏上下文；`createContinueTracker` 去重保证同一中断点
  只注入一次，刷新后可再次提供（不做持久化，避免用户永远失去入口）。
- 提示条本身不做任何请求，只回调 `onContinue`；填充与发送由调用方决定，因此点击
  永远不会误发。

## 待接线（超出本卡文件范围）

本卡允许改动范围不含会话列表与发送路径文件，因此以下接线点留给后续卡：
- 会话消息列表底部渲染 `ContinuePromptCard`（依赖 TASK-006 右栏骨架完成后的滚动容器）
- 发送路径在识别到 `/continue` 时把 `buildContinueContext` 的 text 注入 payload
