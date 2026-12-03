// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ComposerModeEyebrow } from "@/components/conversation/ComposerModeEyebrow";
import {
  composeModeArgTail,
  composeModeInvocationArg,
  type ModeParams,
  type ModeParamValue,
} from "@/components/conversation/composer-mode-model";
import { CopyProvider } from "@/lib/i18n";
import type { ModeId } from "@/lib/modes";

// jsdom has no scrolling — the wheel's row click asks its list to scroll.
beforeAll(() => {
  Element.prototype.scrollTo = () => {};
});

const EVIDENCE_DIR = process.env.TASK015_EVIDENCE_DIR;

function saveSnapshot(name: string, html: string) {
  if (!EVIDENCE_DIR) return;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(join(EVIDENCE_DIR, name), html);
}

afterEach(cleanup);

type OnChange = (key: string, value: ModeParamValue) => void;

function renderEyebrow(
  mode: ModeId,
  params: ModeParams = {},
  remotes: readonly string[] = [],
) {
  const onChange = vi.fn<OnChange>();
  const onClear = vi.fn();
  const view = render(
    <Tooltip.Provider delayDuration={100}>
      <CopyProvider language="zh-CN">
        <ComposerModeEyebrow
          mode={mode}
          params={params}
          onChange={onChange}
          onClear={onClear}
          disabled={false}
          remotes={remotes}
        />
      </CopyProvider>
    </Tooltip.Provider>,
  );
  return { ...view, onChange, onClear };
}

describe("ComposerModeEyebrow", () => {
  it("renders all five mode eyebrows (DOM snapshots to evidence)", () => {
    const modes: ModeId[] = [
      "goal",
      "hive",
      "conductor",
      "morphling",
      "autorun",
    ];
    for (const mode of modes) {
      const { container } = renderEyebrow(mode);
      expect(
        container.querySelector(`[data-mode-eyebrow="${mode}"]`),
      ).not.toBeNull();
      saveSnapshot(`eyebrow-${mode}.html`, container.innerHTML);
    }
    if (EVIDENCE_DIR) {
      for (const mode of modes) {
        expect(existsSync(join(EVIDENCE_DIR, `eyebrow-${mode}.html`))).toBe(
          true,
        );
      }
    }
  });

  it("goal regression 1/3: wheel pill shows 不限 or 30m", () => {
    const none = renderEyebrow("goal", { budgetMinutes: null });
    expect(none.container.textContent).toContain("不限");
    cleanup();
    const bounded = renderEyebrow("goal", { budgetMinutes: 30 });
    expect(bounded.container.textContent).toContain("30m");
  });

  it("goal regression 2/3: X disarms via onClear", () => {
    const { container, onClear } = renderEyebrow("goal");
    fireEvent.click(
      container.querySelector('[data-testid="mode-eyebrow-clear"]')!,
    );
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("goal regression 3/3: wheel popover opens with the budget ladder", () => {
    const { container } = renderEyebrow("goal");
    fireEvent.click(container.querySelector('[aria-label="时间上限"]')!);
    const rows = document.body.querySelectorAll('[role="option"]');
    expect(rows.length).toBeGreaterThan(3);
  });

  it("number clamp 1/3: below range clamps to min and shows 范围 1~16", () => {
    const { container, onChange } = renderEyebrow("hive");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "0" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 1);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "范围 1~16",
    );
  });

  it("number clamp 2/3: above range clamps to max", () => {
    const { container, onChange } = renderEyebrow("hive");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "20" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 16);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "范围 1~16",
    );
  });

  it("number clamp 3/3: in-range value passes through without hint", () => {
    const { container, onChange } = renderEyebrow("hive");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "5" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 5);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it("text over 200 chars truncates to 200", () => {
    const { container, onChange } = renderEyebrow("morphling");
    const input = container.querySelector('input[type="text"]')!;
    fireEvent.change(input, { target: { value: "x".repeat(250) } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const [key, value] = onChange.mock.calls[0];
    expect(key).toBe("target");
    expect(String(value).length).toBe(200);
  });

  it("select with empty remotes offers only 本机 and never errors", () => {
    const { container } = renderEyebrow("hive", {}, []);
    const select = container.querySelector("select")!;
    expect(select.querySelectorAll("option").length).toBe(1);
    expect(select.textContent).toContain("本机");
  });

  it("select lists remotes and reports the picked one", () => {
    const { container, onChange } = renderEyebrow(
      "hive",
      {},
      ["studio-mac", "lab-pc"],
    );
    const select = container.querySelector("select")!;
    expect(select.querySelectorAll("option").length).toBe(3);
    fireEvent.change(select, { target: { value: "lab-pc" } });
    expect(onChange).toHaveBeenCalledWith("remote", "lab-pc");
  });

  it("conductor script pill opens a popover textarea and reports edits", () => {
    const { container, onChange } = renderEyebrow("conductor");
    fireEvent.click(container.querySelector('[aria-label="剧本"]')!);
    const area = document.body.querySelector(
      'textarea[aria-label="剧本"]',
    ) as HTMLTextAreaElement;
    expect(area).not.toBeNull();
    fireEvent.change(area, { target: { value: "step one\nstep two" } });
    expect(onChange).toHaveBeenCalledWith("script", "step one\nstep two");
  });

  it("composeModeArgTail: hive falls back to 3 workers when unset", () => {
    expect(composeModeArgTail("hive", {})).toBe("workers=3");
    expect(composeModeArgTail("hive", { workers: 5 })).toBe("workers=5");
  });

  it("composeModeInvocationArg: keeps the composer draft as the hive goal", () => {
    // Regression: the draft used to be dropped, leaving `/hive workers=3`
    // with no cluster goal at all (real-instance E2E 2026-12-03).
    expect(composeModeInvocationArg("hive", {}, "", "统计 /tmp 目录数")).toBe(
      "统计 /tmp 目录数 workers=3",
    );
    expect(
      composeModeInvocationArg("hive", { workers: 5 }, "目标 A", "补充说明"),
    ).toBe("目标 A 补充说明 workers=5");
  });

  it("composeModeInvocationArg: folds each source once, skipping blanks", () => {
    expect(composeModeInvocationArg("hive", {}, "  ", "  ")).toBe("workers=3");
    expect(composeModeInvocationArg("morphling", { target: "" }, "", "看看这个仓库")).toBe(
      "看看这个仓库",
    );
    expect(
      composeModeInvocationArg("morphling", { target: "" }, "github.com/x", ""),
    ).toBe("github.com/x");
    expect(composeModeInvocationArg("autorun", { seed: null }, "", "")).toBe("");
  });

  it("composeModeArgTail: drops empty optional values, keeps filled ones", () => {
    expect(composeModeArgTail("morphling", { target: "" })).toBe("");
    expect(composeModeArgTail("morphling", { target: "github.com/x" })).toBe(
      "target=github.com/x",
    );
    expect(
      composeModeArgTail("conductor", { taskName: "refactor", script: "" }),
    ).toBe("taskName=refactor");
    expect(composeModeArgTail("autorun", { seed: null })).toBe("");
    expect(composeModeArgTail("goal", { budgetMinutes: 30 })).toBe("");
  });
});
