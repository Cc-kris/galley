"""Tests for runner.mode_slash — the bridge-side mode expansion."""

from __future__ import annotations

import pytest

from runner import mode_slash


def test_split_recognizes_mode_slashes() -> None:
    assert mode_slash.split_mode_slash("/hive 集群目标") == ("/hive", "集群目标")
    assert mode_slash.split_mode_slash("/conductor") == ("/conductor", "")
    assert mode_slash.split_mode_slash("  /MORPHLING\trepo/x  ") == (
        "/morphling",
        "repo/x",
    )


def test_split_ignores_non_mode_text() -> None:
    for text in ("hello", "/btw check this", "/session.model=x", "/unknown", ""):
        assert mode_slash.split_mode_slash(text) is None


def test_expand_uses_ga_builders() -> None:
    """The vendored GA table is the source of truth for the wording."""
    prompt = mode_slash.expand_mode_slash("/hive 集群目标X")
    assert "Hive" in prompt
    assert "集群目标X" in prompt


def test_expand_forwards_args_verbatim() -> None:
    seen: list[tuple[str, str]] = []

    def fake(cmd: str, args: str) -> str:
        seen.append((cmd, args))
        return f"PROMPT:{cmd}:{args}"

    out = mode_slash.expand_mode_slash("/conductor 修登录", prompt_for=fake)
    assert out == "PROMPT:/conductor:修登录"
    assert seen == [("/conductor", "修登录")]


def test_expand_passes_unknown_and_plain_text_through() -> None:
    assert mode_slash.expand_mode_slash("normal message") == "normal message"
    assert mode_slash.expand_mode_slash("/btw hi") == "/btw hi"


def test_expand_survives_a_failing_builder() -> None:
    def boom(cmd: str, args: str) -> str:
        raise RuntimeError("builder exploded")

    assert mode_slash.expand_mode_slash("/autorun seed", prompt_for=boom) == "/autorun seed"


def test_expand_returns_text_when_builder_declines() -> None:
    assert (
        mode_slash.expand_mode_slash("/goal 目标", prompt_for=lambda c, a: None)
        == "/goal 目标"
    )

def test_expand_ignores_a_polluted_frontends_module(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Regression: another test (or the TUI) may cache a `frontends` package.

    Resolving through ``sys.modules`` made the expansion silently degrade to
    verbatim text once that happened; loading the vendored file by path keeps
    it working.
    """
    import sys
    import types

    mode_slash._prompt_for = None
    mode_slash._loaded = False
    bogus = types.ModuleType("frontends")
    bogus_slash = types.ModuleType("frontends.slash_cmds")
    bogus.slash_cmds = bogus_slash  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "frontends", bogus)
    monkeypatch.setitem(sys.modules, "frontends.slash_cmds", bogus_slash)

    assert "Hive" in mode_slash.expand_mode_slash("/hive 目标")
