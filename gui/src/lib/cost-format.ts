/**
 * TASK-005 — cost/token display formatting.
 *
 * Micro-dollars are the storage unit (`messages.cost_micros`), so every
 * money value on screen goes through `formatCost`. Rules from the card:
 * `>= 0.01` keeps 4 decimals, below that keeps 6 so a single cheap turn
 * never renders as `$0.0000`.
 */

/** 1 USD = 1_000_000 micros. */
export function microsToUsd(micros: number): number {
  return micros / 1_000_000;
}

/** `1234` → `$0.001234`; `12000` → `$0.0120`; `0` → `$0.00`. */
export function formatCost(micros: number): string {
  const usd = microsToUsd(Number.isFinite(micros) ? micros : 0);
  if (usd === 0) return "$0.00";
  if (Math.abs(usd) >= 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(6)}`;
}

/** Thousands separators; `>= 1e6` collapses to `1.2M`. */
export function formatTokens(tokens: number): string {
  const n = Number.isFinite(tokens) ? Math.max(0, Math.trunc(tokens)) : 0;
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    // Trim a trailing `.0` so 2_000_000 reads as "2M", not "2.0M".
    return `${m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  return n.toLocaleString("en-US");
}

/**
 * Bar width for the inline bar chart: share of the largest bucket, in
 * percent. Returns 0 for an empty/zero-max set so callers can skip render.
 */
export function barPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  const pct = (value / max) * 100;
  return Math.max(pct > 0 ? 1 : 0, Math.min(100, pct));
}

// ---------------------------------------------------------------------------
// Query plumbing for the usage board (TASK-005). Lives here, next to the
// formatters, so the board's only import surface is one whitelisted module.
// ---------------------------------------------------------------------------

export type CostGroupBy = "day" | "model" | "project";
export type CostRange = "today" | "7d" | "30d";

export interface CostBucket {
  key: string;
  tokens: number;
  costMicros: number;
  sessions: number;
  unpricedRounds: number;
}

export interface CostTotals {
  tokens: number;
  costMicros: number;
  sessions: number;
  unpricedRounds: number;
}

export interface CostSummary {
  buckets: CostBucket[];
  total: CostTotals;
}

export interface CostSummaryArgs {
  groupBy: CostGroupBy;
  from: string;
  to: string;
}

export const EMPTY_SUMMARY: CostSummary = {
  buckets: [],
  total: { tokens: 0, costMicros: 0, sessions: 0, unpricedRounds: 0 },
};

/** `YYYY-MM-DD` for the local calendar day containing `at`. */
export function isoDay(at: Date): string {
  const y = at.getFullYear();
  const m = `${at.getMonth() + 1}`.padStart(2, "0");
  const d = `${at.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Inclusive day window ending today: `today` → 1 day, `7d` → 7 days. */
export function rangeWindow(range: CostRange, now: Date): { from: string; to: string } {
  const days = range === "today" ? 1 : range === "7d" ? 7 : 30;
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(to) };
}

/** The exact payload for `invoke("query_cost_summary", { input })`. */
export function buildCostSummaryArgs(
  groupBy: CostGroupBy,
  range: CostRange,
  now: Date,
): CostSummaryArgs {
  const { from, to } = rangeWindow(range, now);
  return { groupBy, from, to };
}
