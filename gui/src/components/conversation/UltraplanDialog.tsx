import * as Dialog from "@radix-ui/react-dialog";
import { Check, DownloadSimple, PaperPlaneRight } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useState } from "react";

import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { DialogField } from "@/components/ui/dialog-field";
import { useCopy } from "@/lib/i18n";
import { createUltraplan, planToExecutionPrompt, planToMarkdown, toggleUltraplanTask, type Ultraplan } from "@/lib/ultraplan";

export function UltraplanDialog({
  open,
  onOpenChange,
  initialGoal,
  onExecute,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialGoal: string;
  onExecute: (prompt: string) => void;
}) {
  const text = useCopy().slash;
  const [goal, setGoal] = useState(initialGoal);
  const [plan, setPlan] = useState<Ultraplan | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content className="galley-pop-in fixed left-1/2 top-1/2 z-50 flex max-h-[80vh] w-[620px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <Dialog.Title className="text-ui-title font-semibold text-ink">{text.ultraplanTitle}</Dialog.Title>
              <Dialog.Description className="mt-1 text-ui-meta text-ink-muted">{text.ultraplanDescription}</Dialog.Description>
            </div>
            <DialogCloseButton />
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <DialogField label={text.ultraplanGoal} required>
              <textarea
                aria-label={text.ultraplanGoal}
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                rows={4}
                placeholder={text.ultraplanGoalPlaceholder}
                className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-ui-secondary text-ink outline-none placeholder:text-ink-muted focus:border-accent"
              />
            </DialogField>
            <Button variant="secondary" size="sm" disabled={!goal.trim() || creating} onClick={() => {
              setCreating(true);
              setError("");
              void invoke("create_ga_ultraplan", { goal: goal.trim(), tasks: createUltraplan(goal).tasks.map((task) => task.title) })
                .then(() => setPlan(createUltraplan(goal)))
                .catch((cause) => setError(String(cause)))
                .finally(() => setCreating(false));
            }}>
              {plan ? text.ultraplanRegenerate : text.ultraplanGenerate}
            </Button>
            {error && <p className="text-ui-meta text-status-danger" role="alert">{error}</p>}
            {plan ? (
              <ol className="space-y-2" aria-label={text.ultraplanTasks}>
                {plan.tasks.map((task) => (
                  <li key={task.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-surface px-3 py-2.5 hover:bg-hover">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => setPlan(toggleUltraplanTask(plan, task.id))}
                        className="mt-0.5 size-4 accent-accent"
                      />
                      <span className={task.done ? "text-ui-secondary text-ink-muted line-through" : "text-ui-secondary text-ink"}>{task.title}</span>
                    </label>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
          <DialogActionRow className="mt-0 border-t border-line px-5 py-3">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>{text.modelDialogClose}</Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!plan}
              onClick={async () => {
                if (!plan) return;
                const path = await save({ defaultPath: "ultraplan.md", filters: [{ name: "Markdown", extensions: ["md"] }] });
                if (path) await writeTextFile(path, planToMarkdown(plan));
              }}
            >
              <DownloadSimple size={14} />{text.ultraplanExport}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!plan}
              onClick={() => {
                if (!plan) return;
                onExecute(planToExecutionPrompt(plan));
                onOpenChange(false);
              }}
            >
              {plan?.tasks.every((task) => task.done) ? <Check size={14} /> : <PaperPlaneRight size={14} />}
              {text.ultraplanExecute}
            </Button>
          </DialogActionRow>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
