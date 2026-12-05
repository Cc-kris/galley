// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Turn } from "@/types/conversation";
import { useVolunteeredPlan } from "./use-volunteered-plan";

afterEach(() => vi.clearAllMocks());

function agentTurn(finalAnswer: string | null, messageId?: string): Turn {
  return { role: "agent", tools: [], finalAnswer, messageId };
}

function userTurn(content: string): Turn {
  return { role: "user", content };
}

function planReply(...tasks: string[]): string {
  return ["```ultraplan", ...tasks.map((t) => `- ${t}`), "```"].join("\n");
}

function mount(turns: Turn[], onPlan = vi.fn(), shouldOpen = () => true) {
  renderHook(() =>
    useVolunteeredPlan({
      turns,
      sessionId: "s1",
      enabled: true,
      shouldOpen,
      onPlan,
    }),
  );
  return onPlan;
}

describe("useVolunteeredPlan", () => {
  it("opens the card when the plan turn comes first and the run goes on", () => {
    // Shape of a real session (2026-12-05): the model fenced a plan on turn 1
    // and then kept working; the newest turn has no fence at all.
    const turns = [
      userTurn("帮我把仓库的 docs 目录整理一下"),
      agentTurn(planReply("盘点 docs 布局", "按月份归类 devlog", "归档过期草稿"), "m1"),
      agentTurn("已查看 docs 目录。", "m2"),
      agentTurn("目录结构如下……", "m3"),
      agentTurn("我还没有改动文件，请确认。", "m4"),
    ];
    const onPlan = mount(turns);
    expect(onPlan).toHaveBeenCalledTimes(1);
    expect(onPlan.mock.calls[0][0]).toBe("帮我把仓库的 docs 目录整理一下");
    expect(onPlan.mock.calls[0][1]).toBe(1);
  });

  it("opens the card when the plan is the only agent turn", () => {
    const turns = [
      userTurn("整理 docs"),
      agentTurn(planReply("盘点 docs 布局", "按月份归类 devlog"), "m1"),
    ];
    const onPlan = mount(turns);
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("ignores a plan from an earlier request", () => {
    // A new user message starts a new window: the old fence must not come
    // back and steal the card from the answer that is running now.
    const turns = [
      userTurn("整理 docs"),
      agentTurn(planReply("盘点 docs 布局", "按月份归类 devlog"), "m1"),
      userTurn("今天几号？"),
      agentTurn("2026 年 12 月 5 日。", "m2"),
    ];
    const onPlan = mount(turns);
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("does not fire for a half-written reply", () => {
    const turns = [
      userTurn("整理 docs"),
      agentTurn(null, "m1"),
      agentTurn("还在写……", "m2"),
    ];
    const onPlan = mount(turns);
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("fires once per plan turn even when the effect re-runs", () => {
    const turns = [
      userTurn("整理 docs"),
      agentTurn(planReply("盘点 docs 布局", "按月份归类 devlog"), "m1"),
      agentTurn("继续做别的。", "m2"),
    ];
    const onPlan = vi.fn();
    const { rerender } = renderHook(
      ({ list }: { list: Turn[] }) =>
        useVolunteeredPlan({
          turns: list,
          sessionId: "s1",
          enabled: true,
          shouldOpen: () => true,
          onPlan,
        }),
      { initialProps: { list: turns } },
    );
    // A re-render with the same transcript (streaming ticks, tab switches)
    // must not re-open the card.
    rerender({ list: [...turns] });
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("stays closed while a card is already open for that goal", () => {
    const turns = [
      userTurn("整理 docs"),
      agentTurn(planReply("盘点 docs 布局", "按月份归类 devlog"), "m1"),
    ];
    mount(turns, vi.fn(), () => false);
    const onPlan = vi.fn();
    mount(turns, onPlan, () => false);
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("does nothing when the feature is off", () => {
    const onPlan = vi.fn();
    renderHook(() =>
      useVolunteeredPlan({
        turns: [userTurn("整理 docs"), agentTurn(planReply("a1", "a2"), "m1")],
        sessionId: "s1",
        enabled: false,
        shouldOpen: () => true,
        onPlan,
      }),
    );
    expect(onPlan).not.toHaveBeenCalled();
  });
});
