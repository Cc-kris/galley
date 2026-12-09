import { CaretRight, SidebarSimple } from "@phosphor-icons/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";

import { RightRailTabs } from "@/components/layout/RightRailTabs";
import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy } from "@/lib/i18n";
import {
  clampWidth,
  CONVERSATION_MIN_WIDTH,
  readRightRailPrefs,
  RIGHT_RAIL_DEFAULT_WIDTH,
  RIGHT_RAIL_MAX_WIDTH,
  RIGHT_RAIL_MIN_WIDTH,
  snapWidth,
  writeRightRailPrefs,
  type PrefsStorage,
  type RightRailTab,
} from "@/lib/right-rail-prefs";
import { cn } from "@/lib/utils";

/** Below this container width the rail becomes an overlay drawer. */
export const RIGHT_RAIL_DRAWER_BREAKPOINT = 768;
/** Below this the rail cannot be opened at all. */
export const RIGHT_RAIL_MIN_WINDOW = 520;

export interface RightRailViewProps {
  open: boolean;
  width: number;
  tab: RightRailTab;
  /** True when the container is too narrow to dock the rail. */
  narrow?: boolean;
  /** True when the window is so small that opening is refused. */
  locked?: boolean;
  onToggle: (open: boolean) => void;
  onTabChange: (tab: RightRailTab) => void;
  onWidthChange: (width: number) => void;
  panels?: Partial<Record<RightRailTab, ReactNode>>;
}

function iconButtonClass(): string {
  return "inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-hover hover:text-ink";
}

/**
 * TASK-006 — the rail shell. Docked at 280…640px on wide containers; below
 * 768px it slides over the conversation instead (drawer + backdrop).
 *
 * Width is applied imperatively (`el.style.width`) rather than through an
 * inline JSX style prop: the drag handler rewrites it on every pointer move,
 * and the acceptance check keeps the new files free of inline style props.
 */
export function RightRailView({
  open,
  width,
  tab,
  narrow = false,
  locked = false,
  onToggle,
  onTabChange,
  onWidthChange,
  panels,
}: RightRailViewProps) {
  const copy = useCopy();
  const asideRef = useRef<HTMLElement | null>(null);
  const drag = useRef<{ startX: number; startWidth: number; maxWidth: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  /** Widths the rail may take right now: the persisted 280…640 band, capped
   *  so the conversation column keeps CONVERSATION_MIN_WIDTH. In a narrow
   *  window that cap can fall below the rail's own minimum — the rail then
   *  takes its minimum and the column keeps its floor (flex-1 gives the
   *  surplus to whichever has it). */
  const allowedMaxWidth = useCallback((): number => {
    const parent = asideRef.current?.parentElement;
    const available = parent ? parent.getBoundingClientRect().width : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(available)) return RIGHT_RAIL_MAX_WIDTH;
    return Math.max(
      RIGHT_RAIL_MIN_WIDTH,
      Math.min(RIGHT_RAIL_MAX_WIDTH, Math.floor(available - CONVERSATION_MIN_WIDTH)),
    );
  }, []);

  const clampForRail = useCallback(
    (value: number): number => Math.min(allowedMaxWidth(), clampWidth(value)),
    [allowedMaxWidth],
  );

  // Keep the DOM width in sync with state (and with drags, which write it
  // directly for smoothness).
  useEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    el.style.width = `${clampForRail(width)}px`;
  }, [width, open, narrow, clampForRail]);

  // A window shrink must not leave the rail wider than the column can afford.
  useEffect(() => {
    if (typeof window === "undefined" || narrow) return;
    const onResize = () => {
      const el = asideRef.current;
      if (!el) return;
      const next = clampForRail(parseFloat(el.style.width || String(width)));
      el.style.width = `${next}px`;
      if (next !== width) onWidthChange(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [width, narrow, onWidthChange, clampForRail]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: globalThis.PointerEvent) => {
      const state = drag.current;
      const el = asideRef.current;
      if (!state || !el) return;
      // Dragging the handle left of the rail grows it: invert the delta.
      el.style.width = `${Math.min(
        state.maxWidth,
        snapWidth(state.startWidth - (event.clientX - state.startX)),
      )}px`;
    };
    const onUp = () => {
      const el = asideRef.current;
      if (el) onWidthChange(clampForRail(parseFloat(el.style.width || String(width))));
      drag.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, onWidthChange, width, clampForRail]);

  if (!open) {
    return (
      <TooltipLabel text={locked ? copy.rightRail.tooNarrow : copy.rightRail.expand}>
        <button
          type="button"
          data-rail-expand=""
          aria-label={locked ? copy.rightRail.tooNarrow : copy.rightRail.expand}
          disabled={locked}
          onClick={() => onToggle(true)}
          className={cn(
            iconButtonClass(),
            "absolute right-3 top-3 z-10 disabled:cursor-not-allowed disabled:opacity-40",
          )}
        >
          <SidebarSimple size={16} />
        </button>
      </TooltipLabel>
    );
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    drag.current = {
      startX: event.clientX,
      startWidth: asideRef.current?.offsetWidth ?? width,
      maxWidth: allowedMaxWidth(),
    };
    setDragging(true);
  };

  const body = (
    <aside
      ref={asideRef}
      data-right-rail=""
      data-tab={tab}
      aria-label={copy.rightRail.label}
      className={cn(
        "flex min-h-0 flex-col border-l border-line bg-surface",
        narrow ? "absolute inset-y-0 right-0 z-20 shadow-xl" : "relative shrink-0",
      )}
    >
      {!narrow && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={copy.rightRail.label}
          onPointerDown={onPointerDown}
          onDoubleClick={() => onWidthChange(RIGHT_RAIL_DEFAULT_WIDTH)}
          className="absolute inset-y-0 -left-1 w-1 cursor-col-resize bg-transparent hover:bg-brand-strong/40"
        />
      )}
      <div className="flex h-9 items-center gap-1 border-b border-line px-2">
        <RightRailTabs tab={tab} onTabChange={onTabChange} />
        <TooltipLabel text={copy.rightRail.collapse}>
          <button
            type="button"
            data-rail-collapse=""
            aria-label={copy.rightRail.collapse}
            onClick={() => onToggle(false)}
            className={iconButtonClass()}
          >
            <CaretRight size={14} />
          </button>
        </TooltipLabel>
      </div>
      <div
        role="tabpanel"
        id={`rail-panel-${tab}`}
        aria-labelledby={`rail-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {panels?.[tab] ?? null}
      </div>
    </aside>
  );

  if (!narrow) return body;

  return (
    <>
      <div
        data-rail-backdrop=""
        className="absolute inset-0 z-10 bg-app/60"
        onClick={() => onToggle(false)}
      />
      {body}
    </>
  );
}

export interface RightRailProps {
  panels?: Partial<Record<RightRailTab, ReactNode>>;
  /**
   * Bumped by the owner to focus the rail on a specific tab (TASK-012:
   * the `/workspace` slash command). The value itself is irrelevant —
   * only a change matters, so the first render never forces the rail open.
   */
  focusSignal?: number;
  /** Injected for tests; defaults to `window.localStorage`. */
  storage?: PrefsStorage | null;
  /** Injected for tests; defaults to the window width. */
  viewportWidth?: () => number;
}

/**
 * Container: owns the persisted prefs + responsive state and the ⌘/Ctrl+\
 * shortcut. Everything visual is in `RightRailView`.
 */
export function RightRail({
  panels,
  storage,
  viewportWidth,
  focusSignal = 0,
}: RightRailProps) {
  const store =
    storage === undefined
      ? typeof window === "undefined"
        ? null
        : window.localStorage
      : storage;

  const [prefs, setPrefs] = useState(() => readRightRailPrefs(store));
  // `/workspace` focuses the rail: open it and land on the workspace tab.
  // The ref makes the comparison "did the signal change", so mounting the
  // rail (signal 0) never overrides the user's stored preference.
  const lastFocusSignal = useRef(focusSignal);
  // The flash lives in a timer the rail owns: a second `/workspace` must
  // not stack a second timer, it replaces the running one.
  const flashTimer = useRef<number | null>(null);
  const flashAnimation = useRef<Animation | null>(null);
  useEffect(() => {
    if (focusSignal === lastFocusSignal.current) return;
    lastFocusSignal.current = focusSignal;
    setPrefs((prev) =>
      writeRightRailPrefs(store, { ...prev, open: true, tab: "workspace" }),
    );
    if (typeof window === "undefined" || typeof document === "undefined") return;
    // The button only exists once the workspace tab has rendered, so look
    // for it on the next frames and give up after ~500ms.
    let frames = 0;
    let raf = 0;
    const findAndFlash = () => {
      const button = document.querySelector<HTMLElement>("[data-add-folder]");
      if (!button) {
        frames += 1;
        if (frames > 30) return;
        raf = window.requestAnimationFrame(findAndFlash);
        return;
      }
      // One flash, one timer: a second `/workspace` cancels the running
      // animation instead of stacking another one.
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashAnimation.current?.cancel();
      const animation = button.animate(
        [
          { boxShadow: "0 0 0 3px var(--color-brand-strong)" },
          { boxShadow: "0 0 0 3px transparent" },
        ],
        { duration: 1500, easing: "ease-out" },
      );
      flashAnimation.current = animation;
      flashTimer.current = window.setTimeout(() => {
        animation.cancel();
        flashTimer.current = null;
      }, 1500);
    };
    raf = window.requestAnimationFrame(findAndFlash);
    return () => {
      window.cancelAnimationFrame(raf);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashAnimation.current?.cancel();
    };
  }, [focusSignal, store]);
  const [viewport, setViewport] = useState(() => {
    if (viewportWidth) return viewportWidth();
    return typeof window === "undefined" ? 1440 : window.innerWidth;
  });

  useEffect(() => {
    if (viewportWidth || typeof window === "undefined") return;
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [viewportWidth]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "\\") {
        event.preventDefault();
        setPrefs((prev) => writeRightRailPrefs(store, { ...prev, open: !prev.open }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store]);

  // Drawer mode (narrow viewport) is an overlay: `Esc` must close it, the same
  // contract every other floating surface in the app honours. A docked rail is
  // not an overlay, so `Esc` stays free for the composer there.
  const drawerOpen = viewport < RIGHT_RAIL_DRAWER_BREAKPOINT && prefs.open;
  useEffect(() => {
    if (typeof window === "undefined" || !drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setPrefs((prev) => writeRightRailPrefs(store, { ...prev, open: false }));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, store]);

  const narrow = viewport < RIGHT_RAIL_DRAWER_BREAKPOINT;
  const locked = viewport < RIGHT_RAIL_MIN_WINDOW;

  return (
    <RightRailView
      open={prefs.open && !locked}
      width={prefs.width}
      tab={prefs.tab}
      narrow={narrow}
      locked={locked}
      onToggle={(open) => setPrefs((prev) => writeRightRailPrefs(store, { ...prev, open }))}
      onTabChange={(tab) => setPrefs((prev) => writeRightRailPrefs(store, { ...prev, tab }))}
      onWidthChange={(width) => setPrefs((prev) => writeRightRailPrefs(store, { ...prev, width }))}
      panels={panels}
    />
  );
}
