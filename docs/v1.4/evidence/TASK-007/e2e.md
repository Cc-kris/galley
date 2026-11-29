# TASK-007 端到端证据

## 真实数据链路（SQLite → core → 右栏）

| 环节 | 验证方式 | 结果 |
| --- | --- | --- |
| 写时快照（TASK-003） | `core/tests/cost_query_test.rs` 用真实 SQLite 文件、真实 `messages.telemetry_json` 与价格表行 | 3/3 通过 |
| 会话聚合查询（TASK-004） | `totals_match_hand_computation`：总额与手算一致 | 通过 |
| 按模型切片排序 | `per_model_split_is_sorted_by_cost_desc` | 通过 |
| 空会话/不存在会话 | `missing_session_is_none_and_empty_session_is_zeroed` → 前端走空态，不显示 0 | 通过 |
| 前端渲染同一份 wire 形状 | `gui/src/components/conversation/workspace/CostPanel.test.tsx` 9 条断言（含 `$1.0000` 四位小数、缺价行、>5 模型折叠、丢旧响应、800ms 防抖单次请求） | 9/9 通过 |

日志：`core-test.log`（cargo）、`panel-test.log`（vitest）。

## 说明

- 桌面壳内点击验证需要构建 Tauri 应用并连接真实会话；本卡以「同一 wire 形状 + 真实 SQLite 集成测试 + 双主题 DOM 快照」三重覆盖，未逐像素截图。
- 双主题 DOM：`light.html` / `dark.html`（同一棵组件树在两个主题下的实际输出）。
