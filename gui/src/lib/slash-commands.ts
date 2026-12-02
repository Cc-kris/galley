import type { AppCopy } from "@/i18n/types";
import { MODES } from "@/lib/modes";

/**
 * Slash-command registry — one place that knows which `/commands` exist.
 *
 * Why: the completion menu, the copy, and any future handler all need the
 * same list. Before this file the names were typed by hand in components,
 * so a new command meant hunting for every literal `/continue`.
 *
 * The GUI does not execute commands: it only completes names into the
 * composer. Execution stays on the GA side, which parses the same text, so
 * `/continue` means exactly one thing no matter who reads it.
 */

export type SlashCommandSource = "native" | "ga" | "mode";

/** Keys into `copy.slash`; keeps the copy table flat and greppable. */
export type SlashDescKey =
  | "continue"
  | "review"
  | "model"
  | "export"
  | "workspace"
  | "scheduler"
  | "ultraplan"
  | "agentBbs"
  | "update"
  | "autorun"
  | "morphling"
  | "hive"
  | "conductor";

export interface SlashCommand {
  /** Command name without the leading slash, e.g. "continue". */
  name: string;
  /** Argument hint shown after the name; "" when the command takes none. */
  argsHint: string;
  descKey: SlashDescKey;
  source: SlashCommandSource;
  /** Set when the command needs a runtime that may be absent. */
  disabledReason?: "ga-runtime" | null;
}

/** Commands Galley handles itself. */
export const NATIVE_COMMANDS: readonly SlashCommand[] = [
  { name: "continue", argsHint: "[target]", descKey: "continue", source: "native" },
  { name: "review", argsHint: "", descKey: "review", source: "native" },
  { name: "model", argsHint: "[name]", descKey: "model", source: "native" },
  { name: "export", argsHint: "", descKey: "export", source: "native" },
  { name: "workspace", argsHint: "[path]", descKey: "workspace", source: "native" },
  { name: "scheduler", argsHint: "", descKey: "scheduler", source: "native" },
  { name: "ultraplan", argsHint: "[goal]", descKey: "ultraplan", source: "native" },
  { name: "agent_bbs", argsHint: "", descKey: "agentBbs", source: "native" },
];

/** Commands the GA runtime implements. */
export const GA_COMMANDS: readonly SlashCommand[] = [
  { name: "update", argsHint: "", descKey: "update", source: "ga" },
  { name: "autorun", argsHint: "[task]", descKey: "autorun", source: "ga" },
  { name: "morphling", argsHint: "[target]", descKey: "morphling", source: "ga" },
];

/**
 * Mode commands come from the mode registry (lib/modes.ts) rather than
 * being listed again here; `goal` is native (no slash) and the rest are
 * GA slash injections. Names already present above are dropped later, so
 * a mode can never shadow a native command.
 */
export const MODE_COMMANDS: readonly SlashCommand[] = MODES.flatMap((mode) => {
  if (!mode.command) return [];
  const descKey = mode.id as SlashDescKey;
  const argsHint = mode.maxArgLength > 0 ? "[args]" : "";
  return [{ name: mode.command, argsHint, descKey, source: "mode" as const }];
});

/**
 * Merge order is native → ga → mode, first name wins. That order is the
 * priority contract: a mode may never take a name Galley itself owns.
 */
export function getSlashCommands(): SlashCommand[] {
  const merged: SlashCommand[] = [];
  const seen = new Set<string>();
  for (const command of [...NATIVE_COMMANDS, ...GA_COMMANDS, ...MODE_COMMANDS]) {
    if (seen.has(command.name)) continue;
    seen.add(command.name);
    merged.push(command);
  }
  return merged;
}

/**
 * Match for the completion menu.
 *
 * Prefix hits come before substring hits (typing `/co` should surface
 * `continue` above anything that merely contains "co"), and each group is
 * sorted by name so the list is stable across renders and locales.
 */
export function filterCommands(
  commands: readonly SlashCommand[],
  query: string,
): SlashCommand[] {
  const needle = query.replace(/^\//, "").trim().toLowerCase();
  if (!needle) return [...commands].sort((a, b) => a.name.localeCompare(b.name));
  const prefix: SlashCommand[] = [];
  const contains: SlashCommand[] = [];
  for (const command of commands) {
    const name = command.name.toLowerCase();
    if (name.startsWith(needle)) prefix.push(command);
    else if (name.includes(needle)) contains.push(command);
  }
  const byName = (a: SlashCommand, b: SlashCommand) => a.name.localeCompare(b.name);
  return [...prefix.sort(byName), ...contains.sort(byName)];
}

/** Localized one-liner for a command, resolved from the flat copy table. */
export function describeCommand(copy: AppCopy, key: SlashDescKey): string {
  const table = copy.slash;
  switch (key) {
    case "continue":
      return table.descContinue;
    case "review":
      return table.descReview;
    case "model":
      return table.descModel;
    case "export":
      return table.descExport;
    case "workspace":
      return table.descWorkspace;
    case "scheduler":
      return table.descScheduler;
    case "ultraplan":
      return table.descUltraplan;
    case "agentBbs":
      return table.descAgentBbs;
    case "update":
      return table.descUpdate;
    case "autorun":
      return table.descAutorun;
    case "morphling":
      return table.descMorphling;
    case "hive":
      return table.descHive;
    case "conductor":
      return table.descConductor;
  }
}

export interface SlashToken {
  /** Text typed after the slash, e.g. "co" for "/co". */
  query: string;
  /** Start offset of the token (the slash). */
  start: number;
}

const TOKEN_BREAK = /[\s\n]/;

/**
 * The slash token containing `caret`, or null.
 *
 * Rules that keep this from firing on ordinary text: the slash must be at
 * the start of the line or right after whitespace, and the token may not
 * contain whitespace (so `/ ` stops matching the moment a space is typed).
 */
export function slashTokenAt(text: string, caret: number): SlashToken | null {
  const clamped = Math.max(0, Math.min(caret, text.length));
  let start = clamped;
  while (start > 0 && !TOKEN_BREAK.test(text[start - 1])) start -= 1;
  const token = text.slice(start, clamped);
  if (!token.startsWith("/")) return null;
  // "/" alone is the trigger; "/ x" is ordinary text because the token
  // cannot contain a space, so a trailing space yields no token at all.
  return { query: token.slice(1), start };
}

/** Replace the slash token at `start` with `/<name> ` and return the result. */
export function applyCommandFill(
  text: string,
  start: number,
  name: string,
): { text: string; caret: number } {
  const head = text.slice(0, start);
  const filled = `${head}/${name} `;
  return { text: filled, caret: filled.length };
}

export type SlashMenuKeyAction =
  | { type: "move"; index: number }
  | { type: "fill"; index: number }
  | { type: "close" }
  | null;

/**
 * What a key means while the menu is open.
 *
 * Enter fills rather than sends: with a list on screen the user has clearly
 * not finished choosing. Escape closes and leaves the text alone, so a
 * second Enter sends the command as ordinary text — the GUI never executes
 * a slash command, GA parses it.
 */
export function menuKeyAction(
  key: string,
  activeIndex: number,
  count: number,
): SlashMenuKeyAction {
  if (count === 0) return key === "Escape" ? { type: "close" } : null;
  switch (key) {
    case "ArrowDown":
      return { type: "move", index: (activeIndex + 1) % count };
    case "ArrowUp":
      return { type: "move", index: (activeIndex - 1 + count) % count };
    case "Tab":
    case "Enter":
      return { type: "fill", index: activeIndex };
    case "Escape":
      return { type: "close" };
    default:
      return null;
  }
}

/**
 * Whether the completion list should be on screen.
 *
 * IME first: while a candidate window is up its own Enter/arrow keys must
 * not be read as menu navigation, and popping a list mid-composition
 * would break the word being typed.
 */
export function shouldShowSlashMenu(
  text: string,
  caret: number,
  composing: boolean,
): boolean {
  if (composing) return false;
  return slashTokenAt(text, caret) !== null;
}
