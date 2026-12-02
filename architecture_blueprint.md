# Galley 架构蓝图

> 创建时间：2026-12-02
> 状态：Active（v1.4 A-01 交付物）
> 维护约定：架构分层变化时更新本文件；本文件是后续所有改动的对照表，代码与本文件矛盾时停下报告并修订。

## 1. 四层职责与调用边界

```
GUI  gui/src（React + TS）—— 只做展示与交互；所有数据经 invoke() 调 core 命令
  |  Tauri IPC（invoke -> Tauri command）
CORE  core/src（Rust，权威层）—— SQLite(sqlx) + GalleyApi trait + commands/*.rs
  |  sidecar IPC（stdout 行协议）
RUNNER  runner/（Python bridge）—— GA 运行时桥：IM 分发、usage 追踪、facade 转发
  |  facade 转发命令（patch 0030）
GA 运行时  managed-ga/code（vendored 快照）—— 模式工具、P2P 组网、agent_bbs、ultraplan、QQ/钉钉/企微
```

| 层 | 职责 | 不允许做的事 |
|---|---|---|
| **core**（Rust） | 权威状态层：SQLite 迁移与读写、`GalleyApi` trait（`core/src/api.rs`）→ `db/api_impl.rs` → `commands/*.rs` Tauri command、凭据安全存储（键 `im-supervisor:{platform}:bot-token` 等）、原生定时调度（`api/schedule.rs`）、成本写入时快照定价、`git_review.rs`、`im_supervisor/` 平台注册表 | 不起 HTTP server（无 axum/hyper/actix）；不直接 import GA 内部实现 |
| **gui**（React/TS） | 全部用户可见界面；斜杠命令注册表（`lib/slash-commands.ts`）、模式注册表（`lib/modes.ts`）、右栏四分区、设置页卡片；i18n 真源在 `gui/src/i18n/locales/{zh,en}.ts`（`i18n.tsx` 只是 re-export） | 不自造用户可见文案（逐字进语言文件）；不新增色值/CSS 文件（H-07）；不绕过 core 直接访问文件系统/网络 |
| **runner**（Python） | GA 运行时桥：启动/托管 managed GA、IM 平台分发（`managed_im_supervisor.py`）、usage 追踪（`workbench_bridge.py`）、facade 转发（`galley_facade.py`） | 不做业务决策；不把 GA 栈信息透传给 GUI（H-02） |
| **GA 运行时**（vendored） | 模式工具（goal/hive/conductor/scheduler/autorun）、P2P 组网（`p2p_ws_client.py` + `hub_p2p.py`，自带 X25519 帧加密）、agent_bbs、ultraplan、QQ/钉钉/企微前端（`qqapp.py`/`dingtalkapp.py`/`wecomapp.py`） | 只能经 patch 栈修改；GA 自带 `sche_tasks/*.json` 调度器在 Galley 内**不运行**（Galley 用 core 原生调度） |

**两条硬边界**：
1. GUI <-> core 只走 Tauri command；core <-> runner 只走 sidecar IPC；runner <-> GA 只走 facade 命令（`managed-ga/patches/0030-galley-facade.patch`）。
2. GA 侧任何能力要进 Galley，统一形态是：GA 补丁暴露命令 -> runner 转发 -> GUI 一个统一入口调用（D-01/C-16），不为单条命令开新通道。

## 2. v1.4 五条需求（REQ-006 桌面宠物已撤项）的分层落点

| REQ | 需求 | core | GUI | runner | GA |
|---|---|---|---|---|---|
| REQ-001 成本统计 | 按会话精确累计 + 跨会话汇总 | `043~045` 迁移（`messages.model`/`cost_usd_micros`/`model_pricing` 表）、写入时快照定价、`query_cost_detail/summary` 命令 | `CostBoard`、右栏成本卡、`SettingsPrices` 维护页、`CostExportDialog`（CSV/JSON） | usage delta 上报（`workbench_bridge.py`） | — |
| REQ-002 右栏 + 斜杠 | 右侧工作区、`/continue`、`/review`、`/model`、`/export`、`/workspace` | 文件树/工作区注册表 API、`git_review.rs` 包装、会话导出 | `RightRail` 四分区、`slash-commands.ts` 注册表、命令补全菜单、结果三类载体（卡片/系统消息/回灌文本） | — | — |
| REQ-003 GA 模式工具 | 五模式统一入口 + `/scheduler` + agent_bbs + ultraplan | 原生调度（`/scheduler` 映射 core，不用 GA 调度器）、agent_bbs 落库命令 | `modes.ts` 注册表、`ComposerModeMenu`（Goal 首位、置灰/tooltip）、参数行 + 运行标记、`AgentBbsDialog`、`UltraplanDialog` | facade 转发 | `slash_cmds.py`、`agent_bbs.py`、`ga_ultraplan.py`（patch 0030） |
| REQ-004 P2P 组网 | 跨机配对、节点列表、派活/回传 | 配置持久化、状态透传、派活确认开关 | `P2PSection`、设置页组网卡 | 组网服务托管 | `p2p_ws_client.py`/`hub_p2p.py`（加密帧、配对码、重连） |
| REQ-005 IM 三平台 | QQ/钉钉/企微接入 | `im_supervisor` 注册表扩到 7 平台、凭据走安全存储 | 三张设置卡（复用现有平台卡片）、`RuntimeDependencyBlock` 缺依赖降级 | `managed_im_supervisor.py` 分发 `_run_qq/_run_dingtalk/_run_wecom` | `qqapp.py`（botpy）、`dingtalkapp.py`（dingtalk_stream）、`wecomapp.py`（wecom_aibot_sdk），SDK 进 `bundle-python.sh` |

**非功能（H 段）横切**：i18n 双语（`locales/{zh,en}.ts`）、错误文案模板（H-02）、样式复用清单（H-07，构建期 lint 拦内联色值）、日志脱敏（E-12/H-05）、打包校验（`scripts/check-managed-ga-payload.mjs` + bundle import 探针，覆盖 F-08/E-10 新依赖）。

## 3. 打包与运行时

- 桌面壳：Tauri v2；打包 Python 位于 `Galley.app/Contents/Resources/python/`，依赖清单 `app_python_extra_packages.txt` + `scripts/bundle-python.sh`（v1.4 已补 botpy / dingtalk_stream / wecom / cryptography / fastapi 系）。
- GA 运行时是 vendored 快照：patch 栈 `0001-0029` + `1000a-1003` + `0030`（v1.4 门面）；`manifest.json` 登记，`scripts/build-managed-ga.sh` 逐个重放。
- Rust 侧构建前置：先 `scripts/prepare-cli-sidecar.sh --profile debug`，否则 tauri-build 报缺 `target/tauri-sidecars/...` 资源。
