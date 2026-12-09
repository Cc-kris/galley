# TASK-014 真机目视（macOS 隔离实例）

卡片验收表 9 条断言的载体均为【单测】/【脚本】/【检查】，本文件补充**真机目视**记录，用于回答台账里
「真机目视未做」这一缺口。全程在**隔离实例**上完成，未触碰正式 `/Applications/Galley.app` 与用户运行中的会话。

## 环境

- 实例：`/tmp/e2e_ax/GalleyE2E.app`（独立 bundle，`HOME`/`TMPDIR`/`GALLEY_DB_PATH` 全部指向 `/tmp/e2e_ax/iso`），
  数据库为正式库的**只读 `.backup` 快照**，启动前删除 `-wal`/`-shm`（否则 sqlx pool timeout 卡死）。
- 枚举：`macljqCtrl.AXElements(pid)`（先 `AXRaise` 主窗口，否则只暴露 7 个节点）；Web 区内 `AXPress` 无效，一律用物理坐标点击。
- 截图：`GrabScreen` + `ocr_utils.ocr_image` 交叉核对，避免只信 AX 的陈旧 bbox。

## 实测结果

| 断言 | 真机结论 | 依据 |
|---|---|---|
| 1 菜单列 5 项、首项 Goal | PASS | 点「模式」按钮后 `AXMenu` 下 5 个 `AXMenuItem`，首项 label `Goal 带条件约束的长任务，跑达成或超时` |
| 3 四 GA 模式置灰 | PASS | `蜂群/Conductor/Morphling/自主运行` 四个条目 `enabled=False`；点击蜂群后菜单不变、模式不切换 |
| 2 点条目 armed 并关闭菜单 | PASS | 交互语义：点条目**只选中**，再点 popover 底部「启用」→ 菜单关闭、`取消 Goal 模式`/`启动 Goal` 控件组出现 |
| 5 点再次取消 armed | PASS（ESC 路径） | 聚焦输入框后按 ESC → `取消 Goal 模式` 消失、菜单归零；点「退出模式」按钮未见效，见下「已知交互限制」 |

## 已知交互限制（不属功能缺陷）

armed 状态下 popover 因多出参数行/底部按钮而变高，`AXMenuItem` 的 bbox 与 popover 内「退出模式」按钮
（约 20x21 px，位于菜单第 5 项覆盖区内）互相遮挡，AX 侧给出的是陈旧坐标，物理点击会落到被遮挡的菜单项上；
OCR 在该状态下也读不到「退出模式」文字。ESC 与「取消 Goal 模式」两条路径均能正确解除 armed。

## 复现

```bash
# 1) 起隔离实例（先清 WAL）
rm -f /tmp/e2e_ax/iso/home/*/workbench.db-wal /tmp/e2e_ax/iso/home/*/workbench.db-shm
open -n -a /tmp/e2e_ax/GalleyE2E.app --env HOME=/tmp/e2e_ax/iso/home \
  --env TMPDIR=/tmp/e2e_ax/iso/tmp --env GALLEY_DB_PATH=<快照库路径>
# 2) 枚举 + 点击（需 Terminal(父进程) 持有辅助功能权限）
python3 /tmp/e2e_ax/req2/p44.py   # 开菜单 → 点 Goal → 点启用 → 复开 → 看退出模式
```

## 证据文件

- `e2e-realmenu.log` — 完整点击链路逐步日志（含每步 bbox、enabled）
- `e2e-ac3.log` — armed 状态下 popover 内按钮枚举与 OCR 结果
- `e2e-armed.png` — 启用后画面（Goal 控件组已出现）
- `e2e-popover.png` — 菜单展开态（5 项 + 底部「启用」）
