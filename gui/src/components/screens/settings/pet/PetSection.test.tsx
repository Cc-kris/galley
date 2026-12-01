// @vitest-environment jsdom
/**
 * TASK-021 — the pet section as the user meets it: off by default, the
 * four appearance rows present but gated, every edit emitting the whole
 * object, and a runtime that refuses to start degrading instead of
 * throwing.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PetSection } from "./PetSection";
import { DEFAULT_PET_PREFS, type PetPrefs } from "./pet-prefs";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PET_TITLE = "显示桌面宠物";

function gatedRows(container: HTMLElement) {
  return container.querySelectorAll('[aria-disabled="true"]');
}

describe("PetSection", () => {
  it("starts off, with the switch off and the four rows gated", () => {
    const { container } = render(<PetSection />);
    const toggle = screen.getByRole("switch", { name: PET_TITLE });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(gatedRows(container)).toHaveLength(4);
  });

  it("turned on, the four rows become operable", () => {
    const prefs: PetPrefs = { ...DEFAULT_PET_PREFS, enabled: true };
    const { container } = render(<PetSection prefs={prefs} />);
    expect(gatedRows(container)).toHaveLength(0);
    expect(screen.getByRole("switch", { name: PET_TITLE }).getAttribute("aria-checked")).toBe(
      "true",
    );
    // Segments are real, clickable radios once the gate lifts.
    const large = screen.getByRole("radio", { name: "大" });
    expect((large as HTMLButtonElement).disabled).toBe(false);
  });

  it("gated rows stay readable and keep their values while off", () => {
    const prefs: PetPrefs = {
      ...DEFAULT_PET_PREFS,
      size: "large",
      anchor: "follow-cursor",
    };
    const { container } = render(<PetSection prefs={prefs} />);
    // The row is disabled, not removed: a vanishing control reads as a bug
    // and the user's choice would look forgotten.
    expect(gatedRows(container)).toHaveLength(4);
    const large = screen.getByRole("radio", { name: "大" });
    expect(large.getAttribute("aria-checked")).toBe("true");
    expect((screen.getByRole("radio", { name: "跟随鼠标" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("an edit emits the whole object, not just the changed field", () => {
    const onChange = vi.fn();
    const prefs: PetPrefs = { ...DEFAULT_PET_PREFS, enabled: true };
    render(<PetSection prefs={prefs} onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "大" }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as PetPrefs;
    expect(Object.keys(next).sort()).toEqual(
      ["anchor", "enabled", "inChat", "size", "skin"].sort(),
    );
    expect(next.size).toBe("large");
    expect(next.enabled).toBe(true);
  });

  it("five clicks inside the debounce window start the pet once", async () => {
    vi.useFakeTimers();
    const onEnabledChange = vi.fn();
    render(<PetSection onEnabledChange={onEnabledChange} />);

    const toggle = screen.getByRole("switch", { name: PET_TITLE });
    for (let i = 0; i < 5; i += 1) fireEvent.click(toggle);
    expect(onEnabledChange).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(onEnabledChange).toHaveBeenCalledTimes(1);
    expect(onEnabledChange).toHaveBeenCalledWith(true);
  });

  it("a refused start shows a hint and leaves the section usable", async () => {
    vi.useFakeTimers();
    const onEnabledChange = vi.fn(() => Promise.reject(new Error("no runtime")));
    render(<PetSection onEnabledChange={onEnabledChange} />);

    fireEvent.click(screen.getByRole("switch", { name: PET_TITLE }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(onEnabledChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("宠物进程未就绪");
    // Still rendered and still operable — the rejection did not escape.
    expect(screen.getByRole("switch", { name: PET_TITLE })).toBeTruthy();
  });
});
