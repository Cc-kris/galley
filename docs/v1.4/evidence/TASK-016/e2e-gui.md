# TASK-016 端到端验证：GUI 点蜂群 → 真实 worker 输出

卡片原文：`端到端：GUI 选蜂群能真正跑起来 | 1 次手工验证（有 worker 输出） | evidence/TASK-016/e2e.md | 【联调】TASK-014`

本文件补的是 `e2e.md` 里标注「GUI 半程待 TASK-014」的那一段：**在真实 GUI 里点亮蜂群、发出目标、看两个 worker 真的跑出结果**。整段在一个隔离实例内完成，没有碰本机正在使用的正式 Galley。

## 0. 结论

| 项 | 结果 |
|---|---|
| GUI 模式菜单点选「蜂群 → 启用」 | 通过（eyebrow 出现「模式：蜂群 Hive」，菜单自动收起） |
| 武装态发送后 GA 真正收到 `/hive` | 通过（DB `messages` 表可查） |
| GA 拉起真实 worker 进程 | 通过（2 个 `agent_team_worker` 进程） |
| worker 产出可核验的交付物 | 通过（`A.txt` 1224 个目录 / `B.txt` Python 3.11.15） |
| 途中发现的 GUI 缺陷 | **1 个真缺陷，已修**（武装态发送丢弃用户正文，见 §4） |

## 1. 隔离实例

| 项 | 值 |
|---|---|
| 应用包 | `/private/tmp/e2e_ax/GalleyE2E.app` |
| 启动方式 | `open -n --env HOME=/tmp/e2e_ax/iso/home --env TMPDIR=/tmp/e2e_ax/iso/tmp --env PATH=<包内python/bin>:/usr/bin:/bin:/usr/sbin:/sbin <app>` |
| 独立 HOME | `/tmp/e2e_ax/iso/home`（E2E 全程只写这个 HOME；正式实例的 `~/Library/Application Support/app.galley` 未被 E2E 触碰，它今天的写入来自当前这轮对话自身） |
| 会话 DB | `/tmp/e2e_ax/iso/home/Library/Application Support/app.galley/workbench.db` |
| 会话 id | `s-mx7edch2-ktow` |

隔离手段是独立 `HOME`：Galley 的所有状态根（DB、managed-ga-state、密钥 IPC）都挂在 HOME 下，换 HOME 即完全隔离。正式实例（PID 13712）全程照常运行，未被停止或改配。

## 2. GUI 操作链（AX 真实点击，非脚本注入）

1. 打开「模式」popup（`AXPopUpButton`，title 含「模式」），菜单展开 5 个 `AXMenuItem`，全部 `enabled=True`。
2. 选中「蜂群」→ 面板出现 `args` 输入框与「启用」`AXButton`。
3. 点「启用」→ eyebrow 出现「模式：蜂群 Hive」，popup 收起，composer 进入武装态。
4. 在 composer 输入目标正文后回车发送。

可见文本证据（AX `AXStaticText`）：`模式：蜂群 Hive`。

## 3. GA 侧真实执行链

发送后 GA（不是测试替身）完整走了一遍 Goal Hive 流程：

1. **自建 BBS**：GA 发现包内 `agent_bbs.py` 依赖的 `fastapi/uvicorn` 不在包内 python 里，自己在 `code/temp/hive_stat_e2eax` 建 venv 装依赖后启动：
   `agent_bbs.py --cwd .../temp/hive_stat_e2eax --port 49772 --key hive-e2eax-7f3`（PID 69776）。
   `_meta.json` 记录 `{PORT, KEY, BBS_CWD, BBS_PID}`。
2. **master 发首帖**（`posts#1` hive-launcher），把集群目标四要素（目标 / 配额 / 终止条件 / 时间预算）落成 `【Hive 首帖 · 集群目标】`。
3. **master 派两路子任务**（`posts#2`、`#3`，作者 `hive-master`），每条带成品文件路径与工作目录。
4. **两个真实 worker 进程**被拉起（`ga_launch.py --reflect reflect/agent_team_worker.py --base_url http://127.0.0.1:49772`）。
5. **worker 回帖 + 落盘**（`posts#4`、`#5`），交付物写到 `deliverables/`。

原始证据见 `hive-e2e/`：

- [`bbs-posts.txt`](./hive-e2e/bbs-posts.txt) — 5 条帖全文（首帖 / 两路派单 / 两路回执）
- [`bbs-server.log`](./hive-e2e/bbs-server.log) — uvicorn 访问日志（`/readme` 200、`/register` 200、`/post` 200、`/poll` 持续轮询）
- [`A.txt`](./hive-e2e/A.txt) — `A 路`：`/tmp/e2e_ax 下共有 1224 个目录（递归统计，含根目录 /tmp/e2e_ax 本身）`
- [`B.txt`](./hive-e2e/B.txt) — `B 路`：`Python 3.11.15`
- [`session-user-messages.txt`](./hive-e2e/session-user-messages.txt) — 该会话全部用户消息原文（含每条消息的 DB id）

worker 回执原文（节选）：

```
#4 hive-worker-1
【A路完成｜hive-worker-1】结论：/tmp/e2e_ax 下共有 1224 个目录（递归统计，含根目录本身）。
可复现命令：find /tmp/e2e_ax -type d | wc -l → 1224（os.walk 交叉验证同为 1224）。

#5 hive-worker-2
【B路完成|hive-worker-2】当前 python3 版本为 Python 3.11.15。
复现：python3 --version → "Python 3.11.15"。成品已写入 deliverables/B.txt。
```

两条结论都带可复现命令；`1224` 这个数由 worker 用 `find` 与 `os.walk` 双口径互验——不是凭空写的。

## 4. 本次联调抓到的真缺陷（已修）

**武装态发送把用户正文丢掉。**

第一次在 GUI 里武装蜂群后直接输入目标并回车，DB 里落下的消息是：

```
msg_s-mx7edch2-ktow_1_user   '/hive workers=3'
```

正文一个字都没进去，GA 因此只能反问「集群目标是什么」。而 `hive` 的参数表里**没有 `target` 字段**（只有 `workers` / `remote`），正文是集群目标唯一的载体——等于蜂群永远拿不到目标。

根因在 `gui/src/components/conversation/Composer.tsx` 的 armed 分支：它只把 `modeArg`（eyebrow 参数框）与结构化 `key=value` 拼成 arg，composer 里的 `expanded` 正文没有参与序列化。

### 修复

在 `gui/src/components/conversation/composer-mode-model.ts` 新增纯函数：

```ts
export function composeModeInvocationArg(
  mode: ModeId, params: ModeParams, modeArg: string, draft: string,
): string
```

按阅读顺序拼接 `modeArg` → `draft` → `composeModeArgTail(mode, params)`，各自 trim、空值丢弃。`Composer.tsx` 的 armed 分支改为调用它并传入 `expanded`。

### 回归

`ComposerModeEyebrow.test.tsx` 新增 2 条用例（23 行），覆盖「正文必须作为 hive 目标进入 arg」「三源顺序与空值不产生多余空格」：

```
npx vitest run src/components/conversation/ComposerModeEyebrow.test.tsx
→ 15 tests passed
```

`typecheck` 也通过。

### 落地状态与风险

- 这个修复在**源码与单测层面已闭环**，但前端产物嵌在 Rust 二进制里（`tauri.conf.json` 的 `frontendDist: ../gui/dist`），要生效需重跑 `pnpm --dir gui build` + `cargo build` 重新打包。
- **本次 §2–§3 的真机证据是在修复之前的包上跑的**：当时为了让蜂群真的跑起来，是在 GUI 里退出武装态、用普通消息补发完整参数（DB `msg_..._6_user`）。也就是说：**GUI→GA 通路、`/hive` 启动、worker 执行、交付物回收这条链是真实跑通的；「正文随武装态一起送达」这一环只有单测覆盖，没有在真机上复验。**
- 复验方式：重新打包含本次前端修复后，按 §2 原样操作一次，确认 DB 里 `role='user'` 的消息形如 `/hive <目标正文> workers=3` 而不是光秃秃的 `/hive workers=3`。

## 5. 复现步骤

```bash
# 1. 起隔离实例
open -n --env HOME=/tmp/e2e_ax/iso/home --env TMPDIR=/tmp/e2e_ax/iso/tmp \
  --env PATH=/private/tmp/e2e_ax/GalleyE2E.app/Contents/Resources/python/bin:/usr/bin:/bin:/usr/sbin:/sbin \
  /private/tmp/e2e_ax/GalleyE2E.app

# 2. GUI：模式 → 蜂群 → 启用 → 输入目标 → 发送

# 3. 查消息落库
sqlite3 "/tmp/e2e_ax/iso/home/Library/Application Support/app.galley/workbench.db" \
  "select id,content from messages where role='user' order by rowid desc limit 3;"

# 4. 查 worker 与交付物
ps -ax -o pid,command | grep agent_team_worker | grep -v grep
ls /private/tmp/e2e_ax/GalleyE2E.app/Contents/Resources/managed-ga/code/temp/hive_stat_e2eax/deliverables
```

## 6. 旁注：GA 自建 BBS 的依赖缺口

隔离实例的包内 python 不含 `fastapi` / `uvicorn`，GA 是靠**自己在 temp 下建 venv 现装**才把 BBS 拉起来的（`hive-e2eax` 的 `deps/`、`venv/` 目录即此产物）。正式包 `/Applications/Galley.app/Contents/Resources/python` 同样不含这两个包。

这不阻塞蜂群（GA 会自愈），但意味着**首次点蜂群会有一段装包等待**，且依赖公网可用。若希望首启体验稳定，可考虑把 `fastapi`/`uvicorn` 预置进包内 python——按 TASK-016 的改动范围这不在本卡内，仅作记录。

## 7. 真机复验：正文随武装态一起送达（2026-12-03 22:41）

§4 遗留的「只有单测覆盖」这一环已在新包上补齐。

### 包

`/tmp/e2e_ax/GalleyE2E3.app`，二进制构建于 21:42，晚于修复提交 `b673cf0a`（19:33）。包内 GUI 前端 `assets/index-DKaTxbPK.js` 与仓库 `gui/dist`（21:09 构建）同名同源，含 `arg_too_long` / `ga-slash` 两个新字面量。

### 关键操作细节（此前踩坑点）

模式菜单里**点「蜂群」只是选中（draft）**，必须再点菜单右下角「启用」（`ComposerModeMenu.tsx:299-311` 的 `handleArm`）才真正武装。武装成功的界面判据是输入框上方出现 `蜂群 HIVE` 标识条（`ComposerModeEyebrow`）。

此前一轮之所以只发出纯正文，就是因为只点了菜单项、没点「启用」，发送走的是普通文本分支。

### 实测证据

GUI 操作：模式 → 蜂群 → 启用 →（断言 `蜂群 HIVE` 出现）→ 输入 `hive-armed-正文进参数` → 回车。

1. **落库消息**（`workbench.db`，`messages.rowid 65520`，`turn_index=20`）：
   ```
   user | /hive hive-armed-正文进参数 workers=3
   ```
   正文与结构化参数 `workers=3` 都在，`/hive ` 前缀正确。

2. **引擎侧实际收到的首条 prompt**（`managed-ga-state/temp/model_responses/model_responses_408715.txt`，22:41:12）：
   ```
   请进入 Goal Hive 模式（多 worker 协作版 goal）：先读 memory/goal_hive_sop.md。
   集群目标 / worker 配额 / 终止条件未明确时先 ask_user 补齐再启动。

   集群目标: hive-armed-正文进参数 workers=3
   ```
   bridge 的 `mode_slash.expand_mode_slash`（`workbench_bridge.py:1765`）把 `/hive ...` 展开成了 GA 的蜂群提示词，正文落在「集群目标」参数位。

### 结论

`GUI 武装 → 正文拼进 `/hive` 参数 → 落库 → bridge 展开 → 引擎按蜂群启动` 这条链在真机上端到端闭环。§4 的两条风险（前端产物需重打包、真机未复验）均已消除。