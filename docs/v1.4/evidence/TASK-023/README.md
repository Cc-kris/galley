# TASK-023 证据 — 样式规范与双语文案落地检查

两个只读门禁脚本，把「新增界面必须用 Galley 既有 design token 与文案键」变成可机器验证。

```
node scripts/check-ui-style.mjs      # cd gui && pnpm -s check:style
node scripts/check-i18n-keys.mjs     # cd gui && pnpm -s check:copy
```

## 验收对照（7/7）

| # | 断言 | 量化 | 证据 | 结果 |
|---|------|------|------|------|
| 1 | 样式五条规则均可命中 | 5/5 | `style-samples.log` | PASS：R1 hex / R2 rgb / R3 inline / R4 new-css / R5 token 全部命中 |
| 2 | 文案两规则均可命中 | 2/2 | `copy-samples.log` | PASS：C1 缺键 `copy.slash.noSuchKey`、C2 硬编码 `中文硬编码` |
| 3 | 干净仓库跑出 PASS | 退出码 0 | `pass.log` | PASS：两个脚本各 `OK: 0 errors in 23 files`，负样本各 `FAIL` |
| 4 | 脚本不改源码 | 源码树哈希差 0 | `git-status.txt` | PASS：运行前后 `441e778e…` 一致 |
| 5 | npm script 可调用 | 2/2 退出码 0 | `pnpm-run.log` | PASS：`check:style` / `check:copy` 均 EXIT=0 |
| 6 | md 口径与实现一一对应 | 7/7 | `../../style-audit.md` | PASS：R1~R5 对应 `RULES.R1~R5`，C1/C2 对应 `rule: "C1"/"C2"` |
| 7 | 未落地文件被 SKIP 不报错 | 1/1 | `skip.log` | PASS：`SKIP (not yet created)` + `0 errors in 1 files (1 skipped)` |

## 文件清单

- `pass.log` — 真实仓库基线 PASS + 负样本 FAIL（同一次运行）
- `style-samples.log` / `copy-samples.log` — 五条样式规则与两条文案规则的命中明细
- `git-status.txt` — 运行前后源码树哈希对比（证明只读）
- `pnpm-run.log` — 两个 npm script 的退出码
- `skip.log` — 未落地文件跳过而不报错
- `samples/style/Bad.tsx`、`samples/style/bad.css`、`samples/copy/Bad.tsx` — 负样本（保留以便复跑，非产品代码）

## 与卡面的三处有意偏差

见 `docs/v1.4/style-audit.md` §2：token 读 `globals.css` 的 `@theme`（本仓库无 `tailwind.config.*`）；
文案键用仓库自带 `typescript` 转译取键（正则会误判嵌套/函数式文案）；真源是
`gui/src/i18n/locales/{zh,en}.ts` 而非 `i18n.tsx`。
