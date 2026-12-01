import { ChatCircleDots } from "@phosphor-icons/react";

import { useImPlatformUiCopy } from "@/lib/i18n";

import { PlatformChannelCard } from "./PlatformChannelCard";

/** QQ bot: the app pair only — its websocket transport signs nothing else. */
export function PlatformCardQQ() {
  const copy = useImPlatformUiCopy();
  return (
    <PlatformChannelCard
      platform="qq"
      title={copy.qqTitle}
      labels={{
        appId: copy.labelQqAppId,
        appSecret: copy.labelQqAppSecret,
        token: copy.fieldToken,
        aesKey: copy.fieldAesKey,
      }}
      setupSteps={copy.qqSetupSteps}
      docsLabel={copy.docsQq}
      docsUrl="https://q.qq.com/"
      glyph={<ChatCircleDots size={16} weight="thin" className="text-ink-muted" />}
    />
  );
}
