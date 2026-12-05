export interface UltraplanTask {
  id: string;
  title: string;
  done: boolean;
}

export interface Ultraplan {
  goal: string;
  tasks: UltraplanTask[];
}

/**
 * Build the plan from the user's own line breaks, or from a task list the
 * model produced (`fromModel`).
 *
 * Deliberately dumb: when the caller has no task list, we still need
 * *something* on screen before the model answers, so a single-line goal
 * falls back to three generic steps. That fallback is not planning — the
 * real plan path is [`buildPlanRequestPrompt`] → [`parseUltraplanReply`].
 */
export function createUltraplan(goal: string, fromModel?: string[]): Ultraplan {
  const normalized = goal.trim();
  const lines = normalized
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  // Only trust a model task list when it survived parsing; an empty array
  // means "the model did not answer in shape", which must not silently
  // read as "the plan is the goal".
  const source = fromModel && fromModel.length > 0
    ? fromModel
    : (lines.length > 1 ? lines : [
      `明确目标与约束：${normalized}`,
      "实施主要步骤并记录结果",
      "验证交付物并整理收尾",
    ]);
  const tasks = source.map((title, index) => ({ id: `task-${index + 1}`, title, done: false }));
  return { goal: normalized, tasks };
}

/** Fence tag the plan reply must carry, so a stray bullet list in prose
 *  is never mistaken for the plan. */
export const ULTRAPLAN_FENCE = "ultraplan";

/**
 * The message the UltraPlan card sends into the session when the user asks
 * for a plan.
 *
 * Why the session and not a side call: Galley has no one-shot LLM command
 * (`generate_title` is runner-side and title-only), and a plan is worth the
 * session's own model + system prompt — that is the model that will execute
 * it. The cost is one turn visible in the conversation, and the reply is
 * parsed back out of it: the fenced block is what makes it machine-readable
 * without betting on prose.
 */
export function buildPlanRequestPrompt(goal: string): string {
  // This text lands in the transcript as the user's own message, so it is
  // written as a sentence a person would type, with the output contract in a
  // short parenthetical. T3-style: one message in, one plan out.
  return [
    `帮我制定执行计划：${goal.trim()}`,
    "",
    "（只规划、不执行、不调用工具；只输出一个 ```" +
      ULTRAPLAN_FENCE +
      " 块，3-8 条以 - 开头的一句话任务，按执行顺序、可独立验收，块外不要写别的。）",
  ].join("\n");
}

const FENCE_RE = new RegExp("```" + ULTRAPLAN_FENCE + "\\s*\\n([\\s\\S]*?)```", "i");
const FENCE_ANY_RE = /```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)```/g;

function bulletsToTasks(block: string): string[] {
  return block
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length > 0);
}

/**
 * Pull the task list out of a model reply.
 *
 * Prefers the `ultraplan` fence; falls back to the first fenced block that
 * reads as a bullet list, then to a bare bullet list — a model that forgets
 * the fence should still produce a usable plan rather than an error. Returns
 * an empty array when nothing bullet-shaped is found, which callers surface
 * as "no plan", never as a fabricated one.
 */
export function parseUltraplanReply(reply: string | null | undefined): string[] {
  if (!reply) return [];
  const fenced = FENCE_RE.exec(reply);
  if (fenced) {
    const tasks = bulletsToTasks(fenced[1]);
    if (tasks.length > 0) return tasks;
  }
  FENCE_ANY_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCE_ANY_RE.exec(reply)) !== null) {
    const tasks = bulletsToTasks(match[1]);
    if (tasks.length > 0) return tasks;
  }
  const bare = bulletsToTasks(reply);
  // A single line is far more likely to be an apology than a one-step plan.
  return bare.length > 1 ? bare : [];
}

/**
 * A plan the model volunteered, rather than one Galley asked for.
 *
 * Strict on purpose: only the `ultraplan` fence counts. A reply that merely
 * happens to contain bullets is prose with a list in it — turning that into
 * a card would interrupt answers nobody asked to have planned.
 *
 * Returns an empty array when the reply carries no plan.
 */
export function parseVolunteeredPlan(
  reply: string | null | undefined,
): string[] {
  if (!reply) return [];
  const fenced = FENCE_RE.exec(reply);
  if (!fenced) return [];
  const tasks = bulletsToTasks(fenced[1]);
  // One bullet is a sentence, not a plan. The prompt asks for 3-8.
  return tasks.length > 1 ? tasks : [];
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
