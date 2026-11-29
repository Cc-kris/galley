// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FileTree, TREE_PAGE, type TreeEntry } from "./FileTree";

afterEach(() => cleanup());

function entry(name: string, over: Partial<TreeEntry> = {}): TreeEntry {
  return { name, path: "/root/" + name, isDir: false, ...over };
}

describe("FileTree", () => {
  it("drops hidden entries and marks directories with a trailing slash", () => {
    const rows = [entry(".git", { isDir: true }), entry("src", { isDir: true }), entry("a.ts")];
    const { container } = render(
      <FileTree root="/root" expanded={["/root"]} onToggle={() => {}} childrenOf={() => rows} />,
    );
    const labels = [...container.querySelectorAll("[data-tree-row]")].map((n) => n.textContent);
    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain("src/");
    expect(screen.queryByText(".git/")).toBeNull();
  });

  it("renders at most TREE_PAGE rows and one summary line for the rest", () => {
    const rows = Array.from({ length: 250 }, (_, i) => entry("f" + i + ".ts"));
    const { container } = render(
      <FileTree root="/root" expanded={["/root"]} onToggle={() => {}} childrenOf={() => rows} />,
    );
    expect(container.querySelectorAll("[data-tree-row]")).toHaveLength(TREE_PAGE);
    expect(container.querySelector("[data-tree-more]")?.textContent).toContain("50");
  });

  it("asks the parent to toggle a directory and to open a file", () => {
    const onToggle = vi.fn();
    const onSelectFile = vi.fn();
    const rows = [entry("src", { isDir: true }), entry("a.ts")];
    render(
      <FileTree
        root="/root"
        expanded={[]}
        onToggle={onToggle}
        childrenOf={() => rows}
        onSelectFile={onSelectFile}
      />,
    );
    fireEvent.click(screen.getByText("src/"));
    expect(onToggle).toHaveBeenCalledWith("/root/src", true);
    fireEvent.click(screen.getByText("a.ts"));
    expect(onSelectFile).toHaveBeenCalledWith("/root/a.ts");
  });

  it("shows nothing for an unloaded directory", () => {
    const { container } = render(
      <FileTree root="/root" expanded={["/root"]} onToggle={() => {}} childrenOf={() => null} />,
    );
    expect(container.querySelectorAll("[data-tree-row]")).toHaveLength(0);
  });
});
