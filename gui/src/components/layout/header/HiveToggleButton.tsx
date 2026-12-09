import { Users } from "@phosphor-icons/react";

import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy } from "@/lib/i18n";
import { TopBarIconButton } from "../TopBarIconButton";

export function HiveToggleButton({
  open,
  activeCount = 0,
  onToggle,
  label,
}: {
  open: boolean;
  activeCount?: number;
  onToggle: (source: HTMLElement) => void;
  /** Visible short label next to the icon (2026-12-08). */
  label?: string;
}) {
  const copy = useCopy().hiveBoard;
  const tooltip = open
    ? copy.closeBoard
    : activeCount > 0
      ? copy.activeBadge(activeCount)
      : copy.openBoard;

  return (
    <TooltipLabel text={tooltip}>
      <TopBarIconButton
        aria-label={copy.title}
        aria-pressed={open}
        className={
          label
            ? "relative w-auto gap-1.5 border-line px-2 text-[12px] aria-pressed:border-line aria-pressed:bg-selected aria-pressed:text-ink"
            : "relative aria-pressed:border-line aria-pressed:bg-selected aria-pressed:text-ink"
        }
        onClick={(event) => onToggle(event.currentTarget)}
      >
        <Users size={16} weight="thin" />
        {label && <span className="whitespace-nowrap">{label}</span>}
        {activeCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand"
          />
        )}
      </TopBarIconButton>
    </TooltipLabel>
  );
}
