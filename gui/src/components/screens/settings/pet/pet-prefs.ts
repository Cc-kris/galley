/**
 * TASK-021 — desktop pet preferences.
 *
 * Everything here is a pure function over a key→string map, so the rules
 * (defaults, unknown-enum fallback, the full-object write the card does on
 * every edit) are testable without a DOM or a real `localStorage`.
 *
 * Storage keys are flat, not nested: the existing prefs store is a flat
 * key/value map, and a nested object would need a migration path nobody
 * asked for. Old installs have none of these keys — that is the "off"
 * state, not an error.
 */

export type PetSize = "small" | "medium" | "large";
export type PetAnchor = "bottom-right" | "bottom-left" | "follow-cursor";
export type PetSkin = "default" | "retro-pixel";

export const PET_SIZES: readonly PetSize[] = ["small", "medium", "large"];
export const PET_ANCHORS: readonly PetAnchor[] = [
  "bottom-right",
  "bottom-left",
  "follow-cursor",
];
export const PET_SKINS: readonly PetSkin[] = ["default", "retro-pixel"];

export const PET_KEYS = {
  enabled: "pet.enabled",
  size: "pet.size",
  anchor: "pet.anchor",
  inChat: "pet.inChat",
  skin: "pet.skin",
} as const;

export interface PetPrefs {
  enabled: boolean;
  size: PetSize;
  anchor: PetAnchor;
  inChat: boolean;
  skin: PetSkin;
}

/**
 * Defaults matter twice: they are what a fresh install shows, and they are
 * the landing spot for every unusable stored value. `inChat` defaults to
 * true so that turning the pet on doesn't also silently hide it from
 * conversations — two separate decisions.
 */
export const DEFAULT_PET_PREFS: PetPrefs = {
  enabled: false,
  size: "medium",
  anchor: "bottom-right",
  inChat: true,
  skin: "default",
};

/** Raw values as they sit in storage; `null`/`undefined` = never written. */
export type PetPrefsRaw = Partial<Record<string, string | null | undefined>>;

/** The two `Storage` methods the pet prefs need — `localStorage` satisfies it. */
export interface PetPrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** How long rapid switch clicks are folded into one start/stop call. */
export const PET_ENABLED_DEBOUNCE_MS = 300;

function readBoolean(value: string | null | undefined, fallback: boolean): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  // "1", "TRUE", "" and friends are not ours: fall back rather than guess.
  return fallback;
}

function readEnum<T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

/**
 * Read the five keys.
 *
 * Unusable values fall back to the default and are left in storage
 * untouched: rewriting on read would fire a "change" the user never made
 * (and flip the switch under a reader mid-scroll). The next real edit
 * writes the whole object, which is when bad values get replaced.
 */
export function readPetPrefs(raw: PetPrefsRaw | null | undefined): PetPrefs {
  if (!raw) return { ...DEFAULT_PET_PREFS };
  return {
    enabled: readBoolean(raw[PET_KEYS.enabled], DEFAULT_PET_PREFS.enabled),
    size: readEnum(raw[PET_KEYS.size], PET_SIZES, DEFAULT_PET_PREFS.size),
    anchor: readEnum(raw[PET_KEYS.anchor], PET_ANCHORS, DEFAULT_PET_PREFS.anchor),
    inChat: readBoolean(raw[PET_KEYS.inChat], DEFAULT_PET_PREFS.inChat),
    skin: readEnum(raw[PET_KEYS.skin], PET_SKINS, DEFAULT_PET_PREFS.skin),
  };
}

/**
 * Serialize all five keys. Every edit writes the whole object, so a stale
 * key can never survive across a version that renames or drops one.
 */
export function writePetPrefs(prefs: PetPrefs): Record<string, string> {
  return {
    [PET_KEYS.enabled]: prefs.enabled ? "true" : "false",
    [PET_KEYS.size]: prefs.size,
    [PET_KEYS.anchor]: prefs.anchor,
    [PET_KEYS.inChat]: prefs.inChat ? "true" : "false",
    [PET_KEYS.skin]: prefs.skin,
  };
}

/** Write the whole object through the injected storage. */
export function savePetPrefs(storage: PetPrefsStorage, prefs: PetPrefs): void {
  for (const [key, value] of Object.entries(writePetPrefs(prefs))) {
    storage.setItem(key, value);
  }
}

/** Read the five keys out of a real storage (or nothing, when unavailable). */
export function loadPetPrefs(storage: PetPrefsStorage | null): PetPrefs {
  if (!storage) return { ...DEFAULT_PET_PREFS };
  const raw: PetPrefsRaw = {};
  for (const key of Object.values(PET_KEYS)) raw[key] = storage.getItem(key);
  return readPetPrefs(raw);
}

/** Field-by-field compare — used to skip no-op writes. */
export function isPetPrefsEqual(a: PetPrefs, b: PetPrefs): boolean {
  return (
    a.enabled === b.enabled &&
    a.size === b.size &&
    a.anchor === b.anchor &&
    a.inChat === b.inChat &&
    a.skin === b.skin
  );
}

/** One-field update that still yields a whole object. */
export function withPetPrefs(prefs: PetPrefs, patch: Partial<PetPrefs>): PetPrefs {
  return { ...prefs, ...patch };
}

export interface PetEnabledDebouncer {
  /** Record the wanted state; only the last one within the window fires. */
  notify(enabled: boolean): void;
  /** Drop a pending call (unmount). */
  cancel(): void;
  /** Fire now (tests, and unmount when the last state must be applied). */
  flush(): void;
}

/**
 * Fold a burst of switch clicks into one start/stop call.
 *
 * The switch itself is optimistic (the pref is persisted on every click),
 * but spawning or killing the pet process five times in a row is not
 * something the runtime should have to survive: only the last state within
 * the window reaches `notify`.
 */
export function createPetEnabledDebouncer(
  notify: (enabled: boolean) => void | Promise<void>,
  delayMs: number = PET_ENABLED_DEBOUNCE_MS,
): PetEnabledDebouncer {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: boolean | null = null;

  const fire = () => {
    timer = null;
    const value = pending;
    pending = null;
    if (value === null) return;
    void notify(value);
  };

  return {
    notify(enabled) {
      pending = enabled;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(fire, delayMs);
    },
    cancel() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pending = null;
    },
    flush() {
      if (timer !== null) clearTimeout(timer);
      fire();
    },
  };
}
