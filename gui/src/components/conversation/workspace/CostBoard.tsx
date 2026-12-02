import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { DownloadSimple } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";

import { CostExportDialog } from "@/components/conversation/workspace/CostExportDialog";
import { Button } from "@/components/ui/button";

import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  buildCostSummaryArgs,
  EMPTY_SUMMARY,
  formatCost,
  formatTokens,
  type CostGroupBy,
  type CostRange,
  type CostSummary,
  type CostSummaryArgs,
} from "@/lib/cost-format";
import { runCostExport } from "@/lib/cost-export";
import { useCopy } from "@/lib/i18n";

/** Ticks in the inline bar; a bucket fills `round(share * TICKS)` of them. */
const BAR_TICKS = 24;

export type CostFetcher = (args: CostSummaryArgs) => Promise<CostSummary>;

/** Default transport: the command registered in `core/src/commands/cost.rs`. */
const defaultFetcher: CostFetcher = (args) =>
  invoke<CostSummary>("query_cost_summary", { input: args });

export interface CostBoardViewProps {
  groupBy: CostGroupBy;
  range: CostRange;
  summary: CostSummary;
  error: string | null;
  loading: boolean;
  onGroupByChange: (next: CostGroupBy) => void;
  onRangeChange: (next: CostRange) => void;
  onExport: () => void;
  exporting: boolean;
  exportResult: { kind: "saved" | "failed"; message: string } | null;
}

/**
 * Presentational half — no fetching, no clock, no inline styles, so the
 * empty / error / data branches stay renderable through server-side markup.
 */
export function CostBoardView({
  groupBy,
  range,
  summary,
  error,
  loading,
  onGroupByChange,
  onRangeChange,
  onExport,
  exporting,
  exportResult,
}: CostBoardViewProps) {
  const u = useCopy().usage;

  const maxCost = useMemo(
    () => summary.buckets.reduce((max, b) => Math.max(max, b.costMicros), 0),
    [summary.buckets],
  );

  return (
    <div className="flex flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink">{u.title}</h2>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={exporting}
            onClick={onExport}
          >
            <DownloadSimple size={14} />
            {u.export}
          </Button>
          <SegmentedControl
            ariaLabel={u.title}
          size="sm"
          value={range}
          options={[
            { value: "today" as const, label: u.today },
            { value: "7d" as const, label: u.last7Days },
            { value: "30d" as const, label: u.last30Days },
          ]}
            onValueChange={onRangeChange}
          />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2">
        <StatCard label={u.totalCost} value={formatCost(summary.total.costMicros)} />
        <StatCard label={u.totalTokens} value={formatTokens(summary.total.tokens)} />
        <StatCard label={u.sessions} value={formatTokens(summary.total.sessions)} />
        <StatCard label={u.unpricedTurns} value={formatTokens(summary.total.unpricedRounds)} />
      </div>

      <SegmentedControl
        ariaLabel={u.dimension}
        size="sm"
        value={groupBy}
        options={[
          { value: "day" as const, label: u.byDay },
          { value: "model" as const, label: u.byModel },
          { value: "project" as const, label: u.byProject },
        ]}
        onValueChange={onGroupByChange}
      />

      {error ? (
        <p
          className="rounded-sm border border-line bg-surface px-3 py-2 text-[12px] text-error"
          title={error}
        >
          {u.loadFailed}
        </p>
      ) : summary.buckets.length === 0 ? (
        <p className="px-1 py-6 text-center text-[12px] text-ink-soft">
          {loading ? "…" : u.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5" data-testid="cost-buckets">
          {summary.buckets.map((bucket) => (
            <li
              key={bucket.key}
              className="flex items-center gap-3 rounded-sm border border-line bg-surface px-3 py-2"
            >
              <span className="w-32 shrink-0 truncate text-[12px] text-ink" title={bucket.key}>
                {bucket.key}
              </span>
              <BarTicks value={bucket.costMicros} max={maxCost} />
              <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink">
                {formatCost(bucket.costMicros)}
              </span>
              <span className="w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-ink-soft">
                {formatTokens(bucket.tokens)}
              </span>
              {bucket.unpricedRounds > 0 ? (
                <span
                  className="shrink-0 rounded-sm border border-line px-1.5 py-0.5 text-[10px] text-ink-soft"
                  title={u.unpricedTurns}
                >
                  ?{bucket.unpricedRounds}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-ink-soft">{u.footnote}</p>
      {exportResult && (
        <p
          role={exportResult.kind === "failed" ? "alert" : "status"}
          className={
            exportResult.kind === "failed"
              ? "text-[11px] text-error"
              : "text-[11px] text-ink-soft"
          }
        >
          {exportResult.message}
        </p>
      )}
    </div>
  );
}

/** Tick bar instead of `width: x%` — the card forbids inline styles. */
function BarTicks({ value, max }: { value: number; max: number }) {
  const filled = max <= 0 || value <= 0 ? 0 : Math.max(1, Math.round((value / max) * BAR_TICKS));
  return (
    <span className="flex min-w-0 flex-1 gap-px" aria-hidden="true">
      {Array.from({ length: BAR_TICKS }, (_, i) => (
        <span
          key={i}
          className={
            i < filled
              ? "h-1.5 min-w-0 flex-1 rounded-full bg-brand-strong"
              : "h-1.5 min-w-0 flex-1 rounded-full bg-elevated"
          }
        />
      ))}
    </span>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2">
      <div className="text-[11px] text-ink-soft">{label}</div>
      <div className="mt-0.5 font-mono text-[14px] tabular-nums text-ink">{value}</div>
    </div>
  );
}

interface LoadedSummary {
  requestKey: string;
  summary: CostSummary;
  error: string | null;
}

export interface CostBoardProps {
  /** Injected in tests; defaults to the Tauri command. */
  fetcher?: CostFetcher;
  /** Injectable clock so range windows stay deterministic in tests. */
  now?: () => Date;
  initialGroupBy?: CostGroupBy;
  initialRange?: CostRange;
}

export function CostBoard({
  fetcher = defaultFetcher,
  now,
  initialGroupBy = "day",
  initialRange = "7d",
}: CostBoardProps) {
  const copy = useCopy();
  const [groupBy, setGroupBy] = useState<CostGroupBy>(initialGroupBy);
  const [range, setRange] = useState<CostRange>(initialRange);
  const [loaded, setLoaded] = useState<LoadedSummary | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] =
    useState<CostBoardViewProps["exportResult"]>(null);

  const clock = useMemo(() => now ?? (() => new Date()), [now]);
  const requestKey = `${groupBy}:${range}`;

  useEffect(() => {
    let alive = true;
    const args = buildCostSummaryArgs(groupBy, range, clock());
    fetcher(args)
      .then((summary) => {
        if (alive) setLoaded({ requestKey, summary, error: null });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoaded({
          requestKey,
          summary: EMPTY_SUMMARY,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      alive = false;
    };
  }, [clock, fetcher, groupBy, range, requestKey]);

  // Derived, not stored: a stale `loaded.key` means a request is in flight,
  // which keeps setState out of the effect body (react-hooks/set-state-in-effect).
  const loading = loaded?.requestKey !== requestKey;

  return (
    <>
      <CostBoardView
        groupBy={groupBy}
        range={range}
        summary={loaded?.summary ?? EMPTY_SUMMARY}
        error={loaded?.error ?? null}
        loading={loading}
        onGroupByChange={setGroupBy}
        onRangeChange={setRange}
        onExport={() => setExportOpen(true)}
        exporting={exporting}
        exportResult={exportResult}
      />
      <CostExportDialog
        open={exportOpen}
        exporting={exporting}
        onOpenChange={(open) => {
          if (!exporting) setExportOpen(open);
        }}
        onExport={async (format) => {
          setExporting(true);
          setExportResult(null);
          try {
            const result = await runCostExport(
              buildCostSummaryArgs(groupBy, range, clock()),
              format,
              { saveDialog: save, writeFile: writeTextFile },
            );
            if (result === "saved") {
              setExportResult({ kind: "saved", message: copy.usage.exportDone });
            } else if (result === "failed") {
              setExportResult({ kind: "failed", message: copy.usage.exportFailed });
            }
          } catch {
            setExportResult({ kind: "failed", message: copy.usage.exportFailed });
          } finally {
            setExporting(false);
            setExportOpen(false);
          }
        }}
      />
    </>
  );
}
