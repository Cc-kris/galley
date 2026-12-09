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

/**
 * Which of this conversation's bound instances are still running — the ones
 * that would have to be ended before a second `/hive` can take over the
 * conversation (one conversation, one running group chat: user 2026-12-09).
 */
export function runningBoundInstances<
  T extends { id: string; running: boolean },
>(
  instances: readonly T[],
  bindings: HiveBindings,
  sessionId: string | undefined,
): T[] {
  if (!sessionId) return [];
  const ids = new Set(
    (bindings[sessionId] ?? []).map((item) => item.instanceId),
  );
  if (ids.size === 0) return [];
  return instances.filter((item) => ids.has(item.id) && item.running);
}

const PENDING_STORAGE_KEY = "galley.hive.pending.v1";
const PENDING_TTL_MS = 5 * 60_000;

/** Window event dispatched when a conversation issues `/hive`. */
export const HIVE_PENDING_EVENT = "galley:hive-pending";

export interface PendingHiveLaunch {
  cwd: string | null;
  startedAt: number;
}

export type PendingHiveMap = Record<string, PendingHiveLaunch>;

/** Returns true when a user message launches Hive mode (`/hive` or `/hive ...`). */
export function isHiveCommand(text: string): boolean {
  return /^\/hive(?:\s|$)/i.test(text.trim());
}

export function readPendingHive(
  storage: BindingStorage,
  now = Date.now(),
): PendingHiveMap {
  let raw: string | null;
  try {
    raw = storage.getItem(PENDING_STORAGE_KEY);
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
  const out: PendingHiveMap = {};
  for (const [sid, entry] of Object.entries(parsed as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Partial<PendingHiveLaunch>;
    if (typeof item.startedAt !== "number") continue;
    if (now - item.startedAt > PENDING_TTL_MS) continue;
    out[sid] = {
      cwd: typeof item.cwd === "string" ? item.cwd : null,
      startedAt: item.startedAt,
    };
  }
  return out;
}

function writePendingHive(storage: BindingStorage, map: PendingHiveMap) {
  try {
    storage.setItem(PENDING_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Best-effort.
  }
}

/** Record that `sessionId` just launched `/hive` so the board auto-binds its instance. */
export function markHivePending(
  storage: BindingStorage,
  sessionId: string | undefined,
  cwd: string | null = null,
  now = Date.now(),
): void {
  if (!sessionId) return;
  const current = readPendingHive(storage, now);
  current[sessionId] = { cwd, startedAt: now };
  writePendingHive(storage, current);
}

export function clearHivePending(
  storage: BindingStorage,
  sessionId: string | undefined,
  now = Date.now(),
): void {
  if (!sessionId) return;
  const current = readPendingHive(storage, now);
  if (!(sessionId in current)) return;
  delete current[sessionId];
  writePendingHive(storage, current);
}

export function hasPendingHive(
  storage: BindingStorage,
  sessionId: string | undefined,
  now = Date.now(),
): boolean {
  if (!sessionId) return false;
  return Boolean(readPendingHive(storage, now)[sessionId]);
}

/**
 * Adopt a running instance the board is obviously about.
 *
 * `/hive`-driven runs already stamp a pending mark, so `autoBindPendingHive`
 * covers them. Someone who starts the BBS by hand (a shell, another agent, a
 * launch script) leaves no mark at all: opening 群聊看板 then showed the
 * "no running instance / 加入群聊" empty state while a perfectly good board was
 * live on the machine, and the user had to pick it from a dropdown. Opening
 * the board is itself the statement "show me my swarm", so this adopts the one
 * running instance nobody else has claimed. Ambiguity still goes to the
 * picker: two unbound boards is a real question, one is not.
 */
export function bindSoleRunningInstance<
  T extends { id: string; cwd?: string | null; running: boolean },
>(
  storage: BindingStorage,
  instances: readonly T[],
  bindings: HiveBindings,
  sessionId: string | undefined,
  now = Date.now(),
): { bindings: HiveBindings; bound: T | null } {
  if (!sessionId) return { bindings, bound: null };
  const existing = pickBoundInstance(instances, bindings, sessionId);
  if (existing) return { bindings, bound: existing };

  const otherBoundIds = new Set<string>();
  for (const [sid, list] of Object.entries(bindings)) {
    if (sid === sessionId) continue;
    for (const b of list) otherBoundIds.add(b.instanceId);
  }
  const candidates = instances.filter(
    (item) => item.running && !otherBoundIds.has(item.id),
  );
  if (candidates.length !== 1) return { bindings, bound: null };

  const picked = candidates[0];
  const next = bindInstance(bindings, sessionId, {
    instanceId: picked.id,
    cwd: picked.cwd ?? null,
    at: now,
  });
  writeBindings(storage, next);
  return { bindings: next, bound: picked };
}

/**
 * If `sessionId` recently issued `/hive` and has no bound running instance yet,
 * pick the matching running instance (preferring one not already bound to another
 * conversation, and matching `cwd` when known), bind it, and clear the pending mark.
 */
export function autoBindPendingHive<
  T extends { id: string; cwd?: string | null; running: boolean },
>(
  storage: BindingStorage,
  instances: readonly T[],
  bindings: HiveBindings,
  sessionId: string | undefined,
  now = Date.now(),
): { bindings: HiveBindings; bound: T | null } {
  if (!sessionId) return { bindings, bound: null };
  const existing = pickBoundInstance(instances, bindings, sessionId);
  if (existing) {
    clearHivePending(storage, sessionId, now);
    return { bindings, bound: existing };
  }
  const pending = readPendingHive(storage, now)[sessionId];
  if (!pending) return { bindings, bound: null };

  const running = instances.filter((item) => item.running);
  if (running.length === 0) return { bindings, bound: null };

  const otherBoundIds = new Set<string>();
  for (const [sid, list] of Object.entries(bindings)) {
    if (sid === sessionId) continue;
    for (const b of list) otherBoundIds.add(b.instanceId);
  }

  const unbound = running.filter((item) => !otherBoundIds.has(item.id));
  const matchCwd = (pool: readonly T[]) =>
    pending.cwd
      ? pool.find(
          (item) =>
            item.cwd === pending.cwd ||
            (item.cwd && pending.cwd && item.cwd.startsWith(pending.cwd)),
        ) ?? null
      : null;

  const picked =
    matchCwd(unbound) ??
    unbound[0] ??
    matchCwd(running) ??
    (running.length === 1 ? running[0] : null);

  if (!picked) return { bindings, bound: null };

  const next = bindInstance(bindings, sessionId, {
    instanceId: picked.id,
    cwd: picked.cwd ?? null,
    at: now,
  });
  writeBindings(storage, next);
  clearHivePending(storage, sessionId, now);
  return { bindings: next, bound: picked };
}