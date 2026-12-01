# 样式与双语文案检查口径（v1.4 / TASK-023）

> 两个脚本把「新增界面必须用 Galley 既有 design token 与文案键」变成机器门禁。
> 只读 + 报告，从不改源码。退出码 0 = PASS，1 = 有错误。

```
node scripts/check-ui-style.mjs      # 或 cd gui && pnpm -s check:style
node scripts/check-i18n-keys.mjs     # 或 cd gui && pnpm -s check:copy
```

常用参数：`--verbose`（打印统计）、`--dir <path>`（扫任意目录，用于自测与样例）、
`--files a.tsx,b.tsx`（临时覆盖扫描清单）。

最近一次运行：2026-12-01，样式 23 文件 0 错误 / 文案 23 文件 0 错误（日志见
`evidence/TASK-023/pass.log`）。

## 1. 规则与实现点对照（7/7）

| # | 规则 | 断言 | 脚本实现点 |
|---|------|------|-----------|
| R1 | 无字面色值 | 不出现 `#rgb` / `#rrggbb` / `#rrggbbaa` | `check-ui-style.mjs` `RULES.R1 = "hex-colour"`，命中即报 `hex-colour` |
| R2 | 无函数色值 | 不出现 `rgb(` / `rgba(` / `hsl(` / `hsla(` | `RULES.R2 = "rgb-hsl"`，命中即报 `rgb-hsl` |
| R3 | 无内联样式 | 不出现 `style={{ … }}`；确需时该行注 `// style-allow: <原因>`，全局例外 ≤ 3 | `RULES.R3 = "inline-style"`，行内 `style-allow` 注释放行，末尾断言例外总数 ≤ 3 |
| R4 | 不新建样式表 | 新增清单里不出现 `.css`（`globals.css` 属 baseline） | `RULES.R4 = "new-css"`，对 `V14_FILES` 做扩展名判定 |
| R5 | 只用 design token | `bg-/text-/border-/ring-/fill-/stroke-/divide-/from-/to-/via-` 的后缀必须是 `@theme` 里声明的键，或结构性类 | `RULES.R5 = "token"`，`STRUCTURAL` 集合 + 从 `GLOBALS_CSS` 解析出的 `--color-*` 允许集 |
| C1 | 文案键存在 | `copy.a.b` 成员链与 `t("a.b")` / `copy("a.b")` 都必须落到已声明的键 | `check-i18n-keys.mjs` `rule: "C1"`（成员链、调用两处） |
| C2 | 无硬编码中文 | 产品代码里不出现中文字符串字面量 | `rule: "C2"`，`CJK` 正则 |
| C3 | 双语对称 | `en.ts` 与 `zh.ts` 键集合完全一致 | `rule: "C3"`，两套展平键集合差集 |

补充：C1 允许「对象节点」与普通 JS 成员后缀（`copy.x.y.replace(…)` 里的 `.replace` 不是文案键）；
C3 在两种模式下都算错误（本仓库当前 en/zh 差集为 0/0，恒 PASS）。

## 2. 与卡面口径的三处有意偏差（均为实现更准，非放宽）

1. **样式 token 的读取源**：卡面写 `gui/tailwind.config.*`，但本仓库是 Tailwind v4 CSS-first，
   没有 `tailwind.config.*`，token 全部声明在 `gui/src/styles/globals.css` 的 `@theme` 块里。
   脚本从该文件解析 `--color-*`；解析到 0 个键会直接 `TOKEN_READ_FAIL` 退出，不猜默认值
   （对应卡面 1.5「配置读取失败就报错」）。
2. **文案键的解析方式**：卡面写「正则提取，不执行 TS」，但正则解析在本仓库会误判
   （同名嵌套键、函数式文案、`WidenCopy` 递归类型）。改为用仓库自带的 `typescript`
   转译 `zh.ts` 后取导出对象的展平键集合，得到 1605 个键、`en/zh` 差集 0。仍不引入运行时依赖。
3. **数据源**：卡面写从 `gui/src/lib/i18n.tsx` 解析，实际真源是 `gui/src/i18n/locales/{zh,en}.ts`，
   `i18n.tsx` 只做 re-export。

## 3. 豁免（写明原因，不藏在脚本里）

| 位置 | 原因 |
|------|------|
| `P2PSection.tsx` 的本地 `COPY` | 该分区自带 `zh` / `en` 两套文案并在组件内按语言选择，属自洽双语，不是漏翻译。脚本判定「同时声明 `zh: {` 与 `en: {`」即豁免 C2 |
| `text-[11px]` 等 arbitrary value | 字号梯度不在 `@theme` 的 `--color-*` 范围；脚本只对**颜色类**做 token 校验，字号任意值仅计入 `--verbose` 的统计（本次 88 处），不报错 |
| `text-left` / `border-b` / `bg-transparent` 等 | 结构性工具类，列入 `STRUCTURAL` 集合，不算自定义色 |
| `gui/src/styles/globals.css`、`i18n.tsx`、两份 locale | 预存文件，列入 `BASELINE`：参与解析但从不被报告 |

`style-allow` 形式的行级例外本次为 0（上限 3）；超出上限脚本直接 FAIL。
