/**
 * TASK-006 — right rail persistence (open / width / active tab).
 *
 * Storage is injected instead of reaching for `window.localStorage` so the
 * rules are pure functions: clamping, bad-value fallback and write→read
 * round-trips are all testable without a DOM.
 */

export type RightRailTab = "cost" | "workspace" | "task" | "session";

export const RIGHT_RAIL_TABS: readonly RightRailTab[] = [
  "cost",
  "workspace",
  "task",
  "session",
];

export const RIGHT_RAIL_MIN_WIDTH = 280;
export const RIGHT_RAIL_MAX_WIDTH = 640;
export const RIGHT_RAIL_DEFAULT_WIDTH = 360;
/**
 * The conversation column's floor. The rail may never take space that would
 * push the column below this, so a drag past the limit simply stops instead
 * of squeezing the column to nothing — and the column keeps its own floor
 * when the window itself narrows.
 */
export const CONVERSATION_MIN_WIDTH = 420;

export const RIGHT_RAIL_KEYS = {
  open: "rightRail.open",
  width: "rightRail.width",
  tab: "rightRail.tab",
} as const;

export interface RightRailPrefs {
  open: boolean;
  width: number;
  tab: RightRailTab;
}

/** The four `Storage` methods we need — `localStorage` satisfies it. */
export interface PrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DEFAULT_RIGHT_RAIL_PREFS: RightRailPrefs = {
  open: false,
  width: RIGHT_RAIL_DEFAULT_WIDTH,
  tab: "cost",
};

/** Clamp any input — including `NaN`/`Infinity`/strings — into 280…640. */
export function clampWidth(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return RIGHT_RAIL_DEFAULT_WIDTH;
  return Math.min(RIGHT_RAIL_MAX_WIDTH, Math.max(RIGHT_RAIL_MIN_WIDTH, Math.round(n)));
}

function isTab(value: unknown): value is RightRailTab {
  return typeof value === "string" && (RIGHT_RAIL_TABS as readonly string[]).includes(value);
}

/**
 * Read the three keys. Anything unusable falls back to the default *and* is
 * removed from storage, so a corrupted entry self-heals on first read.
 */
export function readRightRailPrefs(storage: PrefsStorage | null): RightRailPrefs {
  if (!storage) return { ...DEFAULT_RIGHT_RAIL_PREFS };

  const rawOpen = storage.getItem(RIGHT_RAIL_KEYS.open);
  const rawWidth = storage.getItem(RIGHT_RAIL_KEYS.width);
  const rawTab = storage.getItem(RIGHT_RAIL_KEYS.tab);

  let open = DEFAULT_RIGHT_RAIL_PREFS.open;
  if (rawOpen === "true" || rawOpen === "false") {
    open = rawOpen === "true";
  } else if (rawOpen !== null) {
    storage.removeItem(RIGHT_RAIL_KEYS.open);
  }

  let width = RIGHT_RAIL_DEFAULT_WIDTH;
  if (rawWidth !== null) {
    const n = Number(rawWidth);
    if (Number.isFinite(n)) {
      width = clampWidth(n);
    } else {
      storage.removeItem(RIGHT_RAIL_KEYS.width);
    }
  }

  let tab = DEFAULT_RIGHT_RAIL_PREFS.tab;
  if (isTab(rawTab)) {
    tab = rawTab;
  } else if (rawTab !== null) {
    storage.removeItem(RIGHT_RAIL_KEYS.tab);
  }

  return { open, width, tab };
}

/** Merge a patch into storage and return the resulting full prefs. */
export function writeRightRailPrefs(
  storage: PrefsStorage | null,
  patch: Partial<RightRailPrefs>,
): RightRailPrefs {
  const next: RightRailPrefs = {
    open: patch.open ?? DEFAULT_RIGHT_RAIL_PREFS.open,
    width: clampWidth(patch.width ?? RIGHT_RAIL_DEFAULT_WIDTH),
    tab: isTab(patch.tab) ? patch.tab : DEFAULT_RIGHT_RAIL_PREFS.tab,
  };
  if (!storage) return next;
  storage.setItem(RIGHT_RAIL_KEYS.open, String(next.open));
  storage.setItem(RIGHT_RAIL_KEYS.width, String(next.width));
  storage.setItem(RIGHT_RAIL_KEYS.tab, next.tab);
  return next;
}

/** Snap an in-progress drag width to the 4px grid the card asks for. */
export function snapWidth(width: number): number {
  return clampWidth(Math.round(width / 4) * 4);
}
