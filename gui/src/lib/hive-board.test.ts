import { describe, expect, it } from "vitest";

import {
  assignHiveWorkerIcons,
  classifyHiveAuthor,
  formatHiveMentionContent,
  formatHiveTime,
  getHiveWorkerIconIndex,
  HIVE_WORKER_ICON_COUNT,
  type HivePeer,
} from "@/lib/hive-board";

describe("classifyHiveAuthor", () => {
  const peers: HivePeer[] = [
    {
      name: "team-lead",
      role: "master",
      status: "online",
      pid: 1001,
      lastSeen: 1700000000,
      alive: true,
    },
    {
      name: "coder-alpha",
      role: "worker",
      status: "online",
      pid: 1002,
      lastSeen: 1700000005,
      alive: true,
    },
    {
      name: "operator",
      role: "user",
      status: "online",
      pid: null,
      lastSeen: 1700000010,
      alive: false,
    },
  ];

  it("prefers explicit peer role when available", () => {
    expect(classifyHiveAuthor("team-lead", peers)).toBe("master");
    expect(classifyHiveAuthor("coder-alpha", peers)).toBe("worker");
    expect(classifyHiveAuthor("operator", peers)).toBe("user");
  });

  it("infers role from author naming convention when peer metadata is absent", () => {
    expect(classifyHiveAuthor("master", [])).toBe("master");
    expect(classifyHiveAuthor("hive-master-01", [])).toBe("master");
    expect(classifyHiveAuthor("coordinator", [])).toBe("master");
    expect(classifyHiveAuthor("user", [])).toBe("user");
    expect(classifyHiveAuthor("me", [])).toBe("user");
    expect(classifyHiveAuthor("human", [])).toBe("user");
    expect(classifyHiveAuthor("worker-1", [])).toBe("worker");
    expect(classifyHiveAuthor("worker-coder", [])).toBe("worker");
    expect(classifyHiveAuthor("research-subagent", [])).toBe("worker");
  });
});

describe("formatHiveMentionContent", () => {
  it("prepends @target once when a target is selected", () => {
    expect(formatHiveMentionContent("check tests", "hive-worker-1")).toBe(
      "@hive-worker-1 check tests",
    );
    expect(
      formatHiveMentionContent("@hive-worker-1 check tests", "hive-worker-1"),
    ).toBe("@hive-worker-1 check tests");
    expect(formatHiveMentionContent("broadcast update", null)).toBe(
      "broadcast update",
    );
  });
});

describe("assignHiveWorkerIcons", () => {
  it("assigns distinct icon indices for up to 10 workers regardless of input order", () => {
    const names = [
      "alice",
      "bob",
      "charlie",
      "diana",
      "evan",
      "felix",
      "grace",
      "henry",
      "iris",
      "jack",
    ];
    const mapA = assignHiveWorkerIcons(names);
    const mapB = assignHiveWorkerIcons([...names].reverse());
    expect(mapA).toEqual(mapB);
    const values = Object.values(mapA);
    expect(new Set(values).size).toBe(HIVE_WORKER_ICON_COUNT);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(HIVE_WORKER_ICON_COUNT);
    }
    expect(getHiveWorkerIconIndex("alice", mapA)).toBe(mapA.alice);
  });
});

describe("formatHiveTime", () => {
  it("formats unix seconds as YYYY-MM-DD HH:mm:ss", () => {
    const d = new Date(2026, 11, 1, 13, 0, 5);
    expect(formatHiveTime(d.getTime() / 1000)).toBe("2026-12-01 13:00:05");
    expect(formatHiveTime(Number.NaN)).toBe("");
  });
});
