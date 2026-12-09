import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/**
 * Result of `probe_legacy_migration` (core/src/legacy_migration.rs).
 * Mirrors the `#[serde(tag = "status", rename_all = "camelCase")]` enum:
 * the tag is the discriminator, and the other fields are flattened in.
 */
export type LegacyMigrationProbe =
  | {
      status: "nothingToMigrate";
      /** `alreadyMigrated` | `notDetected` | `unresolved`. */
      kind: string;
      reason: string;
      /** Where the probe looked. Empty when the platform dir is unknown. */
      detected: string;
    }
  | {
      status: "migratable";
      source: string;
      target: string;
      bytes: number;
      /** Target already holds files: the copy merges instead of refusing. */
      targetOccupied: boolean;
      /**
       * A migration already ran here and the legacy folder has changed
       * since. The copy stays additive (nothing here is overwritten) —
       * the UI relabels the button as a sync.
       */
      incremental: boolean;
    }
  | { status: "sourceIncomplete"; source: string };

/** Payload of the `legacy-migration-progress` event. */
export interface LegacyMigrationProgress {
  /** 0–100 bytes-complete percentage. */
  percent: number;
  /** `scanning` | `copying` | `done`. */
  phase: string;
}

/**
 * `sourceDir` is a directory the user picked by hand; omit it to probe
 * the default legacy location.
 */
export function probeLegacyMigration(
  sourceDir?: string | null,
): Promise<LegacyMigrationProbe> {
  return invoke<LegacyMigrationProbe>("probe_legacy_migration", {
    sourceDir: sourceDir ?? null,
  });
}

export function runLegacyMigration(sourceDir?: string | null): Promise<void> {
  return invoke<void>("run_legacy_migration", {
    sourceDir: sourceDir ?? null,
  });
}

/**
 * Subscribe to copy progress. Returns an unlisten function; call it on
 * unmount so a finished migration does not keep firing into a closed page.
 */
export function onLegacyMigrationProgress(
  handler: (payload: LegacyMigrationProgress) => void,
): Promise<() => void> {
  return listen<LegacyMigrationProgress>("legacy-migration-progress", (e) =>
    handler(e.payload),
  );
}

/** Format a byte count for the pre-flight hint. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}