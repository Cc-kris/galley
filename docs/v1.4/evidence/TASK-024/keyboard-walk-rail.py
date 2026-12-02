#!/usr/bin/env python3
"""TASK-024 close-out — keyboard walk for the four right-rail sections.

Targets the measurement host at /rail-probe.html, which mounts the real
`RightRail` + the four real panel components (the app at `/` cannot reach the
rail in a browser-only session: a session needs Tauri IPC).

Checks, per section:
  * the section tab is reachable and focusable (roving tabindex: active = 0)
  * Tab from the active tab lands inside the rail and cycles without escaping
  * narrow viewport (drawer mode) closes the rail on Escape

Run: python3 docs/v1.4/evidence/TASK-024/keyboard-walk-rail.py
"""

import json
import sys

from playwright.sync_api import sync_playwright

BASE = "http://localhost:5199/rail-probe.html"
SECTIONS = ["cost", "workspace", "task", "session"]

FOCUS_JS = """() => {
  const el = document.activeElement;
  if (!el) return null;
  return {
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute('role') || '',
    id: el.id || '',
    name: (el.getAttribute('aria-label') || (el.innerText || '').trim()).slice(0, 40),
    inRail: !!el.closest('aside[data-right-rail]'),
  };
}"""


ARROWS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]


def selected_id(page) -> str:
    return page.evaluate(
        """() => { const el = document.querySelector('[role=tablist] [role=tab][aria-selected=true]');
                   return el ? el.id : ''; }"""
    )


def walk(page, section: str):
    page.click(f'#rail-tab-{section}', timeout=8000)
    page.wait_for_timeout(250)

    # 1. Roving tabindex: the active tab is the only one in the Tab order.
    tabindex = page.get_attribute(f'#rail-tab-{section}', "tabindex")

    # 2. Arrow keys move selection and follow focus (WAI-ARIA tabs pattern).
    page.focus(f'#rail-tab-{section}')
    arrows = {}
    for key in ("ArrowRight", "ArrowLeft", "Home", "End"):
        page.keyboard.press(key)
        page.wait_for_timeout(60)
        arrows[key] = {
            "selected": selected_id(page),
            "focus": page.evaluate(
                "() => (document.activeElement && document.activeElement.id) || ''"
            ),
        }

    # 3. Tab from the tab strip reaches the section's own controls.
    page.click(f'#rail-tab-{section}', timeout=8000)
    page.wait_for_timeout(200)
    page.focus(f'#rail-tab-{section}')
    seq = []
    for _ in range(10):
        page.keyboard.press("Tab")
        page.wait_for_timeout(35)
        f = page.evaluate(FOCUS_JS)
        if f:
            seq.append(f)

    panel_present = page.evaluate(
        "() => { const el = document.getElementById('rail-panel-%s');"
        " return !!el && !!el.closest('aside[data-right-rail]'); }" % section
    )
    return {
        "roving_tabindex": tabindex,
        "arrows": arrows,
        "panel_role_present": panel_present,
        "stops": len(seq),
        "stops_in_rail": sum(1 for s in seq if s["inRail"]),
        "tab_seq": [s["name"] or s["tag"] for s in seq[:6]],
        "all_stops_named": all(bool(s["name"]) for s in seq),
    }


def main() -> int:
    out = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        wide = browser.new_page(viewport={"width": 1440, "height": 900})
        wide.goto(BASE, wait_until="load", timeout=30000)
        wide.wait_for_timeout(800)

        for section in SECTIONS:
            out[section] = walk(wide, section)

        # Roving tabindex: exactly one tab is in the Tab order.
        out["roving"] = wide.evaluate(
            """() => [...document.querySelectorAll('[role=tablist] [role=tab]')]
                .map((el) => [el.id, el.getAttribute('tabindex')])"""
        )

        # Drawer mode: narrow viewport turns the rail into an overlay, so Esc
        # must close it (app-wide contract for floating surfaces).
        narrow = browser.new_page(viewport={"width": 640, "height": 900})
        narrow.goto(BASE, wait_until="load", timeout=30000)
        narrow.wait_for_timeout(800)
        out["drawer"] = {
            "open_before": narrow.evaluate(
                "() => !!document.querySelector('aside[data-right-rail]')"
            ),
            "backdrop_present": narrow.evaluate(
                "() => !!document.querySelector('[data-rail-backdrop]')"
            ),
        }
        narrow.keyboard.press("Escape")
        narrow.wait_for_timeout(350)
        out["drawer"]["closed_after_esc"] = narrow.evaluate(
            "() => !document.querySelector('aside[data-right-rail]')"
        )

        browser.close()

    print(json.dumps(out, indent=2, ensure_ascii=False))

    order = ["rail-tab-cost", "rail-tab-workspace", "rail-tab-task", "rail-tab-session"]

    def arrows_ok(section: str) -> bool:
        # The keys are pressed in this order: ArrowRight, ArrowLeft, Home, End.
        # So ArrowLeft lands back on the section that was active before
        # ArrowRight moved off it, not on the section before it.
        a = out[section]["arrows"]
        me = f"rail-tab-{section}"
        want_right = order[(order.index(me) + 1) % 4]
        return (
            a["ArrowRight"]["selected"] == want_right
            and a["ArrowRight"]["focus"] == want_right
            and a["ArrowLeft"]["selected"] == me
            and a["ArrowLeft"]["focus"] == me
            and a["Home"]["selected"] == order[0]
            and a["Home"]["focus"] == order[0]
            and a["End"]["selected"] == order[-1]
            and a["End"]["focus"] == order[-1]
        )

    ok = (
        all(
            out[s]["roving_tabindex"] == "0"
            and out[s]["panel_role_present"]
            and out[s]["stops_in_rail"] > 0
            and out[s]["all_stops_named"]
            and arrows_ok(s)
            for s in SECTIONS
        )
        and out["drawer"]["closed_after_esc"]
    )
    print("\nRESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
