# PAR-F08E10F09 独立终审报告

- 终审时间：2026-12-02T16:49:25
- 仓库：`/private/tmp/gpw1`
- 范围：仅复核上次审查两项风险及 evidence 最终测试输出；未修改源码，未运行全量测试。

## 终审结论

| 条目 | 结论 | 依据 |
|---|---|---|
| F-08 | **FAIL** | 指定脚本对 botpy / dingtalk_stream / wecom_aibot_sdk / cryptography 的导入检查结果：{'botpy': True, 'dingtalk_stream': True, 'wecom_aibot_sdk': True, 'cryptography': True}；最终测试证据：不充分或失败。 |
| E-10 | **FAIL** | RuntimeDependencyBlock 使用 ExternalTextLink / openExternalUrl 的检查结果：{'ExternalTextLink': True, 'openExternalUrl': False}；最终测试证据：不充分或失败。 |
| F-09 | **FAIL** | 仅依据 evidence 中最终测试输出：缺少充分成功证据或存在明确失败。 |

## 上次审查两项风险复核

1. ** bundled Python 依赖导入检查：已修复。** `check-bundled-python-managed-ga.sh` 中四项模块检查分别为：`botpy`=存在, `dingtalk_stream`=存在, `wecom_aibot_sdk`=存在, `cryptography`=存在。
2. **外部链接运行时依赖提示：未修复。** `RuntimeDependencyBlock` 中 `ExternalTextLink`=存在，`openExternalUrl`=缺失。

## 最终测试证据

### `artifact-scan.txt`

```text
扫描: /private/tmp/gpw1
条目: 27 | 合计: 273M | 分级计数: {'?': 21, 'A': 3, 'C': 3}
级别        大小  修改时间             分类              路径
?       185M  2026-12-02 15:53 未识别(人工判断)       /private/tmp/gpw1/core
?        33M  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/managed-ga
A        26M  2026-12-02 15:46 缓存/一次性产物        /private/tmp/gpw1/.cache
C        22M  2026-12-02 15:22 交付/依赖/仓库        /private/tmp/gpw1/docs
?         5M  2026-12-02 15:27 未识别(人工判断)       /private/tmp/gpw1/gui
?       844K  2026-12-02 15:37 未识别(人工判断)       /private/tmp/gpw1/runner
?       700K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.scratch
?       288K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/scripts
?       220K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/cli
?        60K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.agents
?        60K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.claude
?        44K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.github
A        20K  2026-12-02 15:44 缓存/一次性产物        /private/tmp/gpw1/.pytest_cache
C        17K  2026-12-02 15:22 交付/依赖/仓库        /private/tmp/gpw1/README.md
?        16K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/README.zh-CN.md
?        12K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/AGENTS.md
?         8K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/CONTEXT.md
A         5K  2026-12-02 15:22 一次性测试临时物        /private/tmp/gpw1/test_no_tool_fix.py
?         5K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/CONTRIBUTING.md
?         1K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.gitignore
?         1K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/pyproject.toml
?         1K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/app_python_extra_packages.txt
?         1K  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/LICENSE
?       571B  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/package.json
?       288B  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/.gitattributes
C        60B  2026-12-02 15:22 交付/依赖/仓库        /private/tmp/gpw1/.git
?         9B  2026-12-02 15:22 未识别(人工判断)       /private/tmp/gpw1/CLAUDE.md

处理口径见 test_artifact_cleanup_sop.md：A 删、B 还原、C 不动、D 问用户、? 人工判断。
```

### `bundle-runtime.txt`

```text
python_start: runs_seconds=[0.04513912496622652, 0.026388249942101538, 0.024597582989372313, 0.022501999977976084, 0.024522208026610315]; mean_seconds=0.028630; output=3.11.15
sdk_import_start: runs_seconds=[1.5923667079769075, 0.4973058339674026, 0.39865424996241927, 0.5132081670453772, 0.48288862488698214]; mean_seconds=0.696885; output=QQ/DingTalk/WeCom/cryptography import OK
du -sk core/python-bundle/python: 178820	/private/tmp/gpw1/core/python-bundle/python
bundled dependency probe qq: exit=0; stdout={"platform": "qq", "dependencies": [{"distribution": "qq-botpy", "expected": "1.2.1", "actual": "1.2.1", "ok": true, "reason": null, "installUrl": "https://pypi.org/project/qq-botpy/1.2.1/"}]}; stderr=
```

### `bundled-smoke.txt`

```text
$ cd /private/tmp/gpw1 && bash scripts/check-bundled-python-managed-ga.sh /private/tmp/gpw1/core/python-bundle/python/bin/python3 /private/tmp/gpw1/managed-ga/code
exit=0
[bundled-python-managed-ga] python: /private/tmp/gpw1/core/python-bundle/python/bin/python3
[bundled-python-managed-ga] managed GA: /private/tmp/gpw1/managed-ga/code
  managed GA import OK (bundle is bridge-ready)
[bundled-python-managed-ga] OK
```

### `degradation-runtime.txt`

```text
offline environment: HTTP(S)_PROXY=http://127.0.0.1:9 (unreachable proxy)

$ python3 -m runner.im_dependencies qq
exit=1
{"platform": "qq", "dependencies": [{"distribution": "qq-botpy", "expected": "1.2.1", "actual": null, "ok": false, "reason": "missing", "installUrl": "https://pypi.org/project/qq-botpy/1.2.1/"}]}


$ python3 -m runner.im_dependencies dingtalk
exit=1
{"platform": "dingtalk", "dependencies": [{"distribution": "dingtalk-stream", "expected": "0.24.3", "actual": null, "ok": false, "reason": "missing", "installUrl": "https://pypi.org/project/dingtalk-stream/0.24.3/"}]}


$ python3 -m runner.im_dependencies wecom
exit=1
{"platform": "wecom", "dependencies": [{"distribution": "wecom-aibot-sdk", "expected": "1.0.8", "actual": null, "ok": false, "reason": "missing", "installUrl": "https://pypi.org/project/wecom-aibot-sdk/1.0.8/"}]}


$ python3 -m runner.im_dependencies mesh
exit=1
{"platform": "mesh", "dependencies": [{"distribution": "cryptography", "expected": "51.0.0", "actual": "46.0.7", "ok": false, "reason": "version_mismatch", "installUrl": "https://pypi.org/project/cryptography/51.0.0/"}]}


$ PYTHONPATH=<isolated wrong-version metadata> python3 -m runner.im_dependencies qq
exit=1
{"platform": "qq", "dependencies": [{"distribution": "qq-botpy", "expected": "1.2.1", "actual": "0.0.1", "ok": false, "reason": "version_mismatch", "installUrl": "https://pypi.org/project/qq-botpy/1.2.1/"}]}
```

### `main-import.txt`

```text
$ cd /private/tmp/gpw1 && python3 -c from runner import managed_im_supervisor, managed_runtime; print("runner main imports OK without vendor SDKs")
exit=0
runner main imports OK without vendor SDKs
```

### `payload-final.txt`

```text
$ cd /private/tmp/gpw1 && node scripts/check-managed-ga-payload.mjs
exit=0
[managed-ga-payload] OK
```

### `payload.txt`

```text
$ cd /private/tmp/gpw1 && node scripts/check-managed-ga-payload.mjs
exit=0
[managed-ga-payload] OK
```

### `pytest-final.txt`

```text
$ cd /private/tmp/gpw1 && NO_PROXY=127.0.0.1,localhost HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= /usr/bin/python3 -m pytest -q runner/tests/test_im_dependencies.py runner/tests/test_im_platforms.py
exit=0
============================= test session starts ==============================
platform darwin -- Python 3.9.6, pytest-8.4.2, pluggy-1.6.0
rootdir: /private/tmp/gpw1
configfile: pyproject.toml
plugins: anyio-4.12.1
collected 17 items

runner/tests/test_im_dependencies.py ......                              [ 35%]
runner/tests/test_im_platforms.py ...........                            [100%]

============================== 17 passed in 3.67s ==============================
```

### `pytest.txt`

```text
$ cd /private/tmp/gpw1 && NO_PROXY=127.0.0.1,localhost HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= /usr/bin/python3 -m pytest -q runner/tests/test_im_dependencies.py runner/tests/test_im_platforms.py
exit=0
============================= test session starts ==============================
platform darwin -- Python 3.9.6, pytest-8.4.2, pluggy-1.6.0
rootdir: /private/tmp/gpw1
configfile: pyproject.toml
plugins: anyio-4.12.1
collected 17 items

runner/tests/test_im_dependencies.py ......                              [ 35%]
runner/tests/test_im_platforms.py ...........                            [100%]

============================== 17 passed in 3.64s ==============================
```

### `tsc-final.txt`

```text
$ cd /private/tmp/gpw1/gui && node ./node_modules/typescript/bin/tsc --noEmit
exit=0
```

### `tsc.txt`

```text
$ cd /private/tmp/gpw1/gui && node ./node_modules/typescript/bin/tsc --noEmit
exit=0
```

### `ui-targeted.txt`

```text
$ cd /private/tmp/gpw1/gui && bash ./node_modules/.bin/vitest run src/components/screens/settings/im/RuntimeDependencyBlock.test.tsx src/components/screens/settings/im/channel-error.test.ts src/components/screens/settings/settings-im-cards.test.tsx
exit=0

[1m[30m[46m RUN [49m[39m[22m [36mv4.1.9 [39m[90m/private/tmp/gpw1/gui[39m

 [32m✓[39m src/components/screens/settings/im/channel-error.test.ts [2m([22m[2m9 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/RuntimeDependencyBlock.test.tsx [2m([22m[2m4 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/settings-im-cards.test.tsx [2m([22m[2m2 tests[22m[2m)[22m[32m 31[2mms[22m[39m

[2m Test Files [22m [1m[32m3 passed[39m[22m[90m (3)[39m
[2m      Tests [22m [1m[32m15 passed[39m[22m[90m (15)[39m
[2m   Start at [22m 16:46:12
[2m   Duration [22m 1.34s[2m (transform 291ms, setup 60ms, import 2.34s, tests 42ms, environment 0ms)[22m
```

### `vitest-final.txt`

```text
ill spawns
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-live-2'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-live-2'[39m,
  hasHistory: [33mfalse[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.2[39m
}

 [32m✓[39m src/stores/runtime.live-runners.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/components/layout/header/update-indicator-status.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/written-files.test.ts [2m([22m[2m3 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/channel-view.test.ts [2m([22m[2m15 tests[22m[2m)[22m[32m 11[2mms[22m[39m
 [32m✓[39m src/lib/side-question.test.ts [2m([22m[2m3 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/components/layout/header/runtime-indicator.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/lib/workspaces.test.ts [2m([22m[2m10 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/lib/toast-timing.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/managed-runtime-diagnostics.test.ts [2m([22m[2m1 test[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/bridge.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/right-rail-prefs.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/thinking-preview.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/browser-control-view.test.ts [2m([22m[2m14 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/stores/runtime.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 4[2mms[22m[39m
[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mkeeps the previous session active until the restore resolves, then flips
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m5[39m, elapsedMs: [33m0.4[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mkeeps the previous session active until the restore resolves, then flips
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m2.4[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mflips immediately on cold start (nothing on screen to keep)
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m5[39m, elapsedMs: [33m0[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mflips immediately on cold start (nothing on screen to keep)
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.2[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mflips immediately when no restore is needed (no history)
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mfalse[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.1[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-c'[39m, turnCount: [33m3[39m, elapsedMs: [33m0[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-c'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-c'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.1[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m2[39m, elapsedMs: [33m0.2[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.3[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mskips the deferred flip when a non-activation path moved the pointer
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m2[39m, elapsedMs: [33m0[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mskips the deferred flip when a non-activation path moved the pointer
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.1[39m
}

 [32m✓[39m src/stores/sessions.activate.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/lib/im-supervisor.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 7[2mms[22m[39m
 [32m✓[39m src/stores/managed-models.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/channel-error.test.ts [2m([22m[2m9 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/lib/conversation-font-size.test.ts [2m([22m[2m2 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/composer-register.test.ts [2m([22m[2m2 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/RuntimeDependencyBlock.test.tsx [2m([22m[2m4 tests[22m[2m)[22m[32m 16[2mms[22m[39m
 [32m✓[39m src/lib/review-parse.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/current-llm.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/hooks/useSidebarProjectsCollapsed.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/composer-focus.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/mend-streaming-markdown.stream.test.tsx [2m([22m[2m3 tests[22m[2m)[22m[32m 1[2mms[22m[39m

[2m Test Files [22m [1m[32m120 passed[39m[22m[90m (120)[39m
[2m      Tests [22m [1m[32m1110 passed[39m[22m[90m (1110)[39m
[2m   Start at [22m 16:46:54
[2m   Duration [22m 7.97s[2m (transform 3.78s, setup 1.16s, import 45.02s, tests 2.87s, environment 4.76s)[22m

[90mstderr[2m | src/lib/ipc-handlers.test.ts[2m > [22m[2mdispatchIPCEvent[2m > [22m[2merror clears running state and pushes a toast
[22m[39m[ipc] error {
  kind: [32m'error'[39m,
  sessionId: [32m's-test'[39m,
  message: [32m'Bridge failed'[39m,
  category: [32m'bridge'[39m,
  severity: [32m'error'[39m,
  retryable: [33mfalse[39m,
  hint: [1mnull[22m,
  context: [1mnull[22m,
  traceback: [1mnull[22m,
  timestamp: [32m'2026-06-18T08:04:00.000Z'[39m
}

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mreports a failed download and unlistens
[22m[39m[updates] download failed Error: download request failed
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/app-update.test.ts:148:26
    at Mock (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+spy@4.1.9/node_modules/[4m@vitest/spy[24m/dist/index.js:332:34)
    at downloadAppUpdate [90m(/private/tmp/gpw1/gui/[39msrc/lib/app-update.ts:82:10[90m)[39m
    at Object.download [90m(/private/tmp/gpw1/gui/[39msrc/stores/app-update.ts:151:28[90m)[39m
[90m    at processTicksAndRejections (node:internal/process/task_queues:104:5)[39m
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/app-update.test.ts:152:5

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mwords an unrecognized download failure as a download failure
[22m[39m[updates] download failed something odd

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store restart[2m > [22m[2mreports a missing prepared update without relaunching
[22m[39m[updates] install failed no_prepared_update

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store restart[2m > [22m[2mwords other install failures as install failures
[22m[39m[updates] install failed failed to install: disk full

[90mstderr[2m | src/stores/prefs.test.ts[2m > [22m[2mprefsStore[2m > [22m[2mkeeps state updated when the core push for keepInBackground fails
[22m[39m[prefs] setKeepInBackgroundOnClose: core push failed. Error: core unavailable
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/prefs.test.ts:126:15
    at Mock (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+spy@4.1.9/node_modules/[4m@vitest/spy[24m/dist/index.js:332:34)
    at setKeepInBackground [90m(/private/tmp/gpw1/gui/[39msrc/lib/db.ts:247:9[90m)[39m
    at Object.setKeepInBackgroundOnClose [90m(/private/tmp/gpw1/gui/[39msrc/stores/prefs.ts:370:5[90m)[39m
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/prefs.test.ts:131:36
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:302:11
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:1903:26
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:2323:10)

[90mstderr[2m | src/hooks/useMessageSend.test.ts[2m > [22m[2mensureBridgeThenSend[2m > [22m[2munconfirmed replay: one silent bridge restart, then dispatch
[22m[39m[main] history replay did not confirm; restarting bridge. { sid: [32m's-test'[39m }

[90mstderr[2m | src/hooks/useMessageSend.test.ts[2m > [22m[2mensureBridgeThenSend[2m > [22m[2mreplay unconfirmed after the restart too: throws, nothing dispatched
[22m[39m[main] history replay did not confirm; restarting bridge. { sid: [32m's-test'[39m }
```

### `vitest-full.txt`

```text
 | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-c'[39m, turnCount: [33m3[39m, elapsedMs: [33m0[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-c'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-c'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.1[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m2[39m, elapsedMs: [33m0.2[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2ma superseded activation never flips the pointer back
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.3[39m
}

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mskips the deferred flip when a non-activation path moved the pointer
[22m[39m[perf] sessions.activateSession.restore { sessionId: [32m's-b'[39m, turnCount: [33m2[39m, elapsedMs: [33m0[39m }

[90mstdout[2m | src/stores/sessions.activate.test.ts[2m > [22m[2msessions store · activateSession atomic swap[2m > [22m[2mskips the deferred flip when a non-activation path moved the pointer
[22m[39m[perf] sessions.activateSession.spawnBridge { sessionId: [32m's-b'[39m, runtimeKind: [32m'external'[39m, elapsedMs: [33m0[39m }
[perf] sessions.activateSession {
  sessionId: [32m's-b'[39m,
  hasHistory: [33mtrue[39m,
  needsSpawn: [33mtrue[39m,
  elapsedMs: [33m0.1[39m
}

 [32m✓[39m src/stores/sessions.activate.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/components/layout/sidebar/SidebarSessionMenuItems.test.tsx [2m([22m[2m5 tests[22m[2m)[22m[32m 14[2mms[22m[39m
 [32m✓[39m src/stores/managed-models.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/message-time.test.ts [2m([22m[2m20 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/workspaces.test.ts [2m([22m[2m10 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/lib/display-path.test.ts [2m([22m[2m21 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/channels-restart.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/lib/reasoning-effort.test.ts [2m([22m[2m16 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/managed-model-presets.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/channel-view.test.ts [2m([22m[2m15 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/lib/right-rail-prefs.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/step-heading.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/toast-timing.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/ipc/ga-output-cleaning.test.ts [2m([22m[2m27 tests[22m[2m)[22m[32m 13[2mms[22m[39m
 [32m✓[39m src/components/conversation/RunFoldHeader.test.tsx [2m([22m[2m4 tests[22m[2m)[22m[32m 25[2mms[22m[39m
 [32m✓[39m src/stores/runtime.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/lib/im-supervisor.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/components/layout/header/channels-indicator-status.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/step-limit.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/app-update.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/continue-intent.test.ts [2m([22m[2m10 tests[22m[2m)[22m[32m 8[2mms[22m[39m
 [32m✓[39m src/lib/composer-hint.test.ts [2m([22m[2m7 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/composer-register.test.ts [2m([22m[2m2 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/managed-runtime-diagnostics.test.ts [2m([22m[2m1 test[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/composer-focus.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/turn-index.test.ts [2m([22m[2m7 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/components/layout/sidebar/SidebarProjectGroup.test.tsx [2m([22m[2m7 tests[22m[2m)[22m[32m 94[2mms[22m[39m
 [32m✓[39m src/stores/sessions.shape.test.ts [2m([22m[2m1 test[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/written-files.test.ts [2m([22m[2m3 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/hooks/useSidebarProjectsCollapsed.test.ts [2m([22m[2m5 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/stores/messages.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 9[2mms[22m[39m
 [32m✓[39m src/lib/runtime-mode.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 16[2mms[22m[39m
 [32m✓[39m src/lib/mend-streaming-markdown.test.ts [2m([22m[2m18 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/turn-persistence.golden.test.ts [2m([22m[2m30 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/ask-user-candidates.test.ts [2m([22m[2m9 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/components/layout/header/update-indicator-status.test.ts [2m([22m[2m6 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/side-question.test.ts [2m([22m[2m3 tests[22m[2m)[22m[32m 4[2mms[22m[39m
 [32m✓[39m src/lib/composer-paste.test.ts [2m([22m[2m13 tests[22m[2m)[22m[32m 3[2mms[22m[39m
 [32m✓[39m src/lib/current-llm.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/composer-draft.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 6[2mms[22m[39m
 [32m✓[39m src/lib/telemetry.test.ts [2m([22m[2m7 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/truncation-fade.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 10[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/models/use-provider-model-controller.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/lib/bridge.test.ts [2m([22m[2m4 tests[22m[2m)[22m[32m 2[2mms[22m[39m
 [32m✓[39m src/components/conversation/reading/TextPreview.test.tsx [2m([22m[2m6 tests[22m[2m)[22m[32m 10[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/ChannelFailureBlock.test.tsx [2m([22m[2m2 tests[22m[2m)[22m[32m 9[2mms[22m[39m
 [32m✓[39m src/components/screens/settings/im/RuntimeDependencyBlock.test.tsx [2m([22m[2m4 tests[22m[2m)[22m[32m 5[2mms[22m[39m
 [32m✓[39m src/lib/mend-streaming-markdown.stream.test.tsx [2m([22m[2m3 tests[22m[2m)[22m[32m 2[2mms[22m[39m

[2m Test Files [22m [1m[32m120 passed[39m[22m[90m (120)[39m
[2m      Tests [22m [1m[32m1110 passed[39m[22m[90m (1110)[39m
[2m   Start at [22m 16:02:09
[2m   Duration [22m 9.30s[2m (transform 4.99s, setup 1.33s, import 53.27s, tests 3.46s, environment 4.88s)[22m


[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mreports a failed download and unlistens
[22m[39m[updates] download failed Error: download request failed
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/app-update.test.ts:148:26
    at Mock (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+spy@4.1.9/node_modules/[4m@vitest/spy[24m/dist/index.js:332:34)
    at downloadAppUpdate [90m(/private/tmp/gpw1/gui/[39msrc/lib/app-update.ts:82:10[90m)[39m
    at Object.download [90m(/private/tmp/gpw1/gui/[39msrc/stores/app-update.ts:151:28[90m)[39m
[90m    at processTicksAndRejections (node:internal/process/task_queues:104:5)[39m
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/app-update.test.ts:152:5

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mwords an unrecognized download failure as a download failure
[22m[39m[updates] download failed something odd

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store restart[2m > [22m[2mreports a missing prepared update without relaunching
[22m[39m[updates] install failed no_prepared_update

[90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store restart[2m > [22m[2mwords other install failures as install failures
[22m[39m[updates] install failed failed to install: disk full

[90mstderr[2m | src/lib/ipc-handlers.test.ts[2m > [22m[2mdispatchIPCEvent[2m > [22m[2merror clears running state and pushes a toast
[22m[39m[ipc] error {
  kind: [32m'error'[39m,
  sessionId: [32m's-test'[39m,
  message: [32m'Bridge failed'[39m,
  category: [32m'bridge'[39m,
  severity: [32m'error'[39m,
  retryable: [33mfalse[39m,
  hint: [1mnull[22m,
  context: [1mnull[22m,
  traceback: [1mnull[22m,
  timestamp: [32m'2026-06-18T08:04:00.000Z'[39m
}

[90mstderr[2m | src/hooks/useMessageSend.test.ts[2m > [22m[2mensureBridgeThenSend[2m > [22m[2munconfirmed replay: one silent bridge restart, then dispatch
[22m[39m[main] history replay did not confirm; restarting bridge. { sid: [32m's-test'[39m }

[90mstderr[2m | src/hooks/useMessageSend.test.ts[2m > [22m[2mensureBridgeThenSend[2m > [22m[2mreplay unconfirmed after the restart too: throws, nothing dispatched
[22m[39m[main] history replay did not confirm; restarting bridge. { sid: [32m's-test'[39m }

[90mstderr[2m | src/stores/prefs.test.ts[2m > [22m[2mprefsStore[2m > [22m[2mkeeps state updated when the core push for keepInBackground fails
[22m[39m[prefs] setKeepInBackgroundOnClose: core push failed. Error: core unavailable
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/prefs.test.ts:126:15
    at Mock (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+spy@4.1.9/node_modules/[4m@vitest/spy[24m/dist/index.js:332:34)
    at setKeepInBackground [90m(/private/tmp/gpw1/gui/[39msrc/lib/db.ts:247:9[90m)[39m
    at Object.setKeepInBackgroundOnClose [90m(/private/tmp/gpw1/gui/[39msrc/stores/prefs.ts:370:5[90m)[39m
    at [90m/private/tmp/gpw1/gui/[39msrc/stores/prefs.test.ts:131:36
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:302:11
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:1903:26
    at file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///Users/mac/Documents/Dev/galley/gui/node_modules/[4m.pnpm[24m/@vitest+runner@4.1.9/node_modules/[4m@vitest/runner[24m/dist/chunk-artifact.js:2323:10)
```

明确失败标记：

- degradation-runtime.txt: exit=1
- degradation-runtime.txt: exit=1
- degradation-runtime.txt: exit=1
- degradation-runtime.txt: exit=1
- degradation-runtime.txt: exit=1
- vitest-final.txt: [22m[39m[notify] system notification skipped. Error: no tauri runtime
- vitest-final.txt: [22m[39m[ipc] error {
- vitest-final.txt: [90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mreports a failed download and unlistens
- vitest-final.txt: [22m[39m[updates] download failed Error: download request failed
- vitest-final.txt: [22m[39m[updates] download failed something odd
- vitest-final.txt: [22m[39m[updates] install failed no_prepared_update
- vitest-final.txt: [22m[39m[updates] install failed failed to install: disk full
- vitest-final.txt: [22m[39m[prefs] setKeepInBackgroundOnClose: core push failed. Error: core unavailable
- vitest-full.txt: [22m[39m[notify] system notification skipped. Error: no tauri runtime
- vitest-full.txt: [90mstderr[2m | src/stores/app-update.test.ts[2m > [22m[2mapp-update store download[2m > [22m[2mreports a failed download and unlistens
- vitest-full.txt: [22m[39m[updates] download failed Error: download request failed
- vitest-full.txt: [22m[39m[updates] download failed something odd
- vitest-full.txt: [22m[39m[updates] install failed no_prepared_update
- vitest-full.txt: [22m[39m[updates] install failed failed to install: disk full
- vitest-full.txt: [22m[39m[ipc] error {
- vitest-full.txt: [22m[39m[prefs] setKeepInBackgroundOnClose: core push failed. Error: core unavailable

## 残余平台限制

- 本次为静态定点复核与既有 evidence 终审，未在本轮重新执行 Windows、macOS、Linux 实机验证；其他平台的实际打包、依赖导入及 `openExternalUrl` 系统调用仍以对应平台实机结果为准。
- evidence 只证明其记录环境与命令的最终结果，不能外推为所有 OS/架构、杀毒软件/企业策略、无网络或受限权限环境均已验证。
- 外部浏览器可用性、系统 URL  handler 与用户权限属于平台/环境条件；应用只能发起打开请求，不能保证外部浏览器一定成功。

## 需求基线（原文）

```text
工作目录（唯一可改动的地方）：/private/tmp/gpw1  （galley 仓库 worktree，分支 detached HEAD，基线 dfa53a89）

目标：补齐 v1.4 三条「依赖打包与降级」缺口，并带单测与可复现证据。

需求原文（来自 docs/v1.4/v1.4_feature_list_20261126_V1.md，逐条都要落地）：
- F-08 SDK 打包依赖（P0）：1. 三个平台（QQ/钉钉/企微）所需库进打包 Python；2. 实测装包后体积与启动耗时；3. 打包校验脚本要覆盖新依赖；4. 缺库时应用仍能正常启动。
- E-10 组网依赖打包（P1）：1. 组网侧依赖的库要进打包 Python；2. 实测装包后的体积与启动耗时；3. 体积不可接受时改用标准库实现并保持同一接口；4. 打包校验脚本要覆盖新依赖。
- F-09 依赖缺失降级（P1）：1. SDK 缺失或版本不符时，该平台卡片显示「运行时组件未安装」；2. 给出安装指引链接；3. 其他平台与主功能不受影响；4. 不自动静默安装。

已核实的现状（可直接复用，不要重复摸底）：
- scripts/bundle-python.sh 的 GA_DEPS 数组里 grep -cE 'botpy|dingtalk-stream|wecom' = 0，但 runner 侧 qqapp.py / dingtalkapp.py / wecomapp.py 都 import 了对应 SDK。
- 组网 cryptography 同样不在清单内。
- gui/src/lib/channel-error.ts 已有 runtime_missing 分支，但只在 IM 卡片错误态被复用，没有独立的「未安装 + 安装指引」降级态。
- 打包校验脚本：scripts/check-managed-ga-payload.mjs（现有），需让它覆盖新增依赖。

范围边界：
- 允许改：scripts/bundle-python.sh、scripts/check-managed-ga-payload.mjs、runner/ 下 IM 三平台与依赖探测相关文件、gui/src 下 IM 卡片/错误态/channel-error 及其中文英文文案、以及你新增的测试文件。
- 不要改：core/src/**、docs/**、gui/src 里与 IM/降级无关的模块。
- 文案硬约束：中文英文都写进 gui/src/i18n/locales/zh.ts 与 en.ts，两边键名必须一致（zh 是唯一真源，AppCopy = WidenCopy<typeof zhCopy>）。不要写到 gui/src/lib/i18n.tsx。
- 若需跑 cargo：先在 /private/tmp/gpw1 执行 scripts/prepare-cli-sidecar.sh --profile debug，否则 tauri-build 会直接报 sidecar 资源不存在。
- 前端依赖已就绪（gui/node_modules 已软链），node 用 /usr/local/bin/node，rg 用 /opt/homebrew/bin/rg，本机没有 timeout 命令。

验收标准（你必须自己先跑通再收工）：
1. grep -cE 'botpy|dingtalk-stream|wecom|cryptography' scripts/bundle-python.sh 结果 > 0，且每个依赖有明确版本钉死。
2. 依赖缺失时 IM 卡片显示「运行时组件未安装」+ 可点击的安装指引链接，其他平台不受影响；不触发任何自动安装。
3. 新增/修改的逻辑有单测（core 侧 Rust 单测或 GUI 侧 vitest，按落点选），且 `cd gui && node ./node_modules/typescript/bin/tsc --noEmit` 与 `node ./node_modules/.bin/vitest run` 通过；scripts 的 node 校验脚本能跑通。
4. 断网/缺库场景的降级行为要给出可复现命令与实测输出（贴到 evidence 目录）。

产物：
- 代码改动留在 /private/tmp/gpw1 工作区（不要 commit，不要 push，不要碰 /Users/mac/Documents/Dev/galley 主仓）。
- 证据写到 /private/tmp/gpw1/docs/v1.4/evidence/PAR-F08E10F09/（可复现命令 + 实测输出 + 结论）。
- 最后在 /Users/mac/Library/Application Support/app.galley/managed-ga-state/temp/galley_parallel/w1/report.md 写一份中文报告：改了什么文件（绝对路径）、每条需求怎么验证的（贴命令与真实输出）、未完成或风险。不要写「已完成」而不给证据。

每轮先更新 progress.md（轮次、下一工具、时间戳）。任务完成后输出 [ROUND END]。
```
