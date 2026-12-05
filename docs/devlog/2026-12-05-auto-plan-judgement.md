# 让 Galley 自己判断是否进入计划模式（2026-12-05）

## 需求
用户不再想手动选模式或必须说出"计划"二字：当一条请求本身就跨多个步骤时，
Galley 应当自己判断并先给计划，而不是盲目开跑；同时不能把每条闲聊都变成计划。

## 实现
- `gui/src/lib/plan-intent.ts`：新增 `detectWorthPlanning(text)`，打分制判定
  - 明显噪声直接 0 分：<24 字符的短句、>800 字符的长文（粘贴的日志/提示词）、
    含 ``` 代码块、含 ≥2 个 markdown 标题（认作粘贴的文档）
  - 正向信号：多步骤连词（然后/接着/再/并且/同时…）、动作动词（改/加/删/重构/
    迁移/补测试/统一/重做…）、作用域词（整个/全站/所有/流程/模块…）、
    规模词（从…改成…、重构、迁移、上线…）
  - 阈值取高分档，实测 80 条真实用户消息中仅 2 条命中，且都是真多步任务，噪声 0
- `gui/src/stores/prefs.ts`：新增 `autoPlanEnabled`（默认 true）+ `setAutoPlanEnabled`
- `gui/src/lib/slash-actions.ts`：新增 `openAutoPlan` handler；`autoPlanEnabled` 关闭时跳过判定
- `gui/src/App.tsx`：`openPlanCard(goal, decidedByApp)` 统一两条入口（用户显式 /plan、
  应用自动判定）；自动判定时额外 toast「已为你先做计划」说明来由，计划卡片本身可 × 退出
- 设置页：`Settings.tsx` → `SettingsHost.tsx` / `SettingsGeneral.tsx` 透传 + 「自动计划」开关
- i18n zh/en：`autoPlanTitle` / `autoPlanMessage` / `settings.general.autoPlan*`

## 验证
- `tsc --noEmit`：0 错
- `npx vitest run src/lib/plan-intent.test.ts src/lib/slash-actions.test.ts`：45 条全过
- 全量 vitest：1166 条全过（本功能提交前的基线）
- `node scripts/check-i18n-keys.mjs`：zh/en 各 1687 key，0 错
- `pnpm --dir gui build` → `assets/index-Z2WmwIIZ.js`
- `pnpm --dir gui tauri build --bundles app` → `core/target/release/bundle/macos/Galley.app`
  二进制内嵌前端资源名已是 `index-Z2WmwIIZ.js`（旧包是 `index-DqvnnDrQ.js`）

## 关键坑（务必记住）
- **直接 `cargo build --release --bin galley-core` 不会嵌入前端**：`generate_context!()`
  在前端资源未变时不重新 codegen，产物里搜不到任何 `assets/index-*.js`。
  必须走 `pnpm --dir gui tauri build --bundles app`（会先跑 beforeBuildCommand 再 codegen）。
- 判断产物是否含新 UI：`strings -a <bin> | grep -o 'index-[A-Za-z0-9_-]*\.js'`，
  与 `gui/dist/assets/index-*.js` 对得上才算成功。
- 替换 `Galley-v14-check.app/Contents/MacOS/galley-core.real` 后必须
  `codesign --force --deep -s - <app>`，否则启动报 sealed resource missing。
- 该包 `galley-core` 是 C 启动器（`_NSGetExecutablePath` + `execv` 到 `galley-core.real`），
  改完要整体重启 app，不能只换文件。

## 用真实语料校准（第二轮）
把本机 194 条真实用户消息跑一遍判定器，暴露两类误判，已修（commit eaf43adc）：
- 纯 bug 报告（"你用本机的 X 试试就知道了，直接报错…"）里有动作词和"同时"，
  会被判成多步任务。新增 `BUG_REPORT` 词表 + 仅在 `connectors/listItems/scopes`
  全为 0 时否决——纯报障直接交给 agent，一处修复本来就不是计划。
- 粘贴的工具清单（"- canvas_get_state {}：读当前画布"）能凑够列表分。
  列表分改成 `listItems >= 2 && verbs >= 1` 才给分。
校准后：194 条命中 4 条，全部是真多步任务（发版+改代码、批量文档+e2e、派 4 个 worker）。

## 验收实例
- 包：`/Users/mac/Applications/Galley-v14-check.app`（隔离 HOME=/Users/mac/Galley-v14-preview/home）
- 旧二进制备份：`Contents/MacOS/galley-core.real.bak-1205-1645`（本轮装的是 `index-boo7-A72.js`）
- 正式 `/Applications/Galley.app` 全程未改动
