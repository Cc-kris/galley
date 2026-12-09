import * as Popover from "@radix-ui/react-popover";
import { CaretLeft, Check, CircleNotch, Target } from "@phosphor-icons/react";
import { useState } from "react";

import { ParamControl } from "@/components/conversation/ComposerModeEyebrow";
import { GoalCeilingWheel } from "@/components/conversation/GoalCeilingWheel";
import {
  COMPOSER_GOAL_BUTTON_ARMED,
  COMPOSER_TERTIARY_ICON_BUTTON,
} from "@/components/conversation/composer-styles";
import {
  MODE_PARAM_SPECS,
  modeHasParamStep,
  type ModeParams,
  type ModeParamValue,
} from "@/components/conversation/composer-mode-model";
import { TooltipLabel } from "@/components/ui/tooltip";
import type { AppCopy } from "@/i18n/types";
import { modeParamLabel, useCopy, useModeUiCopy } from "@/lib/i18n";
import { MODE_IDS, getMode, type ModeId } from "@/lib/modes";
import { cn } from "@/lib/utils";

/**
 * Single entry point for every execution mode the composer can run in.
 *
 * Before this component each mode had its own affordance: a Goal chip, a
 * `/hive` typed by hand, a `/conductor` memorised from docs. They now hang
 * off one button — the former Goal toggle — so "which modes exist" is
 * answered by the registry in `lib/modes.ts` and nowhere else.
 *
 * Two steps, not one (§ user 2026-12-09):
 *   1. pick a mode;
 *   2. pick that mode's parameters — 工蜂数 / 工作机器 / 工蜂模型 for hive —
 *      each field captioned, instead of a bare row of unlabelled pills
 *      squeezed into the composer.
 * The armed summary then sits above the input, next to the mode name.
 *
 * The menu never submits on its own: it reports the armed mode upward and
 * the composer decides how to send it (native goal vs `/slash` text).
 */

interface ModeDescription {
  name: string;
  desc: string;
  hint: string;
}

function describeModes(copy: AppCopy): Record<ModeId, ModeDescription> {
  return {
    goal: {
      name: copy.composer.modeGoalName,
      desc: copy.composer.modeGoalDesc,
      hint: copy.composer.modeGoalArgHint,
    },
    plan: {
      name: copy.composer.modePlanName,
      desc: copy.composer.modePlanDesc,
      hint: copy.composer.modePlanArgHint,
    },
    hive: {
      name: copy.composer.modeHiveName,
      desc: copy.composer.modeHiveDesc,
      hint: copy.composer.modeHiveArgHint,
    },
    morphling: {
      name: copy.composer.modeMorphlingName,
      desc: copy.composer.modeMorphlingDesc,
      hint: copy.composer.modeMorphlingArgHint,
    },
    autorun: {
      name: copy.composer.modeAutorunName,
      desc: copy.composer.modeAutorunDesc,
      hint: copy.composer.modeAutorunArgHint,
    },
  };
}

/** Draft edit kept next to the props it was seeded from. */
interface ModeDraft {
  seed: string;
  mode: ModeId | null;
  arg: string;
}

export interface ComposerModeMenuProps {
  /** Mode currently armed on the composer, or null for plain chat. */
  armedMode: ModeId | null;
  /** Free-text argument carried by the armed mode. */
  modeArg: string;
  /** Structured parameters of the armed mode. */
  modeParams?: ModeParams;
  /** Busy sessions cannot change modes mid-run. */
  disabled: boolean;
  /** Whether the active session's GA bridge is connected. */
  gaRuntimeReady?: boolean;
  /** Hive remotes; empty means 本机 only. */
  remotes?: readonly string[];
  /** Models a hive worker may run on. */
  models?: readonly string[];
  onArm: (mode: ModeId, arg: string, params: ModeParams) => void;
  onDisarm: () => void;
  /** Parameter edits from the second step (live, before 启用). */
  onParamsChange?: (params: ModeParams) => void;
}

export function ComposerModeMenu({
  armedMode,
  modeArg,
  modeParams,
  disabled,
  gaRuntimeReady = false,
  remotes = [],
  models = [],
  onArm,
  onDisarm,
  onParamsChange,
}: ComposerModeMenuProps) {
  const copy = useCopy();
  const mui = useModeUiCopy();
  const descriptions = describeModes(copy);
  const [open, setOpen] = useState(false);
  // `step` is reset whenever the popover closes, so reopening always starts
  // at the mode list.
  const [step, setStep] = useState<"list" | "params">("list");
  // The draft is keyed by the props it was seeded from. When the composer
  // arms a different mode from outside (e.g. the run finished and it dropped
  // back to plain chat), the seed stops matching and the draft falls back to
  // the props on the next render — no effect, no cascading render.
  const [draft, setDraft] = useState<ModeDraft | null>(null);
  const seed = `${armedMode ?? ""}|${modeArg}`;
  const kept = draft && draft.seed === seed ? draft : null;
  const draftMode = kept ? kept.mode : armedMode;
  const draftArg = kept ? kept.arg : modeArg;
  const patchDraft = (next: Partial<Omit<ModeDraft, "seed">>) => {
    setDraft({
      seed,
      mode: next.mode !== undefined ? next.mode : draftMode,
      arg: next.arg !== undefined ? next.arg : draftArg,
    });
  };
  // Parameters are edited locally first so that 启用 carries exactly what the
  // user picked — even when the host has not round-tripped them back yet. The
  // local draft reseeds whenever the host's bag changes underneath (disarm
  // clears it, another surface edits it).
  const hostParams: ModeParams = modeParams ?? {};
  const hostSeed = JSON.stringify(hostParams);
  const [localParams, setLocalParams] = useState<{ seed: string; bag: ModeParams } | null>(
    null,
  );
  const params: ModeParams =
    localParams && localParams.seed === hostSeed ? localParams.bag : hostParams;
  const setParam = (key: string, value: ModeParamValue) => {
    const next = { ...params, [key]: value };
    setLocalParams({ seed: hostSeed, bag: next });
    onParamsChange?.(next);
  };

  const armedLabel = armedMode ? descriptions[armedMode].name : null;
  // Each mode carries its own ceiling: `/hive` targets are short, a
  // `/conductor` task description is not.
  const argLimit = draftMode ? getMode(draftMode).maxArgLength : 0;
  const tooLong = draftArg.length > argLimit;
  // Free-text objective: only `/hive` carries an optional target in the
  // menu; plan / morphling / autorun read their whole instruction from the
  // composer body (§3 of 2026-12-09), and goal has none.
  const needsArg = draftMode === "hive";
  const specs = draftMode ? MODE_PARAM_SPECS[draftMode] : [];
  // Re-arming the mode that is already armed would only reset the parameter
  // object (the composer owns it), so the second step hides 启用 and offers
  // 退出模式 instead. Parameter edits go up live while armed.
  const alreadyArmed = armedMode !== null && armedMode === draftMode;
  const canArm = draftMode !== null && !tooLong && !disabled;

  const handleArm = () => {
    if (!draftMode || !canArm) return;
    onArm(draftMode, draftArg, params);
    setOpen(false);
  };

  /** Going forward: the list hands the chosen mode to the parameter step. */
  const enterParams = (id: ModeId) => {
    patchDraft({ mode: id, arg: draftMode === id ? draftArg : "" });
    setStep("params");
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setStep("list");
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <TooltipLabel
        text={
          armedLabel
            ? `${copy.composer.modeArmedPrefix}：${armedLabel}`
            : copy.composer.modeEntryTooltip
        }
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={copy.composer.modeEntryTooltip}
            aria-haspopup="menu"
            aria-expanded={open}
            className={cn(
              COMPOSER_TERTIARY_ICON_BUTTON,
              armedMode && COMPOSER_GOAL_BUTTON_ARMED,
            )}
          >
            <Target size={16} weight={armedMode ? "fill" : "regular"} />
          </button>
        </Popover.Trigger>
      </TooltipLabel>
      <Popover.Portal>
        <Popover.Content
          side="top"
          // Right edge sits on the trigger's right edge: the popover grows
          // leftward from the mode icon, never past it (§2 of 2026-12-09).
          align="end"
          sideOffset={8}
          className="galley-pop-in z-50 w-[300px] rounded-md border border-line bg-elevated p-1 shadow-elevated outline-none"
        >
          {step === "list" ? (
            <div
              role="menu"
              aria-label={copy.composer.modeMenuTitle}
              className="flex flex-col"
            >
              {MODE_IDS.map((id) => {
                const selected = draftMode === id;
                const active = armedMode === id;
                const runtimeBlocked =
                  getMode(id).requires === "ga-runtime" && !gaRuntimeReady;
                const busy = disabled;
                const unavailable = runtimeBlocked || busy;
                const tooltip = busy
                  ? copy.composer.modeSwitchBlocked
                  : runtimeBlocked
                    ? copy.composer.modeRequiresRuntime
                    : descriptions[id].desc;
                return (
                  <TooltipLabel key={id} text={tooltip} side="right">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      aria-disabled={unavailable}
                      title={tooltip}
                      data-mode-id={id}
                      onKeyDown={(event) => {
                        if (
                          unavailable &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                        }
                      }}
                      onClick={() => {
                        if (unavailable) return;
                        // Two shapes only (2026-12-09): goal picks its time
                        // ceiling and hive picks 工蜂数 / 工作机器 / 工蜂模型 in
                        // this menu's second step; plan / 吞噬 / 自主运行 take
                        // their whole instruction from the composer body, so
                        // they arm immediately with no second step at all.
                        if (!modeHasParamStep(id)) {
                          patchDraft({ mode: id, arg: "" });
                          onArm(id, "", {});
                          setOpen(false);
                          return;
                        }
                        enterParams(id);
                      }}
                      className={cn(
                        "flex w-full items-start gap-2 rounded px-2 py-1.5 text-left",
                        "transition-colors",
                        selected ? "bg-hover" : "hover:bg-hover",
                        unavailable &&
                          "cursor-not-allowed opacity-45 hover:bg-transparent",
                      )}
                    >
                      <span className="mt-0.5 flex h-3 w-3 shrink-0 items-center justify-center">
                        {selected ? (
                          <Check size={12} className="text-brand" />
                        ) : (
                          <span className="h-1 w-1 rounded-full bg-ink-soft/40" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5">
                          <span className="text-[12px] font-medium text-ink">
                            {descriptions[id].name}
                          </span>
                          {active && (
                            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-brand">
                              {busy && (
                                <CircleNotch
                                  size={10}
                                  className="animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              {busy
                                ? copy.conversation.running
                                : copy.composer.modeArmedPrefix}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-ink-soft">
                          {descriptions[id].desc}
                        </span>
                      </span>
                    </button>
                  </TooltipLabel>
                );
              })}
            </div>
          ) : (
            draftMode && (
              <div className="flex flex-col">
                <div className="flex items-start gap-1 pb-1">
                  <button
                    type="button"
                    aria-label={copy.composer.modeBack}
                    onClick={() => setStep("list")}
                    className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-muted hover:bg-hover hover:text-ink"
                  >
                    <CaretLeft size={11} weight="bold" />
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium text-ink">
                      {descriptions[draftMode].name}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-ink-soft">
                      {descriptions[draftMode].desc}
                    </span>
                  </span>
                </div>

                {specs.length > 0 && (
                  <div className="mt-1 flex flex-col gap-1.5 border-t border-line px-1 pt-2">
                    {draftMode === "goal" ? (
                      // Goal's only field is the ceiling wheel; it lives here
                      // now instead of the composer strip (§4 of 2026-12-09).
                      // Rendered inline — a Popover inside the Popover would
                      // fight for focus.
                      <div className="flex items-start gap-2 text-[11px] text-ink-soft">
                        <span className="w-[62px] shrink-0 pt-1">
                          {copy.composer.goalCeilingLabel}：
                        </span>
                        <span className="min-w-0 flex-1">
                          <GoalCeilingWheel
                            value={
                              typeof params.budgetMinutes === "number"
                                ? params.budgetMinutes
                                : null
                            }
                            onChange={(next) => setParam("budgetMinutes", next)}
                          />
                        </span>
                      </div>
                    ) : (
                      specs.map((spec) => (
                        <label
                          key={spec.key}
                          className="flex items-center gap-2 text-[11px] text-ink-soft"
                        >
                          {spec.label && (
                            <span className="w-[62px] shrink-0">
                              {modeParamLabel(mui, spec.label)}：
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <ParamControl
                              spec={spec}
                              params={params}
                              onChange={setParam}
                              disabled={disabled}
                              remotes={remotes}
                              models={models}
                              full
                              mui={mui}
                            />
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                )}

                {needsArg && (
                  <div className="mt-1 border-t border-line px-1 pb-1 pt-2">
                    <label
                      htmlFor="composer-mode-arg"
                      className="mb-1 block text-[11px] text-ink-soft"
                    >
                      {copy.composer.modeArgLabel}
                    </label>
                    <input
                      id="composer-mode-arg"
                      value={draftArg}
                      onChange={(event) =>
                        patchDraft({ arg: event.target.value })
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          handleArm();
                        }
                      }}
                      placeholder={descriptions[draftMode].hint}
                      className={cn(
                        "w-full rounded border bg-surface px-2 py-1 text-[12px] text-ink",
                        "placeholder:text-ink-soft/70 focus:outline-none",
                        tooLong
                          ? "border-danger"
                          : "border-line focus:border-brand/45",
                      )}
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px] text-ink-soft">
                      <span>{copy.composer.modeArgOptional}</span>
                      <span className={tooLong ? "text-danger" : undefined}>
                        {draftArg.length}/{argLimit}
                      </span>
                    </div>
                    {tooLong && (
                      <p className="mt-1 text-[10px] text-danger">
                        {copy.composer.modeArgTooLong(argLimit)}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-1 flex items-center gap-1 border-t border-line px-1 pt-1">
                  {armedMode && (
                    <button
                      type="button"
                      aria-disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        onDisarm();
                        setOpen(false);
                      }}
                      className="rounded px-2 py-1 text-[11px] text-ink-soft hover:bg-hover hover:text-ink"
                    >
                      {copy.composer.modeDisarm}
                    </button>
                  )}
                  <span className="flex-1" />
                  {!alreadyArmed && (
                  <button
                    type="button"
                    data-testid="mode-arm"
                    onClick={handleArm}
                    disabled={!canArm}
                    className={cn(
                      "rounded px-2.5 py-1 text-[11px] font-medium",
                      canArm
                        ? "bg-brand text-white hover:bg-brand-strong"
                        : "bg-hover text-ink-soft/60",
                    )}
                  >
                    {copy.composer.modeArm}
                  </button>
                  )}
                </div>
              </div>
            )
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
