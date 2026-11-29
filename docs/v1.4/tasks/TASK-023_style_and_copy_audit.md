# TASK-023 横切一：样式规范与双语文案落地检查

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-023 | P0 | 检查/工具卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无（工具可先建，供其它卡边做边查） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `scripts/check-ui-style.mjs`（新建：样式红线静态检查）
  2. `scripts/check-i18n-keys.mjs`（新建：文案键齐全与无硬编码中文检查）
  3. `gui/package.json`（新增两条 npm script）
  4. `docs/v1.4/style-audit.md`（新建：检查口径与结果记录）
  5. 证据目录：`docs/v1.4/evidence/TASK-023/`
- **环境与测试**：`node scripts/check-ui-style.mjs`、`node scripts/check-i18n-keys.mjs`；两个脚本必须能在干净仓库上跑出 PASS（本版本新增文件尚未落地时，对既有文件也应为 PASS 或列入白名单并说明原因）。
- **一句话任务**：做出两个可重复跑的检查脚本，把「新增界面必须用 Galley 既有样式与文案键」这条要求变成机器可验证的门禁。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户 2026-11-29 追加需求第 2 条；方案 §3.7。
> "其他涉及页面的，样式请遵循galley的样式"

## 1.2 页面结构
不适用（工具卡；脚本输出为终端文本 + 一份 md 记录）

## 1.3 业务逻辑
1. `check-ui-style.mjs` 扫描 `gui/src/**/*.tsx`，对**本版本新增文件清单**（脚本内置白名单数组，随各卡落地追加）逐条断言：
   - 无 `#rrggbb` / `#rgb` 字面色值（允许 `var(--…)` 与 Tailwind 类）。
   - 无 `rgb(` / `hsl(`。
   - 无 `style={{` 内联样式（例外：`width/height` 由动画库必需时，需在该行加 `// style-allow: <原因>` 注释，脚本统计例外数并要求 ≤ 3）。
   - 无新建 `.css` 文件（检查 `gui/src/**/*.css` 是否出现在新增清单）。
   - `bg-`/`text-`/`border-` 类只使用 design token 前缀（从 `gui/tailwind.config.*` 读取允许的扩展键列表，未在列表中的自定义类名报错）。
2. `check-i18n-keys.mjs`：
   - 从 `gui/src/lib/i18n.tsx` 解析键集合（正则提取，不执行 TS）。
   - 扫描新增 `.tsx` 里所有 `t("…")` / `copy("…")` 调用的键，缺失则报出「文件:行 键名」。
   - 扫描新增 `.tsx` 中的中文字符串字面量（排除 `//` 注释与已验证的 i18n 文件），命中即报错。
3. 两脚本退出码：0 = PASS，1 = 有错误；输出前 20 条错误明细 + 汇总数。
4. `docs/v1.4/style-audit.md` 记录：检查项、允许例外及原因、最近一次运行结果（日期 + 计数）。

## 1.4 文案
- 脚本输出使用英文短句（工具输出不进产品界面）：`OK: 0 errors in N files`、`FAIL: k error(s)`、`  - <file>:<line> <rule>`。

## 1.5 边界与异常
- 文件读取失败：报 `READ_FAIL` 并计入错误，不中断其它文件。
- 新增清单里的文件尚不存在（卡未落地）：跳过并输出 `SKIP (not yet created)`，不计错误。
- `i18n.tsx` 解析到 0 个键（格式变更）：直接报错（防止脚本静默失效）。
- Tailwind 配置读取失败：报错并退出，不猜默认键。

## 1.6 禁止事项
- 禁止脚本自动修改源码（只读 + 报告）。
- 禁止把检查写成「只对新文件生效」而对既有文件全量报错（会淹没信号）；既有文件列入 `baseline` 数组并在 md 中说明。
- 禁止在脚本里硬编码具体业务文件名以外的规则豁免（豁免必须写在 md 里）。

# 第二部分：任务细项
1. 写 `check-ui-style.mjs`：读取新增文件清单 → 五条规则 → 汇总输出；做完标志：对 3 个含违规的临时样例文件全部命中（样例放在 `docs/v1.4/evidence/TASK-023/samples/`，跑完删除）。
2. 写 `check-i18n-keys.mjs`：键集合解析 + 调用点校验 + 中文硬编码扫描；做完标志：样例中缺键与硬编码各命中 1 条。
3. 两个脚本加进 `gui/package.json`（`check:style`、`check:copy`）；做完标志：`pnpm check:style` 可跑。
4. 写 `docs/v1.4/style-audit.md`：口径、baseline 清单、例外规则；做完标志：与脚本行为逐条对应（md 中每条规则都能在脚本里找到实现点）。
5. 跑一遍真实仓库并记录结果；做完标志：`evidence/TASK-023/` 下有两次运行日志（PASS 基线）。
6. 证据落盘：两次运行日志 + 样例命中日志。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 样式五条规则均可命中 | 5/5 样例违规被报 | `evidence/TASK-023/style-samples.log` | 【脚本】 |
| 2 | 文案两规则均可命中 | 2/2 样例违规被报 | `evidence/TASK-023/copy-samples.log` | 【脚本】 |
| 3 | 干净仓库跑出 PASS | 退出码 0 | `evidence/TASK-023/pass.log` | 【脚本】 |
| 4 | 脚本不改源码 | 运行前后 `git status` 差 0 | `evidence/TASK-023/git-status.txt` | 【检查】 |
| 5 | npm script 可调用 | 2/2 命令退出码 0 | `evidence/TASK-023/pnpm-run.log` | 【检查】 |
| 6 | md 口径与实现一一对应 | 7/7 规则可在脚本定位 | `evidence/TASK-023/style-audit.md` | 【检查】 |
| 7 | 未落地文件被 SKIP 不报错 | 1/1 | `evidence/TASK-023/skip.log` | 【脚本】 |
