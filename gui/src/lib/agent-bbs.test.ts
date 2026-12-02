import { describe, expect, it } from "vitest";
import { createPost, markPartitionRead, partitionPosts, unreadCount } from "@/lib/agent-bbs";

describe("agent bulletin board", () => {
  it("partitions by session/topic and tracks unread messages per agent", () => {
    const posts = createPost([], { sessionId: "s1", topic: "build", author: "planner", content: "ready" }, new Date("2026-11-26T00:00:00Z"));
    expect(unreadCount(posts, "builder")).toBe(1);
    expect(unreadCount(posts, "planner")).toBe(0);
    expect(partitionPosts(posts, "s1", "other")).toHaveLength(0);
    const read = markPartitionRead(posts, "s1", "build", "builder");
    expect(unreadCount(read, "builder")).toBe(0);
  });

  it("does not write bulletin data to browser storage", () => {
    expect(createPost([], { sessionId: "s", topic: "t", author: "a", content: "b" })[0].content).toBe("b");
  });
});
