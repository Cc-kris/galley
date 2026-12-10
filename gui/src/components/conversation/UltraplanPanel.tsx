import { ListChecks, X } from "@phosphor-icons/react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useMemo, useState } from "react";

import { CandidateOptions } from "@/components/conversation/CandidateOption";
import { useCopy } from "@/lib/i18n";
import { conversationTypographyStyle } from "@/lib/conversation-font-size";
import {
  createUltraplan,
  parseVolunteeredPlan,
  planToExecutionPrompt,
  planToMarkdown,
  toggleUltraplanTask,
  type Ultraplan,
} from "@/lib/ultraplan";
import { cn } from "@/lib/utils";
import type { Turn } from "@/types/conversation";

/**
 * UltraplanPanel — the plan *product*, pinned above the composer.
 *
 * The planning itself is a normal exchange in the transcript: the user's
 * request is a real message, and the model's breakdown is a real reply that
 * streams in like any other answer. Nothing about that belongs in a card —
 * that is what made the old modal feel wrong (it asked the user to confirm a
 * plan against a conversation it had just covered up).
 *
 * So this component owns exactly one thing: once the model's reply contains a
 * machine-readable plan, that plan is lifted out of the transcript and parked
 * above the input box, where "read it, tick it, run it" happens in the same
 * column as the conversation it came from.
 *
 * It renders nothing until a plan actually exists. There is no goal field,
 * no generate button and no spinner here: the conversation already shows the
 * work in progress, and a second place to type the goal would be a second way
 * to start something the transcript can start on its own.
 */
export function UltraplanPanel({
  open,
  onOpenChange,
  goal,
  requestIndex,
  turns,
  onExecute,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The goal the user asked to plan. Comes from the request message. */
  goal: string;
  /** Index in `turns` where the plan request was appended. Anything before
   *  it is history, so an older reply can never be mistaken for this plan. */
  requestIndex: number;
  /** Live conversation turns. */
  turns: Turn[];
  onExecute: (prompt: string) => void;
}) {
  const copy = useCopy();
  const text = copy.slash;
  /** Local edits (ticks) layered over the derived plan. Cleared whenever the
   *  derived plan changes, so a regenerated plan never inherits old ticks. */
  const [edited, setEdited] = useState<{ plan: Ultraplan; key: string } | null>(null);

  // The plan is the newest reply after the request that parses as a task
  // list. Scanning is cheap and idempotent, so deriving it on every stream
  // update keeps "the card appears the moment the plan lands" true without
  // any request/response bookkeeping of its own.
  const derived = useMemo<Ultraplan | null>(() => {
    for (let index = turns.length - 1; index >= requestIndex; index -= 1) {
      const turn = turns[index];
      if (turn.role !== "agent") continue;
      // Strict on purpose: only the `ultraplan` fence counts. The old loose
      // parser fell back to *any* fenced block or a bare bullet list, so
      // opening a historical session (requestIndex 0) turned every reply
      // that happened to contain a list into a phantom plan card.
      const tasks = parseVolunteeredPlan(turn.finalAnswer);
      if (tasks.length > 0) return createUltraplan(goal, tasks);
    }
    return null;
  }, [turns, requestIndex, goal]);

  // Identity of the derived plan: a new model reply produces a new key, which
  // resets the tick state below. Ticks therefore belong to one plan only.
  const derivedKey = derived
    ? `${derived.goal}\u0000${derived.tasks.map((task) => task.title).join("\u0001")}`
    : "";

  const plan = edited && edited.key === derivedKey ? edited.plan : derived;

  if (!open || !plan) return null;

  const pending = plan.tasks.filter((task) => !task.done).length;

  const setPlan = (next: Ultraplan) => setEdited({ plan: next, key: derivedKey });

  // The two ways out of the card, in the ask_user shape: option, then the
  // reason it is the default. Written as raw candidate strings so the shared
  // parser owns numbering and the推荐 marker — the card never hand-builds
  // "1." itself.
  const choices = [
    {
      text: `${text.ultraplanExecute}（${copy.conversation.recommended}）\n${text.ultraplanExecuteReason}`,
      run: () => {
        onExecute(planToExecutionPrompt(plan));
        onOpenChange(false);
      },
    },
    {
      text: `${text.ultraplanExport}\n${text.ultraplanExportReason}`,
      run: async () => {
        const path = await save({
          defaultPath: "ultraplan.md",
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (path) await writeTextFile(path, planToMarkdown(plan));
      },
    },
  ];

  return (
    <section
      aria-label={text.ultraplanTitle}
      data-ultraplan-panel=""
      style={conversationTypographyStyle("large")}
      className={cn(
        // Same column as the composer, pushed in rather than floating over
        // anything — see the header comment.
        // Natural height, capped at half the conversation column. Both chat
        // screens establish the size container used by cqh units.
        "galley-pop-in mb-2 flex max-h-[50cqh] flex-col overflow-y-auto rounded-lg border border-line bg-elevated",
        "shadow-[var(--shadow-float)] [&_button]:text-[length:var(--conversation-body-size)] [&_[data-candidate-layout]_button_span]:text-inherit",
      )}
    >
      <header className="flex shrink-0 items-start gap-2.5 px-3.5 pt-3 pb-2.5">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-strong">
          <ListChecks size={14} weight="bold" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[length:var(--conversation-body-size)] font-semibold leading-snug text-ink">
            {text.ultraplanTitle}
          </h2>
          <p className="mt-0.5 truncate text-[length:var(--conversation-body-size)] leading-secondary text-ink-muted">
            {plan.goal || text.ultraplanDescription}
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

      {/* Scroll the whole card so actions stay reachable in short windows.
          Short lists retain their natural height. */}
      <div className="shrink-0 px-3.5 pb-2.5">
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
                <span className="mt-px w-4 shrink-0 text-right text-[length:var(--conversation-body-size)] tabular-nums text-ink-muted">
                  {index + 1}
                </span>
                <span
                  className={cn(
                    "min-w-0 text-[length:var(--conversation-body-size)] leading-secondary",
                    task.done ? "text-ink-muted line-through" : "text-ink",
                  )}
                >
                  {task.title}
                </span>
              </label>
            </li>
          ))}
        </ol>
      </div>

      {/* Confirmation (2026-12-05): the plan ends in a question with numbered
          options — the same shape the model's own ask_user card uses — rather
          than a bare primary button. A plan is a proposal, so it is put to the
          user as one: what happens next, and why that is the sensible default.
          The first option carries the recommendation and a one-line reason. */}
      <footer className="flex shrink-0 flex-col gap-1.5 border-t border-line bg-surface/60 px-3 py-2">
        <div className="flex items-baseline gap-1.5">
          <p className="min-w-0 flex-1 text-[length:var(--conversation-body-size)] leading-secondary text-ink-muted">
            {text.ultraplanConfirmQuestion}
          </p>
          <span className="shrink-0 text-[length:var(--conversation-body-size)] tabular-nums text-ink-muted">
            {plan.tasks.length - pending}/{plan.tasks.length}
          </span>
        </div>

        <CandidateOptions
          layout="list"
          candidates={choices.map((choice) => choice.text)}
          onPick={(raw) => {
            const picked = choices.find((choice) => choice.text === raw);
            picked?.run();
          }}
        />
      </footer>
    </section>
  );
}
