"""TASK-016 acceptance #8 — GA-process-level end-to-end check.

Runs against the *shipped* managed-GA payload (managed-ga/code), i.e. the
tree that patch 0030 produces, not a hand-made mock:

1. GA's own frontend class (`frontends/chatapp_common.py` -> `_GA`) is
   imported the way GA imports it, and we assert the 0030 mount really
   wrapped its `put_task` (`_galley_facade_bound` marker).
2. GA's real `frontends/slash_cmds.py` builders produce a non-empty prompt
   for each of the four modes.
3. The facade module from the same payload dispatches `slash` for each mode
   into one live agent and `stop` aborts it; `status` reports the state.

No LLM is contacted: step 3 uses a stub agent, so this proves the wiring
(GA class mount -> real mode prompt -> facade -> agent), not model output.

Usage: python3 docs/v1.4/evidence/TASK-016/e2e_facade_check.py
"""
from __future__ import annotations

import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[4]
PAYLOAD = REPO / "managed-ga" / "code"
sys.path.insert(0, str(PAYLOAD))
sys.path.insert(0, str(PAYLOAD / "frontends"))

import chatapp_common  # noqa: E402  (GA imports its frontends flat)
import galley_facade  # noqa: E402  (the facade as GA sees it)
import slash_cmds  # noqa: E402  (GA's real mode prompt builders)

MODES = ("hive", "conductor", "morphling", "autorun")


class StubAgent:
    """Stands in for GA's live agent.

    ``put_task`` mirrors GA's real signature
    (``agentmain.GeneraticAgent.put_task(query, source="user", images=None)``)
    so the facade's call is exercised exactly as it will be in production.
    """

    def __init__(self) -> None:
        self.tasks: list[str] = []
        self.sources: list[str] = []
        self.aborted = False
        self.is_running = True

    def put_task(self, query, source="user", images=None) -> None:
        self.tasks.append(query)
        self.sources.append(source)

    def abort(self) -> None:
        self.aborted = True


def main() -> int:
    failures: list[str] = []

    # 1. the 0030 mount really wraps GA's frontend class
    ga_cls = getattr(chatapp_common, "_GA", None)
    if ga_cls is None:
        failures.append("_GA not found in chatapp_common")
    elif not getattr(ga_cls.put_task, "_galley_facade_bound", False):
        failures.append("_GA.put_task is NOT wrapped by the facade mount")
    else:
        print("[ok] 0030 mount wrapped GA's _GA.put_task")

    # 2. GA's real builders produce a prompt for every mode
    for mode in MODES:
        prompt = slash_cmds.prompt_for("/" + mode, "")
        if not prompt or not prompt.strip():
            failures.append(f"real slash_cmds.prompt_for('/{mode}') is empty")
        else:
            print(f"[ok] real GA prompt for /{mode}: {len(prompt)} chars")

    # 3. facade dispatches into ONE live agent, then stops it
    agent = StubAgent()
    galley_facade.bind_agent(agent)
    for mode in MODES:
        result = galley_facade.dispatch("slash", {"name": mode})
        if not result.get("ok"):
            failures.append(f"slash dispatch failed for {mode}: {result}")
            continue
        print(
            f"[ok] facade slash /{mode} -> ok, "
            f"agent tasks={len(agent.tasks)}, prompt={len(agent.tasks[-1])} chars"
        )
    if len(agent.tasks) != len(MODES):
        failures.append(f"expected {len(MODES)} tasks on the agent, got {len(agent.tasks)}")

    state = galley_facade.dispatch("status", {})
    if not state.get("ok"):
        failures.append(f"status dispatch failed: {state}")
    else:
        print(f"[ok] facade status -> {state}")

    stopped = galley_facade.dispatch("stop", {})
    if not stopped.get("ok"):
        failures.append(f"stop dispatch failed: {stopped}")
    if not agent.aborted:
        failures.append("stop did not abort the live agent")
    else:
        print("[ok] facade stop aborted the live agent")

    if failures:
        print("\nFAILURES:")
        for item in failures:
            print(" -", item)
        return 1
    print("\nE2E OK: mount + real GA prompts + facade dispatch/stop/status")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
