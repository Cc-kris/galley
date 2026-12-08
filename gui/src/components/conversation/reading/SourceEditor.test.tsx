/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const writeLocalFile = vi.fn();
vi.mock("@/lib/local-files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/local-files")>()),
  writeLocalFile: (...args: unknown[]) => writeLocalFile(...args),
  reportFileError: () => undefined,
}));

import { SourceEditor } from "./SourceEditor";

const mounted: Array<{ root: Root; host: HTMLElement }> = [];

afterEach(() => {
  for (const { root, host } of mounted.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});

function mount(props: { path: string; content: string; onSaved?: (c: string) => void }) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, host });
  act(() => root.render(<SourceEditor {...props} />));
  const area = host.querySelector("textarea")!;
  const buttons = [...host.querySelectorAll("button")];
  const save = buttons.find((b) => b.className.includes("bg-brand"))!;
  const revert = buttons.find((b) => !b.className.includes("bg-brand"))!;
  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };
  const type = (value: string) =>
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!;
      setter.call(area, value);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const rerender = (next: { path: string; content: string; onSaved?: (c: string) => void }) =>
    act(() => root.render(<SourceEditor {...next} />));
  return { host, area, save, revert, type, flush, rerender };
}

describe("SourceEditor", () => {
  beforeEach(() => writeLocalFile.mockReset());

  it("keeps Save disabled until the draft differs from disk", () => {
    const view = mount({ path: "/tmp/a.py", content: "print('hi')\n" });
    expect(view.area.tagName).toBe("TEXTAREA");
    expect(view.area.value).toBe("print('hi')\n");
    expect(view.save.disabled).toBe(true);
    view.type("print('bye')\n");
    expect(view.save.textContent).toBe("保存");
    expect(view.save.disabled).toBe(false);
    expect(view.host.textContent).toContain("未保存");
  });

  it("writes the draft back through the shared access command and reports the saved text", async () => {
    writeLocalFile.mockResolvedValue({
      path: "/tmp/a.py",
      kind: "text",
      content: "print('bye')\n",
    });
    const props = { path: "/tmp/a.py", content: "print('hi')\n" };
    const view = mount(props);
    view.type("print('bye')\n");
    await act(async () => view.save.click());
    await view.flush();
    expect(writeLocalFile).toHaveBeenCalledWith("/tmp/a.py", "print('bye')\n");
    // The parent adopts the saved text as the new baseline (what the panel
    // does through onSaved); the editor must then report "clean".
    view.rerender({ ...props, content: "print('bye')\n" });
    expect(view.host.textContent).not.toContain("未保存");
    expect(view.save.disabled).toBe(true);
  });

  it("keeps the draft on screen when the save fails", async () => {
    writeLocalFile.mockImplementationOnce(async () => {
      throw new Error("local_file_missing");
    });
    const onSaved = vi.fn();
    const view = mount({ path: "/tmp/a.py", content: "a", onSaved });
    view.type("b");
    await act(async () => view.save.click());
    await view.flush();
    expect(onSaved).not.toHaveBeenCalled();
    expect(view.area.value).toBe("b");
    expect(view.save.disabled).toBe(false);
  });

  it("reverts the draft to the disk text", () => {
    const view = mount({ path: "/tmp/a.py", content: "a" });
    view.type("b");
    act(() => view.revert.click());
    expect(view.area.value).toBe("a");
    expect(view.save.disabled).toBe(true);
  });
});
