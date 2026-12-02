# TASK-025 打包依赖：三平台 SDK 与组网加密库（F-08 + E-10）

| TASK-025 | P0 | 检查/后端工具卡 | galley @ feature/ga-parity（`/Users/mac/Documents/Dev/galley`） | TASK-019 已交付、TASK-020 已交付 |

> 状态：已验收（合并 `774fa033`）。完整验收记录见 `docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`；卡内 `[ ]` 为设计期验收项，未逐条勾选以免夸大验证范围。

- 对应 REQ：F-08（SDK 打包依赖）+ E-10（组网依赖打包）
- **允许改动范围**（仅限以下文件，其余禁改）：
  1. `scripts/bundle-python.sh`、`scripts/check-bundled-python-managed-ga.sh`、`scripts/check-managed-ga-payload.mjs`
  2. `runner/im_dependencies.py`、`runner/managed_im_supervisor.py`
  3. 测试文件：`runner/tests/test_im_dependencies.py`（新建）
  4. 验收留档：docs/v1.4/evidence/PAR-v1.4-gap-acceptance/acceptance-20261202.md`（本轮统一验收留档）
- **环境与测试**：runner 测试用 `uv run --no-project --python 3.12 --with pytest --with anyio python -m pytest runner/tests -q`（3.9 跑不了 runner/ipc.py 的 3.10 语法）；node 脚本必须 `zsh -lc` 执行。
- **一句话任务**：把 `qq-botpy==1.2.1`、`dingtalk-stream==0.24.3`、`wecom-aibot-sdk==1.0.8`、`cryptography==51.0.0` 钉版本写进 `scripts/bundle-python.sh` 打包清单，并让 runner 依赖探测覆盖这四包。

# 第一部分：需求描述

## 1.1 原始需求（逐字）

> 出处：《Galley v1.4 功能清单》F-08 + E-10（仅作追溯标注，内容已完整）。
> F-08 原文：`qqapp.py:10` / `dingtalkapp.py:10` / `wecomapp.py:26` 均 import 这些库，三平台 SDK 未进 `scripts/bundle-python.sh`，打包版发布会缺库。
> E-10 原文：`scripts/bundle-python.sh` 无 `cryptography` / 组网新增依赖，需与 F-08 一并改清单并跑打包校验。

## 1.2 页面结构

不适用（本卡无 UI；GUI 降级块见 TASK-026）。

## 1.3 交互说明

不适用（本卡无 UI）。

## 1.4 业务逻辑

- 打包清单格式：`scripts/bundle-python.sh` 第 40-43 行必须各含一个 `name==version` 字符串：`qq-botpy==1.2.1`、`dingtalk-stream==0.24.3`、`wecom-aibot-sdk==1.0.8`、`cryptography==51.0.0`。
- import 断言：`scripts/check-bundled-python-managed-ga.sh` 第 146 行必须含 `import botpy, dingtalk_stream, wecom_aibot_sdk, cryptography`，任一包缺失即非零退出。
- 包名 → import 名固定：`qq-botpy`→`botpy`、`dingtalk-stream`→`dingtalk_stream`、`wecom-aibot-sdk`→`wecom_aibot_sdk`、`cryptography`→`cryptography`。
- `probe_platform("qq"|"dingtalk"|"wecom")` 逐包尝试 import，返回 `{module, ok, version, error}` 列表；`dependency_error(platform)` 返回首条缺失项描述，全部就绪返回 `None`；未知平台返回空列表不抛异常。

## 1.5 视觉风格

不适用（本卡无 UI）。

## 1.6 文案（逐字，一字不差）

不适用（本卡无新增用户可见字符串）。

## 1.7 接口契约

- `runner/im_dependencies.py` 导出：`probe_dependency(name) -> dict`、`probe_platform(platform) -> list[dict]`、`dependency_error(platform) -> str | None`、`main(argv) -> int`。
- 脚本契约：`python3 runner/im_dependencies.py --probe <platform>` 每包一行 JSON，退出码 0 = 全部就绪，1 = 有缺失。
- 打包清单契约：包名元素格式为 `name==version`。
- 跨卡契约：TASK-026 降级块消费 `dependency_error` 的返回文案，契约先行冻结。

## 1.8 边界与异常

- [ ] 包未安装：`probe_dependency` 返回 `ok=False` 且 `error` 含异常类名，不抛异常冒泡。
- [ ] 多包同时缺失：`dependency_error` 只返回首条。
- [ ] 未知平台：`probe_platform("unknown")` 返回空列表，不 KeyError。
- [ ] 打包目录缺失：校验脚本非零退出并打印缺失路径，不静默通过。

## 1.9 禁止事项（含"明确不做"）

- 不改允许改动范围外任何文件；不顺手升级其它依赖版本。
- 不做自动安装（应用不替用户装包）。
- 测试失败不得改期望迎合实现；包名/版本与上游发布不一致 → 停下报告 lead。

# 第二部分：任务细项

第1步：在 `scripts/bundle-python.sh` 打包清单加入四包并钉版本；做完标志：`grep -cE 'qq-botpy|dingtalk-stream|wecom-aibot-sdk|cryptography' scripts/bundle-python.sh` 输出 4。

第2步：在 `scripts/check-bundled-python-managed-ga.sh` 加内联 import 断言（第 146 行）；做完标志：脚本在完整 bundle 上退出码 0。

第3步：新建 `runner/im_dependencies.py`（probe_dependency / probe_platform / dependency_error / main）；做完标志：`python3 runner/im_dependencies.py --probe qq` 可跑（输出 JSON + 退出码 0）。

第4步：在 `runner/managed_im_supervisor.py` 用 `dependency_error` 替换平台启动错误分支；做完标志：缺包时启动返回同一文案。

第5步：编写并运行 `runner/tests/test_im_dependencies.py`（3 用例：probe_dependency 缺失 / 多包缺失取首条 / 未知平台空列表）；做完标志：3/3 通过。

第6步：跑 `zsh -lc 'node scripts/check-managed-ga-payload.mjs'` 与全量 pytest；做完标志：前者输出 `[managed-ga-payload] OK`，后者 581 passed。

# 第三部分：验收标准（单测导向）

完成规则：每条 = ①量化 ②证据产物 ③验证载体，三缺一不准写进清单。

- [ ] 断言：打包清单含四个钉版本包｜量化：`grep -cE 'qq-botpy|dingtalk-stream|wecom-aibot-sdk|cryptography' scripts/bundle-python.sh` 输出 = 4｜证据：`docs/v1.4/evidence/PAR-F08E10F09/bundle-runtime.txt`｜载体：【脚本】
- [ ] 断言：校验脚本 import 四包成功｜量化：退出码 = 0，输出含 `OK`｜证据：`docs/v1.4/evidence/PAR-F08E10F09/bundled-smoke.txt`｜载体：【脚本】
- [ ] 断言：`test_im_dependencies.py` 3 用例全通过｜量化：3/3 PASS，0 FAIL｜证据：`docs/v1.4/evidence/PAR-F08E10F09/pytest-final.txt`｜载体：【单测】
- [ ] 断言：runner 全量回归无新增失败｜量化：581 passed（基线 dfa53a89 为 574），5 项环境失败与基线逐条相同｜证据：`docs/v1.4/evidence/PAR-F08E10F09/pytest-final.txt`｜载体：【单测】
- [ ] 断言：managed-ga payload 校验通过｜量化：输出 `[managed-ga-payload] OK`，退出码 0｜证据：`docs/v1.4/evidence/PAR-F08E10F09/payload-final.txt`｜载体：【脚本】
