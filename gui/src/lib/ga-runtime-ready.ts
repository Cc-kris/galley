import { usePrefsStore } from "@/stores/prefs";

/**
 * Whether the GA-side execution modes (plan / hive / conductor / morphling /
 * autorun) can be armed right now.
 *
 * Before 2026-12-04 this was `bridgeStatus === "connected"` on the active
 * session, read in MainView and threaded down as `gaRuntimeReady`. That
 * conflated two different questions:
 *
 *   - "is the agent reachable?"  → answered per session, per bridge
 *   - "can this build run GA modes at all?" → a property of the runtime
 *
 * The bridge only exists after the first message of a session, so for a
 * brand-new chat (and for the empty screen, which had no session at all)
 * the answer was always `false` and all four GA modes rendered greyed out
 * forever — the reported bug. The empty screen also never received the
 * prop, so its menu was dead regardless.
 *
 * What actually decides availability:
 *
 *   - managed (内部内核): Sirius ships the engine and spawns it with the
 *     session, so it is available by construction. No session needs to
 *     exist yet.
 *   - external (外部 GA): needs a configured checkout — `gaPath`. Without
 *     one there is nothing to spawn, so the modes genuinely are not
 *     runnable and the menu keeps its "requires runtime" tooltip.
 *
 * A mode armed before the session exists is fine: the composer serializes
 * `/plan <goal>` (or `/hive …`) as text, and the first send creates the
 * session, spawns the bridge, and the bridge expands the slash command.
 */
export function useGaRuntimeReady(): boolean {
  return usePrefsStore((state) =>
    state.activeRuntimeKind === "managed"
      ? true
      : state.gaConfig.gaPath.trim() !== "",
  );
}
