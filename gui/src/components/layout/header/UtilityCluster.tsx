import { Gear, PlugsConnected } from "@phosphor-icons/react";

import { TooltipLabel } from "@/components/ui/tooltip";
import { HiveToggleButton } from "./HiveToggleButton";
import { BrowserToggleButton } from "./BrowserToggleButton";
import { useCopy } from "@/lib/i18n";
import { formatShortcutReadable } from "@/lib/shortcuts";
import type { ResolvedTheme, ThemePreference } from "@/lib/theme";
import type { ConversationFontSize } from "@/lib/conversation-font-size";

import { TopBarIconButton } from "../TopBarIconButton";
import { ChangesToggleButton } from "./ChangesToggleButton";
import { DisplayMenu } from "./DisplayMenu";

/**
 * Right half of the MainHeader right group: global tools — Changes
 * (only while a repository is known or the review is open; the host
 * omits `onToggleChanges` otherwise), 显示 (width / font size / theme),
 * Supervisor SOP, and Settings. Apart from Changes these never gate on
 * state (Supervisor SOP shows in both runtime modes), so the cluster
 * and its ARIA landmark render unconditionally.
 */
export function TopBarUtilityCluster({
  changesOpen = false,

  onToggleChanges,
  hiveOpen = false,
  hiveActiveCount = 0,
  onToggleHive,
  browserOpen = false,
  onToggleBrowser,
  conversationWidth,
  onChangeConversationWidth,
  conversationFontSize,
  onChangeConversationFontSize,
  themePreference,
  resolvedTheme,
  onChangeThemePreference,
  onOpenSupervisorSop,
  onOpenSettings,
}: {
  changesOpen?: boolean;
  onToggleChanges?: (source: HTMLElement) => void;
  hiveOpen?: boolean;
  hiveActiveCount?: number;
  onToggleHive?: (source: HTMLElement) => void;
  browserOpen?: boolean;
  onToggleBrowser?: (source: HTMLElement) => void;
  conversationWidth: "compact" | "wide";
  onChangeConversationWidth?: (width: "compact" | "wide") => void;
  conversationFontSize: ConversationFontSize;
  onChangeConversationFontSize?: (size: ConversationFontSize) => void;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChangeThemePreference?: (preference: ThemePreference) => void;
  /** Opens Settings → Agent, where the Supervisor SOP is copied. */
  onOpenSupervisorSop?: () => void;
  onOpenSettings?: () => void;
}) {
  const copy = useCopy().topbar;

  return (
    <div
      role="group"
      aria-label={copy.utilityGroupLabel}
      className="flex items-center gap-1"
    >
      {/* No Search button here — the Sidebar has its own search
          icon, and ⌘K opens the palette from anywhere. Two click
          affordances for the same thing was chrome clutter without
          payoff. */}
      {/* All four entries are permanent top-bar vocabulary: they render
          whether or not this conversation has something to show, and the
          click always lands somewhere (empty reading panel / repository
          prompt). Never `{onToggleX && ...}` — a missing callback used to
          delete the entry from the bar entirely. */}
      <BrowserToggleButton
        open={browserOpen}
        onToggle={onToggleBrowser ?? (() => {})}
        label={copy.browserEntryLabel}
      />
      <HiveToggleButton
        open={hiveOpen}
        activeCount={hiveActiveCount}
        onToggle={onToggleHive ?? (() => {})}
        label={copy.hiveEntryLabel}
      />
      <ChangesToggleButton
        open={changesOpen}
        onToggle={onToggleChanges ?? (() => {})}
        label={copy.changesEntryLabel}
      />
      <DisplayMenu
        conversationWidth={conversationWidth}
        onChangeConversationWidth={onChangeConversationWidth}
        conversationFontSize={conversationFontSize}
        onChangeConversationFontSize={onChangeConversationFontSize}
        themePreference={themePreference}
        resolvedTheme={resolvedTheme}
        onChangeThemePreference={onChangeThemePreference}
      />
      <TooltipLabel text={copy.supervisorSopTooltip}>
        <TopBarIconButton
          onClick={onOpenSupervisorSop}
          aria-label={copy.openSupervisorSop}
        >
          <PlugsConnected size={16} weight="thin" />
        </TopBarIconButton>
      </TooltipLabel>
      <TooltipLabel
        text={copy.settingsShortcut(formatShortcutReadable("Mod+,"))}
      >
        <TopBarIconButton
          onClick={onOpenSettings}
          aria-label={copy.openSettings}
        >
          <Gear size={16} weight="thin" />
        </TopBarIconButton>
      </TooltipLabel>
    </div>
  );
}
