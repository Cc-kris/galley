"""TASK-019 evidence runner.

Starts each of the three channels against the local stub gateway, drives one
allowed-sender message through it, and scans every artefact the run produced
for the canary secrets. Writes:

  env-check.log     per-platform: status line has no plaintext secret
  stub-gateway.log  per-platform: inbound -> outbound transcript
  log-scan.txt      canary occurrence count across status lines and logs
"""

import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.request

REPO = pathlib.Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(REPO / "runner" / "tests"))

from runner import managed_im_supervisor as m  # noqa: E402

CANARY_APP = "sk-CANARY-app-9f3a1b7d"
CANARY_TOKEN = "tok-CANARY-5c2e8a41"
CANARY_AES = "aes-CANARY-77bd19e0" * 2
PLATFORMS = ("qq", "dingtalk", "wecom")
GA = REPO / "managed-ga" / "code"
OUT = pathlib.Path(__file__).resolve().parent


def config_for(platform):
    prefix = m.CHANNEL_SPECS[platform]["json_prefix"]
    return {
        f"{prefix}_app_id": f"id-{platform}",
        f"{prefix}_app_secret": CANARY_APP,
        f"{prefix}_token": CANARY_TOKEN,
        f"{prefix}_aes_key": CANARY_AES,
        f"{prefix}_mode": "websocket",
        f"{prefix}_allowed_users": ["owner-1"],
    }


def spawn(platform, state_dir):
    sop = state_dir / "sop.txt"
    sop.write_text("supervisor prompt", encoding="utf-8")
    env = dict(os.environ)
    env["PYTHONPATH"] = str(REPO)
    env[m.CHANNEL_SPECS[platform]["env"]] = json.dumps(config_for(platform))
    env[m.IM_SUPERVISOR_PROMPT_ENV] = "test supervisor prompt"
    env["GALLEY_IM_STUB_GATEWAY"] = "1"
    return subprocess.Popen(
        [sys.executable, "-m", "runner.managed_im_supervisor",
         "--platform", platform, "--ga-path", str(GA),
         "--state-dir", str(state_dir), "--sop-path", str(sop)],
        cwd=str(REPO), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )


def main() -> int:
    env_lines, stub_lines, canary_hits = [], [], []
    for platform in PLATFORMS:
        state_dir = pathlib.Path(tempfile.mkdtemp(prefix=f"im-evidence-{platform}-"))
        status_line = ""
        started = time.time()
        proc = spawn(platform, state_dir)
        try:
            deadline = time.time() + 60
            while time.time() < deadline:
                line = proc.stdout.readline()
                if line.strip():
                    status_line = line.strip()
                    break
            status = json.loads(status_line)
            assert status["state"] == "running", status
            stub = status["stubUrl"]

            def post(payload):
                request = urllib.request.Request(
                    stub + "/inbound", data=json.dumps(payload).encode(),
                    headers={"Content-Type": "application/json"})
                return json.loads(urllib.request.urlopen(request, timeout=15).read())

            def drain():
                return json.loads(
                    urllib.request.urlopen(stub + "/outbound", timeout=15).read())["replies"]

            post({"id": "m1", "user": "owner-1", "text": "/help"})
            replies = []
            deadline = time.time() + 30
            while time.time() < deadline:
                replies = drain()
                if replies:
                    break
                time.sleep(0.2)
            assert replies, "no reply from stub gateway"

            stub_lines.append(
                f"[{platform}] inbound <- user=owner-1 text=/help\n"
                f"[{platform}] outbound -> chat_id={replies[0]['chat_id']} "
                f"text={replies[0]['text'][:60]!r}\n"
                f"[{platform}] ok: loop closed")

            leaked = [name for name, val in (
                ("app_secret", CANARY_APP), ("token", CANARY_TOKEN), ("aes_key", CANARY_AES))
                if val in status_line]
            env_lines.append(
                f"[{platform}] status line plaintext secret occurrences: {len(leaked)}"
                + (f" LEAKED={leaked}" if leaked else " (masked)"))
            if leaked:
                canary_hits.append(f"status:{platform}:{leaked}")
        finally:
            proc.terminate()
            proc.wait(timeout=30)
            stop = time.time() - started

        # Scan everything this run wrote.
        for path in sorted(state_dir.rglob("*")):
            if not path.is_file():
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for name, val in (("app_secret", CANARY_APP), ("token", CANARY_TOKEN),
                              ("aes_key", CANARY_AES)):
                if val in text:
                    canary_hits.append(f"{platform}:{path.name}:{name}")
        env_lines.append(f"[{platform}] stop within {stop:.2f}s (<5s gate: {stop < 5})")

    (OUT / "env-check.log").write_text("\n".join(env_lines) + "\n", encoding="utf-8")
    (OUT / "stub-gateway.log").write_text("\n".join(stub_lines) + "\n", encoding="utf-8")
    (OUT / "log-scan.txt").write_text(
        f"canary secrets: app_secret, token, aes_key (3 platforms)\n"
        f"files scanned: status lines + state dirs\n"
        f"plaintext occurrences: {len(canary_hits)}\n"
        + ("\n".join(canary_hits) if canary_hits else "none\n"), encoding="utf-8")
    print("\n".join(env_lines))
    print("canary hits:", len(canary_hits))
    return 0 if not canary_hits else 1


if __name__ == "__main__":
    raise SystemExit(main())
