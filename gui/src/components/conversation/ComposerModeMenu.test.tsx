// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as Tooltip from "@radix-ui/react-tooltip";
import { CopyProvider, copyForLanguage } from "@/lib/i18n";
import { MODES } from "@/lib/modes";
import { ComposerModeMenu } from "./ComposerModeMenu";

const copy = copyForLanguage("zh-CN");
afterEach(cleanup);

function renderMenu(
  over: Partial<Parameters<typeof ComposerModeMenu>[0]> = {},
) {
  return render(
    <CopyProvider language="zh-CN">
      <Tooltip.Provider>
        <ComposerModeMenu
          armedMode={null}
          modeArg=""
          disabled={false}
          onArm={vi.fn()}
          onDisarm={vi.fn()}
          {...over}
        />
      </Tooltip.Provider>
    </CopyProvider>,
  );
}

function rows() {
  return Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-mode-id]"),
  );
}

describe("ComposerModeMenu availability", () => {
  it("disables every GA mode while the runtime is unavailable", async () => {
    renderMenu({ gaRuntimeReady: false });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    const gaRows = rows().filter((row) => row.dataset.modeId !== "goal");
    expect(gaRows).toHaveLength(
      MODES.filter((mode) => mode.requires === "ga-runtime").length,
    );
    expect(gaRows.map((row) => row.dataset.modeId)).toEqual(
      MODES.filter((mode) => mode.requires === "ga-runtime").map(
        (mode) => mode.id,
      ),
    );
    for (const row of gaRows) {
      expect(row.getAttribute("aria-disabled")).toBe("true");
      expect(row.getAttribute("title")).toBe(copy.composer.modeRequiresRuntime);
    }
    fireEvent.focus(gaRows[0]);
    await waitFor(() => {
      expect(
        screen
          .getAllByRole("tooltip")
          .some((tip) => tip.textContent === copy.composer.modeRequiresRuntime),
      ).toBe(true);
    });
    expect(
      rows()
        .find((row) => row.dataset.modeId === "goal")
        ?.getAttribute("aria-disabled"),
    ).toBe("false");
  });

  it("shows the armed mode as running and prevents every mode switch", () => {
    const onArm = vi.fn();
    renderMenu({
      armedMode: "conductor",
      modeArg: "task",
      disabled: true,
      gaRuntimeReady: true,
      onArm,
    });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    expect(
      document.querySelector('[data-mode-id="conductor"]')?.textContent,
    ).toContain(copy.conversation.running);
    for (const row of rows()) {
      expect(row.getAttribute("aria-disabled")).toBe("true");
      expect(row.getAttribute("title")).toBe(copy.composer.modeSwitchBlocked);
      fireEvent.click(row);
    }
    expect(
      document
        .querySelector('[data-mode-id="conductor"]')!
        .getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(onArm).not.toHaveBeenCalled();
  });

  it("ignores unavailable clicks without changing selection or arming", () => {
    const onArm = vi.fn();
    renderMenu({
      armedMode: "goal",
      disabled: false,
      gaRuntimeReady: false,
      onArm,
    });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    const selected = document.querySelector('[data-mode-id="goal"]')!;
    fireEvent.click(document.querySelector('[data-mode-id="conductor"]')!);
    expect(
      document
        .querySelector('[data-mode-id="conductor"]')!
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(selected.getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(selected, { key: "Enter" });
    expect(onArm).not.toHaveBeenCalled();
  });
});

it("keeps mode selection unavailable for a busy session without an armed mode", () => {
  renderMenu({ armedMode: null, disabled: true, gaRuntimeReady: true });
  fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
  for (const row of rows()) {
    expect(row.getAttribute("aria-disabled")).toBe("true");
  }
});

describe("ComposerModeMenu arming", () => {
  // 2026-12-04: clicking a row used to only fill the draft, leaving `onArm`
  // for the footer button. Users reported "the other modes don't work" —
  // they clicked, the menu kept the mode off, and the footer button was
  // easy to miss. One click must arm.
  it("arms on a single click and closes the menu", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="plan"]')!);
    expect(onArm).toHaveBeenCalledWith("plan", "");
  });

  it("carries the typed argument into the arm call", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, armedMode: null, onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    // Clicking the row arms with the (empty) draft; the eyebrow box owns
    // the follow-up edit.
    expect(onArm).toHaveBeenCalledWith("hive", "");
  });

  it("reopening the armed mode does not re-arm it", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, armedMode: "conductor", modeArg: "task", onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="conductor"]')!);
    expect(onArm).not.toHaveBeenCalled();
  });
});
