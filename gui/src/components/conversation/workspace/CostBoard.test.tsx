import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CostBoardView } from "./CostBoard";
import {
  buildCostSummaryArgs,
  EMPTY_SUMMARY,
  rangeWindow,
  type CostSummary,
} from "@/lib/cost-format";

// No CopyProvider under test: useCopy falls back to the zh copy.

const SUMMARY: CostSummary = {
  buckets: [
    { key: "claude-sonnet-4-5", tokens: 12_000, costMicros: 3_600, sessions: 2, unpricedRounds: 0 },
    { key: "gpt-9-mini", tokens: 4_000, costMicros: 0, sessions: 1, unpricedRounds: 3 },
  ],
  total: { tokens: 16_000, costMicros: 3_600, sessions: 3, unpricedRounds: 3 },
};

function renderView(over: Partial<Parameters<typeof CostBoardView>[0]> = {}): string {
  return renderToStaticMarkup(
    <CostBoardView
      groupBy="model"
      range="7d"
      summary={SUMMARY}
      error={null}
      loading={false}
      onGroupByChange={() => {}}
      onRangeChange={() => {}}
      onExport={() => {}}
      exporting={false}
      exportResult={null}
      {...over}
    />,
  );
}

describe("CostBoardView", () => {
  it("renders the totals strip and one row per bucket", () => {
    const html = renderView();
    expect(html).toContain("总成本");
    expect(html).toContain("$0.0036");
    expect(html).toContain("16,000");
    expect(html).toContain("claude-sonnet-4-5");
    expect(html).toContain("gpt-9-mini");
    // the unpriced bucket is flagged
    expect(html).toContain("?3");
  });

  it("shows the empty state when the window has no usage", () => {
    const html = renderView({ summary: EMPTY_SUMMARY });
    expect(html).toContain("这段时间还没有用量记录。");
    expect(html).not.toContain("cost-buckets");
  });

  it("shows the error branch instead of rows", () => {
    const html = renderView({ summary: EMPTY_SUMMARY, error: "COST_RANGE_INVALID" });
    expect(html).toContain("用量数据加载失败。");
    expect(html).toContain("COST_RANGE_INVALID");
  });

  it("renders no inline style attributes", () => {
    expect(renderView()).not.toContain("style=");
  });
});

describe("buildCostSummaryArgs", () => {
  const now = new Date(2026, 2, 15, 10, 30); // 2026-03-15, local time

  it("turns the dimension switch into the query payload", () => {
    expect(buildCostSummaryArgs("project", "7d", now)).toEqual({
      groupBy: "project",
      from: "2026-03-09",
      to: "2026-03-15",
    });
  });

  it("covers each range window inclusively", () => {
    expect(rangeWindow("today", now)).toEqual({ from: "2026-03-15", to: "2026-03-15" });
    expect(rangeWindow("30d", now)).toEqual({ from: "2026-02-14", to: "2026-03-15" });
  });

  it("crosses a month boundary without drifting", () => {
    const firstOfMarch = new Date(2026, 2, 1);
    expect(rangeWindow("7d", firstOfMarch)).toEqual({ from: "2026-02-23", to: "2026-03-01" });
  });
});
