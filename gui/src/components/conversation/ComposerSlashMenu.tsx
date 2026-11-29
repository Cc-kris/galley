import { CirclesThreePlus, Sparkle, TerminalWindow } from "@phosphor-icons/react";

import { useCopy } from "@/lib/i18n";
import {
  describeCommand,
  type SlashCommand,
  type SlashCommandSource,
} from "@/lib/slash-commands";
import { cn } from "@/lib/utils";

/**
 * Completion menu for `/commands`.
 *
 * Presentational on purpose: the Composer owns the textarea, the caret and
 * the send path, so keyboard intent is decided there (see `menuKeyAction`)
 * and this file only paints the list. That keeps the "never hijack Enter"
 * rule in one place — the menu can fill, it can never send.
 */

const SOURCE_ICON: Record<SlashCommandSource, typeof Sparkle> = {
  native: Sparkle,
  ga: TerminalWindow,
  mode: CirclesThreePlus,
};

export interface ComposerSlashMenuProps {
  commands: readonly SlashCommand[];
  /** Highlighted row; clamped by the caller. */
  activeIndex: number;
  onHover: (index: number) => void;
  onFill: (command: SlashCommand) => void;
}

export function ComposerSlashMenu({
  commands,
  activeIndex,
  onHover,
  onFill,
}: ComposerSlashMenuProps) {
  const copy = useCopy();
  return (
    <div
      role="listbox"
      aria-label={copy.slash.menuTitle}
      data-slash-menu=""
      className={cn(
        "galley-pop-in absolute inset-x-0 -top-2 z-40 -translate-y-full",
        "overflow-hidden rounded-md border border-line bg-elevated shadow-elevated",
      )}
    >
      <div className="border-b border-line px-2.5 py-1.5 text-[10px] uppercase tracking-wide text-ink-soft">
        {copy.slash.menuTitle}
      </div>
      {commands.length === 0 ? (
        <div className="px-2.5 py-2" data-slash-empty="">
          <p className="text-[12px] text-ink">{copy.slash.noMatch}</p>
          <p className="mt-0.5 text-[11px] text-ink-soft">{copy.slash.noMatchHint}</p>
        </div>
      ) : (
        <ul className="max-h-[264px] overflow-y-auto scroll-fade py-1">
          {commands.map((command, index) => {
            const Icon = SOURCE_ICON[command.source];
            const active = index === activeIndex;
            return (
              <li key={command.name}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-slash-item={command.name}
                  data-active={active ? "true" : undefined}
                  onMouseEnter={() => onHover(index)}
                  // mousedown, not click: the textarea would blur first and
                  // collapse the caret position the fill depends on.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onFill(command);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors",
                    active ? "bg-hover" : "hover:bg-hover",
                  )}
                >
                  <Icon size={14} className="shrink-0 text-ink-soft" />
                  <span className="shrink-0 font-mono text-[12px] text-ink">
                    /{command.name}
                  </span>
                  {command.argsHint && (
                    <span className="shrink-0 font-mono text-[11px] text-ink-soft/70">
                      {command.argsHint}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-right text-[11px] text-ink-soft">
                    {describeCommand(copy, command.descKey)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
