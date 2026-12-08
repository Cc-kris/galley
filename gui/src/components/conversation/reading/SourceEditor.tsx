import { useMemo, useState } from "react";

import { useCopy } from "@/lib/i18n";
import { reportFileError, writeLocalFile } from "@/lib/local-files";

/**
 * Editable view of a text file in the reading panel.
 *
 * The panel used to be read-only on principle — nothing it showed could
 * mutate the user's files. "源码可编辑" puts that in the user's hands at
 * their explicit request while keeping the safety shape: nothing is written
 * until Save is pressed, the draft lives only in this component, and a
 * failed save leaves the draft on screen instead of discarding the edit.
 */
export function SourceEditor({
  path,
  content,
  onSaved,
}: {
  path: string;
  content: string;
  /** Called with the file as it is on disk after a successful save. */
  onSaved?: (content: string) => void;
}) {
  const appCopy = useCopy();
  const copy = appCopy.localFiles;
  const [draft, setDraft] = useState(content);
  const [saving, setSaving] = useState(false);
  // A new file (or a reload of the same one from disk) is a new baseline. The
  // parent remounts this editor (keyed by path + content) instead of pushing
  // the fresh content into state from an effect, so a stale edit is never
  // silently kept against a document that changed underneath.

  const dirty = draft !== content;
  const lineCount = useMemo(() => draft.split("\n").length, [draft]);

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const result = await writeLocalFile(path, draft);
      setDraft(result.content ?? draft);
      onSaved?.(result.content ?? draft);
    } catch (error) {
      // Keep the draft: the user's work outranks the error message.
      reportFileError(error, appCopy);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-ui-tertiary text-ink-muted">
        <span>{copy.lines(lineCount)}</span>
        {dirty && <span className="text-brand">{copy.unsaved}</span>}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => setDraft(content)}
            className="rounded px-2 py-1 hover:bg-chrome disabled:opacity-40"
          >
            {copy.revert}
          </button>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
            className="rounded bg-brand px-2.5 py-1 text-white disabled:opacity-40"
          >
            {saving ? copy.saving : copy.save}
          </button>
        </div>
      </div>
      <textarea
        value={draft}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 font-mono text-code leading-relaxed text-ink outline-none"
        aria-label={copy.editLabel}
        onKeyDown={(event) => {
          // ⌘S / Ctrl+S is the reflex from every other editor; make it save
          // here instead of falling through to the app's own handler.
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            void save();
          }
        }}
      />
    </div>
  );
}
