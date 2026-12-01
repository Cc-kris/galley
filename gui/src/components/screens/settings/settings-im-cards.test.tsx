import * as Tooltip from "@radix-ui/react-tooltip";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { zhCopy } from "@/i18n/locales/zh";
import { platformUiForLanguage } from "@/lib/i18n";

import { SettingsIM } from "./SettingsIM";

const im = zhCopy.settings.im;
const platforms = platformUiForLanguage("zh-CN");

/**
 * The Channels section, rendered as text: tags become a separator so the
 * order of visible strings survives the strip. Effects never run here, so
 * every card falls back to its not-configured view — which is exactly the
 * state that must still show all seven rows.
 */
function channelsText(): string {
  return renderToStaticMarkup(
    <Tooltip.Provider>
      <SettingsIM hasManagedRuntimeConfigured onOpenModels={() => {}} />
    </Tooltip.Provider>,
  )
    .replace(/<[^>]+>/g, "\u0001")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'");
}

describe("Channels section", () => {
  it("lists all seven channel cards, in platform order", () => {
    const out = channelsText();
    const titles = [
      im.wechatTitle,
      im.feishuTitle,
      im.telegramTitle,
      im.discordTitle,
      platforms.qqTitle,
      platforms.dingtalkTitle,
      platforms.wecomTitle,
    ];
    let from = 0;
    for (const title of titles) {
      const at = out.indexOf(title, from);
      expect(at, `"${title}" after offset ${from}`).toBeGreaterThanOrEqual(0);
      from = at + title.length;
    }
    expect(titles).toHaveLength(7);
  });

  it("an unconfigured platform card shows its own fields, not another's", () => {
    const out = channelsText();
    // QQ asks for two fields, DingTalk and WeCom for four: the labels come
    // from each platform's own copy, so a copy-paste slip would show the
    // wrong platform's field names here.
    expect(out.match(new RegExp(platforms.labelQqAppId, "g"))).toHaveLength(
      1,
    );
    expect(out.match(new RegExp(platforms.labelDingtalkToken, "g"))).toHaveLength(
      1,
    );
    expect(out.match(new RegExp(platforms.labelWecomAesKey, "g"))).toHaveLength(
      1,
    );
  });
});
