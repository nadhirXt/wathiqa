export type LogSeverityFilter = "all" | "errors" | "warnings" | "boxes";

export interface FilteredLogResult {
  text: string;
  matchedLines: number;
  totalLines: number;
}

const ERROR_LINE_RE =
  /^!|\berror\b|fatal|emergency stop|undefined control sequence|missing \$/i;
const WARNING_LINE_RE =
  /\bwarning\b|citation .* undefined|reference .* undefined|\brerun\b/i;
const BOX_LINE_RE = /(?:overfull|underfull)\s+\\[hv]box/i;

export function filterRawLatexLog(
  rawLog: string,
  query: string,
  severity: LogSeverityFilter,
): FilteredLogResult {
  if (!rawLog) {
    return { text: "", matchedLines: 0, totalLines: 0 };
  }

  const lines = rawLog.split(/\r?\n/);
  const totalLines = lines.length;
  const normalizedQuery = query.trim().toLowerCase();

  if (severity === "all" && !normalizedQuery) {
    return { text: rawLog, matchedLines: totalLines, totalLines };
  }

  const matched = lines.filter((line) => {
    if (severity === "errors" && !ERROR_LINE_RE.test(line)) {
      return false;
    }
    if (severity === "warnings" && !WARNING_LINE_RE.test(line)) {
      return false;
    }
    if (severity === "boxes" && !BOX_LINE_RE.test(line)) {
      return false;
    }
    if (normalizedQuery && !line.toLowerCase().includes(normalizedQuery)) {
      return false;
    }
    return true;
  });

  return {
    text: matched.join("\n"),
    matchedLines: matched.length,
    totalLines,
  };
}

export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, bytes);
  if (safe < 1024) {
    return `${Math.round(safe)} o`;
  }
  const kb = safe / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} Ko`;
  }
  return `${(kb / 1024).toFixed(1)} Mo`;
}
