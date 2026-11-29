// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ContinuePromptCard } from "@/components/conversation/ContinuePromptCard";
import type { Interrupt } from "@/lib/continue-intent";
import { CopyProvider, copyForLanguage } from "@/lib/i18n";

const zh = copyForLanguage("zh-CN");

afterEach(cleanup);

function renderCard(interrupt: Interrupt, props: Partial<Parameters<typeof ContinuePromptCard>[0]> = {}) {
  const onContinue = vi.fn();
  const view = render(
    <CopyProvider language="zh-CN">
      <ContinuePromptCard interrupt={interrupt} onContinue={onContinue} {...props} />
    </CopyProvider>,
  );
  return { ...view, onContinue };
}

const planInterrupt: Interrupt = { at: 3, reason: "plan-open", source: "接上右侧工作区的文件树" };

describe("ContinuePromptCard", () => {
  it("names the unfinished plan item in the bar", () => {
    const { container } = renderCard(planInterrupt);
    expect(container.textContent).toContain("上次任务未完成");
    expect(container.textContent).toContain("接上右侧工作区的文件树");
    expect(container.querySelector("[data-continue-bar]")?.getAttribute("data-reason")).toBe("plan-open");
  });

  it("formats a failed tool without inventing progress", () => {
    const { container } = renderCard({ at: 2, reason: "tool-error", source: "rg" });
    expect(container.textContent).toContain("rg 执行失败");
  });

  it("fills on click and never submits the composer", () => {
    const onSubmit = vi.fn();
    const onContinue = vi.fn();
    const { container } = render(
      <CopyProvider language="zh-CN">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <ContinuePromptCard interrupt={planInterrupt} onContinue={onContinue} />
        </form>
      </CopyProvider>,
    );
    const button = container.querySelector("button")!;
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("says it is already continuing instead of offering the button twice", () => {
    const { container } = renderCard(planInterrupt, { alreadyContinuing: true });
    expect(container.textContent).toContain(zh.continuePrompt.already);
    expect(container.querySelector("button")).toBeNull();
  });
});
