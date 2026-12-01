/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, type ReactNode } from "react";

import { enCopy } from "@/i18n/locales/en";
import { zhCopy } from "@/i18n/locales/zh";
import type { AppCopy } from "@/i18n/types";
import type { ResolvedLanguage } from "@/lib/language";

export type { AppCopy } from "@/i18n/types";

const CopyContext = createContext<AppCopy>(zhCopy);

const LanguageContext = createContext<ResolvedLanguage>("zh-CN");

export function copyForLanguage(language: ResolvedLanguage): AppCopy {
  return language === "en-US" ? enCopy : zhCopy;
}

export function CopyProvider({
  language,
  children,
}: {
  language: ResolvedLanguage;
  children: ReactNode;
}) {
  return (
    <LanguageContext.Provider value={language}>
      <CopyContext.Provider value={copyForLanguage(language)}>
        {children}
      </CopyContext.Provider>
    </LanguageContext.Provider>
  );
}

/** Resolved UI language for the current subtree. Provided alongside
 * copy by `CopyProvider`. Used by surfaces that need the language
 * itself (not just translated copy), e.g. the epigraph resolver. */
export function useLanguage(): ResolvedLanguage {
  return useContext(LanguageContext);
}

export function useCopy(): AppCopy {
  return useContext(CopyContext);
}

/**
 * Copy for the mode parameter row (`ComposerModeEyebrow`) and the mode run
 * markers (`ModeRunMarkers`) — v1.4 TASK-015.
 *
 * These strings live here rather than in `i18n/locales/*` because the task
 * card freezes the locale files for this change; the mode *names* still come
 * from `copy.composer.mode*Name` (TASK-013 wording) so both surfaces say
 * exactly the same thing.
 */
export interface ModeUiCopy {
  /** Goal budget: no ceiling selected (the wheel's "no ceiling" row). */
  noLimit: string;
  /** Hive remote select: run on this machine. */
  local: string;
  /** Hive remote select: label. */
  remote: string;
  /** Hive worker-count field label. */
  workers: string;
  /** Morphling target placeholder. */
  urlOrSkill: string;
  /** Autopilot seed placeholder. */
  optional: string;
  /** Conductor task-name placeholder. */
  taskName: string;
  /** Conductor script field label. */
  script: string;
  /** Run marker: still working. */
  running: string;
  /** Run marker: stopped by the user. */
  stopped: string;
  /** Run marker: finished. */
  done: string;
  /** Run marker: stop button. */
  stop: string;
  /** Stop request timed out (toast). */
  stopTimeout: string;
  /** Shown on a disabled stop button when the stop capability is missing. */
  stopUnavailable: string;
  /** Number field out of range — shown for 1.5s next to the control. */
  rangeHint: (min: number, max: number) => string;
  /** Collapsed run markers: reveal older runs. */
  historyMore: (count: number) => string;
  /** Expanded run markers: collapse back. */
  historyLess: string;
}

const MODE_UI_ZH: ModeUiCopy = {
  noLimit: "不限",
  local: "本机",
  remote: "远端",
  workers: "worker 数",
  urlOrSkill: "URL 或技能名",
  optional: "可选",
  taskName: "任务名",
  script: "剧本",
  running: "运行中",
  stopped: "已停止",
  done: "已完成",
  stop: "停止",
  stopTimeout: "停止请求超时，稍后重试。",
  stopUnavailable: "停止能力未就绪",
  rangeHint: (min, max) => `范围 ${min}~${max}`,
  historyMore: (count) => `展开更早的 ${count} 条`,
  historyLess: "收起",
};

const MODE_UI_EN: ModeUiCopy = {
  noLimit: "No limit",
  local: "Local",
  remote: "Remote",
  workers: "Workers",
  urlOrSkill: "URL or skill",
  optional: "Optional",
  taskName: "Task name",
  script: "Script",
  running: "Running",
  stopped: "Stopped",
  done: "Done",
  stop: "Stop",
  stopTimeout: "Stop request timed out. Please retry.",
  stopUnavailable: "Stop unavailable",
  rangeHint: (min, max) => `Range ${min}~${max}`,
  historyMore: (count) => `Show ${count} earlier`,
  historyLess: "Collapse",
};

export function modeUiForLanguage(language: ResolvedLanguage): ModeUiCopy {
  return language === "en-US" ? MODE_UI_EN : MODE_UI_ZH;
}

/** Mode-row / run-marker copy for the current subtree. */
export function useModeUiCopy(): ModeUiCopy {
  return modeUiForLanguage(useLanguage());
}

/**
 * Copy for the QQ / DingTalk / WeCom channel cards — v1.4 TASK-020.
 *
 * Same reason as `ModeUiCopy`: the task card freezes `i18n/locales/*`, so
 * these strings live here. The three platforms differ only in names, docs
 * links and which secrets they ask for.
 */
export interface ImPlatformUiCopy {
  qqTitle: string;
  dingtalkTitle: string;
  wecomTitle: string;
  /** Status badge, keyed by the card's derived status. */
  statusNotConfigured: string;
  statusConfigured: string;
  statusStarting: string;
  statusRunning: string;
  statusFailed: string;
  /** Header hint under the badge. */
  hintNotConfigured: string;
  hintReady: string;
  hintPaused: string;
  hintStarting: string;
  hintRunning: string;
  hintFailed: string;
  fieldAppId: string;
  fieldAppSecret: string;
  fieldToken: string;
  fieldAesKey: string;
  labelQqAppId: string;
  labelQqAppSecret: string;
  labelDingtalkAppId: string;
  labelDingtalkAppSecret: string;
  labelDingtalkToken: string;
  labelDingtalkAesKey: string;
  labelWecomAppId: string;
  labelWecomAppSecret: string;
  labelWecomToken: string;
  labelWecomAesKey: string;
  secretSavedPlaceholder: string;
  save: string;
  saving: string;
  testConnection: string;
  testing: string;
  enabled: string;
  enableAria: string;
  testOk: string;
  testFailed: (message: string) => string;
  missingFields: (fields: string) => string;
  errorTitle: string;
  errorHint: string;
  retry: string;
  howToTitle: string;
  qqSetupSteps: string[];
  dingtalkSetupSteps: string[];
  wecomSetupSteps: string[];
  docsQq: string;
  docsDingtalk: string;
  docsWecom: string;
}

const PLATFORM_UI_ZH: ImPlatformUiCopy = {
  qqTitle: "QQ 机器人",
  dingtalkTitle: "钉钉机器人",
  wecomTitle: "企业微信机器人",
  statusNotConfigured: "未配置",
  statusConfigured: "已保存",
  statusStarting: "启动中",
  statusRunning: "运行中",
  statusFailed: "连接失败",
  hintNotConfigured: "填入凭据并保存后即可启用。",
  hintReady: "凭据已保存，打开开关即开始接收消息。",
  hintPaused: "已停用，打开开关可重新接收消息。",
  hintStarting: "正在启动，请稍候。",
  hintRunning: "正在接收消息。",
  hintFailed: "启动失败，查看下方错误后重试。",
  fieldAppId: "App ID",
  fieldAppSecret: "App Secret",
  fieldToken: "Token",
  fieldAesKey: "EncodingAESKey",
  labelQqAppId: "Bot AppID",
  labelQqAppSecret: "Bot Secret",
  labelDingtalkAppId: "AppKey（Client ID）",
  labelDingtalkAppSecret: "AppSecret（Client Secret）",
  labelDingtalkToken: "机器人 Token",
  labelDingtalkAesKey: "机器人 EncodingAESKey",
  labelWecomAppId: "企业 ID（CorpID）",
  labelWecomAppSecret: "应用 Secret",
  labelWecomToken: "接收消息 Token",
  labelWecomAesKey: "接收消息 EncodingAESKey",
  secretSavedPlaceholder: "已保存，留空则保持不变",
  save: "保存",
  saving: "保存中…",
  testConnection: "测试连接",
  testing: "测试中…",
  enabled: "启用",
  enableAria: "启用该渠道",
  testOk: "连接正常",
  testFailed: (message) => `连接失败：${message}`,
  missingFields: (fields) => `请先填写：${fields}`,
  errorTitle: "启动失败",
  errorHint: "凭据填错、回调地址未配置或平台侧未启用机器人，都会导致启动失败。改正后重新打开开关即可。",
  retry: "重试",
  howToTitle: "如何获取凭据",
  qqSetupSteps: [
    "打开 QQ 开放平台，进入「机器人」创建应用。",
    "在「开发设置」复制 AppID 与 AppSecret。",
    "保存后打开开关，机器人以 WebSocket 长连接上线。",
  ],
  dingtalkSetupSteps: [
    "在钉钉开放平台创建企业内部应用，添加机器人能力。",
    "复制 AppKey / AppSecret，并在机器人设置里取 Token 与 EncodingAESKey。",
    "保存后打开开关，凭据正确即上线。",
  ],
  wecomSetupSteps: [
    "在企业微信管理后台创建自建应用，记录企业 ID 与应用的 Secret。",
    "在应用的「接收消息」里随机生成 Token 与 EncodingAESKey。",
    "保存后打开开关，凭据正确即上线。",
  ],
  docsQq: "QQ 开放平台",
  docsDingtalk: "钉钉开放平台",
  docsWecom: "企业微信管理后台",
};

const PLATFORM_UI_EN: ImPlatformUiCopy = {
  qqTitle: "QQ bot",
  dingtalkTitle: "DingTalk bot",
  wecomTitle: "WeCom bot",
  statusNotConfigured: "Not configured",
  statusConfigured: "Saved",
  statusStarting: "Starting",
  statusRunning: "Running",
  statusFailed: "Failed",
  hintNotConfigured: "Fill in the credentials and save to enable this channel.",
  hintReady: "Credentials saved. Turn the switch on to start receiving messages.",
  hintPaused: "Disabled. Turn the switch on to receive messages again.",
  hintStarting: "Starting — this takes a moment.",
  hintRunning: "Receiving messages.",
  hintFailed: "Start failed. Check the error below, then retry.",
  fieldAppId: "App ID",
  fieldAppSecret: "App Secret",
  fieldToken: "Token",
  fieldAesKey: "EncodingAESKey",
  labelQqAppId: "Bot AppID",
  labelQqAppSecret: "Bot Secret",
  labelDingtalkAppId: "AppKey (Client ID)",
  labelDingtalkAppSecret: "AppSecret (Client Secret)",
  labelDingtalkToken: "Robot token",
  labelDingtalkAesKey: "Robot EncodingAESKey",
  labelWecomAppId: "Corp ID",
  labelWecomAppSecret: "App secret",
  labelWecomToken: "Receiving token",
  labelWecomAesKey: "Receiving EncodingAESKey",
  secretSavedPlaceholder: "Saved — leave blank to keep",
  save: "Save",
  saving: "Saving…",
  testConnection: "Test connection",
  testing: "Testing…",
  enabled: "Enabled",
  enableAria: "Enable this channel",
  testOk: "Connection OK",
  testFailed: (message) => `Connection failed: ${message}`,
  missingFields: (fields) => `Fill in first: ${fields}`,
  errorTitle: "Start failed",
  errorHint:
    "A wrong credential, a missing callback URL, or a bot that is not enabled on the platform side all fail the same way. Fix it and flip the switch again.",
  retry: "Retry",
  howToTitle: "Where to get the credentials",
  qqSetupSteps: [
    "Open the QQ Open Platform and create a bot app.",
    "Copy the AppID and AppSecret from the app's development settings.",
    "Save, then turn the switch on — the bot comes online over WebSocket.",
  ],
  dingtalkSetupSteps: [
    "Create an internal app on the DingTalk Open Platform and add the robot capability.",
    "Copy the AppKey / AppSecret, then take the Token and EncodingAESKey from the robot settings.",
    "Save, then turn the switch on.",
  ],
  wecomSetupSteps: [
    "Create a self-built app in the WeCom admin console; note the Corp ID and app secret.",
    "Generate a Token and EncodingAESKey under the app's message receiving settings.",
    "Save, then turn the switch on.",
  ],
  docsQq: "QQ Open Platform",
  docsDingtalk: "DingTalk Open Platform",
  docsWecom: "WeCom admin console",
};

export function platformUiForLanguage(language: ResolvedLanguage): ImPlatformUiCopy {
  return language === "en-US" ? PLATFORM_UI_EN : PLATFORM_UI_ZH;
}

/** QQ / DingTalk / WeCom card copy for the current subtree. */
export function useImPlatformUiCopy(): ImPlatformUiCopy {
  return platformUiForLanguage(useLanguage());
}

/**
 * Copy for the desktop-pet settings section — v1.4 TASK-021.
 *
 * Same reasoning as the IM platform copy above: the task card allows
 * touching this file but freezes `i18n/locales/*`, so the strings live
 * here next to the surfaces that read them.
 */
export interface PetUiCopy {
  tabLabel: string;
  title: string;
  subtitle: string;
  enabledTitle: string;
  enabledDescription: string;
  appearanceAria: string;
  sizeLabel: string;
  sizeSmall: string;
  sizeMedium: string;
  sizeLarge: string;
  anchorLabel: string;
  anchorBottomRight: string;
  anchorBottomLeft: string;
  anchorFollowCursor: string;
  inChatTitle: string;
  inChatDescription: string;
  skinLabel: string;
  skinDefault: string;
  skinRetro: string;
  footnote: string;
  notReady: string;
}

const PET_UI_ZH: PetUiCopy = {
  tabLabel: "桌面宠物",
  title: "桌面宠物",
  subtitle: "让一个小家伙待在桌面上，随时看得见你在忙什么。",
  enabledTitle: "显示桌面宠物",
  enabledDescription: "关闭后不加载宠物窗口，也不出现在会话里。",
  appearanceAria: "外观设置",
  sizeLabel: "体型",
  sizeSmall: "小",
  sizeMedium: "中",
  sizeLarge: "大",
  anchorLabel: "显示位置",
  anchorBottomRight: "右下",
  anchorBottomLeft: "左下",
  anchorFollowCursor: "跟随鼠标",
  inChatTitle: "在会话里出现",
  inChatDescription: "关闭则宠物只在桌面，不进会话。",
  skinLabel: "皮肤",
  skinDefault: "默认",
  skinRetro: "复古像素",
  footnote: "宠物能力来自原宠物脚本，本版本只做接线与开关。",
  notReady: "宠物进程未就绪，稍后重试。",
};

const PET_UI_EN: PetUiCopy = {
  tabLabel: "Desktop pet",
  title: "Desktop pet",
  subtitle: "A small companion on your desktop, so you can see what is running.",
  enabledTitle: "Show the desktop pet",
  enabledDescription:
    "Turned off, the pet leaves the desktop. The appearance settings below stay put and grey out until you turn it back on.",
  appearanceAria: "Appearance",
  sizeLabel: "Size",
  sizeSmall: "Small",
  sizeMedium: "Medium",
  sizeLarge: "Large",
  anchorLabel: "Position",
  anchorBottomRight: "Bottom right",
  anchorBottomLeft: "Bottom left",
  anchorFollowCursor: "Follow cursor",
  inChatTitle: "Show in conversations",
  inChatDescription: "The pet sits in the corner of the conversation pane, clear of the composer.",
  skinLabel: "Skin",
  skinDefault: "Default",
  skinRetro: "Retro pixel",
  footnote: "Appearance changes save immediately, whether or not the pet is shown.",
  notReady: "The pet process is not ready yet — try again in a moment.",
};

export function petUiForLanguage(language: ResolvedLanguage): PetUiCopy {
  return language === "en-US" ? PET_UI_EN : PET_UI_ZH;
}

/** Desktop-pet section copy for the current subtree. */
export function usePetUiCopy(): PetUiCopy {
  return petUiForLanguage(useLanguage());
}
