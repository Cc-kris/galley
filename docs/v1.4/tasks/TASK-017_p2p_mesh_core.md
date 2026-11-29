# TASK-017 P2P 组网核心：本机服务、配对码、连接与节点列表

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-017 | P0 | 后端接口卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | 无（`core/src/p2p/` 为全新模块，当前仓库无 P2P 代码） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `core/src/p2p/mod.rs`（新建：模块入口与命令注册）
  2. `core/src/p2p/identity.rs`（新建：本机身份与配对码）
  3. `core/src/p2p/peer_store.rs`（新建：节点持久化）
  4. `core/src/p2p/ws_server.rs`（新建：本机 WS 服务）
  5. `core/src/p2p/ws_client.rs`（新建：出站连接，迁移原 `p2p_ws_client.py` 行为）
  6. `core/migrations/045_p2p_peers.sql`（新建）
  7. `core/tests/p2p_test.rs`（新建）
  8. 证据目录：`docs/v1.4/evidence/TASK-017/`
- **环境与测试**：`cd core && cargo test p2p`；本机双进程回环互联（同一台机器两个端口）作为联调用例，不需要第二台设备。
- **一句话任务**：让 Galley 能在本机开一个 WS 服务、生成配对码、用配对码连接另一台机器并把节点存库，为「跨机器互相派活」打底。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 4 条；功能清单 E 段（P2P 组网）。
> "p2p_ws_client.py（跨机器组网，多台电脑的 agent 互相派活）——也要加回来"

## 1.2 页面结构
不适用（后端接口卡；设置页 P2P 分区的界面由 TASK-018 之外的另一张前置卡承接，本卡只提供命令）

## 1.3 业务逻辑
1. 身份：首次启动生成 `device_id`（16 字节随机 hex）+ 显示名（默认主机名）；私钥/配对密钥存 keychain（只存引用，不落明文文件）。
2. 配对码：8 位大写字母数字，5 分钟有效，一次性；生成时同时启动本机 WS 监听（端口 47800 起，被占用则 +1 试探，最多 10 次）。
3. 连接：输入对方配对码 + 对方局域网地址（或同网段自动发现，见 4）→ 建 WS → 双向握手（互换 device_id、显示名、协议版本）→ 成功后入库。
4. 发现：局域网 UDP 广播（端口 47801）每 10 秒一次，收到广播的对端在「发现列表」中展示；广播只在用户打开 P2P 面板时启动（省电）。
5. 持久化：迁移 045 建 `p2p_peers(id, device_id UNIQUE, display_name, addr, last_seen_at, trusted INTEGER, created_at)`。
6. 命令：`p2p_start()`、`p2p_stop()`、`p2p_make_pairing_code()`、`p2p_join({code, addr})`、`p2p_list_peers()`、`p2p_forget({deviceId})`、`p2p_emit_heartbeat()`。
7. 心跳：连接后每 15 秒 ping，3 次失败标记 `offline`（不删除记录）。

## 1.4 文案（GUI 侧错误码映射，逐字）
- `P2P_PORT_BUSY` → 「本机端口被占用，已在尝试其它端口。」/「Port busy; trying another.」
- `P2P_CODE_INVALID` → 「配对码无效或已过期。」/「Pairing code invalid or expired.」
- `P2P_PEER_UNREACHABLE` → 「连不上对方，检查是否在同一网络。」/「Can't reach the peer; check the network.」
- `P2P_VERSION_MISMATCH` → 「对方版本不兼容。」/「Peer version incompatible.」

## 1.5 边界与异常
- 端口全部被占：返回 `P2P_PORT_BUSY` 并附带已尝试端口数，不 panic。
- 配对码使用两次：第二次返回 `P2P_CODE_INVALID`（一次性）。
- 同一 device_id 重复加入：更新 addr 与 last_seen，不产生重复行（唯一约束 + upsert）。
- 停机时（`p2p_stop`）：关闭监听与所有连接，`p2p_list_peers` 仍可读库。
- 明文传输限制：握手后所有业务消息走对称加密（密钥由配对码派生），未加密消息直接断开。

## 1.6 禁止事项
- 禁止把私钥/配对密钥写进 SQLite 或 config 明文（只走 keychain 引用）。
- 禁止默认监听 `0.0.0.0` 以外的公网暴露行为（仅局域网 + 显式端口）。
- 禁止在 `p2p_start` 里做任何 GUI 阻塞式等待（必须立即返回，状态异步推送）。

# 第二部分：任务细项
1. 写迁移 045 + `peer_store.rs`（upsert、list、forget、mark_offline）；做完标志：单测 5 条绿。
2. 写 `identity.rs`：device_id 生成/读取、配对码生成与校验（含 5 分钟 TTL、一次性消费）；做完标志：单测 6 条绿（生成/有效/过期/复用拒绝/大小写归一/字符集）。
3. 写 `ws_server.rs`：监听 + 握手 + 心跳；做完标志：本机两个 tokio task 可互通（单测用内存 transport 替身跑协议层）。
4. 写 `ws_client.rs`：连接 + 握手 + 重连（指数退避上限 30s）；做完标志：单测模拟 2 次失败后成功。
5. 命令注册到 `core/src/api.rs` 白名单；做完标志：命令数 +7，`invoke` 名称快照更新。
6. 加密：配对码派生密钥（HKDF-SHA256），消息 `nonce|密文`；做完标志：单测断言未加密帧被拒（返回 `P2P_PLAINTEXT_REJECTED`）。
7. 证据落盘：`cargo test p2p` 日志 + 双进程回环脚本输出。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 迁移 045 建表成功 | 1/1 表 7 列 | `evidence/TASK-017/schema.txt` | 【单测】 |
| 2 | 节点 upsert 不重复 | 同 device_id 加入 3 次 → 行数 1 | `evidence/TASK-017/p2p-test.log` | 【单测】 |
| 3 | 配对码一次性 | 第 2 次校验返回 invalid（1/1） | 单测断言 | 【单测】 |
| 4 | 配对码 5 分钟过期 | 伪造 TTL 过期 → invalid（1/1） | 单测断言 | 【单测】 |
| 5 | 端口占用自动换端口 | 占用 47800 后成功监听 47801（1/1） | 单测断言端口值 | 【单测】 |
| 6 | 明文帧被拒绝 | 1/1 返回 `P2P_PLAINTEXT_REJECTED` | 单测断言 | 【单测】 |
| 7 | 双进程回环互联成功 | 2 个进程互见对方为 online | `evidence/TASK-017/loopback.log` | 【脚本】 |
| 8 | 心跳失败 3 次转 offline | 1/1 用例状态变化 | 单测断言 | 【单测】 |
| 9 | `cargo test` 全量无回归 | 退出码 0，0 FAIL | `evidence/TASK-017/cargo-test.log` | 【脚本】 |
