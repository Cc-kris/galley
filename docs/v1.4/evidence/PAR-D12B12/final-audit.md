# Final audit

## status

```text
$ git status --short
 M core/src/commands/cost.rs
 M core/src/lib.rs
 M gui/src/components/conversation/Composer.tsx
 M gui/src/components/conversation/ComposerModeMenu.tsx
 M gui/src/components/conversation/composer-props.ts
 M gui/src/components/conversation/workspace/CostBoard.test.tsx
 M gui/src/components/conversation/workspace/CostBoard.tsx
 M gui/src/components/screens/MainView.tsx
 M gui/src/i18n/locales/en.ts
 M gui/src/i18n/locales/zh.ts
 M gui/src/lib/modes.ts
?? gui/src/components/conversation/ComposerModeMenu.test.tsx
?? gui/src/components/conversation/workspace/CostExportDialog.tsx
?? gui/src/lib/cost-export.test.ts
?? gui/src/lib/cost-export.ts
?? progress.md
exit_code=0
```

## diff-check

```text
$ git diff --check
exit_code=0
```

## diff-stat

```text
$ git diff --stat
 core/src/commands/cost.rs                          |  85 +++++++++++++++
 core/src/lib.rs                                    |   1 +
 gui/src/components/conversation/Composer.tsx       |   4 +-
 .../components/conversation/ComposerModeMenu.tsx   | 114 ++++++++++++++-------
 gui/src/components/conversation/composer-props.ts  |   2 +
 .../conversation/workspace/CostBoard.test.tsx      |   3 +
 .../conversation/workspace/CostBoard.tsx           | 101 +++++++++++++++---
 gui/src/components/screens/MainView.tsx            |   6 ++
 gui/src/i18n/locales/en.ts                         |  10 ++
 gui/src/i18n/locales/zh.ts                         |  10 ++
 gui/src/lib/modes.ts                               |  59 +++++++++--
 11 files changed, 337 insertions(+), 58 deletions(-)
exit_code=0
```

## ga-runtime

```text
$ rg -n ga-runtime gui/src
gui/src/stores/browser-control.ts:210:      // docs/managed-ga-runtime/browser-control.md asks for before the
gui/src/lib/slash-commands.ts:39:  disabledReason?: "ga-runtime" | null;
gui/src/lib/modes.ts:36:  requires: "ga-runtime" | null;
gui/src/lib/modes.ts:54:    requires: "ga-runtime",
gui/src/lib/modes.ts:61:    requires: "ga-runtime",
gui/src/lib/modes.ts:68:    requires: "ga-runtime",
gui/src/lib/modes.ts:75:    requires: "ga-runtime",
gui/src/components/conversation/ComposerModeMenu.tsx:165:                getMode(id).requires === "ga-runtime" && !gaRuntimeReady;
gui/src/components/conversation/ComposerModeMenu.test.tsx:51:      MODES.filter((mode) => mode.requires === "ga-runtime").map(
exit_code=0
```

## csv

```text
$ rg -n csv gui/src core/src/commands/cost.rs
core/src/commands/cost.rs:136:fn csv_field(value: &str) -> String {
core/src/commands/cost.rs:144:fn cost_summary_csv(summary: &crate::db::CostSummary) -> String {
core/src/commands/cost.rs:149:            csv_field(&bucket.key),
core/src/commands/cost.rs:169:        CostExportFormat::Csv => Ok(cost_summary_csv(&summary)),
core/src/commands/cost.rs:180:    fn cost_csv_escapes_quotes_commas_and_newlines() {
core/src/commands/cost.rs:197:            cost_summary_csv(&summary),
core/src/commands/cost.rs:200:        assert_eq!(csv_field("plain"), "plain");
gui/src/lib/local-file-path.test.ts:16:      "/tmp/data.csv",
gui/src/lib/local-file-path.test.ts:28:    for (const path of ["/tmp/report.md", "/tmp/chart.png", "/tmp/data.csv", "/tmp/out.json"])
gui/src/lib/local-file-path.test.ts:34:    expect(isDelimitedPath("/tmp/a.csv")).toBe(",");
gui/src/lib/cost-export.test.ts:11:    for (const format of ["csv", "json"] as const) {
gui/src/lib/cost-export.test.ts:15:        .mockResolvedValue(format === "csv" ? "key,tokens\n" : "{}");
gui/src/lib/cost-export.test.ts:26:        format === "csv" ? "key,tokens\n" : "{}",
gui/src/lib/cost-export.test.ts:34:      await runCostExport(args, "csv", {
gui/src/lib/cost-export.ts:4:export type CostExportFormat = "csv" | "json";
gui/src/lib/local-file-path.ts:56:  "txt", "log", "csv", "tsv", "json", "jsonl", "ndjson", "yaml", "yml",
gui/src/lib/local-file-path.ts:74:  "txt", "log", "csv", "tsv", "json", "jsonl", "ndjson", "yaml", "yml",
gui/src/lib/local-file-path.ts:110:  if (extension === "csv") return ",";
gui/src/components/conversation/reading/TextPreview.test.tsx:50:    const html = render("/tmp/data.csv", "city,count\nBeijing,3\nShanghai,5\n");
gui/src/components/conversation/reading/TextPreview.test.tsx:61:    const ragged = render("/tmp/data.csv", "a,b\n1,2,3\n");
gui/src/components/conversation/reading/TextPreview.tsx:15: * delimited data (.csv / .tsv) as a table when it parses cleanly, and
gui/src/components/conversation/LocalFileReference.test.tsx:33:    for (const path of ["/tmp/analysis.py", "/tmp/chart.png", "/tmp/data.csv"]) {
gui/src/components/conversation/workspace/CostExportDialog.tsx:21:  const [format, setFormat] = useState<CostExportFormat>("csv");
gui/src/components/conversation/workspace/CostExportDialog.tsx:46:                { value: "csv", label: "CSV" },
exit_code=0
```
