# TASK-027 设置页模型价格维护分区（B-04）

| TASK-027 | P1 | 页面卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-002 已完成（`get_model_prices` / `set_model_price` / `delete_model_price` 三个命令齐全） |

> 状态：已验收（合并 `506ab701`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：B-04（价格表维护界面）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/lib/model-prices.ts`
  2. `gui/src/components/screens/settings/SettingsPrices.tsx`、`Settings.tsx`、`SettingsSidebar.tsx`、`settings-types.ts`
  3. `gui/src/i18n/locales/zh.ts`、`gui/src/i18n/locales/en.ts`（仅新增 key）
  4. 测试文件：`SettingsPrices.test.tsx`
  5. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：`cd gui && npx vitest run src/components/screens/settings/SettingsPrices.test.tsx`；`npx tsc --noEmit`；`pnpm check:copy`。
- **一句话任务**：在设置页新增「模型价格」分区，可查看/编辑/删除单价并标注「内置/用户」来源，调用 core 已就绪的三个价格命令。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》B-04（仅作追溯标注，内容已完整）。
> 原文：`rg 'get_model_prices|set_model_price' gui/src` → 0 命中；core 侧 `core/src/db/pricing.rs` + `api.rs:527-551` 六个命令齐全｜GUI 缺查看/增改删单价页面、缺「内置/用户」来源标注。

## 1.2 页面结构

| # | 区块 | 内容与字段 | 数据来源 | 显示条件 |
|---|---|---|---|---|
| ① | 侧栏入口 | 主标签「模型价格」，副标签「Pricing」 | `Settings.tsx` tab = `prices` | 恒显示 |
| ② | 价格表 | 每行：pattern、输入价、输出价、来源徽标 | `get_model_prices` | 列表非空 |
| ③ | 空态 | 「暂无模型价格，新增一条后开始统计成本。」 | — | 列表为空 |
| ④ | 编辑区 | pattern / 输入价 / 输出价 三输入 + 「保存」 | 本地草稿 | 选中行或新建 |
| ⑤ | 删除 | 行内「删除」 | `delete_model_price` | 行为用户来源 |

异常四态：loading → 加载占位；error → 错误条 + 保留输入；empty → 空态文案；无权限 → 不适用。

## 1.3 交互说明

| 操作（页面真实文案） | 触发条件 | 反馈/结果 |
|---|---|---|
| 切换侧栏到「模型价格」 | — | 挂载分区并拉取 `get_model_prices` |
| 点「保存」 | 三字段合法 | 调 `set_model_price`，成功后重新拉取列表 |
| 点「删除」 | 行为用户来源 | 调 `delete_model_price`，成功后重新拉取列表 |
| 字段非法（空 pattern / 负价 / 非数字） | 保存前 | 就地报错、不发请求、保留已输入内容 |

## 1.4 业务逻辑

- `priceDraftError(input)` 纯函数：pattern 为空 → 报错；价格为负或非数字 → 报错；合法返回 null。
- 来源判定：命令返回的来源字段为 `builtin` → 徽标「内置」、`user` → 徽标「用户」；内置行禁止删除（按钮 disabled）。
- 保存成功后必须重新拉取列表（不本地拼接），保证与 DB 一致。
- 价格单位为「每百万 token」，输入值原样透传给 `set_model_price` 的 `input`，本地不做四舍五入。

## 1.5 视觉风格

复用设置页既有分区骨架与控件类名（`SettingsModels.tsx` 的表格与输入样式）；不引入新表格组件库，不改主题。

## 1.6 文案（逐字，一字不差）

| 场景 | 逐字文案 |
|---|---|
| 侧栏主标签 | 模型价格 |
| 侧栏副标签 | Pricing |
| 保存按钮 | 保存 |
| 删除按钮 | 删除 |
| 内置徽标 | 内置 |
| 用户徽标 | 用户 |
| 空态 | 暂无模型价格，新增一条后开始统计成本。 |

## 1.7 接口契约

- 调用 `invoke<ModelPrice[]>("get_model_prices")`、`invoke<ModelPrice>("set_model_price", { input })`、`invoke<boolean>("delete_model_price", { input: { pattern } })`。
- `ModelPriceInput` 字段：`pattern`（string）、输入价与输出价（number）；非法值在 `priceDraftError` 拦截，不下发。
- 幂等：同一 pattern 重复保存为覆盖写，不新增行。
- 跨卡契约：无（分区只在设置页内）。

## 1.8 边界与异常

- [ ] 命令返回空数组：显示空态文案，不显示空表格。
- [ ] 保存失败（reject）：错误条展示、保留输入、列表不变。
- [ ] 内置行：删除按钮 disabled，点击无请求。
- [ ] 价格输入 `0`：允许（表示免费），不判非法。
- [ ] 浮点精度：输入 0.15 透传 0.15。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不改 core 价格命令与既有成本链路。
- 不做导入/导出、不做批量删除（本卡不做）。
- 文案逐字照抄 1.6；卡与代码冲突 → 停下报告 lead。

# 第二部分：任务细项

第1步：新建 `gui/src/lib/model-prices.ts`（三个 invoke 封装 + `priceDraftError` 纯函数）；做完标志：`tsc` 通过。

第2步：新建 `SettingsPrices.tsx`（列表 + 编辑表单 + 删除 + 空态/错误态）；做完标志：可单独渲染。

第3步：在 `Settings.tsx` 注册 `tab === "prices"`、`SettingsSidebar.tsx` 加「模型价格 / Pricing」入口、`settings-types.ts` 扩 tab union；做完标志：设置页可切到该分区。

第4步：补 zh/en 文案 key；做完标志：`pnpm check:copy` 通过。

第5步：编写并运行 `SettingsPrices.test.tsx`（4 用例：来源徽标 / 空态 / 非法输入不发请求 / 保存后重新拉取）；做完标志：4/4 通过。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

| # | 断言 | 量化 | 证据 | 载体 |
|---|---|---|---|---|
| 1 | 列表按来源渲染徽标 | 「内置」「用户」各命中次数与 mock 数据一致（2 行 = 2 次） | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 2 | 空数组显示空态 | 空态文案命中 = 1 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 3 | 非法输入不发请求 | `set_model_price` 调用次数 = 0、错误提示 = 1 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 4 | 保存成功后重新拉取列表 | `get_model_prices` 调用次数 ≥ 2 | `docs/v1.4/evidence/PAR-F08E10F09/ui-targeted.txt` | 载体：【单测】 |
| 5 | 类型与双语文案门禁 | `tsc --noEmit` 0 error、`pnpm check:copy` 缺 key 数 = 0 | `docs/v1.4/evidence/PAR-F08E10F09/tsc-final.txt` | 载体：【检查】 |


