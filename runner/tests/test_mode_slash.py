"""Tests for runner.mode_slash — the bridge-side mode expansion."""

from __future__ import annotations

from runner import mode_slash


def test_split_recognizes_mode_slashes():
    assert mode_slash.split_mode_slash("/hive 集群目标") == ("/hive", "集群目标")
    assert mode_slash.split_mode_slash("/conductor") == ("/conductor", "")
    assert mode_slash.split_mode_slash("  /MORPHLING\trepo/x  ") == (
        "/morphling",
        "repo/x",
    )


def test_split_ignores_non_mode_text():
    for text in ("hello", "/btw check this", "/session.model=x", "/unknown", ""):
        assert mode_slash.split_mode_slash(text) is None


def test_expand_uses_ga_builders():
    """The vendored GA table is the source of truth for the wording."""
    prompt = mode_slash.expand_mode_slash("/hive 集群目标X")
    assert "Hive" in prompt
    assert "集群目标X" in prompt


def test_expand_forwards_args_verbatim():
    seen: list[tuple[str, str]] = []

    def fake(cmd: str, args: str) -> str:
        seen.append((cmd, args))
        return f"PROMPT:{cmd}:{args}"

    out = mode_slash.expand_mode_slash("/conductor 修登录", prompt_for=fake)
    assert out == "PROMPT:/conductor:修登录"
    assert seen == [("/conductor", "修登录")]


def test_expand_passes_unknown_and_plain_text_through():
    assert mode_slash.expand_mode_slash("normal message") == "normal message"
    assert mode_slash.expand_mode_slash("/btw hi") == "/btw hi"


def test_expand_survives_a_failing_builder():
    def boom(cmd: str, args: str) -> str:
        raise RuntimeError("builder exploded")

    assert mode_slash.expand_mode_slash("/autorun seed", prompt_for=boom) == "/autorun seed"


def test_expand_returns_text_when_builder_declines():
    assert (
        mode_slash.expand_mode_slash("/goal 目标", prompt_for=lambda c, a: None)
        == "/goal 目标"
    )
