import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { enCopy } from "@/i18n/locales/en";
import { zhCopy } from "@/i18n/locales/zh";
import { isRuntimeDependencyError } from "./channel-error";
import { RuntimeDependencyBlock } from "./RuntimeDependencyBlock";

const error = "IM_SDK_MISSING: qq-botpy==1.2.1 (missing)";

describe("runtime dependency degradation", () => {
  it("recognizes only the machine-readable SDK error", () => {
    expect(isRuntimeDependencyError(error)).toBe(true);
    expect(isRuntimeDependencyError("IM_RUNTIME_MISSING: runtime absent")).toBe(false);
    expect(isRuntimeDependencyError(null)).toBe(false);
  });

  it("renders a separate Chinese title and clickable pinned package link", () => {
    const html = renderToStaticMarkup(
      <RuntimeDependencyBlock platform="qq" lastError={error} copy={zhCopy.settings.im} />,
    );
    expect(html).toContain("运行时组件未安装");
    expect(html).toContain('href="https://pypi.org/project/qq-botpy/1.2.1/"');
    expect(html).toContain("pip install qq-botpy==1.2.1");
    expect(html).not.toContain("ChannelFailureBlock");
  });

  it.each(["dingtalk", "wecom"] as const)("has an English install target for %s", (platform) => {
    const html = renderToStaticMarkup(
      <RuntimeDependencyBlock
        platform={platform}
        lastError={`IM_SDK_MISSING: ${platform} (version_mismatch)`}
        copy={enCopy.settings.im}
      />,
    );
    expect(html).toContain("Runtime components not installed");
    expect(html).toContain("https://pypi.org/project/");
    expect(html).toContain("never installs it automatically");
  });
});
