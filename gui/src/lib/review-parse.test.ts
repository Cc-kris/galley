import { describe, expect, it } from "vitest";

import { parseReviewPayload } from "@/lib/review-parse";

describe("parseReviewPayload", () => {
  it("reads a bare array and defaults a missing severity to warn", () => {
    const { findings, parseFailed } = parseReviewPayload(
      '[{"file":"src/a.rs","line":12,"message":"boom"},{"file":"src/b.rs","message":"careful"}]',
    );
    expect(parseFailed).toBe(false);
    expect(findings).toEqual([
      { file: "src/a.rs", line: 12, severity: "warn", message: "boom" },
      { file: "src/b.rs", line: null, severity: "warn", message: "careful" },
    ]);
  });

  it("reads the { findings } envelope and a fenced payload", () => {
    const raw = '```json\n{"findings":[{"file":"a.ts","line":"7","severity":"error","message":"x"}]}\n```';
    const { findings, parseFailed } = parseReviewPayload(raw);
    expect(parseFailed).toBe(false);
    expect(findings[0]).toEqual({ file: "a.ts", line: 7, severity: "error", message: "x" });
  });

  it("accepts an empty list as a clean review", () => {
    expect(parseReviewPayload("[]")).toEqual({ findings: [], parseFailed: false });
    expect(parseReviewPayload('{"findings":[]}')).toEqual({ findings: [], parseFailed: false });
  });

  it("reports a parse failure for prose, an empty body, or a malformed entry", () => {
    expect(parseReviewPayload("Looks good to me!").parseFailed).toBe(true);
    expect(parseReviewPayload("   ").parseFailed).toBe(true);
    expect(parseReviewPayload('{"summary":"ok"}').parseFailed).toBe(true);
    expect(parseReviewPayload('[{"line":3,"message":"no file"}]').parseFailed).toBe(true);
  });
});
