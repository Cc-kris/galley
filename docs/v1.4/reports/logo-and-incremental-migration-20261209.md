# 2026-12-09 收尾5 FINDINGS（logo + 二次迁移）

## 一、logo 根因与修复（实锤）

### 根因
- 旧 `/Applications/Sirius.app/Contents/Resources/icon.icns` == repo 里的旧 `core/icons/icon.icns`
- 该 icns 的 ic10(1024) 实心板 bbox 为 x[156,864] y[132,1016] → 四周大片透明，这就是"没铺满 / 像加了个框"的来源
- 那张旧图是 v0.6.2 时期的"浅色圆角板 + 内嵌深蓝 logo"，平均色 RGB(217,182,131)
- 新的满画布母版 `assets/sirius-icon-1024.png` 一直存在，但**从未生成进 `core/icons`**

### 修复
- 用母版重生成 `core/icons` 全套（备份在 `/tmp/icon-backup`），再 `tauri build` 重新打包
- 实测三份 icns（release bundle / Galley-v14-check.app / Sirius.app）的 ic10 全部为 1024x1024、**边距 L0 R0 T1 B0**、平均色 RGB(22,40,79)
- alpha==0 的像素仅 3.4%（只有四角圆角），四周无留白
- 校验方法：解出 icns 的 ic10 看实心板边距，边距应 ≈0

## 二、二次迁移：改成"增量同步，绝不覆盖"

### 三层实现（core/src/legacy_migration.rs）
1. `SourceFingerprint { db_size, db_mtime, files, bytes }` 写进 marker，记录上次运行时旧目录的规模
2. 纯函数 `classify_marker(marker, current) -> MarkerVerdict`：
   - `FirstRun` —— 没有 marker，首次迁移
   - `AlreadySynced` —— 指纹一致，按钮隐藏，提示"上次迁移后旧数据没有变化"
   - `OutOfDate` —— 旧 app 又写了数据（或 marker 早于指纹功能），给"同步新增数据"按钮
3. `probe` 返回 `incremental: true`；GUI `LegacyMigrationSection`（第 128 行）按它切换文案与图标

### 文案（zh / en 都有）
`syncAction` 同步新增数据 ／ `syncing` 正在同步… ／ `syncHint` 只补齐新增、不覆盖不删除 ／ `syncDoneHint` 同步完成，新增的会话与文件已补齐

### 底层机制（原来就有，这次只是放开拦截）
- 数据库：行级 `INSERT OR IGNORE`
- 文件：仅当目标不存在时才 copy（`if !to.exists()`）
- 迁移结束重写 marker 的指纹

## 三、验证（全部跑出来的，不是读码）

### 单元测试 `cargo test --lib legacy_migration` → 10 passed
- `classify_marker_covers_first_run_unchanged_and_grown`（三分支）
- `copy_files_never_overwrites_what_is_already_there`（文件只增不改）
- `a_second_run_adds_new_rows_and_keeps_local_edits`（DB 只增不改）
- `import_database_is_idempotent`（幂等）

### 真机 E2E 双跑（headless 驱动 `core/examples/migrate_e2e.rs`）
用本机真实 Galley 库（810MB 快照）做源，空目录做目标：

第一轮（首次迁移）
```
rows imported: 133018
marker: true
```

然后刻意制造"旧 Galley 又产生数据"：
- 源库插入新会话 `s-NEW-AFTER-SYNC` + 2 条消息
- 源库新增文件 `b.txt`
- 源库篡改 `a.txt`（检验目标不被覆盖）
- 目标库手动改一条标题为 `LOCAL-EDIT-KEEP-ME`（检验本地编辑不被冲掉）

第二轮（同步）
```
existing target: reusing schema, this is a sync run
rows imported: 57186
```

最终核对结果

| 检查项 | 结果 |
|---|---|
| sessions 源/目标 | 460 / 460 ✅ |
| messages 源/目标 | 75218 / 75218 ✅ |
| 新会话是否补进来 | 1 条 ✅ |
| 新会话的消息 | 2 条，内容正确 ✅ |
| 本地编辑 `LOCAL-EDIT-KEEP-ME` | 保留 ✅ |
| `a.txt`（源已改） | 仍是 `old-file-A`，**未被覆盖** ✅ |
| `b.txt`（源新增） | `new-file-B`，已补进来 ✅ |
| `PRAGMA foreign_key_check` | 0 条违规 ✅ |
| marker 指纹 | 已刷新为 `849121280:1796803424:3:48` ✅ |

**结论：第二次点击是增量同步（只补新增），不是覆盖。**

## 四、踩坑记录
1. 中文字面量查 release 二进制要用 Python `bytes.count`，`grep -a` 不可靠（Tauri 把前端资源压缩内嵌）
2. `codesign --force --deep --sign -` 会改写二进制 sha，不能靠 sha 判断部署版本
3. `npx tsc | head` 拿到的是 `head` 的退出码，会伪造成功；必须 `> file 2>&1; echo $?`
4. `migrate_e2e.rs` 原来无条件重放建表迁移，对已存在的目标库会报 `table projects already exists`；已改为检测到已有表就跳过（真正的产品路径由 tauri-plugin-sql 按版本号跳过，不受影响）
5. `ComposerModeMenu.tsx` 有个未使用的 `hasParamStep` 变量阻塞 tsc，已删除（`modeHasParamStep` 的 import 仍被第 266 行使用，保留）
