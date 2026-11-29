// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyProvider, copyForLanguage } from "@/lib/i18n";
import { getSlashCommands, type SlashCommand } from "@/lib/slash-commands";

import { ComposerSlashMenu } from "./ComposerSlashMenu";

const copy = copyForLanguage("zh-CN");
const commands = getSlashCommands();

function renderMenu(
  list: readonly SlashCommand[] = commands,
  activeIndex = 0,
  onFill = vi.fn(),
  onHover = vi.fn(),
) {
  return render(
    <CopyProvider language="zh-CN">
      <ComposerSlashMenu
        commands={list}
        activeIndex={activeIndex}
        onFill={onFill}
        onHover={onHover}
      />
    </CopyProvider>,
  );
}

afterEach(cleanup);

describe("ComposerSlashMenu", () => {
  it("lists every registered command with its slash prefix", () => {
    const { container } = renderMenu();
    const names = Array.from(container.querySelectorAll("[data-slash-item]")).map((el) =>
      el.getAttribute("data-slash-item"),
    );
    expect(names).toEqual(commands.map((command) => command.name));
    expect(container.textContent).toContain("/continue");
  });

  it("marks only the active row", () => {
    const { container } = renderMenu(commands, 1);
    const rows = Array.from(container.querySelectorAll("[data-slash-item]"));
    expect(rows[1].getAttribute("data-active")).toBe("true");
    expect(rows[0].getAttribute("data-active")).toBeNull();
  });

  it("fills the picked command through onFill", () => {
    const onFill = vi.fn();
    const { container } = renderMenu(commands, 0, onFill);
    const row = container.querySelector('[data-slash-item="review"]');
    // mousedown, not click: the row prevents default so the textarea keeps
    // its caret while the fill lands.
    fireEvent.mouseDown(row!);
    expect(onFill).toHaveBeenCalledTimes(1);
    expect(onFill.mock.calls[0][0].name).toBe("review");
  });

  it("reports hover by index so the keyboard highlight follows the pointer", () => {
    const onHover = vi.fn();
    const { container } = renderMenu(commands, 0, vi.fn(), onHover);
    fireEvent.mouseEnter(container.querySelector('[data-slash-item="model"]')!);
    expect(onHover).toHaveBeenCalledWith(commands.findIndex((c) => c.name === "model"));
  });

  it("explains an empty result instead of rendering nothing", () => {
    const { container } = renderMenu([], 0);
    expect(container.textContent).toContain(copy.slash.noMatch);
    expect(container.querySelectorAll("[data-slash-item]").length).toBe(0);
  });
});
