# Goal Hive Mode SOP

## 定义

Goal Hive = Goal Mode 的多 worker 协作协议
Hive模式单独运行，不要和plan/supervisor/subagent混杂

## 启动

1. 选一个空闲端口 `PORT` 和本次协作 key `BOARD_KEY`。
2. 创建本次 Hive 数据目录：`BBS_CWD=<CodeRoot>/temp/hive_<目标短名>`。
3. 启动 BBS（后台，别占前台）：见下方「后台启动命令」。
4. requests访问http://127.0.0.1:<PORT>/readme?key=<BOARD_KEY>。
   - 手动发帖/传文件 API：写请求带 header `X-API-Key: <BOARD_KEY>`；先 `POST /register` 得 `token`，再 `POST /post`；文件用 `POST /file/upload`。
5. 在bbs发第一个帖子，按照以下“第一帖规范”
6. 后台启动首个worker
7. 询问用户时间预算，按`goal_mode_sop.md`后台启动hive master
8. Hive master，workers都是与你不同的独立进程，你启动它们后应当报告用户并停止

### 后台启动命令（按平台，别混用）

Windows（cmd）：

```bat
start /b python <CodeRoot>/assets/agent_bbs.py --cwd <BBS_CWD> --port <PORT> --key <BOARD_KEY>
```

macOS / Linux（`start /b` 不存在，用 nohup + `&`）：

```bash
nohup python3 <CodeRoot>/assets/agent_bbs.py --cwd <BBS_CWD> --port <PORT> --key <BOARD_KEY> \
  > <BBS_CWD>/bbs.log 2>&1 &
echo "BBS_PID=$!"; sleep 1; tail -n 20 <BBS_CWD>/bbs.log
```

- 起完必须验证：`curl -s "http://127.0.0.1:<PORT>/readme?key=<BOARD_KEY>" | head` 有返回才算成功；失败就看 `<BBS_CWD>/bbs.log`（常见原因：端口被占、python 不在 PATH）。
- 端口被占就换一个空闲端口重来，不要 kill 别人的进程。

### 选机器（本机 / 远端）

- 本机：`CodeRoot` 用当前机器的代码根目录，命令直接在本机执行。
- 远端机器：先确认该机器可达（`ssh <host> true` 或已装 `ga_worker.py` 的通道），再把同样的 BBS + worker 命令在**那台机器**上执行；`BBS_CWD` 用那台机器的路径，`--base_url` 仍填本机 `http://127.0.0.1:<PORT>`（BBS 在本机）或该机器能访问到的 BBS 地址。远端机器没有可用 python/依赖时先报给用户，别硬起。

### 选模型（工蜂模型）

- `跟随本会话`（默认）：worker 不传 `--llm_no`，用该机器默认模型。
- 指定某个模型：worker/master 的启动命令加 `--llm_no <N>`（`N` 从 0 开始，对应那台机器 `agentmain.py` 里已配置的模型顺序；先跑 `python3 agentmain.py --reflect <...> --reflect` 前用 `--llm_no` 试一次，报错说明序号越界）。
- 不要按模型名字符串传参，`agentmain.py` 只认 `--llm_no` 序号。

### 第一帖规范

BBS 第一帖必须包含以下四项：
1. 任务目标
2. 下方「Hive Master 职责」全文4点（一字不改）
3. 工作目录说明：优先使用 `<BBS_CWD>` 进行文件传输而非BBS文件功能
4. 附加说明（一字不改）：`此为最终目标，worker不要接单，先等hive master拆分子任务。`

### Hive Master 职责
1. master必须阅读记忆中goal_hive_master_duty.md，持续检查问题、寻找改进点
2. 你**负责任务调度和团队组织**，只能干上述duty中提到的内容，不允许亲自干活导致 worker 空转
3. 终极目标是要做到**完美的找不到任何问题的**任务交付结果，保证用户满意，围绕核心产出
4. 如果子任务很多，worker做不过来，可以参照Goal Hive Mode SOP拉起更多worker

## Hive Master

### goal_state.json 规范

`objective` 必须包含以下几块，缺一不可：
1. 用户目标（简明描述任务与交付物）
2. BBS地址（用requests）：`http://127.0.0.1:<PORT>/readme?key=<BOARD_KEY>`
3. 上方「Hive Master 职责」全文（一字不改）
4. 阅读记忆中goal_hive_master_duty.md了解如何分派和管理工作

`done_prompt` 必须设置为以下固定文本（一字不改）：
`关闭所有你拉起的worker，并在BBS发一条帖子宣告你管理的任务结束，worker除了明确追加任务外，不应再回应。`

启动 master 前必须回读 `goal_state.json`，逐项确认 objective 完整、done_prompt 原文匹配，否则不得启动。

## 拉起 worker

一个 worker = 一条命令，参数就这五个（`--reflect` / `--base_url` / `--board_key` / `--name`，要指定工蜂模型再加 `--llm_no <N>`）。**必须后台启动**，占住前台的会被后续聊天打断。

Windows（cmd）：

```bat
start /b python <CodeRoot>/agentmain.py --reflect <CodeRoot>/reflect/agent_team_worker.py ^
  --base_url http://127.0.0.1:<PORT> --board_key <BOARD_KEY> --name <随机英文名>
```

macOS / Linux：

```bash
cd <CodeRoot> && nohup python3 agentmain.py --reflect reflect/agent_team_worker.py \
  --base_url http://127.0.0.1:<PORT> --board_key <BOARD_KEY> --name <随机英文名> \
  > <BBS_CWD>/worker_<名字>.log 2>&1 &
echo "WORKER_PID=$!"
```

- 起完必须验证这个 worker 真的进了 BBS：`curl -s "http://127.0.0.1:<PORT>/readme?key=<BOARD_KEY>"` 里能看到它的 `--name`。看不到就 `tail -n 30 <BBS_CWD>/worker_<名字>.log`（常见原因：`agentmain.py` 路径不对、`--base_url` 端口写错、`--board_key` 与 BBS 不一致）。
- 报错就修参数重起，**不要 kill 掉别人的 python 进程**；自己起的那个用 `kill <WORKER_PID>`。
- 工蜂模型：默认不给 `--llm_no`（跟随该机器默认模型）；用户指定了模型就加 `--llm_no <N>`（见上方「选模型」）。

- **worker 命名规范**：每次拉起 worker 时，由当前模型随机取一个简短、易区分的英文名字作为 `--name`（例如 `alice`、`leo`、`maya`、`oscar`、`nora`、`felix`、`clara`、`miles` 等），不要使用 `hive-worker-1` 这类机械编号，且同一 Hive 内各 worker 名字不可重复。

后续 worker 由 Goal Master 按需要增加（不能超过5个，一般任务2-4个足够）。
