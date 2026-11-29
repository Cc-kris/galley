# TASK-018 P2P 派活、结果回传与设置页 P2P 分区

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-018 | P0 | 功能卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-017 **未实现**（连接与节点存储） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/p2p/dispatch.rs`（新建：跨机器派活与结果回传）
  2. `core/src/p2p/mod.rs`（追加命令注册）
  3. `gui/src/components/screens/settings/P2PSection.tsx`（新建：设置页分区）
  4. `gui/src/components/screens/settings/P2PSection.test.tsx`（新建）
  5. `gui/src/components/screens/settings/Settings.tsx`（挂载分区入口）
  6. `gui/src/lib/i18n.tsx`（新增文案键）
  7. `core/tests/p2p_dispatch_test.rs`（新建）
  8. 证据目录：`docs/v1.4/evidence/TASK-018/`
- **环境与测试**：`cd core && cargo test p2p_dispatch`、`cd gui && pnpm test`、`pnpm typecheck`；双进程回环派一条任务即可完成联调。
- **一句话任务**：把一条任务发给选中节点执行并把结果带回来，同时在设置页提供「节点列表 + 配对码 + 派活记录」界面。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 4 条；功能清单 E 段。
> "p2p_ws_client.py（跨机器组网，多台电脑的 agent 互相派活）——也要加回来"

## 1.2 页面结构（设置页 · 其他 → 或独立「设备互联」分区）
1. 分区标题：`设备互联`；说明一行：`同一网络下的 Galley 可以互相派活。`
2. 三块内容（纵向堆叠，块间距 24px，块内 12px）：
   - 「本机」块：显示名（可编辑，输入框 + 保存文字按钮）、device_id（等宽小字，点击复制）、状态（`未启动` / `监听中 :47800`）。
   - 「配对」块：`生成配对码` 按钮 → 显示 8 位码（等宽、字距放大、`text-[20px]`）+ 剩余有效期倒计时；下方一行输入框「对方配对码」+ `连接` 按钮。
   - 「节点」块：列表行 = 显示名 + 最近在线 + 状态点（on/offline）+ 右侧 `派活` `断开` 文字按钮；空态一行「还没有连接其它设备。」
3. 「派活」打开小对话框：任务描述多行输入 + `发送`；发送后节点行下方出现进度条与结果展开区（结果文本等宽、可复制）。

## 1.3 业务逻辑
1. `dispatch` 命令：`p2p_dispatch({deviceId, task, modeId?})` → 对端收到后在其本机会话里执行（默认新建一次性会话，不污染用户主会话），流式回传进度与最终文本。
2. 结果回传：`p2p_dispatch_progress` 事件（GUI 订阅），`p2p_dispatch_result` 收尾；失败含 `error` 短码。
3. 安全：只接受 `trusted=1` 的节点派活；派活前对端二次确认（首次连接时在 GUI 弹「允许派活」勾选，写入对端 trusted）；单条任务超时 600s。
4. 记录：派活记录只存内存（最近 50 条），不落库（避免任务内容落盘）。
5. 断开：`断开` 调 TASK-017 的 `p2p_forget`；派活中断时对端任务继续跑完但结果丢弃（提示「已断开，结果未回传」）。

## 1.4 文案（逐字）
- 分区标题 `设备互联` / `Device mesh`；说明 `同一网络下的 Galley 可以互相派活。` / `Galley instances on the same network can dispatch tasks to each other.`
- `本机` / `This device`；`配对` / `Pair`；`节点` / `Peers`；`生成配对码` / `Generate code`；`对方配对码` / `Pairing code`；`连接` / `Connect`；`派活` / `Dispatch`；`断开` / `Disconnect`
- 空态 `还没有连接其它设备。` / `No peers connected yet.`
- 超时 `任务超时（10 分钟）。` / `Task timed out (10 min).`；断开 `已断开，结果未回传。` / `Disconnected; result discarded.`

## 1.5 边界与异常
- 对端 offline：`派活` 置灰 + tooltip「对方不在线」。
- 未批准派活的对端发来任务：直接拒绝并回 `P2P_NOT_TRUSTED`，GUI 显示一行提示。
- 结果长度 > 100KB：截断显示，提供「完整内容已存到会话」的说明（写入对端会话，本地不存）。
- 配对码倒计时归零：码变灰、按钮变 `重新生成`。

## 1.6 禁止事项
- 禁止把任务内容与结果写入本地数据库。
- 禁止对 untrusted 节点静默执行。
- 禁止自绘开关/按钮（复用 `components/ui/*`），禁止新增颜色 token。

# 第二部分：任务细项
1. 写 `dispatch.rs`：任务下发、进度事件、结果收尾、超时与拒绝分支；做完标志：单测 6 条绿。
2. 命令注册 `p2p_dispatch`、`p2p_dispatch_cancel`；做完标志：白名单 +2。
3. 写 `P2PSection.tsx`：三块布局 + 列表 + 派活对话框；做完标志：单测渲染与空态 4 条绿。
4. 接事件订阅（进度/结果）到分区局部状态；做完标志：单测模拟事件流断言进度条百分比与结果文本。
5. 挂载到 `Settings.tsx` 侧栏（新增一项，图标复用现有 Phosphor 图标集）；做完标志：设置页可点开该分区。
6. 证据落盘：core/gui 测试日志 + 双进程派活录屏替代物（事件日志文本）。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 派活成功回传结果 | 1/1 用例结果文本非空 | `evidence/TASK-018/dispatch-test.log` | 【单测】 |
| 2 | untrusted 节点被拒 | 1/1 返回 `P2P_NOT_TRUSTED` | 单测断言 | 【单测】 |
| 3 | 600s 超时触发 | 1/1 用例（时钟注入） | 单测断言 | 【单测】 |
| 4 | 派活记录上限 50 | 发 60 条后长度 50 | 单测断言 | 【单测】 |
| 5 | 分区渲染三块 + 空态 | 4/4 用例 | `evidence/TASK-018/p2p-section-test.log` | 【单测】 |
| 6 | 进度事件驱动进度条 | 3 次事件后宽度 75% | 单测断言 DOM 样式值 | 【单测】 |
| 7 | 对端 offline 时派活置灰 | 1/1 `aria-disabled` | 单测断言 | 【单测】 |
| 8 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-018/style-grep.txt` | 【脚本】 |
| 9 | 双进程端到端派活成功 | 1 次回环验证，结果含预期字符串 | `evidence/TASK-018/e2e.log` | 【联调】TASK-017 |
