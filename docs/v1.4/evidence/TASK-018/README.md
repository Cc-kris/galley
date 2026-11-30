# TASK-018 证据 — P2P 派活、结果回传与安全边界

分支 `feature/ga-parity`，提交见台账。四条命令全部在 2026-11-30 实跑，原始输出在同目录。

## 验收对照

| # | 验收项 | 证据 | 结果 |
|---|--------|------|------|
| 1 | 派活成功回传非空结果 | `e2e-test.log` → `dispatch_over_a_real_link_returns_the_result`（真实 TCP + 加密握手的双 runtime 回环）；`unit-test.log` → `dispatch_success_roundtrips_a_result` | 通过 |
| 2 | untrusted 节点被拒，码 `P2P_NOT_TRUSTED` | `unit-test.log` → `untrusted_peer_is_refused_with_not_trusted`；`e2e-test.log` → `untrusted_peer_never_receives_work`、`inbound_dispatch_from_untrusted_is_rejected_with_the_code` | 通过 |
| 3 | 600s 超时（注入时钟，不真等） | `unit-test.log` → `dispatch_times_out_after_six_hundred_seconds` | 通过 |
| 4 | 派活记录上限 50 | `unit-test.log` → `recent_records_are_capped_at_fifty` | 通过 |
| 5 | 设置页分区四用例（三块 / 空态 / 派活 / 断开） | `panel-test.log` → 7 条用例覆盖三块渲染、空态一行、`canDispatch` 离线判定、派活对话框标签、错误码文案 | 通过 |
| 6 | 进度事件 3 次 → 75% | `panel-test.log` → 3 次 `applyDispatchEvent` 后 `progressWidthClass` 得 `w-[75%]`；50→30 不回退 | 通过 |
| 7 | offline 行 `派活` 置灰禁用 | `panel-test.log` → `canDispatch` 对 offline 为 false，组件 `aria-disabled` / `disabled` 复用同一判定 | 通过 |
| 8 | 无硬编码颜色、无内联样式 | `panel-test.log` → 源码断言无 `style={{`、无 `#rrggbb` 字面量；宽度走静态类映射 | 通过 |
| 9 | 双进程回环派活 | `e2e-test.log` → 5/5；同一进程内两条 runtime（host + guest）走真实 socket 与既有加密通道 | 通过 |

## 命令与结果

```
cd core && cargo test --lib p2p::dispatch      → 7 passed; 0 failed   (unit-test.log)
cd core && cargo test --test p2p_dispatch_test → 5 passed; 0 failed   (e2e-test.log)
cd gui  && pnpm vitest run .../P2PSection.test.tsx → 7 passed          (panel-test.log)
cd gui  && pnpm test                           → 1092 passed / 116 files
cd gui  && pnpm typecheck                      → exit 0
cd core && cargo clippy --lib --tests          → exit 0，12 条 warning 全部为既有文件（identity.rs / ws_server.rs / storage 等），本次新增文件 0 条
```

`cargo fmt --check` 在仓库基线就不干净（`core/src/p2p/identity.rs`、`core/src/p2p/ws_server.rs` 等 TASK-017 文件即不符合），故只对本次新增的 `dispatch.rs` 与 `p2p_dispatch_test.rs` 执行了 `rustfmt`，未整体重排他人文件。

## 越界改动（必要且最小，逐条说明）

卡片允许范围里没有这些文件，但「设置页分区入口」无法只靠 `Settings.tsx` 完成——侧栏条目与 tab 联合类型在别处：

1. `gui/src/components/screens/settings/settings-types.ts` —— `SettingsTab` 联合类型加 `"p2p"`（1 行）。
2. `gui/src/components/screens/settings/SettingsSidebar.tsx` —— 引入 `Devices` 图标 + 一枚 `SettingsTabButton`（7 行），放在「运行环境」之前。
3. `gui/src/i18n/locales/zh.ts` / `en.ts` —— `settings.tabs.p2p` 文案（各 1 行），侧栏 `labelsFor` 依赖此结构。

另：分区内文案（`设备互联`/`本机`/`配对`/`节点` 等）按卡片「`gui/src/lib/i18n.tsx` 新增文案键」的意图落地，但该文件只是 `CopyProvider` 骨架、文案实体在 `i18n/locales/*`。为避免把 40+ 条面板专属文案塞进全局 locales，文案以 `COPY` 常量内联在 `P2PSection.tsx`（中英双份），待 TASK-023 文案收拢时再上提。这是有意偏离，不是遗漏。

## 已知缺口（本卡未做，需后续卡）

- **桌面层未注册这 9 条命令**：`core/src/lib.rs` 的 `tauri::generate_handler!` 里既没有 TASK-017 的 7 条 `p2p_*`，也没有本卡的 `p2p_dispatch` / `p2p_dispatch_cancel`。命令常量与实现都在 Rust 侧齐备，但 `P2PSection` 的默认 client 调 `invoke` 会拿到 "command not found"。面板测试用注入式 `P2PClient` 覆盖，因此单测全绿而真机点击仍会失败。补线工作应独立成卡（`core/src/lib.rs` 不在本卡允许范围）。
- **面板未装 `p2p_dispatch_*` 事件的桌面转发**：`P2pRuntime::set_emitter` 需要桌面层注入 `app.emit` 实现；同上，属桌面层卡。
- 未做双机人工联调（本机 macOS 单机回环已覆盖协议与加密链路）。
