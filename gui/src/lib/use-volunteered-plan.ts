import { useEffect, useRef } from "react";

import { parseVolunteeredPlan } from "@/lib/ultraplan";
import type { Turn } from "@/types/conversation";

/**
 * Notices a plan the model volunteered on its own, and hands it to the card.
 *
 * Why this exists: Sirius used to guess, from the shape of the user's
 * sentence, whether a request was "big enough" to plan first. That guess was
 * a bag of regexes — a proxy for a judgement the model is simply better at.
 * Now the model decides, and says so the only way the GUI can trust: a
 * fenced ```ultraplan block in its reply. This hook is the receiving end.
 *
 * Deliberately narrow:
 *   - only the plan inside the newest request's window counts — from the
 *     last user turn forward, first fence wins (a model that plans and then
 *     keeps working puts the fence at the top of the run, not at its end);
 *   - only the last settled agent turn per position counts (no history
 *     replay, and no reacting to a half-streamed reply whose block is still
 *     being written);
 *   - only the `ultraplan` fence counts, not a bullet list in prose;
 *   - each turn fires once, keyed by session + message id, so re-renders,
 *     tab switches, and reopening a session never re-open an old plan.
 *
 * Exceptions are the caller's to make. A plan the user explicitly asked for
 * arrives through the same fence, so `shouldOpen` returns false while a card
 * is already showing that goal — otherwise the card would restart mid-tick
 * and lose the user's checkmarks.
 */
export function useVolunteeredPlan({
  turns,
  sessionId,
  enabled,
  shouldOpen,
  onPlan,
}: {
  turns: Turn[];
  sessionId: string | null;
  /** The user's Settings › General › 自动计划 switch. Off means off. */
  enabled: boolean;
  /** False when a card is already open for this goal. */
  shouldOpen: (goal: string) => boolean;
  /** `index` is where the plan turn sits, so history before it is ignored. */
  onPlan: (goal: string, index: number) => void;
}) {
  const seen = useRef(new Set<string>());
  // The callbacks change identity every render; keeping them in a ref means
  // the effect below depends only on the transcript, which is what actually
  // decides whether something new happened.
  const latest = useRef({ shouldOpen, onPlan });
  useEffect(() => {
    latest.current = { shouldOpen, onPlan };
  });

  useEffect(() => {
    if (!enabled) return;
    if (turns.length === 0) return;

    // Which request are we answering? A plan, when one is volunteered, is the
    // FIRST agent turn after it — not the last turn of the run. A model that
    // plans and then keeps working puts its fence at the top and finishes
    // several turns later (real session: fence on turn 1, run ended on turn
    // 8), so scanning only the newest turn never saw a plan at all.
    let requestAt = -1;
    let goal = "";
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const candidate = turns[i];
      if (candidate.role === "user") {
        requestAt = i;
        goal = candidate.content.trim();
        break;
      }
    }
    if (requestAt < 0) return;

    for (let index = requestAt + 1; index < turns.length; index += 1) {
      const turn = turns[index];
      // An unfinished reply can be missing its closing fence: requiring
      // `finalAnswer` keeps a half-written plan from being parsed as a whole
      // one, and keeps the card from opening before the model is done.
      if (turn.role !== "agent" || !turn.finalAnswer) continue;
      const tasks = parseVolunteeredPlan(turn.finalAnswer);
      if (tasks.length === 0) continue;

      // Before the turn is persisted there is no message id yet; the index is
      // then the best identity we have, and the key is scoped by session so a
      // different conversation's turn 3 is a different event.
      const key = `${sessionId ?? "none"}:${turn.messageId ?? `at-${index}`}`;
      if (seen.current.has(key)) continue;

      const resolved = goal || tasks[0].replace(/^完成[:：]\s*/, "");
      if (!latest.current.shouldOpen(resolved)) {
        // Not our plan to show (a card is already there) — but mark it, so a
        // later re-render cannot come back and steal the card.
        seen.current.add(key);
        continue;
      }

      seen.current.add(key);
      latest.current.onPlan(resolved, index);
      return;
    }
  }, [enabled, sessionId, turns]);
}
