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

// ── Auto-plan: does this request *deserve* a plan? ─────────────────────
//
// `detectPlanIntent` above only fires when the user says the word "plan".
// Most people never do — they just describe the work ("把登录流程从 session
// 改成 JWT 并补测试") and expect the app to notice it is a multi-step job.
//
// The judgement has to be conservative, because the failure mode is loud: a
// false positive turns every short command ("把bug修复了") into a planning
// round trip. So this is a *score*, not a keyword match — one signal alone
// is never enough, and a question never counts.

/** Work that spans more than one clause: the sentence joins steps together. */
const CONNECTORS = /(?:并且|并(?=[^列])|然后|接着|同时|以及|顺便|最后|随后|之后|再把|再补|一并|顺带)/gu;

/** Verbs that each imply a change to the codebase or its surroundings. */
const ACTION_VERBS =
  /(?:重构|重写|重做|迁移|改造|接入|上线|发布|部署|新增|实现|补齐|补充|修复|排查|优化|拆分|替换|升级|统一|整理|梳理|走查|测试|文档|改成|改为|补|改|删)/gu;

/** Words that name a scope wider than one file. */
const SCOPE_WORDS = /(?:前后端|全流程|端到端|整个|整体|统一|多个|所有|全面|一整套)/gu;

/** "为什么 / 怎么 / 是否" — a question is a question, never a plan. */
const QUESTION_MARKERS = /(?:为什么|为啥|怎么回事|怎么|如何|是否|能不能|可不可以|吗|呢|嘛)/u;

/** A bug report describes a failure; fixing it is one job, not a plan. */
const BUG_REPORT =
  /(?:直接报错|报了?个错|报错|失败|崩溃|闪退|卡死|不工作|没反应|跑不起来|panic|traceback|Exception|Error:|eof|超时|没有生效|不生效)/iu;

/** A list the user already wrote out (bullets or 1. 2. 3.) is a plan. */
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)、])\s+\S/gmu;

const countMatches = (text: string, pattern: RegExp): number => {
  pattern.lastIndex = 0;
  let n = 0;
  while (pattern.exec(text) !== null) n += 1;
  return n;
};

/**
 * A second entry point that does not need the user to say "plan": long,
 * multi-clause, action-dense requests get planned first.
 *
 * Returns the goal to plan for, or null to send the message as typed.
 */
export function detectWorthPlanning(input: string): string | null {
  const text = input.trim();
  // Short imperatives ("继续", "把bug修复了") are the common case and must
  // stay untouched — this length floor is what keeps the feature quiet.
  if (text.length < 24) return null;
  // Pasted material — logs, code, a spec, somebody else's prompt — is not a
  // request to act. Planning it would answer the wrong question.
  if (text.length > 800) return null;
  if (text.includes("```")) return null;
  if ((text.match(/^#{1,6}\s/gm) ?? []).length >= 2) return null;
  // Slash commands are somebody else's job (runLocalCommand).
  if (text.startsWith("/")) return null;
  // A question is answered, not planned. Long questions are still allowed
  // through to the score below, because "帮我改掉这三处调用，为什么之前
  // 会漏？" is real work with a question attached.
  if (QUESTION_MARKERS.test(text) && text.length < 60) return null;

  const verbs = countMatches(text, ACTION_VERBS);
  const connectors = countMatches(text, CONNECTORS);
  const scopes = countMatches(text, SCOPE_WORDS);
  const listItems = countMatches(text, LIST_ITEM);

  let score = 0;
  if (verbs >= 2) score += 1;
  if (verbs >= 4) score += 1;
  if (connectors >= 1) score += 1;
  if (scopes >= 1) score += 1;
  // A bug report ("你用本机的 X 试试就知道了，直接报错…") describes what went
  // wrong rather than asking for a plan: no ordering, no list, no sequence.
  // Fixing it is one job, so it goes straight to the agent.
  if (
    BUG_REPORT.test(text) &&
    connectors === 0 &&
    listItems === 0 &&
    scopes === 0
  ) {
    return null;
  }
  // A list alone is weak evidence: a pasted tool reference ("- canvas_get_state
  // {}: 读当前画布") is also bulleted. It only counts as a written-out plan
  // when the items actually ask for changes.
  if (listItems >= 2 && verbs >= 1) score += 2;
  // Length alone is weak evidence: a long explanation is not a task.
  if (text.length >= 90 && verbs >= 1) score += 1;

  // Two independent signals, or a written-out list, or a genuinely long
  // multi-verb request. One signal is never enough.
  if (score < 2) return null;
  return text;
}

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
