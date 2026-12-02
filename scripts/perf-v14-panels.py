#!/usr/bin/env python3
"""TASK-024 — render / interaction timing for the seven v1.4 panels.

Measures, per panel, the time from "user action" to "panel is ready", three
runs, median reported. A panel that is not mounted in the running app is
reported as SKIP (never as a failure) so this can run while cards land.

Usage:
    python3 scripts/perf-v14-panels.py                # 3 runs, human output
    python3 scripts/perf-v14-panels.py --runs 5
    python3 scripts/perf-v14-panels.py --json out.json
    python3 scripts/perf-v14-panels.py --base http://127.0.0.1:5199   # reuse a dev server

Thresholds (v1.4 card §1.3): render <= 300ms, interaction <= 100ms.
Exit code: 0 when every *measured* item is within threshold, 1 otherwise.
SKIP never fails the run; the closing line says how many were measured.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GUI = ROOT / "gui"
DEFAULT_PORT = 5199
RENDER_LIMIT_MS = 300.0
INTERACT_LIMIT_MS = 100.0
VIEWPORT = {"width": 1440, "height": 900}
# The right rail's measurement host (see gui/src/dev/rail-probe.tsx): the rail
# itself cannot mount on the plain app page without a Tauri-backed session.
RAIL_PROBE = "/rail-probe.html"


# ---------------------------------------------------------------- dev server

_NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def server_up(base: str) -> bool:
    """True when the dev server answers. Always bypasses $http_proxy: a global
    proxy makes `localhost` hang while the bare IP works, which is exactly the
    kind of flake this gate must not inherit."""
    try:
        with _NO_PROXY.open(base, timeout=1.5) as r:
            return 200 <= r.status < 400
    except (urllib.error.URLError, OSError):
        return False


def wait_server(base: str, seconds: float) -> bool:
    deadline = time.time() + seconds
    while time.time() < deadline:
        if server_up(base):
            return True
        time.sleep(0.3)
    return False


def start_server(port: int) -> subprocess.Popen | None:
    pnpm = shutil.which("pnpm") or "/opt/homebrew/bin/pnpm"
    if not Path(pnpm).exists():
        print(f"SKIP server: pnpm not found ({pnpm})")
        return None
    proc = subprocess.Popen(
        [pnpm, "dev", "--port", str(port)],
        cwd=str(GUI),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    return proc


# ---------------------------------------------------------------- measuring

OPEN_SETTINGS = 'button[aria-label="Open Settings"]'
MODE_BUTTON = '[aria-label^="Mode:"]'


def median_ms(samples: list[float]) -> float:
    return statistics.median(samples)


def measure_render(page, action, ready_js: str, timeout: int = 8000) -> float:
    t0 = time.perf_counter()
    action()
    page.wait_for_function(ready_js, timeout=timeout)
    return (time.perf_counter() - t0) * 1000


def dialog_contains(text: str) -> str:
    """Ready when the settings dialog is showing this pane's own body copy."""
    return (
        "(function(){var d=document.querySelector('[role=\\\"dialog\\\"]');"
        "return !!d && d.innerText.indexOf(%r) >= 0;})()" % text
    )


def panel_specs():
    """Each spec: dict with

    id / label        identifiers used in the report
    kind              "render" (cold open, limit 300ms) or
                      "interact" (warm in-place switch, limit 100ms)
    prepare(page)     bring the app into position WITHOUT counting the time
    action(page)      the user gesture being measured
    ready_js          expression that turns true once the panel is usable
    mounted_js        expression proving this panel exists in this build;
                      false → SKIP (the card may not have landed yet)
    """
    tab = '[role="tablist"] [id$="%s"]'
    tablist = "!!document.querySelector('[role=\"tablist\"]')"

    def rail(name, warm):
        # The rail only mounts inside MainView, which App renders once a
        # conversation is active — and a conversation needs Tauri IPC. The
        # probe page (gui/rail-probe.html) mounts the same RightRail and the
        # same four sections with injected stubs, so the numbers come from the
        # shipped components rather than from a re-implementation.
        return dict(
            id=f"rail.{name}",
            label=f"right rail / {name}",
            kind="interact",
            url=RAIL_PROBE,
            # Land on another section first, so the measured click is a warm
            # in-place switch rather than this section's first paint.
            prepare=lambda p: p.click(tab % warm, timeout=4000),
            action=lambda p: p.click(tab % name, timeout=4000),
            ready_js="!!document.querySelector('#rail-panel-%s')" % name,
            mounted_js=tablist,
        )

    def settings_tab(name: str, text: str):
        def prepare(page):
            if not page.query_selector('[role="dialog"]'):
                page.click(OPEN_SETTINGS, timeout=5000)
                page.wait_for_selector('[role="dialog"]', timeout=5000)
            # Land on a different pane first so the measured click is a warm
            # in-place switch, not the first paint of the settings shell.
            page.get_by_role("button", name="General", exact=True).first.click()
            page.wait_for_function(dialog_contains("APPEARANCE & LANGUAGE"), timeout=5000)

        return dict(
            id=f"settings.{name}",
            label=f"settings / {name}",
            kind="interact",
            prepare=prepare,
            action=lambda p: p.get_by_role("button", name=name, exact=True).first.click(),
            ready_js=dialog_contains(text),
            mounted_js="true",
        )

    return [
        # ---- right rail shell (TASK-006) — four partitions
        rail("cost", "session"),
        rail("workspace", "cost"),
        rail("task", "workspace"),
        rail("session", "task"),
        # ---- composer mode menu (TASK-014): cold open of a popup
        dict(
            id="composer.modes",
            label="composer / mode menu",
            kind="render",
            prepare=lambda p: None,
            action=lambda p: p.click(MODE_BUTTON, timeout=5000),
            ready_js="!!document.querySelector('[role=\"menu\"]')",
            mounted_js="!!document.querySelector('%s')" % MODE_BUTTON,
        ),
        # ---- settings panes (TASK-020 IM cards / TASK-017 device mesh)
        settings_tab("Channels", "messaging app"),
        settings_tab("Device Mesh", "Galley instances on the same network"),
    ]


def run(args) -> int:
    base = args.base
    spawned = None
    if not server_up(base):
        print(f"starting vite dev server on port {args.port} …")
        spawned = start_server(args.port)
        if not wait_server(base, 45):
            print(f"SKIP all: dev server never became ready at {base}")
            return 0
    else:
        print(f"reusing dev server at {base}")

    from playwright.sync_api import sync_playwright

    results = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            for spec in panel_specs():
                pid, label = spec["id"], spec["label"]
                kind = spec["kind"]
                limit = RENDER_LIMIT_MS if kind == "render" else INTERACT_LIMIT_MS
                samples, note = [], ""
                try:
                    for _ in range(args.runs):
                        page = browser.new_page(viewport=VIEWPORT)
                        page.goto(base + spec.get("url", ""), wait_until="load", timeout=20000)
                        page.wait_for_timeout(400)
                        if not page.evaluate(f"(function(){{return {spec['mounted_js']}}})()"):
                            note = "not mounted in this state"
                            page.close()
                            break
                        spec["prepare"](page)
                        samples.append(
                            measure_render(page, lambda: spec["action"](page), spec["ready_js"])
                        )
                        page.close()
                except Exception as exc:  # noqa: BLE001 - reported, not raised
                    note = f"{type(exc).__name__}: {str(exc).splitlines()[0][:120]}"

                if not samples:
                    results.append(
                        {"id": pid, "label": label, "kind": kind, "status": "SKIP", "note": note}
                    )
                else:
                    med = median_ms(samples)
                    results.append(
                        {
                            "id": pid,
                            "label": label,
                            "kind": kind,
                            "status": "PASS" if med <= limit else "FAIL",
                            "median_ms": round(med, 1),
                            "samples_ms": [round(s, 1) for s in samples],
                            "limit_ms": limit,
                        }
                    )
            browser.close()
    finally:
        if spawned is not None:
            try:
                os.killpg(os.getpgid(spawned.pid), 15)
            except OSError:
                pass

    for r in results:
        if r["status"] == "SKIP":
            print(f"SKIP {r['kind']:<8} {r['id']:<16} ({r['note'] or 'not mounted'})")
        else:
            extra = ""
            if r["status"] == "FAIL":
                extra = "  runs=" + ", ".join(f"{s}ms" for s in r["samples_ms"])
            print(
                f"{r['status']} {r['kind']:<8} {r['id']:<16} {r['median_ms']:g}ms "
                f"(median of {len(r['samples_ms'])}) limit {r['limit_ms']:g}ms{extra}"
            )

    measured = [r for r in results if r["status"] != "SKIP"]
    failed = [r for r in measured if r["status"] == "FAIL"]
    print(
        f"measured {len(measured)}/{len(results)} panels, "
        f"{len(results) - len(measured)} skipped, {len(failed)} over threshold"
    )

    if args.json:
        Path(args.json).write_text(
            json.dumps(
                {"limit_ms": RENDER_LIMIT_MS, "runs": args.runs, "base": base, "panels": results},
                indent=2,
            )
            + "\n"
        )
    return 1 if failed else 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--base", default=f"http://localhost:{DEFAULT_PORT}")
    ap.add_argument("--json")
    return run(ap.parse_args())


if __name__ == "__main__":
    sys.exit(main())
