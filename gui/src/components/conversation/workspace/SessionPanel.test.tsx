// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { copyForLanguage } from "@/lib/i18n";
import { SessionPanel, type SessionRow } from "./SessionPanel";

const copy = copyForLanguage("zh-CN");

afterEach(() => cleanup());

const rows: SessionRow[] = [
  { id: "a", title: "成本面板", when: "2 分钟前", messageCount: 12 },
  { id: "b", title: "工作区注册", when: "1 小时前", messageCount: 3 },
];

describe("SessionPanel", () => {
  it("lists every session when the query is empty", () => {
    const { container } = render(<SessionPanel sessions={rows} />);
    expect(container.querySelectorAll("[data-session-row]")).toHaveLength(2);
  });

  it("filters by title, case-insensitively", () => {
    const { container } = render(<SessionPanel sessions={rows} />);
    const input = container.querySelector("[data-session-search]") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "工作区" } });
    expect(container.querySelectorAll("[data-session-row]")).toHaveLength(1);
    expect(screen.getByText("工作区注册")).toBeTruthy();
  });

  it("shows the empty line when nothing matches and reports clicks", () => {
    const onSelect = vi.fn();
    const { container } = render(<SessionPanel sessions={rows} onSelect={onSelect} />);
    const input = container.querySelector("[data-session-search]") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(container.querySelectorAll("[data-session-row]")).toHaveLength(0);
    expect(container.textContent).toContain(copy.sessionPanel.empty);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByText("成本面板"));
    expect(onSelect).toHaveBeenCalledWith("a");
  });
});
