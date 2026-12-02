/**
 * Browser-only measurement host for the four right-rail sections (TASK-024).
 *
 * Why this file exists: the rail lives inside `MainView`, which `App` only
 * renders once a session is active. A session comes from Rust Core over
 * Tauri IPC, and the plain `vite` dev server has no IPC — so on
 * `http://localhost:5199` the rail can never mount, and the perf harness had
 * to report all four rail rows as SKIP.
 *
 * This page mounts the *real* `RightRail` container (prefs, keyboard,
 * responsive rules) around the *real* section components, feeding them the
 * injected stubs they already accept for tests (`fetcher`, `storage`,
 * `listDir`, `items`, `sessions`). No component is re-implemented and no
 * behaviour is faked: only the data source is local.
 *
 * Not part of the app: `index.html` is the only Vite build input, so this
 * page never ships. Delete it with the rest of the harness when TASK-024
 * closes.
 */

import * as Tooltip from "@radix-ui/react-tooltip";
import React from "react";
import ReactDOM from "react-dom/client";

import { CostPanel, type SessionCost } from "@/components/conversation/workspace/CostPanel";
import type { TreeEntry } from "@/components/conversation/workspace/FileTree";
import { SessionPanel } from "@/components/conversation/workspace/SessionPanel";
import { TaskPanel, type PlanItem } from "@/components/conversation/workspace/TaskPanel";
import { WorkspacePanel } from "@/components/conversation/workspace/WorkspacePanel";
import { RightRail } from "@/components/layout/RightRail";
import { CopyProvider } from "@/lib/i18n";
import { RIGHT_RAIL_KEYS, type PrefsStorage } from "@/lib/right-rail-prefs";
import { WORKSPACE_KEYS, type WorkspaceStorage } from "@/lib/workspaces";
import "@/styles/globals.css";

const COST: SessionCost = {
  sessionId: "harness",
  totalTokens: 18420,
  totalCostMicros: 61000,
  unpricedRounds: 0,
  rounds: 3,
  byModel: [{ modelId: "harness-model", tokens: 18420, costMicros: 61000, rounds: 3 }],
};

const TREE: TreeEntry[] = [
  { name: "src", path: "/repo/src", isDir: true },
  { name: "README.md", path: "/repo/README.md", isDir: false },
];

const TASKS: PlanItem[] = [
  { id: "t1", text: "Read the acceptance card", status: "done" },
  { id: "t2", text: "Measure the four sections", status: "running" },
  { id: "t3", text: "Record the numbers", status: "pending" },
];

const SESSIONS = [
  { id: "s1", title: "Right rail acceptance", messageCount: 12 },
  { id: "s2", title: "Perf harness", messageCount: 4 },
];

/** Memory-backed prefs: the rail starts already docked on the first tab. */
function prefsStorage(): PrefsStorage {
  const box = new Map<string, string>([
    [RIGHT_RAIL_KEYS.open, "true"],
    [RIGHT_RAIL_KEYS.width, "360"],
    [RIGHT_RAIL_KEYS.tab, "cost"],
  ]);
  return {
    getItem: (key) => box.get(key) ?? null,
    setItem: (key, value) => void box.set(key, value),
    removeItem: (key) => void box.delete(key),
  };
}

function workspaceStorage(): WorkspaceStorage {
  const box = new Map<string, string>([
    [WORKSPACE_KEYS.list, JSON.stringify(["/repo"])],
    [WORKSPACE_KEYS.expanded, JSON.stringify(["/repo"])],
  ]);
  return {
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => void box.set(key, value),
  };
}

export function Harness() {
  return (
    <CopyProvider language="zh-CN">
      <Tooltip.Provider delayDuration={100}>
        <div className="flex h-screen w-screen bg-app">
          <div className="min-w-0 flex-1" />
          <RightRail
            storage={prefsStorage()}
            viewportWidth={() => window.innerWidth}
            panels={{
              cost: (
                <CostPanel
                  sessionId="harness"
                  messageCount={12}
                  fetcher={() => Promise.resolve(COST)}
                />
              ),
              workspace: (
                <WorkspacePanel
                  storage={workspaceStorage()}
                  listDir={() => Promise.resolve(TREE)}
                  pickFolder={() => Promise.resolve(null)}
                />
              ),
              task: <TaskPanel items={TASKS} />,
              session: <SessionPanel sessions={SESSIONS} activeId="s1" onSelect={() => {}} />,
            }}
          />
        </div>
      </Tooltip.Provider>
    </CopyProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Harness />
  </React.StrictMode>,
);
