import * as Popover from "@radix-ui/react-popover";
import {
  CaretUp,
  FlowArrow,
  Infinity as InfinityIcon,
  Sparkle,
  Target,
  Users,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { GoalCeilingWheel } from "@/components/conversation/GoalCeilingWheel";
import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy, useModeUiCopy, type ModeUiCopy } from "@/lib/i18n";
import type { ModeId } from "@/lib/modes";
import { cn } from "@/lib/utils";

/**
 * Structured parameter row for armed composer modes (v1.4 TASK-015).
 *
 * `lib/modes.ts` stays UI-free on purpose: GA's slash builders each take a
 * single free-text argument, so the per-mode parameter declarations
 * (`mode.params[].kind` in the task card) live here — this file is the
 * allowed surface for them. When the message is sent, `composeModeArgTail`
 * folds the structured values into that free-text argument as `key=value`
 * tokens (see Composer's submit path).
 *
 * Layout follows the Goal eyebrow it generalizes (GoalRunMarkers.tsx
 * §100-115): mode name in brand uppercase on the left, controls on the
 * right, and a trailing X that disarms — the same effect as re-clicking
 * the menu entry.
 */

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

const MODE_ICONS = {
  goal: Target,
  hive: Users,
  conductor: FlowArrow,
  morphling: Sparkle,
  autorun: InfinityIcon,
} as const;

const MODE_NAME_KEYS = {
  goal: "modeGoalName",
  hive: "modeHiveName",
  conductor: "modeConductorName",
  morphling: "modeMorphlingName",
  autorun: "modeAutorunName",
} as const;

/** Hard cap shared by all free-text params (§1.4: >200 字截断). */
const TEXT_MAX_CHARS = 200;

/**
 * Fold structured params into the single free-text argument GA's builders
 * accept. Empty/optional values are dropped; hive's worker count falls
 * back to 3 when unset so a bare `/hive` never blocks sending (§1.5).
 */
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

const PILL_CLASSES = cn(
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-sm px-1.5 text-[11px] text-ink-muted",
  "transition-none outline-none hover:bg-hover hover:text-ink",
  "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent disabled:hover:text-ink-muted",
);

const INPUT_CLASSES = cn(
  "h-6 rounded-sm border border-line bg-elevated px-1.5 text-[11px] text-ink outline-none",
  "transition-none placeholder:text-ink-muted/60",
  "disabled:cursor-not-allowed disabled:opacity-60",
);

const POPOVER_CLASSES =
  "galley-pop-in z-50 rounded-md border border-line bg-elevated p-1 shadow-elevated outline-none";

function WheelControl({
  value,
  disabled,
  onChange,
}: {
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
}) {
  const copy = useCopy();
  const mui = useModeUiCopy();
  const minutes = typeof value === "number" ? value : null;
  const label = minutes === null ? mui.noLimit : `${minutes}m`;
  return (
    <Popover.Root>
      <TooltipLabel text={copy.composer.goalCeilingTooltip}>
        <Popover.Trigger asChild>
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label={copy.composer.goalCeilingLabel}
            className={PILL_CLASSES}
          >
            <span>{label}</span>
            <CaretUp size={10} weight="thin" className="text-ink-muted" />
          </button>
        </Popover.Trigger>
      </TooltipLabel>
      <Popover.Portal>
        <Popover.Content
          align="end"
          side="top"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={POPOVER_CLASSES}
        >
          <GoalCeilingWheel
            value={minutes}
            onChange={(next) => onChange("budgetMinutes", next)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NumberControl({
  spec,
  value,
  disabled,
  onChange,
  mui,
}: {
  spec: ModeParamSpec;
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  mui: ModeUiCopy;
}) {
  const min = spec.min ?? 1;
  const max = spec.max ?? 16;
  const [hint, setHint] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );
  const handle = (raw: string) => {
    if (raw === "") {
      onChange(spec.key, null);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    if (n < min || n > max) {
      // 越界 clamp 到 min/max，并在控件旁显示 1.5 秒提示（§1.4）。
      onChange(spec.key, Math.min(max, Math.max(min, Math.round(n))));
      setHint(mui.rangeHint(min, max));
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setHint(null), 1500);
    } else {
      onChange(spec.key, Math.round(n));
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        aria-label={mui.workers}
        disabled={disabled}
        min={min}
        max={max}
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) => handle(e.target.value)}
        className={cn(INPUT_CLASSES, "w-14 tabular-nums")}
      />
      {hint && (
        <span className="text-[10.5px] leading-none text-ink-muted" role="status">
          {hint}
        </span>
      )}
    </span>
  );
}

function SelectControl({
  value,
  disabled,
  onChange,
  remotes,
  mui,
}: {
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  remotes: readonly string[];
  mui: ModeUiCopy;
}) {
  const current = typeof value === "string" && value !== "" ? value : "local";
  return (
    <select
      aria-label={mui.remote}
      disabled={disabled}
      value={current}
      onChange={(e) => onChange("remote", e.target.value)}
      className={cn(INPUT_CLASSES, "cursor-pointer")}
    >
      <option value="local">{mui.local}</option>
      {remotes.map((r) => (
        <option key={r} value={r}>
          {r}
        </option>
      ))}
    </select>
  );
}

function TextControl({
  spec,
  value,
  disabled,
  onChange,
  mui,
}: {
  spec: ModeParamSpec;
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  mui: ModeUiCopy;
}) {
  const placeholder = spec.placeholder ? mui[spec.placeholder] : undefined;
  return (
    <input
      type="text"
      aria-label={placeholder}
      disabled={disabled}
      placeholder={placeholder}
      value={typeof value === "string" ? value : ""}
      onChange={(e) =>
        onChange(spec.key, e.target.value.slice(0, TEXT_MAX_CHARS))
      }
      className={cn(INPUT_CLASSES, spec.widthClass ?? "w-24")}
    />
  );
}

/** Conductor's 剧本：pill opens a small popover with a multiline textarea. */
function ScriptControl({
  value,
  disabled,
  onChange,
  mui,
}: {
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  mui: ModeUiCopy;
}) {
  const [open, setOpen] = useState(false);
  const text = typeof value === "string" ? value : "";
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={mui.script}
          className={cn(PILL_CLASSES, text !== "" && "text-ink")}
        >
          <span>{mui.script}</span>
          <CaretUp size={10} weight="thin" className="text-ink-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          side="top"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={POPOVER_CLASSES}
        >
          <textarea
            rows={3}
            aria-label={mui.script}
            disabled={disabled}
            placeholder={mui.script}
            value={text}
            onChange={(e) =>
              onChange("script", e.target.value.slice(0, TEXT_MAX_CHARS))
            }
            className="w-[240px] resize-none rounded-sm border border-line bg-elevated p-1.5 text-[11px] leading-snug text-ink outline-none transition-none placeholder:text-ink-muted/60"
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ParamControl(props: {
  spec: ModeParamSpec;
  params: ModeParams;
  onChange: (key: string, value: ModeParamValue) => void;
  disabled: boolean;
  remotes: readonly string[];
  mui: ModeUiCopy;
}) {
  const { spec, params, onChange, disabled, remotes, mui } = props;
  const value = params[spec.key] ?? null;
  switch (spec.kind) {
    case "wheel":
      return (
        <WheelControl value={value} disabled={disabled} onChange={onChange} />
      );
    case "number":
      return (
        <NumberControl
          spec={spec}
          value={value}
          disabled={disabled}
          onChange={onChange}
          mui={mui}
        />
      );
    case "select":
      return (
        <SelectControl
          value={value}
          disabled={disabled}
          onChange={onChange}
          remotes={remotes}
          mui={mui}
        />
      );
    case "text":
      return (
        <TextControl
          spec={spec}
          value={value}
          disabled={disabled}
          onChange={onChange}
          mui={mui}
        />
      );
    case "script":
      return (
        <ScriptControl
          value={value}
          disabled={disabled}
          onChange={onChange}
          mui={mui}
        />
      );
  }
}

export interface ComposerModeEyebrowProps {
  mode: ModeId;
  params: ModeParams;
  /** One structured param changed. */
  onChange: (key: string, value: ModeParamValue) => void;
  /** The trailing X: disarm — same as re-clicking the menu entry. */
  onClear: () => void;
  disabled: boolean;
  /** Hive remotes for the select; empty → only 本机 (§1.5, not an error). */
  remotes?: readonly string[];
}

export function ComposerModeEyebrow({
  mode,
  params,
  onChange,
  onClear,
  disabled,
  remotes = [],
}: ComposerModeEyebrowProps) {
  const copy = useCopy();
  const mui = useModeUiCopy();
  const Icon = MODE_ICONS[mode];
  const specs = MODE_PARAM_SPECS[mode];
  const modeName: ReactNode = copy.composer[MODE_NAME_KEYS[mode]];
  return (
    <div className="mb-2 flex h-6 items-center gap-2" data-mode-eyebrow={mode}>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-brand-strong">
        <Icon size={12} weight="bold" />
        {modeName}
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        {specs.map((spec) => (
          <ParamControl
            key={spec.key}
            spec={spec}
            params={params}
            onChange={onChange}
            disabled={disabled}
            remotes={remotes}
            mui={mui}
          />
        ))}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={copy.composer.modeDisarm}
          data-testid="mode-eyebrow-clear"
          onClick={onClear}
          className={cn(
            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-muted outline-none",
            "transition-none hover:bg-hover hover:text-ink",
            "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent",
          )}
        >
          <X size={11} weight="bold" />
        </button>
      </div>
    </div>
  );
}
