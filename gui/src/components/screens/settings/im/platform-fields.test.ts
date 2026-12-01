import { describe, expect, it, vi } from "vitest";

import {
  EMPTY_CHANNEL_DRAFT,
  channelFieldKeys,
  channelSavePayload,
  channelStatusHintKey,
  deriveChannelStatus,
  missingChannelFields,
  savePlatformChannel,
  testPlatformConnection,
} from "./platform-fields";

const stored = {
  appId: "id-1",
  hasAppSecret: true,
  hasToken: true,
  hasAesKey: true,
};

describe("channel fields", () => {
  it("asks 2 / 4 / 4 fields in that order", () => {
    expect(channelFieldKeys("qq")).toEqual(["appId", "appSecret"]);
    expect(channelFieldKeys("dingtalk")).toHaveLength(4);
    expect(channelFieldKeys("wecom")).toEqual([
      "appId",
      "appSecret",
      "token",
      "aesKey",
    ]);
  });

  it("counts a stored secret as filled so a saved card can re-save", () => {
    expect(missingChannelFields("wecom", EMPTY_CHANNEL_DRAFT, stored)).toEqual([]);
    expect(missingChannelFields("wecom", EMPTY_CHANNEL_DRAFT, null)).toHaveLength(4);
  });

  it("names only the gaps, in card order", () => {
    const draft = { ...EMPTY_CHANNEL_DRAFT, appId: "id-1" };
    expect(missingChannelFields("dingtalk", draft, null)).toEqual([
      "appSecret",
      "token",
      "aesKey",
    ]);
  });

  it("sends a blank secret as null so core keeps the stored one", () => {
    expect(channelSavePayload("qq", EMPTY_CHANNEL_DRAFT, stored)).toEqual({
      appId: "id-1",
      appSecret: null,
      token: null,
      aesKey: null,
    });
    expect(
      channelSavePayload(
        "wecom",
        { ...EMPTY_CHANNEL_DRAFT, appId: "corp", appSecret: "s" },
        stored,
      ),
    ).toEqual({ appId: "corp", appSecret: "s", token: null, aesKey: null });
  });
});

describe("save gate", () => {
  it("never invokes core while a required field is empty", async () => {
    const invokeFn = vi.fn();
    const result = await savePlatformChannel(
      "wecom",
      { ...EMPTY_CHANNEL_DRAFT, appId: "corp" },
      null,
      invokeFn,
    );
    expect(result.ok).toBe(false);
    expect(invokeFn).toHaveBeenCalledTimes(0);
  });

  it("posts the trimmed payload once the form is complete", async () => {
    const invokeFn = vi.fn().mockResolvedValue({
      platform: "qq",
      appId: " id-1 ",
      hasAppSecret: true,
      hasToken: false,
      hasAesKey: false,
      mode: "websocket",
      updatedAt: null,
    });
    const result = await savePlatformChannel(
      "qq",
      { ...EMPTY_CHANNEL_DRAFT, appId: " id-1 ", appSecret: "secret" },
      null,
      invokeFn,
    );
    expect(result.ok).toBe(true);
    expect(invokeFn).toHaveBeenCalledWith("im_save_channel_config", {
      platform: "qq",
      input: { appId: "id-1", appSecret: "secret", token: null, aesKey: null },
    });
  });
});

describe("card status", () => {
  it("covers the four states a user can see", () => {
    expect(
      deriveChannelStatus({ saved: null, enabled: false, state: "stopped" }),
    ).toBe("not_configured");
    expect(
      deriveChannelStatus({ saved: stored, enabled: false, state: "stopped" }),
    ).toBe("configured");
    expect(
      deriveChannelStatus({ saved: stored, enabled: true, state: "starting" }),
    ).toBe("starting");
    expect(
      deriveChannelStatus({ saved: stored, enabled: true, state: "running" }),
    ).toBe("running");
  });

  it("treats a kept lastError as a failure unless the channel is running", () => {
    expect(
      deriveChannelStatus({
        saved: stored,
        enabled: true,
        state: "stopped",
        lastError: "boom",
      }),
    ).toBe("failed");
    expect(
      deriveChannelStatus({
        saved: stored,
        enabled: true,
        state: "running",
        lastError: "boom",
      }),
    ).toBe("running");
  });

  it("picks the hint line for each status", () => {
    expect(channelStatusHintKey("not_configured", false)).toBe("notConfigured");
    expect(channelStatusHintKey("configured", false)).toBe("ready");
    expect(channelStatusHintKey("configured", true)).toBe("paused");
    expect(channelStatusHintKey("running", true)).toBe("running");
    expect(channelStatusHintKey("failed", true)).toBe("failed");
  });
});

describe("test connection", () => {
  it("passes the verdict through without inventing a message", async () => {
    const invokeFn = vi.fn().mockResolvedValue({
      ok: false,
      code: "40013",
      message: "invalid corpid",
      endpoint: "https://qyapi.weixin.qq.com/cgi-bin/gettoken",
    });
    const verdict = await testPlatformConnection("wecom", invokeFn);
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toBe("invalid corpid");
    expect(invokeFn).toHaveBeenCalledWith("im_test_connection", {
      platform: "wecom",
    });
  });
});
