/**
 * Natural-language entry into the plan card.
 *
 * The card used to be reachable only by arming a mode in the menu (or by
 * typing `/ultraplan`) and then pressing "generate" — two decisions for
 * something the user had already said in words. If the sentence itself
 * carries a planning request, opening the card and asking the model right
 * away is the whole interaction.
 *
 * Deliberately narrow: only an *explicit* leading planning verb counts, so
 * ordinary messages that merely mention a plan ("计划明天去跑步") keep
 * going to the agent as normal text.
 */

export interface PlanIntent {
  /** The part of the sentence that names what to plan. May be empty when
   *  the user only asked to enter the mode. */
  goal: string;
  /** Ask the model immediately; false for a bare "enter plan mode". */
  autoStart: boolean;
}

/** Trailing punctuation we do not want inside a goal. */
const trimGoal = (value: string): string =>
  value.replace(/^[\s：:，,。.、-]+/u, "").replace(/[\s。.]+$/u, "").trim();

/**
 * Bare mode entry: "进入计划模式" / "计划模式" / "enter plan mode".
 * These open the card with an empty goal so the user can type it there.
 */
const MODE_ONLY =
  /^(?:请|帮我|帮忙)?\s*(?:进入|打开|切换到|用|走)?\s*(?:计划模式|规划模式|计划卡片|plan mode)\s*[吧呀。.!！]*$/iu;

/** Leading planning verb followed by the subject to plan. */
const WITH_GOAL = [
  // 规划 / 拆解 / 计划一下 + 目标
  /^(?:请|帮我|帮忙|麻烦)?\s*(?:先)?\s*(?:规划|拆解|拆分|做个计划|列个计划|出个计划|制定计划|列一份计划|做一份计划)\s*(?:一下|下|好)?\s*[：:，,]?\s*(.+)$/isu,
  // 把 X 拆成任务
  /^(?:请|帮我|帮忙|麻烦)?\s*把\s*(.+?)\s*拆(?:解|分)?\s*(?:成|为)\s*(?:可执行的?)?\s*(?:任务|步骤|计划)[。.!！]?$/isu,
  // English
  /^(?:please\s+)?(?:plan|break\s+down|outline|draft\s+a\s+plan\s+for|make\s+a\s+plan\s+for)\b[\s:]*([\s\S]+)$/iu,
] as const;

/**
 * Returns the plan request this message carries, or null when the message
 * should be handled as ordinary chat.
 */
export function detectPlanIntent(input: string): PlanIntent | null {
  const text = input.trim();
  if (!text) return null;
  if (MODE_ONLY.test(text)) return { goal: "", autoStart: false };
  for (const pattern of WITH_GOAL) {
    const match = pattern.exec(text);
    if (!match) continue;
    const goal = trimGoal(match[1] ?? "");
    if (goal) return { goal, autoStart: true };
  }
  return null;
}
