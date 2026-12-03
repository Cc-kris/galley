// @vitest-environment jsdom
import * as Tooltip from "@radix-ui/react-tooltip";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CostPanel, CostPanelView, type SessionCost } from "./CostPanel";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function cost(over: Partial<SessionCost> = {}): SessionCost {
  return {
    sessionId: "s1",
    totalTokens: 123_400,
    totalCostMicros: 12_345,
    unpricedRounds: 0,
    rounds: 3,
    byModel: [
      { modelId: "claude-opus-4", tokens: 100_000, costMicros: 10_000, rounds: 2 },
      { modelId: "gpt-5", tokens: 23_400, costMicros: 2_345, rounds: 1 },
    ],
    ...over,
  };
}

describe("CostPanelView", () => {
  it("renders the two summary figures and the by-model rows", () => {
    const { container } = render(<CostPanelView status="ready" cost={cost()} />);
    expect(screen.getByText("总成本")).toBeTruthy();
    expect(screen.getByText("总 token")).toBeTruthy();
    expect(screen.getByText("$0.0123")).toBeTruthy();
    expect(screen.getByText("123,400")).toBeTruthy();
    expect(container.querySelectorAll("[data-model-row]")).toHaveLength(2);
  });

  it("shows the empty copy when there is no record", () => {
    render(<CostPanelView status="empty" cost={null} />);
    expect(screen.getByText("这个会话还没有成本记录。")).toBeTruthy();
  });

  it("shows the error branch with a retry button", () => {
    const onRetry = vi.fn();
    render(<CostPanelView status="error" error="boom" onRetry={onRetry} />);
    expect(screen.getByText("成本加载失败。")).toBeTruthy();
    fireEvent.click(screen.getByText("重试"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows the unpriced hint only when rounds are missing prices", () => {
    const wrap = (node: React.ReactElement) => render(<Tooltip.Provider>{node}</Tooltip.Provider>);
    wrap(<CostPanelView status="ready" cost={cost()} />);
    expect(document.querySelector("[data-cost-unpriced]")).toBeNull();
    cleanup();
    const { container } = wrap(<CostPanelView status="ready" cost={cost({ unpricedRounds: 2 })} />);
    expect(container.querySelector("[data-cost-unpriced]")).toBeTruthy();
    expect(screen.getByText("2 轮缺价")).toBeTruthy();
  });

  it("collapses more than five models into a remainder line", () => {
    const many = cost({
      byModel: Array.from({ length: 7 }, (_, i) => ({
        modelId: `m${i}`,
        tokens: 10,
        costMicros: 100 - i,
        rounds: 1,
      })),
    });
    const { container } = render(<CostPanelView status="ready" cost={many} />);
    expect(container.querySelectorAll("[data-model-row]")).toHaveLength(5);
    expect(screen.getByText("还有 2 个模型")).toBeTruthy();
  });

  it("keeps four decimals for large amounts", () => {
    render(<CostPanelView status="ready" cost={cost({ totalCostMicros: 2_500_000_000, byModel: [] })} />);
    expect(screen.getByText("$2500.0000")).toBeTruthy();
  });
});

describe("CostPanel", () => {
  it("drops a slow response that belongs to the previous session", async () => {
    vi.useFakeTimers();
    let releaseFirst: ((c: SessionCost | null) => void) | null = null;
    const fetcher = vi.fn((sessionId: string) =>
      sessionId === "old"
        ? new Promise<SessionCost | null>((resolve) => {
            releaseFirst = resolve;
          })
        : Promise.resolve(cost({ sessionId: "new", totalCostMicros: 999_999, totalTokens: 1 })),
    );

    const { rerender } = render(<CostPanel sessionId="old" messageCount={1} fetcher={fetcher} />);
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    rerender(<CostPanel sessionId="new" messageCount={1} fetcher={fetcher} />);
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByText("$1.0000")).toBeTruthy();

    // The stale session finally answers; it must not replace the new numbers.
    await act(async () => {
      releaseFirst?.(cost({ sessionId: "old", totalCostMicros: 1 }));
    });
    expect(screen.getByText("$1.0000")).toBeTruthy();
    expect(screen.queryByText("$0.000001")).toBeNull();
  });

  it("coalesces message-count changes inside the settle window into one call", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(() => Promise.resolve(cost()));
    const { rerender } = render(
      <CostPanel sessionId="s1" messageCount={1} fetcher={fetcher} debounceMs={800} />,
    );
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);

    for (const count of [2, 3, 4, 5]) {
      rerender(<CostPanel sessionId="s1" messageCount={count} fetcher={fetcher} debounceMs={800} />);
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("renders 「查看汇总」 only when a target is wired, and calls it on click", () => {
    // Regression for the v1.4 E2E finding: MainView never passed onViewSummary, so
    // the link was permanently absent and the rail-to-board route dead-ended.
    const { unmount } = render(<CostPanelView status="ready" cost={cost()} />);
    expect(screen.queryByText("查看汇总")).toBeNull();
    unmount();

    const onViewSummary = vi.fn();
    render(<CostPanelView status="ready" cost={cost()} onViewSummary={onViewSummary} />);
    fireEvent.click(screen.getByText("查看汇总"));
    expect(onViewSummary).toHaveBeenCalledTimes(1);
  });

  it("renders the empty state when the command answers null", async () => {
    vi.useFakeTimers();
    render(<CostPanel sessionId="gone" messageCount={0} fetcher={() => Promise.resolve(null)} />);
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByText("这个会话还没有成本记录。")).toBeTruthy();
  });
});
