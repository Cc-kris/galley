import { describe, expect, it } from "vitest";

import {
  GA_COMMANDS,
  MODE_COMMANDS,
  NATIVE_COMMANDS,
  applyCommandFill,
  filterCommands,
  getSlashCommands,
  menuKeyAction,
  shouldShowSlashMenu,
  slashTokenAt,
} from "@/lib/slash-commands";

describe("slash command registry", () => {
  it("registers the first batch of eight commands", () => {
    const names = new Set(getSlashCommands().map((c) => c.name));
    for (const name of [
      "continue",
      "review",
      "model",
      "export",
      "workspace",
      "update",
      "autorun",
      "morphling",
    ]) {
      expect(names.has(name)).toBe(true);
    }
    expect(NATIVE_COMMANDS).toHaveLength(8);
    expect(GA_COMMANDS).toHaveLength(3);
  });

  it("never lets a mode shadow a native name", () => {
    const all = getSlashCommands();
    expect(new Set(all.map((c) => c.name)).size).toBe(all.length);
    const morphling = all.find((c) => c.name === "morphling");
    expect(morphling?.source).toBe("ga");
    // hive has no static entry, so the mode wins; conductor is removed.
    expect(all.find((c) => c.name === "hive")?.source).toBe("mode");
    expect(MODE_COMMANDS.map((c) => c.name)).toContain("hive");
    expect(MODE_COMMANDS.map((c) => c.name)).not.toContain("conductor");
  });
});

describe("filterCommands", () => {
  const commands = getSlashCommands();

  it("puts prefix matches before substring matches", () => {
    const result = filterCommands(commands, "/p");
    const names = result.map((c) => c.name);
    expect(names[0]).toBe("plan");
    expect(names).toContain("export");
    expect(names.indexOf("plan")).toBeLessThan(names.indexOf("export"));
  });

  it("matches substrings when no prefix hit exists", () => {
    const names = filterCommands(commands, "view").map((c) => c.name);
    expect(names).toEqual(["review"]);
  });

  it("is case-insensitive and tolerates the leading slash", () => {
    expect(filterCommands(commands, "/REVIEW").map((c) => c.name)).toEqual(["review"]);
    expect(filterCommands(commands, "reV").map((c) => c.name)).toEqual(["review"]);
  });

  it("returns every command sorted by name for an empty query", () => {
    const names = filterCommands(commands, "").map((c) => c.name);
    expect(names).toHaveLength(commands.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterCommands(commands, "zzz")).toEqual([]);
  });
});

describe("slashTokenAt", () => {
  it("finds a token at the start of the line", () => {
    expect(slashTokenAt("/con", 4)).toEqual({ query: "con", start: 0 });
  });

  it("finds a token after whitespace", () => {
    expect(slashTokenAt("hello /rev", 10)).toEqual({ query: "rev", start: 6 });
  });

  it("ignores text with no slash", () => {
    expect(slashTokenAt("hello world", 11)).toBeNull();
  });

  it("stops matching once a space is typed", () => {
    expect(slashTokenAt("/ ", 2)).toBeNull();
    expect(slashTokenAt("/continue ", 10)).toBeNull();
  });
});

describe("applyCommandFill", () => {
  it("replaces the token and keeps the caret after the space", () => {
    const filled = applyCommandFill("/con", 0, "continue");
    expect(filled.text).toBe("/continue ");
    expect(filled.caret).toBe("/continue ".length);
  });

  it("keeps text typed before the token", () => {
    expect(applyCommandFill("hello /rev", 6, "review").text).toBe("hello /review ");
  });
});

describe("menuKeyAction", () => {
  it("walks down and wraps", () => {
    expect(menuKeyAction("ArrowDown", 0, 3)).toEqual({ type: "move", index: 1 });
    expect(menuKeyAction("ArrowDown", 2, 3)).toEqual({ type: "move", index: 0 });
  });

  it("walks up and wraps", () => {
    expect(menuKeyAction("ArrowUp", 0, 3)).toEqual({ type: "move", index: 2 });
    expect(menuKeyAction("ArrowUp", 2, 3)).toEqual({ type: "move", index: 1 });
  });

  it("fills on Enter and Tab with the active index", () => {
    expect(menuKeyAction("Enter", 1, 3)).toEqual({ type: "fill", index: 1 });
    expect(menuKeyAction("Tab", 2, 3)).toEqual({ type: "fill", index: 2 });
  });

  it("closes on Escape and ignores other keys", () => {
    expect(menuKeyAction("Escape", 0, 3)).toEqual({ type: "close" });
    expect(menuKeyAction("a", 0, 3)).toBeNull();
  });

  it("only closes when the list is empty", () => {
    expect(menuKeyAction("Enter", 0, 0)).toBeNull();
    expect(menuKeyAction("Escape", 0, 0)).toEqual({ type: "close" });
  });
});

describe("shouldShowSlashMenu", () => {
  it("opens on a bare slash and on a slash prefix", () => {
    expect(shouldShowSlashMenu("/", 1, false)).toBe(true);
    expect(shouldShowSlashMenu("/con", 4, false)).toBe(true);
  });

  it("does not open once the token is closed by a space", () => {
    expect(shouldShowSlashMenu("/ ", 2, false)).toBe(false);
    expect(shouldShowSlashMenu("/continue now", 13, false)).toBe(false);
    expect(shouldShowSlashMenu("hello", 5, false)).toBe(false);
  });

  it("stays closed during IME composition", () => {
    expect(shouldShowSlashMenu("/", 1, true)).toBe(false);
  });
});

describe("slash key routing while open", () => {
  it("fills instead of sending on Enter, so the GUI never runs a command", () => {
    const action = menuKeyAction("Enter", 0, 3);
    expect(action).toEqual({ type: "fill", index: 0 });
  });

  it("lets Escape close and leaves the text for a plain send", () => {
    // Closed menu: no action is consumed, so the composer's own keydown
    // handler sees Enter next and sends "/continue" as ordinary text.
    expect(menuKeyAction("Escape", 0, 3)).toEqual({ type: "close" });
    expect(menuKeyAction("Enter", 0, 0)).toBeNull();
  });
});
