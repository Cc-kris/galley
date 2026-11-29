/**
 * "Where did we stop?" — the smallest amount of structure the composer needs
 * to offer /continue without inventing a progress story of its own.
 *
 * Everything here is a pure function over plain data so the answer can be
 * tested without a session, and so nothing is ever written to the database:
 * the interruption only lives as message context for the next turn.
 */

export type ContinueRole = "user" | "assistant" | "system";

export interface ContinueMessage {
  id: string;
  role: ContinueRole;
  /** Tools that failed while this message was produced, in failure order. */
  toolFailures?: string[];
  /** The user pressed stop while this message was still being produced. */
  stopped?: boolean;
}

export interface ContinuePlanItem {
  text: string;
  status: "open" | "done";
}

export type ContinueReason = "plan-open" | "tool-error" | "user-stop";

export interface Interrupt {
  /** Index in `messages` of the point work stopped at. */
  at: number;
  reason: ContinueReason;
  /**
   * Raw, language-neutral source of the summary: a plan item's own text or
   * the failing tool's name. Callers format it with the copy they have.
   */
  source: string;
}

/** Plan text is capped so the bar stays one line on a narrow window. */
export const SUMMARY_MAX_CHARS = 40;

export function truncateSummary(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= SUMMARY_MAX_CHARS) return flat;
  return `${flat.slice(0, SUMMARY_MAX_CHARS - 1)}…`;
}

function lastIndexOfRole(messages: ContinueMessage[], role: ContinueRole): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === role) return i;
  }
  return -1;
}

/**
 * The interruption the session is sitting on, or null when there is nothing
 * honest to resume.
 *
 * Priority is user-stop > tool-error > plan-open: a deliberate stop is the
 * most accurate statement of where work ended, and an open plan can linger
 * long after the user moved on.
 */
export function detectInterrupt(
  messages: ContinueMessage[],
  plan?: ContinuePlanItem[] | null,
): Interrupt | null {
  // A single message is a fresh conversation, not an interrupted one.
  if (messages.length < 2) return null;

  const lastUser = lastIndexOfRole(messages, "user");

  if (lastUser >= 0) {
    const next = messages[lastUser + 1];
    if (next?.stopped) return { at: lastUser + 1, reason: "user-stop", source: "" };

    const lastAssistant = lastIndexOfRole(messages, "assistant");
    if (lastAssistant > lastUser) {
      const failures = messages[lastAssistant].toolFailures ?? [];
      if (failures.length > 0) {
        return {
          at: lastAssistant,
          reason: "tool-error",
          source: failures[failures.length - 1],
        };
      }
    }
  }

  const open = plan?.find((item) => item.status === "open");
  if (open) return { at: messages.length - 1, reason: "plan-open", source: open.text };

  return null;
}

/**
 * The hidden context block prepended to a /continue turn.
 *
 * Kept in English keys on purpose: the agent reads it, not the user, and a
 * fixed shape is easier to reason about than prose. Only the summary is
 * derived from real data — never a guess at what "step" we were on.
 */
export function buildContinueContext(interrupt: Interrupt, messages: ContinueMessage[]): string {
  const recent = messages
    .slice(-3)
    .map((message) => message.id)
    .join(", ");
  const summary = truncateSummary(interrupt.source);
  return [
    "[continue] the previous turn stopped before finishing",
    `reason: ${interrupt.reason}`,
    `at: ${messages[interrupt.at]?.id ?? "unknown"}`,
    `summary: ${summary || "-"}`,
    `recent: ${recent}`,
  ].join("\n");
}

export interface ContinueTracker {
  /** True the first time this interruption is continued, false afterwards. */
  claim(sessionKey: string, at: number): boolean;
  reset(): void;
}

/**
 * Remembers, in memory only, which interruption was already continued so a
 * second click cannot inject the same context twice. Deliberately not
 * persisted: a reload should be free to offer the resume again.
 */
export function createContinueTracker(): ContinueTracker {
  let injected: string | null = null;
  return {
    claim(sessionKey, at) {
      const key = `${sessionKey}#${at}`;
      if (injected === key) return false;
      injected = key;
      return true;
    },
    reset() {
      injected = null;
    },
  };
}

/** The copy this module needs; kept narrow so tests need no full AppCopy. */
export interface ContinueCopy {
  toolFailed: string;
  stopped: string;
}

/**
 * The one-line summary shown in the bar. For plan-open it is the plan item's
 * own words, capped; for the others it is a fixed sentence with the tool name
 * filled in — never a generated description of progress.
 */
export function describeInterrupt(copy: ContinueCopy, interrupt: Interrupt): string {
  switch (interrupt.reason) {
    case "tool-error":
      return copy.toolFailed.replace("{tool}", interrupt.source);
    case "user-stop":
      return copy.stopped;
    case "plan-open":
      return truncateSummary(interrupt.source);
  }
}
