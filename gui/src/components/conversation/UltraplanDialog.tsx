import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  CircleNotch,
  DownloadSimple,
  ListChecks,
  PaperPlaneRight,
} from "@phosphor-icons/react";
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
  autoStart = false,
  turns,
  onRequestPlan,
  onExecute,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialGoal: string;
  /** Ask the model as soon as the card opens. The card exists to show a
   *  plan, so when the goal already arrived with the user's sentence there
   *  is nothing left for a second click to decide. */
  autoStart?: boolean;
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
  const autoStartedRef = useRef(false);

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

  // Opening with a goal already in hand asks the model straight away. The
  // card is mounted with a fresh `key` per opening, so the ref guard only
  // needs to survive one mount.
  useEffect(() => {
    if (!open || autoStartedRef.current) return;
    if (!autoStart || !initialGoal.trim()) return;
    autoStartedRef.current = true;
    generate();
    // Only the opening matters; `generate` closes over the current turns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoStart, initialGoal]);

  const pending = plan ? plan.tasks.filter((task) => !task.done).length : 0;
  const allDone = plan ? pending === 0 : false;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        {/* The card must be opaque: `bg-panel` is not a token in this theme
            (only app / surface / elevated / chrome exist), so the previous
            version rendered with no fill at all and the conversation showed
            straight through the dialog. */}
        <Dialog.Content
          aria-describedby={undefined}
          className="galley-pop-in fixed left-1/2 top-1/2 z-50 flex max-h-[82vh] w-[620px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-line bg-elevated shadow-[var(--shadow-elevated)]"
        >
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-strong">
              <ListChecks size={16} weight="bold" />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[15px] font-semibold leading-snug text-ink">
                {text.ultraplanTitle}
              </Dialog.Title>
              <p className="mt-1 text-ui-secondary leading-secondary text-ink-muted">
                {text.ultraplanDescription}
              </p>
            </div>
            <DialogCloseButton />
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <DialogField label={text.ultraplanGoal}>
              <textarea
                aria-label={text.ultraplanGoal}
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                rows={plan ? 2 : 3}
                placeholder={text.ultraplanGoalPlaceholder}
                className="w-full resize-none rounded-md border border-line bg-surface px-3 py-2 text-ui-secondary leading-secondary text-ink outline-none placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </DialogField>

            {requesting ? (
              <div
                className="flex items-center gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5"
                role="status"
              >
                <CircleNotch size={14} className="spin text-brand-strong" />
                <span className="text-ui-secondary text-ink-soft">
                  {text.ultraplanPlanning}
                </span>
                <span className="text-ui-meta text-ink-muted">
                  {text.ultraplanPlanningHint}
                </span>
              </div>
            ) : null}

            {error ? (
              <p className="rounded-md border border-line bg-surface px-3 py-2 text-ui-meta text-error" role="alert">
                {error}
              </p>
            ) : null}

            {plan ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-ui-label font-semibold text-ink-muted" id="ultraplan-tasks-label">
                    {text.ultraplanTasks}
                  </span>
                  <span className="text-ui-meta text-ink-muted">
                    {plan.tasks.length - pending}/{plan.tasks.length}
                  </span>
                </div>
                <ol className="space-y-1.5" aria-labelledby="ultraplan-tasks-label">
                  {plan.tasks.map((task, index) => (
                    <li key={task.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line bg-surface px-3 py-2 hover:bg-hover">
                        <input
                          type="checkbox"
                          checked={task.done}
                          onChange={() => setPlan(toggleUltraplanTask(plan, task.id))}
                          className="mt-0.5 size-4 shrink-0 accent-brand"
                        />
                        <span className="select-none text-ui-meta text-ink-muted">
                          {index + 1}
                        </span>
                        <span
                          className={
                            task.done
                              ? "text-ui-secondary leading-secondary text-ink-muted line-through"
                              : "text-ui-secondary leading-secondary text-ink"
                          }
                        >
                          {task.title}
                        </span>
                      </label>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </div>

          <DialogActionRow className="mt-0 border-t border-line px-5 py-3">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              {text.modelDialogClose}
            </Button>
            {plan ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const path = await save({
                    defaultPath: "ultraplan.md",
                    filters: [{ name: "Markdown", extensions: ["md"] }],
                  });
                  if (path) await writeTextFile(path, planToMarkdown(plan));
                }}
              >
                <DownloadSimple size={14} />
                {text.ultraplanExport}
              </Button>
            ) : null}
            <Button
              variant={plan ? "secondary" : "primary"}
              size="sm"
              disabled={!goal.trim() || requesting}
              onClick={generate}
            >
              {requesting ? (
                <CircleNotch size={14} className="spin" />
              ) : plan ? null : (
                <ListChecks size={14} />
              )}
              {plan ? text.ultraplanRegenerate : text.ultraplanGenerate}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!plan || requesting}
              onClick={() => {
                if (!plan) return;
                onExecute(planToExecutionPrompt(plan));
                onOpenChange(false);
              }}
            >
              {allDone ? <Check size={14} /> : <PaperPlaneRight size={14} />}
              {text.ultraplanExecute}
            </Button>
          </DialogActionRow>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}