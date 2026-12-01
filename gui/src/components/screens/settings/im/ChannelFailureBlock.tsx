import { WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * The channel card's failure strip. Collapsed it is one line (title + the
 * failure itself); expanded it adds exactly two more: the failure in full,
 * the hint, and a retry — the three things a user needs before touching the
 * form again (TASK-020 acceptance #5).
 *
 * `defaultOpen` exists so the expanded shape can be rendered in a unit test;
 * every card passes nothing and starts collapsed.
 */
export function ChannelFailureBlock({
  failure,
  title,
  hint,
  retryLabel,
  busy = false,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
  onRetry,
}: {
  failure: string;
  title: string;
  hint: string;
  retryLabel: string;
  busy?: boolean;
  defaultOpen?: boolean;
  /** Controlled mode: the card opens the strip when a toggle fails. */
  open?: boolean;
  onToggle?: () => void;
  onRetry: () => void;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const toggle = onToggle ?? (() => setUncontrolledOpen((value) => !value));
  return (
    <div className="rounded-sm border border-error/25 bg-error/[var(--opacity-subtle)] px-3 py-2.5">
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        aria-expanded={open}
        onClick={toggle}
      >
        <WarningCircle size={14} weight="bold" className="shrink-0 text-error" />
        <span className="min-w-0 flex-1 text-ui-secondary font-medium text-ink">
          {title}
        </span>
        <span className="truncate text-ui-tertiary text-ink-muted">
          {open ? "" : failure}
        </span>
      </button>
      {open ? (
        <div className="mt-2 space-y-2 border-t border-error/20 pt-2">
          <p className="font-mono text-ui-tertiary leading-notice text-ink-soft">
            {failure}
          </p>
          <p className="text-ui-tertiary leading-notice text-ink-muted">{hint}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
