import * as Popover from "@radix-ui/react-popover";
import {
  CaretUp,
  Infinity as InfinityIcon,
  ListChecks,
  Sparkle,
  Target,
  Users,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { GoalCeilingWheel } from "@/components/conversation/GoalCeilingWheel";
import { TooltipLabel } from "@/components/ui/tooltip";
import {
  modeParamLabel,
  useCopy,
  useModeUiCopy,
  type ModeUiCopy,
} from "@/lib/i18n";
import type { ModeId } from "@/lib/modes";
import { cn } from "@/lib/utils";

import {
  MODE_PARAM_SPECS,
  type ModeParamSpec,
  type ModeParams,
  type ModeParamValue,
} from "./composer-mode-model";

/**
 * Structured parameter row for armed composer modes (v1.4 TASK-015).
 *
 * `lib/modes.ts` stays UI-free on purpose: GA's slash builders each take a
 * single free-text argument, so the per-mode parameter declarations
 * (`mode.params[].kind` in the task card) live here — this file is the
 * allowed surface for them. When the message is sent, `composeModeArgTail`
 * folds the structured values into that free-text argument as `key=value`
 * tokens (see Composer's submit path). The declarations themselves live in
 * `composer-mode-model.ts` so this file exports components only.
 *
 * Layout follows the Goal eyebrow it generalizes (GoalRunMarkers.tsx
 * §100-115): mode name in brand uppercase on the left, controls on the
 * right, and a trailing X that disarms — the same effect as re-clicking
 * the menu entry.
 */

const MODE_ICONS = {
  goal: Target,
  plan: ListChecks,
  hive: Users,
  morphling: Sparkle,
  autorun: InfinityIcon,
} as const;

const MODE_NAME_KEYS = {
  goal: "modeGoalName",
  plan: "modePlanName",
  hive: "modeHiveName",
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
  const [open, setOpen] = useState(false);
  const minutes = typeof value === "number" ? value : null;
  const label = minutes === null ? mui.noLimit : `${minutes}m`;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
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
            onSelect={() => setOpen(false)}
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
  full,
}: {
  spec: ModeParamSpec;
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  mui: ModeUiCopy;
  full?: boolean;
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
        aria-label={spec.label ? modeParamLabel(mui, spec.label) : mui.workers}
        disabled={disabled}
        min={min}
        max={max}
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) => handle(e.target.value)}
        className={cn(INPUT_CLASSES, "tabular-nums", full ? "w-full" : "w-14")}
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
  spec,
  value,
  disabled,
  onChange,
  remotes,
  models,
  full,
  mui,
}: {
  spec: ModeParamSpec;
  value: ModeParamValue;
  disabled: boolean;
  onChange: (key: string, value: ModeParamValue) => void;
  remotes: readonly string[];
  models: readonly string[];
  full?: boolean;
  mui: ModeUiCopy;
}) {
  const isModel = spec.key === "model";
  const current = isModel
    ? typeof value === "string" && value !== ""
      ? value
      : "inherit"
    : typeof value === "string" && value !== ""
      ? value
      : "local";
  return (
    <select
      aria-label={
        spec.label
          ? modeParamLabel(mui, spec.label)
          : isModel
            ? mui.model
            : mui.machine
      }
      disabled={disabled}
      value={current}
      onChange={(e) => onChange(spec.key, e.target.value)}
      className={cn(INPUT_CLASSES, "cursor-pointer", full && "w-full")}
    >
      {isModel ? (
        <option value="inherit">{mui.modelInherit}</option>
      ) : (
        <option value="local">{mui.local}</option>
      )}
      {(isModel ? models : remotes).map((r) => (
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
      aria-label={spec.label ? mui[spec.label] : placeholder}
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

export function ParamControl(props: {
  spec: ModeParamSpec;
  params: ModeParams;
  onChange: (key: string, value: ModeParamValue) => void;
  disabled: boolean;
  remotes: readonly string[];
  models?: readonly string[];
  /** Second-level panel: controls stretch to the field column. */
  full?: boolean;
  mui: ModeUiCopy;
}) {
  const { spec, params, onChange, disabled, remotes, mui } = props;
  const models = props.models ?? [];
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
          full={props.full}
        />
      );
    case "select":
      return (
        <SelectControl
          spec={spec}
          value={value}
          disabled={disabled}
          onChange={onChange}
          remotes={remotes}
          models={models}
          full={props.full}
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
  onClear,
  disabled,
}: ComposerModeEyebrowProps) {
  const copy = useCopy();
  const mui = useModeUiCopy();
  const Icon = MODE_ICONS[mode];
  const specs = MODE_PARAM_SPECS[mode];
  const modeName: ReactNode = copy.composer[MODE_NAME_KEYS[mode]];
  // Read-only summary, not controls (user 2026-12-09): the fields are picked
  // in the menu's second step, and the strip above the input only reports
  // what was picked — 「工蜂数 3 · 工作机器 本机 · 工蜂模型 跟随本会话」.
  const summary = specs.flatMap((spec) => {
    const raw = params[spec.key] ?? null;
    if (spec.kind === "wheel") {
      // Goal's ceiling has no field caption; report it by its own label so
      // the strip reads 「时间上限 30m」 instead of a bare number.
      const minutes = typeof raw === "number" ? raw : null;
      return [
        `${copy.composer.goalCeilingLabel} ${
          minutes === null ? mui.noLimit : `${minutes}m`
        }`,
      ];
    }
    if (raw === null || raw === undefined || raw === "") return [];
    if (!spec.label) return [];
    let text: string;
    if (spec.optionsFrom === "models") {
      text = raw === "inherit" ? mui.modelInherit : String(raw);
    } else if (spec.optionsFrom === "remotes") {
      text = raw === "local" ? mui.local : String(raw);
    } else {
      text = String(raw);
    }
    return [`${modeParamLabel(mui, spec.label)} ${text}`];
  });
  return (
    <div className="mb-2 flex h-6 items-center gap-2" data-mode-eyebrow={mode}>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-brand-strong">
        <Icon size={12} weight="bold" />
        {modeName}
      </span>
      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        <span
          data-testid="mode-eyebrow-summary"
          className="min-w-0 truncate text-[11px] text-ink-soft"
        >
          {summary.join(" · ")}
        </span>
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
