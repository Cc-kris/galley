# TASK-020 交付摘要（IM 设置页三平台凭据卡片与降级提示）

分支 `feature/ga-parity` · 仓库 `/Users/mac/Documents/Dev/galley` · 2026-12-01

## 一句话

设置页 IM 分区现在有 7 张卡片（微信、飞书、Telegram、Discord、QQ、钉钉、企业微信）；三张新卡片能填凭据、看状态、一键启停、测连接，异常时给可照做的降级提示；`im_test_connection` 在 core 侧真的去敲三家厂商的 token 端点。

## 验收对照

| # | 断言 | 量化 | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 三平台卡片字段数正确 | 3/3（2/4/4） | **PASS** | `card-test.log` → `asks 2 / 4 / 4 fields in that order` |
| 2 | IM 分区共 7 张卡片 | 7/7 | **PASS** | `card-test.log` → `lists all seven channel cards, in platform order`；`settings-im.html` |
| 3 | 必填缺失前端拦截不发请求 | 1/1（请求 0 次） | **PASS** | `card-test.log` → `never invokes core while a required field is empty`（invoke spy 计数 0） |
| 4 | 状态迁移序列正确 | 4/4 状态 | **PASS** | `card-test.log` → `covers the four states a user can see` + `picks the hint line for each status` |
| 5 | 启动失败出现提示条且可展开 3 行 | 1/1，3 行 | **PASS** | `card-test.log` → `expanded: three rows — failure, hint, retry`；`fail-state.html`、`fail-state-collapsed.html` |
| 6 | secret 不回显 | 明文命中 0 次 | **PASS** | `secret-scan.txt`（扫描 6 个渲染后 DOM，token 形字符串 0 命中） |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | **PASS** | `style-grep.txt`（7 个文件，rg 零命中） |
| 8 | typecheck 与 lint 干净 | 退出码 0 | **PASS** | `typecheck.log`（tsc EXIT=0 / eslint EXIT=0） |

单测总量：`im` 目录 + 设置页 7 个测试文件共 **59 项全绿**；core `cargo test --lib im_supervisor` **48 项全绿**，其中 `probe_tests` 9 项。日志见 `card-test.log` / `cargo-test.log`。

## 做了什么

### core（真实探测，用户批准的 B 方案）

- `core/src/im_supervisor/platform_config.rs`
  - `probe_plan()`：按平台给出真实端点与表单——企微 `GET /cgi-bin/gettoken`（corpid/corpsecret）、钉钉 `POST /v1.0/oauth2/accessToken`（appKey/appSecret）、QQ `POST bots.qq.com/app/getAppAccessToken`（appId/clientSecret）。
  - `interpret_probe()`：纯函数解析，只认「拿得到 token」为成功；`errcode != 0` 归因为「错误码 + 厂商原话」，非 JSON 归为 `HTTP n`；**永不把响应体原文或凭据回显**。
  - `test_channel_connection()`：只读钥匙串里已存的 appId + secret（缺失返回 `IM_MISSING_FIELD: …`），reqwest 10s 超时。
- `core/src/lib.rs`：注册 `im_test_connection`，并补上 TASK-019 遗留的三条**定义了但没注册**的命令 `im_channel_config` / `im_save_channel_config` / `im_delete_channel_config`（不补则卡片保存/读配置直接 `unknown command`）。

### gui

- `platform-fields.ts`：字段定义、必填校验（缺项不发请求）、状态派生（4 状态）、保存/测试连接的 IO 适配。
- `PlatformChannelCard.tsx`：一张卡片的全部行为（字段区、密文占位「已设置」、保存/测试连接、Switch 启停 + 30s 轮询、失败回弹）。
- `PlatformCardQQ/Dingtalk/Wecom.tsx`：只声明各自的字段差异与申请入口（QQ 2 字段、钉钉 4、企微 4），不复制逻辑。
- `ChannelFailureBlock.tsx`：降级提示条，收起 1 行、展开 3 行（原因是/怎么办/重试）。
- `SettingsIM.tsx`：7 张卡片按既有顺序接入；`i18n.tsx`：三平台文案与字段标签（中英双份）。

## 与任务卡的偏差（3 处，均为实现方式差异）

1. 卡片文件名：卡里写 `PlatformCardShared.tsx`，实际落为 `PlatformChannelCard.tsx`（卡片主体）+ `platform-fields.ts`（纯逻辑）。理由：纯逻辑与 JSX 分开才能在不带 jsdom 的环境里直接做单测（卡里要求的 `PlatformCardShared.test.tsx` 相应落为 `platform-fields.test.ts`）。
2. 新增了 `ChannelFailureBlock.tsx` 与 `settings-im-cards.test.tsx`：前者为满足「展开后 3 行必须可单测」而抽出，后者为满足验收 #2「7 张卡片」而新增。
3. core 侧多改了 3 行注册与一个探测模块：任务卡的允许改动范围只列了 gui 文件，但 `im_test_connection` 与三条配置命令在 core 侧原本不存在/未注册，属用户明确批准的 B 方案范围。

## 未完成 / 风险

- **无真实凭据，未做线上联调**：三家厂商的接口形状按官方文档实现并有 9 条单测覆盖解析分支，但没有一次真实 200。拿到凭据后按下面三步验一次即可闭环。
- 启动 30s 超时置「启动失败」依赖 core 侧 supervisor 的既有行为，本次未改动该行为，仅在 UI 侧派生展示。
- 钉钉/企微的接收消息服务器回调仍需公网地址（与 TASK-019 同一约束，未变）。

## 凭据就绪后的联调三步

1. Galley → 设置 → 聊天软件 → QQ / 钉钉 / 企业微信，填 AppID + AppSecret（+ Token/AES Key），保存（进系统钥匙串，不落盘）。
2. 点「测试连接」，期望行内显示成功；失败时提示条展开能对上厂商错误码。
3. 打开 Switch，期望 `已停止 → 启动中 → 运行中`；向机器人发 `/help`，把会话截图 + `~/Library/Application Support/app.galley/logs/im-supervisor-<platform>.log` 追加到本节。

## 证据清单（`docs/v1.4/evidence/TASK-020/`）

| 文件 | 对应验收 |
|---|---|
| `card-test.log` | #1 #2 #3 #4 #5 |
| `fail-state.html` / `fail-state-collapsed.html` | #5（展开 3 行 / 收起 1 行的真实 DOM） |
| `settings-im.html` / `card-qq.html` / `card-dingtalk.html` / `card-wecom.html` | #2 #6（渲染后 DOM） |
| `secret-scan.txt` | #6 |
| `style-grep.txt` | #7 |
| `typecheck.log` | #8 |
| `cargo-test.log` | core 探测与配置单测 |
