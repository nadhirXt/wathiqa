import type { ProjectSearchMatch, ProjectSearchResult } from "../fsClient.ts";

export interface SearchableOpenTab {
  doc: {
    path: string;
    fileName: string;
    content: string;
  };
}

export interface GroupedSearchFile {
  filePath: string;
  relativePath: string;
  matches: ProjectSearchMatch[];
}

const MAX_FALLBACK_RESULTS = 500;
const MAX_LINE_PREVIEW = 220;

function trimAround(line: string, colZero: number): string {
  if (line.length <= MAX_LINE_PREVIEW) return line;
  const half = Math.floor(MAX_LINE_PREVIEW / 2);
  const start = Math.max(0, colZero - half);
  const end = Math.min(line.length, start + MAX_LINE_PREVIEW);
  const actualStart = Math.max(0, end - MAX_LINE_PREVIEW);
  return `${actualStart > 0 ? "…" : ""}${line.slice(actualStart, end)}${end < line.length ? "…" : ""}`;
}

export function searchOpenTabsFallback(
  tabs: readonly SearchableOpenTab[],
  query: string,
  caseSensitive: boolean,
): ProjectSearchResult {
  if (!query) {
    return { matches: [], truncated: false, filesScanned: 0 };
  }
  const needle = caseSensitive ? query : query.toLowerCase();
  const matches: ProjectSearchMatch[] = [];
  let truncated = false;

  for (const tab of tabs) {
    const lines = tab.doc.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const haystack = caseSensitive ? line : line.toLowerCase();
      const idx = haystack.indexOf(needle);
      if (idx === -1) continue;
      if (matches.length >= MAX_FALLBACK_RESULTS) {
        truncated = true;
        break;
      }
      matches.push({
        filePath: tab.doc.path || tab.doc.fileName,
        relativePath: tab.doc.fileName,
        line: i + 1,
        column: idx + 1,
        lineText: trimAround(line, idx),
      });
    }
    if (truncated) break;
  }

  return { matches, truncated, filesScanned: tabs.length };
}

export function groupProjectSearchMatches(
  matches: readonly ProjectSearchMatch[],
): GroupedSearchFile[] {
  const groups: GroupedSearchFile[] = [];
  const byFile = new Map<string, GroupedSearchFile>();
  for (const m of matches) {
    let bucket = byFile.get(m.filePath);
    if (!bucket) {
      bucket = {
        filePath: m.filePath,
        relativePath: m.relativePath,
        matches: [],
      };
      byFile.set(m.filePath, bucket);
      groups.push(bucket);
    }
    bucket.matches.push(m);
  }
  return groups;
}
