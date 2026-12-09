import { useMemo, useState } from "react";

import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";

import { ToastHost } from "@/components/error-card/ToastHost";
import { AppShell } from "@/components/layout/AppShell";
import { MainHeaderHost } from "@/components/layout/MainHeaderHost";
import { browserControlInviteVisible } from "@/components/layout/header/browser-control-indicator-status";
import { Sidebar } from "@/components/layout/Sidebar";
import { CommandPalette } from "@/components/overlay/CommandPalette";
import { ThemeProvider } from "@/components/theme/ThemeContext";
import { BrowserControlAttentionSurface } from "@/components/screens/BrowserControlAttentionBanner";
import { EmptyState } from "@/components/screens/EmptyState";
import { RIGHT_RAIL_MIN_WINDOW } from "@/components/layout/RightRail";
import { MainView } from "@/components/screens/MainView";
import { ExportDialog } from "@/components/conversation/ExportDialog";
import { ModelPickerDialog } from "@/components/conversation/ModelPickerDialog";
import { UltraplanPanel } from "@/components/conversation/UltraplanPanel";
import { AgentBbsDialog } from "@/components/conversation/AgentBbsDialog";
import { LocalFileWorkspace } from "@/components/conversation/LocalFileWorkspace";
import { OnboardingScreen } from "@/components/screens/onboarding/OnboardingScreen";
import { SettingsHost } from "@/components/screens/settings/SettingsHost";
import type { SettingsTab } from "@/components/screens/settings/settings-types";
import { FirstCloseDialog } from "@/components/screens/FirstCloseDialog";
import { useFirstCloseRequest } from "@/hooks/useFirstCloseRequest";
import { resolveFirstClose } from "@/lib/db";
import { ArchivedDialog } from "@/components/screens/archived/ArchivedDialog";
import { EarlierDialog } from "@/components/screens/earlier/EarlierDialog";
import { CreateProjectDialog } from "@/components/screens/project/CreateProjectDialog";
import { ScheduledTasksDialog } from "@/components/screens/scheduled/ScheduledTasksDialog";
import {
  ConfirmDeleteProjectDialog,
  EditProjectDialog,
} from "@/components/screens/project/EditProjectDialog";
import { CopyProvider, copyForLanguage } from "@/lib/i18n";
import {
  dispatchLocalCommand,
  emptyExportRequest,
  hasExportableContent,
  resolveModelPick,
  runExportFlow,
  type ExportMeta,
  type ExportRequest,
} from "@/lib/slash-actions";
import { buildPlanRequestPrompt } from "@/lib/ultraplan";
import { useVolunteeredPlan } from "@/lib/use-volunteered-plan";
import { makeAppError } from "@/types/app-error";
import { useAppHydrationEffects } from "@/hooks/useAppHydrationEffects";
import { useBrowserControlLiveStatus } from "@/hooks/useBrowserControlLiveStatus";
import { useChannelsStatus } from "@/hooks/useChannelsStatus";
import { useExternalCoreEvents } from "@/hooks/useExternalCoreEvents";
import { useSessionQueueEvents } from "@/hooks/useSessionQueueEvents";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useGoalActions } from "@/hooks/useGoalActions";
import { useGoalEffects } from "@/hooks/useGoalEffects";
import { useImageBlockedToast } from "@/hooks/useImageBlockedToast";
import { useLLMDisplay } from "@/hooks/useLLMDisplay";
import { useMessageSend } from "@/hooks/useMessageSend";
import { useOnboardingFlow } from "@/hooks/useOnboardingFlow";
import { useProjectNavigation } from "@/hooks/useProjectNavigation";
import {
  useSchedulerActionCount,
  useScheduledFireFailedNotification,
} from "@/hooks/useSchedulerSignals";
import { useThemeEffects } from "@/hooks/useThemeEffects";
import {
  useActiveMessages,
  useActiveRuntime,
} from "@/hooks/useActiveSession";
import { resolveLanguagePreference } from "@/lib/language";
import {
  normalizeEffortOverride,
  resolveConfiguredEffort,
} from "@/lib/reasoning-effort";
import { backfillRecentSessions, groupSessions } from "@/lib/sessions";
import { archivableProjectSessions } from "@/lib/sidebar-timeline";
import type { EpigraphCondition } from "@/lib/epigraphs";
import { useBrowserControlStore } from "@/stores/browser-control";
import { useManagedModelsStore } from "@/stores/managed-models";
import { EMPTY_TURNS, useMessagesStore } from "@/stores/messages";
import { usePrefsStore } from "@/stores/prefs";
import { useRuntimeStore } from "@/stores/runtime";
import { useSessionsStore } from "@/stores/sessions";
import { useUiStore } from "@/stores/ui";
import { isOpenGoalStatus, type GoalBrief } from "@/types/goal";

/**
 * V0.1 Stage 2 #8 — App entry.
 *
 * State lives in the Zustand slices under `stores/`. App is now
 * mostly wiring: pull screen / conversation / runtime out of the stores,
 * feed them down to the four screens (Onboarding, Empty State, Main
 * View, plus the modal-y Settings + Command Palette + ToastHost),
 * route component callbacks back to store actions. Header and
 * Settings wiring self-subscribe in `MainHeaderHost` / `SettingsHost`;
 * the LLM projection and channel aggregates live in `useLLMDisplay` /
 * `useChannelsStatus`.
 */
function App() {
  const screen = useUiStore((s) => s.screen);
  const setScreen = useUiStore((s) => s.setScreen);

  const paletteOpen = useUiStore((s) => s.paletteOpen);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const requestLocate = useUiStore((s) => s.requestLocate);
  const requestReview = useUiStore((s) => s.requestReview);

  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const browserControlStatus = useBrowserControlStore((s) => s.status);
  const browserControlVerified = useBrowserControlStore((s) => s.verified);
  const browserControlVerificationHydrated = useBrowserControlStore(
    (s) => s.verificationHydrated,
  );

  // `sessions` carries only durable row state now; each sidebar row
  // derives its live status at read time via `useSessionStatusView`.
  // A plain selector with default strict-equality stays stable through
  // frequent non-sidebar updates like turn_progress streaming.
  const sessions = useSessionsStore((s) => s.sessions);
  const activeSessionId = useSessionsStore((s) => s.activeSessionId);
  const createSessionPersisted = useSessionsStore(
    (s) => s.createSessionPersisted,
  );
  // activateSession is the orchestrator — moved to sessionsStore in
  // B3 M5 so it sits next to active id ownership.
  const activateSession = useSessionsStore((s) => s.activateSession);
  const setActiveSession = useSessionsStore((s) => s.setActiveSession);
  const archiveSession = useSessionsStore((s) => s.archiveSession);
  const unarchiveSession = useSessionsStore((s) => s.unarchiveSession);
  const togglePinSession = useSessionsStore((s) => s.togglePinSession);
  const renameSession = useSessionsStore((s) => s.renameSession);
  const setSessionReasoningEffort = useSessionsStore(
    (s) => s.setSessionReasoningEffort,
  );
  const projects = useSessionsStore((s) => s.projects);
  const activeProjectFilter = useSessionsStore((s) => s.activeProjectFilter);
  const createProject = useSessionsStore((s) => s.createProject);
  const setActiveProjectFilter = useSessionsStore(
    (s) => s.setActiveProjectFilter,
  );
  const assignSessionToProject = useSessionsStore(
    (s) => s.assignSessionToProject,
  );
  const updateProject = useSessionsStore((s) => s.updateProject);
  const deleteProject = useSessionsStore((s) => s.deleteProject);
  const archiveSessionsBulk = useSessionsStore((s) => s.archiveSessionsBulk);
  const unarchiveSessionsBulk = useSessionsStore(
    (s) => s.unarchiveSessionsBulk,
  );
  const deleteSessionsPermanentlyBulk = useSessionsStore(
    (s) => s.deleteSessionsPermanentlyBulk,
  );
  const deleteSessionPermanently = useSessionsStore(
    (s) => s.deleteSessionPermanently,
  );
  const emptyArchive = useSessionsStore((s) => s.emptyArchive);
  const pendingReasoningEffort = useRuntimeStore(
    (s) => s.pendingReasoningEffort,
  );
  const selectLLMForNewSession = useRuntimeStore(
    (s) => s.selectLLMForNewSession,
  );
  const selectLLMForSession = useRuntimeStore((s) => s.selectLLMForSession);

  const conversationWidth = usePrefsStore((s) => s.conversationWidth);
  const conversationFontSize = usePrefsStore((s) => s.conversationFontSize);
  const languagePreference = usePrefsStore((s) => s.languagePreference);
  const setLanguagePreference = usePrefsStore((s) => s.setLanguagePreference);
  const themePreference = usePrefsStore((s) => s.themePreference);
  const setKeepInBackgroundOnClose = usePrefsStore(
    (s) => s.setKeepInBackgroundOnClose,
  );
  const autoPlanEnabled = usePrefsStore((s) => s.autoPlanEnabled);
  const petAttachedSessionId = useRuntimeStore((s) => s.petAttachedSessionId);

  const toasts = useUiStore((s) => s.toasts);
  const pushToast = useUiStore((s) => s.pushToast);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const [emptyComposerFocusTick, setEmptyComposerFocusTick] = useState(0);

  // ── TASK-012: local slash commands (/model, /export, /workspace) ──
  // These never reach the agent: the submit path intercepts them first.
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  // Remount keys: each open starts from the command's own selection
  // instead of the previous dialog state.
  const [modelPickerSeed, setModelPickerSeed] = useState(0);
  const [exportDialogSeed, setExportDialogSeed] = useState(0);
  const [exportRequest, setExportRequest] = useState<ExportRequest>(
    emptyExportRequest,
  );
  // Bumped to focus the right rail on the workspace tab.
  const [workspaceFocusTick, setWorkspaceFocusTick] = useState(0);

  const bridgeStatus = useActiveRuntime((r) => r.bridgeStatus, "idle");
  // Reasoning effort: the model's configured tier (and whether any
  // runner has reported it yet) is live runtime state; the override
  // itself is a persisted session field. The pill does NOT wait for the
  // report — `resolveConfiguredEffort` falls back to the managed model
  // configuration so a fresh session shows the right tier from t=0.
  const reportedReasoningEffort = useActiveRuntime(
    (r) => r.configuredReasoningEffort,
    null,
  );
  const reasoningEffortKnown = useActiveRuntime(
    (r) => r.reasoningEffortKnown,
    false,
  );
  const managedModels = useManagedModelsStore((s) => s.models);
  const sendIPCCommand = useRuntimeStore((s) => s.sendIPCCommand);
  const setGAConfig = usePrefsStore((s) => s.setGAConfig);
  const setActiveRuntimeKind = usePrefsStore((s) => s.setActiveRuntimeKind);
  const gaConfig = usePrefsStore((s) => s.gaConfig);
  const activeRuntimeKind = usePrefsStore((s) => s.activeRuntimeKind);
  const resolvedLanguage = useMemo(
    () => resolveLanguagePreference(languagePreference),
    [languagePreference],
  );
  const resolvedTheme = useThemeEffects({ themePreference });
  const firstClose = useFirstCloseRequest();
  const copy = useMemo(
    () => copyForLanguage(resolvedLanguage),
    [resolvedLanguage],
  );
  const { channelStatuses, channelsLoadError, restartChannels } =
    useChannelsStatus({
      enabled: activeRuntimeKind === "managed",
      copy,
      pushToast,
    });
  const {
    llms,
    llmDisplayName,
    llmConfigHint,
    hasConfiguredManagedModel,
    requiresManagedModelConfig,
    runtimeIndicator,
  } = useLLMDisplay({ screen, copy });
  // Generic entries (gear button, ⌘,, command palette) land on the
  // FIRST tab so the highlighted tab matches the list's visual order —
  // the old "runtime" default predated General growing into a real
  // tab and left generic opens highlighting mid-list. Purposeful
  // navigation still deep-links via an explicit tab argument.
  const openSettings = (tab: SettingsTab = "general") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };
  const openModelsForMissingConfig = () => openSettings("models");
  const { showImageBlockedToast, handleImageBlocked, handleTextDropBlocked } =
    useImageBlockedToast({
    copy,
    pushToast,
  });
  const openModelConfigFromSwitcher =
    activeRuntimeKind === "managed" ? () => openSettings("models") : undefined;
  const openLLMSwitcherFallback = () => {
    if (activeRuntimeKind === "managed") {
      openSettings("models");
      return;
    }
    setPaletteOpen(true);
  };

  // Per-session conversation reads — activeSessionId comes from
  // sessionsStore (declared above), used by every selector below to
  // index into messagesStore.byId. EMPTY_* singletons keep React 19
  // strict-mode getSnapshot stable across renders.
  const storeTurns = useActiveMessages((m) => m.turns, EMPTY_TURNS);
  const agentRunning = useActiveMessages((m) => m.agentRunning, false);
  const isStopping = useActiveMessages((m) => m.isStopping, false);
  const hasRunningSessions = useMessagesStore((s) =>
    Object.values(s.byId).some((messages) => messages.agentRunning),
  );
  const pendingAskUser = useActiveMessages((m) => m.pendingAskUser, null);

  useAppHydrationEffects();
  const { activeGoals, sessionGoals, setActiveGoals } = useGoalEffects({
    activeSessionId,
    copy,
    pushToast,
    screen,
  });
  useBrowserControlLiveStatus(activeRuntimeKind);
  useGlobalShortcuts({ setEmptyComposerFocusTick, setSettingsTab });
  useExternalCoreEvents();
  useSessionQueueEvents(activeSessionId ?? null);
  useScheduledFireFailedNotification();

  // Session creation is **lazy** — we no longer auto-create on
  // landing in the empty screen. Earlier versions did, which
  // accumulated piles of "新对话" rows every time the user opened
  // and closed the app without ever typing. The Composer's
  // onSubmit handles createSession + activate at the moment the
  // user actually has intent. Sidebar's "New Chat" button still
  // creates an explicit session immediately, because that click
  // *is* the intent.

  // Conversation source of truth: messagesStore turns, populated by
  // ipc-handlers as bridge events stream in. When no session is active,
  // MainView renders the empty state instead of <Conversation>, so this
  // reduces to EMPTY_TURNS without rendering.
  const turns = storeTurns;
  // Composer Stop-mode is driven by the real `agentRunning` store flag
  // (set when user submits, cleared on turn_end / error / run_complete).
  const isRunning = agentRunning;

  // Always show history in the sidebar (including on the empty
  // screen) so a user composing in "new chat" can still see and
  // switch back to a prior session. Empty selection is signalled
  // by activeSession being undefined, not by hiding the list.
  //
  // Archived sessions are filtered out here so both Sidebar and
  // CommandPalette pull from the same pre-filtered list. The rows
  // still live in SQLite — the Archived dialog (sidebar footer)
  // surfaces them for Restore / Delete / Empty all.
  const visibleSessions = useMemo(
    () => sessions.filter((s) => s.status !== "archived"),
    [sessions],
  );
  const archivedCount = sessions.length - visibleSessions.length;
  const scheduledActionCount = useSchedulerActionCount();
  // Epigraph condition = a read on the workspace pulse at the moment the
  // empty screen is entered. EmptyState snapshots this on mount, so it
  // frames arrival rather than mutating live (the live pulse is the
  // sidebar's job). silent = no sessions; working = something running;
  // quiet = inhabited but at rest.
  const epigraphCondition: EpigraphCondition =
    visibleSessions.length === 0
      ? "silent"
      : hasRunningSessions
        ? "working"
        : "quiet";
  const effectiveActiveId = screen === "main" ? activeSessionId : undefined;
  const activeSession = visibleSessions.find((s) => s.id === effectiveActiveId);
  // Map of session-id -> that session's OPEN goal, so the Sidebar can
  // show the goal state on the row (a goal-carrying session sits idle
  // between continuations, and indefinitely while parked).
  const sessionGoalStatus = useMemo(() => {
    const map = new Map<string, GoalBrief>();
    for (const goal of activeGoals) {
      if (isOpenGoalStatus(goal.status)) map.set(goal.sessionId, goal);
    }
    return map;
  }, [activeGoals]);
  // Effort pill state (conversation.md §4.4). The "model configuration
  // value" resolves without waiting for the bridge; the effective tier
  // is derived from the override + configured pair rather than the
  // runner's own effective report, so the chip moves on click instead
  // of waiting for `reasoning_effort_changed` to come back.
  const selectedModelKey =
    llms.find((llm) => llm.isCurrent)?.key ?? activeSession?.selectedLlmKey;
  const configuredReasoningEffort = resolveConfiguredEffort({
    known: reasoningEffortKnown,
    reported: reportedReasoningEffort,
    runtimeKind: activeRuntimeKind,
    selectedModelKey,
    managedModels,
  });
  // The pill is always there once a model is selected — no flicker in /
  // out. Without one (managed runtime before any model is configured)
  // there is nothing to set an effort for.
  const hasSelectedModel = llms.some((llm) => llm.isCurrent);
  const mainReasoningEffortState =
    activeSessionId && hasSelectedModel
      ? {
          override: activeSession?.reasoningEffort ?? null,
          configured: configuredReasoningEffort,
          effective:
            activeSession?.reasoningEffort ?? configuredReasoningEffort,
          onSelect: (value: string | null) =>
            setSessionReasoningEffort(activeSessionId, value),
        }
      : undefined;
  // EmptyState's effort pill configures the NEXT session, same
  // lifecycle as the LLM pre-pick (createSession
  // consumes and always clears it). Deviation is normalized here
  // because there is no session row yet for the store action to
  // normalize against.
  const emptyReasoningEffortState = hasSelectedModel
    ? {
        override: pendingReasoningEffort ?? null,
        configured: configuredReasoningEffort,
        effective: pendingReasoningEffort ?? configuredReasoningEffort,
        onSelect: (value: string | null) =>
          useRuntimeStore.setState({
            pendingReasoningEffort: normalizeEffortOverride(
              value,
              configuredReasoningEffort,
            ),
          }),
      }
    : undefined;
  // This session's OPEN goal, if any — the Composer's context badge and
  // the thread's parked tail both key off it.
  const activeSessionGoal = activeSession
    ? activeGoals.find(
        (goal) =>
          goal.sessionId === activeSession.id && isOpenGoalStatus(goal.status),
      )
    : undefined;
  // Gate for starting a NEW Goal: per-session now (PRD §6 裁决 3), and
  // only an OPEN goal occupies the slot. `activeGoals` also carries
  // terminal goals whose result hasn't been seen (they keep the pill's
  // "view result" entry alive) — one of those must not dead-button the
  // Composer.
  const goalSlotOccupied = Boolean(activeSessionGoal);
  const activeSessionBusy =
    screen === "main" && (isRunning || pendingAskUser !== null);
  const { sendUserMessage, submitFromEmpty, stopRun, runBrowserControlDemo } =
    useMessageSend({
      activeSession,
      requiresManagedModelConfig,
      copy,
      showImageBlockedToast,
      openModelsForMissingConfig,
    });
  const {
    activeProject,
    assignSessionToProjectWithToast,
    createProjectOpen,
    createProjectSessionId,
    deletingProject,
    editingProject,
    expandedProjectIds,
    openCreateProjectForSession,
    openProjectInSidebar,
    projectReveal,
    setCreateProjectOpen,
    setDeletingProjectId,
    setEditingProjectId,
    startProjectConversation,
    toggleProjectExpanded,
  } = useProjectNavigation({
    activeProjectFilter,
    activeSessionBusy,
    assignSessionToProject,
    copy,
    projects,
    pushToast,
    setActiveProjectFilter,
    setActiveSession,
    setEmptyComposerFocusTick,
    setScreen,
    visibleSessions,
  });
  const {
    startGoalFromComposer,
    openGoal,
    stopGoalFromTopbar,
    extendGoalFromTopbar,
  } = useGoalActions({
    activeGoals,
    activeSession,
    activeProjectFilter,
    requiresManagedModelConfig,
    copy,
    createSessionPersisted,
    setScreen,
    setActiveProjectFilter,
    activateSession,
    setActiveGoals,
    pushToast,
    openModelsForMissingConfig,
  });

  // Archived dialog open state — local UI state, no need to live in
  // the global store. Persisting across reloads would be confusing
  // (user expects modals to be closed on app re-open).
  const [archivedOpen, setArchivedOpen] = useState(false);
  // ScheduledTasksDialog: management surface for scheduled tasks,
  // opened from the sidebar 定时 icon. The sessions the
  // tasks produce live in the normal timeline.
  const [scheduledOpen, setScheduledOpen] = useState(false);
  const [scheduledCreate, setScheduledCreate] = useState(false);
  const [ultraplanOpen, setUltraplanOpen] = useState(false);
  const [ultraplanGoal, setUltraplanGoal] = useState("");
  /** Armed by a bare `/ultraplan` or "进入计划模式": the next message the
   *  user sends becomes the planning request instead of a normal turn. */
  const [ultraplanArmed, setUltraplanArmed] = useState(false);
  /** Transcript index where the plan request was appended. The panel only
   *  reads replies at or after it, so an old bullet list in history can
   *  never be mistaken for the plan this request produced. */
  const [ultraplanRequestIndex, setUltraplanRequestIndex] = useState(0);
  const [ultraplanSeed, setUltraplanSeed] = useState(0);
  const [agentBbsOpen, setAgentBbsOpen] = useState(false);
  // EarlierDialog: opens when the user clicks the collapsed
  // "Earlier (N)" row in the sidebar. Same local-state rationale as
  // archivedOpen.
  const [earlierOpen, setEarlierOpen] = useState(false);
  // Uses the same grouping+backfill as the sidebar timeline so the
  // dialog holds exactly what the "更早 N" row counts — sessions
  // promoted into 最近 by backfillRecentSessions are excluded here too.
  const earlierSessions = useMemo(
    () => backfillRecentSessions(groupSessions(visibleSessions)).earlier,
    [visibleSessions],
  );
  // What the delete-project dialog's 「同时归档」 would archive — the
  // same set as the project group's 归档全部对话.
  const deletingProjectSessions = useMemo(
    () =>
      deletingProject
        ? archivableProjectSessions(visibleSessions, deletingProject.id)
        : [],
    [deletingProject, visibleSessions],
  );
  // Settings-driven Onboarding re-entry (Re-run Health Check / Setup
  // Assistant) + the return flows out of the takeover. State + logic
  // live in the hook; both Settings and OnboardingScreen consume it.
  const onboarding = useOnboardingFlow({
    screen,
    setScreen,
    setSettingsOpen,
    setEmptyComposerFocusTick,
    gaConfig,
    setGAConfig,
    activeRuntimeKind,
    setActiveRuntimeKind,
  });

  const showBrowserControlAttention =
    activeRuntimeKind === "managed" &&
    browserControlInviteVisible({
      status: browserControlStatus,
      verified: browserControlVerified,
      verificationHydrated: browserControlVerificationHydrated,
    });

  // Open a session from anywhere: activate (re-spawns the bridge if this
  // session has been idle / closed / errored) and switch to main. Other
  // sessions' bridges keep running in background.
  //
  // 打开会话清空项目上下文（2026-10-09）：所有打开会话的入口都走这里——
  // 侧栏行、⌘K 会话与消息搜索、「更早」对话框、定时任务对话框。项目
  // 上下文是一次性的，只由明确的「在项目里新建」设置（组行 +、组行菜单、
  // 空项目入口、建完项目），第一句话发出后就用完了；侧栏「新对话」永远是
  // 普通新对话。此前（06-18 起）上下文跟着打开的会话走、新对话落在项目
  // 里，那是为项目视图「连贯工作区」定的，10-08 项目视图删除后，离开
  // 项目要点新对话再点输入框下的 ×，逃生出口不再恒定。
  const openSession = (id: string) => {
    setActiveProjectFilter(undefined);
    // A plan card belongs to the conversation that produced it. Carrying
    // `ultraplanOpen` (and the request index into the old transcript) across
    // a session switch left the card showing — with a stale index that made
    // the panel scan the new session's history from 0 — in every conversation
    // the user opened afterward. Reset it on every entry.
    setUltraplanOpen(false);
    setUltraplanArmed(false);
    setUltraplanGoal("");
    setUltraplanRequestIndex(0);
    void activateSession(id);
    setScreen("main");
  };

  // A plan the model volunteered — it wrote the `ultraplan` fence instead of
  // executing blind. See lib/use-volunteered-plan for why the decision moved
  // from a regex over the user's sentence to the model itself.
  useVolunteeredPlan({
    turns,
    sessionId: activeSessionId ?? null,
    enabled: screen !== "onboarding" && autoPlanEnabled,
    shouldOpen: (goal) => !ultraplanOpen && !ultraplanArmed && goal !== ultraplanGoal,
    onPlan: (goal, index) => {
      setUltraplanGoal(goal);
      // The panel scans for the newest task list at or after this index, and
      // the plan itself sits at `index` — so the card derives from the reply
      // the model already wrote, instead of asking for the plan again.
      setUltraplanRequestIndex(index);
      setUltraplanSeed((seed) => seed + 1);
      setUltraplanOpen(true);
      // Same rule as the automatic path: a card nobody typed must say who
      // opened it, or the app looks like it wandered off on its own.
      pushToast(
        makeAppError({
          category: "business",
          severity: "info",
          title: copy.slash.autoPlanTitle,
          message: copy.slash.autoPlanMessage,
          hint: null,
          retryable: false,
          context: "autoPlan",
          traceback: null,
          autoDismissMs: 6000,
        }),
      );
    },
  });

  // Onboarding takeover: no AppShell, no overlays besides the dev
  // toggle.
  if (screen === "onboarding") {
    return (
      <OnboardingScreen
        resolvedLanguage={resolvedLanguage}
        resolvedTheme={resolvedTheme}
        mode={onboarding.mode}
        gaPath={gaConfig.gaPath}
        canContinueWithCurrentModel={
          activeRuntimeKind === "managed" && hasConfiguredManagedModel
        }
        languagePreference={languagePreference}
        onChangeLanguagePreference={(preference) => {
          void setLanguagePreference(preference);
        }}
        onComplete={onboarding.handleComplete}
        onManagedComplete={onboarding.handleManagedComplete}
        onCancel={onboarding.returnToSettings}
      />
    );
  }

  // ── TASK-012: /export writes the conversation to a file the user picks ──
  const runExport = async (request: ExportRequest) => {
    const sid = activeSessionId ?? activeSession?.id ?? null;
    if (!sid) return;
    const format = request.format ?? "markdown";
    const meta: ExportMeta = {
      sessionId: sid,
      title: activeSession?.title ?? sid,
      exportedAt: new Date().toISOString(),
      llmDisplayName,
    };
    const result = await runExportFlow({
      turns,
      meta,
      format,
      scope: request.scope,
      deps: {
        saveDialog: (options) => save(options),
        writeTextFile,
      },
    });
    if (result.kind === "cancelled") return;
    if (result.kind === "empty") {
      pushToast(
        makeAppError({
          category: "business",
          severity: "warning",
          title: copy.slash.exportDialogTitle,
          message: copy.slash.exportDialogEmpty,
          hint: null,
          retryable: false,
          context: "slashExport",
          traceback: null,
          autoDismissMs: 4000,
        }),
      );
      return;
    }
    if (result.kind === "write-denied") {
      // A folder we cannot write to is the common case (permissions,
      // a read-only volume). Say so instead of a raw fs error.
      pushToast(
        makeAppError({
          category: "business",
          severity: "error",
          title: copy.slash.exportDialogTitle,
          message: copy.slash.exportDialogNoPermission,
          hint: null,
          retryable: false,
          context: "slashExport",
          traceback: null,
          autoDismissMs: 5000,
        }),
      );
      return;
    }
    if (result.kind === "save-failed") {
      pushToast(
        makeAppError({
          category: "business",
          severity: "error",
          title: copy.slash.exportDialogTitle,
          message: copy.slash.exportDialogFailed.replace(
            "{message}",
            result.message,
          ),
          hint: null,
          retryable: false,
          context: "slashExport",
          traceback: null,
          autoDismissMs: 5000,
        }),
      );
      return;
    }
    pushToast(
      makeAppError({
        category: "business",
        severity: "info",
        title: copy.slash.exportDialogTitle,
        message: copy.slash.exportDialogDone.replace("{file}", result.fileName),
        hint: null,
        retryable: false,
        context: "slashExport",
        traceback: null,
        autoDismissMs: 3200,
      }),
    );
  };

  // ── TASK-012: intercept the three local slash commands before the
  // agent sees them. Anything else falls through to the normal send.
  // Local slash commands (/model, /export, /ultraplan, …) are answered by
  // the GUI, never sent to the agent. Both submit paths — an existing
  // conversation and the empty screen — funnel through here, so a mode
  // armed on the welcome screen behaves exactly like one armed inside a
  // session (before 2026-12-04 the empty path skipped this and every
  // ga-slash mode, plan included, went to the agent as literal text).
  const runLocalOrSend = (
    text: string,
    images: Parameters<typeof sendUserMessage>[1],
    send: (
      text: string,
      images: Parameters<typeof sendUserMessage>[1],
    ) => void,
  ) => {
    // A bare `/ultraplan` (or "进入计划模式") arms the mode; the user's next
    // message is then the planning request. Handled here rather than in
    // dispatchLocalCommand because only this level knows the transcript.
    if (ultraplanArmed) {
      const goal = text.trim();
      setUltraplanArmed(false);
      if (goal) {
        setUltraplanGoal(goal);
        setUltraplanRequestIndex(turns.length);
        setUltraplanSeed((seed) => seed + 1);
        setUltraplanOpen(true);
        send(buildPlanRequestPrompt(goal), images);
        return;
      }
    }
    // One place opens the plan card, whichever reason got us here: the user
    // asked for a plan, or Sirius judged the request too big to run blind.
    // `decidedByApp` only changes what we say about it.
    const openPlanCard = (goal: string, decidedByApp: boolean) => {
      const trimmed = goal.trim();
      if (!trimmed) return;
      setUltraplanGoal(trimmed);
      setUltraplanRequestIndex(turns.length);
      setUltraplanSeed((seed) => seed + 1);
      setUltraplanOpen(true);
      send(buildPlanRequestPrompt(trimmed), images);
      if (decidedByApp) {
        // The transcript is about to grow a planning turn the user never
        // typed. Name who did it and where to turn it off, otherwise the app
        // looks like it wandered off on its own.
        pushToast(
          makeAppError({
            category: "business",
            severity: "info",
            title: copy.slash.autoPlanTitle,
            message: copy.slash.autoPlanMessage,
            hint: null,
            retryable: false,
            context: "autoPlan",
            traceback: null,
            autoDismissMs: 6000,
          }),
        );
      }
    };

    const { outcome, sendText } = dispatchLocalCommand(text, {
      hasActiveSession: Boolean(activeSessionId),
      // The user can switch the judgement off in Settings › General; when
      // off, only an explicit request or `/plan` opens the plan card.
      autoPlanEnabled,
      openModelPicker: (name) => {
        // `/model gpt` picks that model right away; only an unknown or
        // missing name opens the picker.
        const hit = resolveModelPick(llms, name);
        if (hit) {
          selectSessionModel(hit.index);
          return;
        }
        setModelPickerSeed((seed) => seed + 1);
        setModelPickerOpen(true);
      },
      openExportDialog: (request) => {
        setExportRequest(request);
        setExportDialogSeed((seed) => seed + 1);
        setExportDialogOpen(true);
      },
      focusWorkspace: () => {
        const width = typeof window === "undefined" ? 1440 : window.innerWidth;
        if (width < RIGHT_RAIL_MIN_WINDOW) {
          pushToast(
            makeAppError({
              category: "business",
              severity: "warning",
              title: copy.slash.menuTitle,
              message: copy.slash.workspaceUnavailable,
              hint: null,
              retryable: false,
              context: "slashWorkspace",
              traceback: null,
              autoDismissMs: 4000,
            }),
          );
          return;
        }
        setWorkspaceFocusTick((tick) => tick + 1);
        pushToast(
          makeAppError({
            category: "business",
            severity: "info",
            title: copy.slash.menuTitle,
            message: copy.slash.workspaceFocused,
            hint: null,
            retryable: false,
            context: "slashWorkspace",
            traceback: null,
            autoDismissMs: 2400,
          }),
        );
      },
      hasExportableContent: hasExportableContent(turns),
      openScheduler: () => {
        setScheduledCreate(true);
        setScheduledOpen(true);
      },
      // Planning is a conversation turn, not a mode. Asking for a plan sends
      // the request into the session like any other message; the transcript
      // shows the reasoning, and UltraplanPanel only picks the task list out
      // of the reply once the model has produced one. `requestIndex` records
      // where in the transcript the request landed so an older bullet list
      // in history can never be mistaken for this plan.
      openUltraplan: (goal) => {
        openPlanCard(goal, false);
      },
      openAutoPlan: (goal) => {
        openPlanCard(goal, true);
      },
      armUltraplanMode: () => {
        setUltraplanArmed(true);
        setUltraplanOpen(false);
        // Without this the composer just looks idle after a bare `/plan`, and
        // the next message silently turns into a plan request. Say so.
        pushToast(
          makeAppError({
            category: "business",
            severity: "info",
            title: copy.slash.ultraplanTitle,
            message: copy.slash.ultraplanArmed,
            hint: null,
            retryable: false,
            context: "ultraplanArm",
            traceback: null,
            autoDismissMs: 4000,
          }),
        );
      },
      openAgentBbs: () => setAgentBbsOpen(true),
    });
    if (sendText !== null) {
      send(sendText, images);
    } else if (outcome.kind === "export-empty") {
      pushToast(
        makeAppError({
          category: "business",
          severity: "warning",
          title: copy.slash.exportDialogTitle,
          message: copy.slash.exportDialogEmpty,
          hint: null,
          retryable: false,
          context: "slashExport",
          traceback: null,
          autoDismissMs: 4000,
        }),
      );
    }
  };

  // Two send paths, one interceptor. The conversation composer sends
  // straight to the bridge; the empty screen must create the session
  // first. Both hand their text to runLocalOrSend, so a slash command the
  // GUI answers itself never reaches the agent from either side.
  const handleSubmit = (
    text: string,
    images: Parameters<typeof sendUserMessage>[1],
  ) => runLocalOrSend(text, images, sendUserMessage);

  const submitEmptyOrLocal = (
    text: string,
    images: Parameters<typeof sendUserMessage>[1],
  ) => runLocalOrSend(text, images, submitFromEmpty);

  // Picks a model for this session only: the store keeps the global
  // default untouched, the live bridge is told as a best-effort.
  const selectSessionModel = (index: number) => {
    if (!activeSessionId) return;
    const current = llms.find((option) => option.isCurrent)?.index;
    // Same model as now: close, no request.
    if (current === index) return;
    selectLLMForSession(activeSessionId, index);
    if (bridgeStatus === "connected" || bridgeStatus === "spawning") {
      void sendIPCCommand(activeSessionId, {
        kind: "set_llm",
        llmIndex: index,
      });
    }
  };

  // The plan card lives in each screen's own bottom stack, directly above
  // the composer — it is not a modal (see UltraplanPanel's header comment).
  // Built once here so both the empty screen and a live conversation get the
  // same instance; the `key` restarts it per opening so a previous plan is
  // never carried into the next one.
  const planPanel = ultraplanOpen ? (
    <UltraplanPanel
      key={ultraplanSeed}
      open={ultraplanOpen}
      onOpenChange={setUltraplanOpen}
      goal={ultraplanGoal}
      requestIndex={ultraplanRequestIndex}
      turns={turns}
      onExecute={(prompt) => {
        if (activeSessionId) sendUserMessage(prompt, []);
        else submitFromEmpty(prompt, []);
      }}
    />
  ) : null;

  return (
    <CopyProvider language={resolvedLanguage}>
      <AppShell
        sidebar={
          <Sidebar
            sessions={visibleSessions}
            activeId={effectiveActiveId}
            newChatActive={screen === "empty"}
            onNewChat={() => {
              // Lazy: New Chat just clears the active selection and
              // shows the empty composer. No session row is created
              // until the user actually submits — otherwise every
              // click on this button piles up another "新对话"
              // placeholder in the sidebar. submitOnEmpty does the
              // createSession + activateSession when the user
              // commits to a first message.
              //
              // 侧栏新对话永远是普通新对话，与 ⌘N 一样（2026-10-09，
              // 逃生出口只有一个去处）：清掉项目上下文。在项目里新建走
              // 组行 + 或组行菜单。
              setActiveProjectFilter(undefined);
              setActiveSession(undefined);
              setScreen("empty");
              setEmptyComposerFocusTick((tick) => tick + 1);
            }}
            // 打开会话清空项目上下文，所有打开会话的入口同一条规则（见
            // openSession）。
            onSelectSession={openSession}
            onArchiveSession={(id) => archiveSession(id)}
            onRenameSession={(id, newTitle) => renameSession(id, newTitle)}
            onTogglePinSession={(id) => togglePinSession(id)}
            onOpenArchived={() => setArchivedOpen(true)}
            onOpenEarlier={() => setEarlierOpen(true)}
            archivedCount={archivedCount}
            onSearch={() => setPaletteOpen(true)}
            onOpenScheduled={() => {
              setScheduledCreate(false);
              setScheduledOpen(true);
            }}
            scheduledActionCount={scheduledActionCount}
            projects={projects}
            expandedProjectIds={expandedProjectIds}
            projectReveal={projectReveal}
            onNewProject={() => setCreateProjectOpen(true)}
            onToggleProjectExpanded={toggleProjectExpanded}
            onStartProjectConversation={startProjectConversation}
            onAssignSessionToProject={assignSessionToProjectWithToast}
            onCreateProjectForSession={openCreateProjectForSession}
            onTogglePinProject={(id) => {
              const p = projects.find((x) => x.id === id);
              if (p) void updateProject(id, { pinned: !p.pinned });
            }}
            onEditProject={(id) => setEditingProjectId(id)}
            onDeleteProject={(id) => setDeletingProjectId(id)}
            onArchiveSessions={(ids) => archiveSessionsBulk(ids)}
            petAttachedSessionId={petAttachedSessionId}
            sessionGoalStatus={sessionGoalStatus}
          />
        }
        main={
          <ThemeProvider theme={resolvedTheme}>
            <LocalFileWorkspace
              sessionId={activeSessionId}
              fontSize={conversationFontSize}
              repositoryHint={
                screen === "empty"
                  ? (activeProject?.rootPath ?? undefined)
                  : (projects.find(
                      (project) => project.id === activeSession?.projectId,
                    )?.rootPath ?? undefined)
              }
              header={
                <MainHeaderHost
                  sessionTitle={activeSession?.title}
                  activeGoals={activeGoals}
                  channelStatuses={channelStatuses}
                  channelsLoadError={channelsLoadError}
                  onRestartChannels={() => {
                    void restartChannels();
                  }}
                  onOpenGoal={(goalId) => {
                    void openGoal(goalId);
                  }}
                  onStopGoal={(goalId) => {
                    void stopGoalFromTopbar(goalId);
                  }}
                  onExtendGoal={(goalId) => {
                    void extendGoalFromTopbar(goalId);
                  }}
                  runtimeIndicator={runtimeIndicator}
                  openSettings={openSettings}
                  onOpenSettings={() => openSettings()}
                  resolvedTheme={resolvedTheme}
                />
              }
            >
              <BrowserControlAttentionSurface
                show={showBrowserControlAttention}
                onOpen={() => openSettings("browser")}
              >
                {screen === "empty" ? (
                  <EmptyState
                    llmDisplayName={llmDisplayName}
                    conversationWidth={conversationWidth}
                    conversationFontSize={conversationFontSize}
                    projectName={activeProject?.name}
                    projectRootPath={activeProject?.rootPath ?? undefined}
                    onClearProjectContext={() =>
                      setActiveProjectFilter(undefined)
                    }
                    focusTick={emptyComposerFocusTick}
                    epigraphCondition={epigraphCondition}
                    llms={llms}
                    llmConfigHint={llmConfigHint}
                    onConfigureModels={openModelConfigFromSwitcher}
                    requiresModelConfig={requiresManagedModelConfig}
                    onSelectLLM={(idx) => {
                      // EmptyState always configures the *next* new
                      // session: stash pendingLLMIndex + flip the
                      // top-level llms projection so the Composer pill
                      // reflects the pick. activateSession consumes
                      // pendingLLMIndex when submitOnEmpty creates and
                      // spawns the fresh session.
                      selectLLMForNewSession(idx);
                    }}
                    onOpenLLMSwitcher={openLLMSwitcherFallback}
                    reasoningEffort={emptyReasoningEffortState}
                    onGoalSubmit={startGoalFromComposer}
                    hasActiveGoal={goalSlotOccupied}
                    // Optimistic: no bridge exists yet on the empty
                    // screen, so no runtime has reported its image
                    // capability. The runner reports on `ready`, and the
                    // MainView gate below takes over from there.
                    imagesEnabled
                    onImageBlocked={handleImageBlocked}
                    onTextDropBlocked={handleTextDropBlocked}
                    onSubmit={submitEmptyOrLocal}
                    planPanel={planPanel}
                  />
                ) : (
                  <MainView
                    key={activeSessionId}
                    turns={turns}
                    llmDisplayName={llmDisplayName}
                    llms={llms}
                    llmConfigHint={llmConfigHint}
                    onConfigureModels={openModelConfigFromSwitcher}
                    onOpenUsageBoard={() => openSettings("usage")}
                    requiresModelConfig={requiresManagedModelConfig}
                    onSelectLLM={(idx) => {
                      if (!activeSessionId) return;
                      // Flip local + persisted state immediately so the
                      // picker never depends on a bridge round-trip for
                      // visible feedback. The live bridge, when available,
                      // still receives set_llm and will confirm via
                      // llm_changed.
                      selectLLMForSession(activeSessionId, idx);
                      if (
                        bridgeStatus === "connected" ||
                        bridgeStatus === "spawning"
                      ) {
                        void sendIPCCommand(activeSessionId, {
                          kind: "set_llm",
                          llmIndex: idx,
                        });
                      }
                    }}
                    onOpenLLMSwitcher={openLLMSwitcherFallback}
                    reasoningEffort={mainReasoningEffortState}
                    goal={activeSessionGoal}
                    hasActiveGoal={goalSlotOccupied}
                    sessionGoals={sessionGoals}
                    onStopGoal={(goalId) => void stopGoalFromTopbar(goalId)}
                    onExtendGoal={(goalId) => void extendGoalFromTopbar(goalId)}
                    onGoalSubmit={startGoalFromComposer}
                    imagesEnabled={
                      activeSession?.gaRuntimeKind === "managed" ||
                      (activeSession?.imagesSupported ?? true)
                    }
                    onImageBlocked={handleImageBlocked}
                    onTextDropBlocked={handleTextDropBlocked}
                    onSubmit={handleSubmit}
                    workspaceFocusTick={workspaceFocusTick}
                    onStop={stopRun}
                    isRunning={isRunning}
                    isStopping={isStopping}
                    pendingAskUser={pendingAskUser}
                    conversationWidth={conversationWidth}
                    conversationFontSize={conversationFontSize}
                    activeSessionId={activeSessionId}
                    planPanel={planPanel}
                  />
                )}
              </BrowserControlAttentionSurface>
            </LocalFileWorkspace>
          </ThemeProvider>
        }
      />

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        sessions={visibleSessions}
        runtimeKind={activeRuntimeKind}
        llms={llms}
        onNewChat={() => {
          setActiveProjectFilter(undefined);
          setActiveSession(undefined);
          setScreen("empty");
          setEmptyComposerFocusTick((tick) => tick + 1);
        }}
        onNewProject={() => setCreateProjectOpen(true)}
        onOpenSession={openSession}
        onOpenMessage={(sessionId, messageId, query) => {
          // File the locate first: useStickyScroll's session-switch
          // snap reads it to stand down, then consumes it once the
          // restored turns are on screen.
          requestLocate(sessionId, messageId, query);
          openSession(sessionId);
        }}
        onSwitchLLM={(idx) => {
          // Route to the active session's bridge. The palette is a
          // global affordance but `set_llm` is per-bridge; the user
          // intuitively expects "the LLM I see in the Composer" to
          // be the one switched, which matches activeSessionId.
          if (!activeSessionId) {
            console.info("[palette] switch llm: no active session, idx=", idx);
            return;
          }
          selectLLMForSession(activeSessionId, idx);
          // Same relaxed gate as MainView's onSelectLLM — allow during
          // spawning so users don't get silent drops in the cold-start
          // window. set_llm remains best-effort if no live bridge appears.
          if (bridgeStatus === "connected" || bridgeStatus === "spawning") {
            void sendIPCCommand(activeSessionId, {
              kind: "set_llm",
              llmIndex: idx,
            });
          } else {
            console.info(
              "[palette] switch llm: bridge not ready, idx=",
              idx,
              "status=",
              bridgeStatus,
            );
          }
        }}
        // LocalFileWorkspace owns the review and listens on the UI
        // store; the palette renders outside its provider.
        onReviewChanges={requestReview}
        onOpenSettings={() => openSettings()}
        onSubmitFreeText={(text) => {
          console.info("[palette] free-text submit:", text);
          setScreen("main");
        }}
      />

      <ModelPickerDialog
        key={modelPickerSeed}
        open={modelPickerOpen}
        onOpenChange={setModelPickerOpen}
        options={llms}
        onSelect={(index) => selectSessionModel(index)}
        onOpenSettings={() => {
          setModelPickerOpen(false);
          openSettings();
        }}
      />
      <AgentBbsDialog open={agentBbsOpen} onOpenChange={setAgentBbsOpen} />
      <ExportDialog
        key={exportDialogSeed}
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        hasContent={hasExportableContent(turns)}
        initialRequest={exportRequest}
        onExport={(request) => void runExport(request)}
      />

      <SettingsHost
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        resolvedTheme={resolvedTheme}
        onReRunHealthCheck={onboarding.enterHealthCheckRevisit}
        onOpenSetupAssistant={onboarding.enterSetupAssistant}
        onRunBrowserControlDemo={() => {
          setSettingsOpen(false);
          void runBrowserControlDemo();
        }}
      />

      <ArchivedDialog
        open={archivedOpen}
        onOpenChange={setArchivedOpen}
        sessions={sessions}
        onRestore={(id) => unarchiveSession(id)}
        onDeletePermanently={(id) => deleteSessionPermanently(id)}
        onEmptyAll={() => emptyArchive()}
        onRestoreBulk={(ids) => unarchiveSessionsBulk(ids)}
        onDeletePermanentlyBulk={(ids) => deleteSessionsPermanentlyBulk(ids)}
      />

      <EarlierDialog
        open={earlierOpen}
        onOpenChange={setEarlierOpen}
        sessions={earlierSessions}
        onSelectSession={openSession}
        onArchiveSession={(id) => archiveSession(id)}
        onTogglePinSession={(id) => togglePinSession(id)}
        onArchiveSessionsBulk={(ids) => archiveSessionsBulk(ids)}
      />

      <ScheduledTasksDialog
        open={scheduledOpen}
        onOpenChange={setScheduledOpen}
        projects={projects}
        sessions={visibleSessions}
        llms={llms}
        onSelectSession={openSession}
        startInCreate={scheduledCreate}
      />

      <CreateProjectDialog
        open={createProjectOpen}
        onOpenChange={setCreateProjectOpen}
        runtimeKind={activeRuntimeKind}
        onCreate={async (input) => {
          // Create + open the new project's group in the sidebar's 项目
          // section (a new empty project is listed there while its
          // createdAt is in the window).
          //
          // From a session's 加入项目 → 新建项目…: move that session in
          // and stay put — the user is looking at it. Otherwise (masthead
          // icon, ⌘K) land on 「新对话 · 项目名」 with the composer
          // focused, as the group row's + does; with a run in flight
          // that only sets the context. 05-22's "creating a project does
          // not create a conversation" still holds: the empty screen
          // makes no session until the first message.
          const created = await createProject(input);
          openProjectInSidebar(created.id);
          if (createProjectSessionId) {
            assignSessionToProjectWithToast(
              createProjectSessionId,
              created.id,
              created.name,
            );
            return;
          }
          startProjectConversation(created.id);
        }}
      />

      <EditProjectDialog
        runtimeKind={activeRuntimeKind}
        project={editingProject}
        onClose={() => setEditingProjectId(null)}
        onSave={async (id, partial) => {
          await updateProject(id, partial);
        }}
        onRequestDelete={(p) => {
          // Hand off to ConfirmDeleteProjectDialog while keeping
          // the Edit dialog state — when the user cancels the
          // confirm, they're back in Edit naturally. On confirm,
          // both close together.
          setDeletingProjectId(p.id);
        }}
      />

      <ConfirmDeleteProjectDialog
        key={deletingProject?.id ?? "closed"}
        project={deletingProject}
        sessions={deletingProjectSessions}
        sessionGoalStatus={sessionGoalStatus}
        onCancel={() => setDeletingProjectId(null)}
        onConfirm={async (archiveSessions) => {
          if (!deletingProject) return;
          if (archiveSessions) {
            archiveSessionsBulk(deletingProjectSessions.map((s) => s.id));
          }
          await deleteProject(deletingProject.id);
          setDeletingProjectId(null);
          setEditingProjectId(null);
        }}
      />

      <ToastHost
        toasts={toasts}
        onDismiss={dismissToast}
        onViewProject={openProjectInSidebar}
        onViewGoal={openGoal}
        onRestartChannels={() => {
          void restartChannels();
        }}
        onTryBrowserControl={() => {
          setSettingsOpen(false);
          void runBrowserControlDemo();
        }}
      />

      <FirstCloseDialog
        open={firstClose.open}
        onOpenChange={firstClose.setOpen}
        onChoose={(keepInBackground) => {
          firstClose.setOpen(false);
          // The store setter persists the pref (and pushes the atomic);
          // resolveFirstClose records the choice and hides or quits.
          void setKeepInBackgroundOnClose(keepInBackground);
          void resolveFirstClose(keepInBackground);
        }}
      />
    </CopyProvider>
  );
}

export default App;
