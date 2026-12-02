// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { zhCopy } from "@/i18n/locales/zh";
import { openExternalUrl } from "@/lib/open-external";
import { RuntimeDependencyBlock } from "./RuntimeDependencyBlock";

vi.mock("@/lib/open-external", () => ({ openExternalUrl: vi.fn() }));
afterEach(cleanup);

describe("runtime dependency install link", () => {
  it("opens the pinned package through the shared Tauri opener exactly once", () => {
    render(
      <RuntimeDependencyBlock
        platform="qq"
        lastError="IM_SDK_MISSING: qq-botpy==1.2.1 (missing)"
        copy={zhCopy.settings.im}
      />,
    );
    const link = screen.getByRole("link", { name: "打开安装包页面" });
    expect(link.getAttribute("href")).toBe("https://pypi.org/project/qq-botpy/1.2.1/");
    expect(fireEvent.click(link)).toBe(false);
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(
      "https://pypi.org/project/qq-botpy/1.2.1/",
    );
  });
});
