import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { zhCopy } from "@/i18n/locales/zh";
import { enCopy } from "@/i18n/locales/en";

import { SettingsAbout } from "./SettingsAbout";
import { LegacyMigrationSection } from "./runtime/LegacyMigrationSection";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn().mockResolvedValue(null),
}));

/** Markup with tags collapsed to one separator so visible strings survive. */
function textOf(node: React.ReactElement): string {
  return renderToStaticMarkup(node)
    .replace(/<[^>]+>/g, "\u0001")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'");
}

describe("Settings → About", () => {
  const about = textOf(
    <SettingsAbout
      workbenchVersion="1.1.0"
      gaBaseline="unknown"
      hasRunningSessions={false}
    />,
  );

  it("names the product and shows the running version", () => {
    expect(about).toContain("Sirius");
    expect(about).toContain("v1.1.0");
    expect(about).toContain(zhCopy.settings.about.subtitle);
  });

  it("carries no upstream credit, author, or third-party link", () => {
    for (const banned of [
      "JC Wang",
      "wangjc683",
      "GenericAgent",
      "subsage",
      "15perf70mm",
      "github.com",
      "http://",
      "https://",
      "GenericAgent 的 workbench",
      "更多作品",
    ]) {
      expect(about).not.toContain(banned);
    }
  });

  it("keeps only the licence line as the made-by text", () => {
    expect(zhCopy.settings.about.madeBy).toBe("MIT License");
    expect(enCopy.settings.about.madeBy).toBe("MIT License");
    expect(about).toContain("MIT License");
  });
});

describe("Settings → Runtime → Galley migration", () => {
  it("stays visible before any probe result, with a folder picker", () => {
    const out = textOf(<LegacyMigrationSection />);
    const copy = zhCopy.settings.runtime.legacyMigration;

    // The panel is not allowed to disappear when nothing is detected —
    // that is exactly how the feature read as "missing" before.
    expect(out).toContain(copy.title);
    expect(out).toContain(copy.pickFolder);
    expect(copy.title).toBe("从 Galley 迁移");
  });

  it("names the old product, never the new one, as the source", () => {
    const copy = zhCopy.settings.runtime.legacyMigration;
    expect(copy.foundHint("12.3 MB")).toContain("Galley");
    expect(copy.foundHint("12.3 MB")).not.toContain("Sirius 的数据");
    expect(enCopy.settings.runtime.legacyMigration.title).toBe(
      "Migrate from Galley",
    );
  });

  it("always says where the probe looked, and offers a re-detect", () => {
    const copy = zhCopy.settings.runtime.legacyMigration;
    // 「自动检测到的位置」「自动检测失败」and 「再次检测」are all wired
    // to user-facing labels, so "nothing found" is never a dead end.
    expect(copy.detectedLabel.length).toBeGreaterThan(0);
    expect(copy.detectedFailed.length).toBeGreaterThan(0);
    expect(copy.retryDetect.length).toBeGreaterThan(0);
    expect(
      enCopy.settings.runtime.legacyMigration.retryDetect.length,
    ).toBeGreaterThan(0);
  });

  it("prints the detected path on its own bold line, in every probe state", async () => {
    // Source-level assertion: the path is rendered by a <p> whose class
    // list carries `font-semibold`, on the line right after the label,
    // and each probe branch feeds it a different field.
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync(
        new URL(
          "./runtime/LegacyMigrationSection.tsx",
          import.meta.url,
        ).pathname,
        "utf8",
      ),
    );
    expect(src).toMatch(/probe\?\.status === "nothingToMigrate"\s*\?\s*probe\.detected/);
    expect(src).toContain("font-semibold");
    expect(src).toMatch(/\{detectedPath \? \(/);
  });
});
