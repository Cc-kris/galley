import { detectPlanIntent } from "@/lib/plan-intent";
import type { AgentTurn, SystemTurn, Turn, UserTurn } from "@/types/conversation";

/**
 * Local (non-model) slash commands: `/model`, `/export`, `/workspace`.
 *
 * These three never reach the agent. The composer's submit path asks
 * `runLocalCommand` first; a `not-local` outcome means the text is an
 * ordinary message (or a command the agent handles) and goes on to
 * `sendUserMessage` unchanged.
 */

export const LOCAL_COMMAND_NAMES = [
  "model",
  "export",
  "workspace",
  "scheduler",
  "plan",
  "ultraplan",
  "agent_bbs",
] as const;
export type LocalCommandName = (typeof LOCAL_COMMAND_NAMES)[number];

/** `/plan` is the command; `/ultraplan` is the older spelling users still
 *  type. Both mean the same thing and never reach the agent. */
const PLAN_COMMANDS: readonly string[] = ["plan", "ultraplan"];

export type ExportFormat = "markdown" | "json";
export type ExportScope = "all" | "recent";

/** How many turns `/export recent` keeps (counted from the tail). */
export const RECENT_TURN_LIMIT = 50;

export interface ExportRequest {
  /** `null` = let the dialog ask. */
  format: ExportFormat | null;
  scope: ExportScope;
}

/** Opening state for `/export` with no arguments: let the dialog ask. */
export function emptyExportRequest(): ExportRequest {
  return { format: null, scope: "all" };
}

export interface LocalCommandHandlers {
  hasActiveSession: boolean;
  /** False when the conversation has nothing worth exporting. */
  hasExportableContent: boolean;
  /**
   * Whether Sirius may decide on its own that a message deserves a plan
   * (prefs.auto_plan_enabled). Off means only explicit requests plan.
   */
  autoPlanEnabled: boolean;
  /** `name` is the raw `/model <name>` argument, empty when none was given. */
  openModelPicker: (name: string) => void;
  openExportDialog: (request: ExportRequest) => void;
  focusWorkspace: () => void;
  openScheduler: () => void;
  /** Ask for a plan. Called with the goal when the user named one, and with
   *  an empty string for a bare "/ultraplan" / "进入计划模式" — that arms the
   *  mode so the *next* message becomes the request. Planning itself is an
   *  ordinary conversation turn (see UltraplanPanel), so this sends a message
   *  rather than opening a form. */
  openUltraplan: (goal: string) => void;
  /**
   * Same as `openUltraplan`, but the decision was Sirius's, not the user's.
   * Kept separate so the UI can say so out loud: a card nobody asked for
   * must never appear silently.
   */
  openAutoPlan: (goal: string) => void;
  /** Arm the mode without a goal: the next message the user sends becomes
   *  the planning request instead of a normal turn. */
  armUltraplanMode: () => void;
  openAgentBbs: () => void;
}

export type LocalCommandOutcome =
  | { kind: "model" }
  | { kind: "export"; request: ExportRequest }
  | { kind: "export-empty" }
  | { kind: "workspace" }
  | { kind: "scheduler" }
  | { kind: "ultraplan"; goal: string }
  | { kind: "ultraplan-mode" }
  | { kind: "agent-bbs" }
  | { kind: "not-local" };

/** Splits "/export json recent" into name + args; null when not a slash command. */
export function parseLocalCommand(
  text: string,
): { name: string; args: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;
  const body = trimmed.slice(1);
  const space = body.search(/\s/);
  const name = (space === -1 ? body : body.slice(0, space)).toLowerCase();
  const args = space === -1 ? "" : body.slice(space + 1).trim();
  return { name, args };
}

/**
 * Reads the `/export` arguments. Unknown words are ignored rather than
 * rejected: `/export json` and `/export md recent` both pre-select the
 * dialog instead of erroring out.
 */
export function parseExportArgs(args: string): ExportRequest {
  const words = args.toLowerCase().split(/\s+/).filter(Boolean);
  let format: ExportFormat | null = null;
  let scope: ExportScope = "all";
  for (const word of words) {
    if (word === "json") format = "json";
    else if (word === "md" || word === "markdown") format = "markdown";
    else if (word === "recent" || word === "最近") scope = "recent";
    else if (word === "all" || word === "全部") scope = "all";
  }
  return { format, scope };
}

/**
 * Dispatches a local command. Anything that is not one of the three
 * names comes back as `not-local` and is sent to the agent as usual —
 * `/continue`, `/review` and the GA modes keep working untouched.
 */
export function runLocalCommand(
  text: string,
  handlers: LocalCommandHandlers,
): LocalCommandOutcome {
  const parsed = parseLocalCommand(text);
  if (!parsed) return { kind: "not-local" };
  const name = parsed.name as LocalCommandName;
  if (!LOCAL_COMMAND_NAMES.includes(name)) return { kind: "not-local" };

  if (name === "model") {
    // Without a session there is nothing to switch; let the request
    // fall through to the normal path so the empty screen handles it.
    if (!handlers.hasActiveSession) return { kind: "not-local" };
    handlers.openModelPicker(parsed.args);
    return { kind: "model" };
  }
  if (name === "export") {
    if (!handlers.hasActiveSession) return { kind: "not-local" };
    // An empty conversation never reaches the save dialog: the caller
    // shows the "nothing to export" note instead.
    if (!handlers.hasExportableContent) return { kind: "export-empty" };
    const request = parseExportArgs(parsed.args);
    handlers.openExportDialog(request);
    return { kind: "export", request };
  }
  if (name === "scheduler") {
    handlers.openScheduler();
    return { kind: "scheduler" };
  }
  if (PLAN_COMMANDS.includes(name)) {
    // `/plan <goal>` is the whole gesture: the goal is in hand, so the
    // request goes into the transcript right away and the plan is read back
    // out of the reply. A bare `/plan` has nothing to plan yet, so it
    // arms the mode and the next message becomes the request.
    const goal = parsed.args.trim();
    if (!goal) {
      handlers.armUltraplanMode();
      return { kind: "ultraplan-mode" };
    }
    handlers.openUltraplan(goal);
    return { kind: "ultraplan", goal };
  }
  if (name === "agent_bbs") {
    handlers.openAgentBbs();
    return { kind: "agent-bbs" };
  }
  handlers.focusWorkspace();
  return { kind: "workspace" };
}

/**
 * The composer's submit decision. `sendText === null` means the text was
 * consumed locally: the composer clears the draft and nothing is sent to
 * the agent, so the message count stays where it was.
 */
export interface LocalCommandDispatch {
  outcome: LocalCommandOutcome;
  /** The text to send to the agent, or null when it stayed local. */
  sendText: string | null;
}

/**
 * Runs the local command and reports what (if anything) may be sent.
 * The caller sends `sendText` when it is not null — that is the single
 * place where "local command ⇒ no message" is decided.
 */
export function dispatchLocalCommand(
  text: string,
  handlers: LocalCommandHandlers,
): LocalCommandDispatch {
  const outcome = runLocalCommand(text, handlers);
  if (outcome.kind === "not-local") {
    // Natural language is an entry point, not a syntax to memorise: a
    // sentence that asks for a plan opens the plan card and asks the model
    // right away, instead of making the user arm a mode first.
    const intent = detectPlanIntent(text);
    if (intent) {
      // A sentence that names the goal is the request itself; nothing left
      // for a second gesture to decide. A bare "进入计划模式" arms the mode.
      if (intent.goal) handlers.openUltraplan(intent.goal);
      else handlers.armUltraplanMode();
      return { outcome: { kind: "ultraplan", goal: intent.goal }, sendText: null };
    }
    // Nothing said "plan", but the request itself may still be too big to
    // execute blind — and that judgement now belongs to the model, not to a
    // regex here. The message goes out as typed; if the model agrees it is a
    // multi-step job it answers with an `ultraplan` fence, and the composer
    // turns that into the same card (lib/use-volunteered-plan). Intercepting
    // first would make that judgement twice: once by a keyword list, once by
    // the model — and the keyword list, being blind to context, was wrong
    // often enough that every miss cost a wasted round trip.
  }
  return {
    outcome,
    sendText: outcome.kind === "not-local" ? text : null,
  };
}

/** The minimal shape `resolveModelPick` needs from an LLM option. */
export interface ModelPickCandidate {
  index: number;
  name?: string;
  displayName: string;
}

/**
 * Resolves `/model <name>` to one option of the current list. Returns
 * null for an empty or unknown query — the caller then opens the picker
 * instead of guessing.
 */
export function resolveModelPick(
  options: ModelPickCandidate[],
  query: string,
): ModelPickCandidate | null {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return null;
  const hit = options.find((option) =>
    `${option.name ?? option.displayName}`.toLowerCase().includes(wanted),
  );
  return hit ?? null;
}

/* ------------------------------------------------------------------ *
 * Export payloads
 * ------------------------------------------------------------------ */

export interface ExportMeta {
  sessionId: string;
  title: string;
  exportedAt: string;
  llmDisplayName?: string;
}

/** Turns that carry something a reader would miss if they were dropped. */
function isMeaningful(turn: Turn): boolean {
  if (turn.role === "user") return turn.content.trim().length > 0;
  if (turn.role === "agent") {
    return Boolean(turn.finalAnswer?.trim()) || turn.tools.length > 0;
  }
  return turn.content.trim().length > 0;
}

export function hasExportableContent(turns: Turn[]): boolean {
  return turns.some(isMeaningful);
}

export function selectTurnsForExport(turns: Turn[], scope: ExportScope): Turn[] {
  const meaningful = turns.filter(isMeaningful);
  if (scope === "all") return meaningful;
  return meaningful.slice(-RECENT_TURN_LIMIT);
}

function userBlock(turn: UserTurn): string {
  const lines = [`## 你`, "", turn.content.trim() || "(空)", ""];
  if (turn.attachments?.length) {
    lines.push("附件：");
    for (const attachment of turn.attachments) {
      lines.push(`- ${attachment.kind} · ${attachment.path}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function agentBlock(turn: AgentTurn): string {
  const lines: string[] = [`## Sirius`, ""];
  if (turn.thinking?.trim()) {
    lines.push("> 思考", `> ${turn.thinking.trim().replace(/\n/g, "\n> ")}`, "");
  }
  if (turn.tools.length) {
    lines.push("工具调用：");
    for (const tool of turn.tools) {
      const detail = tool.summary?.trim();
      lines.push(`- \`${tool.name}\`${detail ? ` · ${detail}` : ""}`);
    }
    lines.push("");
  }
  lines.push(turn.finalAnswer?.trim() || "(无最终答复)", "");
  return lines.join("\n");
}

function systemBlock(turn: SystemTurn): string {
  return [`## 系统`, "", `> ${turn.content.trim().replace(/\n/g, "\n> ")}`, ""].join(
    "\n",
  );
}

/** Markdown transcript: one section per turn, front matter at the top. */
export function turnsToMarkdown(turns: Turn[], meta: ExportMeta): string {
  const head = [
    `# ${meta.title || meta.sessionId}`,
    "",
    `- 会话：${meta.sessionId}`,
    `- 导出时间：${meta.exportedAt}`,
  ];
  if (meta.llmDisplayName) head.push(`- 模型：${meta.llmDisplayName}`);
  head.push("", "---", "");
  const body = turns.map((turn) => {
    if (turn.role === "user") return userBlock(turn);
    if (turn.role === "agent") return agentBlock(turn);
    return systemBlock(turn);
  });
  // One `---` per boundary keeps the sections visually separated in any
  // markdown renderer, not only the one that drew the header line.
  return `${head.join("\n")}\n${body.join("\n---\n\n")}`.trimEnd() + "\n";
}

/**
 * JSON transcript. Five top-level fields on purpose (sessionId, title,
 * exportedAt, llmDisplayName, turns) so the shape stays predictable for
 * scripts that read the file back.
 */
export function turnsToJson(turns: Turn[], meta: ExportMeta): string {
  return JSON.stringify(
    {
      sessionId: meta.sessionId,
      title: meta.title,
      exportedAt: meta.exportedAt,
      llmDisplayName: meta.llmDisplayName ?? null,
      turns,
    },
    null,
    2,
  );
}

/** Filesystem-safe name: keeps CJK, drops the characters that break paths. */
export function exportFileName(
  meta: ExportMeta,
  format: ExportFormat,
  now = new Date(),
): string {
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
  ].join("");
  const base = (meta.title || meta.sessionId || "session")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const ext = format === "json" ? "json" : "md";
  // The card asks for `galley-{title}-{YYYYMMDD-HHmm}.md`.
  return `galley-${base || "session"}-${stamp}.${ext}`;
}

/* ------------------------------------------------------------------ *
 * Export flow: save dialog → render → write
 * ------------------------------------------------------------------ */

export interface ExportDeps {
  /** Native save dialog; resolves to null when the user cancels. */
  saveDialog: (options: {
    defaultPath: string;
    filters: { name: string; extensions: string[] }[];
  }) => Promise<string | null>;
  /** Writes the rendered transcript to the chosen path. */
  writeTextFile: (path: string, content: string) => Promise<void>;
}

export type ExportFlowResult =
  | { kind: "empty" }
  | { kind: "cancelled" }
  | { kind: "saved"; fileName: string }
  | { kind: "write-denied" }
  | { kind: "save-failed"; message: string };

/**
 * The whole `/export` confirm sequence with the Tauri bits injected.
 * An empty conversation returns `empty` without ever touching the save
 * dialog; a refused write comes back as `write-denied` instead of a raw
 * fs error. The App only maps the outcome to toasts.
 */
export async function runExportFlow(options: {
  turns: Turn[];
  meta: ExportMeta;
  format: ExportFormat;
  scope: ExportScope;
  deps: ExportDeps;
}): Promise<ExportFlowResult> {
  const { turns, meta, format, scope, deps } = options;
  const selected = selectTurnsForExport(turns, scope);
  // Empty conversation: intercept before the dialog opens.
  if (selected.length === 0) return { kind: "empty" };
  let path: string | null;
  try {
    path = await deps.saveDialog({
      defaultPath: exportFileName(meta, format),
      filters:
        format === "json"
          ? [{ name: "JSON", extensions: ["json"] }]
          : [{ name: "Markdown", extensions: ["md"] }],
    });
  } catch (err) {
    return {
      kind: "save-failed",
      message: err instanceof Error ? err.message : String(err),
    };
  }
  // The user closed the dialog — nothing happened.
  if (!path) return { kind: "cancelled" };
  const content =
    format === "json"
      ? turnsToJson(selected, meta)
      : turnsToMarkdown(selected, meta);
  try {
    await deps.writeTextFile(path, content);
  } catch {
    return { kind: "write-denied" };
  }
  return { kind: "saved", fileName: path.split(/[\\/]/).pop() ?? path };
}
