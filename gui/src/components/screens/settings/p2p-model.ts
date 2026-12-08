/**
 * TASK-018 model half — device-mesh types, the dispatch state machine, the
 * width buckets and the panel copy.
 *
 * These live apart from `P2PSection.tsx` so that file exports the component
 * and nothing else: a module that mixes components with other exports defeats
 * fast refresh, which `react-refresh/only-export-components` enforces at
 * `--max-warnings 0`.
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
  /** Epoch ms the code was issued. The countdown is derived from it, so the
   * panel never has to write state from an effect when a code arrives. */
  generatedAt: number;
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
export const COPY = {
  zh: {
    title: "设备互联",
    subtitle: "同一网络下的 Sirius 可以互相派活。",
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
    subtitle: "Sirius instances on the same network can dispatch tasks to each other.",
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
