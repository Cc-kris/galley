# Galley → Sirius 全量改名方案（含 0.6.6 用户升级）

> 2026-12-08 · 依据仓库实测（core / gui / runner / managed-ga / .github），非推测。

## 0. 一句话结论

**不能只改 `identifier` 了事。** 改 identifier 等于换了一个 App 身份，数据目录会从
`app.galley` 变成 `app.sirius`，现有 0.6.6 用户升级后会看到**空白应用 + 历史对话全丢**。
所以方案必须包含三件事：**改名 + 一次性数据接管 + 更新通道切换**，缺一条就是事故。

---

## 1. 现状盘点（改什么、多少量）

| 层 | 位置 | 数量 | 性质 |
| --- | --- | --- | --- |
| **App 身份** | `core/tauri.conf.json` → `identifier: "app.galley"`、`productName: "Galley"` | 2 处 | **功能性，改了就换身份** |
| **数据目录常量** | `core/src/app_paths.rs:13` `APP_IDENTIFIER = "app.galley"` | 1 处 | **功能性** |
| **迁移备份前缀** | `core/src/migration_backup.rs:48` `"app.galley.backup."` | 1 处 | 功能性（改则旧备份认不出） |
| **启动弹窗文案** | `core/src/app_setup.rs:189`「Galley 无法启动…」 | 1 处 | 文案 |
| **Rust 包名** | `core/Cargo.toml` `galley-core` / `galley_core_lib`；`cli/Cargo.toml` `galley-cli` / bin `galley` | 4 处 | 功能性（影响产物名） |
| **侧车二进制** | `target/tauri-sidecars/galley-<triple>`、`scripts/prepare-cli-sidecar.mjs` | 2 处 | 功能性 |
| **环境变量** | `runner/` 里 `GALLEY_*` 约 20+ 个（`GALLEY_CORE_PID_ENV`、`GALLEY_WECHAT_*`、`GALLEY_UPDATER_*` 等） | 20+ | 功能性（Core↔runner 协议） |
| **GUI 文案** | `gui/src/i18n/locales/zh.ts` 87 处 + `en.ts` 97 处 + 其余组件 | ~567 | 纯文案 |
| **core 文案** | `core/src` 各文件注释与提示 | ~1603 | 混合 |
| **runner / managed-ga** | `runner/` 371 处、`managed-ga/` 449 处（含 patch 名与注释） | ~820 | 混合 |
| **文档** | `docs/` | ~3760 | 纯文案 |
| **CI/发布** | `.github/workflows/release.yml` 的 `GALLEY_UPDATER_PUBKEY` / `GALLEY_UPDATER_ENDPOINT` 仓库变量；`promote-update-channel.yml` 的 `galley-update-channel` 分支 | 32 | 功能性 |
| **GitHub 仓库** | `origin = github.com/Cc-kris/galley`、`upstream = github.com/wangjc683/galley` | — | 仓库级 |

**统计口径**：全仓 `Galley|galley` 约 **7700 处**；其中真正影响运行的功能性标识约 **50 处**，
其余 99% 是文案和注释。**这就是为什么不能无脑全局替换**——无脑替换会把
`GALLEY_UPDATER_ENDPOINT` 这种仓库变量、`app.galley.backup.` 这种历史目录一起改坏。

---

## 2. 改名分层策略（关键：三类分开处理）

### A 类：纯展示文案 — 可以全局替换，零风险

范围：`gui/src/i18n/**`、`gui/src/components/**`、`docs/**`、`core/src/**` 里的
字符串字面量和注释。

做法：
```bash
# 只替换独立单词（避免 galley_core_lib 这种标识符被误伤）
rg -l 'Galley' gui/src/i18n gui/src/components docs | xargs sed -i '' 's/\bGalley\b/Sirius/g'
# 中文里的「Galley」同样处理
```

**注意**：`gui/src/i18n/locales/en.ts` 里若有 `Galley` 作为品牌名出现在
**协议字符串、localStorage key、IPC channel 名**中，不能改——先 `rg -n 'Galley'
gui/src/i18n` 逐个确认。

### B 类：App 身份 — 必须改，且必须配套数据接管

```jsonc
// core/tauri.conf.json
{
  "productName": "Sirius",
  "identifier": "app.sirius"
}
```

```rust
// core/src/app_paths.rs:13
pub(crate) const APP_IDENTIFIER: &str = "app.sirius";
/// 上一个身份的数据目录名，仅用于一次性接管。
pub(crate) const LEGACY_APP_IDENTIFIER: &str = "app.galley";
```

### C 类：包名 / 二进制 / 环境变量 — 谨慎，建议**保留 galley 内部名**

| 项 | 建议 | 理由 |
| --- | --- | --- |
| `galley-core` / `galley_core_lib` | **保留** | 纯内部 crate 名，用户不可见，改了要重编全部依赖 |
| 侧车 `galley-<triple>` | **保留** | 与 `externalBin` 绑定，改了要同步改 3 处 |
| `GALLEY_*` 环境变量 | **保留** | Core ↔ Python runner 的协议，改名需两边同时发版，收益为零 |
| `app.galley.backup.*` | **保留**（读旧、写新） | 旧备份要能认出来 |

> **原则：对外可见的（产品名、identifier、窗口标题、安装包名、GitHub）全改成 Sirius；
> 内部协议标识（crate 名、env 名、二进制名）保留 galley。** 这样改动面从 7700 处压到
> 约 60 处，且不破坏任何既有协议。

---

## 3. 0.6.6 用户升级方案（核心难点）

### 3.1 问题本质

- 0.6.6 用户的数据在 `~/Library/Application Support/app.galley/`（macOS）、
  `%APPDATA%\app.galley\`（Windows）
- Sirius 版本 identifier 改为 `app.sirius` → Tauri 解析出的目录是 `.../app.sirius/`
- **新目录是空的** → 用户升级后看到全新空白应用，历史对话、模型配置、微信接入全没了
- 这比之前的迁移冲突更严重：不是崩溃，是**静默丢数据**

### 3.2 解决方案：启动时一次性接管（adopt）

在 `core/src/app_setup.rs` 的**最早阶段**（`tauri-plugin-sql` 打开数据库**之前**）插入：

```
if 新目录 app.sirius 不存在 且 旧目录 app.galley 存在:
    把 app.galley 整个重命名为 app.sirius
    （同盘 rename，O(1)，不复制，不占额外空间）
    在 app.sirius/.adopted-from-galley 写一个标记文件（记录时间与来源版本）
    记一条日志：adopted legacy data directory
```

**为什么用 rename 而不是 copy**：

- 用户可能有几个 GB 的对话数据，复制慢且占双倍空间
- rename 是原子操作，失败不会留下半份数据
- 跨盘时才退化为 copy + 校验 + 删源（罕见，且要给进度提示）

**边界必须处理**：

| 情况 | 行为 |
| --- | --- |
| 新旧目录都存在 | **不动**，用新目录，日志警告「检测到两个数据目录，请确认保留哪个」 |
| 旧目录存在但里面没有 `workbench.db` | 不动，视为残留，正常建新库 |
| rename 失败（权限/占用） | **弹窗**说明原因和手动处理步骤，不要静默启动成空库 |
| 已经有 `.adopted-from-galley` 标记 | 跳过，幂等 |

### 3.3 与「官方版共存」冲突问题的联动

这一步顺带解决了之前的 043–046 迁移号冲突：

- 官方版（`app.galley`，迁移到 53）用户升级 Sirius → 数据被接管到 `app.sirius`
- Sirius 的迁移号必须**避开官方号段**（见 3.4）
- 之后官方版和 Sirius 各自独立，**不再共用目录**，冲突从根上消失

### 3.4 迁移号必须重排（与改名同批做）

Sirius 的 `core/migrations/` 必须与官方 `app.galley` 的号段**完全不相交**：

- 官方：1..40, 42..53
- 我们当前：1..40, 42..46（43–46 内容不同！）
- **Siirius 做法**：把 43–46 重编号为 **143–146**，并新增 **147 = sirius 品牌迁移**（无 SQL，只写标记）

这样即使将来有人把两个库混用，sqlx 也不会把对方的 43 当自己的 43。

### 3.5 更新通道切换（必须同步，否则 0.6.6 用户收不到）

现状：`check_available_update` 读编译期环境变量
`GALLEY_UPDATER_PUBKEY` / `GALLEY_UPDATER_ENDPOINT`（`core/src/app_update.rs:318`），
由 `.github/workflows/release.yml` 从 GitHub 仓库变量注入。

**切换步骤**：

1. **保留** `GALLEY_UPDATER_PUBKEY`（同一把签名密钥，否则老客户端验不过新包）
2. **保留** `GALLEY_UPDATER_ENDPOINT` 指向的 `latest.json` 地址（同一 URL）
3. `latest.json` 里发布 Sirius 版本 → **0.6.6 用户的 updater 会正常下载安装**

> ⚠ **关键风险点（已核对 tauri-plugin-updater 2.10.1 源码）**：`updater.rs` 里只读取
> `app.package_info().name` / `.version` 做版本比较，**没有任何 identifier / bundle_id 校验**。
> 所以 0.6.6 用户点「检查更新」会直接装上 Sirius 包，旧 App 被替换。
> 这正好是我们需要的升级路径——但**前提是 3.2 的数据接管代码已经在 Sirius 包里**，
> 否则就是静默丢数据事故。
>
> **发布顺序硬约束：先合入 3.2 的数据接管 + 3.4 的迁移重排，再改 identifier，最后才发版。**
> 任何一步顺序错了都会让现有用户丢数据。

---

## 4. 执行计划（分 5 个阶段，每阶段可独立验收）

### 阶段 0：准备（不改代码，先止血）

- [ ] 把当前 `latest.json` 备份一份（回滚用）
- [ ] 记录当前 stable 版本号（1.0.1）
- [ ] 在测试机准备一份 0.6.6 真实数据目录样本

### 阶段 1：数据接管（先做，最关键）

- [ ] `core/src/app_paths.rs` 加 `LEGACY_APP_IDENTIFIER`
- [ ] `core/src/app_setup.rs` 加 adopt 逻辑（在 sqlx 打开 DB 之前）
- [ ] 写单元测试：`adopt_legacy_dir_renames_once`、`adopt_skips_when_both_exist`、
      `adopt_fails_loudly_on_permission_error`
- [ ] **验收**：用 0.6.6 数据样本跑，确认 `app.galley` 被重命名为 `app.sirius`，
      历史会话全部可见

### 阶段 2：迁移号重排

- [ ] `core/migrations/` 43–46 → 143–146（`git mv`，内容不变）
- [ ] 新增 `147_sirius_brand.sql`（只写标记表，无结构变更）
- [ ] **验收**：全新安装能建库；从 0.6.6 数据升级后能启动

### 阶段 3：身份与文案

- [ ] `core/tauri.conf.json`：`productName: Sirius`、`identifier: app.sirius`
- [ ] `core/src/app_paths.rs:13`：`APP_IDENTIFIER = "app.sirius"`
- [ ] GUI 文案替换（`gui/src/i18n/locales/*.ts` 等），**排除**协议字符串
- [ ] `core/src/app_setup.rs:189` 弹窗文案
- [ ] **验收**：全新安装显示 Sirius；窗口标题、关于页、安装包名都是 Sirius；
      0.6.6 升级后数据还在

### 阶段 4：仓库与发布

- [ ] GitHub 仓库改名 `Cc-kris/galley` → `Cc-kris/sirius`（GitHub 自动重定向旧地址）
- [ ] 更新 `origin` remote URL
- [ ] `upstream` 保留（仍跟踪官方）
- [ ] `.github/workflows/release.yml` 里 `galley-update-channel` 分支名、artifact 名
      （**仓库变量 `GALLEY_UPDATER_*` 保留原名**，改了老客户端会失效）
- [ ] 打 tag `v2.0.0`（大版本号，因为 identifier 变了）
- [ ] Release 说明里写清楚升级路径

### 阶段 5：验证与回滚预案

- [ ] 三平台安装包冒烟：全新安装 / 0.6.6 升级 / 1.0.1 升级
- [ ] 回滚方案：保留旧 `latest.json`，若出问题把 endpoint 指回旧版本
- [ ] **发布后 24 小时观察**：崩溃率、用户反馈

---

## 5. 风险清单

| 风险 | 等级 | 缓解 |
| --- | --- | --- |
| 数据接管没做就发版 → 用户丢数据 | **致命** | 阶段 1 必须先于阶段 3 合入；发版前用真实样本验收 |
| 更新通道变量改名 → 老客户端收不到更新 | 高 | `GALLEY_UPDATER_*` 仓库变量**保持原名** |
| 全局替换误伤标识符（如 `galley_core_lib`） | 中 | 用 `\bGalley\b` 单词边界；改完 `cargo check` + `pnpm build` |
| GitHub 改名后旧链接失效 | 低 | GitHub 自动重定向；README 里更新链接 |
| macOS 签名/公证身份变化 | 中 | identifier 变了要重新配 provisioning profile，需实测 |
| 用户同时装了官方版和 Sirius | 低（改后不再冲突） | 数据目录已分离，各自独立运行 |

---

## 6. 需要你拍板的 3 件事

1. **版本号**：`v2.0.0`（推荐，identifier 变了属于破坏性变更）还是继续 `1.x`？
2. **GitHub 仓库**：改名为 `sirius`，还是新建仓库迁移（保留旧仓库只读）？
3. **官方版共存**：改名后是否还允许与官方 `app.galley` 安装在同一台机器上？
   （技术上可以，但会让用户困惑，建议文档里写「二者互不影响，但请勿混用数据」）

---

## 附：一句话给未来的自己

**改 identifier 而不做数据接管 = 静默清空所有用户数据。**
必须「先接管（rename app.galley→app.sirius）→ 再改身份」，且迁移号避开官方 43–53 号段。
