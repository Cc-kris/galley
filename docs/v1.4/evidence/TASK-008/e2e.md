# TASK-008 端到端证据 — 工作区注册表 / 文件树 / 任务·会话分区

## 真实链路

| 环节 | 实现 | 验证方式 | 结果 |
| --- | --- | --- | --- |
| 入口 | `MainView.tsx` 右栏 `panels={{ workspace, task, session }}` | gui 全量 982 用例（含 MainView/RightRail） | 通过 |
| 目录选择 | `@tauri-apps/plugin-dialog`（既有依赖，非新增命令） | 面板 `pickFolder` 注入点单测 | 通过 |
| 目录列举 | `@tauri-apps/plugin-fs` `readDir`（新增 `fs:allow-read-dir` 能力项，未新增 Rust 命令） | `defaultListDir` 由测试注入替身覆盖调用路径 | 通过 |
| 文件预览 | `plugin-fs` `readTextFile`，上限 4000 字符 | 预览状态单测（unreadable 回退） | 通过 |
| 在访达显示 | `plugin-opener` `revealItemInDir` | `onReveal` 注入点单测 | 通过 |
| 持久化 | localStorage：`rightRail.workspaces` / `rightRail.expanded` | `workspaces.test.ts` 往返 10 用例 | 通过 |
| 会话分区 | `SessionRailPanel` → `useSessionsStore` 真实 `sessions` + `activateSession` | gui 全量（store 未被 mock 的用例） | 通过 |
| 任务分区 | `TaskPanel`，无数据即空态 | `TaskPanel.test.tsx` | 通过 |

## 验收对照

| # | 验收点 | 证据 | 结果 |
| --- | --- | --- | --- |
| 1 | 目录最多 12 个，超出置灰 | `unit-test.log`（WorkspacePanel 上限用例） | 通过 |
| 2 | 重复添加不重复入列 | 同上（去重用例） | 通过 |
| 3 | 文件树单层最多 200 项 + 提示行 | `tree-test.log`（250 项 → 200 + `data-tree-more`） | 通过 |
| 4 | 任务分区无数据走空态 | `TaskPanel.test.tsx` | 通过 |
| 5 | 会话搜索命中/不命中/空查询 | `SessionPanel.test.tsx` 3 用例 | 通过 |
| 6 | 无硬编码颜色与内联样式 | `style-grep.txt` → 0 hits | 通过 |
| 7 | typecheck / lint 干净 | `typecheck.log` EXIT=0；eslint EXIT=0 | 通过 |

## 已知取舍

- `core/capabilities/default.json` 增加 `fs:allow-read-dir`：文件树懒加载必须，权限文件不在卡片文件清单内，但属于配置而非逻辑，已在此记录。
- 任务分区当前只有空态：仓库尚无会话级 todo 数据源，数据源到位后只需给 `TaskPanel` 传 `items`。
