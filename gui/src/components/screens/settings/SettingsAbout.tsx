import {
  SettingsPanelHeader,
  SettingsSectionLabel,
} from "@/components/screens/settings/settings-ui";
import { SettingsUpdateControl } from "@/components/screens/settings/SettingsUpdateControl";
import { RELEASE_DATE } from "@/lib/build-info";
import { useCopy } from "@/lib/i18n";
import type { ManagedRuntimeDiagnostics } from "@/types/inspector";

interface SettingsAboutProps {
  workbenchVersion: string;
  gaBaseline: string;
  managedRuntime?: ManagedRuntimeDiagnostics;
  hasRunningSessions: boolean;
}

/**
 * Settings → About tab.
 *
 * Deliberately short: the product's name and tagline, the version it is
 * running (with release date when the tag exists), and the license line.
 * No upstream credits, no third-party links, no other products.
 */
export function SettingsAbout({
  workbenchVersion,
  hasRunningSessions,
}: SettingsAboutProps) {
  const copy = useCopy();

  return (
    <div className="space-y-7">
      <SettingsPanelHeader
        title="Sirius"
        subtitle={copy.settings.about.subtitle}
        wordmark
      />

      <div>
        <SettingsSectionLabel>
          {copy.settings.about.version}
        </SettingsSectionLabel>
        <div className="mt-2 text-ui-secondary">
          <SettingsUpdateControl
            hasRunningSessions={hasRunningSessions}
            leading={
              <>
                <span className="font-mono text-ink">v{workbenchVersion}</span>
                {/* An edition states when it was printed. RELEASE_DATE is
                    the commit date of this version's `v<version>` tag,
                    read at build time; null while that tag doesn't exist
                    yet (no tag, no date — see lib/build-info.ts). */}
                {RELEASE_DATE && (
                  <span className="text-ui-tertiary text-ink-muted">
                    · {RELEASE_DATE}
                  </span>
                )}
              </>
            }
          />
        </div>
      </div>

      <div className="border-t border-line pt-4 text-ui-meta text-ink-muted">
        {copy.settings.about.madeBy}
      </div>
    </div>
  );
}
