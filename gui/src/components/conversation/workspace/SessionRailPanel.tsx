import { useCallback } from "react";

import { SessionPanel, type SessionRow } from "@/components/conversation/workspace/SessionPanel";
import { useSessionsStore } from "@/stores/sessions";

/**
 * TASK-008 — thin container: the session slice owns the list and the swap
 * action, the panel stays a pure view. Kept here (not in MainView) so the
 * chat screen never subscribes to the whole session list.
 */
export function SessionRailPanel() {
  const sessions = useSessionsStore((s) => s.sessions);
  const activeId = useSessionsStore((s) => s.activeSessionId);
  const activate = useSessionsStore((s) => s.activateSession);

  const rows: SessionRow[] = sessions.map((session) => ({
    id: session.id,
    title: session.title || session.id.slice(0, 8),
    messageCount: session.turnCount,
  }));

  const onSelect = useCallback(
    (id: string) => {
      if (id !== activeId) void activate(id);
    },
    [activate, activeId],
  );

  return <SessionPanel sessions={rows} activeId={activeId} onSelect={onSelect} />;
}
