import { ArrowSquareDown, FolderSimple } from "@phosphor-icons/react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useEffectEvent, useState } from "react";

import { SettingsFieldLabel } from "@/components/screens/settings/settings-ui";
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
 * One-shot import of a previous install's user data (the old Galley
 * bundle).
 *
 * The block is always visible in Settings → Runtime, in every state:
 * a hidden panel is indistinguishable from a missing feature, which is
 * exactly how this one read before. When the default location holds
 * nothing, the panel still offers 「选择目录」 so the user can point at
 * a data folder anywhere (another drive, a restored backup, an old home
 * directory).
 *
 * The copy never touches the source directory, and merging into a
 * non-empty target is allowed: rows go in with `INSERT OR IGNORE`,
 * files are skipped when a same-named file already exists.
 */
export function LegacyMigrationSection() {
  const copy = useCopy().settings.runtime.legacyMigration;
  const [probe, setProbe] = useState<LegacyMigrationProbe | null>(null);
  const [pickedDir, setPickedDir] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [phase, setPhase] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // A plain callback, not useEffectEvent: it is invoked from the folder
  // picker's click handler, and effect events may only be called from
  // effects (react-hooks/rules-of-hooks).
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
        if (!cancelled)
          setProbe({
            status: "nothingToMigrate",
            kind: "unresolved",
            reason: "",
            detected: "",
          });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onProgress = useEffectEvent(
    (payload: { percent: number; phase?: string }) => {
      // Never let the bar fall back: the database phase starts at 1 %
      // and a stalled/failed listener used to leave it pinned at 0,
      // which is exactly what "clicked migrate, nothing happened" looks
      // like.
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

  // A migrated database is only visible after the webview re-reads it:
  // the stores were hydrated from the empty directory at boot, and
  // nothing re-runs `hydrate()` on its own. Without this the user sees a
  // fully "restored" install that still looks empty.
  const reloadApp = () => {
    window.location.reload();
  };

  const phaseLabel = (value: string | null) =>
    value === "copying"
      ? copy.phaseCopying
      : value === "done"
        ? copy.phaseDone
        : copy.phaseDatabase;

  const migratable = probe?.status === "migratable";
  // A second visit after the old app wrote more data: the action becomes
  // an additive sync, so the copy never overwrites what already exists.
  const incremental =
    probe?.status === "migratable" && probe.incremental === true;
  const canStart = migratable && !running;

  // Where the probe actually looked. Shown verbatim and bold, on its own
  // line, so "nothing found" is never a dead end: the user can see the
  // path we tried, re-run detection, or point at another folder.
  const detectedPath =
    probe?.status === "migratable"
      ? probe.source
      : probe?.status === "sourceIncomplete"
        ? probe.source
        : probe?.status === "nothingToMigrate"
          ? probe.detected
          : "";
  const detectFailed =
    probe?.status === "nothingToMigrate" &&
    probe.kind !== "alreadyMigrated" &&
    !pickedDir;

  return (
    <div>
      <SettingsFieldLabel>{copy.title}</SettingsFieldLabel>

      <p className="mt-1.5 text-ui-tertiary leading-secondary text-ink-muted">
        {copy.description}
      </p>

      <p className="mt-2 text-ui-tertiary text-ink-muted">
        {detectFailed ? copy.detectedFailed : copy.detectedLabel}
      </p>
      {detectedPath ? (
        <p className="mt-0.5 break-all font-semibold text-ink">
          {detectedPath}
        </p>
      ) : null}

      {probe?.status === "migratable" ? (
        <p className="mt-1.5 text-ui-tertiary leading-secondary text-ink-muted">
          {incremental
            ? copy.syncHint(formatBytes(probe.bytes))
            : probe.targetOccupied
              ? copy.foundMergeHint(formatBytes(probe.bytes))
              : copy.foundHint(formatBytes(probe.bytes))}
        </p>
      ) : null}

      {probe?.status === "sourceIncomplete" ? (
        <p className="mt-1.5 text-ui-tertiary leading-secondary text-ink-muted">
          {copy.incompleteHint}
        </p>
      ) : null}

      {probe?.status === "nothingToMigrate" && !pickedDir ? (
        <p className="mt-1.5 text-ui-tertiary leading-secondary text-ink-muted">
          {probe.kind === "alreadyMigrated"
            ? copy.alreadyMigratedHint
            : copy.notFoundHint}
        </p>
      ) : null}

      {done ? (
        <div className="mt-1.5">
          <p className="text-ui-tertiary text-ink-muted">
            {incremental ? copy.syncDoneHint : copy.doneHint}
          </p>
          <Button variant="accent-secondary" size="sm" className="mt-2" onClick={reloadApp}>
            {copy.applyRestart}
          </Button>
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button
          variant="accent-secondary"
          size="sm"
          disabled={!canStart}
          onClick={start}
          leadingIcon={<ArrowSquareDown size={12} weight="thin" />}
        >
          {running
            ? incremental
              ? copy.syncing
              : copy.running
            : incremental
              ? copy.syncAction
              : copy.action}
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

        {!migratable ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={running}
            onClick={() => {
              setPickedDir(null);
              setDone(false);
              setPercent(0);
              reprobe(null);
            }}
          >
            {copy.retryDetect}
          </Button>
        ) : null}
      </div>

      {pickedDir ? (
        <p className="mt-1.5 break-all text-ui-tertiary text-ink-muted">
          {pickedDir}
        </p>
      ) : null}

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

      {done ? (
        <div className="mt-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-muted/15">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: "100%" }}
              role="progressbar"
              aria-valuenow={100}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="mt-1.5 text-ui-tertiary leading-secondary text-red-500">
          {copy.failed(error)}
        </p>
      ) : null}
    </div>
  );
}
