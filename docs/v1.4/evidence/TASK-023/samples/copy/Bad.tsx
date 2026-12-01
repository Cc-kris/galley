// Negative sample for scripts/check-i18n-keys.mjs.
export function Bad({ copy }: { copy: { slash: { menuTitle: string } } }) {
  return (
    <div>
      {copy.slash.menuTitle}
      {copy.slash.noSuchKey}
      {"中文硬编码"}
    </div>
  );
}
