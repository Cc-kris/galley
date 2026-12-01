import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import {
  SettingsPanelHeader,
  SettingsSectionLabel,
} from "@/components/screens/settings/settings-ui";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { usePetUiCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

import {
  DEFAULT_PET_PREFS,
  PET_ANCHORS,
  PET_SIZES,
  PET_SKINS,
  createPetEnabledDebouncer,
  type PetAnchor,
  type PetPrefs,
  type PetSize,
  type PetSkin,
} from "./pet-prefs";

export interface PetSectionProps {
  prefs?: PetPrefs;
  /**
   * Called with the whole preference object on every edit — the persistence
   * layer writes all five keys at once (see `writePetPrefs`), so a partial
   * patch never leaves the store half-updated.
   */
  onChange?: (next: PetPrefs) => void;
  /**
   * Start/stop the pet process. Debounced: flipping the switch back and
   * forth should not spawn and kill the process five times. Rejections are
   * reported inline instead of escaping (see `notice`).
   */
  onEnabledChange?: (enabled: boolean) => void | Promise<void>;
  /** Test seam for the debounce window; production keeps 300 ms. */
  debounceMs?: number;
}

/**
 * Settings → Desktop pet (TASK-021).
 *
 * The master switch gates the four appearance rows: they stay readable and
 * keep their values while off, and say so through `aria-disabled` rather
 * than being removed — a control that vanishes reads as a bug, and the
 * user's choices would look forgotten.
 */
export function PetSection({
  prefs = DEFAULT_PET_PREFS,
  onChange,
  onEnabledChange,
  debounceMs,
}: PetSectionProps) {
  const ui = usePetUiCopy();
  const [notice, setNotice] = useState<string | null>(null);

  // The debouncer is created once; the callback it fires must still see the
  // latest props, so it goes through a ref instead of a captured closure.
  const enabledHandlerRef = useRef(onEnabledChange);
  useEffect(() => {
    enabledHandlerRef.current = onEnabledChange;
  }, [onEnabledChange]);
  const debouncerRef = useRef<ReturnType<typeof createPetEnabledDebouncer> | null>(
    null,
  );

  useEffect(
    () => () => {
      // Drop a pending call on unmount: the section is gone, nobody can see
      // the degradation notice it would have produced.
      debouncerRef.current?.cancel();
    },
    [],
  );

  const handleEnabledChange = useCallback(
    (enabled: boolean) => {
      onChange?.({ ...prefs, enabled });
      const handler = enabledHandlerRef.current;
      if (!handler) {
        // TASK-022 wires the runtime; until then the switch persists the
        // preference and says so once, in dev only.
        if (import.meta.env.DEV) {
          console.info("[pet] onEnabledChange 未接线，宠物运行时在 TASK-022 接入");
        }
        return;
      }
      if (!debouncerRef.current) {
        debouncerRef.current = createPetEnabledDebouncer(async (value) => {
          try {
            await enabledHandlerRef.current?.(value);
            setNotice(null);
          } catch {
            // A pet that cannot start must not take the settings page with
            // it: report and stay usable.
            setNotice(ui.notReady);
          }
        }, debounceMs);
      }
      debouncerRef.current.notify(enabled);
    },
    [debounceMs, onChange, prefs, ui.notReady],
  );

  const gated = !prefs.enabled;

  return (
    <div className="space-y-6">
      <SettingsPanelHeader title={ui.title} subtitle={ui.subtitle} />

      <div>
        <div className="rounded-sm border border-line bg-surface">
          <PetRow title={ui.enabledTitle} description={ui.enabledDescription}>
            <Switch
              checked={prefs.enabled}
              onCheckedChange={handleEnabledChange}
              ariaLabel={ui.enabledTitle}
            />
          </PetRow>
        </div>
        {notice && (
          <p role="status" className="mt-2 text-ui-meta text-warning">
            {notice}
          </p>
        )}
      </div>

      <div>
        <SettingsSectionLabel>{ui.appearanceAria}</SettingsSectionLabel>
        <div className="mt-2 divide-y divide-line rounded-sm border border-line bg-surface">
          <PetRow
            title={ui.sizeLabel}
            description=""
            gated={gated}
          >
            <SegmentedControl<PetSize>
              value={prefs.size}
              onValueChange={(size) => onChange?.({ ...prefs, size })}
              ariaLabel={ui.sizeLabel}
              options={[
                { value: PET_SIZES[0], label: ui.sizeSmall, disabled: gated },
                { value: PET_SIZES[1], label: ui.sizeMedium, disabled: gated },
                { value: PET_SIZES[2], label: ui.sizeLarge, disabled: gated },
              ]}
            />
          </PetRow>

          <PetRow title={ui.anchorLabel} description="" gated={gated}>
            <SegmentedControl<PetAnchor>
              value={prefs.anchor}
              onValueChange={(anchor) => onChange?.({ ...prefs, anchor })}
              ariaLabel={ui.anchorLabel}
              options={[
                {
                  value: PET_ANCHORS[0],
                  label: ui.anchorBottomRight,
                  disabled: gated,
                },
                {
                  value: PET_ANCHORS[1],
                  label: ui.anchorBottomLeft,
                  disabled: gated,
                },
                {
                  value: PET_ANCHORS[2],
                  label: ui.anchorFollowCursor,
                  disabled: gated,
                },
              ]}
            />
          </PetRow>

          <PetRow
            title={ui.inChatTitle}
            description={ui.inChatDescription}
            gated={gated}
          >
            <Switch
              checked={prefs.inChat}
              onCheckedChange={(inChat) => onChange?.({ ...prefs, inChat })}
              ariaLabel={ui.inChatTitle}
              disabled={gated}
            />
          </PetRow>

          <PetRow title={ui.skinLabel} description="" gated={gated}>
            <select
              value={prefs.skin}
              aria-label={ui.skinLabel}
              disabled={gated}
              onChange={(event) =>
                onChange?.({ ...prefs, skin: event.target.value as PetSkin })
              }
              className={cn(
                "h-7 rounded-sm border border-line bg-surface px-2 text-ui-compact text-ink",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                "disabled:cursor-not-allowed disabled:opacity-40",
              )}
            >
              {PET_SKINS.map((skin) => (
                <option key={skin} value={skin}>
                  {skin === "default" ? ui.skinDefault : ui.skinRetro}
                </option>
              ))}
            </select>
          </PetRow>
        </div>
        <p className="mt-2 text-ui-meta text-ink-muted">{ui.footnote}</p>
      </div>
    </div>
  );
}

/**
 * One settings row. The right side wraps instead of shrinking so a
 * segmented control with three long labels drops below the text on a
 * narrow window rather than squeezing both into unreadable slivers.
 */
function PetRow({
  title,
  description,
  gated = false,
  children,
}: {
  title: string;
  description: string;
  gated?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      aria-disabled={gated || undefined}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5",
        gated && "text-ink-muted",
      )}
    >
      <div className="min-w-0">
        <div
          className={cn(
            "text-ui-compact font-medium",
            gated ? "text-ink-muted" : "text-ink",
          )}
        >
          {title}
        </div>
        {description && (
          <div className="mt-0.5 max-w-[600px] text-ui-meta leading-snug text-ink-muted">
            {description}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {children}
      </div>
    </div>
  );
}
