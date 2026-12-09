import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { P2PSection } from "./P2PSection";
import {
  applyDispatchEvent,
  canDispatch,
  isTerminalState,
  progressWidthClass,
  type P2PClient,
  type P2PDispatchView,
  type P2PPeerView,
} from "./p2p-model";

/**
 * The panel is verified in the node environment (no jsdom in this repo), so
 * each acceptance row is pinned either on the pure helpers the component
 * actually calls or on the static markup of its first frame.
 */

function event(patch: Partial<P2PDispatchView> = {}): P2PDispatchView {
  return {
    id: "d1",
    deviceId: "dev-b",
    task: "summarise today",
    state: "running",
    progressPct: 0,
    result: null,
    errorCode: null,
    truncated: false,
    ...patch,
  };
}

function peer(patch: Partial<P2PPeerView> = {}): P2PPeerView {
  return {
    deviceId: "dev-b",
    displayName: "Studio Mac",
    lastSeenAt: "2026-11-30T09:00:00Z",
    status: "online",
    trusted: true,
    ...patch,
  };
}

function stubClient(): P2PClient {
  const never = () => new Promise<never>(() => {});
  return {
    device: () =>
      Promise.resolve({ deviceId: "dev-a", displayName: "This Mac", port: null }),
    peers: () => Promise.resolve([]),
    generateCode: never,
    connect: () => Promise.resolve(),
    disconnect: () => Promise.resolve(),
    rename: () => Promise.resolve(),
    dispatch: () => Promise.resolve(),
    cancel: () => Promise.resolve(),
    onEvent: () => Promise.resolve(() => {}),
  };
}

describe("P2PSection — §1.2 three blocks", () => {
  it("renders title, the three block labels and the empty peer line", () => {
    const html = renderToStaticMarkup(<P2PSection client={stubClient()} />);

    expect(html).toContain("设备互联");
    expect(html).toContain("同一网络下的 Sirius 可以互相派活。");
    expect(html).toContain("本机");
    expect(html).toContain("配对");
    expect(html).toContain("节点");
    // Empty state is one line, not a table skeleton (§1.2 3).
    expect(html).toContain("还没有连接其它设备。");
    // Stopped service shows `未启动`, never a bogus port (§1.2 2).
    expect(html).toContain("未启动");
  });
});

describe("P2PSection — §1.3 progress bar", () => {
  it("three events at 25/50/75 walk the bar to 75%", () => {
    let records: Record<string, P2PDispatchView> = {};
    for (const pct of [25, 50, 75]) {
      records = applyDispatchEvent(records, event({ progressPct: pct }));
    }

    expect(records.d1.progressPct).toBe(75);
    // 验收 #5/#8: the width is a literal class, not an inline style.
    expect(progressWidthClass(records.d1.progressPct)).toBe("w-[75%]");
  });

  it("never walks backwards on a late frame", () => {
    let records = applyDispatchEvent({}, event({ progressPct: 60 }));
    records = applyDispatchEvent(records, event({ progressPct: 20 }));
    expect(records.d1.progressPct).toBe(60);
  });

  it("freezes once terminal and pins done at 100", () => {
    let records = applyDispatchEvent({}, event({ progressPct: 40 }));
    records = applyDispatchEvent(
      records,
      event({ state: "done", progressPct: 40, result: "ok" }),
    );
    expect(records.d1.progressPct).toBe(100);
    expect(isTerminalState(records.d1.state)).toBe(true);

    // A stale running frame after the end must not resurrect the spinner.
    records = applyDispatchEvent(records, event({ state: "running", progressPct: 10 }));
    expect(records.d1.state).toBe("done");
    expect(records.d1.progressPct).toBe(100);
  });

  it("buckets every percentage onto a literal class and clamps out-of-range", () => {
    for (const pct of [0, 3, 49, 51, 99, 100, -5, 180]) {
      expect(progressWidthClass(pct)).toMatch(/^(w-0|w-\[[0-9]+%\]|w-full)$/);
    }
    expect(progressWidthClass(-5)).toBe("w-0");
    expect(progressWidthClass(180)).toBe("w-full");
  });
});

describe("P2PSection — §1.4 offline rows", () => {
  it("offline peers cannot dispatch, online peers can", () => {
    expect(canDispatch(peer({ status: "online" }))).toBe(true);
    expect(canDispatch(peer({ status: "offline" }))).toBe(false);
  });
});

describe("P2PSection — §1.5 no inline styling", () => {
  it("source carries no style= nor hex colour literals", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./P2PSection.tsx", import.meta.url)),
      "utf8",
    );
    // Storybook-free check for the two shapes a designer would hand-roll.
    expect(source).not.toMatch(/style=\{\{/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
