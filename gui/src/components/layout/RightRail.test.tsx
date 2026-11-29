// @vitest-environment jsdom
import * as Tooltip from "@radix-ui/react-tooltip";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { RightRailView } from "./RightRail";
import type { RightRailTab } from "@/lib/right-rail-prefs";

// vitest runs without `globals`, so RTL's auto-cleanup is not registered.
afterEach(cleanup);

function Harness({ narrow = false, locked = false, initialOpen = true }: { narrow?: boolean; locked?: boolean; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [tab, setTab] = useState<RightRailTab>("cost");
  const [width, setWidth] = useState(360);
  return (
    <Tooltip.Provider>
    <RightRailView
      open={open}
      width={width}
      tab={tab}
      narrow={narrow}
      locked={locked}
      onToggle={setOpen}
      onTabChange={setTab}
      onWidthChange={setWidth}
      panels={{ cost: <div>cost-panel</div>, workspace: <div>workspace-panel</div>, task: <div>task-panel</div>, session: <div>session-panel</div> }}
    />
    </Tooltip.Provider>
  );
}

describe("RightRailView", () => {
  it("renders all four section tabs", () => {
    render(<Harness />);
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    for (const label of ["成本", "工作区", "任务", "会话"]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }
  });

  it("moves aria-selected with clicks (exactly one selected)", () => {
    render(<Harness />);
    for (const label of ["工作区", "任务", "会话", "成本"]) {
      fireEvent.click(screen.getByRole("tab", { name: label }));
      const selected = screen.getAllByRole("tab").filter((t) => t.getAttribute("aria-selected") === "true");
      expect(selected).toHaveLength(1);
      expect(selected[0].textContent).toBe(label);
    }
  });

  it("uses roving tabindex — only the active tab is reachable", () => {
    render(<Harness />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.filter((t) => t.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(tabs.filter((t) => t.getAttribute("tabindex") === "-1")).toHaveLength(3);
  });

  it("collapses to an expand button and expands again", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector("[data-rail-collapse]")).toBeTruthy();
    fireEvent.click(container.querySelector("[data-rail-collapse]")!);
    expect(container.querySelector("[data-right-rail]")).toBeNull();
    const expand = container.querySelector("[data-rail-expand]");
    expect(expand).toBeTruthy();
    fireEvent.click(expand!);
    expect(container.querySelector("[data-right-rail]")).toBeTruthy();
  });

  it("renders a drawer backdrop on narrow containers", () => {
    const { container } = render(<Harness narrow />);
    expect(container.querySelector("[data-rail-backdrop]")).toBeTruthy();
    fireEvent.click(container.querySelector("[data-rail-backdrop]")!);
    expect(container.querySelector("[data-right-rail]")).toBeNull();
  });

  it("disables the expand button when the window is too narrow", () => {
    const { container } = render(<Harness initialOpen={false} locked />);
    const expand = container.querySelector("[data-rail-expand]") as HTMLButtonElement;
    expect(expand.disabled).toBe(true);
  });
});
