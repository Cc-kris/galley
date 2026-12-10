import * as Popover from "@radix-ui/react-popover";
import {
  ArrowClockwise,
  Atom,
  CaretDown,
  ClockCounterClockwise,
  Compass,
  Crown,
  Cube,
  Feather,
  Flame,
  Lightning,
  PaperPlaneTilt,
  Planet,
  Power,
  Robot,
  Rocket,
  Stop,
  User,
  Users,
  Wrench,
} from "@phosphor-icons/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { Button, IconButton } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { PanelNotice } from "@/components/conversation/reading/PanelNotice";
import { ReadingPanelHeader } from "@/components/conversation/reading/ReadingPanelHeader";
import {
  assignHiveWorkerIcons,
  classifyHiveAuthor,
  formatHiveTime,
  getHiveBoard,
  getHiveWorkerIconIndex,
  listHiveInstances,
  postHiveMessage,
  stopHiveInstance,
  stopHiveWorker,
  type HiveBoardSnapshot,
  type HiveInstance,
  type HivePeer,
} from "@/lib/hive-board";
import {
  groupByDay,
  hiveTimestampMs,
  readHistory,
  recordPosts,
  writeHistory,
  type HiveHistory,
} from "@/lib/hive-history";
import {
  autoBindPendingHive,
  bindInstance,
  countRunningBound,
  hasPendingHive,
  HIVE_PENDING_EVENT,
  pickBoundInstance,
  readBindings,
  writeBindings,
  type HiveBindings,
} from "@/lib/hive-binding";
import { useCopy } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 5000;

const WORKER_ICONS = [
  Robot,
  Rocket,
  Lightning,
  Compass,
  Cube,
  Wrench,
  Atom,
  Feather,
  Flame,
  Planet,
] as const;

function AgentIcon({
  name,
  isMaster,
  workerIconMap,
  size = 13,
}: {
  name: string;
  isMaster: boolean;
  workerIconMap: Readonly<Record<string, number>>;
  size?: number;
}) {
  if (isMaster) {
    return <Crown size={size} weight="fill" />;
  }
  const Icon = WORKER_ICONS[getHiveWorkerIconIndex(name, workerIconMap)];
  return <Icon size={size} weight="regular" />;
}

type PendingConfirm =
  | { kind: "hive"; instance: HiveInstance }
  | { kind: "worker"; instance: HiveInstance; peer: HivePeer }
  | null;

export function HiveBoardPane({
  close,
  sessionId,
  onInstancesChange,
}: {
  close: ReactNode;
  /** The conversation this board belongs to; its archive is keyed by it. */
  sessionId?: string;
  onInstancesChange?: (activeCount: number) => void;
}) {
  const copy = useCopy().hiveBoard;
  const [instances, setInstances] = useState<HiveInstance[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Instance ids this conversation has bound. Never machine-wide. */
  const [bindings, setBindings] = useState<HiveBindings>(() => {
    try {
      return readBindings(window.localStorage);
    } catch {
      return {};
    }
  });
  const [authorFilter, setAuthorFilter] = useState<string>("");
  const [snapshot, setSnapshot] = useState<HiveBoardSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [stopping, setStopping] = useState<boolean>(false);
  const [membersOpen, setMembersOpen] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [mentionActiveIdx, setMentionActiveIdx] = useState<number>(0);
  const [sending, setSending] = useState<boolean>(false);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [pendingHive, setPendingHive] = useState<boolean>(() => {
    try {
      return hasPendingHive(window.localStorage, sessionId);
    } catch {
      return false;
    }
  });
  const [history, setHistory] = useState<HiveHistory>(() => {
    try {
      return readHistory(window.localStorage);
    } catch {
      return {};
    }
  });

  const requestSeq = useRef(0);
  /** Mirror of `bindings` for the poll closure (it never re-subscribes). */
  const bindingsRef = useRef<HiveBindings>(bindings);
  const rememberBinding = useCallback(
    (instance: HiveInstance) => {
      if (!sessionId || !instance.id) return;
      const next = bindInstance(bindingsRef.current, sessionId, {
        instanceId: instance.id,
        cwd: instance.cwd ?? null,
        at: Date.now(),
      });
      if (next === bindingsRef.current) return;
      bindingsRef.current = next;
      setBindings(next);
      try {
        writeBindings(window.localStorage, next);
      } catch {
        // Best-effort: an unpersisted binding only loses the badge later.
      }
    },
    [sessionId],
  );
  const feedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastPostIdRef = useRef<number | null>(null);

  /**
   * Boards this conversation may join by hand: running, and not already the
   * group chat of another conversation. The empty state lists these instead of
   * silently adopting one — a chat only ever joins what the user picked here
   * (or what its own `/hive` launched).
   */
  const runningCandidates = useMemo(() => {
    const claimed = new Set<string>();
    for (const [sid, list] of Object.entries(bindings)) {
      if (sid === sessionId) continue;
      for (const item of list) claimed.add(item.instanceId);
    }
    return instances.filter(
      (item) => item.running && !claimed.has(item.id),
    );
  }, [instances, bindings, sessionId]);

  const selectedInstance = useMemo(() => {
    // Only an instance this conversation bound. No `instances[0]` fallback:
    // that is what let a fresh chat inherit someone else's running board.
    return pickBoundInstance(instances, bindings, sessionId);
  }, [instances, bindings, sessionId]);

  const refreshAll = useCallback(async () => {
    const ticket = ++requestSeq.current;
    try {
      const list = await listHiveInstances();
      if (ticket !== requestSeq.current) return;
      setInstances(list);

      let currentBindings = bindingsRef.current;
      let autoBound: HiveInstance | null = null;
      try {
        const resolved = autoBindPendingHive(
          window.localStorage,
          list,
          currentBindings,
          sessionId,
        );
        if (resolved.bindings !== currentBindings) {
          currentBindings = resolved.bindings;
          bindingsRef.current = currentBindings;
          setBindings(currentBindings);
        }
        autoBound = resolved.bound;
        // Deliberately no "adopt the sole running board" fallback any more.
        // It made every conversation (including a brand-new one) inherit the
        // machine's only live group chat, so a restart lit the badge on a chat
        // that never joined anything and opening it showed another
        // conversation's swarm (user 2026-12-10). A conversation now only ever
        // binds through `/hive` (autoBindPendingHive) or by picking an instance
        // in the empty state below.
        setPendingHive(hasPendingHive(window.localStorage, sessionId));
      } catch {
        setPendingHive(false);
      }

      // Badge counts only instances this conversation bound, so a new chat
      // shows no dot no matter what else the machine is running.
      onInstancesChange?.(
        countRunningBound(list, currentBindings, sessionId),
      );

      const active =
        autoBound ?? pickBoundInstance(list, currentBindings, sessionId) ?? null;
      if (!active) {
        setSelectedId(null);
        setSnapshot(null);
        setError(null);
        setLoading(false);
        return;
      }
      if (active.id !== selectedId) {
        setSelectedId(active.id);
      }

      const board = await getHiveBoard({
        port: active.port,
        key: active.key,
        author: authorFilter || undefined,
        limit: 300,
      });
      if (ticket !== requestSeq.current) return;
      setSnapshot(board);
      setError(null);
      // Fold this poll into the conversation's archive: the live board only
      // shows what the BBS still holds, the archive is what the history view
      // reads once the run is gone.
      if (sessionId) {
        setHistory((current) => {
          const next = recordPosts(current, sessionId, active.id, board.posts);
          if (next !== current) {
            try {
              writeHistory(window.localStorage, next);
            } catch {
              // Storage is best-effort; never break the live pane over it.
            }
          }
          return next;
        });
      }
    } catch {
      if (ticket !== requestSeq.current) return;
      setError(copy.loadFailed);
    } finally {
      if (ticket === requestSeq.current) {
        setLoading(false);
      }
    }
  }, [
    authorFilter,
    copy.loadFailed,
    onInstancesChange,
    selectedId,
    sessionId,
  ]);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void refreshAll();
    }, 0);
    const timer = window.setInterval(() => {
      void refreshAll();
    }, POLL_INTERVAL_MS);
    const onPending = (event: Event) => {
      const detail = (event as CustomEvent<{ sessionId?: string }>).detail;
      if (!detail?.sessionId || detail.sessionId === sessionId) {
        setPendingHive(true);
        void refreshAll();
      }
    };
    window.addEventListener(HIVE_PENDING_EVENT, onPending);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      window.removeEventListener(HIVE_PENDING_EVENT, onPending);
    };
  }, [refreshAll, sessionId]);

  const agentPeers = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.peers.filter(
      (peer) => classifyHiveAuthor(peer.name, snapshot.peers) !== "user",
    );
  }, [snapshot]);

  const onlinePeersCount = useMemo(() => {
    return agentPeers.filter((p) => p.status === "online" || p.alive).length;
  }, [agentPeers]);

  const workerIconMap = useMemo(() => {
    const names: string[] = [];
    for (const peer of agentPeers) {
      const isMaster =
        peer.role === "master" || classifyHiveAuthor(peer.name) === "master";
      if (!isMaster) names.push(peer.name);
    }
    for (const author of snapshot?.authors ?? []) {
      if (classifyHiveAuthor(author, snapshot?.peers) === "worker") {
        names.push(author);
      }
    }
    return assignHiveWorkerIcons(names);
  }, [agentPeers, snapshot?.authors, snapshot?.peers]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return agentPeers.filter((peer) =>
      q === "" ? true : peer.name.toLowerCase().includes(q),
    );
  }, [agentPeers, mentionQuery]);

  const chronologicalPosts = useMemo(() => {
    if (!snapshot) return [];
    return [...snapshot.posts].sort((a, b) => a.id - b.id);
  }, [snapshot]);

  const historyDays = useMemo(
    () => groupByDay(sessionId ? (history[sessionId] ?? []) : []),
    [history, sessionId],
  );

  useEffect(() => {
    const latestId =
      chronologicalPosts.length > 0
        ? chronologicalPosts[chronologicalPosts.length - 1].id
        : null;
    if (latestId !== lastPostIdRef.current) {
      lastPostIdRef.current = latestId;
      if (shouldAutoScrollRef.current && feedRef.current) {
        feedRef.current.scrollTop = feedRef.current.scrollHeight;
      }
    }
  }, [chronologicalPosts]);

  const handleFeedScroll = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceToBottom < 64;
  }, []);

  const closeMentionMenu = useCallback(() => {
    setMentionQuery(null);
    setMentionStart(null);
    setMentionActiveIdx(0);
  }, []);

  const handleInsertMention = useCallback(
    (name: string) => {
      const token = `@${name} `;
      const el = inputRef.current;
      let nextCaret = token.length;

      setDraft((prev) => {
        if (mentionStart !== null && el) {
          const end = el.selectionStart ?? prev.length;
          const before = prev.slice(0, mentionStart);
          const after = prev.slice(end);
          nextCaret = before.length + token.length;
          return `${before}${token}${after}`;
        }
        if (prev.includes(`@${name}`)) {
          nextCaret = prev.length;
          return prev;
        }
        const sep = prev.length > 0 && !/\s$/.test(prev) ? " " : "";
        const next = `${prev}${sep}${token}`;
        nextCaret = next.length;
        return next;
      });

      closeMentionMenu();
      setMembersOpen(false);
      window.setTimeout(() => {
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        input.setSelectionRange(nextCaret, nextCaret);
      }, 0);
    },
    [closeMentionMenu, mentionStart],
  );

  const handleDraftChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      const value = event.target.value;
      const caret = event.target.selectionStart ?? value.length;
      setDraft(value);

      const beforeCaret = value.slice(0, caret);
      const match = /(^|\s)@([^\s@]*)$/.exec(beforeCaret);
      if (match) {
        const atPos = caret - match[2].length - 1;
        setMentionStart(atPos);
        setMentionQuery(match[2]);
        setMentionActiveIdx(0);
      } else {
        closeMentionMenu();
      }
    },
    [closeMentionMenu],
  );

  const handleSend = useCallback(async () => {
    if (!selectedInstance || sending) return;
    const payload = draft.trim();
    if (!payload) return;
    setSending(true);
    try {
      const res = await postHiveMessage({
        port: selectedInstance.port,
        key: selectedInstance.key,
        content: payload,
        author: "user",
      });
      if (!res.ok) {
        setError(copy.sendFailed);
        return;
      }
      // This conversation now owns this instance, for the badge and for
      // every later poll.
      rememberBinding(selectedInstance);
      setDraft("");
      closeMentionMenu();
      setError(null);
      shouldAutoScrollRef.current = true;
      await refreshAll();
    } catch {
      setError(copy.sendFailed);
    } finally {
      setSending(false);
    }
  }, [
    closeMentionMenu,
    copy.sendFailed,
    draft,
    refreshAll,
    rememberBinding,
    selectedInstance,
    sending,
  ]);

  const handleComposerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (mentionQuery !== null && mentionCandidates.length > 0) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setMentionActiveIdx((prev) => (prev + 1) % mentionCandidates.length);
          return;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setMentionActiveIdx(
            (prev) =>
              (prev - 1 + mentionCandidates.length) % mentionCandidates.length,
          );
          return;
        }
        if (
          (event.key === "Enter" || event.key === "Tab") &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          const picked =
            mentionCandidates[mentionActiveIdx] ?? mentionCandidates[0];
          if (picked) handleInsertMention(picked.name);
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          closeMentionMenu();
          return;
        }
      }
      if (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing
      ) {
        event.preventDefault();
        void handleSend();
      }
    },
    [
      closeMentionMenu,
      handleInsertMention,
      handleSend,
      mentionActiveIdx,
      mentionCandidates,
      mentionQuery,
    ],
  );

  const handleConfirmStop = useCallback(async () => {
    if (!confirm || stopping) return;
    setStopping(true);
    try {
      if (confirm.kind === "hive") {
        const res = await stopHiveInstance({
          port: confirm.instance.port,
          key: confirm.instance.key,
        });
        if (!res.ok) setError(copy.stopFailed);
      } else {
        const res = await stopHiveWorker({
          port: confirm.instance.port,
          key: confirm.instance.key,
          workerName: confirm.peer.name,
          pid: confirm.peer.pid,
        });
        if (!res.ok) setError(copy.stopFailed);
      }
      setConfirm(null);
      await refreshAll();
    } catch {
      setError(copy.stopFailed);
      setConfirm(null);
    } finally {
      setStopping(false);
    }
  }, [confirm, copy.stopFailed, refreshAll, stopping]);

  const subtitle = selectedInstance
    ? `${selectedInstance.label} · :${selectedInstance.port}`
    : undefined;

  const canSend =
    Boolean(selectedInstance) &&
    Boolean(snapshot?.bbsReachable) &&
    !sending &&
    draft.trim().length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col bg-app text-ink">
      <ReadingPanelHeader
        title={copy.title}
        subtitle={subtitle}
        subtitleTooltip={selectedInstance?.cwd ?? subtitle}
        subtitleMono={Boolean(selectedInstance)}
        actions={
          <div className="flex items-center gap-1">
            <IconButton
              ariaLabel={showHistory ? copy.historyBack : copy.history}
              aria-pressed={showHistory}
              className={showHistory ? "bg-brand-soft text-brand-strong" : undefined}
              onClick={() => setShowHistory((open) => !open)}
            >
              <ClockCounterClockwise size={15} weight={showHistory ? "regular" : "thin"} />
            </IconButton>
            <IconButton
              ariaLabel={copy.refresh}
              onClick={() => {
                setLoading(true);
                void refreshAll();
              }}
            >
              <ArrowClockwise size={15} weight="thin" />
            </IconButton>
            {selectedInstance && (
              <Button
                variant="destructive-soft"
                size="sm"
                disabled={stopping}
                leadingIcon={<Power size={13} weight="regular" />}
                onClick={() =>
                  setConfirm({ kind: "hive", instance: selectedInstance })
                }
              >
                {stopping ? copy.stoppingHive : copy.stopHive}
              </Button>
            )}
          </div>
        }
        close={close}
      />

      {showHistory ? (
        <div
          data-hive-history=""
          className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 py-3"
        >
          {historyDays.length === 0 ? (
            <PanelNotice kind="info">{copy.historyEmpty}</PanelNotice>
          ) : (
            <div className="flex flex-col gap-4">
              {historyDays.map((group) => (
                <section key={group.day} className="flex flex-col gap-2">
                  <header className="sticky top-0 z-10 flex items-center gap-2 bg-app/95 py-1 text-[11px] text-ink-soft backdrop-blur">
                    <span className="font-medium tabular-nums">
                      {group.day}
                    </span>
                    <span>{copy.historyDayCount(group.posts.length)}</span>
                    <span className="h-px flex-1 bg-line" />
                  </header>
                  {group.posts.map((post) => {
                    const role = classifyHiveAuthor(post.author);
                    return (
                      <article
                        key={`${post.author}:${post.id}`}
                        className="flex items-start gap-2 text-[12px] leading-relaxed"
                      >
                        <time className="mt-0.5 w-11 shrink-0 tabular-nums text-[11px] text-ink-soft">
                          {new Date(hiveTimestampMs(post.createdAt)).toLocaleTimeString(
                            undefined,
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </time>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[10px]",
                            role === "user"
                              ? "bg-brand/10 text-brand"
                              : role === "master"
                                ? "bg-brand/10 text-brand"
                                : "bg-chrome text-ink-soft",
                          )}
                        >
                          {post.author}
                        </span>
                        <span className="min-w-0 whitespace-pre-wrap break-words text-ink">
                          {post.content}
                        </span>
                      </article>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>
      ) : loading && !snapshot && instances.length === 0 ? (
        <PanelNotice kind="loading">{copy.loading}</PanelNotice>
      ) : !selectedInstance ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-chrome text-ink-soft">
            <Users size={20} weight="thin" />
          </div>
          <p className="mt-3 text-sm font-medium text-ink">
            {pendingHive ? copy.startingTitle : copy.emptyTitle}
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-soft">
            {pendingHive ? copy.startingHint : copy.joinHint}
          </p>
          {!pendingHive && runningCandidates.length > 0 && (
            <select
              aria-label={copy.joinPick}
              value=""
              onChange={(event) => {
                const picked = runningCandidates.find(
                  (item) => item.id === event.target.value,
                );
                // Joining is the conversation's own act, so it is also what
                // creates the binding — never a side effect of the poll.
                if (picked) rememberBinding(picked);
              }}
              className="mt-3 max-w-full rounded-md border border-line bg-app px-2 py-1 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">{copy.joinPick}</option>
              {runningCandidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.cwd ?? item.id}
                </option>
              ))}
            </select>
          )}
          {historyDays.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              leadingIcon={<ClockCounterClockwise size={14} weight="regular" />}
              onClick={() => setShowHistory(true)}
            >
              {copy.viewHistory}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-line bg-elevated px-4 py-2">

            <select
              aria-label={copy.filterAll}
              value={authorFilter}
              onChange={(event) => setAuthorFilter(event.target.value)}
              className="rounded-md border border-line bg-app px-2 py-1 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">{copy.filterAll}</option>
              {(snapshot?.authors ?? []).map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>

            <div className="ml-auto flex items-center gap-2 text-xs text-ink-soft">
              {snapshot && agentPeers.length > 0 && (
                <Popover.Root open={membersOpen} onOpenChange={setMembersOpen}>
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-app px-2 py-1 text-xs text-ink hover:bg-hover outline-none"
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          onlinePeersCount > 0
                            ? "bg-brand"
                            : "bg-ink-soft/40",
                        )}
                      />
                      <span>
                        {copy.peersSummary(onlinePeersCount, agentPeers.length)}
                      </span>
                      <CaretDown size={11} weight="regular" className="text-ink-soft" />
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      align="end"
                      side="bottom"
                      sideOffset={6}
                      onOpenAutoFocus={(e) => e.preventDefault()}
                      className="galley-pop-in z-50 w-72 rounded-lg border border-line bg-elevated p-1.5 shadow-elevated outline-none"
                    >
                      <div className="max-h-72 space-y-1 overflow-auto">
                        {agentPeers.map((peer) => {
                          const isMaster =
                            peer.role === "master" ||
                            classifyHiveAuthor(peer.name) === "master";
                          const isStopped = peer.status === "stopped";
                          const isOnline =
                            !isStopped &&
                            (peer.alive || peer.status === "online");
                          const statusLabel = isOnline
                            ? copy.online
                            : isStopped
                              ? copy.stopped
                              : copy.offline;

                          return (
                            <div
                              key={peer.name}
                              className={cn(
                                "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-hover",
                                isStopped && "opacity-60",
                              )}
                            >
                              <button
                                type="button"
                                title={copy.clickToMention(peer.name)}
                                onClick={() => handleInsertMention(peer.name)}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
                              >
                                <span
                                  className={cn(
                                    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                                    isMaster
                                      ? "bg-brand/10 text-brand"
                                      : "bg-chrome text-ink-soft",
                                  )}
                                >
                                  <AgentIcon
                                    name={peer.name}
                                    isMaster={isMaster}
                                    workerIconMap={workerIconMap}
                                    size={13}
                                  />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium text-ink">
                                    {peer.name}
                                  </span>
                                  <span className="flex items-center gap-1 text-[10.5px] text-ink-soft">
                                    <span
                                      className={cn(
                                        "h-1.5 w-1.5 rounded-full",
                                        isOnline
                                          ? "bg-brand"
                                          : isStopped
                                            ? "bg-error"
                                            : "bg-ink-soft/40",
                                      )}
                                    />
                                    <span>{statusLabel}</span>
                                  </span>
                                </span>
                              </button>
                              {!isMaster && !isStopped && (
                                <button
                                  type="button"
                                  aria-label={copy.stopWorkerAria(peer.name)}
                                  disabled={stopping}
                                  onClick={() => {
                                    setMembersOpen(false);
                                    setConfirm({
                                      kind: "worker",
                                      instance: selectedInstance,
                                      peer,
                                    });
                                  }}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] text-error hover:bg-error/10 disabled:opacity-40"
                                >
                                  <Stop size={10} weight="fill" />
                                  <span>{copy.stopWorker}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              )}
              {snapshot && (
                <span className="tabular-nums">{copy.postsCount(snapshot.total)}</span>
              )}
            </div>
          </div>

          <div
            ref={feedRef}
            onScroll={handleFeedScroll}
            className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 py-3"
          >
            {error && (
              <div className="mb-3 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
                {error}
              </div>
            )}
            {snapshot && !snapshot.bbsReachable ? (
              <PanelNotice kind="info">{copy.unreachable}</PanelNotice>
            ) : chronologicalPosts.length === 0 ? (
              <PanelNotice kind="info">{copy.noPosts}</PanelNotice>
            ) : (
              <div className="flex flex-col gap-3">
                {chronologicalPosts.map((post) => {
                  const role = classifyHiveAuthor(post.author, snapshot?.peers);
                  const isUser = role === "user";
                  const isMaster = role === "master";

                  if (isUser) {
                    return (
                      <article
                        key={post.id}
                        data-hive-role="user"
                        className="ml-auto flex max-w-[86%] flex-col items-end gap-1"
                      >
                        <header className="flex items-center gap-1.5 px-1 text-[11px] text-ink-soft">
                          <time className="tabular-nums">
                            {formatHiveTime(post.createdAt)}
                          </time>
                          <span className="font-medium text-brand">
                            {copy.userBadge}
                          </span>
                          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand/10 text-brand">
                            <User size={10} weight="fill" />
                          </span>
                        </header>
                        <div className="rounded-2xl rounded-tr-sm border border-brand/25 bg-brand/10 px-3.5 py-2 text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                          {post.content}
                        </div>
                      </article>
                    );
                  }

                  return (
                    <article
                      key={post.id}
                      data-hive-role={role}
                      className="mr-auto flex max-w-[92%] items-start gap-2"
                    >
                      <button
                        type="button"
                        title={copy.clickToMention(post.author)}
                        onClick={() => handleInsertMention(post.author)}
                        className={cn(
                          "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full outline-none",
                          isMaster
                            ? "bg-brand/10 text-brand"
                            : "bg-chrome text-ink-soft",
                        )}
                      >
                        <AgentIcon
                          name={post.author}
                          isMaster={isMaster}
                          workerIconMap={workerIconMap}
                          size={13}
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <header className="mb-1 flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            title={copy.clickToMention(post.author)}
                            onClick={() => handleInsertMention(post.author)}
                            className={cn(
                              "truncate text-[12px] hover:underline",
                              isMaster
                                ? "font-semibold text-ink"
                                : "font-medium text-ink-soft",
                            )}
                          >
                            {post.author}
                          </button>
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                              isMaster
                                ? "bg-brand/10 text-brand"
                                : "bg-chrome text-ink-soft",
                            )}
                          >
                            {isMaster ? copy.masterBadge : copy.workerBadge}
                          </span>
                          <span className="text-[10.5px] text-ink-soft">
                            #{post.id}
                          </span>
                          <time className="ml-auto shrink-0 text-[10.5px] tabular-nums text-ink-soft">
                            {formatHiveTime(post.createdAt)}
                          </time>
                        </header>
                        <div
                          className={cn(
                            "rounded-2xl rounded-tl-sm border px-3.5 py-2 text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words",
                            isMaster
                              ? "border-brand/25 bg-elevated"
                              : "border-line bg-elevated",
                          )}
                        >
                          {post.content}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="relative border-t border-line bg-elevated px-3 py-2.5">
            {mentionQuery !== null && mentionCandidates.length > 0 && (
              <div
                role="listbox"
                className="absolute bottom-full left-3 right-3 z-20 mb-1.5 max-h-44 overflow-auto rounded-lg border border-line bg-elevated p-1 shadow-elevated"
              >
                {mentionCandidates.map((peer, idx) => {
                  const isMaster =
                    peer.role === "master" ||
                    classifyHiveAuthor(peer.name) === "master";
                  const active = idx === mentionActiveIdx;
                  return (
                    <button
                      key={peer.name}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        handleInsertMention(peer.name);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs outline-none",
                        active
                          ? "bg-hover text-ink"
                          : "text-ink-soft hover:bg-hover hover:text-ink",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                          isMaster
                            ? "bg-brand/10 text-brand"
                            : "bg-chrome text-ink-soft",
                        )}
                      >
                        <AgentIcon
                          name={peer.name}
                          isMaster={isMaster}
                          workerIconMap={workerIconMap}
                          size={12}
                        />
                      </span>
                      <span className="truncate font-medium text-ink">
                        @{peer.name}
                      </span>
                      <span className="ml-auto text-[10.5px] text-ink-soft">
                        {isMaster ? copy.masterBadge : copy.workerBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={2}
                value={draft}
                disabled={sending || !snapshot?.bbsReachable}
                onChange={handleDraftChange}
                onKeyDown={handleComposerKeyDown}
                placeholder={copy.chatPlaceholder}
                className="min-h-[52px] max-h-28 flex-1 resize-none rounded-lg border border-line bg-app px-3 py-2 text-[13px] leading-snug text-ink outline-none placeholder:text-ink-soft/70 focus:border-brand disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!canSend}
                onClick={() => void handleSend()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
              >
                <PaperPlaneTilt size={13} weight="fill" />
                <span>{sending ? copy.sending : copy.send}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !stopping) setConfirm(null);
        }}
        title={
          confirm?.kind === "hive"
            ? copy.stopHiveConfirmTitle
            : confirm?.kind === "worker"
              ? copy.stopWorkerConfirmTitle(confirm.peer.name)
              : ""
        }
        body={
          confirm?.kind === "hive"
            ? copy.stopHiveConfirmBody(confirm.instance.label)
            : confirm?.kind === "worker"
              ? copy.stopWorkerConfirmBody(confirm.peer.name)
              : ""
        }
        confirmLabel={
          confirm?.kind === "hive"
            ? copy.stopHiveConfirmAction
            : copy.stopWorkerConfirmAction
        }
        confirmVariant="destructive"
        onConfirm={() => void handleConfirmStop()}
      />
    </div>
  );
}
