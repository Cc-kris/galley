import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface PlanItem {
  id: string;
  text: string;
  status: "pending" | "running" | "done";
}

export interface TaskPanelProps {
  items?: readonly PlanItem[];
}

/**
 * TASK-008 — the "task" section reads the session's plan entries and owns no
 * data source of its own: no plan means the empty line, nothing invented.
 */
export function TaskPanel({ items = [] }: TaskPanelProps) {
  const copy = useCopy();
  if (items.length === 0) {
    return <p className="px-2 py-1 text-[12px] text-ink-soft">{copy.taskPanel.empty}</p>;
  }
  const dot = {
    pending: "bg-line-strong",
    running: "bg-brand",
    done: "bg-ink-muted",
  } as const;
  const label = {
    pending: copy.taskPanel.pending,
    running: copy.taskPanel.running,
    done: copy.taskPanel.done,
  } as const;
  return (
    <ul className="flex flex-col gap-1 p-2" data-task-panel="">
      {items.map((item) => (
        <li key={item.id} className="flex min-w-0 items-start gap-2 text-[12px]">
          <TooltipDot text={label[item.status]} className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", dot[item.status])} />
          <span className={cn("min-w-0 break-words", item.status === "done" ? "text-ink-muted line-through" : "text-ink")}>
            {item.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function TooltipDot({ text, className }: { text: string; className: string }) {
  return (
    <span role="img" aria-label={text} title={text} className={className} />
  );
}
