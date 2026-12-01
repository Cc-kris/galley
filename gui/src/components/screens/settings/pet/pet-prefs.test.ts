import { describe, expect, it } from "vitest";

import {
  DEFAULT_PET_PREFS,
  PET_KEYS,
  isPetPrefsEqual,
  loadPetPrefs,
  readPetPrefs,
  savePetPrefs,
  type PetPrefsStorage,
} from "./pet-prefs";

/** In-memory storage — the real one is `localStorage`, which jsdom has,
 *  but a plain map keeps these tests about the rules, not the platform. */
function memoryStorage(seed: Record<string, string> = {}): PetPrefsStorage & {
  data: Record<string, string>;
  writes: string[];
} {
  const data = { ...seed };
  const writes: string[] = [];
  return {
    data,
    writes,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
      writes.push(key);
    },
  };
}

describe("readPetPrefs", () => {
  it("an empty store is the off state, with the documented defaults", () => {
    expect(readPetPrefs({})).toEqual(DEFAULT_PET_PREFS);
    expect(readPetPrefs(null)).toEqual(DEFAULT_PET_PREFS);
    expect(DEFAULT_PET_PREFS.enabled).toBe(false);
    // inChat defaults on: hiding the pet from conversations is a separate
    // decision from showing it on the desktop.
    expect(DEFAULT_PET_PREFS.inChat).toBe(true);
  });

  it("reads each key independently when only some were written", () => {
    const prefs = readPetPrefs({
      [PET_KEYS.enabled]: "true",
      [PET_KEYS.size]: "large",
    });
    expect(prefs).toEqual({
      ...DEFAULT_PET_PREFS,
      enabled: true,
      size: "large",
    });
    // The untouched keys keep their defaults rather than becoming undefined.
    expect(prefs.anchor).toBe(DEFAULT_PET_PREFS.anchor);
    expect(prefs.skin).toBe(DEFAULT_PET_PREFS.skin);
  });

  it("an unknown enum value falls back instead of leaking into state", () => {
    const prefs = readPetPrefs({
      [PET_KEYS.size]: "gigantic",
      [PET_KEYS.anchor]: "",
      [PET_KEYS.skin]: "neon",
    });
    expect(prefs.size).toBe(DEFAULT_PET_PREFS.size);
    expect(prefs.anchor).toBe(DEFAULT_PET_PREFS.anchor);
    expect(prefs.skin).toBe(DEFAULT_PET_PREFS.skin);
  });

  it("only the strings true/false count as booleans", () => {
    expect(readPetPrefs({ [PET_KEYS.enabled]: "true" }).enabled).toBe(true);
    expect(readPetPrefs({ [PET_KEYS.enabled]: "false" }).enabled).toBe(false);
    // "1" is not ours: falling back is safer than guessing a meaning.
    expect(readPetPrefs({ [PET_KEYS.enabled]: "1" }).enabled).toBe(
      DEFAULT_PET_PREFS.enabled,
    );
    expect(readPetPrefs({ [PET_KEYS.inChat]: "yes" }).inChat).toBe(
      DEFAULT_PET_PREFS.inChat,
    );
  });
});

describe("savePetPrefs / loadPetPrefs", () => {
  it("writes all five keys on every change, so no stale key survives", () => {
    const storage = memoryStorage({ [PET_KEYS.skin]: "stale-value" });
    savePetPrefs(storage, { ...DEFAULT_PET_PREFS, enabled: true, size: "small" });

    expect(storage.writes.sort()).toEqual(Object.values(PET_KEYS).sort());
    expect(storage.data[PET_KEYS.enabled]).toBe("true");
    expect(storage.data[PET_KEYS.size]).toBe("small");
    expect(storage.data[PET_KEYS.inChat]).toBe("true");
    expect(storage.data[PET_KEYS.skin]).toBe("default");
    // Round-trip: what was written is what comes back.
    expect(loadPetPrefs(storage)).toEqual({
      ...DEFAULT_PET_PREFS,
      enabled: true,
      size: "small",
    });
  });

  it("compares field by field, and a missing storage is just the defaults", () => {
    expect(isPetPrefsEqual(DEFAULT_PET_PREFS, { ...DEFAULT_PET_PREFS })).toBe(true);
    expect(
      isPetPrefsEqual(DEFAULT_PET_PREFS, { ...DEFAULT_PET_PREFS, skin: "retro-pixel" }),
    ).toBe(false);
    expect(loadPetPrefs(null)).toEqual(DEFAULT_PET_PREFS);
  });
});
