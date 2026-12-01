import { Buildings } from "@phosphor-icons/react";

import { useImPlatformUiCopy } from "@/lib/i18n";

import { PlatformChannelCard } from "./PlatformChannelCard";

/** WeCom bot: corp id + app secret, plus the callback Token / AES key. */
export function PlatformCardWecom() {
  const copy = useImPlatformUiCopy();
  return (
    <PlatformChannelCard
      platform="wecom"
      title={copy.wecomTitle}
      labels={{
        appId: copy.labelWecomAppId,
        appSecret: copy.labelWecomAppSecret,
        token: copy.labelWecomToken,
        aesKey: copy.labelWecomAesKey,
      }}
      setupSteps={copy.wecomSetupSteps}
      docsLabel={copy.docsWecom}
      docsUrl="https://work.weixin.qq.com/"
      glyph={<Buildings size={16} weight="thin" className="text-ink-muted" />}
    />
  );
}
