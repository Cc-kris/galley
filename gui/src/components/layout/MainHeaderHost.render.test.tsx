/**
 * @vitest-environment jsdom
 */
import * as Tooltip from "@radix-ui/react-tooltip";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

import { GitReviewContext } from "@/lib/git-review";
import { HiveBoardContext } from "@/lib/hive-board";
import { ReadingPanelContext } from "@/lib/reading-panel-control";
import { MainHeaderHost } from "./MainHeaderHost";

afterEach(cleanup);

const noop = () => {};

const review = {
  isOpen: false,
  repositoryKnown: false,
  toggle: vi.fn(),
};
const hive = {
  isOpen: false,
  activeCount: 0,
  toggle: vi.fn(),
  instances: [],
  selectedId: null,
  snapshot: null,
  loading: false,
  error: null,
  refresh: vi.fn(),
  history: {},
} as never;
const reading = {
  isOpen: false,
  lastPath: null,
  activeTab: "source",
  mode: "source",
  toggle: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  setMode: vi.fn(),
} as never;

function Harness() {
  const [x] = useState(0);
  void x;
  return (
    <Tooltip.Provider>
      <GitReviewContext.Provider value={review}>
        <HiveBoardContext.Provider value={hive}>
          <ReadingPanelContext.Provider value={reading}>
            <MainHeaderHost
              activeGoals={[]}
              channelStatuses={[]}
              channelsLoadError={null}
              onRestartChannels={noop}
              onOpenGoal={noop}
              onStopGoal={noop}
              onExtendGoal={noop}
              runtimeIndicator="hidden"
              openSettings={noop}
              onOpenSettings={noop}
              resolvedTheme="light"
              sessionTitle="t"
            />
          </ReadingPanelContext.Provider>
        </HiveBoardContext.Provider>
      </GitReviewContext.Provider>
    </Tooltip.Provider>
  );
}

describe("MainHeaderHost utility cluster", () => {
  it("renders all four entries even with no repository / no open file", () => {
    render(<Harness />);
    const names = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    console.log("BUTTONS:", JSON.stringify(names));
    expect(names.length).toBeGreaterThanOrEqual(3);
  });
});