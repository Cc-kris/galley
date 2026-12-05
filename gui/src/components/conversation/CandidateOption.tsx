import * as ContextMenu from "@radix-ui/react-context-menu";
import type { MouseEvent } from "react";

import { Button } from "@/components/ui/button";
import { TooltipLabel } from "@/components/ui/tooltip";
import { parseCandidate, type CandidateLayout } from "@/lib/ask-user-candidates";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Row-layout chip max display length before truncating with ellipsis.
 * Longer options still send their full text on click — only the visual
 * is shortened, and a tooltip surfaces the full value on hover. List
 * layout never truncates (each option owns its line).
 */
const CHIP_MAX_CHARS = 40;

export interface CandidateOptionProps {
  /** Raw option string, exactly as the model wrote it (multi-line allowed). */
  text: string;
  /** Zero-based position; only the stacked layout shows it, as "1." */
  index: number;
  layout: CandidateLayout;
  /** Click = take this option. */
  onPick: () => void;
  /**
   * Slow path beside the click fast path: put the text somewhere editable
   * instead of committing to it ("B, but 8G"). Reached by right-click →
   * 填入输入框 and by ⌘ / Ctrl + click. Omit to hide the affordance.
   */
  onFill?: () => void;
  disabled?: boolean;
}

/**
 * One candidate, in either of the two shapes `candidateLayout` chooses
 * between.
 *
 * Extracted from `AskUserBubble` (2026-12-05) because the UltraPlan card
 * asks the same kind of question — "which of these?" — above the composer,
 * and a second, look-alike implementation would drift on the details that
 * took dogfood to settle: the number column, the recommended badge, the
 * reason line, the ⌘-click fill path.
 *
 * Multi-line candidate strings are the reason-line protocol (see
 * `parseCandidate`): the first line is the option, the rest is why. Only
 * the stacked layout can show a second line, so a set carrying reasons is
 * always stacked — a pill has nowhere to put the justification.
 */
export function CandidateOption({
  text,
  index,
  layout,
  onPick,
  onFill,
  disabled = false,
}: CandidateOptionProps) {
  const copy = useCopy();
  const parsed = parseCandidate(text);
  const truncated =
    layout === "row" && parsed.label.length > CHIP_MAX_CHARS
      ? parsed.label.slice(0, CHIP_MAX_CHARS - 1) + "…"
      : parsed.label;
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    // ⌘ / Ctrl + click = fill-in (edit before sending), never send.
    if (onFill && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onFill();
      return;
    }
    onPick();
  };

  const body =
    layout === "list" ? (
      // T3-style: number, title, then the justification under it. The
      // number is a column of its own so wrapped titles stay aligned.
      <>
        <span className="w-4 shrink-0 pt-px text-right tabular-nums text-ink-muted">
          {index + 1}.
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span>{parsed.label}</span>
            {parsed.recommended && (
              <span className="shrink-0 rounded-full bg-warning/[var(--opacity-subtle)] px-1.5 py-px text-[10.5px] font-medium leading-[1.5] text-warning">
                {copy.conversation.recommended}
              </span>
            )}
          </span>
          {parsed.reason && (
            <span className="whitespace-pre-line text-[11.5px] leading-[1.5] text-ink-muted">
              {parsed.reason}
            </span>
          )}
        </span>
      </>
    ) : (
      <span className="truncate">{truncated}</span>
    );

  let button = (
    <Button
      variant="secondary"
      size="sm"
      onClick={handleClick}
      disabled={disabled}
      className={cn(
        "bg-surface px-2.5 py-1 text-[12.5px] text-ink-soft",
        "hover:border-warning hover:bg-warning/[var(--opacity-soft)] hover:text-ink",
        layout === "list" &&
          "h-auto w-full items-start justify-start whitespace-normal text-left leading-[1.5]",
        disabled &&
          "cursor-not-allowed opacity-50 hover:bg-surface hover:text-ink-soft",
      )}
    >
      {body}
    </Button>
  );
  // Skip the Tooltip wrapper when not truncated — keeps the DOM
  // lean for the common short-candidate case. List rows never truncate,
  // so the comparison is row-only: their raw text carries reason lines
  // and would always look "truncated" against the label.
  if (layout === "row" && truncated !== parsed.label) {
    button = (
      <TooltipLabel
        text={parsed.label}
        sideOffset={4}
        contentClassName="z-50 max-w-[320px] text-[12px] leading-normal text-ink shadow-card"
      >
        {button}
      </TooltipLabel>
    );
  }
  if (!onFill || disabled) return button;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <span
          data-galley-context-menu-trigger=""
          className={layout === "list" ? "block" : "inline-flex"}
        >
          {button}
        </span>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="z-50 min-w-40 rounded-md border border-line bg-elevated p-1 text-[12.5px] text-ink shadow-elevated">
          <ContextMenu.Item
            className="cursor-default rounded-sm px-2.5 py-1.5 outline-none data-[highlighted]:bg-hover"
            onSelect={onFill}
          >
            {copy.conversation.fillCandidate}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/**
 * The option column itself: inline chips for short labels, a stacked list
 * for sentence-length options or a set carrying reasons.
 */
export function CandidateOptions({
  candidates,
  layout,
  onPick,
  onFill,
  disabled = false,
}: {
  candidates: string[];
  layout: CandidateLayout;
  onPick: (text: string) => void;
  onFill?: (text: string) => void;
  disabled?: boolean;
}) {
  return (
    <div
      data-candidate-layout={layout}
      // List: the column shrinks to its longest option and every row
      // stretches to that width — aligned right edges without a
      // column-wide blank tail behind short options (JC dogfood
      // 2026-09-14: `w-full` rows left "a big empty stretch after
      // the text"). A wrapping option pins the column to the full
      // width, which is the one case the blank is unavoidable.
      className={
        layout === "list"
          ? "inline-flex max-w-full flex-col items-stretch gap-1.5"
          : "flex flex-wrap gap-1.5"
      }
    >
      {candidates.map((c, i) => (
        <CandidateOption
          key={`${i}-${c}`}
          text={c}
          index={i}
          layout={layout}
          onPick={() => onPick(c)}
          onFill={onFill ? () => onFill(c) : undefined}
          disabled={disabled}
        />
      ))}
    </div>
  );
}