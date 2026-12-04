# 三次反馈修复的产物级校验（2026-12-04）

环境：验收包 `~/Applications/Galley-v14-check.app`（bundle id `app.galley.v14`，独立 HOME `~/Galley-v14-preview/home`）。
正式 `/Applications/Galley.app` 全程未改动（二进制 21079456 B / Nov 16 14:06）。

## 1. 新前端确实装进验收包

包结构：`Contents/MacOS/galley-core` 是只设 HOME/TMPDIR 再 `execv` 的 launcher，真正程序是同目录 `galley-core.real`；
前端资源编译进 `galley-core.real`，磁盘上没有 `assets/*.js`。故用「asset manifest 里的 index chunk 名」做版本判据
（文件名清单不压缩，能 grep 到；JS 正文压缩，中文串搜不到 —— 这点已实测确认，勿再据中文串判版本）。

| 文件 | 大小 | md5 | index chunk |
| --- | --- | --- | --- |
| `galley-core.real`（当前） | 21440512 | ae21510e8687 | index-CE1CpoOy.js |
| `galley-core.real.bak-1204-1554`（替换前备份） | 21440480 | 473d5eb45770 | index-DIBphKtF.js |
| 构建产物 `core/target/release/bundle/.../galley-core` | 21547664 | 0317e92d4a16 | index-CE1CpoOy.js |
| `gui/dist/assets/index-*.js` | 1326495 | — | index-CE1CpoOy.js |

当前 `.real` 的 chunk 名 = `gui/dist` 的 = 构建产物的；备份是上一版 index。结论：包内跑的是本次构建。
`21547664 → 21440512` 的字节差来自 `codesign --force --sign -` 重写 adhoc 签名 blob（重签后 `codesign -v` 退出码 0）。

## 2. 三个反馈对应的代码改动

已提交 `514812cf`（gui + managed-ga）与 `5cfb2491`（文档）：

1. **「生成计划」不再本地造三条假任务**：改为把严格格式的规划指令发进本会话，按 turns 基线解析回复里的 ```ultraplan 围栏，
   回填真实任务；超时/解析失败会明确报错而不是伪造。
2. **Morphling 不再默认进 Hive**：`morphling_sop.md` 的「执行方式」由「应通过 Goal Hive 执行」改为
   「默认在当前会话执行，长程可并行才提议 Hive 且需用户同意」；`slash_cmds.build_morphling_prompt` 同步加约束。

## 3. 自动化测试

`gui` vitest 全量 1146 条通过，其中 UltraPlan 相关 8 条覆盖：围栏解析、回填、超时、空计划、
按 turns 基线取增量、预览/取消流程。

## 4. 进程隔离现状

```
验收实例：pid 2493 (galley-core) + 2498 (managed_browser_bridge)
验收 socket：~/Galley-v14-preview/tmp/galley-501.sock  → ping 回 pong，version 回 schemaVersion=2
正式 Galley：16 个进程，未受影响
```

## 5. 未能自动完成的部分（需你手点一次）

- `AXIsProcessTrusted()` 对 `/usr/bin/python3` 与 `osascript` 都返回未授权（System Events 报 -1728），
  CGEvents 虽是 no-op 通道，但没有 AX 就无法定位控件坐标，因此本会话无法做真点击。
- 验收实例 socket 只暴露 `ping` / `version`，不能驱动前端。
- 所以请在验收包窗口里点一次「生成计划」：预期是对话框显示「正在规划…」→ 会话里出现一条你自己的规划指令 →
  模型返回带 ```ultraplan 围栏的任务列表后，卡片里的任务被替换成模型给的真任务（不再是「分析需求/拆解实现/验证结果」那三条模板）。
