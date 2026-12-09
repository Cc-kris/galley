"""WorkbenchHandler: extends GenericAgentHandler with turn-lifecycle signals.

GA's tool execution path stays the authority: every tool call goes straight
to `super().dispatch()`, and its results are never altered. The subclass only
synthesizes Galley's live turn signal around dispatch and forwards `tool_num`
when the loaded GA accepts it. GA upgrades can move internals around; this
module uses runtime feature detection for the pieces Galley depends on.

This module imports GA modules (`agent_loop`, `ga`). The caller must put
the GA installation path on sys.path before importing this module.
"""
from __future__ import annotations

import inspect
import re
from collections.abc import Callable, Generator
from types import ModuleType
from typing import Any

# These imports require GA on sys.path. The bridge entrypoint and the
# pytest conftest both arrange for that before this module loads.
from agent_loop import BaseHandler, StepOutcome
from ga import GenericAgentHandler

# The voluntary-plan fence the workbench prompt asks for
# (core/src/managed_prompt.rs → WORKBENCH_PLAN_PROMPT). One fenced block,
# task per line; the GUI parses the same shape in gui/src/lib/ultraplan.ts.
_PLAN_FENCE_RE = re.compile(
    r"```ultraplan[ \t]*\r?\n(.*?)```", re.DOTALL | re.IGNORECASE
)


def _has_plan_fence(response: Any) -> bool:
    """True when this reply is a volunteered plan rather than an action.

    The prompt says "reply with a plan first, then stop", but a model can —
    and, measured on a real session (2026-12-05), does — fence the plan and
    emit tool calls in the *same* turn. GA only stops when nothing is left to
    dispatch, so that turn ran on for seven more turns and the plan card's
    window had closed by the time the run ended. Treating the fence as the
    turn's terminal act is what makes "then stop" true rather than advisory.
    """
    if response is None:
        return False
    content = getattr(response, "content", None)
    if not isinstance(content, str) or "ultraplan" not in content.lower():
        return False
    match = _PLAN_FENCE_RE.search(content)
    if match is None:
        return False
    # One task is a step, not a plan — same bar the GUI parser uses, so the
    # two sides never disagree about whether a card is coming.
    return sum(1 for line in match.group(1).splitlines() if line.strip().lstrip("-*•").strip()) > 1

# Upstream GA commit 3205f4a (post-cf65515 baseline) added a `tool_num`
# kwarg to `BaseHandler.dispatch` so do_* tools can scale output length
# by the number of parallel calls. Workbench's baseline is past that
# commit, but the user's local GA repo may not be — and we are
# explicitly non-invasive (AGENTS.md "GA upgrade cadence is the user's
# call"). So we detect support at import time and forward `tool_num`
# only when the actually-loaded BaseHandler supports it. Without this
# guard, an older GA crashes the agent loop with `TypeError: dispatch()
# takes from 4 to 5 positional arguments but 6 were given` on the
# first tool dispatch, leaving the desktop stuck on "思考中".
_BASE_DISPATCH_SUPPORTS_TOOL_NUM: bool = (
    "tool_num" in inspect.signature(BaseHandler.dispatch).parameters
)


def _base_dispatch_calls_tool_before_callback() -> bool:
    try:
        source = inspect.getsource(BaseHandler.dispatch)
    except (OSError, TypeError):
        return hasattr(BaseHandler, "tool_before_callback")
    return "tool_before_callback" in source


# Upstream GA commit 1a8abc4 (post-b063518 baseline) replaced the
# BaseHandler.dispatch callback calls with plugins.hooks triggers.
# Galley's live turn_start signal used tool_before_callback as its
# hook. Detect whether the loaded GA still calls it; if not, emit the
# signal ourselves immediately before delegating to GA's dispatch.
_BASE_DISPATCH_CALLS_TOOL_BEFORE_CALLBACK: bool = (
    _base_dispatch_calls_tool_before_callback()
)


class WorkbenchHandler(GenericAgentHandler):  # type: ignore[misc]  # GA has no stubs
    """GA handler that emits Galley's turn signal and forwards `tool_num`.

    It must not change tool dispatch or results (CLAUDE.md Rule 1): every
    call is delegated to GA's own dispatch unchanged.
    """

    def __init__(
        self,
        parent: Any,
        last_history: list[str] | None = None,
        cwd: str = "./temp",
        *,
        turn_started_callback: Callable[[int], None] | None = None,
    ) -> None:
        super().__init__(parent, last_history, cwd)
        # GA has no turn_start_callback extension point, so we synthesize
        # one around dispatch. Older GA called tool_before_callback
        # inside BaseHandler.dispatch. Newer GA switched to plugins.hooks,
        # so WorkbenchHandler emits the same signal itself when feature
        # detection says the base dispatch no longer does. Dedupe
        # (multi-tool turn → single emit, plus coordination with the
        # bridge's predict-emit path) lives on the bridge side now —
        # see workbench_bridge._emit_turn_start. The handler just passes
        # the current turn number through.
        self._turn_started_callback: Callable[[int], None] | None = (
            turn_started_callback
        )

    def tool_before_callback(
        self,
        tool_name: str,
        args: dict[str, Any],
        response: Any,
    ) -> None:
        """Notify the bridge of the GA-side turn number.

        Older GA baselines call this from `BaseHandler.dispatch` via
        `try_call_generator` before each tool dispatch. Newer baselines
        no longer do; WorkbenchHandler.dispatch calls this method itself
        when needed. In both cases, `agent_runner_loop` has already set
        `self.current_turn` to the current 1-based turn number.

        Even the "no-tool" final-answer turn fires dispatch (with
        tool_name='no_tool', backed by GenericAgentHandler.do_no_tool),
        so every turn — intermediate and final — surfaces here.

        Dedupe is centralized on the bridge: a multi-tool turn fires
        this multiple times for the same `current_turn`, and the
        bridge's predict-emit in `_on_turn_end` races us on turn N+1,
        but both paths funnel through `_emit_turn_start` which suppresses
        repeat-Ns.

        We don't call super().tool_before_callback(): older GA's
        BaseHandler default is `pass`, newer GA no longer defines it,
        and GenericAgentHandler does not override it.
        """
        current = int(getattr(self, "current_turn", 0) or 0)
        if current and self._turn_started_callback is not None:
            try:
                self._turn_started_callback(current)
            except Exception:
                # Never let an emit error crash the GA loop —
                # turn_start is purely a UX signal; the run keeps
                # going either way.
                pass

    def dispatch(
        self,
        tool_name: str,
        args: dict[str, Any],
        response: Any,
        index: int = 0,
        tool_num: int = 1,
    ) -> Generator[Any, None, Any]:
        # `tool_num` reaches us only on GA versions ≥ 3205f4a (post-
        # cf65515 baseline). Older GA's `agent_runner_loop` doesn't
        # pass it; default `1` keeps us valid in that case. Forwarding
        # to super is the asymmetric path: older BaseHandler.dispatch
        # only takes 4 positional args, so we feature-detect and drop
        # the kwarg when unsupported. See module-level
        # _BASE_DISPATCH_SUPPORTS_TOOL_NUM for rationale.
        if (
            not _BASE_DISPATCH_CALLS_TOOL_BEFORE_CALLBACK
            and hasattr(self, f"do_{tool_name}")
        ):
            self.tool_before_callback(tool_name, args, response)
        # A volunteered plan ends the turn: the model fenced the plan and, in
        # real sessions, also asked for tool calls in the same reply. Running
        # those calls would execute the very task the user has not confirmed
        # yet, and would bury the plan turn under the rest of the run (the
        # GUI shows the card for the newest request, which then has no
        # fence). Exiting here is what makes the prompt's "then stop" real.
        # `no_tool` is excluded so a plan that arrives alone still records
        # its own answer normally through the base path.
        if tool_name != "no_tool" and _has_plan_fence(response):
            return StepOutcome({}, next_prompt="", should_exit=True)
        if _BASE_DISPATCH_SUPPORTS_TOOL_NUM:
            return (
                yield from super().dispatch(
                    tool_name, args, response, index, tool_num
                )
            )
        return (yield from super().dispatch(tool_name, args, response, index))


# ---------------------------------------------------------------------------
# GA facade forwarding (TASK-016, design doc v1.4 §3.3.4)
#
# GA owns the execution modes (/hive, /conductor, /morphling, /autorun).
# Galley must not re-implement them nor fake them by string-smithing; the
# runner forwards a structured request to GA's single facade entrypoint
# (`galley_facade.dispatch(action, payload)`, shipped by managed-ga patch
# 0030) and returns a flat, GUI-safe answer.
# ---------------------------------------------------------------------------

_GA_FACADE_MODULE_NAME = "galley_facade"


def _load_ga_facade() -> ModuleType | None:
    """Import GA's facade module, or return None when it is not available.

    Two shapes are supported: the module imported as `frontends.galley_facade`
    (how the GA process itself sees it) and the vendored copy under
    `managed-ga/code/frontends/` (how a standalone runner/test process sees
    it). Loading by path keeps the result deterministic even when another
    `frontends` package was imported earlier.
    """
    import importlib.util
    import sys
    from pathlib import Path

    module = sys.modules.get(_GA_FACADE_MODULE_NAME)
    if module is not None and hasattr(module, "dispatch"):
        return module

    try:
        from frontends import galley_facade as module  # type: ignore[no-redef]
    except Exception:
        module = None
    if module is not None and hasattr(module, "dispatch"):
        sys.modules.setdefault(_GA_FACADE_MODULE_NAME, module)
        return module

    vendored = (
        Path(__file__).resolve().parents[1]
        / "managed-ga"
        / "code"
        / "frontends"
        / "galley_facade.py"
    )
    if not vendored.is_file():
        return None
    spec = importlib.util.spec_from_file_location(
        _GA_FACADE_MODULE_NAME, vendored
    )
    if spec is None or spec.loader is None:
        return None
    module = importlib.util.module_from_spec(spec)
    sys.modules[_GA_FACADE_MODULE_NAME] = module
    try:
        spec.loader.exec_module(module)
    except Exception:
        sys.modules.pop(_GA_FACADE_MODULE_NAME, None)
        return None
    return module if hasattr(module, "dispatch") else None


class GaFacadeCommand:
    """Forward one facade request to GA and normalize the answer.

    Input:  ``{"action": str, "payload": dict}``
    Output: ``{"ok": True, "data": {...}}`` or ``{"ok": False, "error": str}``

    The facade never raises and never returns a traceback, but the *call*
    itself is bounded: 60s by default, 300s for the long-running modes
    (`/hive`, `/autorun`), so a stuck GA runtime cannot hang the GUI.
    """

    DEFAULT_TIMEOUT_S = 60.0
    LONG_TIMEOUT_S = 300.0
    LONG_TIMEOUT_MODES = ("hive", "autorun")

    def __init__(self, agent: Any = None, facade: Any = None) -> None:
        # `agent` is the live GA agent of the current session. It is bound
        # into the facade so mode prompts go to the *current* session
        # (no new agent, no new session).
        self._agent = agent
        self._facade = facade

    def timeout_for(self, action: str, payload: dict[str, Any]) -> float:
        """Timeout budget for this request (60s default, 300s for /hive, /autorun)."""
        name = ""
        if isinstance(payload, dict):
            raw = payload.get("name")
            if isinstance(raw, str):
                name = raw.strip().lstrip("/").lower()
        if name in self.LONG_TIMEOUT_MODES:
            return self.LONG_TIMEOUT_S
        return self.DEFAULT_TIMEOUT_S

    def execute(self, action: str, payload: object = None) -> dict[str, Any]:
        """Run one facade action; always returns a flat dict."""
        from concurrent.futures import ThreadPoolExecutor
        from concurrent.futures import TimeoutError as FutureTimeout

        if payload is None:
            payload = {}
        if not isinstance(payload, dict):
            payload = {}

        facade = self._facade or _load_ga_facade()
        if facade is None:
            return {"ok": False, "error": "GA_RUNTIME_NOT_READY"}

        bind = getattr(facade, "bind_agent", None)
        if callable(bind):
            try:
                bind(self._agent)
            except Exception:
                pass

        timeout = self.timeout_for(action, payload)
        try:
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(facade.dispatch, action, payload)
                result = future.result(timeout=timeout)
        except FutureTimeout:
            return {"ok": False, "error": "GA_TIMEOUT"}
        except Exception:
            return {"ok": False, "error": "GA_FACADE_ERROR"}

        if not isinstance(result, dict):
            return {"ok": False, "error": "GA_FACADE_ERROR"}
        if not result.get("ok"):
            return {"ok": False, "error": str(result.get("error") or "GA_FACADE_ERROR")}
        data = {k: v for k, v in result.items() if k != "ok"}
        return {"ok": True, "data": data}
