/**
 * The reading panel's rendered view of an HTML file: source ⇄ display,
 * the display leg. The markup is handed to a sandboxed iframe through
 * `srcDoc`, so the page renders on its own without widening the WebView
 * asset scope to an arbitrary path (the same bargain as `read_image`,
 * which hands Core-bounded bytes instead of a file URL).
 *
 * The sandbox keeps `allow-same-origin` off on purpose: with it, a page
 * could reach into the host WebView through `parent` / same-origin
 * storage — the app's own UI. Scripts inside the page still run
 * (`allow-scripts`), which is what a delivered chart or prototype needs.
 */
export function HtmlPreview({ source }: { source: string }) {
  return (
    <iframe
      title="HTML preview"
      srcDoc={source}
      sandbox="allow-scripts allow-popups allow-forms"
      className="h-full w-full min-h-0 flex-1 border-0 bg-white"
    />
  );
}
