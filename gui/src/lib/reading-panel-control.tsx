import { createContext, useContext } from "react";

/**
 * Control surface of the reading panel for chrome that lives outside the
 * conversation column (the top bar). The panel itself owns the state; the
 * top bar only needs to know whether it is showing something and how to
 * reopen whatever was last on screen.
 *
 * "浏览器" is not a second viewer — it is the same panel, opened on the
 * last document with its source/display toggle, so the two affordances can
 * never disagree about what the file looks like.
 */
export interface ReadingPanelControl {
  /** Something (a document, a diff, the group chat) owns the panel. */
  isOpen: boolean;
  /** Path of the document last shown, if any. */
  lastPath: string | null;
  /** Open the panel on `lastPath`, or close it if it is already open. */
  toggle: (source: HTMLElement) => void;
}

export const ReadingPanelContext = createContext<ReadingPanelControl | null>(
  null,
);

export function useReadingPanel(): ReadingPanelControl | null {
  return useContext(ReadingPanelContext);
}
