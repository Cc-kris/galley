import { describe, expect, it } from "vitest";

import {
  clampWidth,
  DEFAULT_RIGHT_RAIL_PREFS,
  readRightRailPrefs,
  RIGHT_RAIL_KEYS,
  RIGHT_RAIL_MAX_WIDTH,
  RIGHT_RAIL_MIN_WIDTH,
  snapWidth,
  writeRightRailPrefs,
  type PrefsStorage,
} from "./right-rail-prefs";

function memoryStorage(seed: Record<string, string> = {}): PrefsStorage & { dump(): Record<string, string> } {
  const data = { ...seed };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
    dump: () => ({ ...data }),
  };
}

describe("right rail prefs", () => {
  it("returns defaults on empty storage", () => {
    expect(readRightRailPrefs(memoryStorage())).toEqual(DEFAULT_RIGHT_RAIL_PREFS);
  });

  it("clamps out-of-range widths into 280..640", () => {
    expect(clampWidth(2000)).toBe(RIGHT_RAIL_MAX_WIDTH);
    expect(clampWidth(10)).toBe(RIGHT_RAIL_MIN_WIDTH);
    expect(clampWidth(Number.NaN)).toBe(DEFAULT_RIGHT_RAIL_PREFS.width);
    expect(readRightRailPrefs(memoryStorage({ [RIGHT_RAIL_KEYS.width]: "2000" })).width).toBe(640);
  });

  it("falls back and clears corrupted entries", () => {
    const s = memoryStorage({
      [RIGHT_RAIL_KEYS.open]: "{not-json",
      [RIGHT_RAIL_KEYS.width]: "wide",
      [RIGHT_RAIL_KEYS.tab]: "nope",
    });
    expect(readRightRailPrefs(s)).toEqual(DEFAULT_RIGHT_RAIL_PREFS);
    expect(s.dump()).toEqual({});
  });

  it("round-trips through write then read", () => {
    const s = memoryStorage();
    writeRightRailPrefs(s, { open: true, width: 512, tab: "task" });
    expect(readRightRailPrefs(s)).toEqual({ open: true, width: 512, tab: "task" });
  });

  it("snaps drag widths to the 4px grid", () => {
    expect(snapWidth(361)).toBe(360);
    expect(snapWidth(362.7)).toBe(364);
    expect(snapWidth(9999)).toBe(RIGHT_RAIL_MAX_WIDTH);
  });
});
