import type { ReviewFindingView, ReviewSeverity } from "@/components/conversation/ReviewCard";

/**
 * Turns the agent's `/review` payload into card data.
 *
 * The agent is asked for a JSON array (or `{ findings: [...] }`) of
 * `{ file, line?, severity?, message }`. Anything that does not fit is *not*
 * silently dropped into a half-filled card: `parseFailed` is set so the card
 * can show the raw text instead of pretending the review was clean.
 */

const SEVERITIES: ReviewSeverity[] = ["error", "warn", "info"];

function asSeverity(value: unknown): ReviewSeverity {
  return SEVERITIES.includes(value as ReviewSeverity) ? (value as ReviewSeverity) : "warn";
}

function asLine(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
  }
  return null;
}

export interface ParsedReview {
  findings: ReviewFindingView[];
  parseFailed: boolean;
}

export function parseReviewPayload(raw: string): ParsedReview {
  const text = raw.trim();
  if (text === "") return { findings: [], parseFailed: true };

  // Models like to wrap JSON in a fence even when told not to.
  const unfenced = text.startsWith("```")
    ? text.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "")
    : text;

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return { findings: [], parseFailed: true };
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { findings?: unknown }).findings)
      ? ((parsed as { findings: unknown[] }).findings)
      : null;
  if (list === null) return { findings: [], parseFailed: true };

  const findings: ReviewFindingView[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const file = typeof row.file === "string" ? row.file.trim() : "";
    const message = typeof row.message === "string" ? row.message.trim() : "";
    if (file === "" || message === "") {
      // A finding we cannot place is a parse failure, not a clean review.
      return { findings: [], parseFailed: true };
    }
    findings.push({
      file,
      line: asLine(row.line),
      severity: asSeverity(row.severity),
      message,
    });
  }

  return { findings, parseFailed: false };
}
