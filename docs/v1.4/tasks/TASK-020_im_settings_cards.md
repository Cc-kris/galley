# TASK-020 IM 设置页三平台凭据卡片与降级提示

| 卡ID | 优先级 | 卡类型 | 仓库·分支（本地路径） | 前置依赖及落地状态 |
|---|---|---|---|---|
| TASK-020 | P1 | 页面卡 | galley @ feature/ga-parity（/Users/mac/Documents/Dev/galley） | TASK-019 **未实现**（平台配置与启停命令） |

- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `gui/src/components/screens/settings/im/PlatformCardQQ.tsx`（新建）
  2. `gui/src/components/screens/settings/im/PlatformCardDingTalk.tsx`（新建）
  3. `gui/src/components/screens/settings/im/PlatformCardWeCom.tsx`（新建）
  4. `gui/src/components/screens/settings/im/PlatformCardShared.tsx`（新建：共用字段区与状态条）
  5. `gui/src/components/screens/settings/im/PlatformCardShared.test.tsx`（新建）
  6. `gui/src/components/screens/settings/SettingsIM.tsx`（接入三张卡片）
  7. `gui/src/lib/i18n.tsx`（新增文案键）
  8. 证据目录：`docs/v1.4/evidence/TASK-020/`
- **环境与测试**：`cd gui && pnpm test`、`pnpm typecheck`、`pnpm lint`。
- **一句话任务**：设置页的 IM 分区里出现 QQ、钉钉、企业微信三张卡片，能填凭据、看运行状态、一键启停，缺依赖时给出可照做的降级提示。

# 第一部分：需求描述

## 1.1 原始需求（逐字）
> 出处：用户需求第 5 条 + 第 2 条（样式遵循 Galley）；方案 §3.7。
> "QQ、钉钉和企微要加回来"

## 1.2 页面结构
1. 每平台一张卡片，纵向排列，卡片间距 12px；卡片内：
   - 头部：平台图标（16px）+ 平台名 + 右侧 `Switch`（启用/停用）；副行显示状态：`运行中` / `已停止` / `未配置` / `启动失败`。
   - 字段区：`AppID`、`AppSecret`（密码型输入 + 显示切换）、企微/钉钉额外 `Token`、`AES Key`；字段下方一行小字说明去哪里申请（文字链接，外链走现有外链组件）。
   - 底部：`保存` 文字按钮（仅在有改动时可用）+ `测试连接` 文字按钮。
2. 降级提示条（仅异常时出现，位于卡片头部下方）：浅底色 + 一行说明 + `查看解决办法` 展开。

## 1.3 业务逻辑
1. 保存：调 `im_set_platform`；成功 toast「已保存」；失败按错误码显示在字段旁（`IM_MISSING_FIELD` 定位到具体字段）。
2. 启用：`Switch` 打开 → 调 `im_start_platform`；状态从 `已停止` → `启动中` → `运行中`（轮询 2s，最多 30s）。
3. 测试连接：调 `im_test_connection`，返回 ok/失败码，结果以行内小字显示 3 秒。
4. 停用：`Switch` 关闭 → `im_stop_platform`，状态回 `已停止`。
5. 凭据回显：`AppSecret` 等不在界面回显明文（显示为 12 个圆点 + 占位），需要用户重新输入才更新（后端已有值则显示「已设置」）。
6. 降级：`IM_RUNTIME_MISSING` 时提示条给出一句话说明与展开后的三步做法（安装依赖 → 重启 Galley → 重试）。

## 1.4 文案（逐字）
- 平台名：`QQ`、`钉钉` / `DingTalk`、`企业微信` / `WeCom`
- 状态：`运行中` `已停止` `未配置` `启动失败` `启动中` / `Running` `Stopped` `Not configured` `Failed` `Starting`
- 按钮：`保存` `测试连接` `查看解决办法` / `Save` `Test connection` `How to fix`
- 字段：`AppID` `AppSecret` `Token` `AES Key`；已设置占位 `已设置` / `Set`
- 降级展开三段：`1. 安装运行依赖` `2. 重启 Galley` `3. 重新启用这个平台`

## 1.5 边界与异常
- 未填必填项就保存：字段下方红字提示，不发送请求（前端拦截 1 条）。
- 启动超时 30s：状态置 `启动失败` + 提示条出现。
- 切换平台 Switch 时网络失败：Switch 回弹到原状态并 toast。
- 已有凭据时清空字段：视为「不修改」，只有输入新值才更新（避免误清空）。

## 1.6 禁止事项
- 禁止在界面回显 secret 明文。
- 禁止新增颜色 token 表达状态（用 `text-ink-muted` / `text-brand-strong` / 既有警告色 token）。
- 禁止跨卡片复制粘贴三份样例字段区逻辑（必须走 `PlatformCardShared`）。

# 第二部分：任务细项
1. 写 `PlatformCardShared.tsx`：头部、字段区、底部按钮、状态机展示；props 化字段定义；做完标志：单测 5 条绿（未配置/运行中/失败/保存禁用态/字段报错）。
2. 写三张平台卡片（只声明字段差异与说明链接）；做完标志：单测断言三平台字段数（QQ 2、钉钉 4、企微 4）。
3. 接 `SettingsIM.tsx` 列表（顺序：微信、飞书、Telegram、Discord、QQ、钉钉、企业微信）；做完标志：单测断言卡片数 7。
4. 启停状态轮询与失败回弹；做完标志：单测（假 timer）断言状态迁移序列。
5. 降级提示条与展开内容；做完标志：单测断言展开后 3 行。
6. 证据落盘：单测日志 + 三种状态下的卡片 DOM 快照。

# 第三部分：验收标准
| # | 断言 | 量化 | 证据 | 载体 |
|---|------|------|------|------|
| 1 | 三平台卡片字段数正确 | 3/3（2/4/4） | `evidence/TASK-020/card-test.log` | 【单测】 |
| 2 | IM 分区共 7 张卡片 | 7/7 | 单测断言 | 【单测】 |
| 3 | 必填缺失前端拦截不发请求 | 1/1（请求次数 0） | 单测 spy 断言 | 【单测】 |
| 4 | 状态迁移序列正确 | 4/4 状态 | 单测断言（假 timer） | 【单测】 |
| 5 | 启动失败出现提示条且可展开 3 行 | 1/1，3 行 | `evidence/TASK-020/fail-state.html` | 【单测】 |
| 6 | secret 不回显 | DOM 文本中明文命中 0 次 | `evidence/TASK-020/secret-scan.txt` | 【脚本】 |
| 7 | 无硬编码颜色与内联样式 | 命中 0 处 | `evidence/TASK-020/style-grep.txt` | 【脚本】 |
| 8 | typecheck 与 lint 干净 | 退出码 0 | `evidence/TASK-020/typecheck.log` | 【检查】 |
