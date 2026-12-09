# 模式/composer 五项交互修复（2026-12-09）

## 用户提出的 5 个问题

1. 打开群聊或「改动」面板时，右上角浏览器按钮也跟着高亮（不该）。
2. 已经启动了 BBS，打开群聊还要手动挑实例（应自动认领）。
3. SOP 里没有说明 worker 怎么启动。
4. 选完模式应直接进二级参数面板，而不是在输入框里选参数。
5. 参数要有字段说明：工蜂数 / 工作机器 / 工蜂模型。

## 改动

### #1 浏览器按钮高亮条件
`gui/src/components/conversation/LocalFileWorkspace.tsx`
- 新增 `readingOpen = preview !== null || emptyReading`。
- 右上角 readingControl 的 `isOpen` / `toggle` 从 `panelOpen`（含 review / hiveOpen）
  改成 `readingOpen`，开群聊/改动不再点亮浏览器按钮。
- 空态 toggle 分支会先清 review / hiveOpen 再 `setEmptyReading(true)`，保证有落点。

### #2 自动认领唯一运行实例
`gui/src/lib/hive-binding.ts` 新增 `bindSoleRunningInstance(...)`：
无 pending 标记时，若「running 且未被其他会话绑定」的实例恰好 1 个就自动绑定；
2 个及以上仍回落到选择器。
`gui/src/components/conversation/hive/HiveBoardPane.tsx` 在 `autoBindPendingHive`
之后调用（refreshAll 内）。

### #3 worker 启动说明
`managed-ga/state-seed/memory/goal_hive_sop.md`
- 补齐 macOS/Linux 的 `nohup ... &` 后台写法（原 SOP 只有 Windows 的 `start /b`）。
- 明确五个参数：`--reflect` / `--base_url` / `--board_key` / `--name` /（可选）`--llm_no`。
- 加「起完必须验证」：`curl .../readme?key=...` 里要能看到 worker 名字，看不到就 tail 日志。
- 加「不要 kill 别人的 python，只 kill 自己的 WORKER_PID」。

### #4 两段式模式菜单
`gui/src/components/conversation/ComposerModeMenu.tsx` 重写为
「模式列表 → 参数面板」两段：点模式即 `setStep("params")`，
面板顶部有返回按钮（`copy.composer.modeBack`）。
`gui/src/components/conversation/Composer.tsx` 接线 `modeParams` / `onParamsChange` / `models`。

### #5 参数字段说明 + 顶栏只读摘要
`gui/src/components/conversation/composer-mode-model.ts`
`MODE_PARAM_SPECS` 增加 `label`（`ModeParamLabel`）与 hive 的 `model` 参数。
`gui/src/components/conversation/ComposerModeEyebrow.tsx`
- 带 label 的字段在菜单二级面板里显示「工蜂数：」「工作机器：」「工蜂模型：」。
- 顶栏只做只读摘要（`data-testid="mode-eyebrow-summary"`），
  例如「工蜂数 4 · 工作机器 lab-pc · 工蜂模型 Claude Sonnet 4.5」。
- 无 caption 的控件（goal 的时间轮）仍在顶栏可交互。
`gui/src/lib/i18n.tsx` 新增 `machine: "工作机器"`（原 `remote` 是选项文案「远端」，不能复用）。

### 顺带
`managed-ga/code/frontends/slash_cmds.py` 的 `build_hive_prompt`：
参数尾巴不再当成集群目标，而是解析成独立的 `workers= / remote= / model=` 启动参数行；
模型名可能含空格，用 shlex 解析。

## 验证

- `npx tsc --noEmit -p gui/tsconfig.json` 无错误。
- `npx vitest run`（gui）：**138 个文件 / 1215 个用例全部通过**。
- 打包 `pnpm --dir gui tauri build --bundles app`，
  产物 `core/target/release/bundle/macos/Sirius.app`（21.8 MB）。
- 部署到 `Galley-v14-check.app`：备份原 `galley-core.real` → 覆盖 → `codesign --force --deep -s -`。
  二进制内可查到 `index-BCPsb203.js`，与 `gui/dist` 一致。
- managed-ga 两个改动文件已同步到 app 的 `Contents/Resources/managed-ga`
  与预览 HOME 的 `app.sirius/managed-ga-state`。
- v14-check 已重启（galley-core pid 6125）。

## 坑

- `ParamControl` 的 prop 不能叫 `key`（React 保留），测试 harness 里改名 `paramKey`。
- eyebrow 现在只渲染「无 label」的控件，旧的「eyebrow 里有 select」测试必须改成
  直接挂 `ParamControl` 断言字段名。
