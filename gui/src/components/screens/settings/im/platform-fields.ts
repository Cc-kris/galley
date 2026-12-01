import { invoke as tauriInvoke } from "@tauri-apps/api/core";

/**
 * The QQ / DingTalk / WeCom cards differ only in which fields they ask for,
 * so the whole contract lives here as plain functions: field order, the
 * "is anything missing" check, the save payload, and the status the header
 * badge shows. The cards stay thin views, and the checks are testable
 * without a DOM (this repo's vitest runs in `node`).
 */

export type ChannelPlatform = "qq" | "dingtalk" | "wecom";

export type ChannelFieldKey = "appId" | "appSecret" | "token" | "aesKey";

/** What core reports about a stored config: the app id plus secret flags. */
export interface ChannelSavedState {
  appId: string;
  hasAppSecret: boolean;
  hasToken: boolean;
  hasAesKey: boolean;
}

export interface ChannelDraft {
  appId: string;
  appSecret: string;
  token: string;
  aesKey: string;
}

export const EMPTY_CHANNEL_DRAFT: ChannelDraft = {
  appId: "",
  appSecret: "",
  token: "",
  aesKey: "",
};

/** Core's `required` list per platform (platform_config.rs, CHANNEL_SPECS):
 * QQ's websocket transport only needs the app pair; the two callback-signed
 * platforms also insist on the token and AES key. */
const REQUIRED_FIELDS: Record<ChannelPlatform, ChannelFieldKey[]> = {
  qq: ["appId", "appSecret"],
  dingtalk: ["appId", "appSecret", "token", "aesKey"],
  wecom: ["appId", "appSecret", "token", "aesKey"],
};

/** Which fields the card renders, in order. */
export function channelFieldKeys(platform: ChannelPlatform): ChannelFieldKey[] {
  return REQUIRED_FIELDS[platform];
}

/** A secret the GUI never holds still counts as filled when core reports it
 * stored — that is what lets a saved card re-save without retyping. */
function fieldFilled(
  key: ChannelFieldKey,
  draft: ChannelDraft,
  saved: ChannelSavedState | null,
): boolean {
  if (draft[key].trim() !== "") return true;
  if (key === "appId") return (saved?.appId ?? "").trim() !== "";
  if (key === "appSecret") return saved?.hasAppSecret === true;
  if (key === "token") return saved?.hasToken === true;
  return saved?.hasAesKey === true;
}

/**
 * Fields still missing, in the order the card shows them. Empty means the
 * form is submittable — the one gate both 保存 and 测试连接 go through, so a
 * half-filled form never reaches core.
 */
export function missingChannelFields(
  platform: ChannelPlatform,
  draft: ChannelDraft,
  saved: ChannelSavedState | null,
): ChannelFieldKey[] {
  return channelFieldKeys(platform).filter(
    (key) => !fieldFilled(key, draft, saved),
  );
}

export interface ChannelSaveInput {
  appId: string;
  appSecret: string | null;
  token: string | null;
  aesKey: string | null;
}

/** Blank secrets travel as null: core reads null as "keep the stored one". */
export function channelSavePayload(
  platform: ChannelPlatform,
  draft: ChannelDraft,
  saved: ChannelSavedState | null,
): ChannelSaveInput {
  const appId = draft.appId.trim() || (saved?.appId ?? "").trim();
  const optional = (key: "appSecret" | "token" | "aesKey") =>
    channelFieldKeys(platform).includes(key) ? draft[key].trim() || null : null;
  return {
    appId,
    appSecret: optional("appSecret"),
    token: optional("token"),
    aesKey: optional("aesKey"),
  };
}

export type ChannelCardStatus =
  | "not_configured"
  | "configured"
  | "starting"
  | "running"
  | "failed";

/**
 * The badge in the card header. A running channel wins over a stale error
 * (core keeps `lastError` around after a successful restart), and a saved
 * but idle channel reads as `configured` rather than anything alarming.
 */
export function deriveChannelStatus(input: {
  saved: ChannelSavedState | null;
  enabled: boolean;
  state?: string | null;
  lastError?: string | null;
}): ChannelCardStatus {
  const configured =
    (input.saved?.appId ?? "").trim() !== "" && input.saved?.hasAppSecret === true;
  if (!configured) return "not_configured";
  const state = input.state ?? "";
  if (state === "running") return "running";
  if (state === "starting" || state === "waiting_scan" || state === "reconnecting") {
    return "starting";
  }
  if (input.lastError || state === "error" || state === "expired") return "failed";
  return "configured";
}

/** The status hint under the header, in the card's own words. */
export function channelStatusHintKey(
  status: ChannelCardStatus,
  enabled: boolean,
): ChannelCardStatusHintKey {
  if (status === "running") return "running";
  if (status === "starting") return "starting";
  if (status === "failed") return "failed";
  if (status === "configured") return enabled ? "paused" : "ready";
  return "notConfigured";
}

export type ChannelCardStatusHintKey =
  | "notConfigured"
  | "ready"
  | "paused"
  | "starting"
  | "running"
  | "failed";

export type ChannelTestVerdict = {
  ok: boolean;
  code: string | null;
  message: string;
  endpoint: string;
};

export type ChannelSaveResult =
  | { ok: true; config: ChannelSavedState & { platform: string } }
  | { ok: false; missing: ChannelFieldKey[] };

/** Anything `invoke`-shaped works, so tests pass a spy instead of Tauri. */
export type InvokeFn = (
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;

export interface ChannelConfigResponse extends ChannelSavedState {
  platform: string;
  mode: string;
  updatedAt: string | null;
}

/**
 * Save through core, but only once the form is complete: an incomplete form
 * returns the missing keys and never calls `invoke` (the card shows them
 * inline instead of letting core answer `IM_MISSING_FIELD`).
 */
export async function savePlatformChannel(
  platform: ChannelPlatform,
  draft: ChannelDraft,
  saved: ChannelSavedState | null,
  invokeFn: InvokeFn = (cmd, args) => tauriInvoke(cmd, args),
): Promise<ChannelSaveResult> {
  const missing = missingChannelFields(platform, draft, saved);
  if (missing.length > 0) return { ok: false, missing };
  const config = (await invokeFn("im_save_channel_config", {
    platform,
    input: channelSavePayload(platform, draft, saved),
  })) as ChannelConfigResponse;
  return { ok: true, config };
}

/** "Test connection" asks core to mint a token with the stored pair. */
export async function testPlatformConnection(
  platform: ChannelPlatform,
  invokeFn: InvokeFn = (cmd, args) => tauriInvoke(cmd, args),
): Promise<ChannelTestVerdict> {
  return (await invokeFn("im_test_connection", { platform })) as ChannelTestVerdict;
}

/** Enable / disable: core's supervisor start and stop for this platform. */
export async function setPlatformEnabled(
  platform: ChannelPlatform,
  enabled: boolean,
  invokeFn: InvokeFn = (cmd, args) => tauriInvoke(cmd, args),
): Promise<unknown> {
  return enabled
    ? invokeFn("start_im_supervisor", { platform, relogin: false })
    : invokeFn("stop_im_supervisor", { platform });
}

/** Read the stored config (called once when the card mounts). */
export async function loadPlatformChannel(
  platform: ChannelPlatform,
  invokeFn: InvokeFn = (cmd, args) => tauriInvoke(cmd, args),
): Promise<ChannelConfigResponse> {
  return (await invokeFn("im_channel_config", { platform })) as ChannelConfigResponse;
}
