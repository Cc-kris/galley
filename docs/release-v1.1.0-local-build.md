# Sirius v1.1.0 发版记录（2026-12-09）

## 结果
- tag `v1.1.0` → commit `b299d908`（main 合并点），产物均由该 commit 构建
- 后续修复 commit `c83a392d` 已推 main，仅含发布脚本修复，不影响 App 代码
- GitHub Release **v1.1.0 为 DRAFT**，9 个资产已上传（待用户点击 Publish）

## 资产清单（release 上传）
| 文件 | 大小 |
| --- | --- |
| Sirius_1.1.0_macOS_aarch64.dmg | 96M |
| Sirius_1.1.0_macOS_aarch64.app.tar.gz (+.sig 404B) | 95M |
| Sirius_1.1.0_macOS_x64.dmg | 101M |
| Sirius_1.1.0_macOS_x64.app.tar.gz (+.sig 404B) | 99M |
| Sirius_1.1.0_Windows_x64-setup.exe (+.sig 416B) | 62M |
| latest.json | 1.8K（darwin-aarch64 / darwin-x86_64 / windows-x86_64，version 1.1.0）|

本地副本：`artifacts-local/{aarch64,x86_64}-apple-darwin/`

## 阻塞与根因（重要，勿重走）
1. **GitHub macOS runner 不可分配**：本账号 macos-15 job 全部 steps=0、排队 15 分钟被 `cancelled`（12:54:34→13:09:36），check.yml 里 x86_64-apple 也连续 3 次同样现象。与代码无关，只能本机出包。
2. **cryptography 51.0.0 无 macOS x86_64 wheel**（50/49 也没有），Intel mac 链回退源码编译 → `openssl-sys` 失败。含 x86_64 的 universal2 wheel 最后是 **48.0.0**（3 秒装好，wecom-aibot-sdk 要求 >=43 满足）。v1.0.1 曾成功发过 Intel 包 → 这是 v1.1.0 新回归。
3. **updater 签名**：`TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""` 必须**显式设为空串**；不设该变量时 tauri 转交互式读取密码，报 `Device not configured`。私钥 `/Users/mac/Documents/GAdocs/galley-release-key/galley.key`（348 字符 base64 单行，不加引号原样 cat，公钥与仓库 var `GALLEY_UPDATER_PUBKEY` 完全一致）。
4. **generate-tauri-update-manifest.mjs 硬编码 `Galley_` 前缀**，产品改名 Sirius 后匹配不到任何产物；已改为从 `core/tauri.conf.json` 的 `productName` 动态推导。

## 本机出包命令顺序（每 arch）
```
./scripts/bundle-python.sh <mac-arm64|mac-x64>   # 覆盖写 core/python-bundle，两 arch 必须串行
node scripts/check-managed-ga-payload.mjs
./scripts/prepare-cli-sidecar.sh --target <triple>
# tauri build（gui 目录，带 TAURI_SIGNING_* 环境变量）
./scripts/rename-artifact.sh <triple>            # 插入 macOS 段
node scripts/generate-tauri-update-manifest.mjs --artifacts <dir> --repo Cc-kris/galley --tag v1.1.0 --out <dir>/latest.json
```
环境：`export PATH="$HOME/.cargo/bin:$PATH"`（rustup 版才能交叉编译；Homebrew cargo sysroot 仅 aarch64）。node/pnpm 需 `zsh -lc`。

## 升级路径注意
应用标识/产品名改为 `Sirius`（数据目录 `app.sirius`），旧 Galley 用户不会自动跨版本更新，需手动装一次。

---

## 附：旧数据迁移（app.galley → app.sirius）验证记录（2026-12-09）

代码：`core/src/legacy_migration.rs`，Tauri command `probe_legacy_migration` / `run_legacy_migration`（`core/src/lib.rs:277-278`）。

要点：
- 旧目录 = `BaseDirs::config_dir()/app.galley`（macOS: `~/Library/Application Support/app.galley`）
- 排除 `EXCLUDED_DIRS = managed-ga-state/temp`（:187）
- 只复制不删除；已有文件不覆盖（`copy_files_never_overwrites_what_is_already_there`）
- 数据库导入幂等（`import_database_is_idempotent`），二次运行补新增并保留本地编辑
- **启动时不自动迁移** —— 必须在 设置 → 运行环境 →「从 Galley 迁移」手动点一次
  （`gui/src/components/screens/settings/runtime/LegacyMigrationSection.tsx`，挂在 `SettingsRuntime.tsx:181`）

验证方式：`cd core && cargo test --lib legacy_migration -- --test-threads=1` → 10 passed。
本机真实旧库：`workbench.db` 814M / 33 表 / sessions 464 / messages 76001。
release notes 已加「⚠️ 从旧版 Galley 升级的用户请先读这里」三段式指引（`gh release edit --notes-file`）。

### 真机全量演练结果（2026-12-09，`examples/migrate_e2e`）

做法：把真实 `app.galley`（3.5G）迁到 `/tmp/mig_e2e/app.sirius`，验完即清理，**未触碰正在使用的 `app.sirius`**。

| 项目 | 结果 |
| --- | --- |
| sessions | 464 → 464，缺失 0 |
| messages（截止时刻边界内） | 76048 → 76048，缺失 0 / 多余 0 |
| 重复 id | 0 组 |
| 正文抽检 | 8/8 完全一致 |
| 文件 | 34632 个 / 2441.1MB，缺失 0 |
| conversation-attachments | 94 个 / 11.1MB，逐一对齐 |
| 幂等重跑 | 再跑一次仍 76056 条（无重复）、464 会话、缺失 0 |

**避坑：不要用裸 count 判断迁移是否丢数据。**
1. 源库在主应用运行时持续写入（实测 76050→76051→76052)，两边计数永远对不齐 → 用「迁移截止时刻（目的库 max(created_at)）为界的 id 集合」比对。
2. `messages_fts` 行数天然小于 `messages`（源库自身就是 57397 vs 76051）——FTS 只是索引，覆盖比例不变即正常；用 `INSERT INTO messages_fts(messages_fts) VALUES('integrity-check')` 验完整性。
3. `messages_fts_data` / `_idx` / `_docsize` 等影子表行数是内部 B-tree 结构，**不能**做源目对比。
   —— 实测踩到：5 轮比对里影子表 `_data` src=90009 / dst=20814，看着像丢了三分之二，其实只是两端 FTS 段的压缩/合并状态不同，`integrity-check` 通过即正常。

**已修 bug（v1.1.1 合入）：重复「同步新增数据」会让全文索引条目翻倍。**
`INSERT OR IGNORE` 只在目标表有 UNIQUE 约束时才去重；普通表有主键，FTS5 虚拟表没有，所以第二次同步把 57411 条索引整批再插一遍（→ 114822，57411 组重复），搜索结果每条命中出现两次，且影子表被跳过所以任何行数检查都看不出异常。
修法：对虚拟表按自然键（`message_id`，退回 `id`）加 `NOT IN` 子查询过滤；回归测试 `a_second_run_does_not_duplicate_full_text_index_rows` 同时断言「索引不累积」和「新增消息仍能同步进来」。
**验证 FTS 别只看比例**：翻倍后比例是 1.509，单独的覆盖率断言反而会误判成「数据更多」；必须断言 `count(*) == count(distinct message_id)`。
