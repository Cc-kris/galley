"""TASK-019: the QQ / DingTalk / WeCom channels.

These three are thin adapters over GA's own frontends; what Galley owns is
the config contract with Core, the credential overlay, log redaction, and
one-process-at-a-time lifetime. Each is asserted here without a vendor SDK:
the stub gateway stands in for the platform.
"""

from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import types
from pathlib import Path
from typing import Any

import pytest

from runner import managed_im_supervisor, managed_runtime


def _restore_stdio(stdout: Any, stderr: Any, real_stdout: Any, real_stderr: Any) -> None:
    sys.stdout = stdout
    sys.stderr = stderr
    sys.__dict__["__stdout__"] = real_stdout
    sys.__dict__["__stderr__"] = real_stderr


# --- TASK-019: QQ / DingTalk / WeCom ---------------------------------------
#
# The three channels are thin adapters over GA's own frontends; what Galley
# owns is the config contract with Core, the credential overlay, the log
# redaction, and one-process-at-a-time lifetime. Each is asserted here
# without a vendor SDK: the stub gateway stands in for the platform.

_CHANNEL_PLATFORMS = ("qq", "dingtalk", "wecom")
_CHANNEL_GA_PATH = Path(__file__).resolve().parents[2] / "managed-ga" / "code"


def _channel_config(platform: str, **fields: Any) -> dict[str, Any]:
    prefix = managed_im_supervisor.CHANNEL_SPECS[platform]["json_prefix"]
    config: dict[str, Any] = {
        f"{prefix}_mode": "websocket",
        f"{prefix}_allowed_users": ["owner-1"],
    }
    for name, value in fields.items():
        config[f"{prefix}_{name}"] = value
    return config


def _channel_env_name(platform: str) -> str:
    name: str = managed_im_supervisor.CHANNEL_SPECS[platform]["env"]
    return name


def test_channel_config_from_env_reads_prefixed_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    for platform in _CHANNEL_PLATFORMS:
        config = _channel_config(platform, app_id="id-1", app_secret="secret-1")
        monkeypatch.setenv(_channel_env_name(platform), json.dumps(config))
        parsed = managed_im_supervisor._channel_config_from_env(platform)
        assert parsed == config
        assert managed_im_supervisor._channel_value(platform, parsed, "app_id") == "id-1"
        assert managed_im_supervisor._channel_allowed_users(platform, parsed) == ["owner-1"]


def test_channel_missing_fields_report_gui_labels(monkeypatch: pytest.MonkeyPatch) -> None:
    cases = {
        # prefix-less config: every required field is named the way Settings
        # renders it, not the way the JSON spells it.
        "qq": ({"app_id": "id-1"}, ["appSecret"]),
        "dingtalk": (
            {"app_id": "id-1", "app_secret": "s-1"},
            ["token", "aesKey"],
        ),
        "wecom": (
            {"app_id": "id-1", "app_secret": "s-1", "token": "t-1"},
            ["aesKey"],
        ),
    }
    for platform, (fields, expected) in cases.items():
        config = _channel_config(platform, **fields)
        assert managed_im_supervisor._channel_missing_fields(platform, config) == expected


def test_channel_mykeys_overlay_drops_galley_only_keys(
    monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = types.ModuleType("llmcore")
    fake._load_mykeys = lambda: {"tg_bot_token": "kept"}  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "llmcore", fake)

    config = _channel_config("qq", app_id="id-1", app_secret="secret-1")
    managed_im_supervisor._install_channel_mykeys("qq", config)
    merged = fake._load_mykeys()

    assert merged["tg_bot_token"] == "kept"
    assert merged["qq_app_id"] == "id-1"
    assert merged["qq_app_secret"] == "secret-1"
    assert merged["qq_allowed_users"] == ["owner-1"]
    assert "qq_mode" not in merged


def test_channel_secrets_are_redacted_in_logs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = "qq-secret-value-9f3a"
    monkeypatch.setenv(
        "GALLEY_QQ_CONFIG_JSON",
        json.dumps(_channel_config("qq", app_id="id-1", app_secret=secret)),
    )
    log_path = tmp_path / "qq.log"
    saved = (sys.stdout, sys.stderr, sys.__stdout__, sys.__stderr__)
    managed_im_supervisor._redirect_logs(log_path)
    try:
        print(f"login failed for app secret {secret}")
    finally:
        _restore_stdio(*saved)
    logged = log_path.read_text(encoding="utf-8")
    assert secret not in logged
    assert "…9f3a" in logged


def _spawn_channel(
    tmp_path: Path, platform: str, config: dict[str, Any]
) -> subprocess.Popen[str]:

    state_dir = tmp_path / platform
    state_dir.mkdir(parents=True, exist_ok=True)
    sop = state_dir / "sop.txt"
    sop.write_text("supervisor prompt", encoding="utf-8")
    env = dict(os.environ)
    env["PYTHONPATH"] = str(Path(__file__).resolve().parents[2])
    # The supervisor refuses to start unless the managed runtime marker is set
    # (`managed_runtime.is_managed_runtime()`). A developer's shell (inside
    # Galley) has this exported, but CI — and any clean env — does not, so set
    # it explicitly here rather than inheriting the ambient value.
    env[managed_runtime.GALLEY_RUNTIME_KIND_ENV] = "managed"
    # The supervisor chdir()s into the managed state root, so it must exist.
    ga_state = state_dir / "ga-state"
    ga_state.mkdir(parents=True, exist_ok=True)
    env[managed_runtime.GALLEY_MANAGED_STATE_ROOT_ENV] = str(ga_state)
    # The supervisor installs GA's mykey loader before it starts, which needs
    # both halves of Galley's model config: the marker path and the JSON the
    # loader hands back. Inside Galley these are already exported into the
    # shell, so a test that only set the runtime kind passed locally and
    # failed in CI with IM_RUNTIME_MISSING. Provide them explicitly instead of
    # inheriting them, using a temp marker so nothing touches a real mykey.
    marker = state_dir / "mykey.json"
    marker.write_text("{}", encoding="utf-8")
    env[managed_runtime.GALLEY_MANAGED_MODEL_CONFIG_PATH_ENV] = str(marker)
    env[managed_runtime.GALLEY_MANAGED_MODEL_CONFIG_ENV] = json.dumps(
        {
            "models": [
                {
                    "protocol": "openai",
                    "apiKey": "test-key",
                    "apiBase": "http://127.0.0.1:1/v1",
                    "model": "test-model",
                }
            ]
        }
    )
    env[_channel_env_name(platform)] = json.dumps(config)
    # install_managed_prompt_profile reads GALLEY_RUNTIME_PROMPT_TEXT, not
    # the supervisor-prompt env above; inside Galley it is exported already.
    env[managed_runtime.GALLEY_RUNTIME_PROMPT_TEXT_ENV] = "test runtime prompt"
    env[managed_im_supervisor.IM_SUPERVISOR_PROMPT_ENV] = "test supervisor prompt"
    env["GALLEY_IM_STUB_GATEWAY"] = "1"
    return subprocess.Popen(
        [
            sys.executable,
            "-m",
            "runner.managed_im_supervisor",
            "--platform",
            platform,
            "--ga-path",
            str(_CHANNEL_GA_PATH),
            "--state-dir",
            str(state_dir),
            "--sop-path",
            str(sop),
        ],
        cwd=str(Path(__file__).resolve().parents[2]),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )


def _read_status(proc: subprocess.Popen[str]) -> dict[str, Any]:
    import time

    assert proc.stdout is not None and proc.stderr is not None
    deadline = time.time() + 30
    line = ""
    while time.time() < deadline:
        line = proc.stdout.readline()
        if line.strip():
            parsed: dict[str, Any] = json.loads(line)
            return parsed
    raise AssertionError(f"no status line: {proc.stderr.read()[:500]}")


@pytest.mark.skipif(
    not (_CHANNEL_GA_PATH / "llmcore.py").is_file(),
    reason="managed GA payload is not checked out",
)
@pytest.mark.parametrize("platform", _CHANNEL_PLATFORMS)
def test_channel_stub_gateway_closes_loop(tmp_path: Path, platform: str) -> None:
    import time
    import urllib.request

    proc = _spawn_channel(
        tmp_path, platform, _channel_config(platform, app_id="id-1", app_secret="s-1",
                                           token="t-1", aes_key="k-1" * 8)
    )
    try:
        status = _read_status(proc)
        assert status["state"] == "running", status
        stub = status["stubUrl"]

        def post(payload: dict[str, Any]) -> Any:
            request = urllib.request.Request(
                stub + "/inbound",
                data=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json"},
            )
            return json.loads(urllib.request.urlopen(request, timeout=10).read())

        # An unknown sender is dropped without reaching the agent.
        post({"id": "m0", "user": "intruder", "text": "/help"})
        time.sleep(0.3)
        assert json.loads(urllib.request.urlopen(stub + "/outbound", timeout=10).read()) == {
            "replies": []
        }

        # An allow-listed sender gets the command list back.
        post({"id": "m1", "user": "owner-1", "text": "/help"})
        deadline = time.time() + 15
        replies: list[dict[str, Any]] = []
        while time.time() < deadline:
            replies = json.loads(
                urllib.request.urlopen(stub + "/outbound", timeout=10).read()
            )["replies"]
            if replies:
                break
            time.sleep(0.2)
        assert replies, "no reply reached the stub outbox"
        assert replies[0]["chat_id"] == "owner-1"
        assert "命令列表" in replies[0]["text"]
    finally:
        proc.terminate()
        proc.wait(timeout=20)


@pytest.mark.skipif(
    not (_CHANNEL_GA_PATH / "llmcore.py").is_file(),
    reason="managed GA payload is not checked out",
)
def test_channel_second_start_is_refused(tmp_path: Path) -> None:

    config = _channel_config("qq", app_id="id-1", app_secret="s-1")
    proc = _spawn_channel(tmp_path, "qq", config)
    try:
        assert _read_status(proc)["state"] == "running"
        second = _spawn_channel(tmp_path, "qq", config)
        stdout, _ = second.communicate(timeout=30)
        assert second.returncode == 1
        assert "already running" in stdout
    finally:
        proc.terminate()
        proc.wait(timeout=20)


@pytest.mark.skipif(
    not (_CHANNEL_GA_PATH / "llmcore.py").is_file(),
    reason="managed GA payload is not checked out",
)
def test_channel_stops_within_five_seconds(tmp_path: Path) -> None:
    import time

    proc = _spawn_channel(tmp_path, "qq", _channel_config("qq", app_id="i", app_secret="s"))
    try:
        assert _read_status(proc)["state"] == "running"
    except BaseException:
        proc.terminate()
        proc.wait(timeout=20)
        raise
    started = time.time()
    proc.terminate()
    proc.wait(timeout=20)
    assert time.time() - started < 5



def test_channel_missing_sdk_stops_before_vendor_import(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import argparse

    from runner import im_dependencies

    platform = "qq"
    monkeypatch.setenv(
        _channel_env_name(platform),
        json.dumps(_channel_config(platform, app_id="id-1", app_secret="s-1")),
    )
    monkeypatch.delenv("GALLEY_IM_STUB_GATEWAY", raising=False)
    monkeypatch.setattr(managed_im_supervisor, "_install_paths", lambda _: None)
    monkeypatch.setattr(
        managed_runtime,
        "install_managed_mykey_loader",
        lambda: None,
    )
    monkeypatch.setattr(
        managed_runtime, "managed_state_root", lambda: None
    )
    monkeypatch.setattr(
        im_dependencies,
        "dependency_error",
        lambda _: "IM_SDK_MISSING: qq-botpy==1.2.1 (missing)",
    )

    def vendor_path_must_not_run(_: str, __: dict[str, Any]) -> None:
        raise AssertionError("credential overlay/vendor startup ran after SDK failure")

    monkeypatch.setattr(
        managed_im_supervisor, "_install_channel_mykeys", vendor_path_must_not_run
    )
    args = argparse.Namespace(state_dir=str(tmp_path), ga_path=str(_CHANNEL_GA_PATH))
    out = io.StringIO()
    saved = (sys.stdout, sys.stderr, sys.__stdout__, sys.__stderr__)
    try:
        assert managed_im_supervisor._run_channel(args, out, platform) == 1
    finally:
        _restore_stdio(*saved)
    status = json.loads(out.getvalue())
    assert status["state"] == "error"
    assert status["lastError"].startswith("IM_SDK_MISSING:")

def test_channel_platform_choice_is_exposed() -> None:
    # Core's im_set_platform / im_stop_platform accept exactly these names.
    assert tuple(managed_im_supervisor.CHANNEL_SPECS) == _CHANNEL_PLATFORMS
    assert managed_im_supervisor.IM_ERROR_UNSUPPORTED == "IM_PLATFORM_UNSUPPORTED"
