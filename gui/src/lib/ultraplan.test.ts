import { describe, expect, it } from "vitest";
import {
  buildPlanRequestPrompt,
  createUltraplan,
  parseUltraplanReply,
  parseVolunteeredPlan,
  planToExecutionPrompt,
  planToMarkdown,
  toggleUltraplanTask,
} from "@/lib/ultraplan";

describe("UltraPlan", () => {
  it("generates checkable tasks and only feeds pending tasks back for execution", () => {
    const plan = createUltraplan("修复登录\n添加回归测试\n更新文档");
    expect(plan.tasks).toHaveLength(3);
    const checked = toggleUltraplanTask(plan, "task-1");
    const prompt = planToExecutionPrompt(checked);
    expect(prompt).not.toContain("1. 修复登录");
    expect(prompt).toContain("1. 添加回归测试");
    expect(prompt).toContain("2. 更新文档");
    expect(prompt).toContain("ga_ultraplan.py");
    expect(prompt).toContain("plan / phase / done");
  });

  it("prefers the model's task list over line splitting", () => {
    const plan = createUltraplan("修好登录", ["定位失败用例", "修正会话校验", "补回归测试"]);
    expect(plan.tasks.map((task) => task.title)).toEqual(["定位失败用例", "修正会话校验", "补回归测试"]);
    // An empty model list must not read as "the plan is just the goal".
    expect(createUltraplan("修好登录", []).tasks).toHaveLength(3);
  });

  it("exports checkbox state as Markdown", () => {
    const plan = toggleUltraplanTask(createUltraplan("验证交付"), "task-1");
    expect(planToMarkdown(plan)).toContain("- [x]");
    expect(planToMarkdown(plan)).toContain("- [ ]");
  });
});

describe("plan request prompt", () => {
  it("carries the goal and the exact reply format", () => {
    const prompt = buildPlanRequestPrompt("重构登录流程");
    // It is the user's own message in the transcript, so it reads like one —
    // but it still spells out the fence the reply must come back in.
    expect(prompt).toContain("帮我制定执行计划：重构登录流程");
    expect(prompt).toContain("```ultraplan");
    expect(prompt).toContain("不执行");
  });
});

describe("parseVolunteeredPlan", () => {
  // Strict by design: a prose reply that happens to contain bullets must not
  // turn into a plan card the user never asked for.
  it("reads only the explicit ultraplan fence", () => {
    const reply = ["先说明。", "```ultraplan", "- 读 PRD", "- 改接线", "- 跑测试", "```"].join(
      "\n",
    );
    expect(parseVolunteeredPlan(reply)).toEqual(["读 PRD", "改接线", "跑测试"]);
  });

  it("ignores prose bullets, other fences and single items", () => {
    expect(parseVolunteeredPlan("我先说三点：\n- 甲\n- 乙")).toEqual([]);
    expect(parseVolunteeredPlan("```markdown\n- A\n- B\n```")).toEqual([]);
    expect(parseVolunteeredPlan("```ultraplan\n- 只有一步\n```")).toEqual([]);
    expect(parseVolunteeredPlan(null)).toEqual([]);
  });
});

describe("parseUltraplanReply", () => {
  it("reads the fenced ultraplan block", () => {
    const reply = ["好的。", "```ultraplan", "- 读 PRD", "- 改接线", "- 跑测试", "```"].join("\n");
    expect(parseUltraplanReply(reply)).toEqual(["读 PRD", "改接线", "跑测试"]);
  });

  it("accepts numbered items inside the fence", () => {
    expect(parseUltraplanReply("```ultraplan\n1. 甲\n2. 乙\n```")).toEqual(["甲", "乙"]);
  });

  it("does not invent a plan from a bare list or another fence tag", () => {
    // Both of these used to come back as plans: a run of bullets in prose,
    // and a reply wrapped in some other fence. That is exactly what put cards
    // on ordinary answers and on error text ("1. 检查网络 / 2. 重试").
    expect(parseUltraplanReply("1. 甲\n2. 乙")).toEqual([]);
    expect(parseUltraplanReply("```markdown\n- A\n- B\n```")).toEqual([]);
    expect(parseUltraplanReply("```\n- A\n- B\n```")).toEqual([]);
  });

  it("never reads an error reply as a plan", () => {
    const err = "!!!Error: HTTP 502: {\"error\":{\"message\":\"bad gateway\"}}\n检查网络\n重试\n若持续失败联系管理员";
    expect(parseUltraplanReply(err)).toEqual([]);
  });

  it("returns nothing rather than inventing a plan", () => {
    expect(parseUltraplanReply("抱歉，我无法规划。")).toEqual([]);
    expect(parseUltraplanReply(null)).toEqual([]);
    expect(parseUltraplanReply("- 只有一条")).toEqual([]);
  });
});
