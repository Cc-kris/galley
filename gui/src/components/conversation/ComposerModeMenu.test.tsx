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
      armedMode: "hive",
      modeArg: "task",
      disabled: true,
      gaRuntimeReady: true,
      onArm,
    });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    expect(
      document.querySelector('[data-mode-id="hive"]')?.textContent,
    ).toContain(copy.conversation.running);
    for (const row of rows()) {
      expect(row.getAttribute("aria-disabled")).toBe("true");
      expect(row.getAttribute("title")).toBe(copy.composer.modeSwitchBlocked);
      fireEvent.click(row);
    }
    expect(
      document
        .querySelector('[data-mode-id="hive"]')!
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
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    expect(
      document
        .querySelector('[data-mode-id="hive"]')!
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
  // 2026-12-09 (user): picking a mode opens a second step with its fields
  // (工蜂数 / 工作机器 / 工蜂模型), and 启用 arms it. Goal keeps its native
  // single-click path.
  const armButton = () =>
    document.querySelector<HTMLButtonElement>('[data-testid="mode-arm"]')!;

  it("opens the parameter step instead of arming on the first click", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    expect(onArm).not.toHaveBeenCalled();
    // Second step: labelled fields, no free-form-only box.
    expect(screen.getByText("工蜂数：")).toBeTruthy();
    expect(screen.getByText("工作机器：")).toBeTruthy();
    expect(screen.getByText("工蜂模型：")).toBeTruthy();
  });

  it("arms with the picked parameters from the second step", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, onArm, remotes: ["nora"] });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    fireEvent.change(screen.getByLabelText("工蜂数"), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText("工作机器"), {
      target: { value: "nora" },
    });
    fireEvent.click(armButton());
    expect(onArm).toHaveBeenCalledWith(
      "hive",
      "",
      expect.objectContaining({ workers: 5, remote: "nora" }),
    );
  });

  it("carries the typed objective into the arm call", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, armedMode: null, onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    fireEvent.change(document.getElementById("composer-mode-arg")!, {
      target: { value: "整理 docs" },
    });
    fireEvent.click(armButton());
    expect(onArm).toHaveBeenCalledWith(
      "hive",
      "整理 docs",
      expect.any(Object),
    );
  });

  it("walks back to the list without arming", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    fireEvent.click(
      document.querySelector('[aria-label="返回模式列表"]') as HTMLElement,
    );
    expect(rows().length).toBe(MODES.length);
    expect(onArm).not.toHaveBeenCalled();
  });

  it("reopening the armed mode does not re-arm it", () => {
    const onArm = vi.fn();
    renderMenu({ gaRuntimeReady: true, armedMode: "hive", modeArg: "task", onArm });
    fireEvent.click(document.querySelector('[aria-haspopup="menu"]')!);
    fireEvent.click(document.querySelector('[data-mode-id="hive"]')!);
    // Already armed: the second step shows 退出模式, not a second 启用, so a
    // stray click cannot reset the parameter bag.
    expect(armButton()).toBeNull();
    expect(onArm).not.toHaveBeenCalled();
  });
});
