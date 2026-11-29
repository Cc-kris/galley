// @vitest-environment jsdom
import * as Tooltip from "@radix-ui/react-tooltip";
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { copyForLanguage } from "@/lib/i18n";
import { WORKSPACE_MAX, saveWorkspaces, type WorkspaceStorage } from "@/lib/workspaces";
import { WorkspacePanel } from "./WorkspacePanel";

const copy = copyForLanguage("zh-CN");

function render(ui: React.ReactElement) {
  return rtlRender(<Tooltip.Provider>{ui}</Tooltip.Provider>);
}

afterEach(() => cleanup());

function memory(): WorkspaceStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("WorkspacePanel", () => {
  it("shows the empty line before any folder is registered", () => {
    const { container } = render(<WorkspacePanel storage={memory()} />);
    expect(container.textContent).toContain(copy.workspace.empty);
    expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(0);
  });

  it("adds a picked folder and persists it", async () => {
    const storage = memory();
    const { container } = render(
      <WorkspacePanel storage={storage} pickFolder={async () => "/Users/mac/proj/"} />,
    );
    fireEvent.click(container.querySelector("[data-add-folder]") as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(1));
    expect(storage.data.get("rightRail.workspaces")).toContain("/Users/mac/proj");
  });

  it("ignores a folder that is already registered", async () => {
    const storage = memory();
    const { container } = render(
      <WorkspacePanel storage={storage} pickFolder={async () => "/Users/mac/proj"} />,
    );
    fireEvent.click(container.querySelector("[data-add-folder]") as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(1));
    fireEvent.click(container.querySelector("[data-add-folder]") as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(1));
  });

  it("disables adding at the cap", () => {
    const storage = memory();
    const many = Array.from({ length: WORKSPACE_MAX }, (_, i) => "/p/" + i);
    saveWorkspaces(storage, many);
    const { container } = render(<WorkspacePanel storage={storage} pickFolder={async () => "/x"} />);
    expect((container.querySelector("[data-add-folder]") as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(WORKSPACE_MAX);
  });

  it("removes a folder from the list and the store", () => {
    const storage = memory();
    saveWorkspaces(storage, ["/Users/mac/one"]);
    const { container } = render(<WorkspacePanel storage={storage} />);
    fireEvent.click(screen.getByLabelText(copy.workspace.remove));
    expect(container.querySelectorAll("[data-workspace-item]")).toHaveLength(0);
    expect(storage.data.get("rightRail.workspaces")).toBe("[]");
  });
});
