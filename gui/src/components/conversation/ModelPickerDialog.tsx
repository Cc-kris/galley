import * as Dialog from "@radix-ui/react-dialog";
import { Check } from "@phosphor-icons/react";
import { useState } from "react";

import type { ComposerLLMOption } from "@/components/conversation/LLMPill";
import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * `/model` dialog. Reuses `ComposerLLMOption` — the same list the composer's
 * inline pill dropdown renders — so there is one source of truth for what a
 * model row looks like. Picking one only changes the active conversation;
 * the global default lives in Settings and is never touched here.
 */
export function ModelPickerDialog({
  open,
  onOpenChange,
  options,
  onSelect,
  onOpenSettings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: ComposerLLMOption[];
  onSelect: (index: number) => void;
  /** Opens Settings — shown when no model is configured yet. */
  onOpenSettings?: () => void;
}) {
  const copy = useCopy();
  const text = copy.slash;
  const current = options.find((option) => option.isCurrent) ?? null;
  // The keyboard highlight starts on the model currently in use, so Enter
  // means "keep what I have". The owner remounts this dialog (a changing
  // `key`) every time it opens, so this initial value is always fresh —
  // no effect needed to reset it.
  const [highlight, setHighlight] = useState<number | null>(
    current?.index ?? options[0]?.index ?? null,
  );

  const confirm = () => {
    if (highlight === null) return;
    onSelect(highlight);
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content
          data-model-picker-dialog=""
          className={cn(
            "galley-pop-in fixed left-1/2 top-1/2 z-50 flex w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col",
            "max-h-[calc(100vh-80px)] overflow-hidden rounded-lg border border-line bg-app shadow-elevated",
          )}
          onKeyDown={(event) => {
            if (options.length === 0) return;
            const index = options.findIndex((option) => option.index === highlight);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const delta = event.key === "ArrowDown" ? 1 : -1;
              const next = (index + delta + options.length) % options.length;
              setHighlight(options[next].index);
            } else if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              confirm();
            }
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-3">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[15px] font-semibold text-ink">
                {text.modelDialogTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 truncate text-[12px] text-ink-soft">
                {text.modelDialogHint}
              </Dialog.Description>
            </div>
            <DialogCloseButton />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            {options.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-2 py-6 text-center">
                <p data-model-picker-empty="" className="text-[13px] text-ink-muted">
                  {text.modelDialogEmpty}
                </p>
                {onOpenSettings ? (
                  <Button type="button" variant="primary" onClick={onOpenSettings}>
                    {text.modelDialogOpenSettings}
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="space-y-0.5">
                {options.map((option) => {
                  const selected = option.index === highlight;
                  return (
                    <li key={`${option.index}-${option.name ?? option.displayName}`}>
                      <button
                        type="button"
                        data-model-option={option.index}
                        aria-current={option.isCurrent ? "true" : undefined}
                        onClick={() => setHighlight(option.index)}
                        onDoubleClick={() => {
                          onSelect(option.index);
                          onOpenChange(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                          selected ? "bg-hover" : "hover:bg-hover",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] text-ink">
                            {option.displayName}
                          </span>
                          {option.providerDisplayName ? (
                            <span className="block truncate text-[11px] text-ink-soft">
                              {option.providerDisplayName}
                            </span>
                          ) : null}
                        </span>
                        {option.isCurrent ? (
                          <span className="shrink-0 text-[11px] text-ink-muted">
                            <Check size={12} weight="bold" />
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <DialogActionRow className="mt-0 border-t border-line px-4 py-3">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              {text.modelDialogClose}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={highlight === null}
              onClick={confirm}
            >
              {text.modelDialogUse}
            </Button>
          </DialogActionRow>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
