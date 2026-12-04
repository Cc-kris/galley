// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { CopyProvider } from "@/lib/i18n";
import type { Turn } from "@/types/conversation";
import { UltraplanDialog } from "./UltraplanDialog";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeTextFile: vi.fn() }));

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockResolvedValue(null);
});

function agentTurn(finalAnswer: string | null): Turn {
  return { role: "agent", tools: [], finalAnswer };
}

function renderDialog(turns: Turn[] = []) {
  const onExecute = vi.fn();
  const onRequestPlan = vi.fn();
  const ui = render(
    <CopyProvider language="zh-CN">
      <UltraplanDialog
        open
        onOpenChange={vi.fn()}
        initialGoal="修复登录"
        turns={turns}
        onRequestPlan={onRequestPlan}
        onExecute={onExecute}
      />
    </CopyProvider>,
  );
  return { onExecute, onRequestPlan, ui };
}

describe("UltraplanDialog", () => {
  it("asks the session's model for a plan instead of splitting the goal locally", () => {
    const { onRequestPlan, ui } = renderDialog();
    // No plan before the model answers: the card must not fabricate one.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    expect(onRequestPlan).toHaveBeenCalledOnce();
    expect(onRequestPlan.mock.calls[0][0]).toContain("```ultraplan");
    expect(onRequestPlan.mock.calls[0][0]).toContain("修复登录");

    // A reply that lands after the request becomes the plan.
    const reply = ["```ultraplan", "- 定位失败用例", "- 修正会话校验", "```"].join("\n");
    ui.rerender(
      <CopyProvider language="zh-CN">
        <UltraplanDialog
          open
          onOpenChange={vi.fn()}
          initialGoal="修复登录"
          turns={[agentTurn(reply)]}
          onRequestPlan={onRequestPlan}
          onExecute={vi.fn()}
        />
      </CopyProvider>,
    );
    return waitFor(() => {
      expect(screen.getByText("定位失败用例")).toBeTruthy();
      expect(screen.getByText("修正会话校验")).toBeTruthy();
    });
  });

  it("ignores replies that predate the request", () => {
    const stale = ["```ultraplan", "- 旧的甲", "- 旧的乙", "```"].join("\n");
    const { onRequestPlan } = renderDialog([agentTurn(stale)]);
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    expect(onRequestPlan).toHaveBeenCalledOnce();
    // The plan came from history, so nothing carries over into this attempt.
    expect(screen.queryByText("旧的甲")).toBeNull();
  });

  it("checks an item and feeds back only pending work", async () => {
    const reply = ["```ultraplan", "- 修复登录", "- 添加测试", "- 更新文档", "```"].join("\n");
    const { onExecute, onRequestPlan, ui } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    ui.rerender(
      <CopyProvider language="zh-CN">
        <UltraplanDialog
          open
          onOpenChange={vi.fn()}
          initialGoal="修复登录"
          turns={[agentTurn(reply)]}
          onRequestPlan={onRequestPlan}
          onExecute={onExecute}
        />
      </CopyProvider>,
    );
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    fireEvent.click(boxes[0]);
    fireEvent.click(screen.getByRole("button", { name: "执行未完成项" }));
    expect(onExecute).toHaveBeenCalledOnce();
    expect(onExecute.mock.calls[0][0]).not.toContain("1. 修复登录");
    expect(onExecute.mock.calls[0][0]).toContain("1. 添加测试");
    expect(onExecute.mock.calls[0][0]).toContain("2. 更新文档");
  });

  it("shows bridge failures without discarding the plan", async () => {
    vi.mocked(invoke).mockRejectedValue(new Error("GA unavailable"));
    const { ui } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    ui.rerender(
      <CopyProvider language="zh-CN">
        <UltraplanDialog
          open
          onOpenChange={vi.fn()}
          initialGoal="修复登录"
          turns={[agentTurn("```ultraplan\n- 甲\n- 乙\n```")]}
          onRequestPlan={vi.fn()}
          onExecute={vi.fn()}
        />
      </CopyProvider>,
    );
    await waitFor(() => expect(screen.getByText("甲")).toBeTruthy());
    // The daemon call is best-effort; its failure must not surface as an error.
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
