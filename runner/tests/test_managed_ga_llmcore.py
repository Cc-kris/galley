"""Managed GenericAgent parser compatibility tests."""
from __future__ import annotations

import importlib
import json
import os
import sys
import types
from collections.abc import Callable, Generator, Iterator, Sequence
from pathlib import Path
from typing import Any, cast

import pytest

_MANAGED_GA_CODE = Path(__file__).resolve().parents[2] / "managed-ga" / "code"
if str(_MANAGED_GA_CODE) not in sys.path:
    sys.path.insert(0, str(_MANAGED_GA_CODE))

_PREVIOUS_DONT_WRITE_BYTECODE = sys.dont_write_bytecode
sys.dont_write_bytecode = True

try:
    import urllib3 as _real_urllib3  # noqa: F401
except ImportError:
    urllib3_stub = types.ModuleType("urllib3")
    urllib3_typed = cast(Any, urllib3_stub)
    urllib3_typed.exceptions = types.SimpleNamespace(InsecureRequestWarning=Warning)
    urllib3_typed.disable_warnings = lambda *_args, **_kwargs: None
    # Upstream 1b6442f hooks urllib3.connection.HTTPConnection.request at import
    # time (abort() socket registry); the stub needs that attribute chain.
    urllib3_typed.connection = types.SimpleNamespace(
        HTTPConnection=type("HTTPConnection", (), {"request": lambda self, *a, **k: None})
    )
    sys.modules.setdefault("urllib3", urllib3_stub)

try:
    import llmcore  # noqa: E402
finally:
    sys.dont_write_bytecode = _PREVIOUS_DONT_WRITE_BYTECODE

# Re-bind the fake transport errors to the `requests` implementation the tests
# actually imported (real package on CI, stub locally). llmcore's retry
# classifier does `isinstance(exc, requests.ConnectionError/Timeout/...)`, so
# locally-invented classes would silently stop counting as network failures.
_RequestError = llmcore.requests.exceptions.RequestException
_ConnectionError = llmcore.requests.ConnectionError
_Timeout = llmcore.requests.Timeout
_ChunkedEncodingError = llmcore.requests.exceptions.ChunkedEncodingError


def test_tryparse_repairs_raw_windows_path_backslashes() -> None:
    raw = r'{"name":"file_read","arguments":{"path":"D:\GenericAgent\memory\sophub.md"}}'

    parsed = llmcore.tryparse(raw)

    assert parsed["arguments"]["path"] == "D:/GenericAgent/memory/sophub.md"


def test_tryparse_repairs_doubled_quotes_around_windows_path() -> None:
    raw = r'{"name":"file_read","arguments":{"path":""D:\GenericAgent\memory\sophub.md""}}'

    parsed = llmcore.tryparse(raw)

    assert parsed["arguments"]["path"] == "D:/GenericAgent/memory/sophub.md"


def test_tryparse_restores_json_escape_letters_in_raw_windows_path() -> None:
    raw = r'{"name":"file_read","arguments":{"path":"D:\new\test.md"}}'

    parsed = llmcore.tryparse(raw)

    assert parsed["arguments"]["path"] == "D:/new/test.md"


def test_tryparse_strips_user_quotes_from_valid_windows_path_value() -> None:
    raw = json.dumps(
        {
            "name": "file_read",
            "arguments": {"path": r'"D:\GenericAgent\memory\sophub.md"'},
        },
        ensure_ascii=False,
    )

    parsed = llmcore.tryparse(raw)

    assert parsed["arguments"]["path"] == "D:/GenericAgent/memory/sophub.md"


def test_tryparse_does_not_normalize_non_path_string_fields() -> None:
    raw = json.dumps(
        {
            "name": "code_run",
            "arguments": {"script": r'print("D:\new\test.md")'},
        },
        ensure_ascii=False,
    )

    parsed = llmcore.tryparse(raw)

    assert parsed["arguments"]["script"] == r'print("D:\new\test.md")'


def test_codex_wham_usage_message_uses_later_exhausted_window() -> None:
    message = llmcore._codex_usage_limit_message_from_wham(
        {
            "rate_limit": {
                "limit_reached": True,
                "primary_window": {
                    "used_percent": 100,
                    "reset_after_seconds": 600,
                },
                "secondary_window": {
                    "used_percent": 100,
                    "reset_after_seconds": 7200,
                },
            }
        },
        now=1_700_000_000,
    )

    assert message is not None
    assert "next reset in 2 hours" in message


def test_codex_wham_usage_message_handles_temporary_limit() -> None:
    message = llmcore._codex_usage_limit_message_from_wham(
        {"rate_limit": {"limit_reached": False}},
        now=1_700_000_000,
    )

    assert message == "Codex request was rate limited temporarily; retry shortly"


def test_codex_stream_final_429_appends_quota_reset_hint(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FakePostResponse:
        status_code = 429
        headers: dict[str, str] = {}
        text = "quota exhausted"

        def __enter__(self) -> FakePostResponse:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    class FakeGetResponse:
        status_code = 200

        def json(self) -> dict[str, Any]:
            return {
                "rate_limit": {
                    "limit_reached": True,
                    "primary_window": {
                        "used_percent": 100,
                        "reset_after_seconds": 3600,
                    },
                }
            }

    monkeypatch.setattr(
        llmcore.requests,
        "post",
        lambda *_args, **_kwargs: FakePostResponse(),
        raising=False,
    )
    monkeypatch.setattr(
        llmcore.requests,
        "get",
        lambda *_args, **_kwargs: FakeGetResponse(),
        raising=False,
    )
    monkeypatch.setattr(llmcore.time, "time", lambda: 1_700_000_000)
    sess = types.SimpleNamespace(
        name="codex-test",
        max_retries=0,
        stream=True,
        connect_timeout=1,
        read_timeout=10,
        proxies=None,
        verify=True,
        codex_backend=True,
    )

    chunks = list(
        llmcore._stream_with_retry(
            sess,
            "https://example.test",
            {},
            {},
            lambda _r: iter(()),
        )
    )

    assert chunks
    assert "quota exhausted" in chunks[0]
    assert "next reset in 1 hour" in chunks[0]


def test_non_codex_stream_final_429_is_unchanged(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FakePostResponse:
        status_code = 429
        headers: dict[str, str] = {}
        text = "plain rate limit"

        def __enter__(self) -> FakePostResponse:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    monkeypatch.setattr(
        llmcore.requests,
        "post",
        lambda *_args, **_kwargs: FakePostResponse(),
        raising=False,
    )
    monkeypatch.setattr(
        llmcore.requests,
        "get",
        lambda *_args, **_kwargs: pytest.fail("WHAM should not be called for non-Codex"),
        raising=False,
    )
    sess = types.SimpleNamespace(
        name="plain-test",
        max_retries=0,
        stream=True,
        connect_timeout=1,
        read_timeout=10,
        proxies=None,
        verify=True,
        codex_backend=False,
    )

    chunks = list(
        llmcore._stream_with_retry(
            sess,
            "https://example.test",
            {},
            {},
            lambda _r: iter(()),
        )
    )

    assert chunks == ["!!!Error: HTTP 429: plain rate limit"]


def test_retry_after_over_cap_error_carries_server_value(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Patch 0021: when the relay's Retry-After exceeds max_retry_after, the
    give-up message names the value so the user can size the cap."""

    class FakePostResponse:
        status_code = 524
        headers: dict[str, str] = {"retry-after": "120"}
        text = "<!DOCTYPE html>"

        def __enter__(self) -> FakePostResponse:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    monkeypatch.setattr(
        llmcore.requests,
        "post",
        lambda *_args, **_kwargs: FakePostResponse(),
        raising=False,
    )
    sess = types.SimpleNamespace(
        name="relay-test",
        max_retries=3,
        max_retry_after=60.0,
        stream=True,
        connect_timeout=1,
        read_timeout=10,
        proxies=None,
        verify=True,
        codex_backend=False,
    )

    chunks = list(
        llmcore._stream_with_retry(
            sess,
            "https://example.test",
            {},
            {},
            lambda _r: iter(()),
        )
    )

    assert chunks == [
        "!!!Error: HTTP 524 (retry-after 120s > 60s cap): <!DOCTYPE html>"
    ]


def _exhaust(gen: Any) -> Any:
    try:
        while True:
            next(gen)
    except StopIteration as e:
        return e.value


def _sse(*events: dict[str, Any]) -> list[str]:
    return [f"data: {json.dumps(e)}" for e in events]


def _thinking_stream(*thinking_deltas: str) -> list[str]:
    return _sse(
        {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking"}},
        *(
            {
                "type": "content_block_delta",
                "index": 0,
                "delta": {"type": "thinking_delta", "thinking": d},
            }
            for d in thinking_deltas
        ),
        {"type": "content_block_stop", "index": 0},
        {"type": "content_block_start", "index": 1, "content_block": {"type": "text"}},
        {
            "type": "content_block_delta",
            "index": 1,
            "delta": {"type": "text_delta", "text": "The answer."},
        },
        {"type": "content_block_stop", "index": 1},
        {"type": "message_stop"},
    )


def _collect(gen: Any) -> tuple[list[str], Any]:
    chunks: list[str] = []
    try:
        while True:
            chunks.append(next(gen))
    except StopIteration as e:
        return chunks, e.value


def test_native_thinking_streams_in_band_tagged() -> None:
    """Patch 0016: upstream yields each thinking_delta raw, which puts untagged
    reasoning into the same stream as the answer. Galley streams it live inside
    <thinking>: the tag opens with the first reasoning text and closes at the
    thinking block's content_block_stop, before the answer."""
    chunks, _ = _collect(llmcore._parse_claude_sse(_thinking_stream("Let me ", "consider X.")))

    assert chunks == ["<thinking>Let me ", "consider X.", "</thinking>", "The answer."]


def test_native_thinking_still_reaches_returned_content_blocks() -> None:
    """Display-side change only: the returned blocks are exactly what upstream
    returns, so session history and signature handling are untouched."""
    _, blocks = _collect(llmcore._parse_claude_sse(_thinking_stream("use </thin", "king> tags")))

    assert blocks == [
        {"type": "thinking", "thinking": "use </thinking> tags", "signature": ""},
        {"type": "text", "text": "The answer."},
    ]


def test_native_thinking_neutralizes_literal_closing_tag() -> None:
    """GA's system prompt tells the model to use <thinking> tags, so its native
    reasoning can quote one. A literal '</thinking>' must not close the wrapper
    early and leak the remainder as body text."""
    chunks, _ = _collect(
        llmcore._parse_claude_sse(
            _thinking_stream("I should use </thinking> tags. Now the real reasoning.")
        )
    )
    stream = "".join(chunks)

    assert stream == (
        "<thinking>I should use </ thinking> tags. Now the real reasoning.</thinking>The answer."
    )


def test_native_thinking_neutralizes_closing_tag_split_across_deltas() -> None:
    """The carry buffer holds back a tail that could still grow into
    '</thinking>' until the next delta decides it."""
    chunks, _ = _collect(llmcore._parse_claude_sse(_thinking_stream("a </thin", "king> b")))

    assert chunks == ["<thinking>a ", "</ thinking> b", "</thinking>", "The answer."]


def test_native_thinking_flushes_held_fragment_at_close() -> None:
    chunks, _ = _collect(llmcore._parse_claude_sse(_thinking_stream("ends in </think")))

    assert chunks == ["<thinking>ends in ", "</think</thinking>", "The answer."]


def test_whitespace_only_thinking_emits_nothing() -> None:
    chunks, _ = _collect(llmcore._parse_claude_sse(_thinking_stream("   \n  ")))

    assert chunks == ["The answer."]


def test_native_thinking_leading_whitespace_waits_for_text() -> None:
    chunks, _ = _collect(llmcore._parse_claude_sse(_thinking_stream("  \n", "Hmm")))

    assert chunks == ["<thinking>  \nHmm", "</thinking>", "The answer."]


def test_native_thinking_closes_before_truncation_warning() -> None:
    """A stream cut mid-thinking (no content_block_stop) still closes the tag,
    and the warning lands after it as answer text."""
    lines = _sse(
        {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking"}},
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "thinking_delta", "thinking": "partial"},
        },
    )
    chunks, _ = _collect(llmcore._parse_claude_sse(lines))

    assert chunks[:2] == ["<thinking>partial", "</thinking>"]
    assert len(chunks) == 3 and "</thinking>" not in chunks[2]


def test_native_thinking_closes_before_sse_error_warning() -> None:
    lines = _sse(
        {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking"}},
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "thinking_delta", "thinking": "partial"},
        },
        {"type": "error", "error": {"message": "invalid request"}},
    )
    chunks, _ = _collect(llmcore._parse_claude_sse(lines))

    assert chunks == [
        "<thinking>partial",
        "</thinking>",
        "\n\n!!!Error: SSE invalid request",
    ]


def _oai_stream(*deltas: dict[str, Any], done: bool = True) -> list[str]:
    lines = [f"data: {json.dumps({'choices': [{'delta': d}]})}" for d in deltas]
    return lines + (["data: [DONE]"] if done else [])


def _parse_oai(lines: Any) -> tuple[list[str], Any]:
    return _collect(llmcore._parse_openai_sse(lines, "chat_completions"))


def test_chat_completions_reasoning_closes_before_first_content() -> None:
    chunks, blocks = _parse_oai(
        _oai_stream(
            {"reasoning_content": "Think "},
            {"reasoning": "more."},
            {"content": "Answer"},
            {"content": " done"},
        )
    )

    assert chunks == ["<thinking>Think ", "more.", "</thinking>", "Answer", " done"]
    assert blocks == [
        {"type": "thinking", "thinking": "Think more."},
        {"type": "text", "text": "Answer done"},
    ]


def test_chat_completions_reasoning_closes_at_first_tool_call_delta() -> None:
    call = {"index": 0, "id": "c1", "function": {"name": "f", "arguments": ""}}
    args = {"index": 0, "function": {"arguments": '{"a": 1}'}}
    raw = _oai_stream(
        {"reasoning_content": "Plan."}, {"tool_calls": [call]}, {"tool_calls": [args]}
    )
    consumed: list[int] = []

    def lines() -> Any:
        for i, line in enumerate(raw):
            consumed.append(i)
            yield line

    gen = llmcore._parse_openai_sse(lines(), "chat_completions")
    assert next(gen) == "<thinking>Plan."
    assert next(gen) == "</thinking>"
    # Closed while handling the first tool_calls line, not at stream end.
    assert consumed == [0, 1]
    chunks, blocks = _collect(gen)

    assert chunks == []
    assert blocks == [
        {"type": "thinking", "thinking": "Plan."},
        {"type": "tool_use", "id": "c1", "name": "f", "input": {"a": 1}},
    ]


@pytest.mark.parametrize("done", [True, False])
def test_chat_completions_reasoning_only_stream_closes_at_end(done: bool) -> None:
    chunks, blocks = _parse_oai(_oai_stream({"reasoning_content": "Only thinking"}, done=done))

    assert chunks[:2] == ["<thinking>Only thinking", "</thinking>"]
    if done:
        assert len(chunks) == 2
        assert blocks == [{"type": "thinking", "thinking": "Only thinking"}]
        assert blocks.status == "complete"
    else:
        assert "Stream interrupted" in chunks[2]
        assert blocks.status == "incomplete"
        assert blocks.output_started
        assert not any(b["type"] == "tool_use" for b in blocks)


def test_chat_completions_neutralizes_closing_tag_split_across_deltas() -> None:
    chunks, blocks = _parse_oai(
        _oai_stream(
            {"reasoning_content": "a </thi"},
            {"reasoning_content": "nking> b"},
            {"content": "c"},
        )
    )

    assert chunks == ["<thinking>a ", "</ thinking> b", "</thinking>", "c"]
    assert blocks == [
        {"type": "thinking", "thinking": "a </thinking> b"},
        {"type": "text", "text": "c"},
    ]


def test_chat_completions_whitespace_only_reasoning_emits_nothing() -> None:
    chunks, blocks = _parse_oai(_oai_stream({"reasoning_content": "\n\n"}, {"content": "Hi"}))

    assert chunks == ["Hi"]
    # Returned blocks are unchanged from upstream: the raw reasoning stays.
    assert blocks == [
        {"type": "thinking", "thinking": "\n\n"},
        {"type": "text", "text": "Hi"},
    ]


def test_native_tool_client_keeps_non_text_image_blocks(tmp_path: Path) -> None:
    class FakeBackend:
        def __init__(self) -> None:
            self.history: list[dict[str, Any]] = []
            self.name = "fake"
            self.model = "fake-model"
            self.merged: dict[str, Any] | None = None

        def ask(self, merged: dict[str, Any]) -> Any:
            self.merged = merged
            if False:
                yield ""
            return llmcore.MockResponse("", "ok", [], "{}")

    backend = FakeBackend()
    client = llmcore.NativeToolClient(backend)
    client.log_path = str(tmp_path / "llm.log")
    image_block = {
        "type": "image",
        "source": {"type": "base64", "media_type": "image/png", "data": "aA=="},
    }

    _exhaust(
        client.chat(
            [
                {
                    "role": "user",
                    "content": [{"type": "text", "text": "   "}, image_block],
                }
            ]
        )
    )

    assert backend.merged == {"role": "user", "content": [image_block]}


def test_agentmain_image_content_blocks_encodes_local_images(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setenv("GALLEY_GA_STATE_ROOT", str(tmp_path / "state"))
    plugins_stub = types.ModuleType("plugins")
    plugins_typed = cast(Any, plugins_stub)
    plugins_typed.__path__ = []
    hooks_stub = types.ModuleType("plugins.hooks")
    hooks_typed = cast(Any, hooks_stub)
    hooks_typed.discover_and_load = lambda: None
    monkeypatch.setitem(sys.modules, "plugins", plugins_stub)
    monkeypatch.setitem(sys.modules, "plugins.hooks", hooks_stub)
    sys.modules.pop("agentmain", None)
    previous_dont_write_bytecode = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        agentmain = importlib.import_module("agentmain")
    finally:
        sys.dont_write_bytecode = previous_dont_write_bytecode

    image_path = tmp_path / "paste.webp"
    image_path.write_bytes(b"image-bytes")

    blocks = agentmain.image_content_blocks("look", [os.fspath(image_path)])

    assert blocks[0] == {"type": "text", "text": "look"}
    assert blocks[1] == {
        "type": "image",
        "source": {
            "type": "base64",
            "media_type": "image/webp",
            "data": "aW1hZ2UtYnl0ZXM=",
        },
    }


# Safety contract: failures may retry only before output or tool activity.
class _StreamResponse:
    events: list[dict[str, Any]]
    status_code: int
    headers: dict[str, Any]
    failure: BaseException | None
    text: str
    closed: bool

    def __init__(
        self,
        events: list[dict[str, Any]] | None = None,
        status: int = 200,
        headers: dict[str, Any] | None = None,
        failure: BaseException | None = None,
    ) -> None:
        self.events, self.status_code = list(events or []), status
        self.headers, self.failure = headers or {}, failure
        self.text = "upstream unavailable" if status >= 400 else ""
        self.closed = False

    def __enter__(self) -> _StreamResponse: return self

    def __exit__(self, *_args: object) -> None: self.closed = True

    def iter_lines(self) -> Iterator[str]:
        yield from _sse(*self.events)
        if self.failure:
            raise self.failure


_StreamItem = "_StreamResponse | Exception"


def _transport(
    monkeypatch: pytest.MonkeyPatch,
    responses: Sequence[Any],
    *,
    parser: Callable[[Any], Iterator[Any]] | None = None,
    stop: Callable[[], bool] | None = None,
    retries: int = 2,
) -> tuple[list[dict[str, Any]], list[str], Any, Any]:
    sent: list[dict[str, Any]] = []

    def post(*_args: Any, **kwargs: Any) -> _StreamResponse:
        sent.append(kwargs)
        item = responses[len(sent) - 1]
        if isinstance(item, Exception):
            raise item
        return cast(_StreamResponse, item)

    monkeypatch.setattr(llmcore.requests, "post", post, raising=False)
    # Advance only this test's retry clock, without real waits.
    clock = [0.0]

    def now() -> float:
        clock[0] += 1.0
        return clock[0]

    monkeypatch.setattr(llmcore, "time", types.SimpleNamespace(time=now, sleep=lambda _: None))
    sess = types.SimpleNamespace(name="test", max_retries=retries, stream=True,
        connect_timeout=1, read_timeout=1, proxies=None, verify=True,
        should_stop=stop, retry_schedule=[0.5], max_retry_after=60)
    chunks, blocks = _collect(llmcore._stream_with_retry(sess, "https://test.invalid", {}, {},
        parser or (lambda r: llmcore._parse_claude_sse(r.iter_lines()))))
    return sent, chunks, blocks, sess


def _claude_text(text: str = "answer") -> list[dict[str, Any]]:
    return [
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text"}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
        {"type": "content_block_stop", "index": 0},
        {"type": "message_stop"},
    ]


def _claude_tool(raw: str = '{"path":"x"}') -> list[dict[str, Any]]:
    return [
        {"type": "content_block_start", "index": 0,
         "content_block": {"type": "tool_use", "name": "file_read", "id": "t1"}},
        {"type": "content_block_delta", "index": 0,
         "delta": {"type": "input_json_delta", "partial_json": raw}},
        {"type": "content_block_stop", "index": 0},
    ]

@pytest.mark.parametrize("first", [
    _StreamResponse([{"type": "error", "error": {"type": "api_error", "message": "unavailable"}}]),
    _StreamResponse(
        [{"type": "error", "error": {"type": "overloaded_error", "message": "overloaded"}}]
    ),
    _StreamResponse(status=503),
    _StreamResponse(),
    _StreamResponse(failure=_Timeout("timeout before text")),
    _ConnectionError("connect failed"),
])
def test_retry_before_output_hides_failed_attempt(
    monkeypatch: pytest.MonkeyPatch, first: Any
) -> None:
    good = _StreamResponse(_claude_text())
    sent, chunks, blocks, sess = _transport(monkeypatch, [first, good])
    assert len(sent) == 2
    assert chunks == ["answer"]
    assert blocks.status == "complete"
    assert sess.active_response is None
    assert good.closed
    if isinstance(first, _StreamResponse):
        assert first.closed


@pytest.mark.parametrize("ending", [None, _Timeout("timeout"), _ChunkedEncodingError("broken")])
def test_partial_text_is_not_retried(monkeypatch: pytest.MonkeyPatch, ending: Any) -> None:
    first = _StreamResponse(_claude_text("partial")[:2], failure=ending)
    sent, chunks, blocks, _ = _transport(monkeypatch, [first])
    assert len(sent) == 1
    assert chunks[0] == "partial"
    assert blocks.status == "incomplete" and blocks.output_started
    assert first.closed


def test_forbidden_is_not_retried_on_same_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    first = _StreamResponse([{"type": "error", "error": {"status": 403, "message": "Forbidden"}}])
    sent, chunks, blocks, _ = _transport(monkeypatch, [first])
    assert len(sent) == 1
    assert blocks.status == "error" and not blocks.retryable and blocks.failover
    assert "Forbidden" in "".join(chunks)


@pytest.mark.parametrize("events", [_claude_tool()[:1], _claude_tool()[:2], _claude_tool()])
@pytest.mark.parametrize("failure", [None, _Timeout("after tool")])
def test_tool_activity_blocks_retry_and_tool_return(
    monkeypatch: pytest.MonkeyPatch, events: Any, failure: Any
) -> None:
    first = _StreamResponse(events, failure=failure)
    sent, chunks, blocks, _ = _transport(monkeypatch, [first])
    assert len(sent) == 1
    assert blocks.status == "incomplete" and blocks.tool_started
    assert not any(b["type"] == "tool_use" for b in blocks)
    assert first.closed


def test_complete_claude_tool_is_preserved() -> None:
    _, blocks = _collect(llmcore._parse_claude_sse(_sse(*_claude_tool(), {"type": "message_stop"})))
    assert blocks.status == "complete"
    assert blocks[0]["input"] == {"path": "x"}


def test_invalid_tool_arguments_are_not_executable() -> None:
    _, blocks = _collect(
        llmcore._parse_claude_sse(_sse(*_claude_tool('{"path":'), {"type": "message_stop"}))
    )
    assert blocks.status == "incomplete" and blocks.tool_started
    assert not any(b["type"] == "tool_use" for b in blocks)


@pytest.mark.parametrize("when", ["before", "during", "backoff"])
def test_cancel_never_retries_and_closes_response(
    monkeypatch: pytest.MonkeyPatch, when: str
) -> None:
    cancelled = [when == "before"]
    response = _StreamResponse(_claude_text())
    def parser(r: Any) -> Generator[Any, None, Any]:
        if when == "backoff":
            cancelled[0] = True
            return (yield from llmcore._parse_claude_sse(iter(())))
        yield "partial"
        cancelled[0] = True
        yield "must not execute"
        return []
    sent, chunks, blocks, sess = _transport(monkeypatch, [response], parser=parser,
        stop=lambda: cancelled[0])
    assert len(sent) == (0 if when == "before" else 1)
    assert blocks.status == "cancelled"
    if sent:
        assert response.closed and sess.active_response is None


def test_hidden_responses_reasoning_prevents_replay(monkeypatch: pytest.MonkeyPatch) -> None:
    response = _StreamResponse([{"type": "response.reasoning_text.delta", "delta": "hidden"}])
    sent, _, blocks, _ = _transport(monkeypatch, [response],
        parser=lambda r: llmcore._parse_openai_sse(r.iter_lines(), "responses"))
    assert len(sent) == 1 and blocks.status == "incomplete" and blocks.output_started


@pytest.mark.parametrize("mode,events,status", [
    (
        "chat_completions",
        [{"choices": [{"delta": {"content": "ok"}, "finish_reason": "stop"}]}],
        "complete",
    ),
    (
        "chat_completions",
        [{"choices": [{"delta": {"content": "partial"}, "finish_reason": "length"}]}],
        "incomplete",
    ),
    ("responses", [{"type": "response.completed", "response": {}}], "complete"),
    (
        "responses",
        [{"type": "response.incomplete",
          "response": {"incomplete_details": {"reason": "max_output_tokens"}}}],
        "incomplete",
    ),
    (
        "responses",
        [{"type": "response.failed",
          "response": {"error": {"code": "server_error", "message": "failed"}}}],
        "error",
    ),
])
def test_openai_terminal_status(mode: str, events: Any, status: str) -> None:
    _, blocks = _collect(llmcore._parse_openai_sse(_sse(*events), mode))
    assert blocks.status == status
    if status != "complete":
        assert not any(b["type"] == "tool_use" for b in blocks)


@pytest.mark.parametrize("status,output,tool,expected", [
    ("error", False, False, 2), ("incomplete", True, False, 1),
    ("incomplete", False, True, 1), ("cancelled", False, False, 1),
])
def test_pool_switch_only_before_output_and_tool_activity(
    status: str, output: bool, tool: bool, expected: int
) -> None:
    calls = []
    def raw(index: int) -> Generator[Any, None, Any]:
        calls.append(index)
        if index == 0:
            if output:
                yield "partial"
            if status != "cancelled":
                yield "!!!Error: upstream"
            return llmcore.StreamBlocks(status=status, failover=True,
                output_started=output, tool_started=tool)
        yield "good"
        return llmcore.StreamBlocks([{"type": "text", "text": "good"}])
    nodes = [types.SimpleNamespace(name=str(i), should_stop=lambda: False,
        raw_ask=lambda msgs, i=i: raw(i)) for i in range(2)]
    class Pool:
        _sessions = nodes
        _retries = 2
        def _pick(self) -> int:
            return 0
        def _prepare(self, idx: int, msgs: Any) -> Any:
            return msgs
    chunks, blocks = _collect(llmcore.MixinSession.raw_ask(Pool(), []))
    assert len(calls) == expected
    if expected == 2:
        assert chunks == ["good"] and blocks.status == "complete"
    else:
        assert "good" not in chunks and blocks.status == status


def test_interrupted_response_never_dispatches_tools() -> None:
    import agent_loop
    dispatched = []
    ended = []
    response = llmcore.MockResponse(
        "", "partial", [llmcore.MockToolCall("file_write", {})], "", stream_status="incomplete"
    )
    class Client:
        def chat(self, **kwargs: Any) -> Generator[Any, None, Any]:
            yield "partial"
            return response
    handler = types.SimpleNamespace(parent=types.SimpleNamespace(task_dir=None),
        dispatch=lambda *args, **kwargs: dispatched.append(args),
        turn_end_callback=lambda *args: ended.append(args))
    _, result = _collect(
        agent_loop.agent_runner_loop(Client(), "", "do it", handler, [], max_turns=1)
    )
    assert not dispatched
    assert result["result"] == "EXITED"
    assert result["data"]["stream_status"] == "incomplete"
    assert ended


@pytest.mark.parametrize("mode,data,status", [
    ("claude", {"error": {"type": "overloaded_error", "message": "busy"}}, "error"),
    (
        "responses",
        {"status": "failed", "error": {"code": "server_error", "message": "unavailable"}},
        "error",
    ),
    ("chat_completions", {"error": {"code": 403, "message": "forbidden"}}, "error"),
    (
        "claude",
        {"stop_reason": "max_tokens",
         "content": [{"type": "tool_use", "name": "file_write", "input": {}}]},
        "incomplete",
    ),
    (
        "responses",
        {"status": "incomplete",
         "output": [{"type": "function_call", "name": "file_write", "arguments": "{}"}]},
        "incomplete",
    ),
    (
        "chat_completions",
        {"choices": [{"finish_reason": "length", "message": {"content": "partial"}}]},
        "incomplete",
    ),
    (
        "claude",
        {"stop_reason": "end_turn", "content": [{"type": "text", "text": "ok"}]},
        "complete",
    ),
    (
        "responses",
        {"status": "completed",
         "output": [{"type": "message", "content": [{"type": "output_text", "text": "ok"}]}]},
        "complete",
    ),
])
def test_json_transport_status(mode: str, data: Any, status: str) -> None:
    parser = (
        llmcore._parse_claude_json
        if mode == "claude"
        else lambda d: llmcore._parse_openai_json(d, mode)
    )
    chunks, blocks = _collect(parser(data))
    assert blocks.status == status
    if status != "complete":
        assert not any(b["type"] == "tool_use" for b in blocks)
    if status == "error":
        assert not blocks.output_started
        assert blocks.failover


def test_json_error_retries_before_output(monkeypatch: pytest.MonkeyPatch) -> None:
    errors = iter([{"error": {"type": "overloaded_error", "message": "busy"}},
                   {"content": [{"type": "text", "text": "ok"}], "stop_reason": "end_turn"}])
    sent, chunks, blocks, _ = _transport(monkeypatch, [_StreamResponse(), _StreamResponse()],
        parser=lambda r: llmcore._parse_claude_json(next(errors)))
    assert len(sent) == 2 and chunks == ["ok"] and blocks.status == "complete"
