import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { CostExportFormat } from "@/lib/cost-export";
import { useCopy } from "@/lib/i18n";

export function CostExportDialog({
  open,
  exporting,
  onOpenChange,
  onExport,
}: {
  open: boolean;
  exporting: boolean;
  onOpenChange: (open: boolean) => void;
  onExport: (format: CostExportFormat) => void;
}) {
  const text = useCopy().usage;
  const [format, setFormat] = useState<CostExportFormat>("csv");
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-overlay-in" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-elevated p-5 shadow-float focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-[14px] font-semibold text-ink">
                {text.exportTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12px] text-ink-soft">
                {text.exportDescription}
              </Dialog.Description>
            </div>
            <DialogCloseButton />
          </div>
          <div className="mt-5 flex flex-col gap-2">
            <span className="text-[12px] font-medium text-ink">
              {text.exportFormat}
            </span>
            <SegmentedControl
              ariaLabel={text.exportFormat}
              value={format}
              options={[
                { value: "csv", label: "CSV" },
                { value: "json", label: "JSON" },
              ]}
              onValueChange={setFormat}
            />
          </div>
          <DialogActionRow>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={exporting}
            >
              {useCopy().common.cancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onExport(format)}
              disabled={exporting}
            >
              {exporting ? text.exporting : text.exportConfirm}
            </Button>
          </DialogActionRow>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
