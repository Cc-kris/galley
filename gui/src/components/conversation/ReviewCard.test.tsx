// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ReviewCard,
  type ReviewCardProps,
  type ReviewFindingView,
} from "@/components/conversation/ReviewCard";
import { groupFindings } from "@/lib/review-findings";
import { CopyProvider, copyForLanguage } from "@/lib/i18n";

const zh = copyForLanguage("zh-CN");

afterEach(cleanup);

const findings: ReviewFindingView[] = [
  { file: "src/a.rs", line: 12, severity: "error", message: "unhandled error" },
  { file: "src/a.rs", line: 40, severity: "warn", message: "unused import" },
  { file: "src/b.ts", severity: "info", message: "naming" },
];

function renderCard(props: Partial<ReviewCardProps> = {}) {
  const onOpenLocation = vi.fn();
  const onRerun = vi.fn();
  const onDismiss = vi.fn();
  const view = render(
    <CopyProvider language="zh-CN">
      <ReviewCard
        state="complete"
        findings={findings}
        onOpenLocation={onOpenLocation}
        onRerun={onRerun}
        onDismiss={onDismiss}
        {...props}
      />
    </CopyProvider>,
  );
  return { ...view, onOpenLocation, onRerun, onDismiss };
}

describe("ReviewCard", () => {
  it("shows the reviewing skeleton with no actions", () => {
    const { container, queryByRole } = renderCard({ state: "reviewing", findings: [] });
    expect(container.textContent).toContain(zh.review.reviewing);
    expect(container.querySelector("[data-review-card=\"reviewing\"]")).not.toBeNull();
    expect(queryByRole("button")).toBeNull();
  });

  it("renders the counts header and one group per file", () => {
    const { container } = renderCard();
    expect(container.textContent).toContain("审查完成 · 3 个问题 · 2 个文件");
    const files = [...container.querySelectorAll("[data-review-file]")].map((node) =>
      node.getAttribute("data-review-file"),
    );
    expect(files).toEqual(["src/a.rs", "src/b.ts"]);
    expect(container.querySelectorAll("[data-review-finding]")).toHaveLength(3);
  });

  it("jumps to a file and line from the line button, and offers none without a line", () => {
    const { container, onOpenLocation } = renderCard();
    const buttons = [...container.querySelectorAll("[data-review-finding] button")] as HTMLElement[];
    // Two findings out of three carry a line; the third renders no button.
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(onOpenLocation).toHaveBeenCalledWith("src/a.rs", 12);
  });

  it("says no issues were found when the list is empty", () => {
    const { container } = renderCard({ findings: [] });
    expect(container.textContent).toContain(zh.review.empty);
    expect(container.querySelectorAll("[data-review-file]")).toHaveLength(0);
  });

  it("falls back to the parse-failed copy and folds the raw payload away", () => {
    const { container } = renderCard({
      findings: [],
      parseFailed: true,
      rawText: '{"summary": "not json at all"',
    });
    expect(container.textContent).toContain(zh.review.parseFailed);
    expect(container.querySelector("[data-review-raw]")).toBeNull();

    const toggle = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(zh.review.showRaw),
    );
    expect(toggle).toBeDefined();
    fireEvent.click(toggle!);
    const raw = container.querySelector("[data-review-raw]");
    expect(raw?.textContent).toContain("not json at all");
  });

  it("renders the timeout state with a re-run button", () => {
    const { container, onRerun } = renderCard({ state: "timeout", findings: [] });
    expect(container.textContent).toContain(zh.review.timeout);
    fireEvent.click(
      [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes(zh.review.rerun),
      )!,
    );
    expect(onRerun).toHaveBeenCalledTimes(1);
  });

  it("collapses to one line once dismissed", () => {
    const { container, onDismiss } = renderCard({ state: "dismissed" });
    expect(container.querySelector("[data-review-card=\"dismissed\"]")).not.toBeNull();
    expect(container.textContent).toContain("3 个问题 · 已忽略");
    expect(container.querySelectorAll("[data-review-file]")).toHaveLength(0);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("paints severity with the existing text tokens", () => {
    const { container } = renderCard();
    const rows = [...container.querySelectorAll("[data-review-finding]")] as HTMLElement[];
    expect(rows[0].innerHTML).toContain("text-brand-strong");
    expect(rows[1].innerHTML).toContain("text-ink");
    expect(rows[2].innerHTML).toContain("text-ink-muted");
  });

  it("groups findings per file in first-seen order", () => {
    expect(groupFindings(findings).map((group) => group.file)).toEqual(["src/a.rs", "src/b.ts"]);
    expect(groupFindings([])).toEqual([]);
  });
});
