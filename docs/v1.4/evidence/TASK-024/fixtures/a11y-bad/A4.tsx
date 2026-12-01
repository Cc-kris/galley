export function A4() {
  // Readable name present, role fine, not an overlay — the only defect is that
  // keyboard focus is hidden (outline removed, no ring or offset replacement).
  return (
    <button type="button" aria-label="Dismiss" className="rounded-sm outline-none">
      <X size={12} />
    </button>
  );
}
