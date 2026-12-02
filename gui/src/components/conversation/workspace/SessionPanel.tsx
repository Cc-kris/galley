import { useMemo, useState } from "react";

import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface SessionRow {
  id: string;
  title: string;
  /** Already-relative label ("2 分钟前") — the panel never formats dates. */
  when?: string;
  messageCount?: number;
}

export interface SessionPanelProps {
  sessions: readonly SessionRow[];
  activeId?: string | null;
  onSelect?: (id: string) => void;
}

/** TASK-008 — local session list with a purely client-side title filter. */
export function SessionPanel({ sessions, activeId, onSelect }: SessionPanelProps) {
  const copy = useCopy();
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sessions;
    return sessions.filter((row) => row.title.toLowerCase().includes(needle));
  }, [query, sessions]);

  return (
    <div className="flex min-h-0 flex-col gap-1 p-2" data-session-panel="">
      <input
        type="search"
        data-session-search=""
        aria-label={copy.sessionPanel.search}
        value={query}
        placeholder={copy.sessionPanel.search}
        onChange={(event) => setQuery(event.target.value)}
        className="h-7 w-full rounded-sm border border-line bg-app px-2 text-[12px] text-ink outline-none placeholder:text-ink-muted focus-visible:border-brand"
      />
      {filtered.length === 0 ? (
        <p className="px-1 py-1 text-[12px] text-ink-soft">{copy.sessionPanel.empty}</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {filtered.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                data-session-row=""
                onClick={() => onSelect?.(row.id)}
                className={cn(
                  "flex w-full min-w-0 flex-col rounded-sm px-2 py-1 text-left transition-colors hover:bg-hover",
                  row.id === activeId && "bg-hover",
                )}
              >
                <span className="truncate text-[12px] text-ink">{row.title}</span>
                <span className="truncate text-[11px] text-ink-muted">
                  {row.when ?? ""}
                  {row.messageCount != null
                    ? ` · ${copy.sessionPanel.messages.replace("{n}", String(row.messageCount))}`
                    : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
