import * as Popover from "@radix-ui/react-popover";
import { Check, CircleNotch, Target } from "@phosphor-icons/react";
import { useState } from "react";

import {
  COMPOSER_GOAL_BUTTON_ARMED,
  COMPOSER_TERTIARY_ICON_BUTTON,
} from "@/components/conversation/composer-styles";
import { TooltipLabel } from "@/components/ui/tooltip";
import type { AppCopy } from "@/i18n/types";
import { useCopy } from "@/lib/i18n";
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
    conductor: {
      name: copy.composer.modeConductorName,
      desc: copy.composer.modeConductorDesc,
      hint: copy.composer.modeConductorArgHint,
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
  /** Busy sessions cannot change modes mid-run. */
  disabled: boolean;
  /** Whether the active session's GA bridge is connected. */
  gaRuntimeReady?: boolean;
  onArm: (mode: ModeId, arg: string) => void;
  onDisarm: () => void;
}

export function ComposerModeMenu({
  armedMode,
  modeArg,
  disabled,
  gaRuntimeReady = false,
  onArm,
  onDisarm,
}: ComposerModeMenuProps) {
  const copy = useCopy();
  const descriptions = describeModes(copy);
  const [open, setOpen] = useState(false);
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

  const armedLabel = armedMode ? descriptions[armedMode].name : null;
  // Each mode carries its own ceiling: `/hive` targets are short, a
  // `/conductor` task description is not.
  const argLimit = draftMode ? getMode(draftMode).maxArgLength : 0;
  const tooLong = draftArg.length > argLimit;
  const needsArg = draftMode !== null && draftMode !== "goal";
  const canArm = draftMode !== null && !tooLong && !disabled;

  const handleArm = () => {
    if (!draftMode || !canArm) return;
    onArm(draftMode, draftArg);
    setOpen(false);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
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
          align="start"
          sideOffset={8}
          className="galley-pop-in z-50 w-[300px] rounded-md border border-line bg-elevated p-1 shadow-elevated outline-none"
        >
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
                      // One click arms. Until 2026-12-04 a click only
                      // filled the draft and closed nothing, so the mode
                      // stayed off until the user found the small 启用
                      // button in the footer — the whole menu read as
                      // broken. Clicking a mode now arms it with whatever
                      // argument the draft already holds (empty is fine:
                      // the mode asks for the objective first).
                      //
                      // The one exception is the already-armed mode:
                      // clicking it again reopens the argument box so a
                      // too-short or missing argument can be fixed before
                      // re-arming.
                      if (active) {
                        patchDraft({ mode: id });
                        return;
                      }
                      const arg = draftMode === id ? draftArg : "";
                      patchDraft({ mode: id, arg });
                      onArm(id, arg);
                      setOpen(false);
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

          {needsArg && draftMode && (
            <div className="mt-1 border-t border-line px-2 pb-1 pt-2">
              <label
                htmlFor="composer-mode-arg"
                className="mb-1 block text-[11px] text-ink-soft"
              >
                {copy.composer.modeArgLabel}
              </label>
              <input
                id="composer-mode-arg"
                value={draftArg}
                onChange={(event) => patchDraft({ arg: event.target.value })}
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
            <button
              type="button"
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
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
