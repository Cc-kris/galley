// Correct counterparts of the four a11y-bad samples: the gate must stay silent.
import { useEffect, useRef } from "react";

export function OkSwitch({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Enable device mesh"
      onClick={onChange}
      className="outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <span className="sr-only">Enable device mesh</span>
    </button>
  );
}

export function OkDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-label="Confirm" ref={ref} data-focus-trap="getFocusable">
      <button type="button" className="outline-none focus-visible:ring-2" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
