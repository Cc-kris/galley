# TASK-011 端到端证据：`/review` 从真实缺陷到卡片

## 链路与实测结果

工具输出 → `parseReviewPayload` → `ReviewCard` 渲染，三段都跑真数据，无手写假结果。

### 1. 真实缺陷来源（不是编的 findings）

拿一个故意写坏的文件交给 `tsc`，取它的真实诊断：

```
$ pnpm exec tsc --noEmit --strict --skipLibCheck --noUnusedLocals \
    --noUncheckedIndexedAccess --types --target es2022 /tmp/t11_e2e/bad.ts
bad.ts(2,7):  error TS6133: 'unusedLocal' is declared but its value is never read.
bad.ts(3,9):  error TS2322: Type 'number' is not assignable to type 'string'.
bad.ts(4,17): error TS2532: Object is possibly 'undefined'.
```

诊断转成审查载荷（`e2e-payload.json`，字段名与 agent 契约一致：`file`/`line`/`severity`/`message`）。

### 2. 经解析层进卡片

同一个 vitest 用例里读载荷 → `parseReviewPayload` → 断言 `problems > 0` → 渲染 → 落 HTML（`e2e-card.html`）：

```
✓ src/components/conversation/__e2e_review_tmp.test.tsx (1 test) 12ms
Tests  1 passed (1)
```

落盘首行自证：`<!-- findings=3 files=1 -->`，卡片头 `审查完成 · 3 个问题 · 1 个文件`，
三条 finding 各带行号按钮（`第 2 行` / `第 3 行` / `第 4 行`），严重度走 `text-brand-strong`。

### 3. 存储往返（真 DB，不是内存假对象）

`core/tests/review_test.rs` 用 sqlx 内存库跑真 SQL：建表 → `start_review` → `finish_review`
写入 5 条 → 读回校验「文件升序、同文件行号升序」→ 二次 `start_review` 得到
`REVIEW_IN_PROGRESS` → `dismiss_review` 折叠但仍保留 findings。6/6 通过。

## 未覆盖的部分（如实说明）

卡片还没有接到真实对话流里：`/review` 的**入口**依赖 TASK-009 的斜杠菜单（本卡前置项，
尚未落地），因此没有「用户敲命令 → 模型真跑审查」的现场录制。存储、解析、渲染三段都
有可复跑证据，接线层留待 TASK-009 完成后补一条现场验证。
