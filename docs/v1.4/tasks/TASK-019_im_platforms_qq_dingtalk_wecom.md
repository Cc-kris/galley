# TASK-019 IM 平台扩容：QQ、钉钉、企业微信接入

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-019 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无（`core/src/im_supervisor/` 已存在，扩平台） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/im_supervisor/platform_config.rs`（新增三平台配置结构与校验）
  2. `core/src/im_supervisor/manager.rs`（启停分支扩容）
  3. `core/src/im_supervisor/mod.rs`（平台枚举与命令）
  4. `runner/managed_im_supervisor.py`（三平台 runner 适配：环境变量注入与子进程管理）
  5. `runner/tests/test_im_platforms.py`（新建）
  6. 证据目录：`docs/v1.4/evidence/TASK-019/`
- **环境与测试**：`cd core && cargo test im_supervisor`、`cd runner && python3 -m pytest tests/test_im_platforms.py`；平台连通性用 mock 网关（本地桩服务）验证，不依赖真实账号。
- **一句话任务**：把 QQ、钉钉、企业微信三个平台加进 IM 平台表，能按配置启动/停止对应 supervisor，并向正确的对话回消息。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 5 条；功能清单 F 段。
> "QQ、钉钉和企微要加回来"

## 1.2 页面结构
不适用（后端接口卡；设置页凭据卡片由另一张卡承接）

## 1.3 业务逻辑
1. 平台枚举扩容：`wechat`、`feishu`、`telegram`、`discord`（既有）+ 新增 `qq`、`dingtalk`、`wecom`。
2. 配置结构（每平台一致字段）：`enabled`、`appId`、`appSecret`（走 keychain 引用）、`token`/`aesKey`（企微、钉钉需要）、`mode`（`webhook` | `websocket`）、`allowUsers`（白名单，空=不限制但需在 GUI 二次确认）。
3. 启动：`im_set_platform({platform, config})` → 校验必填 → 持久化 → 拉起对应 runner 子进程（`managed_im_supervisor.py --platform <p>`），注入环境变量（不写盘）。
4. 收消息：runner 统一回调 `im_inbound` 事件 → core 落会话 → 回复通过 runner 的发送接口回原对话（消息线程 ID 保持）。
5. 停止：`im_stop_platform({platform})` 优雅终止子进程（SIGTERM，5s 后 SIGKILL），状态置 `stopped`。
6. 企微特殊：`token` + `aesKey` 必填（消息加解密），缺失时返回 `IM_MISSING_FIELD` 并指出字段名。
7. 钉钉特殊：`appSecret` 用于签名回调校验，校验失败的请求直接 401（不创建会话）。

## 1.4 文案（GUI 侧错误码映射）
- `IM_MISSING_FIELD` → 「缺少必填项：{字段}」/「Missing field: {field}」
- `IM_AUTH_FAILED` → 「凭据校验失败，请检查密钥。」/「Credential check failed.」
- `IM_PLATFORM_UNSUPPORTED` → 「这个平台暂不支持。」/「Platform not supported.」

## 1.5 边界与异常
- 同一平台重复启动：先停旧进程再起新的（不并存两个）。
- runner 启动失败（依赖缺失）：状态 `error` + `IM_RUNTIME_MISSING`，GUI 提示安装方式。
- 网络中断：runner 自动重连（退避 5/10/30s），会话不重建。
- 凭据为空字符串：视为未填（不落库空值）。

## 1.6 禁止事项
- 禁止把 appSecret/token/aesKey 明文写入 config 或日志（只存 keychain 引用，日志打码）。
- 禁止为三平台新增独立 supervisor 脚本（统一走 `managed_im_supervisor.py --platform`）。
- 禁止在 core 里直接实现平台 SDK 调用（一律由 runner 侧承担）。

# 第二部分：任务细项
1. 扩枚举与配置结构（含三平台字段与校验）；做完标志：`cargo test im_supervisor` 新增 8 条绿（必填/缺项/白名单/模式）。
2. `manager.rs` 启停分支：按平台选择 runner 参数与环境变量；做完标志：单测断言环境变量键值（不落盘、不含 secret 明文）。
3. `managed_im_supervisor.py` 加三平台入口（`--platform qq|dingtalk|wecom`）与统一消息回调；做完标志：pytest 用本地桩网关跑通「收一条 → 回一条」。
4. 日志脱敏：三平台的 secret 相关日志字段一律打码；做完标志：pytest 断言日志无原始 secret。
5. 重复启动与优雅停止；做完标志：pytest 断言进程数始终 1。
6. 证据落盘：cargo/pytest 日志 + 桩网关消息流水。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 三平台配置校验正确 | 8/8 用例 | `evidence/TASK-019/cargo-test.log` | 【单测】 |
| 2 | 必填缺失报明确字段名 | 3/3 平台 | 单测断言错误码与字段名 | 【单测】 |
| 3 | 启动注入环境变量且不含明文 secret | 3/3 平台，明文出现 0 次 | `evidence/TASK-019/env-check.log` | 【脚本】 |
| 4 | 重复启动只保留 1 个进程 | 1/1 用例 | `evidence/TASK-019/pytest.log` | 【单测】 |
| 5 | 收消息→回消息闭环 | 3/3 平台各 1 条 | `evidence/TASK-019/stub-gateway.log` | 【单测】 |
| 6 | 日志脱敏 | secret 原文命中 0 次 | `evidence/TASK-019/log-scan.txt` | 【脚本】 |
| 7 | 优雅停止 5s 内退出 | 3/3 用时 < 5s | pytest 计时断言 | 【单测】 |
| 8 | 真实平台连通（至少 1 个） | 1 个平台真实收发 1 条 | `evidence/TASK-019/e2e.md` | 【联调】 |
