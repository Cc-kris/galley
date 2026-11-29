import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface TreeEntry {
  name: string;
  path: string;
  isDir: boolean;
}

/** Per level ceiling — a `node_modules` folder must not freeze the rail. */
export const TREE_PAGE = 200;

export interface FileTreeProps {
  root: string;
  expanded: readonly string[];
  onToggle: (path: string, isDir: boolean) => void;
  /** Injected so tests can drive the children map without IO. */
  childrenOf: (path: string) => TreeEntry[] | null;
  onSelectFile?: (path: string) => void;
  activePath?: string | null;
  depth?: number;
}

/**
 * TASK-008 — one lazy level of the workspace file tree.
 *
 * Hidden entries (leading `.`) are dropped, directories keep a trailing `/`
 * and only the first `TREE_PAGE` rows render, with one footer line for the
 * remainder.
 */
export function FileTree(props: FileTreeProps) {
  const { root, expanded, onToggle, childrenOf, onSelectFile, activePath, depth = 0 } = props;
  const copy = useCopy();
  const entries = childrenOf(root);
  if (!entries) return null;
  const visible = entries.filter((entry) => !entry.name.startsWith("."));
  const shown = visible.slice(0, TREE_PAGE);
  const rest = visible.length - shown.length;

  return (
    <ul className={cn("min-w-0", depth > 0 && "pl-3")}>
      {shown.map((entry) => (
        <FileRow
          key={entry.path}
          entry={entry}
          expanded={expanded}
          onToggle={onToggle}
          childrenOf={childrenOf}
          onSelectFile={onSelectFile}
          activePath={activePath ?? null}
          depth={depth}
        />
      ))}
      {rest > 0 ? (
        <li data-tree-more="" className="px-2 py-0.5 text-[11px] text-ink-muted">
          {copy.workspace.moreItems.replace("{n}", String(rest))}
        </li>
      ) : null}
    </ul>
  );
}

interface FileRowProps extends Omit<FileTreeProps, "root"> {
  entry: TreeEntry;
}

function FileRow({ entry, expanded, onToggle, childrenOf, onSelectFile, activePath, depth = 0 }: FileRowProps) {
  const open = expanded.includes(entry.path);
  const active = activePath === entry.path;

  return (
    <li>
      <button
        type="button"
        data-tree-row=""
        data-tree-dir={entry.isDir ? "" : undefined}
        aria-expanded={entry.isDir ? open : undefined}
        className={cn(
          "flex w-full min-w-0 items-center gap-1 rounded-sm px-2 py-0.5 text-left text-[12px] transition-colors hover:bg-hover",
          active ? "bg-hover text-ink" : "text-ink-soft",
        )}
        onClick={() => {
          if (entry.isDir) {
            onToggle(entry.path, true);
            return;
          }
          onSelectFile?.(entry.path);
        }}
      >
        <span className="shrink-0 text-ink-muted">{entry.isDir ? (open ? "▾" : "▸") : "·"}</span>
        <span className="truncate">{entry.isDir ? `${entry.name}/` : entry.name}</span>
      </button>
      {entry.isDir && open ? (
        <FileTree
          root={entry.path}
          expanded={expanded}
          onToggle={onToggle}
          childrenOf={childrenOf}
          onSelectFile={onSelectFile}
          activePath={activePath}
          depth={depth + 1}
        />
      ) : null}
    </li>
  );
}
