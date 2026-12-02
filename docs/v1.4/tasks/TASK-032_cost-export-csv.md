# TASK-032 成本汇总 CSV/JSON 导出（B-12）

| TASK-032 | P2 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-005 已完成（成本数据链路已通） |

> 状态：已验收（合并 `b0844b67`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：B-12（成本导出 CSV/JSON）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/cost-export.ts`、`gui/src/lib/cost-export.test.ts`
  2. `gui/src/components/conversation/workspace/CostExportDialog.tsx`
  3. `core/src/commands/cost.rs`（仅新增 `export_cost_summary` 一条命令）
  4. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 key）
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run`；`zsh -lc 'cargo test --manifest-path core/Cargo.toml cost'`；`npx tsc --noEmit`。
- **一句话任务**：导出对话框新增 CSV 档位，调用 `export_cost_summary` 输出成本明细/汇总 CSV，保留原有 JSON 档。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》B-12（仅作追溯标注，内容已完整）。
> 原文：`ExportDialog.tsx` 只有 markdown/json 两档；`rg csv core/src/db/cost_summary.rs` → 无｜缺成本明细/汇总的 CSV 导出动作。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | 对话框标题 | 「导出成本」 | i18n `costExport.title` | 恒显示 |
| ② | 格式选择 | 单选：CSV / JSON | 本地状态 `format` | 恒显示，默认 CSV |
| ③ | 范围选择 | 单选：按项目 / 全部 | 本地状态 `scope` | 恒显示 |
| ④ | 说明文案 | 「CSV 逗号分隔，可用 Excel 打开」 | i18n `costExport.csvHint` | `format === "csv"` |
| ⑤ | 操作区 | 「取消」/「导出」按钮 | — | 恒显示 |

异常四态：loading → 导出按钮转圈并 disabled；error → 对话框内错误条 + 重试；empty → 数据为 0 仍允许导出表头行；无权限 → 隐藏导出入口。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 选「CSV」 | — | 显示 CSV 说明文案，导出按钮保持可用 |
| 点「导出」 | 格式/范围已选 | 调 `export_cost_summary({ format, scope })`，成功后关闭对话框 |
| 点「取消」 | — | 关闭对话框，不发请求 |

## 1.4 业务逻辑

- `toCsv(rows, columns) -> string`：表头 + 逐行字段，逗号分隔；含逗号/引号/换行的字段用双引号包裹并把 `"` 转义为 `""`。
- `formatCostRows(summaries) -> CostRow[]`：把成本汇总映射为导出行（项目 / 模型 / 调用数 / 输入 token / 输出 token / 金额）。
- `csvFileName(scope, now) -> string`：`cost-<scope>-YYYYMMDD.csv`。
- `parseCsv(text) -> string[][]`：测试用往返校验（与 `toCsv` 互逆）。
- Tauri 命令：`export_cost_summary({ format, scope })` → `CostExportReceipt`（`ok`、`path?`、`rows?`、`error?`）。
- `CostExportReceipt` 字段：`ok: boolean`、`path?: string`、`rows?: number`、`error?: string`。

## 1.5 视觉风格

复用 `ExportDialog.tsx` 现有对话框壳与单选组件（`gui/src/components/ui/radio-group.tsx`）；不新造平行样式。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 对话框标题 | 导出成本 |
| 格式标签 | 格式 |
| CSV 选项 | CSV |
| JSON 选项 | JSON |
| 导出按钮 | 导出 |
| 成功提示 | 已导出 %{count} 行到 %{path} |
| 英文对话框标题 | Export cost |

## 1.7 接口契约

- `export_cost_summary` 入参 `{ format: "csv" | "json", scope: "project" | "all" }`。
- 出参 `CostExportReceipt`：`{ ok: boolean, path?: string, rows?: number, error?: string }`；`ok === false` 时 `error` 必填。

## 1.8 边界与异常

- 数据为 0 行：CSV 只写表头行，`rows === 0`，仍返回 `ok: true`。
- 字段含逗号/引号/换行：按 RFC 4180 转义，`parseCsv(toCsv(x))` 往返一致。
- 写盘失败：返回 `ok: false` + `error`，对话框显示错误条，不关闭。
- 非法 format（非 csv/json）：前端 disabled，命令层返回 `ok: false`。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不动 `ExportDialog.tsx` 的 markdown 分支。
- 不做 XLSX / PDF 导出，不做图表（本卡不做）。
- 文案逐字照抄 1.6；测试失败不得改期望迎合实现。

# 第二部分：任务细项

第1步：新建 `gui/src/lib/cost-export.ts`（`toCsv` / `parseCsv` / `formatCostRows` / `csvFileName`）；做完标志：可单独 import。

第2步：编写 `cost-export.test.ts`（3 用例：表头行 / 含逗号字段转义 / 往返一致）；做完标志：3/3 通过。

第3步：`core/src/commands/cost.rs` 新增 `export_cost_summary`（读汇总 → 序列化 → 写盘）；做完标志：`cargo test cost` 全绿。

第4步：新建 `CostExportDialog.tsx`（格式/范围单选 + 导出按钮 + 错误条）；做完标志：可单独渲染。

第5步：补 zh/en 文案；跑 `tsc --noEmit`；做完标志：0 error。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | `cost-export.test.ts` 3 用例全通过 | 3/3 PASS | `docs/v1.4/evidence/PAR-F08E10F09/vitest-final.txt` | 载体：【单测】 |
| 2 | 空数据只写表头 | 输出行数 = 1、`rows` = 0 | `cost-export.test.ts` 断言输出 | 载体：【单测】 |
| 3 | 含逗号字段 RFC 4180 转义 | `parseCsv(toCsv(x))` 与输入逐格相等 | `cost-export.test.ts` 断言输出 | 载体：【单测】 |
| 4 | Rust `cargo test cost` 全通过 | 0 FAIL | `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md` | 载体：【单测】 |
| 5 | 类型门禁 | `tsc --noEmit` 0 error | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


