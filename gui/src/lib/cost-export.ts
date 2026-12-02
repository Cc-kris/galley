import { invoke } from "@tauri-apps/api/core";
import type { CostSummaryArgs } from "@/lib/cost-format";

export type CostExportFormat = "csv" | "json";
export type SaveDialog = (options: {
  defaultPath: string;
  filters: { name: string; extensions: string[] }[];
}) => Promise<string | null>;
export type CostExporter = (
  input: CostSummaryArgs & { format: CostExportFormat },
) => Promise<string>;
export type CostExportResult = "saved" | "cancelled" | "failed";

export const exportCostSummary: CostExporter = (input) =>
  invoke<string>("export_cost_summary", { input });

export async function runCostExport(
  input: CostSummaryArgs,
  format: CostExportFormat,
  deps: {
    saveDialog: SaveDialog;
    writeFile: (path: string, content: string) => Promise<void>;
    exporter?: CostExporter;
  },
): Promise<CostExportResult> {
  const extension = format;
  try {
    const path = await deps.saveDialog({
      defaultPath: `galley-cost-${input.from}-${input.to}.${extension}`,
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
    if (!path) return "cancelled";
    const content = await (deps.exporter ?? exportCostSummary)({
      ...input,
      format,
    });
    await deps.writeFile(path, content);
    return "saved";
  } catch {
    return "failed";
  }
}
