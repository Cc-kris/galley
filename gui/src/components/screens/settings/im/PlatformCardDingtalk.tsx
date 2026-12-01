import { Robot } from "@phosphor-icons/react";

import { useImPlatformUiCopy } from "@/lib/i18n";

import { PlatformChannelCard } from "./PlatformChannelCard";

/** DingTalk bot: app pair plus the callback Token / AES key. */
export function PlatformCardDingtalk() {
  const copy = useImPlatformUiCopy();
  return (
    <PlatformChannelCard
      platform="dingtalk"
      title={copy.dingtalkTitle}
      labels={{
        appId: copy.labelDingtalkAppId,
        appSecret: copy.labelDingtalkAppSecret,
        token: copy.labelDingtalkToken,
        aesKey: copy.labelDingtalkAesKey,
      }}
      setupSteps={copy.dingtalkSetupSteps}
      docsLabel={copy.docsDingtalk}
      docsUrl="https://open-dev.dingtalk.com/"
      glyph={<Robot size={16} weight="thin" className="text-ink-muted" />}
    />
  );
}
