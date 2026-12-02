import { describe, expect, it } from "vitest";
import { createUltraplan, planToExecutionPrompt, planToMarkdown, toggleUltraplanTask } from "@/lib/ultraplan";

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

  it("exports checkbox state as Markdown", () => {
    const plan = toggleUltraplanTask(createUltraplan("验证交付"), "task-1");
    expect(planToMarkdown(plan)).toContain("- [x]");
    expect(planToMarkdown(plan)).toContain("- [ ]");
  });
});
