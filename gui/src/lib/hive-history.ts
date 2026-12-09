import type { HivePost } from "@/lib/hive-board";

/**
 * Per-conversation archive of the group chat.
 *
 * The BBS is a live board: the pane polls it and gets whatever is reachable
 * right now. Once a run ends, its posts can drop out of that window, and
 * switching conversations used to lose the thread entirely. So the pane
 * folds every poll into an archive keyed by session id — the conversation
 * the board was opened from — and the history view reads it back grouped by
 * day.
 *
 * Storage is injected like `right-rail-prefs`, so the folding rules stay
 * pure functions that tests can drive without a browser.
 */

const STORAGE_KEY = "galley.hive.history.v1";

/** Rotating a conversation's archive is enough for a long day of chatter;
 *  unbounded growth is what blows up localStorage. */
const MAX_POSTS_PER_SESSION = 400;
const MAX_SESSIONS = 24;

export type HiveHistory = Record<string, HivePost[]>;

export interface HistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isPost(value: unknown): value is HivePost {
  if (!value || typeof value !== "object") return false;
  const post = value as Partial<HivePost>;
  return (
    typeof post.id === "number" &&
    typeof post.author === "string" &&
    typeof post.content === "string" &&
    typeof post.createdAt === "number"
  );
}

/** Parse whatever is in storage, dropping anything that is not a post. */
export function readHistory(storage: HistoryStorage): HiveHistory {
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
  const history: HiveHistory = {};
  for (const [sessionId, posts] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    if (!Array.isArray(posts)) continue;
    const clean = posts.filter(isPost);
    if (clean.length > 0) history[sessionId] = clean;
  }
  return history;
}

export function writeHistory(storage: HistoryStorage, history: HiveHistory) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(history));
  } catch {
    // A full quota must not break the live board; the archive is a
    // convenience, the poll keeps working without it.
  }
}

/**
 * Fold a fresh snapshot into what we already had for this conversation.
 *
 * Ids are the BBS's per-instance sequence numbers, so two instances can
 * reuse one — the archive key is therefore `instanceId:id`, which the pane
 * also uses for React keys.
 */
export function mergePosts(
  previous: readonly HivePost[],
  incoming: readonly HivePost[],
  instanceId: string,
): HivePost[] {
  const byKey = new Map<string, HivePost>();
  for (const post of [...previous, ...incoming]) {
    byKey.set(`${instanceId}:${post.id}`, post);
  }
  const merged = [...byKey.values()].sort(
    (a, b) => a.createdAt - b.createdAt || a.id - b.id,
  );
  return merged.length > MAX_POSTS_PER_SESSION
    ? merged.slice(merged.length - MAX_POSTS_PER_SESSION)
    : merged;
}

/** Fold a snapshot in and return the updated store (new object, no mutation). */
export function recordPosts(
  history: HiveHistory,
  sessionId: string,
  instanceId: string,
  posts: readonly HivePost[],
): HiveHistory {
  if (!sessionId || posts.length === 0) return history;
  const merged = mergePosts(history[sessionId] ?? [], posts, instanceId);
  const next: HiveHistory = { ...history, [sessionId]: merged };
  const sessions = Object.keys(next);
  if (sessions.length > MAX_SESSIONS) {
    // Drop the conversation we saw least recently — the archive is keyed by
    // time of last post, not time of creation.
    const oldest = sessions
      .map((id) => ({
        id,
        last: next[id][next[id].length - 1]?.createdAt ?? 0,
      }))
      .sort((a, b) => a.last - b.last)[0];
    if (oldest) delete next[oldest.id];
  }
  return next;
}

export interface HistoryDay {
  /** Local calendar day, `YYYY-MM-DD`. */
  day: string;
  posts: HivePost[];
}

/**
 * Normalize a Hive post timestamp to epoch milliseconds.
 * The BBS / Rust backend returns Unix seconds, while tests or legacy entries
 * may already be in milliseconds.
 */
export function hiveTimestampMs(timestamp: number): number {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return timestamp < 1e12 ? timestamp * 1000 : timestamp;
}

/** Group posts by local day, newest day first, posts ascending inside. */
export function groupByDay(posts: readonly HivePost[]): HistoryDay[] {
  const days = new Map<string, HivePost[]>();
  for (const post of posts) {
    const date = new Date(hiveTimestampMs(post.createdAt));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
      2,
      "0",
    )}-${String(date.getDate()).padStart(2, "0")}`;
    const bucket = days.get(key);
    if (bucket) bucket.push(post);
    else days.set(key, [post]);
  }
  return [...days.entries()]
    .map(([day, list]) => ({
      day,
      posts: [...list].sort(
        (a, b) => a.createdAt - b.createdAt || a.id - b.id,
      ),
    }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}
