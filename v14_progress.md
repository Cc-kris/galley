# v1.4 实施进展（会话 2026-11-29）

## 已落地代码
- `gui/src/lib/modes.ts`（模式注册表：goal/hive/conductor/morphling/autorun，序列化 + 解析）+ `modes.test.ts` 14 tests PASS
- `gui/src/i18n/locales/{zh,en}.ts`：新增 `composer.mode*` 文案键（menuTitle/entryTooltip/armedPrefix/argLabel/argOptional/argTooLong/arm/disarm + 每个模式 name/desc/argHint）
- `gui/src/components/conversation/ComposerModeMenu.tsx`（261 行，Popover 菜单，Goal 排第一）

## 进行中
- `gui/src/components/conversation/Composer.tsx` 接线：
  1. import 已从 ComposerGoalControls 改成 ComposerModeMenu（**必须**同时保留 ComposerGoalControls 的渲染，否则 goal 预算轮盘丢失 → 计划：armedMode 菜单 + effectiveGoalArmed 时仍渲染 ComposerGoalControls）
  2. 已加 state `armedMode` / `modeArg`
  3. TODO: handleSubmit 分支（armedMode !== goal → serializeModeInvocation → onSubmit(text)）
  4. TODO: 渲染位替换（ComposerModeMenu + 条件 ComposerGoalControls）
  5. TODO: Escape 退出 armedMode

## 物理边界（重要）
- `cd core && cargo check --tests` **失败**：`resource path target/tauri-sidecars/galley-aarch64-apple-darwin doesn't exist`。Rust 侧任何验证前必须先跑 `scripts/prepare-cli-sidecar.sh --profile debug`（会先编译 galley CLI）。
- 文案在 `gui/src/i18n/locales/{zh,en}.ts`，不是 `i18n.tsx`。
- GA 模式真实语法：单可选自由文本参数。

## 下一步
1. 完成 Composer 接线 → `cd gui && pnpm exec tsc --noEmit`
2. 逐卡推进 TASK-001..024（Rust 卡前先建 sidecar）
