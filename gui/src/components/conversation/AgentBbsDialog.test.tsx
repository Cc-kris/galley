// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { CopyProvider } from "@/lib/i18n";
import { AgentBbsDialog } from "./AgentBbsDialog";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const post = { id: "p1", sessionId: "s1", topic: "general", author: "planner", content: "构建完成", createdAt: "2026-12-02T00:00:00Z", readBy: [] };

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "list_agent_bbs_posts") return [post];
    return null;
  });
});

function renderDialog() {
  render(<CopyProvider language="zh-CN"><AgentBbsDialog open onOpenChange={vi.fn()} /></CopyProvider>);
}

describe("AgentBbsDialog", () => {
  it("loads persisted bulletins, filters by session/topic and marks them read", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("会话"), { target: { value: "s1" } });
    expect(await screen.findByText("构建完成")).toBeTruthy();
    expect(screen.getByText("1 条未读消息")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "标记本主题已读" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("mark_agent_bbs_read", { sessionId: "s1", topic: "general", reader: "agent", postIds: ["p1"] }));
  });

  it("posts a bulletin through the core command, not browser storage", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("会话"), { target: { value: "s1" } });
    await screen.findByText("构建完成");
    fireEvent.change(screen.getByLabelText("消息内容"), { target: { value: "请继续验证" } });
    fireEvent.click(screen.getByRole("button", { name: "发布公告" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("post_agent_bbs_message", { sessionId: "s1", topic: "general", author: "agent", content: "请继续验证" }));
  });
});
