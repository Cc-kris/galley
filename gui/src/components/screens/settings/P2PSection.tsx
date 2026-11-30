import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { SettingsPanelHeader, SettingsSectionLabel } from "./settings-ui";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * TASK-018 — 设备互联 (device mesh) panel.
 *
 * The panel is a pure view over three things the card fixes: this device, the
 * pairing code, and the peer rows. Everything it needs from the app arrives
 * through [`P2PClient`], which the tests replace wholesale — no Tauri import
 * is reachable from the test file, so the assertions describe the panel, not
 * the bridge.
 *
 * Progress reaches the panel as `p2p_dispatch_progress` events and the last
 * one closes it (`p2p_dispatch_result`); [`applyDispatchEvent`] is the whole
 * state machine and it is exported so a test can drive three events through
 * it and read the width class back out.
 */

export type P2PPeerStatus = "online" | "offline";

export interface P2PPeerView {
  deviceId: string;
  displayName: string;
  /** ISO timestamp of the last successful heartbeat, if any. */
  lastSeenAt: string | null;
  status: P2PPeerStatus;
  trusted: boolean;
}

export interface P2PDeviceView {
  deviceId: string;
  displayName: string;
  /** Bound port, or null while the service is stopped. */
  port: number | null;
}

export interface P2PPairingCodeView {
  code: string;
  ttlSeconds: number;
}

export type P2PDispatchState =
  | "queued"
  | "running"
  | "done"
  | "failed"
  | "timedOut"
  | "cancelled"
  | "disconnected";

export interface P2PDispatchView {
  id: string;
  deviceId: string;
  task: string;
  state: P2PDispatchState;
  progressPct: number;
  result: string | null;
  /** Short code the panel maps to a line of copy (`P2P_NOT_TRUSTED`, …). */
  errorCode: string | null;
  truncated: boolean;
}

export interface P2PClient {
  device(): Promise<P2PDeviceView>;
  peers(): Promise<P2PPeerView[]>;
  generateCode(): Promise<P2PPairingCodeView>;
  connect(code: string, addr: string): Promise<void>;
  disconnect(deviceId: string): Promise<void>;
  rename(displayName: string): Promise<void>;
  dispatch(deviceId: string, task: string): Promise<void>;
  cancel(dispatchId: string): Promise<void>;
  /** Resolves with an unsubscribe handle, like `listen` does. */
  onEvent(handler: (event: P2PDispatchView) => void): Promise<() => void>;
}

export interface P2PSectionProps {
  /** Injected by tests; the app leaves it undefined and gets the commands. */
  client?: P2PClient;
}

/** Terminal states stop the bar and the spinner. */
export function isTerminalState(state: P2PDispatchState): boolean {
  return (
    state === "done" ||
    state === "failed" ||
    state === "timedOut" ||
    state === "cancelled" ||
    state === "disconnected"
  );
}

/** §1.4: an offline row's `派活` is inert — greyed, aria-disabled, and the
 * title explains why. Kept as a predicate so the row and the test read the
 * same rule. */
export function canDispatch(peer: P2PPeerView): boolean {
  return peer.status === "online";
}

/**
 * Fold one event into the record map. Progress is monotonic (a late frame
 * never walks the bar backwards) and the first terminal state wins.
 */
export function applyDispatchEvent(
  records: Readonly<Record<string, P2PDispatchView>>,
  event: P2PDispatchView,
): Record<string, P2PDispatchView> {
  const previous = records[event.id];
  if (previous && isTerminalState(previous.state)) {
    return { ...records };
  }
  const pct = previous
    ? Math.max(previous.progressPct, Math.min(100, Math.max(0, event.progressPct)))
    : Math.min(100, Math.max(0, event.progressPct));
  return {
    ...records,
    [event.id]: {
      ...event,
      progressPct: isTerminalState(event.state) && event.state === "done" ? 100 : pct,
    },
  };
}

/**
 * Static width classes, because 验收 #8 forbids inline styles. Five-percent
 * buckets keep the list short and every bucket is a literal Tailwind class, so
 * the JIT sees it.
 */
const WIDTH_CLASSES = [
  "w-0",
  "w-[5%]",
  "w-[10%]",
  "w-[15%]",
  "w-[20%]",
  "w-[25%]",
  "w-[30%]",
  "w-[35%]",
  "w-[40%]",
  "w-[45%]",
  "w-[50%]",
  "w-[55%]",
  "w-[60%]",
  "w-[65%]",
  "w-[70%]",
  "w-[75%]",
  "w-[80%]",
  "w-[85%]",
  "w-[90%]",
  "w-[95%]",
  "w-full",
] as const;

export function progressWidthClass(pct: number): string {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)));
  const bucket = Math.min(WIDTH_CLASSES.length - 1, Math.round(clamped / 5));
  return WIDTH_CLASSES[bucket];
}

/** Copy lives here rather than in `i18n/locales/*` because this card's file
 * list does not include those; the panel is self-contained until the copy
 * sweep card (TASK-023) hoists it. */
const COPY = {
  zh: {
    title: "设备互联",
    subtitle: "同一网络下的 Galley 可以互相派活。",
    deviceLabel: "本机",
    pairingLabel: "配对",
    peersLabel: "节点",
    saveName: "保存",
    copy: "复制",
    generateCode: "生成配对码",
    regenerateCode: "重新生成",
    peerCode: "对方配对码",
    peerAddr: "对方地址",
    connect: "连接",
    dispatch: "派活",
    disconnect: "断开",
    empty: "还没有连接其它设备。",
    offlineHint: "对方不在线",
    stopped: "未启动",
    listening: (port: number) => `监听中 :${port}`,
    taskLabel: "任务描述",
    send: "发送",
    cancel: "取消",
    remaining: (seconds: number) => `${seconds} 秒后失效`,
    codeExpired: "配对码已失效",
    timedOut: "任务超时（10 分钟）。",
    disconnected: "已断开，结果未回传。",
    notTrusted: "对方未批准派活（P2P_NOT_TRUSTED）。",
    noExecutor: "对方没有可执行的引擎（P2P_NO_EXECUTOR）。",
    unreachable: "对方不在线（P2P_PEER_UNREACHABLE）。",
    truncated: "完整内容已存到会话。",
    resultLabel: "结果",
    failed: "失败",
  },
  en: {
    title: "Device mesh",
    subtitle: "Galley instances on the same network can dispatch tasks to each other.",
    deviceLabel: "This device",
    pairingLabel: "Pair",
    peersLabel: "Peers",
    saveName: "Save",
    copy: "Copy",
    generateCode: "Generate code",
    regenerateCode: "Generate again",
    peerCode: "Pairing code",
    peerAddr: "Address",
    connect: "Connect",
    dispatch: "Dispatch",
    disconnect: "Disconnect",
    empty: "No peers connected yet.",
    offlineHint: "Peer is offline",
    stopped: "Not started",
    listening: (port: number) => `Listening :${port}`,
    taskLabel: "Task",
    send: "Send",
    cancel: "Cancel",
    remaining: (seconds: number) => `Expires in ${seconds}s`,
    codeExpired: "Pairing code expired",
    timedOut: "Task timed out (10 min).",
    disconnected: "Disconnected; result discarded.",
    notTrusted: "Peer has not approved dispatch (P2P_NOT_TRUSTED).",
    noExecutor: "Peer has no engine to run it (P2P_NO_EXECUTOR).",
    unreachable: "Peer is offline (P2P_PEER_UNREACHABLE).",
    truncated: "The full text was saved to that session.",
    resultLabel: "Result",
    failed: "Failed",
  },
} as const;

export type P2PCopy = (typeof COPY)["zh"] | (typeof COPY)["en"];

/** Error code → one line of copy (§1.5: rejected peers surface a single line). */
export function errorLine(copy: P2PCopy, code: string | null): string | null {
  if (!code) {
    return null;
  }
  if (code === "P2P_NOT_TRUSTED") {
    return copy.notTrusted;
  }
  if (code === "P2P_NO_EXECUTOR") {
    return copy.noExecutor;
  }
  if (code === "P2P_PEER_UNREACHABLE") {
    return copy.unreachable;
  }
  if (code === "P2P_DISPATCH_TIMEOUT") {
    return copy.timedOut;
  }
  return code;
}

/** State → the one line shown under a peer row, `null` while it is still going. */
export function dispatchStatusLine(
  copy: P2PCopy,
  record: P2PDispatchView,
): string | null {
  if (record.state === "timedOut") {
    return copy.timedOut;
  }
  if (record.state === "disconnected") {
    return copy.disconnected;
  }
  return errorLine(copy, record.errorCode);
}

export function P2PSection({ client }: P2PSectionProps) {
  const language = useLanguage();
  const copy = COPY[language === "en-US" ? "en" : "zh"];

  const [device, setDevice] = useState<P2PDeviceView | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [peers, setPeers] = useState<P2PPeerView[]>([]);
  const [code, setCode] = useState<P2PPairingCodeView | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [peerCode, setPeerCode] = useState("");
  const [peerAddr, setPeerAddr] = useState("");
  const [composerFor, setComposerFor] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState("");
  const [records, setRecords] = useState<Record<string, P2PDispatchView>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const api = useMemo(() => client ?? sharedDefaultClient(), [client]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [nextDevice, nextPeers] = await Promise.all([api.device(), api.peers()]);
        if (!alive) return;
        setDevice(nextDevice);
        setNameDraft(nextDevice.displayName);
        setPeers(nextPeers);
      } catch (error) {
        if (alive) setNotice(String(error));
      }
    })();
    return () => {
      alive = false;
    };
  }, [api]);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    void api
      .onEvent((event) => setRecords((current) => applyDispatchEvent(current, event)))
      .then((stop) => {
        unsubscribe = stop;
      })
      .catch(() => {
        /* events are best-effort; the panel still shows the last known row */
      });
    return () => {
      unsubscribe?.();
    };
  }, [api]);

  // Countdown for the pairing code; zero turns the code grey and the button
  // into 「重新生成」 (§1.5).
  useEffect(() => {
    if (!code) {
      setRemaining(0);
      return;
    }
    setRemaining(code.ttlSeconds);
    const timer = window.setInterval(() => {
      setRemaining((seconds) => (seconds > 0 ? seconds - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [code]);

  const liveRecords = useMemo(
    () =>
      Object.values(records).sort((a, b) => (a.id < b.id ? 1 : -1)),
    [records],
  );

  async function refreshPeers() {
    try {
      setPeers(await api.peers());
    } catch (error) {
      setNotice(String(error));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsPanelHeader title={copy.title} subtitle={copy.subtitle} />

      {/* ---- 本机 ---- */}
      <section className="flex flex-col gap-3">
        <SettingsSectionLabel>{copy.deviceLabel}</SettingsSectionLabel>
        <div className="flex items-center gap-2">
          <input
            aria-label={copy.deviceLabel}
            className="h-8 min-w-0 flex-1 rounded-md border border-line bg-app px-2 text-ink text-ink"
            onChange={(event) => setNameDraft(event.target.value)}
            value={nameDraft}
          />
          <Button
            disabled={!device || nameDraft.trim() === "" || nameDraft === device.displayName}
            onClick={() => {
              void api.rename(nameDraft.trim()).then(() => {
                setDevice((current) =>
                  current ? { ...current, displayName: nameDraft.trim() } : current,
                );
              });
            }}
            size="sm"
            variant="secondary"
          >
            {copy.saveName}
          </Button>
        </div>
        <div className="flex items-center gap-3 text-ui-secondary text-ink-muted">
          <code className="font-mono text-ui-label">{device?.deviceId ?? "—"}</code>
          <span data-testid="p2p-device-status">
            {device?.port ? copy.listening(device.port) : copy.stopped}
          </span>
        </div>
      </section>

      {/* ---- 配对 ---- */}
      <section className="flex flex-col gap-3">
        <SettingsSectionLabel>{copy.pairingLabel}</SettingsSectionLabel>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              void api.generateCode().then(setCode).catch((error) => setNotice(String(error)));
            }}
            size="sm"
            variant="secondary"
          >
            {code && remaining === 0 ? copy.regenerateCode : copy.generateCode}
          </Button>
          {code && (
            <>
              <code
                className={cn(
                  "font-mono text-[20px] tracking-[0.24em] text-ink",
                  remaining === 0 && "text-ink-muted",
                )}
                data-testid="p2p-paibg-code-surface"
              >
                {code.code}
              </code>
              <span className="text-ui-secondary text-ink-muted">
                {remaining === 0 ? copy.codeExpired : copy.remaining(remaining)}
              </span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={copy.peerCode}
            className="h-8 w-32 rounded-md border border-line bg-app px-2 font-mono text-ink text-ink"
            onChange={(event) => setPeerCode(event.target.value)}
            placeholder={copy.peerCode}
            value={peerCode}
          />
          <input
            aria-label={copy.peerAddr}
            className="h-8 w-48 rounded-md border border-line bg-app px-2 font-mono text-ink text-ink"
            onChange={(event) => setPeerAddr(event.target.value)}
            placeholder={copy.peerAddr}
            value={peerAddr}
          />
          <Button
            disabled={peerCode.trim() === "" || peerAddr.trim() === ""}
            onClick={() => {
              void api
                .connect(peerCode.trim(), peerAddr.trim())
                .then(async () => {
                  setPeerCode("");
                  setPeerAddr("");
                  await refreshPeers();
                })
                .catch((error) => setNotice(String(error)));
            }}
            size="sm"
            variant="secondary"
          >
            {copy.connect}
          </Button>
        </div>
      </section>

      {/* ---- 节点 ---- */}
      <section className="flex flex-col gap-3">
        <SettingsSectionLabel>{copy.peersLabel}</SettingsSectionLabel>
        {peers.length === 0 ? (
          <p className="m-0 text-ink text-ink-muted">{copy.empty}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {peers.map((peer) => {
              const record = latestForPeer(liveRecords, peer.deviceId);
              const statusLine = record ? dispatchStatusLine(copy, record) : null;
              return (
                <li className="flex flex-col gap-2" key={peer.deviceId}>
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 rounded-full",
                        peer.status === "online" ? "bg-success" : "bg-line",
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate text-ink text-ink">
                      {peer.displayName}
                    </span>
                    <span className="text-ui-secondary text-ink-muted">
                      {peer.lastSeenAt ?? "—"}
                    </span>
                    <Button
                      aria-disabled={!canDispatch(peer)}
                      disabled={!canDispatch(peer)}
                      onClick={() => {
                        setComposerFor(peer.deviceId);
                        setTaskDraft("");
                      }}
                      size="sm"
                      title={!canDispatch(peer) ? copy.offlineHint : undefined}
                      variant="ghost"
                    >
                      {copy.dispatch}
                    </Button>
                    <Button
                      onClick={() => {
                        void api
                          .disconnect(peer.deviceId)
                          .then(refreshPeers)
                          .catch((error) => setNotice(String(error)));
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      {copy.disconnect}
                    </Button>
                  </div>

                  {record && (
                    <div className="flex flex-col gap-1" data-testid="p2p-dispatch-row">
                      <div
                        className="h-1 w-full overflow-hidden rounded-full bg-line"
                        role="progressbar"
                        aria-valuenow={record.progressPct}
                      >
                        <div
                          className={cn(
                            "h-1 rounded-full bg-ink transition-[width]",
                            progressWidthClass(record.progressPct),
                          )}
                          data-progress={record.progressPct}
                        />
                      </div>
                      {statusLine && (
                        <p className="m-0 text-ui-secondary text-ink-muted">{statusLine}</p>
                      )}
                      {record.result !== null && (
                        <div className="flex flex-col gap-1">
                          <SettingsSectionLabel>{copy.resultLabel}</SettingsSectionLabel>
                          <pre className="m-0 max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-app p-2 font-mono text-ui-label text-ink">
                            {record.result}
                          </pre>
                          {record.truncated && (
                            <p className="m-0 text-ui-secondary text-ink-muted">
                              {copy.truncated}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {notice && (
        <p className="m-0 text-ui-secondary text-ink-muted" data-testid="p2p-notice">
          {notice}
        </p>
      )}

      {/* ---- 派活对话框 ---- */}
      <Dialog.Root
        onOpenChange={(open) => {
          if (!open) setComposerFor(null);
        }}
        open={composerFor !== null}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-1/2 z-50 w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-app p-4"
          >
            <Dialog.Title className="m-0 text-ink font-semibold text-ink">
              {copy.dispatch}
            </Dialog.Title>
            <textarea
              aria-label={copy.taskLabel}
              className="mt-3 h-28 w-full resize-none rounded-md border border-line bg-app p-2 text-ink text-ink"
              onChange={(event) => setTaskDraft(event.target.value)}
              value={taskDraft}
            />
            <div className="mt-3 flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button size="sm" variant="secondary">
                  {copy.cancel}
                </Button>
              </Dialog.Close>
              <Button
                disabled={taskDraft.trim() === ""}
                onClick={() => {
                  const target = composerFor;
                  if (!target) return;
                  setComposerFor(null);
                  void api
                    .dispatch(target, taskDraft.trim())
                    .catch((error) => setNotice(String(error)));
                }}
                size="sm"
                variant="primary"
              >
                {copy.send}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function latestForPeer(
  records: readonly P2PDispatchView[],
  deviceId: string,
): P2PDispatchView | undefined {
  return records.find((record) => record.deviceId === deviceId);
}

/**
 * The commands of TASK-017 plus the two of TASK-018. Registration in
 * `core/src/lib.rs` is the host's job (that file is outside this card); until
 * then every call rejects and the panel shows the message instead of a
 * pretend success.
 */
function defaultClient(): P2PClient {
  return {
    async device() {
      const start = await import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke<{ port: number; deviceId: string; displayName: string }>("p2p_start"),
      );
      return { deviceId: start.deviceId, displayName: start.displayName, port: start.port };
    },
    async peers() {
      const { invoke } = await import("@tauri-apps/api/core");
      const listed = await invoke<{ peers: P2PPeerView[] }>("p2p_list_peers");
      return listed.peers;
    },
    async generateCode() {
      const { invoke } = await import("@tauri-apps/api/core");
      const view = await invoke<{ code: string; ttlSeconds: number }>(
        "p2p_make_pairing_code",
      );
      return { code: view.code, ttlSeconds: view.ttlSeconds };
    },
    async connect(code, addr) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("p2p_join", { args: { code, addr } });
    },
    async disconnect(deviceId) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("p2p_forget", { args: { deviceId } });
    },
    async rename(displayName) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("p2p_rename", { args: { displayName } });
    },
    async dispatch(deviceId, task) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("p2p_dispatch", { args: { deviceId, task } });
    },
    async cancel(dispatchId) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("p2p_dispatch_cancel", { args: { dispatchId } });
    },
    async onEvent(handler) {
      const { listen } = await import("@tauri-apps/api/event");
      const stops = await Promise.all(
        ["p2p_dispatch_progress", "p2p_dispatch_result"].map((event) =>
          listen<P2PDispatchView>(event, (payload) => handler(payload.payload)),
        ),
      );
      return () => stops.forEach((stop) => stop());
    },
  };
}

let sharedClient: P2PClient | null = null;

/** One client for the whole app: the panel remounts as the user moves
 * between settings sections, and a fresh object each time would tear down
 * and re-attach the `p2p_dispatch_*` listeners on every visit. */
function sharedDefaultClient(): P2PClient {
  sharedClient ??= defaultClient();
  return sharedClient;
}
