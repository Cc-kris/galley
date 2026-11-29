// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ModeRunMarkers,
  type ModeRunMarkerData,
} from "@/components/conversation/ModeRunMarkers";
import { CopyProvider } from "@/lib/i18n";
import { useUiStore } from "@/stores/ui";

beforeEach(() => {
  useUiStore.setState({ toasts: [] });
});

afterEach(cleanup);

function renderMarkers(
  markers: ModeRunMarkerData[],
  props: Partial<Parameters<typeof ModeRunMarkers>[0]> = {},
) {
  const onStopNative = vi.fn(async () => {});
  const onStopFacade = vi.fn(async () => {});
  const view = render(
    <CopyProvider language="zh-CN">
      <ModeRunMarkers
        markers={markers}
        onStopNative={onStopNative}
        onStopFacade={onStopFacade}
        {...props}
      />
    </CopyProvider>,
  );
  return { ...view, onStopNative, onStopFacade };
}

describe("ModeRunMarkers", () => {
  it("renders the three run states", () => {
    const { container } = renderMarkers([
      { id: "a", mode: "hive", state: "running", summary: "3 workers · 本机" },
      { id: "b", mode: "hive", state: "stopped", summary: "3 workers" },
      { id: "c", mode: "hive", state: "done", summary: "3 workers" },
    ]);
    expect(container.querySelector('[data-mode-state="running"]')?.textContent).toContain(
      "运行中",
    );
    expect(container.querySelector('[data-mode-state="stopped"]')?.textContent).toContain(
      "已停止",
    );
    expect(container.querySelector('[data-mode-state="done"]')?.textContent).toContain(
      "已完成",
    );
  });

  it("goal stop goes through the native stop path", async () => {
    const { container, onStopNative, onStopFacade } = renderMarkers([
      { id: "g", mode: "goal", state: "running", summary: "30m", stoppable: true },
    ]);
    fireEvent.click(container.querySelector('[data-testid="mode-marker-stop"]')!);
    await waitFor(() => expect(onStopNative).toHaveBeenCalledTimes(1));
    expect(onStopFacade).not.toHaveBeenCalled();
  });

  it("GA stop goes through the facade stop path", async () => {
    const { container, onStopNative, onStopFacade } = renderMarkers([
      { id: "h", mode: "hive", state: "running", summary: "3 workers", stoppable: true },
    ]);
    fireEvent.click(container.querySelector('[data-testid="mode-marker-stop"]')!);
    await waitFor(() => expect(onStopFacade).toHaveBeenCalledTimes(1));
    expect(onStopNative).not.toHaveBeenCalled();
  });

  it("marks a stopped run as 已停止 after a successful stop", async () => {
    const { container } = renderMarkers([
      { id: "h", mode: "hive", state: "running", stoppable: true },
    ]);
    fireEvent.click(container.querySelector('[data-testid="mode-marker-stop"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-mode-state="stopped"]')).not.toBeNull(),
    );
  });

  it("a run flagged as not stoppable shows no stop button", () => {
    const { container } = renderMarkers([
      { id: "h", mode: "hive", state: "running", stoppable: false },
    ]);
    expect(container.querySelector('[data-testid="mode-marker-stop"]')).toBeNull();
  });

  it("a run whose stop capability is missing shows a disabled stop button with a tooltip", () => {
    const { container } = renderMarkers(
      [{ id: "h2", mode: "hive", state: "running", summary: "3 workers" }],
      { onStopFacade: undefined },
    );
    const stop = container.querySelector('[data-testid="mode-marker-stop"]');
    expect(stop).not.toBeNull();
    expect((stop as HTMLButtonElement).disabled).toBe(true);
    expect(stop?.getAttribute("title")).toContain("停止能力未就绪");
    expect(container.textContent).toContain("运行中");
  });

  it("a timed-out stop keeps 运行中 and toasts the retry hint", async () => {
    const slow = vi.fn(
      () => new Promise<void>((resolve) => window.setTimeout(resolve, 200)),
    );
    const { container } = renderMarkers(
      [{ id: "h", mode: "hive", state: "running", stoppable: true }],
      { onStopFacade: slow, stopTimeoutMs: 20 },
    );
    fireEvent.click(container.querySelector('[data-testid="mode-marker-stop"]')!);
    await waitFor(() => {
      const toasts = useUiStore.getState().toasts;
      expect(toasts.length).toBe(1);
      expect(toasts[0].message).toBe("停止请求超时，稍后重试。");
    });
    expect(container.querySelector('[data-mode-state="running"]')).not.toBeNull();
  });

  it("keeps only the 3 most recent markers and expands the history", () => {
    const markers: ModeRunMarkerData[] = Array.from({ length: 5 }, (_, i) => ({
      id: `m${i}`,
      mode: "hive" as const,
      state: "done" as const,
      summary: `run ${i}`,
    }));
    const { container } = renderMarkers(markers);
    expect(container.querySelectorAll("[data-mode-run-marker]").length).toBe(3);
    const more = container.querySelector(
      '[data-testid="mode-markers-expand"]',
    ) as HTMLButtonElement;
    expect(more).not.toBeNull();
    fireEvent.click(more);
    expect(container.querySelectorAll("[data-mode-run-marker]").length).toBe(5);
    fireEvent.click(
      container.querySelector('[data-testid="mode-markers-collapse"]')!,
    );
    expect(container.querySelectorAll("[data-mode-run-marker]").length).toBe(3);
  });

  it("legacy rows without state show the mode name only", () => {
    const { container } = renderMarkers([
      { id: "old", mode: "hive", summary: "3 workers" },
    ]);
    expect(container.textContent).toContain("蜂群 Hive");
    expect(container.querySelector("[data-mode-state]")).toBeNull();
    expect(container.querySelector('[data-testid="mode-marker-stop"]')).toBeNull();
    expect(container.textContent).not.toContain("3 workers");
  });
});
