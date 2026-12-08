/**
 * Per-conversation binding of the group chat.
 *
 * The board lists every hive instance the machine runs; that is a machine-wide
 * fact, not a conversation fact. A conversation that never opened the board
 * used to inherit `list[0]` and a running-count badge from whoever else was
 * running — the "little dot appears on a fresh chat" complaint.
 *
 * So a conversation only ever sees instances it bound itself, and the binding
 * is written at the moment this conversation actually posts into one. Storage
 * is injected (same shape as `hive-history`) so the rules stay pure functions
 * a test can drive without a browser.
 */

const STORAGE_KEY = "galley.hive.binding.v1";

/** One instance a conversation has used; the id is stable per instance. */
export interface HiveBinding {
  instanceId: string;
  /** Working directory that instance runs in, for the pane subtitle. */
  cwd: string | null;
  /** When this conversation last posted into it (epoch ms). */
  boundAt: number;
}

export type HiveBindings = Record<string, HiveBinding[]>;

export interface BindingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Cap a single conversation's list; oldest binding drops first. */
const MAX_BINDINGS_PER_SESSION = 8;
const MAX_SESSIONS = 24;

function isBinding(value: unknown): value is HiveBinding {
  if (!value || typeof value !== "object") return false;
  const b = value as Partial<HiveBinding>;
  return typeof b.instanceId === "string" && typeof b.boundAt === "number";
}

export function readBindings(storage: BindingStorage): HiveBindings {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") return {};
  const out: HiveBindings = {};
  for (const [sessionId, list] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    if (!Array.isArray(list)) continue;
    const clean = list.filter(isBinding);
    if (clean.length > 0) out[sessionId] = clean;
  }
  return out;
}

export function writeBindings(storage: BindingStorage, all: HiveBindings) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage is best-effort; the live pane still works without it.
  }
}

/**
 * Record that this conversation used `instanceId`. Returns a new store; the
 * caller decides when to persist. Empty session ids are ignored: an unsaved
 * conversation has no identity to key on yet.
 */
export function bindInstance(
  all: HiveBindings,
  sessionId: string | undefined,
  binding: { instanceId: string; cwd: string | null; at: number },
): HiveBindings {
  if (!sessionId || !binding.instanceId) return all;
  const list = all[sessionId] ?? [];
  const rest = list.filter((item) => item.instanceId !== binding.instanceId);
  const next: HiveBinding[] = [
    { instanceId: binding.instanceId, cwd: binding.cwd, boundAt: binding.at },
    ...rest,
  ].slice(0, MAX_BINDINGS_PER_SESSION);
  const updated: HiveBindings = { ...all, [sessionId]: next };
  const sessions = Object.keys(updated);
  if (sessions.length > MAX_SESSIONS) {
    const oldest = sessions
      .map((id) => ({
        id,
        last: updated[id][0]?.boundAt ?? 0,
      }))
      .sort((a, b) => a.last - b.last)[0];
    if (oldest && oldest.id !== sessionId) delete updated[oldest.id];
  }
  return updated;
}

/**
 * The instance this conversation's board should talk to, or null when the
 * conversation never bound one. There is deliberately no `list[0]` fallback:
 * that fallback is what leaked another conversation's board in.
 */
export function pickBoundInstance<T extends { id: string }>(
  instances: readonly T[],
  bindings: HiveBindings,
  sessionId: string | undefined,
): T | null {
  if (!sessionId) return null;
  const list = bindings[sessionId] ?? [];
  for (const binding of list) {
    const hit = instances.find((item) => item.id === binding.instanceId);
    if (hit) return hit;
  }
  return null;
}

/**
 * How many of this conversation's own bound instances are still running —
 * the number behind the top-bar badge. Zero for a conversation that never
 * opened the board, however many instances the machine has.
 */
export function countRunningBound<T extends { id: string; running: boolean }>(
  instances: readonly T[],
  bindings: HiveBindings,
  sessionId: string | undefined,
): number {
  if (!sessionId) return 0;
  const list = bindings[sessionId] ?? [];
  if (list.length === 0) return 0;
  const ids = new Set(list.map((item) => item.instanceId));
  return instances.filter((item) => ids.has(item.id) && item.running).length;
}