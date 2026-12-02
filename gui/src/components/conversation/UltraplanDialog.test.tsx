// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { CopyProvider } from "@/lib/i18n";
import { UltraplanDialog } from "./UltraplanDialog";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeTextFile: vi.fn() }));

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockResolvedValue(null);
});

function renderDialog(onExecute = vi.fn()) {
  render(<CopyProvider language="zh-CN"><UltraplanDialog open onOpenChange={vi.fn()} initialGoal="修复登录" onExecute={onExecute} /></CopyProvider>);
  return onExecute;
}

describe("UltraplanDialog", () => {
  it("generates through GA, checks an item, and feeds back only pending work", async () => {
    const onExecute = renderDialog();
    fireEvent.change(screen.getByLabelText("目标"), { target: { value: "修复登录\n添加测试\n更新文档" } });
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("create_ga_ultraplan", { goal: "修复登录\n添加测试\n更新文档", tasks: ["修复登录", "添加测试", "更新文档"] }));
    const boxes = await screen.findAllByRole("checkbox");
    fireEvent.click(boxes[0]);
    fireEvent.click(screen.getByRole("button", { name: "执行未完成项" }));
    expect(onExecute).toHaveBeenCalledOnce();
    expect(onExecute.mock.calls[0][0]).not.toContain("1. 修复登录");
    expect(onExecute.mock.calls[0][0]).toContain("1. 添加测试");
    expect(onExecute.mock.calls[0][0]).toContain("2. 更新文档");
  });

  it("shows bridge failures instead of displaying a fabricated plan", async () => {
    vi.mocked(invoke).mockRejectedValue(new Error("GA unavailable"));
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "生成计划" }));
    expect((await screen.findByRole("alert")).textContent).toContain("GA unavailable");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
});
