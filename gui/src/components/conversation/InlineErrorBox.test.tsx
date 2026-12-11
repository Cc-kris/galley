import * as Tooltip from "@radix-ui/react-tooltip";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InlineErrorBox } from "./InlineErrorBox";
import { MarkdownView } from "./MarkdownView";
import { CopyProvider } from "@/lib/i18n";
import { LocalFilesContext } from "@/lib/local-files";

function renderMarkdown(source: string, documentPath?: string) {
  return renderToStaticMarkup(
    <CopyProvider language="zh-CN">
      <Tooltip.Provider>
        <LocalFilesContext.Provider value={null}>
          <MarkdownView
            source={source}
            variant="agent"
            documentPath={documentPath}
          />
        </LocalFilesContext.Provider>
      </Tooltip.Provider>
    </CopyProvider>,
  );
}

describe("InlineErrorBox & MarkdownView integration", () => {
  it("renders headline on first line and (CODE raw) on second line", () => {
    const html = renderToStaticMarkup(
      <CopyProvider language="zh-CN">
        <InlineErrorBox
          notice={{
            code: "UPSTREAM_DOWN",
            severity: "error",
            raw: "!!!Error: HTTP 503: Service unavailable",
            params: { statusCode: 503 },
          }}
        />
      </CopyProvider>,
    );
    expect(html).toContain('data-inline-error-code="UPSTREAM_DOWN"');
    expect(html).toContain('data-inline-error-severity="error"');
    expect(html).toContain("服务暂时不可用，请稍后重试");
    expect(html).toContain("UPSTREAM_DOWN");
    expect(html).toContain("!!!Error: HTTP 503: Service unavailable");
  });

  it("renders inline error cards inside MarkdownView replies", () => {
    const html = renderMarkdown(
      "部分回答\n\n[!!! Response truncated: max_tokens !!!]",
    );
    expect(html).toContain("部分回答");
    expect(html).toContain('data-inline-error-code="TRUNCATED_MAX_TOKENS"');
    expect(html).toContain("回复超长被截断");
  });

  it("does not transform error markers inside fenced code blocks or document preview", () => {
    const fenced = renderMarkdown("```\n!!!Error: HTTP 503: demo\n```");
    expect(fenced).not.toContain("data-inline-error-code");

    const docPreview = renderMarkdown(
      "!!!Error: HTTP 503: demo",
      "/tmp/doc.md",
    );
    expect(docPreview).not.toContain("data-inline-error-code");
  });
});
