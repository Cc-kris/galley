import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChannelFailureBlock } from "./ChannelFailureBlock";

const base = {
  failure: "Invalid app secret (errcode 40001)",
  title: "连接失败",
  hint: "检查应用 Secret 后重试。",
  retryLabel: "重试",
  onRetry: () => {},
};

function text(node: React.ReactElement): string {
  return renderToStaticMarkup(node)
    .replace(/<[^>]+>/g, "\u0001")
    .replace(/&quot;/g, '"');
}

/**
 * TASK-020 acceptance #5: the degraded strip expands to exactly three
 * things — the failure in full, the hint, and retry.
 */
describe("ChannelFailureBlock", () => {
  it("collapsed: one row, the failure riding along in the header", () => {
    const out = text(<ChannelFailureBlock {...base} />);
    expect(out).toContain("连接失败");
    expect(out).toContain(base.failure);
    expect(out).not.toContain(base.hint);
    expect(out).not.toContain("重试");
  });

  it("expanded: three rows — failure, hint, retry", () => {
    const out = text(<ChannelFailureBlock {...base} defaultOpen />);
    const rows = [base.failure, base.hint, "重试"];
    let from = 0;
    for (const row of rows) {
      const at = out.indexOf(row, from);
      expect(at, `"${row}" after offset ${from}`).toBeGreaterThanOrEqual(0);
      from = at + row.length;
    }
    // The header drops its trailing copy when open, so the failure appears
    // once, inside the expanded body.
    expect(out.split(base.failure)).toHaveLength(2);
  });
});
