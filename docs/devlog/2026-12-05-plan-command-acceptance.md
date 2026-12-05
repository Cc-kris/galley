# /plan 命令修复验收（2026-12-05）

## 根因
- 菜单里计划模式的 GA 命令真名是 `ultraplan`，`/plan` 不是命令 → 被当普通消息发给模型，模型直接开工，不进计划模式。
- 隔离实例 DB 证据：用户输入的 `/plan 把登录流程…` 原样落库为普通 user 消息。

## 改动（commit bb198ebe, 分支 feature/ga-parity）
- `gui/src/lib/modes.ts`：plan.command = "plan"，新增 aliases: ["ultraplan"]；新增 commandNamesFor / parseModeSlash 支持别名
- `gui/src/lib/slash-commands.ts`：NATIVE_COMMANDS 中命令名改为 plan
- `gui/src/lib/slash-actions.ts`：LOCAL_COMMAND_NAMES 加 "plan"；PLAN_COMMANDS = ["plan","ultraplan"]，两种拼写都本地拦截
- 测试同步：/plan 与 /ultraplan 带目标/不带目标四种情况

## 验证
- tsc --noEmit: 0 错
- 专项 4 个测试文件 72 条全过
- 全量 vitest：129 文件 / 1155 条全过
- vite build → index-DqvnnDrQ.js；tauri build → Galley.app
- 已替换 /Users/mac/Applications/Galley-v14-check.app/Contents/MacOS/galley-core.real，重签名 rc=0，实例 pid 1713

## 关键坑
- `Contents/Resources/managed-ga/code/frontends/desktop/dist` 是 GA 网页前端（GenericAgent），不是 Galley 桌面 UI，别改
- 替换二进制后必须 `codesign --force --deep -s - <app>`，否则 "sealed resource missing"
- 二进制内 JS 是压缩内嵌，明文搜 plan 搜不到，用 index-*.js hash 判断版本
- gaRuntimeReady = prefs.activeRuntimeKind === "managed"，隔离实例已是 managed，菜单不置灰

## 三条入口（都通向计划模式）
1. 输入框左侧 Target 图标 → 选「计划」→ 填目标 → 启用 → 发送
2. 输入框直接打 `/plan 你的目标` 回车（不再漏给模型）
3. 自然语言「帮我做个计划：xxx」/「进入计划模式」→ detectPlanIntent 本地拦截
