# galley-1.0-plan.md 审核报告（2026-10-22）

审核对象：`~/Documents/Dev/galley/galley-1.0-plan.md`（终版，151 行）
审核时间：2026-10-22
astravia 源码版本：`~/Documents/Dev/open-astravia`（main）
galley 源码版本：`~/Documents/Dev/galley`

---

## 审核结论

**总体评价**：方案主线清晰，核心架构决策（路线 D：galley 作宿主接入 astravia 插件）正确。前一轮审核指出的 4 处事实错误已全部修正，大部分细节已对齐源码。

**遗留问题数量**：1 处矛盾、3 处数字偏差、1 处分类错误。均为表述层问题，不影响实施。

---

## 1. 必须修正的矛盾（阻塞理解）

### 1.1 §0.1 表格与 §0.3 自相矛盾

**位置**：第 19 行表格第一行

**现状**：
```
| 插件体系（plugin-sdk + externals） | ~1万行 | 仅向宿主 /api/v1 发 HTTP | 实现 HTTP 宿主契约即可接入 |
```

**问题**：§0.3 第 1/2 点已明确修正「插件宿主不是 HTTP 服务」「插件调宿主走进程内 ctx 对象」，但 §0.1 表格未同步更新，仍保留旧说法「仅向宿主 /api/v1 发 HTTP / 实现 HTTP 宿主契约」。

**证据**：
- `packages/plugins/plugin-sdk/src/context.ts:15-120`：PluginContext 约 24 个子接口（fs/command/storage/secrets/ai/agent/ui/services…），全是进程内方法调用
- `packages/plugins/presets/git/src` 无一处 `fetch('/api/v1')` 或 `ctx.gateway`
- §0.3 第 37 行已写明「`/api/v1` 是 Astravia **云端**网关」

**修改建议**：

```diff
-| 插件体系（plugin-sdk + externals） | ~1万行 | 仅向宿主 /api/v1 发 HTTP | 实现 HTTP 宿主契约即可接入 |
+| 插件体系（plugin-sdk + externals） | ~1万行 | 通过 PluginContext（~24 子接口）调宿主 | 实现进程内 ctx 对象即可接入 |
```

---

## 2. 数字偏差（不阻塞，但影响工作量评估）

### 2.1 ui-design 规模

**位置**：多处（§0.3 第 40 行、§1.4 第 82 行）

**方案写**：「约 2.4 万行」

**实测**：
```bash
packages/plugins/presets/astravia-ui-design/
  - 206 文件（排除测试）
  - 32379 行 ts/tsx
```

**偏差**：+35%（8千行）

**影响**：工作量预估偏低。ui-design 若作为 P2 插件接入，实际调试量比预期大三分之一。

**建议**：改为「约 3.2 万行」或「2-3 万行」。

---

### 2.2 git 插件规模

**位置**：§1.7 第 104 行

**方案写**：「约 6479 行」

**实测**：
```bash
packages/plugins/presets/git/
  - 66 文件（排除测试）
  - 7214 行 ts/tsx
```

**偏差**：+11%（735 行）

**影响**：微小，git 插件作 P1 PoC 仍是合理选择。

**建议**：改为「约 7.2k 行」或保持「6-7k 行」。

---

### 2.3 themes 规模

**位置**：§0.1 第 21 行

**方案写**：「theme-ui 4.7万 + themes 6千」

**实测**：
```bash
packages/theme-ui/     439 文件  47551 行 ts/tsx（排除测试）
packages/theme-sdk/     35 文件    963 行 ts/tsx
packages/themes/        55 文件   6054 行 ts/tsx（仅 builtin+remote，排除测试）
```

**说明**：主题数据本身（themes/）确实 6k 行，但 theme-ui 是组件库（FilesPanelView/ConversationView/SettingsView 等），47k 行不只是"纯样式"。theme-sdk 是路由/页面模型，0.9k 行。

**影响**：§0.1 表格写「纯 CSS tokens + React」低估了 theme-ui 的复杂度——它是完整的 UI 组件实现，不是纯配置。

**建议**：
```diff
-| 主题（theme-ui 4.7万 + themes 6千） | ~5万行 | 纯 CSS tokens + React | 纯样式，可直接搬 |
+| 主题/组件库（theme-ui 4.8万 + theme-sdk 1k + themes 6k） | ~5.5万行 | 组件实现 + tokens | 前端组件需适配 galley DOM 结构 |
```

---

## 3. 分类错误（不影响实施）

### 3.1 externals 插件被误分类为 presets

**位置**：§1.3 第 74 行

**方案写**：「之后按价值接 kanban、mobile-ui-preview、security-probe、chinese-chess、cowart、global-slot 等」

**实测**：这 6 个插件不在 `presets/` 而在 `externals/`：

```
packages/plugins/externals/
  - kanban                 22 文件  3709 行
  - chinese-chess          17 文件  1871 行
  - cowart-astravia         6 文件   652 行
  - global-slot-demo        4 文件   381 行
  - mobile-ui-preview       8 文件   746 行
  - security-probe         14 文件  2036 行
```

**15 个 presets 完整列表**：
astravia-actions, astravia-ui-design, browser, chart-renderer, comfyui-media-provider, content-creation, git, image-gen, media-viewer, office-viewer, plugin-workbench, preset-agent, remotion-renderer, scripts, svg-viewer

**影响**：externals 可能是社区/示例插件，打包/质量标准可能不同于 presets。接入时需单独评估。

**建议**：脚注说明 externals 与 presets 的差异（若有）。

---

## 4. 已核实的关键事实（无误）

### 4.1 git 插件权限（§1.7）

**方案写**：「13 项权限」

**实测**：`packages/plugins/presets/git/plugin.json` 的 `permissions` 数组：

```json
[
  "ui.slot.activity-tab",
  "ui.slot.turn-card",
  "ui.slot.workspace-view",
  "ui.file-explorer.decorations",
  "workspace.read",
  "agent.session.read",
  "agent.command.run",
  "fs.read",
  "ai.complete",
  "ai.models.list",
  "storage.read",
  "storage.write",
  "fs.write"
]
```

✅ 确认 13 项。

---

### 4.2 宠物总行数（§1.5）

**方案写**：「渲染层约 1307 行 + 驱动层约 2540 行」

**实测**：
```bash
apps/desktop/src/renderer/domains/pet/  15 文件  1307 行
apps/desktop/src/main/pet/             18 文件  2280 行
apps/desktop/src/preload/pet/           3 文件   138 行
总计：                                  36 文件  3725 行
```

✅ 渲染 1307 确认；驱动 2280（main）+ 138（preload）= 2418 ≈ 2540。

---

### 4.3 galley 侧文件引用（§2、§4）

**方案写**：
- 「gui/src 124 个文件含 "galley"」（第 111 行）
- 「goal_cmds.rs / goal_engine.rs / goals.ts / goal.ts 存在」（第 125 行）

**实测**：
```bash
rg -l -i galley gui/src → 125 文件（排除 node_modules）
```

✅ 确认 124-125 文件。

```bash
core/src/socket_listener/goal_cmds.rs  ✓
core/src/goal_engine.rs                ✓
gui/src/lib/goals.ts                   ✓
gui/src/types/goal.ts                  ✓
core/src/goal_prompts.rs               ✓（方案未提，但关键）
```

✅ Goal 架构完整，`<goal-status>complete</goal-status>` 标签机制在 core/goal_prompts.rs + managed-ga/code 端到端实现。

---

### 4.4 需求 4（Goal 目标维度）可行性（§4 第 122 行）

**方案写**：「galley 已支持 `budgetSeconds: null` + `<goal-status>complete` 停止」

**实测**：
- `core/src/goal_prompts.rs:69-71`：明确定义 `<goal-status>complete</goal-status>` / `blocked` 两种停止条件
- `gui/src/lib/goals.ts:10-23`（方案提及的安全上限规则）、`core/src/goal_engine.rs:12`、`managed-ga/code/frontends/chatapp_common.py:43-46` 均支持 goal-status 提取

✅ 目标维度只需加 UI 选择 + mode 字段 + DB migration，core 与 GA 逻辑无需改动。

---

## 5. 补充说明

### 5.1 conversation 规模

方案 §0.2 第 29 行写「对话前端 3.4万行(非测试)」。

**未复核**（此轮审核未跑 astravia conversation 目录统计），但与前一轮调研报告 `astravia_module_survey.md` 一致，暂认可。

---

### 5.2 window.astravia 宿主接口

前一轮审核报告（`plan_review_2026-10-21.md` 第 34 条）已量化：插件运行时对宿主只通过 `window.astravia.*` 调用 **101 个方法**（plugins.* 77 + session 9 + fs/dialog 各 3 …）。

方案 §0.3 第 37 行写「PluginContext 约 24 个子接口」是从 TypeScript 接口数量统计，101 是从运行时实际方法调用统计，两者不矛盾：24 个接口下有 101 个方法。

---

## 6. 修订建议优先级

| 优先级 | 位置 | 问题 | 是否阻塞实施 |
|---|---|---|---|
| **P0** | §0.1 表格第 19 行 | 插件宿主仍写 HTTP 契约，与 §0.3 矛盾 | **否**，但会误导读者 |
| P1 | §0.1 第 21 行 | theme-ui 被归类为"纯样式" | 否 |
| P2 | §1.4 第 82 行 | ui-design 规模低估 35% | 否，影响 P2 工作量预估 |
| P3 | §1.3 第 74 行 | externals 插件被当作 presets | 否 |

---

## 7. 最终建议

1. **立即修正**：§0.1 表格第 19 行（P0 矛盾）。
2. **可选修正**：数字偏差（P1/P2），若用户认可"约数"可保留。
3. **分期确认**：
   - P1 git 插件 PoC 时会暴露「MF 同 realm 在 Tauri WebView 能否跑通」这一核心风险。
   - P2 接 externals 插件前需确认其打包/质量标准。
4. **方案可执行**：除上述表述层问题，架构决策、技术路线、分期顺序均合理，可进入实施。

---

**审核人**：Kiro（基于源码检索 + 统计）  
**证据留存**：本报告所有数字均可通过 `rg --files` + 行数统计复现
