# TASK-016 GA facade patch `0030` 与四个 GA 模式转发

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-016 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无（GA 侧补丁与 Galley 主仓解耦，可独立开工） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `managed-ga/code/frontends/galley_facade.py`（新建：GA 侧门面，由补丁注入）
  2. `managed-ga/patches/0030-galley-facade.patch`（新建）
  3. `managed-ga/manifest.json`（登记新文件与 patch）
  4. `runner/handlers.py`（新增一条 facade 转发 handler）
  5. `runner/tests/test_facade_dispatch.py`（新建）
  6. 证据目录：`docs/v1.4/evidence/TASK-016/`
- **环境与测试**：`./scripts/build-managed-ga.sh` 重放补丁 + `node scripts/check-managed-ga-payload.mjs` 校验产物；`cd runner && python3 -m pytest tests/test_facade_dispatch.py`。
- **一句话任务**：在 GA 侧加一个统一门面 `galley_facade.dispatch(action, payload)`，让 Galley 能通过一条通道发起 `/hive`、`/conductor`、`/morphling`、`/autorun` 并拿到状态与结果。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户 2026-11-29 追加需求第 1 条 + 用户需求第 3 条（GA 模式工具）；方案 §3.3.4。
> "把蜂群、hive、conductor等所有的模式，都收到聊天窗口"

Galley 与 GA 是两个进程/两套代码，模式在 GA 侧执行（`slash_cmds.py` 的 `_BUILDERS` 生成 prompt 交给当前会话 agent）。要让聊天窗口的菜单真正生效，必须有一条稳定的调用通道，而不是让 GUI 拼字符串装作执行。

## 1.2 页面结构
不适用（后端接口卡）

## 1.3 业务逻辑
1. `galley_facade.dispatch(action: str, payload: dict) -> dict`：
   - `action="slash"`：`payload={"name":"hive|conductor|morphling|autorun","args":"..."}`；内部调 `slash_cmds` 对应 builder 生成 prompt，注入当前会话（不新建 agent、不新开 session），返回 `{"ok":true,"promptPreview":"前 80 字"}`。
   - `action="stop"`：`payload={"name":...}`；向当前会话发送停止指令，返回 `{"ok":true}`。
   - `action="status"`：返回当前四模式的运行态 `{"name":...,"state":"running|idle"}` 列表。
   - 未识别 action → `{"ok":false,"error":"unsupported action"}`（不抛异常）。
   - 所有异常包成 `{"ok":false,"error":"<短码>"}`，不把 traceback 返回给 GUI。
2. patch 0030 只新增文件 `galley_facade.py` + 一行挂载（在既有 `install()` 处追加，不改其它逻辑），保证 `rebase-managed-ga-patches.sh` 可重放。
3. `runner/handlers.py` 新增 `GaFacadeCommand` handler：入参 `{action, payload}`，出参 `{ok, data|error}`；超时 60s（`/autorun`、`/hive` 允许 300s，按 name 区分）。
4. 运行态回传：facade `status` 由 GUI 每 5 秒轮询（仅在有 armed 模式时），写入会话运行态 store 供 TASK-015 标记使用。

## 1.4 文案
- 错误码到中文的映射（GUI 侧）：`GA_RUNTIME_NOT_READY` → 「GA 运行时还没准备好。」；`GA_TIMEOUT` → 「模式启动超时，请重试。」；`unsupported action` → 「这个模式暂不支持。」

## 1.5 边界与异常
- GA 运行时未启动：handler 返回 `GA_RUNTIME_NOT_READY`，GUI 置灰（TASK-014 已约定）。
- 参数缺失（`name` 为空）：`{"ok":false,"error":"missing name"}`。
- 连续两次启动同一模式：第二次返回 `{"ok":false,"error":"mode already running"}`。
- 补丁重放后文件哈希变化：`check-managed-ga-payload.mjs` 必须仍 PASS（登记 manifest）。

## 1.6 禁止事项
- 禁止在 GA 侧新建 session 或 fork agent。
- 禁止把 GA 内部 traceback 透给 GUI。
- 禁止绕过 manifest 直接改 `managed-ga/code`（补丁栈必须可重放）。

# 第二部分：任务细项
1. 写 `galley_facade.py`：`dispatch` + 四模式白名单 + 异常归一；做完标志：`python3 -c "import galley_facade"` 可导入且单测桩跑通。
2. 生成 `patches/0030-galley-facade.patch`（相对 managed-ga 基线的 unified diff）；做完标志：`build-managed-ga.sh` 重放后文件存在、内容与源一致（逐字节比对）。
3. `manifest.json` 登记新文件；做完标志：`node scripts/check-managed-ga-payload.mjs` 退出码 0。
4. `runner/handlers.py` 加 handler + 超时分级；做完标志：pytest 4 条绿（正常/未就绪/超时/未知 action）。
5. pytest 覆盖：四模式 dispatch 各 1 条、stop/status 各 1 条、未知 action 1 条。
6. 证据落盘：patch 重放日志、payload 校验输出、pytest 日志。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 补丁可重放且产物一致 | 重放后 diff = 0 处差异 | `evidence/TASK-016/replay.log` | 【脚本】 |
| 2 | payload 校验通过 | 退出码 0，0 警告 | `evidence/TASK-016/payload-check.log` | 【脚本】 |
| 3 | 四模式 dispatch 全部返回 ok | 4/4 true | `evidence/TASK-016/pytest.log` | 【单测】 |
| 4 | 未知 action 不抛异常 | 1/1 返回 `ok:false` | pytest 断言 | 【单测】 |
| 5 | 运行时未就绪返回明确错误码 | 1/1 返回 `GA_RUNTIME_NOT_READY` | pytest 断言 | 【单测】 |
| 6 | 超时分级正确 | 2/2（60s / 300s 配置命中） | pytest 断言超时值 | 【单测】 |
| 7 | 不新建 session | 调用前后 session 数差 0 | pytest 断言 | 【单测】 |
| 8 | 端到端：GUI 选蜂群能真正跑起来 | 1 次手工验证（有 worker 输出） | `evidence/TASK-016/e2e.md` | 【联调】TASK-014 |
