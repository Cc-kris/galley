# TASK-006 右栏工作区外壳与四分区标签

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-006 | P0 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无 |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/layout/RightRail.tsx`（新建：外壳容器）
  2. `gui/src/components/layout/RightRailTabs.tsx`（新建：四分区标签）
  3. `gui/src/components/layout/ConversationShell.tsx`（若不存在则改会话页布局文件，把右栏插进两栏结构）
  4. `gui/src/lib/right-rail-prefs.ts`（新建：开合/宽度/当前分区持久化）+ 同名 `.test.ts`
  5. `gui/src/components/layout/RightRail.test.tsx`（新建）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. 证据目录：`docs/v1.4/evidence/TASK-006/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`、`pnpm lint`；布局用 React Testing Library 渲染断言 DOM 与 class。
- **一句话任务**：在会话页右侧加一个可收起的右栏外壳，内含「成本 / 工作区 / 任务 / 会话」四个分区标签，开合与宽度、停留分区都能记住。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 2 条「右侧工作区要弄回来」；方案 §3.2.1。
> "右侧工作区要弄回来"

## 1.2 页面结构
1. 会话页从左到右：对话列（自适应宽度）+ 分隔条（4px，可拖拽）+ 右栏（默认 360px，可拖到 280~640px）。
2. 右栏顶部一行：四个标签（`成本` `工作区` `任务` `会话`），右侧一个收起按钮（`CaretRight` 图标）。
3. 右栏收起时对话列占满；对话顶部靠右出现一个展开按钮（`SidebarSimple` 图标，与现有会话操作按钮同尺寸 28px）。
4. 标签内容区独立滚动，滚动条沿用现有全局样式，不加自定义滚动条。

## 1.3 业务逻辑
1. 持久化键：`rightRail.open`（bool，默认 false）、`rightRail.width`（number，默认 360，clamp 280~640）、`rightRail.tab`（`cost|workspace|task|session`，默认 `cost`）。
2. 拖拽分隔条：按下记起点，移动按 4px 步进更新宽度（DOM 直接改 style，松手落库一次），双击恢复 360。
3. 窄屏（容器宽度 < 768px）：右栏转为右侧抽屉（覆盖式，宽 88%），点遮罩关闭；此时标签行变为顶部一行可横滑。
4. 分区切换不卸载其它分区的数据请求：切换即渲染，但已加载数据缓存 30 秒（避免来回切换重复请求）。
5. 键盘：`⌘/Ctrl+\` 切换收起/展开；标签用 `←`/`→` 在四标签间移动（roving tabindex）。

## 1.4 文案（逐字）
- 标签：`成本` `工作区` `任务` `会话` / `Cost` `Workspace` `Task` `Session`
- 收起按钮 tooltip：`收起右栏` / `Collapse panel`；展开按钮：`展开右栏` / `Expand panel`
- 窄屏遮罩无文案。

## 1.5 边界与异常
- 宽度越界（用户手动改本地存储 2000）：读取时 clamp 到 640，不崩溃。
- 本地存储损坏（非 JSON）：回落默认值，清掉坏键。
- 窗口极窄（<520px）：右栏不可展开，展开按钮置灰 + tooltip「窗口太窄，先放大窗口」。

## 1.6 禁止事项
- 禁止新建独立 CSS 文件；禁用非 token 颜色。
- 禁止把右栏做成浮层卡片/弹窗（必须是布局一部分，可拖拽宽度）。
- 禁止在右栏内再嵌一个标题大栏（沿用 `text-[11px] uppercase tracking-[0.06em] text-ink-muted` 的小标题风格）。

# 第二部分：任务细项
1. 写 `right-rail-prefs.ts`：读取/写入/clamp 三个纯函数 + 单测 4 条（默认值、越界、坏 JSON、写入后读回一致）。
2. 写 `RightRailTabs.tsx`：四标签 + 选中态 + 键盘左右切换；做完标志：单测断言 `aria-selected` 与 roving tabindex。
3. 写 `RightRail.tsx`：容器 + 分隔条拖拽 + 收起/展开；做完标志：拖拽后宽度变化、双击复位 360。
4. 接入会话页布局；做完标志：`pnpm dev` 后左对话右右栏同屏，收起后对话占满。
5. 窄屏抽屉分支：用 `window.matchMedia` 或容器 ResizeObserver 判定；做完标志：把窗口缩到 700px 出现抽屉。
6. gui 单测：渲染四标签、点击切换、收起后展开按钮出现、窄屏下展开按钮置灰。
7. 证据落盘：单测日志 + 两张 DOM 快照（宽屏/窄屏）到 `docs/v1.4/evidence/TASK-006/`。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 四标签渲染齐全 | 4/4 标签文本命中 | `evidence/TASK-006/rail-test.log` | 【单测】 |
| 2 | 点击标签切换选中态 | 4 次点击 4/4 `aria-selected=true` 唯一 | 单测断言 | 【单测】 |
| 3 | 收起后对话列占满且展开按钮出现 | 2/2 DOM 断言 | 单测断言 | 【单测】 |
| 4 | 宽度 clamp 到 280~640 | 3/3 越界输入被夹紧 | `evidence/TASK-006/prefs-test.log` | 【单测】 |
| 5 | 坏 JSON 回落默认值 | 1/1 用例，无异常抛出 | 单测断言 | 【单测】 |
| 6 | 窄屏抽屉分支生效 | 容器 700px 时出现遮罩节点（1/1） | `evidence/TASK-006/narrow-dom.html` | 【检查】 |
| 7 | 新增文件无硬编码颜色/内联样式 | 命中 0 处 | `evidence/TASK-006/style-grep.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-006/typecheck.log` | 【检查】 |
