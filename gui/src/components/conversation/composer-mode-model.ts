/**
 * Mode-parameter model shared by the composer eyebrow and its tests.
 *
 * Kept out of the component file so that module exports only components —
 * fast refresh stays reliable, and the folding rule below can be unit-tested
 * without mounting React.
 */

import type { ModeId } from "@/lib/modes";

/** Value carried by one mode parameter. `null` = unset / 不限. */
export type ModeParamValue = string | number | null;
/** Structured parameter bag for the currently armed mode. */
export type ModeParams = Record<string, ModeParamValue>;

/** One eyebrow control, declared by kind (task card §1.3.1). */
export interface ModeParamSpec {
  key: string;
  kind: "wheel" | "number" | "select" | "text" | "script";
  /** kind=number: inclusive clamp range. */
  min?: number;
  max?: number;
  /** Placeholder copy key into ModeUiCopy. */
  placeholder?: "urlOrSkill" | "optional" | "taskName";
  /** Static Tailwind width class — literal, never templated (TW JIT). */
  widthClass?: string;
}

/**
 * Per-mode parameter specs. GA has no typed params, so `hive.workers` is
 * the only required one and falls back to 3 at send time (§1.5); the
 * select's remote list arrives as a prop (empty means 本机-only, not an
 * error).
 */
export const MODE_PARAM_SPECS: Record<ModeId, readonly ModeParamSpec[]> = {
  goal: [{ key: "budgetMinutes", kind: "wheel" }],
  // Plan carries its objective in the composer body / mode arg; the card
  // that opens has its own goal field, so the eyebrow adds no control.
  plan: [],
  hive: [
    { key: "workers", kind: "number", min: 1, max: 16 },
    { key: "remote", kind: "select" },
  ],
  conductor: [
    {
      key: "taskName",
      kind: "text",
      widthClass: "w-[120px]",
      placeholder: "taskName",
    },
    { key: "script", kind: "script" },
  ],
  morphling: [
    {
      key: "target",
      kind: "text",
      widthClass: "w-[160px]",
      placeholder: "urlOrSkill",
    },
  ],
  autorun: [
    {
      key: "seed",
      kind: "text",
      widthClass: "w-[120px]",
      placeholder: "optional",
    },
  ],
};

/**
 * Fold the armed invocation into the single free-text argument GA expects.
 *
 * Three sources contribute, in reading order: the eyebrow's free-text
 * parameter box (`modeArg`), the composer draft the user typed, and the
 * structured `key=value` tokens. The draft must be here — for `hive` there
 * is no `target` param at all, so the composer body is the only place a
 * cluster goal can come from; dropping it left `/hive workers=3` with no
 * objective at all.
 */
export function composeModeInvocationArg(
  mode: ModeId,
  params: ModeParams,
  modeArg: string,
  draft: string,
): string {
  return [
    (modeArg ?? "").trim(),
    (draft ?? "").trim(),
    composeModeArgTail(mode, params),
  ]
    .filter(Boolean)
    .join(" ");
}

export function composeModeArgTail(mode: ModeId, params: ModeParams): string {
  if (mode === "goal") return "";
  const tokens: string[] = [];
  const push = (key: string, value: ModeParamValue) => {
    if (value === null || value === undefined || value === "") return;
    tokens.push(`${key}=${String(value)}`);
  };
  if (mode === "hive") {
    const raw = params.workers;
    const n =
      typeof raw === "number"
        ? raw
        : raw === null || raw === undefined || raw === ""
          ? NaN
          : Number(raw);
    push("workers", Number.isFinite(n) && n >= 1 ? Math.round(n) : 3);
  }
  for (const spec of MODE_PARAM_SPECS[mode]) {
    if (spec.kind === "wheel") continue;
    // `workers` was already emitted above with its 3-worker fallback.
    if (mode === "hive" && spec.key === "workers") continue;
    push(spec.key, params[spec.key] ?? null);
  }
  return tokens.join(" ");
}
