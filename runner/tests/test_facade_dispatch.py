"""Unit tests for the GA facade (TASK-016, design doc v1.4 §3.3.4).

Two surfaces are covered:

* ``frontends/galley_facade.py`` — the GA-side facade shipped by managed-ga
  patch 0030: ``dispatch(action, payload)`` for ``slash`` / ``stop`` /
  ``status``, the four-mode whitelist, error codes, and the ``install(cls)``
  mount that binds whichever agent actually receives a task.
* ``runner/handlers.py::GaFacadeCommand`` — Galley's forwarding handler:
  ``{action, payload}`` in, ``{ok, data|error}`` out, with the 60s / 300s
  timeout split.

No real GA runtime, no LLM call, no session: the live agent is a double that
counts its own instances, which is exactly how we prove the facade never
forks an agent/session.
"""
from __future__ import annotations

import sys
import time
from collections.abc import Iterator
from typing import Any

import pytest

# conftest.py puts the pinned managed GA payload on sys.path, so the facade is
# importable as a module of the vendored `frontends` namespace package.
from frontends import galley_facade  # noqa: E402

from runner.handlers import GaFacadeCommand, _load_ga_facade  # noqa: E402

# ---------------------------------------------------------------------------
# Test doubles
# ---------------------------------------------------------------------------

CREATED: list[FakeAgent] = []


class FakeAgent:
    """Minimal stand-in for GA's ``GenericAgent`` (put_task/abort/is_running)."""

    def __init__(self) -> None:
        CREATED.append(self)
        self.tasks: list[tuple[tuple[Any, ...], dict[str, Any]]] = []
        self.aborted = 0
        self.is_running = False

    def put_task(self, *args: Any, **kwargs: Any) -> None:
        self.tasks.append((args, kwargs))
        self.is_running = True

    def abort(self) -> None:
        self.aborted += 1
        self.is_running = False


class FakeFacade:
    """Facade double for handler tests (records what the runner asked for)."""

    def __init__(self, answer: Any = None, raises: Exception | None = None) -> None:
        self.answer = {"ok": True, "name": "hive"} if answer is None else answer
        self.raises = raises
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.bound: list[Any] = []

    def bind_agent(self, agent: Any) -> None:
        self.bound.append(agent)

    def dispatch(self, action: str, payload: dict[str, Any]) -> Any:
        self.calls.append((action, payload))
        if self.raises is not None:
            raise self.raises
        return self.answer


class SlowFacade(FakeFacade):
    def dispatch(self, action: str, payload: dict[str, Any]) -> Any:
        time.sleep(0.25)
        return self.answer


@pytest.fixture(autouse=True)
def _clean_facade_state() -> Iterator[None]:
    """Each test starts from an unbound facade with no armed mode."""
    galley_facade.bind_agent(None)
    with galley_facade._lock:  # noqa: SLF001 - test isolation of module state
        galley_facade._armed.clear()  # noqa: SLF001
    CREATED.clear()
    yield
    galley_facade.bind_agent(None)
    with galley_facade._lock:  # noqa: SLF001
        galley_facade._armed.clear()  # noqa: SLF001


# ---------------------------------------------------------------------------
# facade: slash
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("mode", ["hive", "conductor", "morphling", "autorun"])
def test_slash_injects_each_mode_into_the_current_agent(mode: str) -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)

    result = galley_facade.dispatch("slash", {"name": mode, "args": "修登录"})

    assert result["ok"] is True
    assert result["name"] == mode
    # A prompt preview, not the whole prompt.
    assert 0 < len(result["promptPreview"]) <= galley_facade.PROMPT_PREVIEW_CHARS

    # Exactly one ordinary user turn, into the *same* agent: no new agent,
    # no new session (that is what "不新建 session" means here).
    assert len(agent.tasks) == 1
    args, kwargs = agent.tasks[0]
    assert kwargs.get("source") == "user"
    assert "修登录" in args[0]
    assert len(CREATED) == 1


def test_slash_accepts_a_leading_slash_and_uppercase() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)

    result = galley_facade.dispatch("slash", {"name": "/Hive"})

    assert result == {
        "ok": True,
        "name": "hive",
        "promptPreview": result["promptPreview"],
    }
    assert len(agent.tasks) == 1


def test_slash_without_name_reports_missing_name() -> None:
    galley_facade.bind_agent(FakeAgent())

    assert galley_facade.dispatch("slash", {}) == {"ok": False, "error": "missing name"}
    assert galley_facade.dispatch("slash", {"name": "  "}) == {
        "ok": False,
        "error": "missing name",
    }


def test_slash_rejects_unknown_mode() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)

    assert galley_facade.dispatch("slash", {"name": "teleport"}) == {
        "ok": False,
        "error": "unsupported mode",
    }
    assert agent.tasks == []


def test_slash_without_a_bound_agent_is_runtime_not_ready() -> None:
    assert galley_facade.dispatch("slash", {"name": "hive"}) == {
        "ok": False,
        "error": "GA_RUNTIME_NOT_READY",
    }


def test_second_start_of_the_same_mode_is_rejected() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)

    assert galley_facade.dispatch("slash", {"name": "hive"})["ok"] is True
    second = galley_facade.dispatch("slash", {"name": "hive"})

    assert second == {"ok": False, "error": "mode already running"}
    assert len(agent.tasks) == 1


def test_a_different_mode_is_allowed_after_the_agent_idles() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)
    galley_facade.dispatch("slash", {"name": "hive"})
    agent.is_running = False  # the run finished

    result = galley_facade.dispatch("slash", {"name": "conductor"})

    assert result["ok"] is True
    assert len(agent.tasks) == 2


# ---------------------------------------------------------------------------
# facade: stop / status
# ---------------------------------------------------------------------------

def test_stop_aborts_and_disarms() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)
    galley_facade.dispatch("slash", {"name": "autorun"})

    assert galley_facade.dispatch("stop", {}) == {"ok": True}
    assert agent.aborted == 1
    states = {m["name"]: m["state"] for m in galley_facade.dispatch("status", {})["modes"]}
    assert states == {name: "idle" for name in galley_facade.MODES}


def test_stop_without_a_bound_agent_is_runtime_not_ready() -> None:
    assert galley_facade.dispatch("stop", {}) == {
        "ok": False,
        "error": "GA_RUNTIME_NOT_READY",
    }


def test_status_lists_all_four_modes_idle_when_unbound() -> None:
    result = galley_facade.dispatch("status")

    assert result["ok"] is True
    assert [m["name"] for m in result["modes"]] == list(galley_facade.MODES)
    assert all(m["state"] == "idle" for m in result["modes"])


def test_status_marks_the_armed_mode_running_while_the_agent_runs() -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)
    galley_facade.dispatch("slash", {"name": "morphling"})

    states = {m["name"]: m["state"] for m in galley_facade.dispatch("status", {})["modes"]}

    assert states["morphling"] == "running"
    assert states["hive"] == "idle"


# ---------------------------------------------------------------------------
# facade: dispatch contract
# ---------------------------------------------------------------------------

def test_unknown_action_returns_error_instead_of_raising() -> None:
    assert galley_facade.dispatch("launch-missiles", {}) == {
        "ok": False,
        "error": "unsupported action",
    }
    assert galley_facade.dispatch(None) == {"ok": False, "error": "unsupported action"}


def test_non_dict_payload_is_tolerated() -> None:
    assert galley_facade.dispatch("status", None)["ok"] is True
    assert galley_facade.dispatch("slash", "hive") == {"ok": False, "error": "missing name"}


def test_internal_error_is_normalized_to_a_short_code(monkeypatch: pytest.MonkeyPatch) -> None:
    agent = FakeAgent()
    galley_facade.bind_agent(agent)

    def boom(payload: dict[str, Any]) -> dict[str, Any]:
        raise RuntimeError("traceback would leak here")

    monkeypatch.setitem(galley_facade._ACTIONS, "slash", boom)  # noqa: SLF001

    assert galley_facade.dispatch("slash", {"name": "hive"}) == {
        "ok": False,
        "error": "GA_FACADE_ERROR",
    }


# ---------------------------------------------------------------------------
# facade: install() mount
# ---------------------------------------------------------------------------

def test_install_wraps_put_task_once_and_binds_the_agent() -> None:
    class Host:
        def __init__(self) -> None:
            self.seen: list[tuple[tuple[Any, ...], dict[str, Any]]] = []

        def put_task(self, *args: Any, **kwargs: Any) -> None:
            self.seen.append((args, kwargs))

    galley_facade.install(Host)
    wrapped = Host.put_task
    galley_facade.install(Host)  # idempotent
    assert Host.put_task is wrapped

    host = Host()
    host.put_task("hi", source="user")

    assert host.seen == [(("hi",), {"source": "user"})]  # semantics untouched
    assert galley_facade.get_current_agent() is host


def test_install_tolerates_a_class_without_put_task() -> None:
    galley_facade.install(None)
    galley_facade.install(object)


# ---------------------------------------------------------------------------
# GaFacadeCommand: forwarding + timeout split
# ---------------------------------------------------------------------------

def test_handler_forwards_and_flattens_the_answer() -> None:
    facade = FakeFacade(answer={"ok": True, "name": "hive", "promptPreview": "p"})
    agent = FakeAgent()
    command = GaFacadeCommand(agent=agent, facade=facade)

    assert command.execute("slash", {"name": "hive"}) == {
        "ok": True,
        "data": {"name": "hive", "promptPreview": "p"},
    }
    assert facade.calls == [("slash", {"name": "hive"})]
    assert facade.bound == [agent]  # the live agent, so no new session


def test_handler_reports_runtime_not_ready_when_the_facade_is_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("runner.handlers._load_ga_facade", lambda: None)
    command = GaFacadeCommand(agent=FakeAgent(), facade=None)

    assert command.execute("status", {}) == {"ok": False, "error": "GA_RUNTIME_NOT_READY"}


def test_handler_normalizes_facade_errors() -> None:
    failing = FakeFacade(raises=RuntimeError("kaboom"))
    assert GaFacadeCommand(facade=failing).execute("status", {}) == {
        "ok": False,
        "error": "GA_FACADE_ERROR",
    }

    not_a_dict = FakeFacade(answer="nope")
    assert GaFacadeCommand(facade=not_a_dict).execute("status", {}) == {
        "ok": False,
        "error": "GA_FACADE_ERROR",
    }

    refused = FakeFacade(answer={"ok": False, "error": "mode already running"})
    assert GaFacadeCommand(facade=refused).execute("slash", {"name": "hive"}) == {
        "ok": False,
        "error": "mode already running",
    }


def test_handler_never_hangs_past_its_budget() -> None:
    command = GaFacadeCommand(facade=SlowFacade())
    command.DEFAULT_TIMEOUT_S = 0.05

    assert command.execute("status", {}) == {"ok": False, "error": "GA_TIMEOUT"}


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("hive", 300.0),
        ("/autorun", 300.0),
        ("conductor", 60.0),
        ("morphling", 60.0),
        ("", 60.0),
        (None, 60.0),
    ],
)
def test_timeout_split_by_mode(name: Any, expected: float) -> None:
    command = GaFacadeCommand()

    assert command.timeout_for("slash", {"name": name}) == expected
    assert command.timeout_for("status", {}) == 60.0


def test_handler_ignores_a_non_dict_payload() -> None:
    facade = FakeFacade()
    command = GaFacadeCommand(facade=facade)

    assert command.execute("status", "not-a-dict") == {"ok": True, "data": {"name": "hive"}}
    assert facade.calls == [("status", {})]


# ---------------------------------------------------------------------------
# The shipped payload itself
# ---------------------------------------------------------------------------

def test_shipped_payload_exposes_the_facade() -> None:
    """The vendored payload (managed-ga/code) really carries patch 0030."""
    facade = _load_ga_facade()

    assert facade is not None
    assert callable(facade.dispatch)
    assert tuple(facade.MODES) == ("hive", "conductor", "morphling", "autorun")
    payload_file = (
        __import__("pathlib").Path(__file__).resolve().parents[2]
        / "managed-ga"
        / "code"
        / "frontends"
        / "chatapp_common.py"
    )
    assert "galley_facade" in payload_file.read_text(encoding="utf-8")


def test_dispatch_signature_is_stable() -> None:
    import inspect

    signature = inspect.signature(galley_facade.dispatch)
    assert list(signature.parameters) == ["action", "payload"]
    assert "galley_facade" in sys.modules


# ---------------------------------------------------------------------------
# Contract with the real GA runtime
# ---------------------------------------------------------------------------


def _ga_root() -> Any:
    """Locate the GA runtime tree (same order as runner/tests/conftest.py)."""
    import os
    from pathlib import Path

    candidates = []
    env = os.environ.get("GA_PATH")
    if env:
        candidates.append(Path(env))
    candidates.append(Path.home() / "Documents" / "GenericAgent")
    candidates.append(Path(__file__).resolve().parents[2] / "managed-ga" / "code")
    for path in candidates:
        if (path / "agentmain.py").is_file():
            return path
    raise AssertionError("no GA runtime tree with agentmain.py found")


def test_facade_call_is_compatible_with_ga_put_task_signature() -> None:
    """The facade calls ``agent.put_task(prompt, source="user")``.

    GA's live agent is ``agentmain.GeneraticAgent.put_task(query,
    source="user", images=None)``. The real signature is read from GA's
    source (AST, no third-party import needed) and then replayed, so a
    change on GA's side that breaks the facade call fails here instead of
    at runtime with a generic ``GA_FACADE_ERROR``.
    """
    import ast

    tree = ast.parse((_ga_root() / "agentmain.py").read_text(encoding="utf-8"))
    method = None
    owner = None
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef):
            for item in node.body:
                if isinstance(item, ast.FunctionDef) and item.name == "put_task":
                    method, owner = item, node.name
    assert method is not None, "no class with put_task found in GA's agentmain.py"
    params = [arg.arg for arg in method.args.args if arg.arg != "self"]
    assert params[:2] == ["query", "source"], (owner, params)
    assert method.args.defaults, "GA's put_task must keep default arguments"

    class GaussAgent:
        """Signature copied from GA's real agent."""

        def __init__(self) -> None:
            self.calls: list[tuple[Any, ...]] = []
            self.is_running = True

        def put_task(
            self,
            query: str,
            source: str = "user",
            images: list[Any] | None = None,
        ) -> None:
            self.calls.append((query, source))

        def abort(self) -> None:
            self.is_running = False

    agent = GaussAgent()
    galley_facade.bind_agent(agent)
    try:
        result = galley_facade.dispatch("slash", {"name": "hive"})
        assert result.get("ok") is True, result
        assert len(agent.calls) == 1, agent.calls
        assert agent.calls[0][1] == "user"
    finally:
        galley_facade.bind_agent(None)
