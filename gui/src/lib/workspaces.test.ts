import { describe, expect, it } from "vitest";

import {
  WORKSPACE_MAX,
  addWorkspace,
  loadExpanded,
  loadWorkspaces,
  normalizePath,
  removeWorkspace,
  saveExpanded,
  saveWorkspaces,
  toggleExpanded,
  workspaceName,
} from "./workspaces";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe("normalizePath", () => {
  it("strips trailing slashes", () => {
    expect(normalizePath("/Users/mac/proj///")).toBe("/Users/mac/proj");
  });

  it("expands the home shorthand", () => {
    expect(normalizePath("~/dev/app", "/Users/mac")).toBe("/Users/mac/dev/app");
  });

  it("converts backslashes to slashes", () => {
    expect(normalizePath("C:\\work\\app")).toBe("C:/work/app");
  });

  it("trims and keeps the root", () => {
    expect(normalizePath("  /  ")).toBe("/");
  });
});

describe("registry", () => {
  it("does not add a duplicate", () => {
    const once = addWorkspace([], "/Users/mac/app");
    const twice = addWorkspace(once, "/Users/mac/app/");
    expect(twice).toHaveLength(1);
  });

  it("stops at the cap", () => {
    let list: string[] = [];
    for (let i = 0; i < WORKSPACE_MAX + 3; i += 1) list = addWorkspace(list, `/tmp/p${i}`);
    expect(list).toHaveLength(WORKSPACE_MAX);
  });

  it("removes by normalized path", () => {
    expect(removeWorkspace(["/a/b/", "/c"], "/a/b")).toEqual(["/c"]);
  });

  it("toggles expansion both ways", () => {
    expect(toggleExpanded([], "/a")).toEqual(["/a"]);
    expect(toggleExpanded(["/a"], "/a")).toEqual([]);
  });

  it("uses the last segment as the label", () => {
    expect(workspaceName("/Users/mac/proj/")).toBe("proj");
  });

  it("round-trips through storage and tolerates junk", () => {
    const storage = memoryStorage();
    saveWorkspaces(storage, ["/x/y"]);
    saveExpanded(storage, ["/x/y"]);
    expect(loadWorkspaces(storage)).toEqual(["/x/y"]);
    expect(loadExpanded(storage)).toEqual(["/x/y"]);

    const junk = { getItem: () => "not json", setItem: () => {} };
    expect(loadWorkspaces(junk)).toEqual([]);
  });
});
