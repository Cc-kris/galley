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

/** Field label key into ModeUiCopy — "工蜂数" / "工作机器" / "工蜂模型". */
export type ModeParamLabel = "workers" | "remote" | "model";

/** One eyebrow control, declared by kind (task card §1.3.1). */
export interface ModeParamSpec {
  key: string;
  kind: "wheel" | "number" | "select" | "text" | "script";
  /**
   * Human label for the field. Named fields are the ones the second-level
   * panel spells out (`工蜂数：3`); unnamed ones stay bare controls.
   */
  label?: ModeParamLabel;
  /** kind=number: inclusive clamp range. */
  min?: number;
  max?: number;
  /** kind=select: where the option list comes from. Default `remotes`. */
  optionsFrom?: "remotes" | "models";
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
  // Goal picks its ceiling in the menu's second step (2026-12-09 裁决 4);
  // the composer-top eyebrow only echoes the picked value afterwards.
  goal: [{ key: "budgetMinutes", kind: "wheel" }],
  // Plan / Morphling / Autorun take their whole instruction from the
  // composer body (2026-12-09 裁决 3): no second step, no field panel.
  // Whatever the user types is the argument.
  plan: [],
  hive: [
    { key: "workers", kind: "number", min: 1, max: 16, label: "workers" },
    { key: "remote", kind: "select", label: "remote", optionsFrom: "remotes" },
    { key: "model", kind: "select", label: "model", optionsFrom: "models" },
  ],
  morphling: [],
  autorun: [],
};

/** Modes that need the menu's second step at all (§3 of 2026-12-09). */
export function modeHasParamStep(mode: ModeId): boolean {
  return mode === "goal" || MODE_PARAM_SPECS[mode].length > 0;
}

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
    const text = String(value);
    // Model display names carry spaces ("Claude Sonnet 4.5"); quote them so the
    // engine's shlex-style split keeps the name in one token.
    tokens.push(
      key === "model" && /\s/.test(text)
        ? `${key}="${text.replace(/"/g, "")}"`
        : `${key}=${text}`,
    );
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
