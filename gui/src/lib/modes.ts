/**
 * Mode registry — the single source of truth for the execution modes that
 * live behind the Composer's mode button.
 *
 * Why a registry: the mode list shows up in the menu, in the armed eyebrow,
 * in the run marker, and in slash completion. Before this file each of those
 * grew its own copy of "which modes exist", so adding one mode meant four
 * edits and a silent drift bug when one was missed.
 *
 * Constraints that the types encode:
 * - `transport` distinguishes modes Galley runs natively (Goal: the score is
 *   Galley's own goal engine) from modes that are a GA-side prompt injection
 *   (`/hive`, `/conductor`, `/morphling`, `/autorun`). The GA side takes ONE
 *   optional free-text argument for every one of them (`slash_cmds.PALETTE_ENTRIES`),
 *   so the registry models exactly one arg — no fake worker-count knobs.
 * - Argument length caps are per mode: a hive target is a short label, while a
 *   conductor task is a sentence or two of work description.
 */

export const MODE_IDS = [
  "goal",
  "plan",
  "hive",
  "conductor",
  "morphling",
  "autorun",
] as const;

export type ModeId = (typeof MODE_IDS)[number];

export type ModeTransport = "native" | "ga-slash";

export interface ModeSpec {
  id: ModeId;
  transport: ModeTransport;
  /** Runtime prerequisite enforced by every mode-selection surface. */
  requires: "ga-runtime" | null;
  /** GA slash command without the leading slash; null for native modes. */
  command: string | null;
  /** Extra spellings the composer accepts for the same mode. The menu shows
   *  only `command`; aliases exist so an older habit (`/ultraplan`) keeps
   *  working instead of silently becoming an ordinary message. */
  aliases?: readonly string[];
  /** Longest accepted free-text argument (characters, after normalization). */
  maxArgLength: number;
}

export const MODES: readonly ModeSpec[] = [
  {
    id: "goal",
    transport: "native",
    requires: null,
    command: null,
    maxArgLength: 2000,
  },
  {
    // Plan is the one GA mode Galley answers locally: `/ultraplan` never
    // reaches the agent as text — App intercepts it and opens the
    // UltraPlan card (tasks you tick off, then feed back as execution
    // instructions). Keeping the transport as `ga-slash` means the
    // composer still serializes `/ultraplan <goal>` and the interceptor
    // sits on the one path every submit already takes.
    id: "plan",
    transport: "ga-slash",
    requires: "ga-runtime",
    command: "plan",
    aliases: ["ultraplan"],
    maxArgLength: 2000,
  },
  {
    id: "hive",
    transport: "ga-slash",
    requires: "ga-runtime",
    command: "hive",
    maxArgLength: 500,
  },
  {
    id: "conductor",
    transport: "ga-slash",
    requires: "ga-runtime",
    command: "conductor",
    maxArgLength: 4000,
  },
  {
    id: "morphling",
    transport: "ga-slash",
    requires: "ga-runtime",
    command: "morphling",
    maxArgLength: 1000,
  },
  {
    id: "autorun",
    transport: "ga-slash",
    requires: "ga-runtime",
    command: "autorun",
    maxArgLength: 2000,
  },
] as const;

const BY_ID: ReadonlyMap<ModeId, ModeSpec> = new Map(
  MODES.map((m) => [m.id, m]),
);

export function isModeId(value: unknown): value is ModeId {
  return typeof value === "string" && BY_ID.has(value as ModeId);
}

/** Throws on an unknown id: a typo in the menu must fail loudly at render
 *  time rather than silently fall back to Goal and run the wrong thing. */
export function getMode(id: ModeId): ModeSpec {
  const spec = BY_ID.get(id);
  if (!spec) throw new Error(`unknown mode: ${String(id)}`);
  return spec;
}

/**
 * Collapse an argument into the single-line form GA expects.
 *
 * The GA builders append the argument after a fixed prompt as one line
 * (`_tail(args_text)`), so a stray newline there splits the injected prompt
 * mid-sentence. Whitespace runs collapse, control characters go, ends trim.
 */
export function normalizeModeArg(raw: string | null | undefined): string {
  if (!raw) return "";
  // Code-point filter rather than a control-character regex: the intent is
  // "any C0/C1 control becomes a space", and saying it per code point keeps
  // `no-control-regex` (and readers) happy.
  const flattened = Array.from(raw, (ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f ? " " : ch;
  }).join("");
  return flattened.replace(/\s+/g, " ").trim();
}

export interface ModeInvocation {
  mode: ModeId;
  transport: ModeTransport;
  /** What the user's turn actually becomes: the Goal objective, or `/cmd arg`. */
  text: string;
}

export type SerializeResult =
  | { ok: true; invocation: ModeInvocation }
  | { ok: false; error: "arg_too_long"; limit: number };

export function serializeModeInvocation(
  id: ModeId,
  rawArg?: string | null,
): SerializeResult {
  const spec = getMode(id);
  const arg = normalizeModeArg(rawArg);
  if (arg.length > spec.maxArgLength) {
    return { ok: false, error: "arg_too_long", limit: spec.maxArgLength };
  }
  if (spec.transport === "native") {
    return {
      ok: true,
      invocation: { mode: id, transport: "native", text: arg },
    };
  }
  const text = arg ? `/${spec.command} ${arg}` : `/${spec.command}`;
  return { ok: true, invocation: { mode: id, transport: "ga-slash", text } };
}

/** The `/cmd` head for a mode, or null when the mode is native. */
export function slashForMode(id: ModeId): string | null {
  const command = getMode(id).command;
  return command ? `/${command}` : null;
}

/** Every spelling that selects a mode: the canonical command plus aliases. */
export function commandNamesFor(id: ModeId): string[] {
  const spec = getMode(id);
  if (!spec.command) return [];
  return [spec.command, ...(spec.aliases ?? [])];
}

export interface ParsedModeSlash {
  mode: ModeId;
  arg: string;
}

/**
 * Recognize a mode command typed into the Composer.
 *
 * Requires the slash at index 0 (leading whitespace means the user typed a
 * sentence, not a command) and a word boundary after the command, so
 * `/hiveworker` is not `/hive` + `worker`.
 */
export function parseModeSlash(input: string): ParsedModeSlash | null {
  if (!input.startsWith("/")) return null;
  const body = input.slice(1);
  const match = /^([a-z]+)(?:\s+([\s\S]*))?$/.exec(body);
  if (!match) return null;
  const [, command, rest] = match;
  const spec = MODES.find(
    (m) => m.command === command || (m.aliases ?? []).includes(command),
  );
  if (!spec) return null;
  return { mode: spec.id, arg: normalizeModeArg(rest) };
}
