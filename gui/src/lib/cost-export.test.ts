import { describe, expect, it, vi } from "vitest";
import { runCostExport } from "./cost-export";
const args = {
  groupBy: "model" as const,
  from: "2026-03-01",
  to: "2026-03-07",
};
const writeFile = vi.fn().mockResolvedValue(undefined);
describe("runCostExport", () => {
  it("offers CSV and JSON through the existing save dialog and saves the selected path", async () => {
    for (const format of ["csv", "json"] as const) {
      const saveDialog = vi.fn().mockResolvedValue(`/tmp/chosen.${format}`);
      const exporter = vi
        .fn()
        .mockResolvedValue(format === "csv" ? "key,tokens\n" : "{}");
      expect(
        await runCostExport(args, format, { saveDialog, writeFile, exporter }),
      ).toBe("saved");
      expect(saveDialog).toHaveBeenCalledWith({
        defaultPath: `galley-cost-2026-03-01-2026-03-07.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      expect(exporter).toHaveBeenCalledWith({ ...args, format });
      expect(writeFile).toHaveBeenCalledWith(
        `/tmp/chosen.${format}`,
        format === "csv" ? "key,tokens\n" : "{}",
      );
    }
  });
  it("does not query or write after cancellation", async () => {
    const exporter = vi.fn();
    const localWriteFile = vi.fn();
    expect(
      await runCostExport(args, "csv", {
        saveDialog: vi.fn().mockResolvedValue(null),
        writeFile: localWriteFile,
        exporter,
      }),
    ).toBe("cancelled");
    expect(exporter).not.toHaveBeenCalled();
    expect(localWriteFile).not.toHaveBeenCalled();
  });
  it("reports save-dialog, export, and write failures without writing partial content", async () => {
    const localWriteFile = vi.fn();
    expect(
      await runCostExport(args, "json", {
        saveDialog: vi.fn().mockRejectedValue(new Error("dialog failed")),
        writeFile: localWriteFile,
      }),
    ).toBe("failed");
    expect(localWriteFile).not.toHaveBeenCalled();
    expect(
      await runCostExport(args, "json", {
        saveDialog: vi.fn().mockResolvedValue("/tmp/cost.json"),
        writeFile,
        exporter: vi.fn().mockRejectedValue(new Error("denied")),
      }),
    ).toBe("failed");
    expect(
      await runCostExport(args, "json", {
        saveDialog: vi.fn().mockResolvedValue("/tmp/cost.json"),
        writeFile: vi.fn().mockRejectedValue(new Error("disk full")),
        exporter: vi.fn().mockResolvedValue("{}"),
      }),
    ).toBe("failed");
  });
});
