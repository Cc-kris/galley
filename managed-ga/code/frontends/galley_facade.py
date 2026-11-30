"""Galley facade: one stable entrypoint from Galley's runner into GA.

Galley and GA are two codebases; GA's execution modes (``/hive``,
``/conductor``, ``/morphling``, ``/autorun``) live here, in
``frontends/slash_cmds.py`` prompt builders that are injected into the
*current* session's agent. Injecting them from Galley used to mean GUI
string-smithing; this module gives the runner one callable surface
instead (design doc v1.4 §3.3.4, TASK-016).

Contract
--------
``dispatch(action, payload) -> dict`` with ``action`` in ``{"slash",
"stop", "status"}`` (later patches extend the set: ``bbs``, ``ultraplan``,
``p2p``, ``pet``). Every answer is a plain dict — never an exception,
never a traceback:

* ``slash``  ``{"name": "hive|conductor|morphling|autorun", "args": "..."}``
  builds the prompt via ``slash_cmds.prompt_for`` and injects it into the
  current agent with ``put_task(..., source="user")`` — no new agent, no
  new session, context stays continuous. Returns
  ``{"ok": true, "promptPreview": "<first 80 chars>"}``.
* ``stop``   aborts the current agent task and disarms the mode.
* ``status`` returns ``{"ok": true, "modes": [{"name", "state"}]}`` for
  the four modes (``running`` only while the agent actually is).

Error codes (GUI maps them to copy, see TASK-016 §1.4): ``missing name``,
``unsupported mode``, ``mode already running``, ``unsupported action``,
``GA_RUNTIME_NOT_READY``, ``GA_SLASH_CMDS_MISSING``,
``GA_PROMPT_BUILD_FAILED``, ``GA_FACADE_ERROR``.

Binding the live agent: the runner calls ``bind_agent(agent)`` before
``dispatch``. GA-internal frontends get the same behaviour for free via
``install(cls)`` (mount: one line appended next to the other
``install(_GA)`` calls in ``chatapp_common.py``), which wraps
``cls.put_task`` so whichever agent actually receives tasks becomes the
current one. Binding only *records* — it never constructs agents,
sessions, or queues.
"""
from __future__ import annotations

import importlib.util
import sys
import threading
import weakref
from pathlib import Path

#: The four GA execution modes Galley's mode menu forwards here.
MODES = ("hive", "conductor", "morphling", "autorun")

#: How much of an injected prompt the GUI may show as a preview.
PROMPT_PREVIEW_CHARS = 80

_lock = threading.RLock()
_current_agent = None  # weakref.ref -> live agent (or None)
# agent -> armed mode name; Weak so a finished session leaves no residue.
_armed: "weakref.WeakKeyDictionary" = weakref.WeakKeyDictionary()

_slash_cmds = None
_slash_cmds_loaded = False


def bind_agent(agent) -> None:
    """Record the agent Galley (or a GA frontend) is talking to.

    ``bind_agent(None)`` clears the binding — used on session teardown.
    """
    global _current_agent
    with _lock:
        if agent is None:
            _current_agent = None
            return
        try:
            _current_agent = weakref.ref(agent)
        except TypeError:
            # Not weakref-able (test doubles, odd wrappers): keep a strong
            # ref via a closure. Galley's runner always passes the live
            # agent, which is weakref-able; this is a compat fallback.
            _current_agent = lambda a=agent: a  # noqa: E731


def get_current_agent():
    """Return the bound agent, or ``None`` if unbound / garbage-collected."""
    with _lock:
        ref = _current_agent
    if ref is None:
        return None
    try:
        return ref()
    except Exception:  # dead or exotic ref — treat as unbound
        return None


def _load_slash_cmds():
    """Locate GA's ``slash_cmds`` once, dependency-free.

    GA's runtime imports frontends flat (``import slash_cmds``), the runner
    sees the vendored tree as a namespace package. Try both, then fall back
    to loading the sibling file by path so the module never hard-depends on
    sys.path layout.
    """
    global _slash_cmds, _slash_cmds_loaded
    if _slash_cmds_loaded:
        return _slash_cmds
    _slash_cmds_loaded = True
    module = None
    try:
        from frontends import slash_cmds as module  # type: ignore[no-redef]
    except Exception:
        module = None
    if module is None:
        try:
            import slash_cmds as module  # type: ignore[no-redef]
        except Exception:
            module = None
    if module is None or not hasattr(module, "prompt_for"):
        path = Path(__file__).resolve().parent / "slash_cmds.py"
        try:
            spec = importlib.util.spec_from_file_location(
                "_galley_facade_slash_cmds", path
            )
            if spec is not None and spec.loader is not None:
                loaded = importlib.util.module_from_spec(spec)
                sys.modules.setdefault("_galley_facade_slash_cmds", loaded)
                spec.loader.exec_module(loaded)
                module = loaded
        except Exception:
            module = None
    if module is not None and hasattr(module, "prompt_for"):
        _slash_cmds = module
    return _slash_cmds


def install(cls) -> None:
    """Idempotent mount: every task submitted to ``cls`` binds its agent.

    Mirrors the ``install(cls)`` monkey-patch pattern of GA's own frontend
    commands (``btw_cmd``, ``review_cmd``, ``continue_cmd``): it never
    changes task semantics, only records which agent is live.
    """
    if cls is None:
        return
    orig = getattr(cls, "put_task", None)
    if orig is None or getattr(orig, "_galley_facade_bound", False):
        return

    def put_task(self, *args, **kwargs):
        bind_agent(self)
        return orig(self, *args, **kwargs)

    put_task._galley_facade_bound = True  # type: ignore[attr-defined]
    cls.put_task = put_task


def _mode_state(agent, name: str) -> str:
    """``running`` only while this mode is armed AND the agent is alive."""
    if agent is None:
        return "idle"
    with _lock:
        armed = _armed.get(agent)
    return "running" if armed == name and getattr(agent, "is_running", False) else "idle"


def _do_slash(payload: dict) -> dict:
    name = str(payload.get("name") or "").strip().lstrip("/").lower()
    if not name:
        return {"ok": False, "error": "missing name"}
    if name not in MODES:
        return {"ok": False, "error": "unsupported mode"}
    agent = get_current_agent()
    if agent is None or not hasattr(agent, "put_task"):
        return {"ok": False, "error": "GA_RUNTIME_NOT_READY"}
    if _mode_state(agent, name) == "running":
        return {"ok": False, "error": "mode already running"}
    slash_cmds = _load_slash_cmds()
    if slash_cmds is None:
        return {"ok": False, "error": "GA_SLASH_CMDS_MISSING"}
    args = payload.get("args")
    prompt = slash_cmds.prompt_for("/" + name, args if isinstance(args, str) else "")
    if not prompt:
        return {"ok": False, "error": "GA_PROMPT_BUILD_FAILED"}
    # Ordinary user turn into the CURRENT agent: no new agent, no new
    # session, exactly what the TUI's `_submit` does for /hive & co.
    agent.put_task(prompt, source="user")
    with _lock:
        _armed[agent] = name
    return {
        "ok": True,
        "name": name,
        "promptPreview": prompt[:PROMPT_PREVIEW_CHARS],
    }


def _do_stop(payload: dict) -> dict:
    agent = get_current_agent()
    if agent is None:
        return {"ok": False, "error": "GA_RUNTIME_NOT_READY"}
    if hasattr(agent, "abort"):
        agent.abort()
    with _lock:
        _armed.pop(agent, None)
    return {"ok": True}


def _do_status(payload: dict) -> dict:
    agent = get_current_agent()
    return {
        "ok": True,
        "modes": [{"name": name, "state": _mode_state(agent, name)} for name in MODES],
    }


_ACTIONS = {
    "slash": _do_slash,
    "stop": _do_stop,
    "status": _do_status,
}


def dispatch(action, payload=None) -> dict:
    """Single entrypoint; never raises, never leaks a traceback."""
    if not isinstance(payload, dict):
        payload = {}
    handler = _ACTIONS.get(action)
    if handler is None:
        return {"ok": False, "error": "unsupported action"}
    try:
        return handler(payload)
    except Exception:
        return {"ok": False, "error": "GA_FACADE_ERROR"}
