import type { ReviewFindingView } from "@/components/conversation/ReviewCard";

/**
 * Groups findings per file, preserving the order they arrived in (the backend
 * already sorted by file then line, so "first seen file" is alphabetical).
 */
export function groupFindings(
  findings: ReviewFindingView[],
): Array<{ file: string; findings: ReviewFindingView[] }> {
  const groups = new Map<string, ReviewFindingView[]>();
  for (const finding of findings) {
    const bucket = groups.get(finding.file);
    if (bucket) bucket.push(finding);
    else groups.set(finding.file, [finding]);
  }
  return [...groups.entries()].map(([file, list]) => ({ file, findings: list }));
}
