# TASK-002 模型价格表读写命令与内置价目

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-002 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-001 **未实现**（本卡先按表结构 mock，迁移落地后联调） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/db/pricing.rs`（新建：价格匹配与读写）
  2. `core/src/db/mod.rs`（挂载模块）
  3. `core/src/api.rs`（GalleyApi trait 追加 4 个方法签名）
  4. `core/src/db/api_impl.rs`（trait 实现）
  5. `core/src/commands/pricing.rs`（新建：Tauri command 薄封装）
  6. `core/src/commands/mod.rs`（注册 command）
  7. 测试：`core/tests/pricing_test.rs`（新建）
  8. 证据目录：`docs/v1.4/evidence/TASK-002/`
- **环境与测试**：`cd core && cargo test`；价格匹配算法抽成纯函数 `resolve_price(model_id, prices) -> Option<PriceRow>`，单测覆盖通配优先级。
- **一句话任务**：在 core 里提供「查价格表 / 增改一条价格 / 删一条价格 / 按模型名解析出单价」四个命令，并把解析逻辑写成可单测纯函数。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 1 条；方案 §3.1.3「价格表底座 + 内置价目」。
> "按会话精确累计 token 成本 + 跨会话汇总"

没有价格表就无法把 token 折算成钱；价格来源必须可追溯（内置基线 vs 用户手改），改价后历史账不受影响（快照在消息行上）。

## 1.2 页面结构
不适用（本卡只做接口；设置页编辑界面在 TASK-005 的成本看板里挂载）

## 1.3 业务逻辑
1. `resolve_price(model_id, rows) -> Option<PriceRow>`：
   - 精确匹配优先于通配；多通配命中时取「最长的 pattern」（`claude-sonnet-*` 优先于 `claude-*`）；仍并列取 `source='user'` 优先（用户覆盖内置）。
   - 全部不命中返回 `None`，由调用方记为「缺价」。
2. 四个 command（命名沿用 core 现有风格，参数为 camelCase JSON）：
   - `get_model_prices() -> Vec<PriceRow>`：按 `source`、`pattern` 排序返回全部。
   - `set_model_price({ pattern, inputPerMtok, outputPerMtok, cachedInputPerMtok?, currency? }) -> PriceRow`：upsert，`source` 置 `user`，`updated_at` 取当前 UTC。
   - `delete_model_price({ pattern }) -> bool`：只允许删 `source='user'` 的行，内置行返回 `false` 并给错误码 `PRICE_BUILTIN_IMMUTABLE`。
   - `resolve_model_price({ modelId }) -> Option<PriceRow>`：给写入路径（TASK-003）用。
3. 内置基线：`core/src/db/pricing.rs` 里 `BUILTIN_PRICES: &[(&str, f64, f64, Option<f64>)]`，写入时以 `source='builtin'` 落库；首次启动若 `model_prices` 无 `builtin` 行则播种一次（幂等）。
4. 校验：单价必须 `>= 0`；`pattern` 非空且不含空格；币种只接受 `USD`（本期仅美元，其他值返回 `PRICE_CURRENCY_UNSUPPORTED`）。

## 1.4 文案
- `PRICE_BUILTIN_IMMUTABLE` → 中文「内置价目不可删除，可以新增一条同 pattern 的自定义价目来覆盖。」
- `PRICE_CURRENCY_UNSUPPORTED` → 中文「目前只支持美元计价。」
- 输入非法 → 「单价必须是不小于 0 的数字。」

## 1.5 边界与异常
- 空表 + 空模型名：`resolve_price` 返回 `None`，不 panic（单测覆盖）。
- 同名 pattern 重复设置：覆盖不新增行（表行数不变）。
- 删除内置行：返回 `false`，表行数不变。
- 未初始化库（表不存在）：命令返回错误码 `PRICE_TABLE_MISSING`，不 panic。

## 1.6 禁止事项
- 禁止把价格写进 GUI 常量表（唯一真相源在库表 + 内置播种）。
- 禁止对历史 `messages.cost_micros` 做重算（快照语义，改价不追溯）。
- 禁止接受负数或 `NaN` 单价。

# 第二部分：任务细项
1. 建 `core/src/db/pricing.rs`：先写 `PriceRow` 结构与 `resolve_price` 纯函数（不碰 DB）；做完标志：纯函数单测 4 条通过。
2. 在 `core/src/db/mod.rs` 挂载模块并加 `seed_builtin_prices(conn)`（幂等播种）；做完标志：连续调用两次后 `SELECT COUNT(*) WHERE source='builtin'` 不变。
3. `core/src/api.rs` 加 4 个 trait 方法签名；`core/src/db/api_impl.rs` 实现（走 SQL，参数校验按 1.3.4）；做完标志：`cargo check` 通过。
4. `core/src/commands/pricing.rs` 写 4 个 `#[tauri::command]` 薄封装并在 `commands/mod.rs` 注册；做完标志：GUI `invoke('get_model_prices')` 能返回数组（用 core 的单测等价验证）。
5. 写 `core/tests/pricing_test.rs`：覆盖通配优先级、重复 upsert、删内置被拒、非法单价被拒。
6. 证据落盘：`cargo test --test pricing_test -- --nocapture` 日志 + 一次 `get_model_prices` 的 JSON 输出到 `docs/v1.4/evidence/TASK-002/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 精确匹配优先于通配 | 5/5 用例通过（精确/长通配/短通配/无命中/user 覆盖） | `evidence/TASK-002/pricing-test.log` | 【单测】 |
| 2 | 同一 pattern 重复设置不新增行 | 行数 1（设置 3 次后仍为 1） | 测试打印 `COUNT(*)` | 【单测】 |
| 3 | 删除内置行被拒且行数不变 | 返回 false，行数差 0 | 测试断言 + 错误码 `PRICE_BUILTIN_IMMUTABLE` | 【单测】 |
| 4 | 负数/NaN 单价被拒 | 3 种非法输入 3/3 返回错误 | 测试用例表 | 【单测】 |
| 5 | 内置播种幂等 | 二次播种后 builtin 行数不变（差 0） | 测试输出两次计数 | 【单测】 |
| 6 | 4 个 command 已注册且可从 GUI 调用 | 4/4 存在于 `invoke` 白名单 | `evidence/TASK-002/commands.txt`（注册项 grep 结果） | 【检查】 |
| 7 | core 全量测试无回归 | 退出码 0，0 FAIL | `evidence/TASK-002/cargo-test.log` | 【脚本】 |
