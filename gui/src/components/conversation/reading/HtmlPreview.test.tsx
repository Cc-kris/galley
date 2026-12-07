import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HtmlPreview } from "./HtmlPreview";

function render(source: string) {
  return renderToStaticMarkup(<HtmlPreview source={source} />);
}

describe("HtmlPreview", () => {
  it("hands the markup to a sandboxed iframe through srcDoc", () => {
    const html = render("<h1>你好</h1><script>1</script>");
    // Rendered view, not escaped source: the tag travels as srcDoc markup
    // (attribute-escaped in the static markup, the browser unescapes it).
    expect(html).toContain("<iframe");
    expect(html).toContain('sandbox="allow-scripts allow-popups allow-forms"');
    expect(html).toContain('srcDoc="&lt;h1&gt;你好&lt;/h1&gt;');
  });
  it("does not grant the page the app's own origin", () => {
    expect(render("<p>x</p>")).not.toContain("allow-same-origin");
  });
});
