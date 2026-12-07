import {
  Check,
  FlowArrow,
  Infinity as InfinityIcon,
  ListChecks,
  Pause,
  Sparkle,
  Target,
  Users,
} from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { useCopy, useModeUiCopy } from "@/lib/i18n";
import type { ModeId } from "@/lib/modes";
import { useUiStore } from "@/stores/ui";
import { makeAppError } from "@/types/app-error";
import { cn } from "@/lib/utils";

/**
 * Mode run markers (v1.4 TASK-015) — the generalized form of the Goal
 * thread markers: one line per run in the conversation, oldest → newest,
 * mode name + key-param summary + state, with a text 停止 button for runs
 * that can still be stopped.
 *
 * Stop has two transports (§1.3.5): `goal` keeps the native stop path;
 * GA modes go through the GA facade stop (wired in TASK-016 — until the
 * facade is ready GA markers carry `stoppable: false` and the button
 * renders disabled). A stop request that fails or times out keeps the
 * marker 运行中 and toasts 「停止请求超时，稍后重试。」.
 *
 * Data comes in as props: goal already has its session store; GA run
 * state lands in the same shape when TASK-016 reports it. Markers from
 * older data may miss fields — those render the mode name only (§1.5).
 */

export type ModeRunState = "running" | "stopped" | "done";

export interface ModeRunMarkerData {
  id: string;
  mode: ModeId | "conductor";
  /** Legacy rows may omit state → mode name only. */
  state?: ModeRunState;
  /** Key-param summary, e.g. `3 workers · 本机`. */
  summary?: string;
  /** GA facade not ready → false (button greyed out). */
  stoppable?: boolean;
}

export interface ModeRunMarkersProps {
  markers: readonly ModeRunMarkerData[];
  /** Native stop for goal runs. */
  onStopNative?: (marker: ModeRunMarkerData) => Promise<void> | void;
  /** GA facade stop for GA-mode runs (TASK-016). */
  onStopFacade?: (marker: ModeRunMarkerData) => Promise<void> | void;
  /** Stop-request timeout in ms; on timeout the marker stays 运行中. */
  stopTimeoutMs?: number;
  /** Collapsed view keeps the most recent N markers (default 3, §1.3.5). */
  maxVisible?: number;
}

const DEFAULT_STOP_TIMEOUT_MS = 8000;

const MODE_ICONS = {
  goal: Target,
  plan: ListChecks,
  hive: Users,
  conductor: FlowArrow,
  morphling: Sparkle,
  autorun: InfinityIcon,
} as const;

const MODE_NAME_KEYS = {
  goal: "modeGoalName",
  plan: "modePlanName",
  hive: "modeHiveName",
  conductor: "modeConductorName",
  morphling: "modeMorphlingName",
  autorun: "modeAutorunName",
} as const;

function StateChip({
  state,
  mui,
}: {
  state: ModeRunState;
  mui: ReturnType<typeof useModeUiCopy>;
}) {
  if (state === "running") {
    return (
      <span
        data-mode-state="running"
        className="inline-flex items-center gap-1 text-[11px] text-brand-strong"
      >
        <span className="size-1.5 animate-pulse rounded-full bg-brand-strong" />
        {mui.running}
      </span>
    );
  }
  if (state === "stopped") {
    return (
      <span
        data-mode-state="stopped"
        className="inline-flex items-center gap-1 text-[11px] text-ink-muted"
      >
        <Pause size={11} weight="bold" />
        {mui.stopped}
      </span>
    );
  }
  return (
    <span
      data-mode-state="done"
      className="inline-flex items-center gap-1 text-[11px] text-brand-strong"
    >
      <Check size={11} weight="bold" />
      {mui.done}
    </span>
  );
}

export function ModeRunMarkers({
  markers,
  onStopNative,
  onStopFacade,
  stopTimeoutMs = DEFAULT_STOP_TIMEOUT_MS,
  maxVisible = 3,
}: ModeRunMarkersProps) {
  const copy = useCopy();
  const mui = useModeUiCopy();
  const pushToast = useUiStore((s) => s.pushToast);
  const [expanded, setExpanded] = useState(false);
  // Optimistic local flip on a successful stop request; the store itself
  // catches up when TASK-016 wires the facade ack.
  const [locallyStopped, setLocallyStopped] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const stopTimerRef = useRef<number | null>(null);

  if (markers.length === 0) return null;

  const visible = expanded ? markers : markers.slice(-maxVisible);
  // How many rows the collapsed view hides. Must not depend on `visible`
  // (when expanded, visible.length === markers.length and the collapse
  // affordance would disappear with it).
  const hiddenCount = Math.max(0, markers.length - maxVisible);

  const stopMarker = async (marker: ModeRunMarkerData) => {
    const stop = marker.mode === "goal" ? onStopNative : onStopFacade;
    if (!stop) return;
    try {
      if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
      await Promise.race([
        Promise.resolve(stop(marker)),
        new Promise((_, reject) => {
          stopTimerRef.current = window.setTimeout(
            () => reject(new Error("stop-timeout")),
            stopTimeoutMs,
          );
        }),
      ]);
      setLocallyStopped((prev) => new Set(prev).add(marker.id));
    } catch {
      // Facade 超时/失败：标记保持 运行中，toast 提示（§1.5）。
      pushToast(
        makeAppError({
          category: "runtime",
          severity: "warning",
          message: mui.stopTimeout,
          hint: null,
          retryable: true,
          context: "mode-stop",
          traceback: null,
        }),
      );
    } finally {
      if (stopTimerRef.current !== null) {
        window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
    }
  };

  return (
    <div className="my-5 text-[12px]">
      {hiddenCount > 0 && !expanded && (
        <button
          type="button"
          data-testid="mode-markers-expand"
          onClick={() => setExpanded(true)}
          className={cn(
            "mb-1.5 inline-flex h-6 items-center rounded-sm px-1.5 text-[11.5px] font-medium",
            "text-brand-strong hover:bg-brand-soft transition-none",
          )}
        >
          {mui.historyMore(hiddenCount)}
        </button>
      )}
      {visible.map((marker) => {
        const Icon = MODE_ICONS[marker.mode];
        const state = locallyStopped.has(marker.id)
          ? ("stopped" as const)
          : marker.state;
        const stoppable = state === "running" && marker.stoppable !== false;
        // goal stops through the native runtime path, GA modes through the
        // facade. A missing handler means the capability is not wired yet
        // (TASK-016): keep the button visible but greyed out with a tooltip.
        const stop = stoppable
          ? marker.mode === "goal"
            ? onStopNative
            : onStopFacade
          : undefined;
        return (
          <div
            key={marker.id}
            data-mode-run-marker={marker.id}
            className="flex items-center gap-2 py-0.5"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-brand-strong">
              <Icon size={12} weight="bold" />
              {copy.composer[MODE_NAME_KEYS[marker.mode]]}
            </span>
            {marker.summary && marker.state !== undefined ? (
              <span className="text-[11px] tabular-nums text-ink-muted">
                {marker.summary}
              </span>
            ) : null}
            {state !== undefined && <StateChip state={state} mui={mui} />}
            {stoppable && (
              <button
                type="button"
                data-testid="mode-marker-stop"
                disabled={!stop}
                title={stop ? undefined : mui.stopUnavailable}
                aria-label={stop ? undefined : mui.stopUnavailable}
                onClick={() => {
                  if (stop) void stopMarker(marker);
                }}
                className={cn(
                  "ml-auto inline-flex h-6 shrink-0 items-center rounded-sm px-1.5 text-[11.5px] font-medium",
                  "text-brand-strong hover:bg-brand-soft transition-none",
                  !stop && "cursor-not-allowed opacity-60 hover:bg-transparent",
                )}
              >
                {mui.stop}
              </button>
            )}
          </div>
        );
      })}
      {expanded && hiddenCount > 0 && (
        <button
          type="button"
          data-testid="mode-markers-collapse"
          onClick={() => setExpanded(false)}
          className={cn(
            "mt-1.5 inline-flex h-6 items-center rounded-sm px-1.5 text-[11.5px]",
            "text-ink-muted hover:bg-hover hover:text-ink transition-none",
          )}
        >
          {mui.historyLess}
        </button>
      )}
    </div>
  );
}
