import {
  Check,
  CircleNotch,
  DownloadSimple,
  ListChecks,
  PaperPlaneRight,
  X,
} from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import type { Turn } from "@/types/conversation";

/** How long a plan request may wait for the model before we call it dead.
 *  Planning is one short turn; three minutes is already generous and keeps
 *  "规划中…" from hanging forever on a silent bridge. */
const PLAN_WAIT_MS = 180_000;

/**
 * UltraplanPanel — the plan, in the conversation, above the composer.
 *
 * This used to be a modal. A modal was the wrong shape twice over: it
 * covered the conversation the plan is *about*, and it forced the user to
 * confirm a plan against a dimmed background they could no longer read.
 * The plan belongs in the transcript's line of sight, stacked directly on
 * top of the box the execution prompt will be typed into, so "read it,
 * approve it, run it" happens in one column with nothing obscuring the
 * context. Closing it is a collapse, not a dismissal.
 *
 * The plan is not synthesised here: the session's own model writes it in a
 * turn of the conversation and this panel parses that reply back out (see
 * `buildPlanRequestPrompt` / `parseUltraplanReply`).
 */
export function UltraplanPanel({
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
  /** Ask the model as soon as the panel opens. The panel exists to show a
   *  plan, so when the goal already arrived with the user's sentence there
   *  is nothing left for a second click to decide. */
  autoStart?: boolean;
  /** Live conversation turns. */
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
    // Best-effort: the panel already holds the plan, so a bridge hiccup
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
  // panel is mounted with a fresh `key` per opening, so the ref guard only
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

  // Escape only needs to reach the panel while it is open — no focus trap,
  // because the point of moving this out of a modal is that the composer
  // stays usable the whole time.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <section
      aria-label={text.ultraplanTitle}
      data-ultraplan-panel=""
      className={cn(
        // Sits in the same column as the composer and is *not* an overlay:
        // it pushes the composer down instead of floating over anything.
        "galley-pop-in mb-2 overflow-hidden rounded-lg border border-line bg-elevated",
        "shadow-[var(--shadow-float)]",
      )}
    >
      <header className="flex items-start gap-2.5 px-3.5 pt-3 pb-2.5">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-strong">
          <ListChecks size={14} weight="bold" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-ui-label font-semibold leading-snug text-ink">
            {text.ultraplanTitle}
          </h2>
          <p className="mt-0.5 text-ui-meta leading-secondary text-ink-muted">
            {plan
              ? text.ultraplanDescription
              : requesting
                ? text.ultraplanPlanning
                : text.ultraplanGoalPlaceholder}
          </p>
        </div>
        <button
          type="button"
          aria-label={text.modelDialogClose}
          onClick={() => onOpenChange(false)}
          className="-mr-1 grid size-6 shrink-0 place-items-center rounded text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
        >
          <X size={13} />
        </button>
      </header>

      <div className="space-y-2.5 px-3.5 pb-2.5">
        <textarea
          aria-label={text.ultraplanGoal}
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          onKeyDown={(event) => {
            // ⌘↵ regenerates: the hand stays on the keyboard, and it is
            // the one gesture that is unambiguous inside a textarea.
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              generate();
            }
          }}
          rows={plan ? 1 : 2}
          placeholder={text.ultraplanGoalPlaceholder}
          className="w-full resize-none rounded-md border border-line bg-surface px-2.5 py-2 text-ui-secondary leading-secondary text-ink outline-none placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20"
        />

        {requesting ? (
          <div className="flex items-center gap-2 px-0.5" role="status">
            <CircleNotch size={13} className="spin shrink-0 text-brand-strong" />
            <span className="text-ui-meta text-ink-soft">{text.ultraplanPlanning}</span>
            <span className="truncate text-ui-meta text-ink-muted">
              {text.ultraplanPlanningHint}
            </span>
          </div>
        ) : null}

        {error ? (
          <p className="text-ui-meta text-error" role="alert">
            {error}
          </p>
        ) : null}

        {plan ? (
          <>
            <ol className="space-y-0.5" aria-label={text.ultraplanTasks}>
              {plan.tasks.map((task, index) => (
                <li key={task.id}>
                  <label className="group flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-hover">
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() => setPlan(toggleUltraplanTask(plan, task.id))}
                      className="mt-0.5 size-3.5 shrink-0 accent-brand"
                    />
                    <span className="mt-px w-4 shrink-0 text-right text-ui-meta tabular-nums text-ink-muted">
                      {index + 1}
                    </span>
                    <span
                      className={cn(
                        "min-w-0 text-ui-meta leading-secondary",
                        task.done ? "text-ink-muted line-through" : "text-ink",
                      )}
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

      <footer className="flex items-center gap-1.5 border-t border-line bg-surface/60 px-3 py-2">
        {plan ? (
          <span className="mr-auto text-ui-meta tabular-nums text-ink-muted">
            {plan.tasks.length - pending}/{plan.tasks.length}
          </span>
        ) : (
          <span className="mr-auto" />
        )}

        {plan ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const path = await save({
                defaultPath: "ultraplan.md",
                filters: [{ name: "Markdown", extensions: ["md"] }],
              });
              if (path) await writeTextFile(path, planToMarkdown(plan));
            }}
          >
            <DownloadSimple size={13} />
            {text.ultraplanExport}
          </Button>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          disabled={!goal.trim() || requesting}
          onClick={generate}
        >
          {requesting ? (
            <CircleNotch size={13} className="spin" />
          ) : (
            <ListChecks size={13} />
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
          {allDone ? <Check size={13} /> : <PaperPlaneRight size={13} />}
          {text.ultraplanExecute}
        </Button>
      </footer>
    </section>
  );
}