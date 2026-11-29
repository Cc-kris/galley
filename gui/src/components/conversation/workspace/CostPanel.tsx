import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

import { TooltipLabel } from "@/components/ui/tooltip";
import { formatCost, formatTokens } from "@/lib/cost-format";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Wire shape of `get_session_cost` (core: `SessionCostDetail`). */
export interface ModelCostSlice {
  modelId: string;
  tokens: number;
  costMicros: number;
  rounds: number;
}

export interface SessionCost {
  sessionId: string;
  totalTokens: number;
  totalCostMicros: number;
  unpricedRounds: number;
  rounds: number;
  byModel: ModelCostSlice[];
}

export type CostPanelStatus = "loading" | "ready" | "empty" | "error";

export interface CostPanelViewProps {
  status: CostPanelStatus;
  cost?: SessionCost | null;
  error?: string | null;
  onRetry?: () => void;
  onViewSummary?: () => void;
  onAddPrices?: () => void;
  pricesReady?: boolean;
}

/** Rows in the by-model table before it collapses into "N more models". */
const MODEL_ROWS = 5;

/** Messages-length changes are coalesced: one re-query per settle window. */
const DEBOUNCE_MS = 800;

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-ink-soft">{label}</div>
      <div className="mt-0.5 font-mono text-[14px] tabular-nums text-ink">{value}</div>
    </div>
  );
}

function Skeleton() {
  return (
    <div data-cost-skeleton="" className="space-y-2">
      <div className="h-9 animate-pulse rounded-sm bg-hover" />
      <div className="h-4 animate-pulse rounded-sm bg-hover" />
      <div className="h-4 animate-pulse rounded-sm bg-hover" />
    </div>
  );
}

/**
 * TASK-007 — the "cost" section of the right rail.
 *
 * The view is pure so every branch (loading / empty / error / unpriced /
 * collapsed model list) is assertable from markup; the container below owns
 * the Tauri call, the request sequence and the debounce.
 */
export function CostPanelView({
  status,
  cost,
  error,
  onRetry,
  onViewSummary,
  onAddPrices,
  pricesReady = false,
}: CostPanelViewProps) {
  const copy = useCopy();
  const t = copy.costPanel;

  if (status === "loading") return <Skeleton />;

  if (status === "error") {
    return (
      <div className="space-y-2" data-cost-error="">
        <p className="text-[12px] text-error" title={error ?? undefined}>
          {t.loadFailed}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-sm border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-hover hover:text-ink"
        >
          {t.retry}
        </button>
      </div>
    );
  }

  if (status === "empty" || !cost) {
    return <p className="text-[12px] text-ink-soft">{t.empty}</p>;
  }

  const visible = cost.byModel.slice(0, MODEL_ROWS);
  const hidden = cost.byModel.length - visible.length;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <SummaryCell label={t.totalCost} value={formatCost(cost.totalCostMicros)} />
        <SummaryCell label={t.tokens} value={formatTokens(cost.totalTokens)} />
      </div>

      <div className="space-y-1">
        {visible.map((slice) => (
          <div
            key={slice.modelId}
            data-model-row=""
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-2 text-[11px]"
          >
            <span className="truncate text-ink-soft" title={slice.modelId || t.unknownModel}>
              {slice.modelId || t.unknownModel}
            </span>
            <span className="font-mono tabular-nums text-ink-soft">{formatTokens(slice.tokens)}</span>
            <span className="font-mono tabular-nums text-ink">{formatCost(slice.costMicros)}</span>
          </div>
        ))}
        {hidden > 0 ? (
          <div className="text-[11px] text-ink-soft" data-model-more="">
            {t.moreModels.replace("{n}", String(hidden))}
          </div>
        ) : null}
      </div>

      {cost.unpricedRounds > 0 ? (
        <div
          data-cost-unpriced=""
          className="flex items-center justify-between rounded-sm bg-hover px-2 py-1 text-[11px] text-ink-soft"
        >
          <span>{t.unpriced.replace("{n}", String(cost.unpricedRounds))}</span>
          <TooltipLabel text={pricesReady ? t.addPrices : t.pricesNotReady}>
            <button
              type="button"
              disabled={!pricesReady}
              onClick={onAddPrices}
              className={cn(
                "rounded-sm px-1.5 py-0.5 transition-colors",
                pricesReady ? "text-ink hover:bg-elevated" : "text-ink-soft opacity-60",
              )}
            >
              {t.addPrices}
            </button>
          </TooltipLabel>
        </div>
      ) : null}

      {onViewSummary ? (
        <button
          type="button"
          onClick={onViewSummary}
          className="text-[11px] text-ink-soft hover:text-ink"
        >
          {t.viewSummary}
        </button>
      ) : null}
    </div>
  );
}

export interface CostPanelProps {
  sessionId: string | null;
  /** Message count of the session; changing it schedules a debounced refresh. */
  messageCount: number;
  onViewSummary?: () => void;
  onAddPrices?: () => void;
  pricesReady?: boolean;
  /** Injected in tests; defaults to the core command. */
  fetcher?: (sessionId: string) => Promise<SessionCost | null>;
  /** Injected in tests to skip the settle window. */
  debounceMs?: number;
}

type LoadedState =
  | { sessionId: string; status: "loading" }
  | { sessionId: string; status: "ready"; cost: SessionCost | null }
  | { sessionId: string; status: "error"; message: string };

function defaultFetcher(sessionId: string): Promise<SessionCost | null> {
  return invoke<SessionCost | null>("get_session_cost", { input: { sessionId } });
}

export function CostPanel({
  sessionId,
  messageCount,
  onViewSummary,
  onAddPrices,
  pricesReady = false,
  fetcher = defaultFetcher,
  debounceMs = DEBOUNCE_MS,
}: CostPanelProps) {
  const copy = useCopy();
  const [state, setState] = useState<LoadedState | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Monotonic request id: a late response for an older session is dropped.
  const seqRef = useRef(0);
  // Session whose *first* load already fired; later changes settle first.
  const primedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    const seq = ++seqRef.current;
    const firstForSession = primedRef.current !== sessionId;
    const delay = firstForSession ? 0 : debounceMs;
    const timer = setTimeout(() => {
      primedRef.current = sessionId;
      fetcher(sessionId)
        .then((cost) => {
          if (seqRef.current !== seq) return;
          setState({ sessionId, status: "ready", cost });
        })
        .catch((err: unknown) => {
          if (seqRef.current !== seq) return;
          setState({
            sessionId,
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        });
    }, delay);
    return () => clearTimeout(timer);
  }, [sessionId, messageCount, reloadToken, fetcher, debounceMs]);

  if (!sessionId) {
    return <p className="text-[12px] text-ink-soft">{copy.costPanel.empty}</p>;
  }

  const current = state && state.sessionId === sessionId ? state : null;
  const status: CostPanelStatus = !current
    ? "loading"
    : current.status === "ready"
      ? current.cost && (current.cost.rounds > 0 || current.cost.byModel.length > 0)
        ? "ready"
        : "empty"
      : current.status;

  return (
    <CostPanelView
      status={status}
      cost={current?.status === "ready" ? current.cost : null}
      error={current?.status === "error" ? current.message : null}
      onRetry={() => setReloadToken((n) => n + 1)}
      onViewSummary={onViewSummary}
      onAddPrices={onAddPrices}
      pricesReady={pricesReady}
    />
  );
}
