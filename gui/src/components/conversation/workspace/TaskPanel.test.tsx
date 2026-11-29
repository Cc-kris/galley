// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { copyForLanguage } from "@/lib/i18n";
import { TaskPanel, type PlanItem } from "./TaskPanel";

const copy = copyForLanguage("zh-CN");

afterEach(() => cleanup());

describe("TaskPanel", () => {
  it("shows the empty line when the session has no plan", () => {
    const { container } = render(<TaskPanel />);
    expect(container.textContent).toContain(copy.taskPanel.empty);
  });

  it("renders one row per plan item with its status label", () => {
    const items: PlanItem[] = [
      { id: "1", text: "写卡片", status: "done" },
      { id: "2", text: "跑测试", status: "running" },
    ];
    const { container } = render(<TaskPanel items={items} />);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("写卡片")).toBeTruthy();
    expect(screen.getByLabelText("进行中")).toBeTruthy();
  });
});
