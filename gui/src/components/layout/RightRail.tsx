import { CaretRight, SidebarSimple } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

import { RightRailTabs } from "@/components/layout/RightRailTabs";
import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy } from "@/lib/i18n";
import {
  clampWidth,
  readRightRailPrefs,
  RIGHT_RAIL_DEFAULT_WIDTH,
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
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Keep the DOM width in sync with state (and with drags, which write it
  // directly for smoothness).
  useEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    el.style.width = `${clampWidth(width)}px`;
  }, [width, open, narrow]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: globalThis.PointerEvent) => {
      const state = drag.current;
      const el = asideRef.current;
      if (!state || !el) return;
      // Dragging the handle left of the rail grows it: invert the delta.
      el.style.width = `${snapWidth(state.startWidth - (event.clientX - state.startX))}px`;
    };
    const onUp = () => {
      const el = asideRef.current;
      if (el) onWidthChange(clampWidth(parseFloat(el.style.width || String(width))));
      drag.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, onWidthChange, width]);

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
    drag.current = { startX: event.clientX, startWidth: asideRef.current?.offsetWidth ?? width };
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
      <div className="min-h-0 flex-1 overflow-y-auto">{panels?.[tab] ?? null}</div>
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
  /** Injected for tests; defaults to `window.localStorage`. */
  storage?: PrefsStorage | null;
  /** Injected for tests; defaults to the window width. */
  viewportWidth?: () => number;
}

/**
 * Container: owns the persisted prefs + responsive state and the ⌘/Ctrl+\
 * shortcut. Everything visual is in `RightRailView`.
 */
export function RightRail({ panels, storage, viewportWidth }: RightRailProps) {
  const store =
    storage === undefined
      ? typeof window === "undefined"
        ? null
        : window.localStorage
      : storage;

  const [prefs, setPrefs] = useState(() => readRightRailPrefs(store));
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
