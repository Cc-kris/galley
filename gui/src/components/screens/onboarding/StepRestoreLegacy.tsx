import { ArrowSquareDown, FolderSimple } from "@phosphor-icons/react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useEffectEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { useCopy } from "@/lib/i18n";
import {
  formatBytes,
  onLegacyMigrationProgress,
  probeLegacyMigration,
  runLegacyMigration,
  type LegacyMigrationProbe,
} from "@/lib/legacy-migration";

/**
 * First-run recovery card shown on top of the onboarding's first step.
 *
 * Upgrading from a pre-1.2 install (bundle id `app.galley`) to the
 * current one (`app.sirius`) moves the data directory: the new build
 * boots against an empty folder, fails its model check, and lands on
 * onboarding. Before this card existed the only way out was
 * Settings → Runtime → 从 Galley 迁移, which a user stuck on onboarding
 * has no reason to look for — they conclude the update wiped their data.
 *
 * Rendered only when a probe finds an importable legacy directory, so a
 * genuine first-time install sees nothing extra.
 */
export function StepRestoreLegacy() {
  const copy = useCopy().settings.runtime.legacyMigration;
  const [probe, setProbe] = useState<LegacyMigrationProbe | null>(null);
  const [pickedDir, setPickedDir] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [phase, setPhase] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const reprobe = (dir: string | null) => {
    void probeLegacyMigration(dir)
      .then((result) => {
        setProbe(result);
        setError(null);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      });
  };

  useEffect(() => {
    let cancelled = false;
    void probeLegacyMigration()
      .then((result) => {
        if (!cancelled) setProbe(result);
      })
      .catch(() => {
        if (!cancelled) {
          setProbe({
            status: "nothingToMigrate",
            kind: "unresolved",
            reason: "",
            detected: "",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onProgress = useEffectEvent(
    (payload: { percent: number; phase?: string }) => {
      setPercent((prev) => Math.max(prev, payload.percent));
      if (payload.phase) setPhase(payload.phase);
    },
  );

  // Mounted for the component's whole life, deliberately not gated on
  // `running`: subscribing only at click time raced the backend's first
  // 1 % event, so a small migration could finish before the listener
  // existed and the bar sat at 0 % — the exact symptom this fixes.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void onLegacyMigrationProgress(onProgress).then((fn) => {
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const pickFolder = () => {
    void openDialog({ directory: true, multiple: false })
      .then((picked) => {
        if (typeof picked !== "string") return;
        setPickedDir(picked);
        setDone(false);
        setPercent(0);
        reprobe(picked);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      });
  };

  const start = () => {
    setRunning(true);
    setError(null);
    setDone(false);
    setPercent(1);
    setPhase("database");
    void runLegacyMigration(pickedDir)
      .then(() => {
        setPercent(100);
        setPhase("done");
        setDone(true);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setRunning(false));
  };

  const reloadApp = () => window.location.reload();

  const phaseLabel = (value: string | null) =>
    value === "copying"
      ? copy.phaseCopying
      : value === "done"
        ? copy.phaseDone
        : copy.phaseDatabase;

  const migratable = probe?.status === "migratable";
  if (!migratable || dismissed) return null;

  const detectedPath = probe.source;

  return (
    <section className="mb-8 rounded-xl border border-ink-muted/15 bg-surface px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="m-0 text-ui font-semibold text-ink">
          {copy.restoreTitle}
        </h2>
        {!running ? (
          <button
            type="button"
            className="shrink-0 text-ui-tertiary text-ink-muted underline-offset-2 hover:underline"
            onClick={() => setDismissed(true)}
          >
            {copy.restoreLater}
          </button>
        ) : null}
      </div>

      <p className="mt-1.5 text-ui-tertiary leading-secondary text-ink-muted">
        {copy.restoreBody(formatBytes(probe.bytes))}
      </p>

      <p className="mt-2 text-ui-tertiary text-ink-muted">
        {copy.restoreDetectedAt}
      </p>
      <p className="mt-0.5 break-all font-semibold text-ink">{detectedPath}</p>

      {pickedDir ? (
        <p className="mt-1 break-all text-ui-tertiary text-ink-muted">
          {pickedDir}
        </p>
      ) : null}

      {done ? (
        <div className="mt-3">
          <p className="text-ui-tertiary text-ink-muted">{copy.restoreDone}</p>
          <Button
            variant="accent-secondary"
            size="sm"
            className="mt-2"
            onClick={reloadApp}
          >
            {copy.applyRestart}
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="accent-secondary"
            size="sm"
            disabled={running}
            onClick={start}
            leadingIcon={<ArrowSquareDown size={12} weight="thin" />}
          >
            {running ? copy.running : copy.restoreAction}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={running}
            onClick={pickFolder}
            leadingIcon={<FolderSimple size={12} weight="thin" />}
          >
            {copy.pickFolder}
          </Button>
        </div>
      )}

      {running || (percent > 0 && !done) ? (
        <div className="mt-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-muted/15">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-200"
              style={{ width: `${percent}%` }}
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
          <p className="mt-1.5 text-ui-tertiary text-ink-muted tabular-nums">
            {phaseLabel(phase)} · {percent}%
          </p>
        </div>
      ) : null}

      {error ? (
        <p className="mt-1.5 text-ui-tertiary leading-secondary text-red-500">
          {copy.restoreFailed(error)}
        </p>
      ) : null}
    </section>
  );
}
