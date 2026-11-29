import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCopy } from "@/lib/i18n";
import {
  emptyExportRequest,
  type ExportRequest,
  type ExportScope,
} from "@/lib/slash-actions";
import { cn } from "@/lib/utils";

/**
 * `/export` dialog. Pure presentation: it collects a format + range and
 * hands the request back. The caller owns the save dialog and the file
 * write, so this component stays testable and free of Tauri imports.
 *
 * `hasContent === false` disables the confirm button and says so — an
 * empty transcript should not produce an empty file.
 */
export function ExportDialog({
  open,
  onOpenChange,
  hasContent,
  initialRequest,
  onExport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasContent: boolean;
  /** Pre-selection parsed from the command (`/export json` → json). */
  initialRequest?: ExportRequest;
  onExport: (request: ExportRequest) => void;
}) {
  const copy = useCopy();
  const text = copy.slash;
  // The owner remounts this dialog (a changing `key`) every time it opens,
  // so the initial selection parsed from the command is always fresh —
  // no effect needed to reset it.
  const [request, setRequest] = useState<ExportRequest>(
    initialRequest ?? emptyExportRequest(),
  );

  // A null format means "/export" was typed bare — the dialog defaults to
  // Markdown so a plain Enter still exports something useful.
  const format = request.format ?? "markdown";
  const canSubmit = hasContent;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content
          data-export-dialog=""
          className={cn(
            "galley-pop-in fixed left-1/2 top-1/2 z-50 flex w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col",
            "max-h-[calc(100vh-80px)] overflow-hidden rounded-lg border border-line bg-app shadow-elevated",
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-3">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[15px] font-semibold text-ink">
                {text.exportDialogTitle}
              </Dialog.Title>
            </div>
            <DialogCloseButton />
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="space-y-1.5">
              <p className="text-[12px] font-medium text-ink-soft">
                {text.exportDialogFormat}
              </p>
              <SegmentedControl
                ariaLabel={text.exportDialogFormat}
                value={format}
                onValueChange={(value) =>
                  setRequest((prev) => ({
                    ...prev,
                    format: value === "json" ? "json" : "markdown",
                  }))
                }
                options={[
                  { value: "markdown", label: text.exportDialogFormatMarkdown },
                  { value: "json", label: text.exportDialogFormatJson },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-[12px] font-medium text-ink-soft">
                {text.exportDialogScope}
              </p>
              <SegmentedControl
                ariaLabel={text.exportDialogScope}
                value={request.scope}
                onValueChange={(value: ExportScope) =>
                  setRequest((prev) => ({ ...prev, scope: value }))
                }
                options={[
                  { value: "all", label: text.exportDialogScopeAll },
                  { value: "recent", label: text.exportDialogScopeRecent },
                ]}
              />
            </div>

            {hasContent ? null : (
              <p
                data-export-empty-hint=""
                className="rounded-md border border-line bg-surface px-3 py-2 text-[12px] text-ink-muted"
              >
                {text.exportDialogEmpty}
              </p>
            )}
          </div>

          <DialogActionRow className="mt-0 border-t border-line px-4 py-3">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              {text.exportDialogCancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!canSubmit}
              onClick={() => {
                if (!canSubmit) return;
                onExport({ format, scope: request.scope });
                onOpenChange(false);
              }}
            >
              {text.exportDialogConfirm}
            </Button>
          </DialogActionRow>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
