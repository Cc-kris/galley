import { ArrowClockwise } from "@phosphor-icons/react";

import { describeInterrupt, type Interrupt } from "@/lib/continue-intent";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * The "you left something unfinished" bar under the message list.
 *
 * It is deliberately passive: it names the interruption from data it was
 * given (a plan item's own words, or a failing tool's name) and offers one
 * action, which fills `/continue` into the composer. Sending stays a
 * separate, deliberate keystroke from the user.
 */
interface ContinuePromptCardProps {
  interrupt: Interrupt;
  /** Fill `/continue` and focus the composer; never sends. */
  onContinue: () => void;
  /** Shown instead of the button once this interruption was already resumed. */
  alreadyContinuing?: boolean;
  className?: string;
}

export function ContinuePromptCard({
  interrupt,
  onContinue,
  alreadyContinuing = false,
  className,
}: ContinuePromptCardProps) {
  const copy = useCopy();
  const t = copy.continuePrompt;

  return (
    <div
      data-continue-bar=""
      data-reason={interrupt.reason}
      role="status"
      className={cn(
        "mx-auto flex w-full max-w-3xl items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2",
        className,
      )}
    >
      <ArrowClockwise
        size={14}
        className="shrink-0 text-ink-soft"
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
        {t.bar.replace("{summary}", describeInterrupt(t, interrupt))}
      </span>
      {alreadyContinuing ? (
        <span className="shrink-0 text-[11px] text-ink-soft">{t.already}</span>
      ) : (
        <button
          type="button"
          onClick={onContinue}
          className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-hover"
        >
          {t.button}
        </button>
      )}
    </div>
  );
}
