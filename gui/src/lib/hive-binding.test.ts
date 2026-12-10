import { describe, expect, it } from "vitest";

import {
  bindInstance,
  countRunningBound,
  pickBoundInstance,
  readBindings,
  type BindingStorage,
  type HiveBindings,
} from "@/lib/hive-binding";

function memoryStorage(seed?: string): BindingStorage & { raw(): string } {
  let value: string | null = seed ?? null;
  return {
    getItem: () => value,
    setItem: (_key, next) => {
      value = next;
    },
    raw: () => value ?? "",
  };
}

const runningInstance = (id: string, running = true) => ({ id, running });

describe("countRunningBound", () => {
  it("counts nothing for a conversation that never bound an instance", () => {
    // The badge on a fresh chat. Before the per-conversation binding this was
    // the machine-wide count, which is why a restart lit a dot that pointed at
    // someone else's swarm (user 2026-12-10).
    const instances = [runningInstance("a"), runningInstance("b")];
    expect(countRunningBound(instances, {}, "s-new")).toBe(0);
  });

  it("counts only this conversation's own running instances", () => {
    const bindings: HiveBindings = {
      "s-a": [{ instanceId: "a", cwd: "/w", boundAt: 1 }],
      "s-b": [{ instanceId: "b", cwd: "/w", boundAt: 1 }],
    };
    const instances = [runningInstance("a"), runningInstance("b")];
    expect(countRunningBound(instances, bindings, "s-a")).toBe(1);
    expect(countRunningBound(instances, bindings, "s-new")).toBe(0);
  });

  it("does not count a bound instance that stopped", () => {
    const bindings: HiveBindings = {
      "s-a": [{ instanceId: "a", cwd: null, boundAt: 1 }],
    };
    expect(
      countRunningBound([runningInstance("a", false)], bindings, "s-a"),
    ).toBe(0);
  });
});

describe("pickBoundInstance", () => {
  it("never falls back to another conversation's instance", () => {
    const instances = [runningInstance("a")];
    const bindings: HiveBindings = {
      "s-a": [{ instanceId: "a", cwd: null, boundAt: 1 }],
    };
    // This is the regression the fix is about: `instances[0]` used to be
    // handed to whoever asked.
    expect(pickBoundInstance(instances, bindings, "s-b")).toBeNull();
  });

  it("returns the bound instance when this conversation owns one", () => {
    const instances = [runningInstance("a")];
    const bindings: HiveBindings = {
      "s-a": [{ instanceId: "a", cwd: null, boundAt: 1 }],
    };
    expect(pickBoundInstance(instances, bindings, "s-a")?.id).toBe("a");
  });
});

describe("bindInstance persistence", () => {
  it("round-trips through storage and stays scoped to its session", () => {
    const storage = memoryStorage();
    const next = bindInstance({}, "s-a", {
      instanceId: "inst-1",
      cwd: "/work",
      at: 1700000000000,
    });
    storage.setItem("k", JSON.stringify(next));

    const restored = readBindings(storage);
    expect(restored["s-a"]?.[0]?.instanceId).toBe("inst-1");
    expect(restored["s-b"]).toBeUndefined();
  });

  it("ignores a conversation with no id yet", () => {
    const next = bindInstance({}, undefined, {
      instanceId: "inst-1",
      cwd: null,
      at: 1,
    });
    expect(next).toEqual({});
  });
});