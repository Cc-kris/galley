"""Expand execution-mode slash commands before GA sees the message.

The desktop Composer's mode menu is one control surface for five modes
that live at different layers:

* Goal is native: Galley's goal engine arms it, no text involved.
* The other four are GA modes, and upstream ships them as *prompt
  injections* built by ``frontends/slash_cmds.py`` (``build_hive_prompt``
  and friends). The TUI calls ``slash_cmds.prompt_for(head, tail)`` and
  re-submits the result.

GA core does not do that itself: ``agentmain._handle_slash_cmd`` only
understands ``/session.*`` and ``/resume``, so a message arriving as
"/hive target" would reach the model as literal text. Expanding here, at
the bridge, keeps the behaviour identical to the TUI without touching the
managed-ga patch stack.

The GA table is the single source of truth for the wording; this module
only decides *which* messages are mode invocations and forwards the rest
untouched (``/btw``, ``/session.*``, ordinary text).
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Callable, Optional

#: Slashes the Composer's mode menu can emit. Kept in sync with
#: ``gui/src/lib/modes.ts`` (transport = "ga-slash").
MODE_SLASH_COMMANDS = ("/goal", "/hive", "/conductor", "/morphling", "/autorun")

_REPO_ROOT = Path(__file__).resolve().parents[1]
_GA_CODE_DIR = _REPO_ROOT / "managed-ga" / "code"

_SLASH_RE = re.compile(r"^\s*(/[A-Za-z]+)(?:[ \t]+(.*))?$", re.S)

_prompt_for: Optional[Callable[[str, str], Optional[str]]] = None
_loaded = False


def _load_prompt_for() -> Optional[Callable[[str, str], Optional[str]]]:
    """Locate GA's ``slash_cmds.prompt_for``, once.

    ``frontends`` is importable when the bridge runs inside GA's code dir
    (the normal case). When it is not — unit tests, tooling — fall back to
    the vendored copy under ``managed-ga/code``.
    """
    global _prompt_for, _loaded
    if _loaded:
        return _prompt_for
    _loaded = True
    try:
        from frontends import slash_cmds  # type: ignore
    except Exception:
        slash_cmds = None  # type: ignore
        if (_GA_CODE_DIR / "frontends" / "slash_cmds.py").is_file():
            sys.path.insert(0, str(_GA_CODE_DIR))
            try:
                from frontends import slash_cmds  # type: ignore
            except Exception:
                slash_cmds = None  # type: ignore
    if slash_cmds is not None and hasattr(slash_cmds, "prompt_for"):
        _prompt_for = slash_cmds.prompt_for
    return _prompt_for


def split_mode_slash(text: str) -> Optional[tuple[str, str]]:
    """Return ``(command, args)`` for a mode slash, else ``None``."""
    if not isinstance(text, str):
        return None
    match = _SLASH_RE.match(text)
    if not match:
        return None
    command = match.group(1).lower()
    if command not in MODE_SLASH_COMMANDS:
        return None
    return command, (match.group(2) or "").strip()


def expand_mode_slash(
    text: str,
    *,
    prompt_for: Optional[Callable[[str, str], Optional[str]]] = None,
) -> str:
    """Rewrite a mode slash into its injected prompt, or return it as-is.

    Returning the original text on every non-mode or unresolvable case is
    deliberate: the bridge must never swallow a message.
    """
    parsed = split_mode_slash(text)
    if parsed is None:
        return text
    command, args = parsed
    builder = prompt_for or _load_prompt_for()
    if builder is None:
        return text
    try:
        prompt = builder(command, args)
    except Exception:
        return text
    return prompt or text
