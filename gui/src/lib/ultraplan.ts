export interface UltraplanTask {
  id: string;
  title: string;
  done: boolean;
}

export interface Ultraplan {
  goal: string;
  tasks: UltraplanTask[];
}

export function createUltraplan(goal: string): Ultraplan {
  const normalized = goal.trim();
  const lines = normalized
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  const tasks = (lines.length > 1 ? lines : [
    `明确目标与约束：${normalized}`,
    "实施主要步骤并记录结果",
    "验证交付物并整理收尾",
  ]).map((title, index) => ({ id: `task-${index + 1}`, title, done: false }));
  return { goal: normalized, tasks };
}

export function toggleUltraplanTask(plan: Ultraplan, taskId: string): Ultraplan {
  return {
    ...plan,
    tasks: plan.tasks.map((task) => task.id === taskId ? { ...task, done: !task.done } : task),
  };
}

export function planToExecutionPrompt(plan: Ultraplan): string {
  const pending = plan.tasks.filter((task) => !task.done);
  if (pending.length === 0) return `继续完成以下目标：${plan.goal}\n所有计划项已完成，请验证最终结果并汇报。`;
  return [
    `继续执行 UltraPlan：${plan.goal}`,
    "使用内置 GA UltraPlan（managed-ga/code/assets/ga_ultraplan.py）的 plan / phase / done 流程推进；不要另建规划器。",
    "按顺序完成以下未完成事项，逐项验证并汇报：",
    ...pending.map((task, index) => `${index + 1}. ${task.title}`),
  ].join("\n");
}

export function planToMarkdown(plan: Ultraplan): string {
  return [
    `# UltraPlan: ${plan.goal}`,
    "",
    ...plan.tasks.map((task) => `- [${task.done ? "x" : " "}] ${task.title}`),
    "",
  ].join("\n");
}
