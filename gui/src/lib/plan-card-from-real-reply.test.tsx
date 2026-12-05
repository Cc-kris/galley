// @vitest-environment jsdom
//
// Regression test built from a *verbatim* session, not from a hand-made reply.
//
// Fixture: gui/src/test/fixtures/real-plan-run.json — the `messages` rows of
// session s-mxabw3sr-5irdnqrs from the v1.4 acceptance instance DB
// (2026-12-05). The user asked once to tidy the docs directory; the model
// wrote its ```ultraplan fence on the FIRST agent turn and then kept working
// for seven more turns, ending on a "I haven't touched anything yet" reply.
//
// Two bugs met on that shape:
//   1. use-volunteered-plan only looked at the newest turn → no plan seen.
//   2. UltraplanPanel scanned back only to `requestIndex`, which App set to
//      the plan's own index, so turn-0 history was never searched either.
// Both are fixed; this test pins the end result: the card opens by itself and
// lists exactly the tasks the model wrote.
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

import { UltraplanPanel } from "@/components/conversation/UltraplanPanel";
import { CopyProvider } from "@/lib/i18n";
import { useVolunteeredPlan } from "@/lib/use-volunteered-plan";
import { rowsToTurns } from "@/stores/messages/rowsToTurns";
import type { MessageRow } from "@/types/db";
import type { Turn } from "@/types/conversation";
import fixture from "@/test/fixtures/real-plan-run.json";

afterEach(() => vi.restoreAllMocks());

function realRows(): MessageRow[] {
  return (fixture.rows as unknown[]).map(
    (row) =>
      ({
        ...(row as Omit<MessageRow, "attachments">),
        attachments: [],
      }) as MessageRow,
  );
}

/** Mirrors App.tsx: the hook notices the volunteered plan and opens the card. */
function Harness({ turns }: { turns: Turn[] }) {
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState("");
  const [requestIndex, setRequestIndex] = useState(0);
  const [seed, setSeed] = useState(0);

  useVolunteeredPlan({
    turns,
    sessionId: fixture.sessionId,
    enabled: true,
    shouldOpen: (next) => !open && next !== goal,
    onPlan: (nextGoal, index) => {
      setGoal(nextGoal);
      setRequestIndex(index);
      setSeed((s) => s + 1);
      setOpen(true);
    },
  });

  if (!open) return <div data-testid="no-card" />;
  return (
    <UltraplanPanel
      key={seed}
      open={open}
      onOpenChange={setOpen}
      goal={goal}
      requestIndex={requestIndex}
      turns={turns}
      onExecute={() => {}}
    />
  );
}

describe("plan card from a real volunteered reply", () => {
  it("is shaped like the run that broke: plan on turn 1, seven turns after it", () => {
    const turns = rowsToTurns(realRows());
    expect(turns).toHaveLength(9);
    expect(turns[0].role).toBe("user");
    // The fence is on the first agent turn, the run ends on turn 8.
    expect(turns[1].role).toBe("agent");
    expect((turns[1] as { finalAnswer: string | null }).finalAnswer).toContain(
      "```ultraplan",
    );
    expect((turns[8] as { finalAnswer: string | null }).finalAnswer).not.toContain(
      "ultraplan",
    );
  });

  it("opens the card by itself and lists every task the model wrote", () => {
    const turns = rowsToTurns(realRows());

    render(
      <CopyProvider language="zh-CN">
        <Harness turns={turns} />
      </CopyProvider>,
    );

    expect(screen.queryByTestId("no-card")).toBeNull();
    const panel = document.querySelector("[data-ultraplan-panel]");
    expect(panel).not.toBeNull();

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(4);
    expect(screen.getByText("定位仓库并查看适用说明与 docs 文件布局")).toBeTruthy();
    expect(screen.getByText("执行链接检查并汇总结果")).toBeTruthy();
    // The goal is the user's own sentence, not the first task line.
    expect(panel?.textContent).toContain("把 2026 年的 devlog 按月份归类");
  });
});
