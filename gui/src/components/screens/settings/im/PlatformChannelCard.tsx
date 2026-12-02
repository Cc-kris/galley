import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle,
  CircleNotch,
  Power,
  WarningCircle,
} from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";

import { SettingsInput } from "@/components/screens/settings/models/ModelPrimitives";
import { SettingsStatusBadge } from "@/components/screens/settings/settings-badges";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCopy, useImPlatformUiCopy, type ImPlatformUiCopy } from "@/lib/i18n";

import { ChannelCard } from "./ChannelCard";
import { ChannelFailureBlock } from "./ChannelFailureBlock";
import { ChannelFold } from "./ChannelParts";
import { isRuntimeDependencyError } from "./channel-error";
import { RuntimeDependencyBlock } from "./RuntimeDependencyBlock";
import { stepWithLink } from "./step-link";
import {
  EMPTY_CHANNEL_DRAFT,
  channelFieldKeys,
  channelStatusHintKey,
  deriveChannelStatus,
  loadPlatformChannel,
  missingChannelFields,
  savePlatformChannel,
  setPlatformEnabled,
  testPlatformConnection,
  type ChannelCardStatus,
  type ChannelDraft,
  type ChannelFieldKey,
  type ChannelPlatform,
  type ChannelSavedState,
  type ChannelTestVerdict,
} from "./platform-fields";

type Busy = "save" | "test" | "toggle" | null;

const BADGE_TONE: Record<
  ChannelCardStatus,
  "success" | "neutral" | "warning" | "error"
> = {
  not_configured: "neutral",
  configured: "neutral",
  starting: "warning",
  running: "success",
  failed: "error",
};

const BADGE_ICON = {
  not_configured: Power,
  configured: Power,
  starting: CircleNotch,
  running: CheckCircle,
  failed: WarningCircle,
};

const BADGE_LABEL: Record<ChannelCardStatus, keyof ImPlatformUiCopy> = {
  not_configured: "statusNotConfigured",
  configured: "statusConfigured",
  starting: "statusStarting",
  running: "statusRunning",
  failed: "statusFailed",
};

const HINT_LABEL = {
  notConfigured: "hintNotConfigured",
  ready: "hintReady",
  paused: "hintPaused",
  starting: "hintStarting",
  running: "hintRunning",
  failed: "hintFailed",
} as const;

/** The supervisor line this card reads for its run state. */
interface SupervisorLine {
  state?: string | null;
  enabled?: boolean;
  lastError?: string | null;
}

/**
 * One QQ / DingTalk / WeCom card. The three differ only in title, field
 * labels, setup steps and docs link, so they share this body: badge from
 * the derived status, the credential form, 保存 + 测试连接, and a folded
 * setup guide.
 */
export function PlatformChannelCard({
  platform,
  title,
  labels,
  setupSteps,
  docsLabel,
  docsUrl,
  glyph,
}: {
  platform: ChannelPlatform;
  title: string;
  labels: Record<ChannelFieldKey, string>;
  setupSteps: string[];
  docsLabel: string;
  docsUrl: string;
  glyph: ReactNode;
}) {
  const copy = useImPlatformUiCopy();
  const runtimeCopy = useCopy().settings.im;
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<ChannelDraft>(EMPTY_CHANNEL_DRAFT);
  const [saved, setSaved] = useState<ChannelSavedState | null>(null);
  const [line, setLine] = useState<SupervisorLine>({});
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<ChannelFieldKey[]>([]);
  const [verdict, setVerdict] = useState<ChannelTestVerdict | null>(null);
  const [errorOpen, setErrorOpen] = useState(false);

  // One pass on mount: the stored config decides whether the card opens on
  // the set-up body, and the supervisor line decides the badge.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [config, status] = await Promise.all([
          loadPlatformChannel(platform),
          invoke<SupervisorLine>("get_im_supervisor_status", { platform }),
        ]);
        if (cancelled) return;
        setSaved(config);
        setLine(status ?? {});
        setDraft((current) => ({ ...current, appId: config.appId }));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [platform]);

  const status = deriveChannelStatus({
    saved,
    enabled: line.enabled === true,
    state: line.state,
    lastError: line.lastError,
  });

  const save = async () => {
    setBusy("save");
    setError(null);
    setVerdict(null);
    try {
      const result = await savePlatformChannel(platform, draft, saved);
      if (!result.ok) {
        setMissing(result.missing);
        return;
      }
      setMissing([]);
      setSaved(result.config);
      // Secrets are write-only from the GUI's side: once stored, blank it.
      setDraft((current) => ({ ...current, appSecret: "", token: "", aesKey: "" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    setError(null);
    setVerdict(null);
    try {
      // The probe uses what core has stored, so an unsaved edit would test
      // the old pair — gate it on the same completeness check as saving.
      const gaps = missingChannelFields(platform, draft, saved);
      if (gaps.length > 0) {
        setMissing(gaps);
        return;
      }
      setMissing([]);
      setVerdict(await testPlatformConnection(platform));
    } catch (e) {
      setVerdict({
        ok: false,
        code: null,
        message: e instanceof Error ? e.message : String(e),
        endpoint: "",
      });
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (enabled: boolean) => {
    setBusy("toggle");
    setError(null);
    try {
      const next = (await setPlatformEnabled(platform, enabled)) as SupervisorLine;
      setLine(next ?? {});
    } catch (e) {
      setLine((current) => ({
        ...current,
        state: "error",
        lastError: e instanceof Error ? e.message : String(e),
      }));
      setErrorOpen(true);
    } finally {
      setBusy(null);
    }
  };

  const hint = copy[HINT_LABEL[channelStatusHintKey(status, line.enabled === true)]];
  const BadgeIcon = BADGE_ICON[status];
  const failure = line.lastError ?? error;

  return (
    <ChannelCard
      expanded={expanded}
      onToggle={() => setExpanded((value) => !value)}
      glyph={glyph}
      title={title}
      badge={
        <SettingsStatusBadge
          tone={BADGE_TONE[status]}
          icon={BadgeIcon}
          spin={status === "starting" || busy === "toggle"}
        >
          {copy[BADGE_LABEL[status]] as string}
        </SettingsStatusBadge>
      }
      busy={busy !== null}
      actions={
        <Switch
          checked={line.enabled === true}
          ariaLabel={copy.enableAria}
          disabled={busy !== null || status === "not_configured"}
          onCheckedChange={(next) => void toggle(next)}
        />
      }
    >
      <div className="space-y-4 pl-8 pr-1">
        <p className="text-ui-meta leading-dense text-ink-muted">{hint}</p>

        {isRuntimeDependencyError(failure) ? (
          <RuntimeDependencyBlock
            platform={platform}
            lastError={failure}
            copy={runtimeCopy}
          />
        ) : failure ? (
          <ChannelFailureBlock
            failure={failure}
            title={copy.errorTitle}
            hint={copy.errorHint}
            retryLabel={copy.retry}
            busy={busy !== null}
            open={errorOpen}
            onToggle={() => setErrorOpen((value) => !value)}
            onRetry={() => void toggle(true)}
          />
        ) : null}

        <div className="grid max-w-[560px] gap-3">
          {channelFieldKeys(platform).map((key) => (
            <SettingsInput
              key={key}
              label={labels[key]}
              type={key === "appId" ? "text" : "password"}
              value={draft[key]}
              onChange={(value) =>
                setDraft((current) => ({ ...current, [key]: value }))
              }
              placeholder={
                key === "appId"
                  ? undefined
                  : hasStoredSecret(key, saved)
                    ? copy.secretSavedPlaceholder
                    : undefined
              }
            />
          ))}
        </div>

        {missing.length > 0 ? (
          <p className="text-ui-meta text-error">
            {copy.missingFields(
              missing.map((key) => labels[key]).join(" / "),
            )}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy !== null}
            leadingIcon={
              busy === "save" ? (
                <CircleNotch size={13} weight="thin" className="spin" />
              ) : undefined
            }
            onClick={() => void save()}
          >
            {busy === "save" ? copy.saving : copy.save}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy !== null || status === "not_configured"}
            leadingIcon={
              busy === "test" ? (
                <CircleNotch size={13} weight="thin" className="spin" />
              ) : undefined
            }
            onClick={() => void test()}
          >
            {busy === "test" ? copy.testing : copy.testConnection}
          </Button>
          {verdict ? (
            <span
              className={
                verdict.ok
                  ? "inline-flex items-center gap-1 text-ui-meta text-success"
                  : "inline-flex items-center gap-1 text-ui-meta text-error"
              }
            >
              {verdict.ok ? copy.testOk : copy.testFailed(verdict.message)}
            </span>
          ) : null}
        </div>

        <ChannelFold title={copy.howToTitle}>
          <ol className="space-y-1.5 pl-4 text-ui-tertiary leading-notice text-ink-muted">
            {setupSteps.map((step) => (
              <li key={step} className="list-decimal">
                {step}
              </li>
            ))}
          </ol>
          <p className="text-ui-tertiary leading-notice text-ink-muted">
            {stepWithLink(`{link}`, docsLabel, docsUrl)}
          </p>
        </ChannelFold>
      </div>
    </ChannelCard>
  );
}

/** Secrets are write-only from the GUI's side — core only says whether one
 * is stored, which is all the placeholder needs. */
function hasStoredSecret(key: ChannelFieldKey, saved: ChannelSavedState | null): boolean {
  if (!saved) return false;
  if (key === "appSecret") return saved.hasAppSecret;
  if (key === "token") return saved.hasToken;
  if (key === "aesKey") return saved.hasAesKey;
  return false;
}
