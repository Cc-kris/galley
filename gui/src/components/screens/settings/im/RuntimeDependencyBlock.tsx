import { WarningCircle } from "@phosphor-icons/react";

import { ExternalTextLink } from "../external-link";
import type { ImCopy } from "./types";

const INSTALL_TARGETS = {
  qq: {
    distribution: "qq-botpy",
    version: "1.2.1",
    url: "https://pypi.org/project/qq-botpy/1.2.1/",
  },
  dingtalk: {
    distribution: "dingtalk-stream",
    version: "0.24.3",
    url: "https://pypi.org/project/dingtalk-stream/0.24.3/",
  },
  wecom: {
    distribution: "wecom-aibot-sdk",
    version: "1.0.8",
    url: "https://pypi.org/project/wecom-aibot-sdk/1.0.8/",
  },
} as const;

interface Props {
  platform: keyof typeof INSTALL_TARGETS;
  lastError: string;
  copy: Pick<
    ImCopy,
    "runtimeDependencyTitle" | "runtimeDependencyHint" | "runtimeDependencyInstall"
  >;
}

/** Deliberately separate from ChannelFailureBlock: this is a packaging issue. */
export function RuntimeDependencyBlock({ platform, lastError, copy }: Props) {
  const target = INSTALL_TARGETS[platform];
  return (
    <section aria-label={copy.runtimeDependencyTitle} className="border-t border-stroke-soft/55 px-4 py-3">
      <div className="flex items-start gap-2.5">
        <WarningCircle size={15} weight="thin" className="mt-0.5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-ui-secondary font-medium text-ink">{copy.runtimeDependencyTitle}</p>
          <p className="text-ui-tertiary leading-notice text-ink-muted">{copy.runtimeDependencyHint}</p>
          <p className="break-all font-mono text-ui-meta text-ink-muted">{lastError}</p>
          <p className="font-mono text-ui-meta text-ink-secondary">
            pip install {target.distribution}=={target.version}
          </p>
          <ExternalTextLink
            href={target.url}
            className="w-fit rounded-sm border border-line bg-elevated px-2.5 py-1 text-[12px] text-ink no-underline hover:bg-hover"
          >
            {copy.runtimeDependencyInstall}
          </ExternalTextLink>
        </div>
      </div>
    </section>
  );
}
