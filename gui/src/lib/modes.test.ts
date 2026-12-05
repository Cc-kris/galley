import { describe, expect, it } from "vitest";

import {
  MODES,
  MODE_IDS,
  commandNamesFor,
  getMode,
  isModeId,
  normalizeModeArg,
  parseModeSlash,
  serializeModeInvocation,
  slashForMode,
} from "@/lib/modes";

describe("mode registry", () => {
  it("lists the six modes with Goal first and Plan second", () => {
    expect(MODES).toHaveLength(6);
    expect(MODE_IDS).toEqual([
      "goal",
      "plan",
      "hive",
      "conductor",
      "morphling",
      "autorun",
    ]);
    expect(MODES[0].id).toBe("goal");
  });

  it("maps transports: goal native, the GA modes slash", () => {
    expect(MODES.filter((m) => m.transport === "native").map((m) => m.id)).toEqual(["goal"]);
    expect(MODES.filter((m) => m.transport === "ga-slash").map((m) => m.command)).toEqual([
      "plan",
      "hive",
      "conductor",
      "morphling",
      "autorun",
    ]);
  });

  it("keeps `/ultraplan` as an accepted alias for the plan mode", () => {
    // The command was renamed to `/plan`; the old spelling must keep working
    // instead of silently turning into an ordinary message.
    expect(commandNamesFor("plan")).toEqual(["plan", "ultraplan"]);
    expect(parseModeSlash("/plan ship v1.4")).toEqual({
      mode: "plan",
      arg: "ship v1.4",
    });
    expect(parseModeSlash("/ultraplan ship v1.4")).toEqual({
      mode: "plan",
      arg: "ship v1.4",
    });
  });

  it("rejects unknown ids loudly", () => {
    expect(() => getMode("swarm" as never)).toThrow(/unknown mode/);
    expect(isModeId("hive")).toBe(true);
    expect(isModeId("hiveworker")).toBe(false);
    expect(isModeId(undefined)).toBe(false);
  });
});

describe("normalizeModeArg", () => {
  it("collapses whitespace and control characters to single spaces", () => {
    expect(normalizeModeArg("  a\n\nb\rc\td  ")).toBe("a b c d");
    expect(normalizeModeArg("x\u0000y")).toBe("x y");
  });

  it("treats empty-ish input as empty", () => {
    expect(normalizeModeArg("")).toBe("");
    expect(normalizeModeArg("   \n ")).toBe("");
    expect(normalizeModeArg(null)).toBe("");
    expect(normalizeModeArg(undefined)).toBe("");
  });
});

describe("serializeModeInvocation", () => {
  it("keeps Goal native and passes the objective through verbatim-ish", () => {
    const result = serializeModeInvocation("goal", "  ship  the  mode menu ");
    expect(result).toEqual({
      ok: true,
      invocation: { mode: "goal", transport: "native", text: "ship the mode menu" },
    });
  });

  it("emits a bare command when the GA-mode argument is empty", () => {
    for (const id of ["hive", "conductor", "morphling", "autorun"] as const) {
      const result = serializeModeInvocation(id, "   ");
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.invocation.text).toBe(`/${getMode(id).command}`);
        expect(result.invocation.transport).toBe("ga-slash");
      }
    }
  });

  it("appends the argument after the command with one space", () => {
    const result = serializeModeInvocation("conductor", "修复\n登录页");
    expect(result.ok && result.invocation.text).toBe("/conductor 修复 登录页");
  });

  it("reports arg_too_long with the mode's own limit", () => {
    const long = "a".repeat(getMode("hive").maxArgLength + 1);
    expect(serializeModeInvocation("hive", long)).toEqual({
      ok: false,
      error: "arg_too_long",
      limit: getMode("hive").maxArgLength,
    });
    const conductorLong = "a".repeat(getMode("conductor").maxArgLength + 1);
    expect(serializeModeInvocation("conductor", conductorLong)).toMatchObject({
      ok: false,
      limit: getMode("conductor").maxArgLength,
    });
  });

  it("accepts an argument exactly at the limit", () => {
    const atLimit = "a".repeat(getMode("hive").maxArgLength);
    expect(serializeModeInvocation("hive", atLimit).ok).toBe(true);
  });
});

describe("slashForMode / parseModeSlash", () => {
  it("has no slash for native Goal", () => {
    expect(slashForMode("goal")).toBeNull();
    expect(slashForMode("hive")).toBe("/hive");
  });

  it("parses a typed command and its argument", () => {
    expect(parseModeSlash("/hive   three workers ")).toEqual({ mode: "hive", arg: "three workers" });
    expect(parseModeSlash("/conductor")).toEqual({ mode: "conductor", arg: "" });
  });

  it("ignores non-commands, unknown commands and prefix collisions", () => {
    expect(parseModeSlash(" /hive x")).toBeNull();
    expect(parseModeSlash("hive x")).toBeNull();
    expect(parseModeSlash("/hi")).toBeNull();
    expect(parseModeSlash("/hiveworker x")).toBeNull();
    expect(parseModeSlash("/")).toBeNull();
  });

  it("round-trips with the serializer", () => {
    const parsed = parseModeSlash("/morphling github.com/a/b");
    expect(parsed).not.toBeNull();
    const result = serializeModeInvocation(parsed!.mode, parsed!.arg);
    expect(result.ok && result.invocation.text).toBe("/morphling github.com/a/b");
  });
});
