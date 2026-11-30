# TASK-019 验收 #8：真实平台连通（未完成，等待真实凭据）

## 状态
**未执行** —— 需要用户提供至少一个平台的真实应用凭据，本卡不能自行造。

已完成的替代证据（mock 网关，同一套消息链路）：
- `stub-gateway.log`：三平台各 1 条「收 /help → 回命令列表」，allow list 生效；
- `env-check.log`：启动注入环境变量、状态行无明文 secret；
- `log-scan.txt`：3 平台 canary secret 在所有落盘文件中命中 0 次。

差别只在厂商传输层：桩网关替换了 QQ / 钉钉 / 企微的收发通道，其余（白名单、
斜杠命令、agent 回合、回复投递）与真实链路是同一条代码路径
（`_StubChannel` 复用 `frontends.chatapp_common`）。

## 执行真实联调需要的东西（每平台一份）
| 平台 | 必填 | 获取方式 |
|---|---|---|
| QQ | `appId`、`appSecret` | QQ 开放平台（q.qq.com）创建机器人应用 |
| 钉钉 | `appId`、`appSecret`、`token`、`aesKey` | 钉钉开放平台 → 机器人 → 消息接收（HTTP 回调模式需公网地址） |
| 企业微信 | `appId`、`appSecret`、`token`、`aesKey` | 企业微信管理后台 → 应用管理 → 接收消息服务器配置 |

## 凭据就绪后的联调步骤
1. Galley → 设置 → 聊天软件 → 选中对应平台，填凭据并保存（凭据进系统钥匙串，不落盘）；
2. 启动该平台；
3. 用白名单内的账号给机器人发一条 `/help`；
4. 期望：会话列表新建该平台会话，并收到命令列表回复；
5. 把会话截图 + `~/Library/Application Support/app.galley/logs/im-supervisor-<platform>.log`
   追加到本节，即完成 #8。

## 风险
- QQ 官方机器人的 WebSocket 事件模型与钉钉/企微的 HTTP 回调不同，runner 已按
  `mode`（`webhook` / `websocket`）分流；真实联通时若某平台要求额外签名头，需在
  该平台的 frontend 里补齐（runner 侧不实现 SDK 调用）。
