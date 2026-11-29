/**
 * TASK-008 — the workspace registry: which project folders the right rail
 * remembers, plus the path rules those folders go through.
 *
 * Everything here is pure. Storage is injected so the de-duplication, the cap
 * and the path rules are testable without a DOM.
 */

export const WORKSPACE_MAX = 12;

export const WORKSPACE_KEYS = {
  list: "rightRail.workspaces",
  expanded: "rightRail.expandedPaths",
} as const;

export interface WorkspaceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Collapse a user-supplied or picker-supplied directory into the one form the
 * registry stores: absolute, no trailing slash, `~` expanded.
 */
export function normalizePath(input: string, home = ""): string {
  let path = input.trim();
  if (!path) return "";
  if (path === "~") path = home;
  else if (path.startsWith("~/") || path.startsWith("~\\")) path = `${home}/${path.slice(2)}`;
  path = path.replace(/\\/g, "/");
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

/** The last segment, used as the list label. */
export function workspaceName(path: string): string {
  const norm = normalizePath(path);
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(idx + 1) || norm : norm;
}

/** Append unless already registered (case-insensitive) or the cap is hit. */
export function addWorkspace(list: readonly string[], path: string): string[] {
  const next = normalizePath(path);
  if (!next) return [...list];
  if (list.length >= WORKSPACE_MAX) return [...list];
  const exists = list.some((item) => normalizePath(item).toLowerCase() === next.toLowerCase());
  return exists ? [...list] : [...list, next];
}

export function removeWorkspace(list: readonly string[], path: string): string[] {
  const target = normalizePath(path).toLowerCase();
  return list.filter((item) => normalizePath(item).toLowerCase() !== target);
}

export function toggleExpanded(list: readonly string[], path: string): string[] {
  return list.includes(path) ? list.filter((item) => item !== path) : [...list, path];
}

function readStringArray(storage: WorkspaceStorage, key: string): string[] {
  const raw = storage.getItem(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

export function loadWorkspaces(storage: WorkspaceStorage): string[] {
  return readStringArray(storage, WORKSPACE_KEYS.list)
    .map((item) => normalizePath(item))
    .filter(Boolean)
    .slice(0, WORKSPACE_MAX);
}

export function loadExpanded(storage: WorkspaceStorage): string[] {
  return readStringArray(storage, WORKSPACE_KEYS.expanded);
}

export function saveWorkspaces(storage: WorkspaceStorage, list: readonly string[]): void {
  storage.setItem(WORKSPACE_KEYS.list, JSON.stringify(list));
}

export function saveExpanded(storage: WorkspaceStorage, list: readonly string[]): void {
  storage.setItem(WORKSPACE_KEYS.expanded, JSON.stringify(list));
}
