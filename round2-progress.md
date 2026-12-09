# Sirius V1.0 第二轮修复进度（2026-10-31）

## 目标
用户否定上一轮「验收不通过」的结论，要求：有问题就修，直到 E2E 全绿再汇报；验收后环境必须干净，不得干扰现有 Galley（0.6.4，PID 54267，库 schema 42/41 行/29 表）。

## 已修 + 已验证
1. **IPC 协议漂移（CI 门禁 check-ipc-protocol-drift 红）**
   - `runner/ipc.py`：`TurnEndEvent` 里 `goalTrace` 声明了两次 → 删除重复的那段（保留带注释的第一段）。
   - `gui/src/types/ipc.ts`：补 `GoalTraceInfo`、`GoalDispatchEnvelope`；`turn_end` 加 `goalTrace?: GoalTraceInfo | null`；`user_message` 加 `goal?: GoalDispatchEnvelope | null`。
   - 验证：`zsh -lc 'node scripts/check-ipc-protocol-drift.mjs'` → `aligned (python: 15 events, 8 commands; rust: 15 events, 8 commands; ts: 15 events, 8 commands)`，EXIT=0。
   - 注意：node 只在登录 shell 的 PATH 里，必须 `zsh -lc`。

2. **16+ 条单测红（品牌改名只做了源码半边，测试仍断言旧文案）**
   改的 11 个测试文件（断言 → 源码真实值）：
   - galleyCreated：`Galley 创建` → `Sirius 创建`；aria `Sirius 创建的消息`
   - cliCreated：`Galley CLI` → `Sirius CLI（\`galley\`）`（CLI 命令名仍是 galley，别改成 sirius）
   - emptyTalk：`跟 Galley 说` → `跟 Sirius 说`
   - memo empty：`值得记住的事，Sirius 会记在这里。` / en `Sirius keeps what's worth remembering here.`
   - backgroundHintTitle：`关闭窗口后 Sirius 会退出`
   - usageLimitBody：`…你给 Sirius 设的上限。`
   - 涉及文件：MessageUser.origin / Conversation / MemoPage / SettingsPhone / phone-view / update-control-view / chatgpt-plan-errors / chatgpt-plan / ChatGptPlanErrorNotice / TodoPanel.click / TodoPanel.memo
   - **不要改**：`Galley Codex credential refresh failed` —— 那是 managed-ga/llmcore.py 上游补丁抛出的内部错误串，GUI 侧 `chatgpt-plan-errors.ts` 靠它匹配，改了会断。

3. **typecheck / lint**：`npx tsc --noEmit` = 0；`npx eslint src --max-warnings 0` = 0。

4. **全量单测**：`pnpm test` → 236 文件 / 2567 用例全过，EXIT=0（默认 5s 超时，与 CI 一致）。

## 关键环境坑（会重复踩）
- **后台任务必须用 python `subprocess.Popen(..., start_new_session=True)`**；`nohup ... &` 和 `setsid` 都会被工具在调用返回时回收，日志文件都不落地。
- 机器 load 常年 25–45（其它项目 go test / playwright / 视频解码在跑，不是我的）。**vitest 默认 5s 超时会被 CPU 饥饿打成假失败**：TodoPanel.memo 在 5s 下 3 条超时，`--testTimeout=60000` 下 11/11 全过。判定真伪必须看超时值，不要直接当回归。
- Playwright 需要 vite 监听 **127.0.0.1**（`--host 127.0.0.1`）；默认只监听 ::1 时 Playwright 的 `http://localhost:1420` 探测失败，会误判端口被占。
- `sed` 处理带 emoji/中文的 vitest 日志会报 `illegal byte sequence`，用 python 读 + 正则去 ANSI。

## 待办
- [ ] Playwright 64 条全绿（进行中，日志 /tmp/pw2.log）
- [ ] 重建 .app（上次清理已删 bundle）→ 修 codesign（adhoc 签名导致 `code has no resources but signature indicates they must be present`）
- [ ] 隔离 HOME 里跑真实安装/启动/升级 E2E（0.6.4 真实库 42 → 55）
- [ ] 更新通道：本机**没有** TAURI_SIGNING_PRIVATE_KEY（无 env、无 keychain 条目），`sirius-update-channel` 分支不存在（404）→ AC-13/26/33 需用户提供凭据或授权推送
- [ ] 清理：我起的 vite / playwright / 临时目录 / 测试产物
