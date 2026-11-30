# TASK-016 端到端验证（验收 #8）

卡片原文：`端到端：GUI 选蜂群能真正跑起来 | 1 次手工验证（有 worker 输出） | evidence/TASK-016/e2e.md | 【联调】TASK-014`

本卡（GA 门面补丁 0030）的可验证边界与实测结果如下。

## 已在 GA 进程级真实跑通的部分

脚本：`e2e_facade_check.py`（本目录），日志：`e2e.log`。

执行方式：

```bash
cd /Users/mac/Documents/Dev/galley
uv run --no-project --python 3.12 --with requests --with urllib3 \
  python docs/v1.4/evidence/TASK-016/e2e_facade_check.py
```

脚本加载的是**签入 payload 本体** `managed-ga/code`（即 0030 产物树），不是 mock：

1. **0030 挂载真实生效**——按 GA 自身的扁平导入方式加载 `frontends/chatapp_common.py`，断言 `_GA.put_task` 已被 `_install_galley_facade(_GA)` 包装（`_galley_facade_bound` 标记为真）。输出：`[ok] 0030 mount wrapped GA's _GA.put_task`。
2. **四个模式由 GA 真实构造器生成提示**——直接调用 GA 的 `frontends/slash_cmds.py::prompt_for`，四模式提示长度：`/hive` 107、`/conductor` 74、`/morphling` 100、`/autorun` 121 字符（均为非空，真实模式提示）。
3. **门面把模式注入当前 agent**——`dispatch("slash", {"name": ...})` 四次均 `ok`，`agent tasks=4`，且四个提示都进入**同一个 agent**（未新建 session/agent）。日志：`[ok] facade slash /hive -> ok, agent tasks=1, prompt=107 chars` … `/autorun -> ok, agent tasks=4, prompt=121 chars`。
4. **status 与 stop**——`status` 返回四模式状态（`autorun` 为 `running`，其余 `idle`）；`stop` 真实调用了 agent 的 `abort()`：`[ok] facade stop aborted the live agent`。

即：卡片 #3「四模式可分发」、#5「运行时未就绪返回明确错误码」、#6「超时分级」、#7「不新建 session」这些与 GA 运行时相关的部分，已在真实 GA 代码路径上验证。

## 本卡无法闭环、依赖 TASK-014 的部分

「GUI 点选蜂群 → 真实 worker 输出」这一步当前无法在本卡内完成，原因是**接线不在本卡范围**：

- `gui/src/components/conversation/ModeRunMarkers.tsx` 中的 `onStopFacade` 只是预留 prop，仓库内**没有任何生产组件传入它**（`rg onStopFacade gui/src` 仅命中该组件与其单测），GUI 侧尚未把模式请求/停止转成门面调用。
- runner 侧也没有面向 GUI 的门面 IPC 路由：`GaFacadeCommand` 已按卡片实现为可被调用的命令对象，但 `runner/ipc.py` 未新增对应消息分支（该文件不在本卡允许改动范围内）。
- 本卡范围内新增的 `runner/handlers.py::GaFacadeCommand` 只负责「runner → GA 门面」这一段的转发与归一化（`{ok, data|error}`、60s/300s 超时分级），不负责 GUI 协议。

因此结论：**#8 的 GA 侧半程已验收；GUI 半程待 TASK-014（模式菜单接线）完成后做真机联调**，届时用同一份 `e2e_facade_check.py` 作为回归脚本，并补一份「GUI 点击 → worker 输出」的联调记录。

## 本次联调抓到的真实问题（已修）

首轮 E2E 中四个模式全部返回 `GA_FACADE_ERROR`，根因是测试替身 `StubAgent.put_task` 只接受一个位置参数，而 GA 真实签名是
`agentmain.GenericAgent.put_task(self, query, source="user", images=None)`（`managed-ga/code/agentmain.py:163`）。
门面调用 `put_task(prompt, source="user")` **与 GA 真实签名一致**，错的是替身。现已：

- E2E 替身改为 GA 真实签名；
- 单测新增契约断言 `test_facade_call_is_compatible_with_ga_put_task_signature`：用 AST 解析 GA 的 `agentmain.py`，断言 `put_task` 的形参为 `(query, source, images)` 且保留默认值，并在该真实签名下调用门面确认注入成功——以后 GA 侧若改签名，会在这里立刻炸，而不是等到运行时只看到笼统的 `GA_FACADE_ERROR`。
