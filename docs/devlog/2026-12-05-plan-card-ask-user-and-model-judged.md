# 计划确认进 ask_user 形态 + 模型自判计划（三步）

2026-12-05。JC 指定三步：①给 ask_user 选项加编号和理由行；②把这套接到计划确认上；
③恢复「Galley 自己判断是否进计划模式」——但判定权交给模型，不再用 GUI 正则。

## 提交

- `b94511e2` feat(gui): ①②。计划卡结尾从裸按钮改成「这份计划要现在执行吗？」+
  编号选项（执行=推荐+理由行 / 导出 Markdown+理由行）。理由行不走新字段：
  `candidates` 是 string[] 一路到底（schema/bridge/DB/持久化 tool_calls/回显），
  加 `candidateReasons` 要动全链路+历史迁移且两数组可能失配；改为一个候选自带
  第二行理由，编号与（推荐）标记仅展示层剥离，点击仍发原文，
  `chosenCandidateIndex` 逐字匹配不受影响，旧单行候选 reason=null 原样渲染。
- `1ab94a96` feat(gui): ③前端。删 `detectWorthPlanning` 劫持（正则看不见上下文，
  误一次就劫持一步任务或漏掉真多步）；新增 `parseVolunteeredPlan`（只认 \`\`\`ultraplan
  围栏且 ≥2 行，防模型自用清单误触发）+ `useVolunteeredPlan` effect 扫最新 agent
  回复开计划卡（同卡同 toast，含未开卡/未武装/按会话去重守卫）。用户明说"计划"
  仍走 `detectPlanIntent` → `/plan` 卡。
- `31046b92` feat(core): ③提示词侧。新增 397B `WORKBENCH_PLAN_PROMPT`（多步请求
  先回一个 ultraplan 围栏再停）；仅 workbench 注入（IM 无计划卡，围栏会裸露成聊天
  文本），且跟随 `auto_plan_enabled` pref 在 spawn 时读取（关了就不许模型自荐计划）。
  `prompt_hash` 与字节预算按最坏情况（开）计算，避免开关拨动导致 runner 缓存 key 漂移。

## 预算

静态区 Windows 变体 6855B 只剩 18B 余量，按 prompt-composition.md 预算规则在同一
diff 抬到 7254B，理由已记入该文档 Clause Ledger（Settings › General 开关；条款刻意
写成短形态，细节由计划行数承担）。

## 验证

- `npx tsc --noEmit` 0 错；vitest 1175 全过
- `cargo check --tests` 干净（仅遗留 `auth_failed` 未用警告，非本次引入）
- `cargo test --lib managed_prompt` 20/20（含新 `planning_rule_is_workbench_only_and_opt_out`、
  预算测试、hash 覆盖最坏情况测试）

## 坑

- 仓库根目录没有 Cargo.toml，cargo 命令必须 `cd core/`。
- 用 python 量 Rust `concat!`/宏拼的 raw string 长度会被骗（源码字节 ≠ 运行时字节，
  平台变体还按 cfg 过滤）；预算真值以 cargo test 报错里的实测字数为准。
