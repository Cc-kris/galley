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
