> **ARCHIVED 2026-12-09** — one-off E2E acceptance evidence; the feature shipped and its
> regression now lives in `gui/src/lib/plan-card-from-real-reply.test.tsx`. Not a current rule.

# 计划模式（自动判定 + 聊天框上方计划确认）E2E 验收证据

日期：2026-12-05
验收包：`/Users/mac/Applications/Sirius-v14-check.app`（隔离实例，未动正式 Sirius）
隔离 HOME：`/Users/mac/Sirius-v14-preview/home`
隔离 TMPDIR：`/Users/mac/Sirius-v14-preview/tmp`

## 1. 构建已进包 ✅

| 项目 | 证据 |
| --- | --- |
| 新前端 chunk | `Contents/Resources/.../dist/assets/index-DDNJoJxg.js`（旧包为 `index-boo7-A72.js`） |
| 前端文案 | 含「这份计划要现在执行吗」「导出 Markdown」「推荐」 |
| Rust 二进制 | 含 `## Planning Before Acting` 完整规则段 |

## 2. 提示词真实注入 ✅

`ps eww -p <bridge_pid> > /tmp/bridge_env.txt` 后整文件 grep：

```
Planning Before Acting -> 1
Next-Step Suggestion  -> 1
ultraplan             -> 1
Sirius State          -> 1
```

注入点：`core/src/runner_commands.rs` spawn 时设置
`GALLEY_RUNTIME_PROMPT_TEXT = compose_runtime_prompt_with(version, auto_plan_enabled())`，
prefs 无 `auto_plan_enabled` 行 → 默认 `true`。

> 坑：用正则从 `ps eww` 输出里截 env 值会被嵌套引号/空格截断而误判为 `False`。
> 正确做法：重定向到文件后对整文件 grep。

## 3. 模型自主产出计划 ✅（真实 E2E，无任何人工提示）

会话 `s-mxabw3sr-5irdnqrs`，模型 `gpt-6-astra`，隔离实例内 dispatch。
用户输入（仅一句自然语言，未提"计划模式"）：

> 帮我把仓库的 docs 目录整理一下：把 2026 年的 devlog 按月份归类，补一个索引 README，把过期草稿移到 archive，最后跑一遍链接检查

模型回复（真实落库内容）：

```
<summary>先确认仓库位置与 docs 现状，再按月份归档 devlog、整理过期草稿、补索引并检查链接。</summary>

```ultraplan
- 定位仓库并查看适用说明与 docs 文件布局
- 将 2026 年 devlog 按月份归类
- 将过期草稿移入 archive 并新增 docs 索引 README
- 执行链接检查并汇总结果
```
```

→ 说明「自然语言自动判定进入计划模式」链路在引擎侧已真实生效。

## 4. 上游可用性记录

- `claude-sonnet-5-5`：本轮 E2E 期间返回 **HTTP 503**，会话 `s-mxabelsv-61emdile` 因此失败（非代码问题）
- `gpt-6-astra`：可用，E2E 成功

## 5. 关键操作坑（务必遵守）

### CLI 连哪个实例：靠 `$TMPDIR`，不是 `$HOME`

`socket = $TMPDIR/galley-{uid}.sock`（`core/src/socket_listener/mod.rs::socket_path`，
`cli/src/transport.rs`）。正确隔离调用：

```bash
unset GALLEY_CORE_PID
export HOME=/Users/mac/Sirius-v14-preview/home
export TMPDIR=/Users/mac/Sirius-v14-preview/tmp
/Users/mac/Applications/Sirius-v14-check.app/Contents/MacOS/galley ...
```

漏掉 `TMPDIR` → CLI 连到用户正式实例（core 13712）并把会话写进正式 DB。
**本轮曾误发一次**（会话 `s-mxab6ebe-6hw9a316`，turnCount=0 未执行），
已用 `session archive` 归档清理，正式库数据无损、可逆。

## 6. 前端解析链路（跑真实函数，不是读码）✅

用真实落库的模型回复，在 `gui/` 下用 `tsx` 直接调用 `src/lib/ultraplan.ts` 的
`parseVolunteeredPlan`：

```
REAL_REPLY tasks: 4
[
 "定位仓库并查看适用说明与 docs 文件布局",
 "将 2026 年 devlog 按月份归类",
 "将过期草稿移入 archive 并新增 docs 索引 README",
 "执行链接检查并汇总结果"
]
NEG 0 -> 好的，已帮你整理完 docs 目录，共移
NEG 0 -> docs 下现在有 3 个子目录：dev
NEG 0 -> 需要我先看一下 README 吗？
```

规则（源码 `gui/src/lib/ultraplan.ts`）：
- `parseVolunteeredPlan` 只认 ```` ```ultraplan ```` 围栏（严格），散文里的普通列表不算；
- 单条 bullet 不算计划（提示词要求 3–8 条）；
- 接收端 `gui/src/lib/use-volunteered-plan.ts`：只取最后一个已落定的 agent turn，
  按 `sessionId:messageId` 去重，`enabled` 由 Settings 的「自动计划」开关（pref
  `auto_plan_enabled`，默认 `true`）控制。

## 7. 负样本（不该弹卡）✅

会话 `s-mxac7h8u-7is20102`，同一隔离实例，同一模型（gpt-6-astra），输入仅
「今天几号？」：

- 回复为简短日期说明
- `HAS_FENCE: False` → 不产生计划卡

## 8. 包内前端版本核对 ✅

GUI 资源内嵌在 `Contents/MacOS/galley-core.real`（Tauri 内嵌，非独立 dist 目录）：

```
index-DDNJoJxg   1     ← 本次新构建
index-boo7-A72   0     ← 旧构建，已不在包内
index-CPogBAw0   0
```

## 9. 测试 ✅

```
gui: vitest  ultraplan.test.ts            10 passed
                UltraplanPanel.test.tsx    7 passed
                plan-intent.test.ts       11 passed
                slash-actions.test.ts     33 passed
```

## 10. UI 上肉眼确认卡片渲染 ✅（2026-12-05 20:43）

前提：本轮先修了两处「卡片弹不出来」的根因（见 §11），再重建验收包并重启隔离实例：

| 项目 | 证据 |
| --- | --- |
| 包内新 chunk | `index-DhDt3voV.js`（`strings galley-core.real` 唯一命中，旧 `index-boo7-A72` 已不在） |
| 新会话 | `s-mxadmz9k-p0rxu37e`：`turnCount=1`、`lastExit=CURRENT_TASK_DONE`（修复前同一 prompt 要跑 8 轮） |
| 截图 | `docs/v1.4/evidence/TASK-031/plan-card-live-20261205.png`（整窗）、`plan-card-crop-20261205.png`（卡片裁剪） |

截图 OCR（tesseract chi_sim，窗口 1920×1080）读出卡片内容：

```
<> ULTRAPLAN
1 定位仓库，查看 docs 目录结构与现有整理约定
2 找出 2026 年 devlog、README 索引和过期草稿
3 按月份归类 devlog，并将过期草稿移入 archive
4 更新 docs 索引 README
5 运行链接检查并修复可确认的问题
请确认上面的整理步骤，我再开始检查并修改仓库。    [不允许] [允许]
```

→ 计划卡在输入框上方内联渲染、5 条任务带编号勾选框、「不允许 / 允许」两个按钮齐全，
且用户原文（goal）与任务列表同屏可见，符合「规划过程留在对话里、最终任务产物显示在聊天框上方」的要求。

操作方式（可复现）：`cliclick` 点侧栏会话项 + `screencapture -x` 截屏，
再 `sips` 裁剪放大后 `tesseract -l chi_sim+eng` 识别。
注意：`screencapture` 需在 Terminal 里执行（python 直连无屏幕录制/AX 授权），
且它写出的是当前工作目录，不是脚本目录。

## 11. 本轮修复的两处根因（卡片弹不出来）

| # | 位置 | 症状 | 修法 |
| --- | --- | --- | --- |
| 1 | `gui/src/lib/use-volunteered-plan.ts` | 只看「最后一个 agent turn」；模型计划完继续干活时，围栏在首轮，被后续轮次挡住 → 永不弹卡 | 从最后一个 user turn 起扫描本轮请求窗口内的**全部** agent turn，取第一个可解析围栏；仍按 `sessionId:messageId` 去重、仍受 `auto_plan_enabled` 控制 |
| 2 | `runner/handlers.py` | 模型给了计划却继续派发工具，一路执行到底（实测同一请求 8 轮） | 检测到 ```ultraplan 围栏后不派发工具，直接以 `CURRENT_TASK_DONE` 收尾，等用户确认 |

回归测试（锁住这个 bug，不只是「读码」）：

- `gui/src/lib/plan-card-from-real-reply.test.tsx` + `gui/src/test/fixtures/real-plan-run.json`
  —— fixture 是验收实例 DB 里 **真实的 9 条 messages 行**（会话 `s-mxabw3sr-5irdnqrs`，
  计划在第 0 轮、后面还有 7 轮），链路 `rowsToTurns → useVolunteeredPlan → UltraplanPanel`。
- 反向验证：把 hook 临时回退到修复前，该测试报 `no card` 失败；恢复修复后通过。
- 全量：`vitest` 131 文件 / 1184 条全绿；`pytest runner/tests/test_handlers.py` 8 条通过。
