import {
  Check,
  Copy,
  Info,
  Warning,
  WarningCircle,
} from "@phosphor-icons/react";
import { memo, useState } from "react";

import { useCopy, type AppCopy } from "@/lib/i18n";
import type {
  InlineErrorNotice,
  InlineErrorSeverity,
} from "@/lib/ipc/inline-error-notice";
import { cn } from "@/lib/utils";

const RAW_COLLAPSE_THRESHOLD = 180;

interface SeverityVisual {
  container: string;
  bar: string;
  iconWrap: string;
  codePill: string;
  iconColor: string;
}

const SEVERITY_VISUAL: Record<InlineErrorSeverity, SeverityVisual> = {
  error: {
    container: "border-error/30 bg-error/5",
    bar: "bg-error",
    iconWrap: "bg-error/12 text-error",
    codePill: "border-error/25 bg-elevated text-error",
    iconColor: "text-error",
  },
  warning: {
    container: "border-warning/35 bg-warning/5",
    bar: "bg-warning",
    iconWrap: "bg-warning/12 text-warning",
    codePill: "border-warning/30 bg-elevated text-warning",
    iconColor: "text-warning",
  },
  info: {
    container: "border-info/30 bg-info/5",
    bar: "bg-info",
    iconWrap: "bg-info/12 text-info",
    codePill: "border-info/25 bg-elevated text-info",
    iconColor: "text-info",
  },
};

function resolveInlineErrorHeadline(
  notice: InlineErrorNotice,
  copy: AppCopy,
): string {
  const t = copy.errors.inline;
  const p = notice.params;
  switch (notice.code) {
    case "UPSTREAM_DOWN":
      return t.upstreamDown;
    case "RATE_LIMITED":
      return t.rateLimited;
    case "RETRY_AFTER_TOO_LONG":
      return t.retryAfterTooLong(p?.retryAfter ?? "?", p?.retryCap ?? "60");
    case "AUTH_FAILED":
      return t.authFailed;
    case "BAD_REQUEST":
      return t.badRequest;
    case "ACCOUNT_INVALID":
      return t.accountInvalid;
    case "UPSTREAM_REJECTED":
      return t.upstreamRejected;
    case "STREAM_CUT":
      return t.streamCut;
    case "STREAM_CUT_PARTIAL":
      return t.streamCutPartial;
    case "STREAM_NO_STOP":
      return t.streamNoStop;
    case "TRUNCATED_MAX_TOKENS":
      return t.truncatedMaxTokens;
    case "TRUNCATED_LENGTH":
      return t.truncatedLength;
    case "TRUNCATED_CONTENT_FILTER":
      return t.truncatedContentFilter;
    case "TRUNCATED_PAUSE_TURN":
      return t.truncatedPauseTurn;
    case "TRUNCATED_OTHER":
      return t.truncatedOther(p?.reason ?? "unknown");
    case "REFUSAL":
      return t.refusal;
    case "TOOL_UNFINISHED":
      return t.toolUnfinished;
    case "TOOL_ARGS_INVALID":
      return t.toolArgsInvalid;
    case "TOOL_MARKUP_LEAK":
      return t.toolMarkupLeak;
    case "TOOL_TEXT_FALLBACK":
      return t.toolTextFallback;
    case "RETRY_SCHEDULED":
      return t.retryScheduled(
        p?.delaySec ?? "10",
        p?.attempt ?? "1",
        p?.maxAttempts ?? "6",
      );
    case "EMPTY_RESPONSE":
      return t.emptyResponse;
    case "UPSTREAM_ERROR_AS_REPLY":
      return t.upstreamErrorAsReply;
    case "PLAN_PREMATURE_DONE":
      return t.planPrematureDone;
    case "HTTP_ERROR":
      return t.httpError(p?.statusCode ?? 0);
    case "REQUEST_FAILED":
      return t.requestFailed;
  }
}

function SeverityGlyph({ severity }: { severity: InlineErrorSeverity }) {
  if (severity === "error") {
    return <WarningCircle size={16} weight="fill" />;
  }
  if (severity === "warning") {
    return <Warning size={16} weight="fill" />;
  }
  return <Info size={16} weight="fill" />;
}

/**
 * Eye-catching inline notice card rendered inside assistant replies for
 * user-visible backend errors and recovery statuses.
 *
 * Required display format:
 *   Line 1: Concise user-facing headline
 *   Line 2: (ERROR_CODE  raw backend message)
 */
export const InlineErrorBox = memo(function InlineErrorBox({
  notice,
}: {
  notice: InlineErrorNotice;
}) {
  const copy = useCopy();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const visual = SEVERITY_VISUAL[notice.severity];
  const headline = resolveInlineErrorHeadline(notice, copy);
  const isLong = notice.raw.length > RAW_COLLAPSE_THRESHOLD;
  const displayRaw =
    isLong && !expanded
      ? `${notice.raw.slice(0, RAW_COLLAPSE_THRESHOLD)}…`
      : notice.raw;

  const handleCopy = () => {
    const formatted = `${headline}\n(${notice.code} ${notice.raw})`;
    void navigator.clipboard?.writeText(formatted).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div
      role="status"
      data-inline-error-code={notice.code}
      data-inline-error-severity={notice.severity}
      className={cn(
        "relative my-3.5 overflow-hidden rounded-lg border font-sans not-italic shadow-card",
        visual.container,
      )}
    >
      <div className={cn("absolute inset-y-0 left-0 w-[3.5px]", visual.bar)} />
      <div className="flex items-start gap-3 py-3 pl-4 pr-3">
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md",
            visual.iconWrap,
          )}
        >
          <SeverityGlyph severity={notice.severity} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="select-text text-[13.5px] font-medium leading-snug text-ink">
            {headline}
          </div>
          <div className="mt-1.5 select-text break-words text-[12px] leading-relaxed text-ink-soft">
            <span className="text-ink-muted">(</span>
            <span
              className={cn(
                "mx-0.5 inline-block rounded border px-1.5 py-px align-baseline font-mono text-[11px] font-medium tracking-[0.02em]",
                visual.codePill,
              )}
            >
              {notice.code}
            </span>
            <span className="ml-1 font-mono text-[11.5px] text-ink-soft">
              {displayRaw}
            </span>
            <span className="text-ink-muted">)</span>
            {isLong && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="ml-2 inline-flex cursor-pointer items-center text-[11.5px] font-medium text-ink-muted underline decoration-line-strong underline-offset-2 transition-colors hover:text-ink"
              >
                {expanded
                  ? copy.errors.inline.collapseRaw
                  : copy.errors.inline.expandRaw}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          title={
            copied
              ? copy.errors.inline.copiedNotice
              : copy.errors.inline.copyNotice
          }
          aria-label={
            copied
              ? copy.errors.inline.copiedNotice
              : copy.errors.inline.copyNotice
          }
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-hover hover:text-ink"
        >
          {copied ? (
            <Check size={14} weight="bold" className="text-success" />
          ) : (
            <Copy size={14} weight="regular" />
          )}
        </button>
      </div>
    </div>
  );
});
