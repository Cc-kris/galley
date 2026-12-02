# v1.4 开发完成度盘点（2026-12-02）

> 口径：`docs/v1.4/v1.4_feature_list_20261126_V1.md` 的 **79 条**功能逐条对照**当前代码实况**（不是对照 task_list 的自述状态）。
> 判定方法：每条给出一条可重跑命令；命令无输出即为缺口。禁止按功能编号 grep 卡片（卡片不写编号，会误报缺 65 条）。

## 一、结论数字

| 维度 | 数字 |
|---|---|
| 功能条目总数 | 79 |
| 已实现 | **76**（96%，2026-12-02 收口后） |
| 未实现 | **3**（4%，仅文档类） |
| 未实现（按优先级） | P0 **3** 条（A-01、A-02、A-03，均为文档动作） |

任务卡维度：`task_list.md` 30 张卡（新增 TASK-025~032），**30 张全部已完成/已验收、0 张进行中**（TASK-014 于 2026-12-02 以 18 条单测 + DOM 快照收口，真机目视未做）。TASK-021/022 已于 2026-12-01 随桌面宠物撤项一并删除卡片。

> 2026-12-02 收口：9 条代码缺口全部实现并验收（合并 `774fa033` / `506ab701` / `00a2e04c` / `b0844b67`），验收记录见 `evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；下方「二」保留原始缺口判据作追溯，当前状态见「二·收口状态」。

## 二、未实现清单（原 12 条 → 现存 3 条）

### 收口状态（2026-12-02）

| 编号 | 状态 | 合并提交 / 落地 |
|---|---|---|
| F-08 / E-10 | 已实现 | `774fa033`（`scripts/bundle-python.sh` 补 botpy / dingtalk-stream / wecom / cryptography；官方校验 `managed GA import OK`） |
| F-09 | 已实现 | `774fa033`（`RuntimeDependencyBlock.tsx` + zh/en 文案，3 用例） |
| B-04 | 已实现 | `506ab701`（`SettingsPrices.tsx` + `model-prices.ts`，4 用例） |
| D-05 | 已实现 | `00a2e04c`（`slash-commands.ts` 注册 `scheduler`，23 + 28 用例） |
| D-07 | 已实现 | `00a2e04c`（`agent-bbs.ts` + `AgentBbsDialog.tsx` + core 命令，2 + 2 用例） |
| D-08 | 已实现 | `00a2e04c`（`ultraplan.ts` + `UltraplanDialog.tsx`，2 + 2 用例） |
| D-12 | 已实现 | `b0844b67`（`ComposerModeMenu` 置灰 + tooltip「需要 GA 运行时」，4 用例） |
| B-12 | 已实现 | `b0844b67`（`cost-export.ts` CSV 分支 + `CostExportDialog`，3 用例） |
| A-01 / A-02 / A-03 | 未做 | 本轮明确不做文档，留待后续；对应 task_list 尚无卡片 |

下表为**原始缺口判据**（保留追溯用；其中代码类命令现已非 0 命中）。

| 编号 | 功能 | 优先级 | 现状证据 | 差什么 |
|---|---|---|---|---|
| A-01 | 架构蓝图 | P0 | `ls architecture_blueprint.md` → 不存在。`docs/architecture.md` 是 v0.6.x 的旧文，无 v1.4 六条需求分层映射 | 需新建蓝图，标出 v1.4 各需求落在 core/GUI/runner/GA 哪层 |
| A-02 | PRD | P0 | `docs/PRD.md` 内 `grep -c v1.4` = 0 | 需把五条需求写成可验收产品描述并标注范围外内容 |
| A-03 | 技术方案评审 | P0 | `v1.4_technical_design_..._V1.md:11` 状态仍为「待评审」 | 需资深架构师审核结论写回状态字段（文档动作，非代码） |
| B-04 | 价格表维护界面 | P1 | `rg 'get_model_prices|set_model_price' gui/src` → 0 命中；core 侧 `core/src/db/pricing.rs` + `api.rs:527-551` 六个命令齐全 | GUI 缺查看/增改删单价页面、缺「内置/用户」来源标注 |
| B-12 | 成本导出 CSV/JSON | P2 | `ExportDialog.tsx` 只有 `markdown` / `json` 两档；`rg 'csv' core/src/db/cost_summary.rs` → 无 | 缺成本明细/汇总的 CSV 导出动作 |
| D-05 | `/scheduler` 定时任务命令 | P1 | `rg scheduler gui/src/lib/slash-commands.ts` → 0；原生 `ScheduledTasksDialog.tsx` 存在但无斜杠入口 | 缺命令注册与参数解析 |
| D-07 | agent_bbs 公告板 | P2 | `rg agent_bbs gui/src` → 0；GA 侧脚本存在 `managed-ga/code/assets/agent_bbs.py` | 缺 GUI 侧公告板面板与未读标记 |
| D-08 | ultraplan 规划 | P2 | `rg ultraplan gui/src` → 0；GA 侧 `managed-ga/code/assets/ga_ultraplan.py` 存在 | 缺计划卡片（勾选/回灌/导出） |
| D-12 | 模式入口置灰与禁用 | P1 | 技术方案 `:231` 有明确契约；`rg 'ga-runtime' gui/src` 只命中 `slash-commands.ts:39` 的**类型声明**，无赋值与消费 | 缺「GA 未就绪时四个 GA 模式 `aria-disabled` + tooltip『需要 GA 运行时』」 |
| F-08 | SDK 打包依赖 | P0 | `grep -cE 'botpy|dingtalk-stream|wecom' scripts/bundle-python.sh` → **0**；而 `qqapp.py:10` / `dingtalkapp.py:10` / `wecomapp.py:26` 均 import 这些库 | 三平台 SDK 未进打包清单，打包版发布会缺库 |
| F-09 | 依赖缺失降级 | P1 | `channel-error.ts:37` 有 `runtime_missing` 分支，但只在 IM 卡片错误态复用 | 缺「该平台卡片显示『运行时组件未安装』+ 安装指引」的独立降级态 |
| E-10 | 组网依赖打包 | P1 | 同 F-08：`scripts/bundle-python.sh` 无 `cryptography` / 组网新增依赖 | 需与 F-08 一并改清单并跑打包校验 |

> 说明：B-12 与 F-08/E-10 各自独立；B-13（成本口径说明）**已实现** —— `CostBoard.tsx` 渲染 `costBoard.footnote`「按会话记录的价格快照统计；与上游账单可能因四舍五入、缓存计价差异而不同」。

## 三、已实现（67 条）抽样复核

| 段 | 已落地代表 |
|---|---|
| A | A-04 迁移（`core/migrations/043~045`）、A-05 价格表底座、A-06 依赖评估（清单已含 IM 之外的组网/浏览器依赖）、A-07 回归基线（`gate-v1.4.md` 17 行全 PASS） |
| B | B-01~B-03、B-05~B-11、B-13、B-14（`idx_messages_model` / `idx_messages_cost` 索引已建） |
| C | C-01~C-04 右栏外壳与窄屏、C-05~C-08 四分区面板、C-09 工作区注册、C-10~C-15 六个斜杠（`continue`/`review`/`model`/`export`/`workspace`）实装、C-16 门面补丁 `0030-galley-facade.patch`、C-17 三类结果载体 |
| D | D-01~D-04、D-06、D-09~D-11（`modes.ts` 五模式 + `ModeRunMarkers` + `ComposerModeEyebrow`） |
| E | E-01~E-09、E-11、E-12（`core/src/p2p/` 六模块 + `P2PSection` 节点列表） |
| F | F-01~F-07、F-10（`platform_config.rs` 7 平台 + 三平台前端脚本 + 7 张设置卡） |
| H | H-01~H-07 全绿（TASK-023 样式/双语 7/7，TASK-024 性能/无障碍/日志/构建 17/17） |

## 四、按工作量的估算

| 缺口 | 类型 | 粗估 |
|---|---|---|
| F-08 + E-10 | 改一份清单 + 跑打包校验 | 0.5 天 |
| B-04 | 新设置分区（复用现有控件） | 1~1.5 天 |
| D-12 | 菜单项态 + 运行时状态接线 | 0.5 天 |
| D-05 | 命令注册 + 弹窗复用 | 0.5 天 |
| B-12 | 导出动作加 CSV 分支 | 0.5 天 |
| F-09 | 卡片降级态 + 文案 | 0.5 天 |
| D-07 / D-08 | 公告板面板 / 计划卡片 | 各 1~1.5 天 |
| A-01 / A-02 / A-03 | 三份文档 + 评审结论 | 1 天 |
| **合计** | | **约 7~8 人天** |

## 五、复核方式

```bash
cd ~/Documents/Dev/galley
# 该表每条都能重跑，0 命中即缺口
rg -c 'get_model_prices' gui/src            # B-04 → 0
rg -c scheduler gui/src/lib/slash-commands.ts  # D-05 → 0
rg -c agent_bbs gui/src                     # D-07 → 0
rg -c ultraplan gui/src                     # D-08 → 0
grep -cE 'botpy|dingtalk-stream|wecom' scripts/bundle-python.sh  # F-08 → 0
ls architecture_blueprint.md                # A-01 → 不存在
```
