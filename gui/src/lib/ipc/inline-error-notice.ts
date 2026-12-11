/**
 * Parses user-visible backend error/status markers embedded in assistant
 * reply text (from llmcore.py / ga.py) into structured notices so
 * MarkdownView can render them as styled cards instead of raw debug text.
 *
 * Scope: ONLY user-visible markers that reach the conversation stream.
 * Internal `next_prompt` directives (e.g. `[ERROR] Incomplete response...`,
 * `[ERROR] Blank response...`, `[DANGER] Turn N...`) are intentionally
 * excluded.
 */

export type InlineErrorSeverity = "error" | "warning" | "info";

export type InlineErrorCode =
  | "UPSTREAM_DOWN"
  | "RATE_LIMITED"
  | "RETRY_AFTER_TOO_LONG"
  | "AUTH_FAILED"
  | "BAD_REQUEST"
  | "ACCOUNT_INVALID"
  | "UPSTREAM_REJECTED"
  | "STREAM_CUT"
  | "STREAM_CUT_PARTIAL"
  | "STREAM_NO_STOP"
  | "TRUNCATED_MAX_TOKENS"
  | "TRUNCATED_LENGTH"
  | "TRUNCATED_CONTENT_FILTER"
  | "TRUNCATED_PAUSE_TURN"
  | "TRUNCATED_OTHER"
  | "REFUSAL"
  | "TOOL_UNFINISHED"
  | "TOOL_ARGS_INVALID"
  | "TOOL_MARKUP_LEAK"
  | "TOOL_TEXT_FALLBACK"
  | "RETRY_SCHEDULED"
  | "EMPTY_RESPONSE"
  | "UPSTREAM_ERROR_AS_REPLY"
  | "PLAN_PREMATURE_DONE"
  | "HTTP_ERROR"
  | "REQUEST_FAILED";

export interface InlineErrorParams {
  statusCode?: number;
  retryAfter?: string;
  retryCap?: string;
  delaySec?: string;
  attempt?: string;
  maxAttempts?: string;
  reason?: string;
}

export interface InlineErrorNotice {
  code: InlineErrorCode;
  severity: InlineErrorSeverity;
  /** Verbatim backend message shown inside the card's detail line. */
  raw: string;
  params?: InlineErrorParams;
}

export type InlineContentSegment =
  | { kind: "markdown"; text: string }
  | { kind: "error"; notice: InlineErrorNotice };

const FAST_CANDIDATE_RE =
  /!!!Error:|\[!!!\s|\[Error[:\]]|\[Warn\]|\[Info\]|output truncated:/;

const FENCE_RE = /^\s*(`{3,}|~{3,})/;

const ACCOUNT_INVALID_RE =
  /API_KEY_DISABLED|QUOTA_EXHAUSTED|invalid api key|insufficient_quota|account_deactivated/i;

const HTTP_RETRY_AFTER_RE =
  /^!!!Error:\s*HTTP\s+(\d{3})\s*\(retry-after\s+([^\s)]+?)s\s*>\s*([^\s)]+?)s\s+cap\)/i;

const HTTP_STATUS_RE = /^!!!Error:\s*HTTP\s+(\d{3})\b/i;

const RETRY_SCHEDULED_RE =
  /^\[Info\]\s*上游错误，(\d+(?:\.\d+)?)s\s*后轮次级重试\s*\((\d+)\/(\d+)\)/;

const ACCOUNT_INVALID_GA_RE = /^\[Error\]\s*账号侧问题/;
const TOOL_MARKUP_LEAK_RE = /^\[Warn\]\s*上游标记泄漏\/工具调用未结构化/;
const TOOL_TEXT_FALLBACK_RE =
  /^\[Info\]\s*检测到正文中的文本形式\s+code_run/;
const EMPTY_RESPONSE_RE = /^\[Warn\]\s*LLM returned an empty response/i;
const UPSTREAM_ERROR_AS_REPLY_RE = /^\[Warn\]\s*上游返回错误而不是回复/;
const PLAN_PREMATURE_DONE_RE = /^\[Warn\]\s*Plan模式完成声明拦截/;

const STREAM_NO_STOP_RE = /^\[!!!\s*流异常中断，未收到完整响应\s*!!!\]$/;
const RESPONSE_TRUNCATED_MAX_RE =
  /^\[!!!\s*Response truncated:\s*max_tokens\s*!!!\]$/i;
const OUTPUT_TRUNCATED_BRACKET_RE =
  /^\[!!!\s*output truncated:\s*([^\]]+?)\s*(?:!!!)?\]$/i;
const OUTPUT_TRUNCATED_BARE_RE = /^output truncated:\s*(.+)$/i;
const CLAUDE_REFUSAL_RE = /^\[Error:\s*Claude refusal\]$/i;

const STREAM_INTERRUPTED_ZH_RE = /^\[!!!\s*流异常中断:\s*(.+?)\s*!!!\]$/;
const STREAM_INTERRUPTED_EN_RE = /^\[!!!\s*Stream interrupted:\s*(.+?)\]$/i;

const EMBEDDED_MARKER_RE =
  /(\[!!!\s*(?:流异常中断[^\]]*|Stream interrupted:[^\]]*|Response truncated:[^\]]*|output truncated:[^\]]*)\]|\[Error:\s*Claude refusal\]|!!!Error:\s*.+)$/;

const UPSTREAM_5XX_CODES = new Set([
  408,
  409,
  425,
  500,
  502,
  503,
  504,
  520,
  521,
  522,
  523,
  524,
  525,
  526,
  527,
  529,
]);

const BAD_REQUEST_CODES = new Set([400, 404, 422]);

function classifyTruncatedReason(
  reasonRaw: string,
  raw: string,
): InlineErrorNotice {
  const reason = reasonRaw.trim().toLowerCase();
  if (reason === "max_tokens") {
    return { code: "TRUNCATED_MAX_TOKENS", severity: "warning", raw };
  }
  if (reason === "length") {
    return { code: "TRUNCATED_LENGTH", severity: "warning", raw };
  }
  if (reason === "content_filter") {
    return { code: "TRUNCATED_CONTENT_FILTER", severity: "warning", raw };
  }
  if (reason === "pause_turn") {
    return { code: "TRUNCATED_PAUSE_TURN", severity: "info", raw };
  }
  if (reason === "refusal") {
    return { code: "REFUSAL", severity: "error", raw };
  }
  return {
    code: "TRUNCATED_OTHER",
    severity: "warning",
    raw,
    params: { reason: reasonRaw.trim() },
  };
}

function classifyInterruptedDetail(
  detail: string,
  raw: string,
): InlineErrorNotice {
  const d = detail.trim();
  if (/^Unfinished tool block$/i.test(d)) {
    return { code: "TOOL_UNFINISHED", severity: "warning", raw };
  }
  if (/^Incomplete tool arguments$/i.test(d)) {
    return { code: "TOOL_ARGS_INVALID", severity: "warning", raw };
  }
  const trunc = d.match(OUTPUT_TRUNCATED_BARE_RE);
  if (trunc) {
    return classifyTruncatedReason(trunc[1], raw);
  }
  return { code: "STREAM_CUT_PARTIAL", severity: "warning", raw };
}

/**
 * Classifies a single trimmed line into a structured InlineErrorNotice,
 * or returns null if the line is ordinary prose.
 */
export function matchInlineErrorLine(line: string): InlineErrorNotice | null {
  const raw = line.trim();
  if (!raw || !FAST_CANDIDATE_RE.test(raw)) return null;

  // 1. ga.py user-visible status/error lines
  const retryMatch = raw.match(RETRY_SCHEDULED_RE);
  if (retryMatch) {
    return {
      code: "RETRY_SCHEDULED",
      severity: "info",
      raw,
      params: {
        delaySec: retryMatch[1],
        attempt: retryMatch[2],
        maxAttempts: retryMatch[3],
      },
    };
  }
  if (ACCOUNT_INVALID_GA_RE.test(raw)) {
    return { code: "ACCOUNT_INVALID", severity: "error", raw };
  }
  if (TOOL_MARKUP_LEAK_RE.test(raw)) {
    return { code: "TOOL_MARKUP_LEAK", severity: "warning", raw };
  }
  if (TOOL_TEXT_FALLBACK_RE.test(raw)) {
    return { code: "TOOL_TEXT_FALLBACK", severity: "info", raw };
  }
  if (EMPTY_RESPONSE_RE.test(raw)) {
    return { code: "EMPTY_RESPONSE", severity: "warning", raw };
  }
  if (UPSTREAM_ERROR_AS_REPLY_RE.test(raw)) {
    return { code: "UPSTREAM_ERROR_AS_REPLY", severity: "warning", raw };
  }
  if (PLAN_PREMATURE_DONE_RE.test(raw)) {
    return { code: "PLAN_PREMATURE_DONE", severity: "info", raw };
  }

  // 2. Bracketed stream interruption / truncation / refusal markers
  if (STREAM_NO_STOP_RE.test(raw)) {
    return { code: "STREAM_NO_STOP", severity: "warning", raw };
  }
  if (RESPONSE_TRUNCATED_MAX_RE.test(raw)) {
    return { code: "TRUNCATED_MAX_TOKENS", severity: "warning", raw };
  }
  if (CLAUDE_REFUSAL_RE.test(raw)) {
    return { code: "REFUSAL", severity: "error", raw };
  }
  const truncBracket = raw.match(OUTPUT_TRUNCATED_BRACKET_RE);
  if (truncBracket) {
    return classifyTruncatedReason(truncBracket[1], raw);
  }
  const truncBare = raw.match(OUTPUT_TRUNCATED_BARE_RE);
  if (truncBare) {
    return classifyTruncatedReason(truncBare[1], raw);
  }
  const zhInt = raw.match(STREAM_INTERRUPTED_ZH_RE);
  if (zhInt) {
    return classifyInterruptedDetail(zhInt[1], raw);
  }
  const enInt = raw.match(STREAM_INTERRUPTED_EN_RE);
  if (enInt) {
    return classifyInterruptedDetail(enInt[1], raw);
  }

  // 3. `!!!Error: ...` markers from llmcore.py
  if (raw.startsWith("!!!Error:")) {
    const body = raw.slice("!!!Error:".length).trim();

    if (ACCOUNT_INVALID_RE.test(body)) {
      return { code: "ACCOUNT_INVALID", severity: "error", raw };
    }

    const retryAfterMatch = raw.match(HTTP_RETRY_AFTER_RE);
    if (retryAfterMatch) {
      return {
        code: "RETRY_AFTER_TOO_LONG",
        severity: "warning",
        raw,
        params: {
          statusCode: Number(retryAfterMatch[1]),
          retryAfter: retryAfterMatch[2],
          retryCap: retryAfterMatch[3],
        },
      };
    }

    const httpMatch = raw.match(HTTP_STATUS_RE);
    if (httpMatch) {
      const statusCode = Number(httpMatch[1]);
      if (statusCode === 429) {
        return {
          code: "RATE_LIMITED",
          severity: "warning",
          raw,
          params: { statusCode },
        };
      }
      if (statusCode === 401 || statusCode === 403) {
        return {
          code: "AUTH_FAILED",
          severity: "error",
          raw,
          params: { statusCode },
        };
      }
      if (BAD_REQUEST_CODES.has(statusCode)) {
        return {
          code: "BAD_REQUEST",
          severity: "error",
          raw,
          params: { statusCode },
        };
      }
      if (UPSTREAM_5XX_CODES.has(statusCode)) {
        return {
          code: "UPSTREAM_DOWN",
          severity: "error",
          raw,
          params: { statusCode },
        };
      }
      return {
        code: "HTTP_ERROR",
        severity: "error",
        raw,
        params: { statusCode },
      };
    }

    if (
      /Stream ended without a completion signal|Responses stream ended without response\.completed/i.test(
        body,
      )
    ) {
      return { code: "STREAM_CUT", severity: "warning", raw };
    }
    if (/^Unfinished tool block$/i.test(body)) {
      return { code: "TOOL_UNFINISHED", severity: "warning", raw };
    }
    if (/^Incomplete tool arguments$/i.test(body)) {
      return { code: "TOOL_ARGS_INVALID", severity: "warning", raw };
    }
    const truncBody = body.match(OUTPUT_TRUNCATED_BARE_RE);
    if (truncBody) {
      return classifyTruncatedReason(truncBody[1], raw);
    }
    if (/^SSE\s+/i.test(body)) {
      return { code: "UPSTREAM_REJECTED", severity: "warning", raw };
    }
    return { code: "REQUEST_FAILED", severity: "error", raw };
  }

  return null;
}

/**
 * Splits a markdown reply into alternating normal markdown chunks and
 * structured inline error notices. Content inside fenced code blocks
 * is never parsed as an error notice.
 */
export function splitInlineErrorSegments(
  source: string,
): InlineContentSegment[] {
  if (!source || !FAST_CANDIDATE_RE.test(source)) {
    return [{ kind: "markdown", text: source }];
  }

  const lines = source.split("\n");
  const segments: InlineContentSegment[] = [];
  let mdBuf: string[] = [];
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  const flushMd = () => {
    if (mdBuf.length === 0) return;
    const joined = mdBuf.join("\n");
    if (joined.trim().length > 0) {
      segments.push({ kind: "markdown", text: joined });
    }
    mdBuf = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const ch = marker[0];
      if (activeFenceChar === null) {
        activeFenceChar = ch;
        activeFenceLen = marker.length;
      } else if (ch === activeFenceChar && marker.length >= activeFenceLen) {
        // Closing fence must have no trailing non-whitespace characters.
        if (line.trim() === marker) {
          activeFenceChar = null;
          activeFenceLen = 0;
        }
      }
      mdBuf.push(line);
      continue;
    }

    if (activeFenceChar !== null) {
      mdBuf.push(line);
      continue;
    }

    const wholeMatch = matchInlineErrorLine(line);
    if (wholeMatch) {
      flushMd();
      segments.push({ kind: "error", notice: wholeMatch });
      continue;
    }

    // Handle markers appended directly onto the end of a partial prose line.
    const embedded = line.match(EMBEDDED_MARKER_RE);
    if (embedded && embedded.index !== undefined && embedded.index > 0) {
      const notice = matchInlineErrorLine(embedded[1]);
      if (notice) {
        const prefix = line.slice(0, embedded.index).trimEnd();
        if (prefix) mdBuf.push(prefix);
        flushMd();
        segments.push({ kind: "error", notice });
        continue;
      }
    }

    mdBuf.push(line);
  }

  flushMd();

  if (segments.length === 0) {
    return [{ kind: "markdown", text: source }];
  }
  return segments;
}
