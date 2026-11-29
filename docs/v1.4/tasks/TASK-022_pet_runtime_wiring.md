# TASK-022 宠物渲染接线、皮肤、行为与会话菜单联动

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-022 | P1 | 功能卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-021 **未实现**（开关与偏好） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `runner/pet_runtime.py`（新建：宠物窗口进程，复用原宠物脚本的绘制与行为，不改其内部逻辑）
  2. `runner/ipc.py`（新增宠物相关 IPC 消息类型：启动/停止/改配置/事件上报）
  3. `core/src/pet.rs`（新建：IPC 桥与状态）
  4. `core/src/api.rs`、`core/src/commands/pet.rs`（新建）、`core/src/commands/mod.rs`
  5. `gui/src/components/conversation/PetBuddy.tsx`（新建：会话内宠物位）+ `.test.tsx`
  6. `gui/src/lib/pet-bridge.ts`（新建：GUI ↔ core 的宠物命令封装）+ `.test.ts`
  7. `gui/src/lib/i18n.tsx`（新增文案键）
  8. 证据目录：`docs/v1.4/evidence/TASK-022/`
- **环境与测试**：`cd core && cargo test pet`、`cd gui && pnpm test`；宠物窗口为独立进程，联调用「启动 → 截图替代物（进程存活 + 窗口标题枚举）→ 停止」验证。
- **一句话任务**：把宠物真正跑起来——设置里打开就出现窗口、按偏好换位置体型皮肤；会话里的小宠物能被点开菜单快速开关与切皮肤。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 6 条；功能清单 G 段第 3-9 条。
> "桌面宠物，我没看到哪里有开关，如果这个桌面宠物存在，把设置项加到设置里面"

## 1.2 页面结构
1. 桌面宠物窗口：无边框、透明背景、置顶、可拖动；默认 96×96（中），小 64、大 128；位置按偏好（右下/左下/跟随鼠标，跟随模式距光标 24px 并做 120ms 平滑）。
2. 会话内宠物位（`PetBuddy`）：位于消息列表右下角浮层（不遮挡输入框，距底 16px、距右 16px），尺寸 48×48；只有 `pet.inChat` 为真时渲染。
3. 点宠物（桌面或会话内）：弹出小菜单（同样式 `Popover`），三项：`和小家伙聊聊`、`换个皮肤`、`隐藏宠物`；点「隐藏宠物」等价于把 `pet.enabled` 置否（会话内则置 `pet.inChat`）。
4. 点「和小家伙聊聊」：往当前会话输入框填入一句开场（`陪我聊两句？`）并聚焦，不自动发送。

## 1.3 业务逻辑
1. `runner/pet_runtime.py`：读偏好（由 core 通过 IPC 下发）→ 创建窗口 → 运行原宠物行为循环（原脚本的行为函数保持原样调用，不改写其内部）；接收 IPC 指令 `set_config`（热更新体型/位置/皮肤，不重启进程）。
2. IPC 消息：`pet_start`、`pet_stop`、`pet_set_config`、`pet_event`（宠物内部事件上报：`clicked`、`closed`、`error`）。
3. `core/src/pet.rs`：持有进程句柄与状态（`stopped` / `starting` / `running` / `error`），命令 `pet_start`、`pet_stop`、`pet_set_config`、`pet_status`；进程异常退出时状态置 `error` 并广播事件（不自动重启，避免崩溃循环）。
4. GUI `pet-bridge.ts`：订阅 `pet_status`，暴露 `usePetStatus()`；`PetBuddy` 与 `PetSection` 共用。
5. 皮肤：`default`、`retro-pixel` 两套资源目录（`runner/pet_assets/{skin}/`），切换只换资源路径，不重启。
6. 会话内点击菜单的「隐藏宠物」：只改 `pet.inChat`，桌面窗口继续显示（语义分离，避免用户以为关了整个宠物）。

## 1.4 文案（逐字）
- 菜单项：`和小家伙聊聊` / `Chat with it`、`换个皮肤` / `Change skin`、`隐藏宠物` / `Hide pet`
- 开启填充语：`陪我聊两句？` / `Keep me company?`
- 状态错误提示（设置分区内）：`宠物进程启动失败。` / `The pet process failed to start.`
- 关闭确认（桌面窗口右键退出时）：无确认，直接关（可在设置里再开）

## 1.5 边界与异常
- 启动失败（缺资源/权限）：状态 `error` + 设置分区显示错误行；不重试超过 1 次。
- 用户在系统里关掉宠物窗口：上报 `closed` → 状态 `stopped` → `pet.enabled` 置否（避免设置显示开着但看不见）。
- 多显示器：位置按主屏右下计算；屏幕尺寸变化时重新 clamp（不跑到屏幕外）。
- 会话切换：`PetBuddy` 不变（会话内宠物是全局浮层，不随会话重建）。

## 1.6 禁止事项
- 禁止改写原宠物脚本的行为/绘制核心（只做窗口托管与配置注入）。
- 禁止宠物窗口抢焦点（`focusable=false`）。
- 禁止在 GUI 里直接创建窗口（必须经 IPC 到 runner 进程）。

# 第二部分：任务细项
1. 写 `pet_runtime.py`：窗口创建、配置注入、原行为调用、事件上报；做完标志：`python3 -m runner.pet_runtime --dry-run` 能打印配置并退出 0。
2. 扩 `runner/ipc.py` 四类消息 + `core/src/pet.rs` 状态机；做完标志：cargo 单测 5 条绿（start/stop/set_config/异常退出/重复 start）。
3. 命令注册 `pet_*` 四个；做完标志：白名单 +4。
4. 写 `pet-bridge.ts` + `usePetStatus`；做完标志：单测 3 条绿（初始态/事件更新/降级）。
5. 写 `PetBuddy.tsx`：浮层 + 菜单三动作；做完标志：单测 4 条绿（不渲染条件/菜单项/填充语/隐藏只改 inChat）。
6. 联调：设置开关 → 进程起 → 进程标题可见；改体型 → 进程不重启但尺寸变化（日志断言 `set_config` 被调用、pid 不变）。
7. 证据落盘：cargo/gui 测试日志 + 进程存活与窗口标题枚举输出。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 状态机五态迁移正确 | 5/5 用例 | `evidence/TASK-022/pet-test.log` | 【单测】 |
| 2 | 改配置不重启进程（pid 不变） | 1/1 | `evidence/TASK-022/set-config.log` | 【单测】 |
| 3 | 异常退出置 error 且不自动重启 | 1/1（重启次数 0） | 单测断言 | 【单测】 |
| 4 | `PetBuddy` 渲染条件正确 | 2/2（inChat 真/假） | `evidence/TASK-022/buddy-test.log` | 【单测】 |
| 5 | 隐藏只改 inChat 不动 enabled | 1/1 | 单测断言两键值 | 【单测】 |
| 6 | 窗口不抢焦点 | 1/1（`focusable=false`） | `evidence/TASK-022/window-info.txt` | 【检查】 |
| 7 | 真实启动可被系统枚举到窗口 | 1/1 标题命中 | `evidence/TASK-022/window-enum.log` | 【联调】TASK-021 |
| 8 | `cargo test` 与 `pnpm test` 无回归 | 退出码均 0 | `evidence/TASK-022/all-tests.log` | 【脚本】 |
