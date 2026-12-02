import { useRef, type KeyboardEvent } from "react";

import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { RIGHT_RAIL_TABS, type RightRailTab } from "@/lib/right-rail-prefs";

export interface RightRailTabsProps {
  tab: RightRailTab;
  onTabChange: (tab: RightRailTab) => void;
}

/**
 * TASK-006 — the four section tabs. Roving tabindex: only the active tab is
 * in the Tab order, ←/→/Home/End move between them (WAI-ARIA tabs pattern).
 */
export function RightRailTabs({ tab, onTabChange }: RightRailTabsProps) {
  const copy = useCopy();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const labelOf = (value: RightRailTab): string => copy.rightRail[value];

  const move = (delta: number) => {
    const index = RIGHT_RAIL_TABS.indexOf(tab);
    const next = RIGHT_RAIL_TABS[(index + delta + RIGHT_RAIL_TABS.length) % RIGHT_RAIL_TABS.length];
    onTabChange(next);
    refs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      onTabChange(RIGHT_RAIL_TABS[0]);
      refs.current[RIGHT_RAIL_TABS[0]]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const last = RIGHT_RAIL_TABS[RIGHT_RAIL_TABS.length - 1];
      onTabChange(last);
      refs.current[last]?.focus();
    }
  };

  return (
    <div role="tablist" aria-label={copy.rightRail.label} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      {RIGHT_RAIL_TABS.map((value) => {
        const selected = value === tab;
        return (
          <button
            key={value}
            ref={(node) => {
              refs.current[value] = node;
            }}
            type="button"
            role="tab"
            id={`rail-tab-${value}`}
            aria-selected={selected}
            aria-controls={`rail-panel-${value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onTabChange(value)}
            onKeyDown={onKeyDown}
            className={cn(
              "shrink-0 rounded-sm px-2 py-1 text-[12px] transition-colors",
              selected ? "bg-elevated text-ink" : "text-ink-soft hover:bg-hover hover:text-ink",
            )}
          >
            {labelOf(value)}
          </button>
        );
      })}
    </div>
  );
}
