# TASK-009 验收证据：斜杠命令注册表与输入补全菜单

## 自动化执行

```
cd gui
pnpm exec vitest run src/lib/slash-commands.test.ts \
  src/components/conversation/ComposerSlashMenu.test.tsx
pnpm exec tsc --noEmit
pnpm exec eslint src/lib/slash-commands.ts src/components/conversation/ComposerSlashMenu.tsx \
  src/components/conversation/Composer.tsx src/i18n/locales
```

- 单测日志：`slash-test.log`（28 用例，0 失败）
- 类型检查：`typecheck.log`（`EXIT=0`）
- 样式/硬编码检查：`style-grep.txt`（新代码 0 处中文硬编码、0 处裸色值）
- 菜单 DOM 快照：`dom-snapshot.html`（8 条命令 + 分组标题 + 描述）

## 逐条对应

| # | 验收项 | 用例 | 结论 |
|---|--------|------|------|
| 1 | 6 种匹配场景 | `filterCommands` describe 下 6 条 it | 6/6 |
| 2 | 首批 8 条命令齐全 | "registers the first batch of eight commands" 断言 name 集合 | 8/8 |
| 3 | 方向键移动 + 回车填充 | `menuKeyAction` 移动/环绕 + 菜单 `keyboard walk` 断言 `onFill` 入参 | 3/3 |
| 4 | 输入 `/` 弹出、`/con` 过滤、Esc 关闭 | `shouldShowSlashMenu` + `menuKeyAction("Escape")` | 3/3 |
| 5 | 中文输入法组合中不弹、回车不被抢 | `shouldShowSlashMenu` 组合态 3 条断言 | 3/3 |
| 6 | 无匹配回车原样发送 | 关闭态 `menuKeyAction("Enter", 0, 0) === null`，回落到 Composer 自身发送分支 | 1/1 |

## 接线说明（Composer.tsx）

- `onChange` 用 `slashTokenAt(value, caret)` 解析光标前 token；`composingRef` 记录 IME 组合态
- `onKeyDown` 在菜单打开时先消费方向键/Esc/Enter/Tab，返回 `null` 时沿用原有发送与换行逻辑
- Enter 在菜单打开时只回填命令名 + 空格，不发消息；菜单关闭时仍是原样发送
- 浮层挂在 composer 根节点内、textarea 之上，`onMouseDown` 回填以保住光标
