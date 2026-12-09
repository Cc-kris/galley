// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { CopyProvider } from "@/lib/i18n";
import type { Turn } from "@/types/conversation";
import { UltraplanPanel } from "./UltraplanPanel";

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeTextFile: vi.fn() }));

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(save).mockReset();
  vi.mocked(writeTextFile).mockReset();
});

function agentTurn(finalAnswer: string | null): Turn {
  return { role: "agent", tools: [], finalAnswer };
}

function userTurn(content: string): Turn {
  return { role: "user", content };
}

function planReply(...tasks: string[]): string {
  return ["```ultraplan", ...tasks.map((task) => `- ${task}`), "```"].join("\n");
}

/** Render with the request appended to the transcript — the real shape after
 *  App sends the planning message and the model answers. */
function renderPanel({
  requestIndex = 1,
  turns = [],
  goal = "修复登录",
  onExecute = vi.fn(),
  onOpenChange = vi.fn(),
}: {
  requestIndex?: number;
  turns?: Turn[];
  goal?: string;
  onExecute?: () => void;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const ui = render(
    <CopyProvider language="zh-CN">
      <UltraplanPanel
        open
        onOpenChange={onOpenChange}
        goal={goal}
        requestIndex={requestIndex}
        turns={turns}
        onExecute={onExecute}
      />
    </CopyProvider>,
  );
  return { ui, onExecute, onOpenChange };
}

describe("UltraplanPanel", () => {
  it("renders nothing until the transcript actually contains a plan", () => {
    // The request went out, the model is still working: no card, no fake
    // task list assembled locally, nothing to confirm yet.
    const { ui } = renderPanel({
      turns: [userTurn("帮我制定计划：修复登录"), agentTurn("正在分析…")],
    });
    expect(ui.container.querySelector("[data-ultraplan-panel]")).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("lifts the plan out of the model's reply after the request", async () => {
    renderPanel({
      turns: [
        userTurn("帮我制定计划：修复登录"),
        agentTurn(planReply("定位失败用例", "修正会话校验")),
      ],
    });
    expect(await screen.findByText("定位失败用例")).toBeTruthy();
    expect(screen.getByText("修正会话校验")).toBeTruthy();
  });

  it("ignores replies that predate the request", () => {
    // Same shape of reply, but it landed *before* this request went out —
    // history must never be recycled into the current plan.
    renderPanel({
      turns: [
        agentTurn(planReply("旧的甲", "旧的乙")),
        userTurn("帮我制定计划：修复登录"),
      ],
    });
    expect(screen.queryByText("旧的甲")).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("prefers the newest reply when the model revises the plan", async () => {
    renderPanel({
      turns: [
        userTurn("帮我制定计划：修复登录"),
        agentTurn(planReply("初稿甲")),
        agentTurn(planReply("修订甲", "修订乙")),
      ],
    });
    expect(await screen.findByText("修订甲")).toBeTruthy();
    expect(screen.queryByText("初稿甲")).toBeNull();
  });

  it("does not treat a plain bullet list in history as a plan", () => {
    // Regression (2026-12-08): opening an old session with requestIndex 0
    // used to scan the whole history with the *loose* parser, turning any
    // reply that merely contained a list into a phantom plan card. Only the
    // `ultraplan` fence counts now.
    renderPanel({
      requestIndex: 0,
      turns: [
        userTurn("这个项目怎么跑？"),
        agentTurn("步骤如下：\n- 安装依赖\n- 启动开发服务器\n- 打开浏览器"),
      ],
    });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText("安装依赖")).toBeNull();
  });

  it("ignores a non-ultraplan fenced block even with bullets", () => {
    renderPanel({
      requestIndex: 0,
      turns: [
        userTurn("给我个清单"),
        agentTurn("```text\n- 甲\n- 乙\n```"),
      ],
    });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("puts the plan to the user as a numbered question", async () => {
    // A plan is a proposal, so the card asks before it acts: question on
    // top, then numbered options, the default one marked recommended.
    renderPanel({
      turns: [
        userTurn("帮我制定计划：修复登录"),
        agentTurn(planReply("修复登录", "添加测试")),
      ],
    });
    expect(await screen.findByText("这份计划要现在执行吗？")).toBeTruthy();
    expect(screen.getByText("推荐")).toBeTruthy();
    // Numbering belongs to the shared candidate renderer, not to the
    // i18n strings — the labels themselves carry no "1.".
    expect(screen.getByText("执行未完成项")).toBeTruthy();
    expect(screen.getByText("导出 Markdown")).toBeTruthy();
    expect(
      screen.getByText("按上面的清单开工，做完一项勾一项。"),
    ).toBeTruthy();
  });

  it("checks an item and feeds back only pending work", async () => {
    const onExecute = vi.fn();
    renderPanel({
      turns: [
        userTurn("帮我制定计划：修复登录"),
        agentTurn(planReply("修复登录", "添加测试", "更新文档")),
      ],
      onExecute,
    });
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes).toHaveLength(3);

    fireEvent.click(boxes[0]);
    fireEvent.click(screen.getByRole("button", { name: /执行未完成项/ }));

    expect(onExecute).toHaveBeenCalledOnce();
    const prompt = onExecute.mock.calls[0][0] as string;
    expect(prompt).not.toContain("1. 修复登录");
    expect(prompt).toContain("1. 添加测试");
    expect(prompt).toContain("2. 更新文档");
  });

  it("exports the plan as markdown", async () => {
    vi.mocked(save).mockResolvedValue("/tmp/ultraplan.md");
    renderPanel({
      turns: [
        userTurn("帮我制定计划：修复登录"),
        agentTurn(planReply("修复登录", "添加测试")),
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: /导出 Markdown/ }));

    // save → writeTextFile is a promise chain; assert after it settles.
    await waitFor(() => expect(vi.mocked(writeTextFile)).toHaveBeenCalledOnce());
    expect(vi.mocked(save)).toHaveBeenCalledOnce();
    const [path, body] = vi.mocked(writeTextFile).mock.calls[0];
    expect(path).toBe("/tmp/ultraplan.md");
    expect(body).toContain("# UltraPlan: 修复登录");
    expect(body).toContain("- [ ] 添加测试");
  });
});
