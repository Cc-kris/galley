import { useState } from "react";

import { FileTree, type TreeEntry } from "@/components/conversation/workspace/FileTree";
import { TooltipLabel } from "@/components/ui/tooltip";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  WORKSPACE_MAX,
  addWorkspace,
  loadExpanded,
  loadWorkspaces,
  normalizePath,
  removeWorkspace,
  saveExpanded,
  saveWorkspaces,
  toggleExpanded,
  workspaceName,
  type WorkspaceStorage,
} from "@/lib/workspaces";

export type DirStatus = "ok" | "missing" | "unreadable";


const PREVIEW_LIMIT = 4000;

function joinPath(dir: string, name: string): string {
  return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}

/** Default IO: the app's existing plugin channels, no new commands. */
async function defaultListDir(path: string): Promise<TreeEntry[]> {
  const { readDir } = await import("@tauri-apps/plugin-fs");
  const entries = await readDir(path);
  return entries.map((entry) => ({
    name: entry.name,
    path: joinPath(path, entry.name),
    isDir: entry.isDirectory,
  }));
}

async function defaultOpenFile(path: string): Promise<string> {
  const { readTextFile } = await import("@tauri-apps/plugin-fs");
  const text = await readTextFile(path);
  return text.length > PREVIEW_LIMIT ? text.slice(0, PREVIEW_LIMIT) : text;
}

async function defaultReveal(path: string): Promise<void> {
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}

export interface WorkspacePanelProps {
  storage?: WorkspaceStorage;
  /** Injected IO so the panel renders without Tauri. */
  listDir?: (path: string) => Promise<TreeEntry[]>;
  pickFolder?: () => Promise<string | null>;
  onReveal?: (path: string) => void;
  onOpenFile?: (path: string) => void;
  onMissing?: (path: string) => void;
}

export function WorkspacePanel(props: WorkspacePanelProps) {
  const copy = useCopy();
  const { storage, pickFolder } = props;
  const listDir = props.listDir ?? defaultListDir;
  const onReveal = props.onReveal ?? ((path: string) => void defaultReveal(path));
  const [list, setList] = useState<string[]>(() => (storage ? loadWorkspaces(storage) : []));
  const [expanded, setExpanded] = useState<string[]>(() => (storage ? loadExpanded(storage) : []));
  const [children, setChildren] = useState<Record<string, TreeEntry[]>>({});
  const [status, setStatus] = useState<Record<string, DirStatus>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ path: string; text: string } | null>(null);

  const full = list.length >= WORKSPACE_MAX;

  async function openDefault(path: string) {
    try {
      setPreview({ path, text: await defaultOpenFile(path) });
    } catch {
      setPreview({ path, text: copy.workspace.unreadable });
    }
  }

  const onOpenFile =
    props.onOpenFile ?? ((path: string) => void openDefault(path));

  async function expand(path: string) {
    const next = toggleExpanded(expanded, path);
    setExpanded(next);
    if (storage) saveExpanded(storage, next);
    if (!next.includes(path) || children[path] || !listDir) return;
    try {
      const entries = await listDir(path);
      setChildren((prev) => ({ ...prev, [path]: entries }));
      setStatus((prev) => ({ ...prev, [path]: "ok" }));
    } catch {
      setStatus((prev) => ({ ...prev, [path]: "missing" }));
      setChildren((prev) => ({ ...prev, [path]: [] }));
    }
  }

  async function add() {
    if (!pickFolder || full) return;
    const picked = await pickFolder();
    if (!picked) return;
    const next = addWorkspace(list, picked);
    const target = normalizePath(picked);
    if (next.length === list.length) {
      setFlash(target);
      setTimeout(() => setFlash(null), 300);
      return;
    }
    setList(next);
    if (storage) saveWorkspaces(storage, next);
  }

  return (
    <div className="flex min-h-0 flex-col gap-2 p-2" data-workspace-panel="">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-[0.06em] text-ink-muted">
          {copy.rightRail.workspace}
        </span>
        <TooltipLabel text={full ? copy.workspace.limit : copy.workspace.addFolder}>
          <button
            type="button"
            data-add-folder=""
            disabled={full}
            onClick={() => void add()}
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-[11px] transition-colors",
              full ? "text-ink-soft opacity-60" : "text-ink hover:bg-hover",
            )}
          >
            + {copy.workspace.addFolder}
          </button>
        </TooltipLabel>
      </div>

      {list.length === 0 ? (
        <p className="px-2 py-1 text-[12px] text-ink-soft">{copy.workspace.empty}</p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((path) => {
          const state = status[path];
          return (
            <div key={path} data-workspace-item="" className="min-w-0">
              <div
                className={cn(
                  "flex items-center gap-1 rounded-sm px-1 py-0.5 transition-colors",
                  flash === path && "bg-hover",
                  state === "missing" && "opacity-50",
                )}
              >
                <button
                  type="button"
                  data-workspace-toggle=""
                  onClick={() => void expand(path)}
                  className="min-w-0 flex-1 truncate text-left text-[12px] text-ink hover:underline"
                  title={path}
                >
                  {workspaceName(path)}
                </button>
                <span className="shrink-0 text-[11px] text-ink-muted">
                  {state === "missing" ? copy.workspace.missing : null}
                  {state === "unreadable" ? copy.workspace.unreadable : null}
                </span>
                <button
                  type="button"
                  aria-label={copy.workspace.reveal}
                  onClick={() => onReveal?.(path)}
                  className="shrink-0 rounded-sm px-1 text-[11px] text-ink-soft hover:bg-hover"
                >
                  ⌖
                </button>
                <button
                  type="button"
                  aria-label={copy.workspace.remove}
                  onClick={() => {
                    const next = removeWorkspace(list, path);
                    setList(next);
                    if (storage) saveWorkspaces(storage, next);
                  }}
                  className="shrink-0 rounded-sm px-1 text-[11px] text-ink-soft hover:bg-hover"
                >
                  ×
                </button>
              </div>
              {expanded.includes(path) ? (
                <FileTree
                  root={path}
                  expanded={expanded}
                  onToggle={(child, isDir) => void (isDir ? expand(child) : undefined)}
                  childrenOf={(dir) => children[dir] ?? null}
                  activePath={preview?.path ?? null}
                  onSelectFile={(file) => {
                    onOpenFile?.(file);
                    setPreview({ path: file, text: file });
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {preview ? (
        <div className="max-h-40 shrink-0 overflow-auto rounded-sm border border-line bg-elevated p-2">
          <p className="mb-1 truncate text-[11px] text-ink-muted">{preview.path}</p>
          <pre className="whitespace-pre-wrap break-words text-[11px] text-ink">{preview.text}</pre>
        </div>
      ) : null}
    </div>
  );
}
