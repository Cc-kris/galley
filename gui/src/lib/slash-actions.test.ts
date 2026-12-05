import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  dispatchLocalCommand,
  exportFileName,
  hasExportableContent,
  parseExportArgs,
  parseLocalCommand,
  resolveModelPick,
  runExportFlow,
  selectTurnsForExport,
  turnsToJson,
  turnsToMarkdown,
  runLocalCommand,
  type ExportMeta,
} from "@/lib/slash-actions";
import { useMessagesStore } from "@/stores/messages";
import { useRuntimeStore, type LLMOption } from "@/stores/runtime";
import { useSessionsStore } from "@/stores/sessions";
import { makeSession } from "@/test/factories";
import { resetStores } from "@/test/store-reset";
import type { Turn } from "@/types/conversation";

function handlers(overrides: Partial<Parameters<typeof runLocalCommand>[1]> = {}) {
  return {
    hasActiveSession: true,
    hasExportableContent: true,
    autoPlanEnabled: true,
    openModelPicker: vi.fn(),
    openExportDialog: vi.fn(),
    focusWorkspace: vi.fn(),
    openScheduler: vi.fn(),
    openUltraplan: vi.fn(),
    openAutoPlan: vi.fn(),
    armUltraplanMode: vi.fn(),
    openAgentBbs: vi.fn(),
    ...overrides,
  };
}

const conv: Turn[] = [
  { role: "user", content: "帮我看看这个报错" },
  {
    role: "agent",
    tools: [{ id: "t1", name: "file_read", status: "success-historical", summary: "读取 core/src/db/mod.rs" }],
    finalAnswer: "原因是迁移文件没加进 db_migrations。",
    thinking: "先读迁移注册表",
  },
  { role: "system", content: "会话已切换到 managed runtime", variant: "system" },
];

const meta: ExportMeta = {
  sessionId: "sess_1",
  title: "迁移报错排查",
  exportedAt: "2026-11-29T10:00:00.000Z",
  llmDisplayName: "Claude Sonnet",
};

describe("parseLocalCommand", () => {
  it("splits name and args", () => {
    expect(parseLocalCommand("/export json recent")).toEqual({
      name: "export",
      args: "json recent",
    });
    expect(parseLocalCommand("  /model  ")).toEqual({ name: "model", args: "" });
  });

  it("returns null when the text is not a slash command", () => {
    expect(parseLocalCommand("hello")).toBeNull();
  });
});

describe("runLocalCommand", () => {
  it("/model opens the picker once and never sends a message", () => {
    const h = handlers();
    expect(runLocalCommand("/model", h)).toEqual({ kind: "model" });
    expect(h.openModelPicker).toHaveBeenCalledTimes(1);
    expect(h.openExportDialog).not.toHaveBeenCalled();
  });

  it("/export opens the dialog with no format preselected", () => {
    const h = handlers();
    expect(runLocalCommand("/export", h)).toEqual({
      kind: "export",
      request: { format: null, scope: "all" },
    });
    expect(h.openExportDialog).toHaveBeenCalledWith({ format: null, scope: "all" });
  });

  it("/export json recent preselects both options", () => {
    const h = handlers();
    runLocalCommand("/export json recent", h);
    expect(h.openExportDialog).toHaveBeenCalledWith({ format: "json", scope: "recent" });
  });

  it("/workspace focuses the rail", () => {
    const h = handlers();
    expect(runLocalCommand("/workspace", h)).toEqual({ kind: "workspace" });
    expect(h.focusWorkspace).toHaveBeenCalledTimes(1);
  });

  it("leaves /continue and /review to the agent", () => {
    const h = handlers();
    expect(runLocalCommand("/continue", h)).toEqual({ kind: "not-local" });
    expect(runLocalCommand("/review", h)).toEqual({ kind: "not-local" });
    expect(h.openModelPicker).not.toHaveBeenCalled();
    expect(h.focusWorkspace).not.toHaveBeenCalled();
  });

  it("does not open /model or /export without a session", () => {
    const h = handlers({ hasActiveSession: false });
    expect(runLocalCommand("/model", h)).toEqual({ kind: "not-local" });
    expect(runLocalCommand("/export", h)).toEqual({ kind: "not-local" });
  });

  it("never reaches the save dialog for an empty conversation", () => {
    const h = handlers({ hasExportableContent: false });
    expect(runLocalCommand("/export", h)).toEqual({ kind: "export-empty" });
    expect(h.openExportDialog).not.toHaveBeenCalled();
  });

  it("ignores unknown export words", () => {
    expect(parseExportArgs("please json")).toEqual({ format: "json", scope: "all" });
  });
});

describe("export payloads", () => {
  it("json carries the five predictable fields", () => {
    const parsed = JSON.parse(turnsToJson(conv, meta));
    expect(Object.keys(parsed).sort()).toEqual([
      "exportedAt",
      "llmDisplayName",
      "sessionId",
      "title",
      "turns",
    ]);
    expect(parsed.turns).toHaveLength(3);
  });

  it("markdown has a header plus one section per role", () => {
    const md = turnsToMarkdown(conv, meta);
    expect(md.startsWith("# 迁移报错排查")).toBe(true);
    expect(md).toContain("## 你");
    expect(md).toContain("## Galley");
    expect(md).toContain("## 系统");
    expect(md).toContain("file_read");
    expect(md).toContain("原因是迁移文件没加进 db_migrations。");
  });

  it("an empty conversation is not exportable", () => {
    expect(hasExportableContent([])).toBe(false);
    expect(hasExportableContent([{ role: "user", content: "   " }])).toBe(false);
    expect(hasExportableContent(conv)).toBe(true);
  });

  it("recent keeps only the tail", () => {
    const many: Turn[] = Array.from({ length: 60 }, (_, i) => ({
      role: "user" as const,
      content: `m${i}`,
    }));
    expect(selectTurnsForExport(many, "recent")).toHaveLength(50);
    expect(selectTurnsForExport(many, "recent")[0]).toEqual({ role: "user", content: "m10" });
    expect(selectTurnsForExport(many, "all")).toHaveLength(60);
  });

  it("file names are safe and carry the date and the time", () => {
    const stamp = new Date(2026, 10, 29, 13, 45);
    const name = exportFileName({ ...meta, title: "a/b:c*?\"d" }, "markdown", stamp);
    expect(name).toBe("galley-a-b-c-d-20261129-1345.md");
    expect(exportFileName(meta, "json", stamp)).toBe(
      "galley-迁移报错排查-20261129-1345.json",
    );
  });
});

/* ------------------------------------------------------------------ *
 * TASK-012 acceptance
 * ------------------------------------------------------------------ */

const richConv: Turn[] = [
  {
    role: "user",
    content: "帮我看下这段代码",
    attachments: [
      {
        id: "att_1",
        messageId: "msg_1",
        sessionId: "sess_1",
        kind: "image",
        path: "/tmp/shot.png",
        mimeType: "image/png",
        byteSize: 2048,
        createdAt: "2026-11-29T10:00:00.000Z",
      },
    ],
  },
  {
    role: "agent",
    tools: [],
    finalAnswer: "问题在这里：\n\n```ts\nconst x = 1;\n```",
  },
];

describe("v1.4 GA command gaps", () => {
  it("opens the native scheduler without sending a user message", () => {
    const h = handlers();
    expect(dispatchLocalCommand("/scheduler", h)).toEqual({
      outcome: { kind: "scheduler" },
      sendText: null,
    });
    expect(h.openScheduler).toHaveBeenCalledOnce();
  });

  it("opens UltraPlan with its goal and the bulletin board locally", () => {
    const h = handlers();
    // `/plan` is the command users type; `/ultraplan` is the older spelling.
    for (const command of ["/plan", "/ultraplan"]) {
      const h2 = handlers();
      expect(dispatchLocalCommand(`${command} ship v1.4`, h2).outcome).toEqual({
        kind: "ultraplan",
        goal: "ship v1.4",
      });
      // The goal rode in with the invocation, so the request goes out at
      // once — there is no second click to wait for.
      expect(h2.openUltraplan).toHaveBeenCalledWith("ship v1.4");
    }
    expect(dispatchLocalCommand("/agent_bbs", h).sendText).toBeNull();
    expect(h.openAgentBbs).toHaveBeenCalledOnce();
  });

  it("arms the plan mode when no goal was typed", () => {
    // A bare `/plan` has nothing to plan yet: it waits for the next
    // message instead of asking the model to plan "".
    for (const command of ["/plan", "/ultraplan"]) {
      const h = handlers();
      expect(dispatchLocalCommand(command, h)).toEqual({
        outcome: { kind: "ultraplan-mode" },
        sendText: null,
      });
      expect(h.openUltraplan).not.toHaveBeenCalled();
      expect(h.armUltraplanMode).toHaveBeenCalledOnce();
    }
  });
});

describe("acceptance 1: the three commands never create a message", () => {
  beforeEach(() => {
    resetStores();
    useSessionsStore.setState({
      sessions: [makeSession({ id: "s-test", gaRuntimeKind: "managed" })],
      activeSessionId: "s-test",
    });
    useMessagesStore.getState().ensureMessages("s-test");
  });

  it("keeps the message count at +0 for /model, /export and /workspace", () => {
    const sid = "s-test";
    const before = useMessagesStore.getState().byId[sid].turns.length;

    for (const text of ["/model", "/export", "/workspace"]) {
      // This is what the composer does: the dispatcher decides, and a
      // message is only appended when it hands text back.
      const { sendText } = dispatchLocalCommand(text, handlers());
      if (sendText !== null) {
        useMessagesStore.getState().appendUserTurnExternal(sid, sendText);
      }
    }

    expect(useMessagesStore.getState().byId[sid].turns.length - before).toBe(0);
  });

  it("fires the right-rail action exactly once for /workspace", () => {
    const h = handlers();
    const { outcome } = dispatchLocalCommand("/workspace", h);
    expect(outcome.kind).toBe("workspace");
    expect(h.focusWorkspace).toHaveBeenCalledTimes(1);
  });

  it("still sends an ordinary message", () => {
    const { outcome, sendText } = dispatchLocalCommand("帮我看看这个报错", handlers());
    expect(outcome.kind).toBe("not-local");
    expect(sendText).toBe("帮我看看这个报错");
  });
});

describe("acceptance 2: markdown structure", () => {
  it("has a title, the body, the code block and the separators", () => {
    const md = turnsToMarkdown(richConv, meta);
    // 标题
    expect(md.startsWith("# 迁移报错排查")).toBe(true);
    // 正文
    expect(md).toContain("帮我看下这段代码");
    expect(md).toContain("## Galley");
    // 代码块
    expect(md).toContain("```ts");
    expect(md).toContain("const x = 1;");
    // 分隔（头部一个 + 两段之间一个）
    expect(md.split("---").length - 1).toBeGreaterThanOrEqual(2);
    expect(md).toContain("\n---\n");
    // 图片消息也在
    expect(md).toContain("/tmp/shot.png");
  });
});

describe("acceptance 4: switching the model touches this session only", () => {
  const cached: LLMOption[] = [
    { index: 0, key: "alpha", name: "Native/alpha", displayName: "Alpha", isCurrent: true },
    { index: 1, key: "beta", name: "Native/beta", displayName: "Beta", isCurrent: false },
  ];

  beforeEach(() => {
    resetStores();
    useSessionsStore.setState({
      sessions: [makeSession({ id: "s-managed", gaRuntimeKind: "managed" })],
      activeSessionId: "s-managed",
    });
    useRuntimeStore.setState({
      cachedLLMs: cached,
      cachedLLMDisplayName: "Alpha",
    });
    useRuntimeStore.getState().ensureRuntime("s-managed", {
      cachedLLMs: cached,
      persistedKey: "alpha",
    });
  });

  it("changes the session model and leaves the global default at diff 0", () => {
    const globalBefore = useRuntimeStore.getState().cachedLLMDisplayName;

    useRuntimeStore.getState().selectLLMForSession("s-managed", 1);

    const after = useRuntimeStore.getState();
    // 本会话的模型变了
    expect(after.byId["s-managed"].llmDisplayName).toBe("Beta");
    // 全局默认值差 0
    expect(after.cachedLLMDisplayName.length - globalBefore.length).toBe(0);
    expect(after.cachedLLMDisplayName).toBe(globalBefore);
  });
});

describe("acceptance 5: the export flow", () => {
  it("never reaches the save dialog for an empty conversation", async () => {
    const saveDialog = vi.fn();
    const writeTextFile = vi.fn();

    const result = await runExportFlow({
      turns: [],
      meta,
      format: "markdown",
      scope: "all",
      deps: { saveDialog, writeTextFile },
    });

    expect(result).toEqual({ kind: "empty" });
    expect(saveDialog).not.toHaveBeenCalled();
    expect(writeTextFile).not.toHaveBeenCalled();
  });

  it("writes the picked file", async () => {
    const saveDialog = vi.fn().mockResolvedValue("/tmp/galley-out.md");
    const writeTextFile = vi.fn().mockResolvedValue(undefined);

    const result = await runExportFlow({
      turns: richConv,
      meta,
      format: "markdown",
      scope: "all",
      deps: { saveDialog, writeTextFile },
    });

    expect(result).toEqual({ kind: "saved", fileName: "galley-out.md" });
    expect(saveDialog).toHaveBeenCalledTimes(1);
    expect(writeTextFile).toHaveBeenCalledTimes(1);
    expect(writeTextFile.mock.calls[0][1]).toContain("# 迁移报错排查");
  });

  it("treats a cancelled dialog as a no-op", async () => {
    const saveDialog = vi.fn().mockResolvedValue(null);
    const writeTextFile = vi.fn();

    const result = await runExportFlow({
      turns: richConv,
      meta,
      format: "json",
      scope: "all",
      deps: { saveDialog, writeTextFile },
    });

    expect(result).toEqual({ kind: "cancelled" });
    expect(writeTextFile).not.toHaveBeenCalled();
  });

  it("reports a refused write instead of throwing", async () => {
    const saveDialog = vi.fn().mockResolvedValue("/readonly/out.json");
    const writeTextFile = vi.fn().mockRejectedValue(new Error("EACCES"));

    const result = await runExportFlow({
      turns: richConv,
      meta,
      format: "json",
      scope: "all",
      deps: { saveDialog, writeTextFile },
    });

    expect(result).toEqual({ kind: "write-denied" });
  });
});

describe("auto plan: Galley decides, not just the user", () => {
  // A request that chains several steps together. The user never says
  // "plan"; the app has to notice on its own.
  const MULTI_STEP =
    "把登录流程从 session 改成 JWT，然后补齐单测，最后更新文档";
  const ONE_STEP = "把那个按钮改蓝一点";

  it("opens the plan card for a multi-step request", () => {
    const h = handlers();
    const d = dispatchLocalCommand(MULTI_STEP, h);
    expect(h.openAutoPlan).toHaveBeenCalledWith(MULTI_STEP);
    // Nothing is sent from here: the plan request itself is the message.
    expect(d.sendText).toBeNull();
    expect(d.outcome.kind).toBe("ultraplan");
  });

  it("leaves a one-step request alone", () => {
    const h = handlers();
    const d = dispatchLocalCommand(ONE_STEP, h);
    expect(h.openAutoPlan).not.toHaveBeenCalled();
    expect(d.sendText).toBe(ONE_STEP);
    expect(d.outcome.kind).toBe("not-local");
  });

  it("does nothing when the user turned the judgement off", () => {
    const h = handlers({ autoPlanEnabled: false });
    const d = dispatchLocalCommand(MULTI_STEP, h);
    expect(h.openAutoPlan).not.toHaveBeenCalled();
    expect(d.sendText).toBe(MULTI_STEP);
  });

  it("still honours an explicit request with the judgement off", () => {
    // The switch governs Galley's own initiative, never the user's.
    const h = handlers({ autoPlanEnabled: false });
    dispatchLocalCommand("帮我规划一下把图片上传改成拖拽", h);
    expect(h.openUltraplan).toHaveBeenCalled();
    expect(h.openAutoPlan).not.toHaveBeenCalled();
  });

  it("never auto-plans a slash command", () => {
    const h = handlers();
    dispatchLocalCommand("/plan 把整个设置页重做一遍，所有分页都要统一", h);
    expect(h.openAutoPlan).not.toHaveBeenCalled();
  });
});

describe("model pick resolution", () => {
  const options = [
    { index: 0, name: "Native/claude", displayName: "Claude" },
    { index: 1, name: "Native/gpt", displayName: "GPT" },
  ];

  it("matches a model by name or display name", () => {
    expect(resolveModelPick(options, "gpt")?.index).toBe(1);
    expect(resolveModelPick(options, "claude")?.index).toBe(0);
  });

  it("returns null for an empty or unknown query", () => {
    expect(resolveModelPick(options, "  ")).toBeNull();
    expect(resolveModelPick(options, "llama")).toBeNull();
  });
});
