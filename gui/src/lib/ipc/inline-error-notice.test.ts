import { describe, expect, it } from "vitest";

import {
  matchInlineErrorLine,
  splitInlineErrorSegments,
} from "./inline-error-notice";

describe("matchInlineErrorLine", () => {
  it("classifies HTTP status and retry-after errors", () => {
    expect(matchInlineErrorLine("!!!Error: HTTP 503: upstream down")).toEqual({
      code: "UPSTREAM_DOWN",
      severity: "error",
      raw: "!!!Error: HTTP 503: upstream down",
      params: { statusCode: 503 },
    });
    expect(matchInlineErrorLine("!!!Error: HTTP 429: too many")).toMatchObject({
      code: "RATE_LIMITED",
      severity: "warning",
      params: { statusCode: 429 },
    });
    expect(matchInlineErrorLine("!!!Error: HTTP 401: bad token")).toMatchObject({
      code: "AUTH_FAILED",
      severity: "error",
      params: { statusCode: 401 },
    });
    expect(matchInlineErrorLine("!!!Error: HTTP 404: no model")).toMatchObject({
      code: "BAD_REQUEST",
      severity: "error",
      params: { statusCode: 404 },
    });
    expect(
      matchInlineErrorLine(
        "!!!Error: HTTP 503 (retry-after 120s > 60s cap): overloaded",
      ),
    ).toMatchObject({
      code: "RETRY_AFTER_TOO_LONG",
      severity: "warning",
      params: { statusCode: 503, retryAfter: "120", retryCap: "60" },
    });
  });

  it("classifies account / quota exhaustion errors before HTTP status", () => {
    expect(
      matchInlineErrorLine("!!!Error: HTTP 403: QUOTA_EXHAUSTED for account"),
    ).toMatchObject({
      code: "ACCOUNT_INVALID",
      severity: "error",
    });
    expect(
      matchInlineErrorLine(
        "[Error] 账号侧问题（密钥被禁用 / 额度耗尽），重试无法自愈",
      ),
    ).toMatchObject({
      code: "ACCOUNT_INVALID",
      severity: "error",
    });
  });

  it("classifies stream interruption, truncation, refusal and tool errors", () => {
    expect(
      matchInlineErrorLine("!!!Error: Stream ended without a completion signal"),
    ).toMatchObject({ code: "STREAM_CUT", severity: "warning" });
    expect(
      matchInlineErrorLine("[!!! 流异常中断: connection reset !!!]"),
    ).toMatchObject({ code: "STREAM_CUT_PARTIAL", severity: "warning" });
    expect(
      matchInlineErrorLine("[!!! 流异常中断，未收到完整响应 !!!]"),
    ).toMatchObject({ code: "STREAM_NO_STOP", severity: "warning" });
    expect(
      matchInlineErrorLine("[!!! Response truncated: max_tokens !!!]"),
    ).toMatchObject({ code: "TRUNCATED_MAX_TOKENS", severity: "warning" });
    expect(
      matchInlineErrorLine("[!!! output truncated: content_filter]"),
    ).toMatchObject({ code: "TRUNCATED_CONTENT_FILTER", severity: "warning" });
    expect(matchInlineErrorLine("[Error: Claude refusal]")).toMatchObject({
      code: "REFUSAL",
      severity: "error",
    });
    expect(
      matchInlineErrorLine("[!!! Stream interrupted: Unfinished tool block]"),
    ).toMatchObject({ code: "TOOL_UNFINISHED", severity: "warning" });
    expect(
      matchInlineErrorLine("[!!! Stream interrupted: Incomplete tool arguments]"),
    ).toMatchObject({ code: "TOOL_ARGS_INVALID", severity: "warning" });
  });

  it("classifies ga.py user-visible status lines", () => {
    expect(
      matchInlineErrorLine("[Info] 上游错误，10s 后轮次级重试 (1/6)..."),
    ).toMatchObject({
      code: "RETRY_SCHEDULED",
      severity: "info",
      params: { delaySec: "10", attempt: "1", maxAttempts: "6" },
    });
    expect(
      matchInlineErrorLine("[Warn] LLM returned an empty response. Retrying..."),
    ).toMatchObject({ code: "EMPTY_RESPONSE", severity: "warning" });
    expect(
      matchInlineErrorLine("[Warn] 上游标记泄漏/工具调用未结构化，重新发起。"),
    ).toMatchObject({ code: "TOOL_MARKUP_LEAK", severity: "warning" });
    expect(
      matchInlineErrorLine("[Warn] Plan模式完成声明拦截。"),
    ).toMatchObject({ code: "PLAN_PREMATURE_DONE", severity: "info" });
  });

  it("ignores internal next_prompt directives that users never see", () => {
    expect(
      matchInlineErrorLine("[ERROR] Incomplete response. Regenerate and tooluse."),
    ).toBeNull();
    expect(
      matchInlineErrorLine("[ERROR] Blank response, regenerate and tooluse"),
    ).toBeNull();
    expect(
      matchInlineErrorLine("[DANGER] Turn 13. Must call ask_user."),
    ).toBeNull();
    expect(matchInlineErrorLine("Normal markdown paragraph")).toBeNull();
  });
});

describe("splitInlineErrorSegments", () => {
  it("splits prose and embedded trailing markers while skipping code fences", () => {
    const md = [
      "前文说明",
      "```txt",
      "!!!Error: HTTP 503: inside code block",
      "```",
      "回答到一半[!!! 流异常中断: EOF !!!]",
    ].join("\n");
    const segments = splitInlineErrorSegments(md);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({
      kind: "markdown",
      text: "前文说明\n```txt\n!!!Error: HTTP 503: inside code block\n```\n回答到一半",
    });
    expect(segments[1]).toEqual({
      kind: "error",
      notice: {
        code: "STREAM_CUT_PARTIAL",
        severity: "warning",
        raw: "[!!! 流异常中断: EOF !!!]",
      },
    });
  });
});
