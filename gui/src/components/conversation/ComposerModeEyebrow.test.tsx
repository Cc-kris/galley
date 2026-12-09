// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ComposerModeEyebrow,
  ParamControl,
} from "@/components/conversation/ComposerModeEyebrow";
import {
  MODE_PARAM_SPECS,
  composeModeArgTail,
  composeModeInvocationArg,
  type ModeParams,
  type ModeParamSpec,
  type ModeParamValue,
} from "@/components/conversation/composer-mode-model";
import { CopyProvider, useModeUiCopy } from "@/lib/i18n";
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

/**
 * Field-control harness. Since 2026-12-09 the mode fields live in the menu's
 * second step (ComposerModeMenu), and the eyebrow only echoes the picked
 * values, so the clamp / option-list rules are tested through ParamControl
 * directly with the real specs.
 */
function FieldHarness(props: {
  mode: ModeId;
  paramKey: string;
  params?: ModeParams;
  remotes?: readonly string[];
  models?: readonly string[];
  onChange: OnChange;
}) {
  const mui = useModeUiCopy();
  const spec = MODE_PARAM_SPECS[props.mode].find(
    (s) => s.key === props.paramKey,
  )!;
  return (
    <ParamControl
      spec={spec}
      params={props.params ?? {}}
      onChange={props.onChange}
      disabled={false}
      remotes={props.remotes ?? []}
      models={props.models ?? []}
      full
      mui={mui}
    />
  );
}

/** Same shell, but with a spec handed in directly — for rules that no
 * shipped mode exercises any more (e.g. the free-text 200-char cap). */
function FieldHarnessRaw(props: {
  spec: ModeParamSpec;
  params?: ModeParams;
  onChange: OnChange;
}) {
  const mui = useModeUiCopy();
  return (
    <ParamControl
      spec={props.spec}
      params={props.params ?? {}}
      onChange={props.onChange}
      disabled={false}
      remotes={[]}
      models={[]}
      full
      mui={mui}
    />
  );
}

function renderField(
  mode: ModeId,
  key: string,
  params: ModeParams = {},
  remotes: readonly string[] = [],
) {
  const onChange = vi.fn<OnChange>();
  const view = render(
    <CopyProvider language="zh-CN">
      <FieldHarness
        mode={mode}
        paramKey={key}
        params={params}
        remotes={remotes}
        onChange={onChange}
      />
    </CopyProvider>,
  );
  return { ...view, onChange };
}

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
  it("renders mode eyebrows (DOM snapshots to evidence)", () => {
    const modes: ModeId[] = [
      "goal",
      "plan",
      "hive",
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

  it("goal regression 3/3: wheel ladder lives in the menu's second step", () => {
    // 2026-12-09 裁决 4: the ceiling wheel moved out of the composer-top
    // eyebrow into the mode menu, so the eyebrow no longer opens a popover.
    const { container } = renderEyebrow("goal");
    expect(container.querySelector('[aria-label="时间上限"]')).toBeNull();
  });

  it("number clamp 1/3: below range clamps to min and shows 范围 1~16", () => {
    const { container, onChange } = renderField("hive", "workers");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "0" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 1);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "范围 1~16",
    );
  });

  it("number clamp 2/3: above range clamps to max", () => {
    const { container, onChange } = renderField("hive", "workers");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "20" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 16);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "范围 1~16",
    );
  });

  it("number clamp 3/3: in-range value passes through without hint", () => {
    const { container, onChange } = renderField("hive", "workers");
    fireEvent.change(container.querySelector('input[type="number"]')!, {
      target: { value: "5" },
    });
    expect(onChange).toHaveBeenCalledWith("workers", 5);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it("select with empty remotes offers only 本机 and never errors", () => {
    const { container } = renderField("hive", "remote", {}, []);
    const select = container.querySelector("select")!;
    expect(select.querySelectorAll("option").length).toBe(1);
    expect(select.textContent).toContain("本机");
  });

  it("select lists remotes and reports the picked one", () => {
    const { container, onChange } = renderField(
      "hive",
      "remote",
      {},
      ["studio-mac", "lab-pc"],
    );
    const select = container.querySelector("select")!;
    expect(select.querySelectorAll("option").length).toBe(3);
    fireEvent.change(select, { target: { value: "lab-pc" } });
    expect(onChange).toHaveBeenCalledWith("remote", "lab-pc");
  });

  it("every named field carries its own label (工蜂数 / 工作机器 / 工蜂模型)", () => {
    // 2026-12-09 (user): a field without a caption is guesswork — each hive
    // field must be named.
    const workers = renderField("hive", "workers");
    expect(workers.getByLabelText("工蜂数")).not.toBeNull();
    cleanup();
    const remote = renderField("hive", "remote");
    expect(remote.getByLabelText("工作机器")).not.toBeNull();
    cleanup();
    const model = renderField("hive", "model");
    expect(model.getByLabelText("工蜂模型")).not.toBeNull();
  });

  it("model select offers 跟随本会话 plus every reachable model", () => {
    const { container } = renderField("hive", "model");
    const select = container.querySelector("select")!;
    expect(select.textContent).toContain("跟随本会话");
    expect(Array.from(select.options).some((o) => o.value === "inherit")).toBe(
      true,
    );
  });

  it("eyebrow echoes the picked values instead of rendering controls", () => {
    const { container } = renderEyebrow("hive", {
      workers: 4,
      remote: "lab-pc",
      model: "Claude Sonnet 4.5",
    });
    const summary = container.querySelector(
      '[data-testid="mode-eyebrow-summary"]',
    )!;
    expect(summary.textContent).toContain("工蜂数 4");
    expect(summary.textContent).toContain("工作机器 lab-pc");
    expect(summary.textContent).toContain("工蜂模型 Claude Sonnet 4.5");
    expect(container.querySelector("select")).toBeNull();
  });

  it("text over 200 chars truncates to 200", () => {
    // No mode declares a free-text field any more (2026-12-09 裁决 3), but
    // ParamControl still enforces the cap for any future spec that does.
    const onChange = vi.fn<OnChange>();
    const { container } = render(
      <CopyProvider language="zh-CN">
        <FieldHarnessRaw
          spec={{ key: "target", kind: "text", placeholder: "urlOrSkill" }}
          onChange={onChange}
        />
      </CopyProvider>,
    );
    const input = container.querySelector('input[type="text"]')!;
    fireEvent.change(input, { target: { value: "x".repeat(250) } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const [key, value] = onChange.mock.calls[0];
    expect(key).toBe("target");
    expect(String(value).length).toBe(200);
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
    // Only hive declares named params now; morphling/autorun take the draft
    // verbatim (2026-12-09 裁决 3), so their tail is always empty.
    expect(composeModeArgTail("morphling", { target: "" })).toBe("");
    expect(composeModeArgTail("morphling", { target: "github.com/x" })).toBe(
      "",
    );
    expect(
      composeModeArgTail("hive", { workers: 3, remote: "gpu-1" }),
    ).toBe("workers=3 remote=gpu-1");
    expect(composeModeArgTail("autorun", { seed: null })).toBe("");
    expect(composeModeArgTail("goal", { budgetMinutes: 30 })).toBe("");
  });
});
