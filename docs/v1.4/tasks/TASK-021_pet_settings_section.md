# TASK-021 设置页「桌面宠物」分区与总开关

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-021 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无（当前仓库无宠物相关代码，`rg -i pet` 命中 0 文件） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/screens/settings/pet/PetSection.tsx`（新建）
  2. `gui/src/components/screens/settings/pet/PetSection.test.tsx`（新建）
  3. `gui/src/components/screens/settings/pet/pet-prefs.ts`（新建：偏好读写纯函数 + 默认值）
  4. `gui/src/components/screens/settings/pet/pet-prefs.test.ts`（新建）
  5. `gui/src/components/screens/settings/Settings.tsx`（挂载分区）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-021/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`、`pnpm lint`。
- **一句话任务**：设置里新增「桌面宠物」分区，带一个总开关和三个选项（体型、位置、是否在会话里出现），开关状态持久化，默认关闭。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 6 条；功能清单 G 段第 1-2 条。
> "桌面宠物，我没看到哪里有开关，如果这个桌面宠物存在，把设置项加到设置里面"

## 1.2 页面结构
1. 设置侧栏新增一项：`桌面宠物`（图标沿用现有图标集里的小动物类图标；若无则用 `Cat`）。
2. 分区内容：
   - 首行 `Switch` + 标签 `显示桌面宠物`，右侧副说明 `关闭后不加载宠物窗口，也不出现在会话里。`
   - 其下四项（仅在开关打开时可编辑，关闭时整组置灰）：
     - `体型`：`SegmentedControl`（`小` / `中` / `大`）。
     - `显示位置`：`SegmentedControl`（`右下` / `左下` / `跟随鼠标`）。
     - `在会话里出现`：`Switch`（关闭则只在桌面，不进会话）。
     - `皮肤`：下拉（首版两个选项：`默认` / `复古像素`）。
   - 底部一行小字：`宠物能力来自原宠物脚本，本版本只做接线与开关。`

## 1.3 业务逻辑
1. 偏好键：`pet.enabled`（默认 `false`）、`pet.size`（`medium`）、`pet.anchor`（`bottom-right`）、`pet.inChat`（`true`）、`pet.skin`（`default`）。
2. 持久化：写现有 prefs 存储（不走新增数据库表）；`pet-prefs.ts` 提供 `readPetPrefs(raw)` / `writePetPrefs(prefs)` 纯函数，含默认值与非法值回落（未知枚举 → 默认值）。
3. 开关行为：打开 → 通过现有 IPC 通道通知 runner 启动宠物窗口（IPC 通道由 TASK-022 提供，本卡只调用一个注入的函数 `onEnabledChange`，未接线时为空实现并在开发日志打一行提示）。
4. 关闭 → 通知停止；界面不报错即使 IPC 未就绪（降级：显示一行 `宠物进程未就绪，稍后重试。`）。
5. 变更即保存（无独立保存按钮），每次改动写出全量偏好对象。
6. 与设置页其它分区一致：分区标题、说明、控件间距复用 `settings-ui.tsx` 现有布局组件。

## 1.4 文案（逐字）
- 分区名 `桌面宠物` / `Desktop pet`
- 开关 `显示桌面宠物` / `Show desktop pet`；副说明 `关闭后不加载宠物窗口，也不出现在会话里。` / `When off, the pet isn't loaded and doesn't appear in chats.`
- `体型` / `Size`：`小` `中` `大` / `Small` `Medium` `Large`
- `显示位置` / `Position`：`右下` `左下` `跟随鼠标` / `Bottom right` `Bottom left` `Follow cursor`
- `在会话里出现` / `Show in conversations`
- `皮肤` / `Skin`：`默认` `复古像素` / `Default` `Retro pixel`
- 底部小字 `宠物能力来自原宠物脚本，本版本只做接线与开关。` / `Pet behavior comes from the original pet script; this version only wires it up.`
- 降级 `宠物进程未就绪，稍后重试。` / `Pet process not ready; try again shortly.`

## 1.5 边界与异常
- 存储中没有宠物键（老用户）：全用默认值，开关显示关闭。
- 存储值非法（如 `size="huge"`）：回落默认并**不**立即回写（避免抖动），下次用户改动时统一写出。
- 开关快速连点 5 次：只以最后一次状态为准，IPC 调用做 300ms 去抖。
- 分区在窗口宽度 < 720px：`SegmentedControl` 换行显示，不横向滚动。

## 1.6 禁止事项
- 禁止在本卡里实现宠物渲染/动画（渲染归 TASK-022）。
- 禁止新增数据库表存偏好（用现有 prefs）。
- 禁止自绘开关与分段控件（复用 `components/ui/switch`、`components/ui/segmented-control`）。

# 第二部分：任务细项
1. 写 `pet-prefs.ts`：默认值、`readPetPrefs`、`writePetPrefs`、`isPetPrefsEqual`；做完标志：单测 6 条绿（空对象/部分键/非法枚举/布尔字符串/全量写回/相等判断）。
2. 写 `PetSection.tsx`：布局 + 控件 + 置灰联动 + 去抖；做完标志：单测 5 条绿（默认关闭、打开后可编辑、置灰、变更回调、去抖只触发 1 次）。
3. 挂到 `Settings.tsx` 侧栏并接入中英文案；做完标志：设置页可点开、无硬编码中文。
4. 降级分支：`onEnabledChange` 抛错时显示降级小字并不崩；做完标志：单测 1 条。
5. 证据落盘：单测日志 + 开关开/关两态 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 默认开关为关闭 | 1/1 | `evidence/TASK-021/pet-prefs-test.log` | 【单测】 |
| 2 | 非法枚举回落默认 | 4/4 用例 | 单测断言 | 【单测】 |
| 3 | 变更即写出全量偏好 | 1/1（写出行含 5 键） | 单测断言写回对象键数 | 【单测】 |
| 4 | 关闭时四项置灰 | 4/4 `aria-disabled` | `evidence/TASK-021/off-state.html` | 【单测】 |
| 5 | 连点去抖只发 1 次 IPC | 5 次点击 → 1 次调用 | 单测 spy 计数 | 【单测】 |
| 6 | 降级不崩且有提示 | 1/1 用例 | 单测断言提示文本 | 【单测】 |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-021/style-grep.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-021/typecheck.log` | 【检查】 |
