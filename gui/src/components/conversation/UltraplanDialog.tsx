import * as Dialog from "@radix-ui/react-dialog";
import { Check, DownloadSimple, PaperPlaneRight } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useEffect, useRef, useState } from "react";

import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { DialogField } from "@/components/ui/dialog-field";
import { useCopy } from "@/lib/i18n";
import {
  buildPlanRequestPrompt,
  createUltraplan,
  parseUltraplanReply,
  planToExecutionPrompt,
  planToMarkdown,
  toggleUltraplanTask,
  type Ultraplan,
} from "@/lib/ultraplan";
import type { Turn } from "@/types/conversation";

/** How long a plan request may wait for the model before we call it dead.
 *  Planning is one short turn; three minutes is already generous and keeps
 *  "规划中…" from hanging forever on a silent bridge. */
const PLAN_WAIT_MS = 180_000;

export function UltraplanDialog({
  open,
  onOpenChange,
  initialGoal,
  turns,
  onRequestPlan,
  onExecute,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialGoal: string;
  /** Live conversation turns. The plan is not synthesised in the card —
   *  the model writes it in a turn of the session, and this component
   *  parses that reply back out (see `buildPlanRequestPrompt`). */
  turns: Turn[];
  /** Send the planning instruction into the session. Resolves once the
   *  message is on its way, not when the model answers. */
  onRequestPlan: (prompt: string) => void;
  onExecute: (prompt: string) => void;
}) {
  const text = useCopy().slash;
  const [goal, setGoal] = useState(initialGoal);
  const [plan, setPlan] = useState<Ultraplan | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  /** Turns present when the request went out. Anything at or below this
   *  index predates the request, so an old reply in history can never be
   *  mistaken for this plan. */
  const baselineRef = useRef(0);
  const doneRef = useRef(false);

  const finish = (tasks: string[]) => {
    doneRef.current = true;
    setPlan(createUltraplan(goal, tasks));
    setRequesting(false);
    // Materialise the plan in the engine's UltraPlan daemon so the
    // execution prompt's plan/phase/done flow has a run dir to attach to.
    // Best-effort: the card already holds the plan, so a bridge hiccup
    // must not throw it away.
    void invoke("create_ga_ultraplan", { goal: goal.trim(), tasks }).catch(() => {});
  };

  // Parse the model's reply out of the turns that arrived after the
  // request. Runs on every stream update, so the plan appears as soon as
  // the turn that carries it finishes.
  useEffect(() => {
    if (!requesting || doneRef.current) return;
    for (let index = turns.length - 1; index >= baselineRef.current; index -= 1) {
      const turn = turns[index];
      if (turn.role !== "agent") continue;
      const tasks = parseUltraplanReply(turn.finalAnswer);
      if (tasks.length > 0) {
        finish(tasks);
        return;
      }
    }
    // `finish`, `goal` and `turns` are intentionally not dependencies of
    // interest: the scan only needs the current turn list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, requesting]);

  // One deadline per request: started when `requesting` flips on, cleared
  // when it flips off. Deliberately NOT keyed on `turns` — a stream update
  // must not push the deadline out.
  useEffect(() => {
    if (!requesting) return;
    const timer = window.setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      setRequesting(false);
      setError(text.ultraplanNoPlan);
    }, PLAN_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [requesting, text.ultraplanNoPlan]);

  const generate = () => {
    const trimmed = goal.trim();
    if (!trimmed || requesting) return;
    setError("");
    setPlan(null);
    doneRef.current = false;
    baselineRef.current = turns.length;
    setRequesting(true);
    onRequestPlan(buildPlanRequestPrompt(trimmed));
  };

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
            <div className="flex items-center gap-3">
              <Button variant="secondary" size="sm" disabled={!goal.trim() || requesting} onClick={generate}>
                {requesting
                  ? text.ultraplanPlanning
                  : plan
                    ? text.ultraplanRegenerate
                    : text.ultraplanGenerate}
              </Button>
              {requesting ? (
                <p className="text-ui-meta text-ink-muted" role="status">{text.ultraplanPlanningHint}</p>
              ) : null}
            </div>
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
