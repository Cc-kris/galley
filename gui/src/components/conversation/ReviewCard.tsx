import { ArrowClockwise } from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { useCopy } from "@/lib/i18n";
import { groupFindings } from "@/lib/review-findings";
import { cn } from "@/lib/utils";

/**
 * The `/review` result card.
 *
 * Presentational only: it never runs git and never calls the backend — the
 * parent passes the run it got from `get_review` and handles the two actions
 * (re-run, dismiss). One shape covers every state the card can be in, so the
 * conversation can keep a card on screen while the run goes
 * reviewing → complete / failed / timeout, and a reload rebuilds the same DOM.
 */

export type ReviewSeverity = "error" | "warn" | "info";

export interface ReviewFindingView {
  file: string;
  /** `null`/absent when the agent gave no line: no button is rendered. */
  line?: number | null;
  severity: ReviewSeverity;
  message: string;
}

export type ReviewCardState =
  | "reviewing"
  | "complete"
  | "no-changes"
  | "failed"
  | "timeout"
  | "dismissed";

export interface ReviewCardProps {
  state: ReviewCardState;
  findings?: ReviewFindingView[];
  /** The agent's payload could not be parsed into findings. */
  parseFailed?: boolean;
  /** Raw payload, shown folded away when `parseFailed` is set. */
  rawText?: string;
  /** A second `/review` was refused while this one runs. */
  inProgress?: boolean;
  onOpenLocation?: (file: string, line?: number | null) => void;
  onRerun?: () => void;
  onDismiss?: () => void;
}

/** Severity → the three existing text colours; no new tokens. */
const SEVERITY_CLASS: Record<ReviewSeverity, string> = {
  error: "text-brand-strong",
  warn: "text-ink",
  info: "text-ink-muted",
};

const DOT_CLASS: Record<ReviewSeverity, string> = {
  error: "bg-brand-strong",
  warn: "bg-ink",
  info: "bg-ink-muted",
};

export function ReviewCard({
  state,
  findings = [],
  parseFailed = false,
  rawText,
  inProgress = false,
  onOpenLocation,
  onRerun,
  onDismiss,
}: ReviewCardProps) {
  const copy = useCopy();
  const text = copy.review;
  const [rawOpen, setRawOpen] = useState(false);

  const groups = useMemo(() => groupFindings(findings), [findings]);
  const done = state === "complete" || state === "no-changes";
  const actionable = state !== "reviewing";

  if (state === "reviewing") {
    return (
      <div
        data-review-card="reviewing"
        className="rounded-lg border border-line bg-surface px-3 py-2"
      >
        <div role="status" aria-live="polite" className="text-[12px] text-ink-soft">
          {text.reviewing}
        </div>
        <div className="mt-2 space-y-1.5" aria-hidden>
          <div className="h-2 w-2/3 animate-pulse rounded bg-hover" />
          <div className="h-2 w-1/2 animate-pulse rounded bg-hover" />
        </div>
        {inProgress ? (
          <div className="mt-2 text-[11px] text-ink-muted">{text.inProgress}</div>
        ) : null}
      </div>
    );
  }

  if (state === "dismissed") {
    return (
      <div
        data-review-card="dismissed"
        className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5"
      >
        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-muted">
          {text.collapsed.replace("{n}", String(findings.length))}
        </span>
        {onRerun ? (
          <button
            type="button"
            onClick={onRerun}
            className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-hover"
          >
            {text.rerun}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-review-card={state}
      className="rounded-lg border border-line bg-surface px-3 py-2"
    >
      {state === "failed" || state === "timeout" ? (
        <div className="text-[12px] text-ink-soft">
          {state === "timeout" ? text.timeout : text.failed}
        </div>
      ) : (
        <>
          <div className="text-[12px] text-ink-soft">
            {text.summary
              .replace("{n}", String(findings.length))
              .replace("{m}", String(groups.length))}
          </div>

          {state === "no-changes" ? (
            <div className="mt-1.5 text-[12px] text-ink">{text.noChanges}</div>
          ) : parseFailed ? (
            <div className="mt-1.5">
              <div className="text-[12px] text-ink">{text.parseFailed}</div>
              {rawText ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRawOpen((open) => !open)}
                    aria-expanded={rawOpen}
                    className="mt-1 rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                  >
                    {text.showRaw}
                  </button>
                  {rawOpen ? (
                    <pre
                      data-review-raw=""
                      className="mt-1 max-h-48 overflow-auto rounded-md border border-line bg-surface p-2 font-mono text-[11px] text-ink-soft"
                    >
                      {rawText}
                    </pre>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : findings.length === 0 ? (
            <div className="mt-1.5 text-[12px] text-ink">{text.empty}</div>
          ) : (
            <ul className="mt-2 space-y-2">
              {groups.map((group) => (
                <li key={group.file} data-review-file={group.file}>
                  <div className="truncate font-mono text-[11px] text-ink-soft">
                    {group.file}
                  </div>
                  <ul className="mt-1 space-y-1">
                    {group.findings.map((finding, index) => (
                      <li
                        key={`${group.file}:${finding.line ?? "x"}:${index}`}
                        data-review-finding=""
                        className="flex items-start gap-2"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "mt-1.5 size-1.5 shrink-0 rounded-full",
                            DOT_CLASS[finding.severity],
                          )}
                        />
                        <span
                          className={cn(
                            "min-w-0 flex-1 text-[12px]",
                            SEVERITY_CLASS[finding.severity],
                          )}
                        >
                          {finding.message}
                        </span>
                        {finding.line != null ? (
                          <button
                            type="button"
                            onClick={() => onOpenLocation?.(group.file, finding.line)}
                            className="shrink-0 rounded px-1 py-0.5 font-mono text-[11px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                          >
                            {text.line.replace("{line}", String(finding.line))}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {actionable ? (
        <div className="mt-2 flex items-center gap-1">
          {onRerun ? (
            <button
              type="button"
              onClick={onRerun}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-hover"
            >
              <ArrowClockwise size={12} />
              {text.rerun}
            </button>
          ) : null}
          {done && onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md px-1.5 py-1 text-[12px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
            >
              {text.dismiss}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
