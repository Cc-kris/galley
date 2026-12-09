import { Browser } from "@phosphor-icons/react";

import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy } from "@/lib/i18n";
import { TopBarIconButton } from "../TopBarIconButton";

/**
 * Top-bar entry to the reading panel ("浏览器"): what the conversation is
 * pointing at, as source or as a rendered page. It opens the same panel the
 * file links open — one surface, two ways in — so the toggle state can never
 * disagree with what a clicked link showed.
 *
 * No availability gate: with nothing opened yet it opens the pane on its
 * empty state, which explains itself. An entry that cannot be found reads
 * as a feature that does not exist.
 */
export function BrowserToggleButton({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: (source: HTMLElement) => void;
  /** Visible short label next to the icon. An icon-only entry in a row of
   *  icon-only lamps reads as "not there" — the entry is permanent, so it
   *  states its name (2026-12-08). */
  label?: string;
}) {
  const copy = useCopy().browserPanel;
  const tooltip = open ? copy.close : copy.open;

  return (
    <TooltipLabel text={tooltip}>
      <TopBarIconButton
        aria-label={copy.open}
        aria-pressed={open}
        className={
          label
            ? "w-auto gap-1.5 border-line px-2 text-[12px] aria-pressed:border-brand/50 aria-pressed:bg-brand/10 aria-pressed:text-ink"
            : "aria-pressed:text-ink"
        }
        onClick={(event) => onToggle(event.currentTarget)}
      >
        <Browser size={16} weight="thin" />
        {label && <span className="whitespace-nowrap">{label}</span>}
      </TopBarIconButton>
    </TooltipLabel>
  );
}