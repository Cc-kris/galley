// Negative sample for scripts/check-ui-style.mjs — every line below must be reported.
export function Bad() {
  return (
    <div
      className="bg-neutral-200 text-ink-muted border-line-strong" // R5 bg-neutral-200 is not a theme token
      style={{ marginTop: 12 }} // R3 inline style
      data-a="#FFF" // R1 hex
    >
      <span style={{ color: "rgb(20, 20, 20)" }}>x</span> // R2 rgb() + R3
    </div>
  );
}
