import { describe, expect, it, vi } from "vitest";

import {
  buildContinueContext,
  createContinueTracker,
  describeInterrupt,
  detectInterrupt,
  truncateSummary,
  type ContinueMessage,
} from "@/lib/continue-intent";

const copy = { toolFailed: "{tool} failed", stopped: "Stopped while running" };

function msg(id: string, role: ContinueMessage["role"], extra: Partial<ContinueMessage> = {}): ContinueMessage {
  return { id, role, ...extra };
}

const askThenAnswer = [msg("m1", "user"), msg("m2", "assistant")];

describe("detectInterrupt", () => {
  it("reads an open plan item as the place work stopped", () => {
    const interrupt = detectInterrupt(askThenAnswer, [
      { text: "write the loader", status: "done" },
      { text: "wire the panel", status: "open" },
      { text: "later thing", status: "open" },
    ]);
    expect(interrupt).toEqual({ at: 1, reason: "plan-open", source: "wire the panel" });
  });

  it("reads a failed tool with no follow-up message as the interruption", () => {
    const interrupt = detectInterrupt(
      [msg("m1", "user"), msg("m2", "assistant", { toolFailures: ["bash", "rg"] })],
      null,
    );
    expect(interrupt?.reason).toBe("tool-error");
    expect(interrupt?.source).toBe("rg");
    expect(describeInterrupt(copy, interrupt!)).toBe("rg failed");
  });

  it("reads a stop marker right after the last user message", () => {
    const interrupt = detectInterrupt([msg("m1", "user"), msg("m2", "assistant", { stopped: true })], null);
    expect(interrupt?.reason).toBe("user-stop");
    expect(describeInterrupt(copy, interrupt!)).toBe("Stopped while running");
  });

  it("prefers a user stop over a tool error over an open plan", () => {
    const all = [
      msg("m1", "user"),
      msg("m2", "assistant", { toolFailures: ["bash"], stopped: true }),
    ];
    expect(detectInterrupt(all, [{ text: "open item", status: "open" }])?.reason).toBe("user-stop");

    const toolAndPlan = [msg("m1", "user"), msg("m2", "assistant", { toolFailures: ["bash"] })];
    expect(detectInterrupt(toolAndPlan, [{ text: "open item", status: "open" }])?.reason).toBe("tool-error");
  });

  it("returns null when nothing is interrupted, so nothing is injected", () => {
    expect(detectInterrupt(askThenAnswer, [{ text: "done thing", status: "done" }])).toBeNull();
    expect(detectInterrupt([msg("m1", "user")], null)).toBeNull();
    // A failure the user already spoke over is not an interruption any more.
    expect(
      detectInterrupt([msg("m1", "assistant", { toolFailures: ["bash"] }), msg("m2", "user")], null),
    ).toBeNull();
  });
});

describe("truncateSummary", () => {
  it("caps a long plan item at forty characters", () => {
    const long = "step ".repeat(12).trim();
    expect(long.length).toBeGreaterThan(40);
    const out = truncateSummary(long);
    expect(out.length).toBe(40);
    expect(out.endsWith("…")).toBe(true);
  });

  it("leaves a short summary alone and flattens newlines", () => {
    expect(truncateSummary("short")).toBe("short");
    expect(truncateSummary("two\nlines")).toBe("two lines");
  });
});

describe("buildContinueContext", () => {
  it("states the reason, the anchor message and the last three ids", () => {
    const messages = [msg("m1", "user"), msg("m2", "assistant"), msg("m3", "user"), msg("m4", "assistant")];
    const text = buildContinueContext({ at: 3, reason: "tool-error", source: "bash" }, messages);
    expect(text).toContain("reason: tool-error");
    expect(text).toContain("at: m4");
    expect(text).toContain("summary: bash");
    expect(text).toContain("recent: m2, m3, m4");
  });
});

describe("createContinueTracker", () => {
  it("injects once and refuses the second click", () => {
    const tracker = createContinueTracker();
    const inject = vi.fn();
    const click = () => {
      if (tracker.claim("session-1", 4)) inject();
    };
    click();
    click();
    expect(inject).toHaveBeenCalledTimes(1);
  });

  it("still offers a different interruption after a reset", () => {
    const tracker = createContinueTracker();
    expect(tracker.claim("session-1", 4)).toBe(true);
    expect(tracker.claim("session-1", 4)).toBe(false);
    expect(tracker.claim("session-1", 9)).toBe(true);
    tracker.reset();
    expect(tracker.claim("session-1", 4)).toBe(true);
  });
});
