/**
 * @vitest-environment jsdom
 */
import * as RadixTooltip from "@radix-ui/react-tooltip";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BrowserToggleButton } from "./BrowserToggleButton";

function renderButton(ui: React.ReactElement) {
  return render(
    <RadixTooltip.Provider delayDuration={100}>{ui}</RadixTooltip.Provider>,
  );
}

/** Radix clones a hidden trigger button into its own markup, so the only
 *  unique handle on ours is the aria-pressed attribute. */
function getButton(container: HTMLElement) {
  const button = container.querySelector<HTMLButtonElement>(
    "button[aria-pressed]",
  );
  if (!button) throw new Error("browser toggle not rendered");
  return button;
}

describe("BrowserToggleButton", () => {
  it("mirrors the panel state through aria-pressed", () => {
    const { container: c, rerender } = renderButton(
      <BrowserToggleButton open={false} onToggle={vi.fn()} />,
    );
    expect(getButton(c).getAttribute("aria-pressed")).toBe("false");
    rerender(
      <RadixTooltip.Provider delayDuration={100}>
        <BrowserToggleButton open onToggle={vi.fn()} />
      </RadixTooltip.Provider>,
    );
    expect(getButton(c).getAttribute("aria-pressed")).toBe("true");
  });

  it("toggles on click", () => {
    const onToggle = vi.fn();
    const { container: c } = renderButton(
      <BrowserToggleButton open={false} onToggle={onToggle} />,
    );
    fireEvent.click(getButton(c));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("stays clickable when no file was opened yet", () => {
    // No availability prop any more: with nothing to show the entry still
    // works, opening the pane on its empty state.
    const onToggle = vi.fn();
    const { container: c } = renderButton(
      <BrowserToggleButton open={false} onToggle={onToggle} />,
    );
    const button = getButton(c);
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});