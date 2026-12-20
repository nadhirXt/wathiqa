export interface DiffLine {
  type: "equal" | "added" | "removed";
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface LineDiffResult {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

export type CollapsedDiffEntry =
  | { kind: "line"; line: DiffLine }
  | { kind: "separator"; skippedCount: number };

const MAX_LCS_CELLS = 1_500_000;

function splitLines(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, "\n").split("\n");
}

/**
 * Diff ligne par ligne pur TypeScript :
 * - rognage rapide préfixe/suffixe communs
 * - LCS DP sur la zone centrale si <= 1.5M cellules
 * - fallback linéaire par bloc au-delà pour ne jamais geler l'UI.
 */
export function computeLineDiff(
  oldText: string,
  newText: string,
): LineDiffResult {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const lines: DiffLine[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  for (let i = 0; i < prefix; i++) {
    lines.push({
      type: "equal",
      oldLine: i + 1,
      newLine: i + 1,
      text: oldLines[i]!,
    });
    unchangedCount++;
  }

  const midOld = oldLines.slice(prefix, oldLines.length - suffix);
  const midNew = newLines.slice(prefix, newLines.length - suffix);

  if (midOld.length === 0) {
    for (let j = 0; j < midNew.length; j++) {
      lines.push({
        type: "added",
        oldLine: null,
        newLine: prefix + j + 1,
        text: midNew[j]!,
      });
      addedCount++;
    }
  } else if (midNew.length === 0) {
    for (let i = 0; i < midOld.length; i++) {
      lines.push({
        type: "removed",
        oldLine: prefix + i + 1,
        newLine: null,
        text: midOld[i]!,
      });
      removedCount++;
    }
  } else if (midOld.length * midNew.length <= MAX_LCS_CELLS) {
    const m = midOld.length;
    const n = midNew.length;
    const cols = n + 1;
    const dp = new Uint32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i--) {
      const a = midOld[i]!;
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      for (let j = n - 1; j >= 0; j--) {
        if (a === midNew[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + 1;
        } else {
          const down = dp[nextRowOffset + j]!;
          const right = dp[rowOffset + j + 1]!;
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        lines.push({
          type: "equal",
          oldLine: prefix + i + 1,
          newLine: prefix + j + 1,
          text: midOld[i]!,
        });
        unchangedCount++;
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + j + 1]!) {
        lines.push({
          type: "removed",
          oldLine: prefix + i + 1,
          newLine: null,
          text: midOld[i]!,
        });
        removedCount++;
        i++;
      } else {
        lines.push({
          type: "added",
          oldLine: null,
          newLine: prefix + j + 1,
          text: midNew[j]!,
        });
        addedCount++;
        j++;
      }
    }
    while (i < m) {
      lines.push({
        type: "removed",
        oldLine: prefix + i + 1,
        newLine: null,
        text: midOld[i]!,
      });
      removedCount++;
      i++;
    }
    while (j < n) {
      lines.push({
        type: "added",
        oldLine: null,
        newLine: prefix + j + 1,
        text: midNew[j]!,
      });
      addedCount++;
      j++;
    }
  } else {
    // Fallback linéaire rapide pour très grands fichiers
    for (let i = 0; i < midOld.length; i++) {
      lines.push({
        type: "removed",
        oldLine: prefix + i + 1,
        newLine: null,
        text: midOld[i]!,
      });
      removedCount++;
    }
    for (let j = 0; j < midNew.length; j++) {
      lines.push({
        type: "added",
        oldLine: null,
        newLine: prefix + j + 1,
        text: midNew[j]!,
      });
      addedCount++;
    }
  }

  for (let k = 0; k < suffix; k++) {
    const oi = oldLines.length - suffix + k;
    const ni = newLines.length - suffix + k;
    lines.push({
      type: "equal",
      oldLine: oi + 1,
      newLine: ni + 1,
      text: oldLines[oi]!,
    });
    unchangedCount++;
  }

  return { lines, addedCount, removedCount, unchangedCount };
}

/**
 * Réduit un diff complet aux seules lignes modifiées ± `radius` lignes de contexte.
 */
export function collapseUnchangedContext(
  lines: readonly DiffLine[],
  radius = 3,
): CollapsedDiffEntry[] {
  if (lines.length === 0) return [];
  const keep = new Array<boolean>(lines.length).fill(false);
  let hasChange = false;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.type !== "equal") {
      hasChange = true;
      const from = Math.max(0, i - radius);
      const to = Math.min(lines.length - 1, i + radius);
      for (let j = from; j <= to; j++) {
        keep[j] = true;
      }
    }
  }

  if (!hasChange) {
    return [];
  }

  const out: CollapsedDiffEntry[] = [];
  let skipped = 0;
  for (let i = 0; i < lines.length; i++) {
    if (keep[i]) {
      if (skipped > 0) {
        out.push({ kind: "separator", skippedCount: skipped });
        skipped = 0;
      }
      out.push({ kind: "line", line: lines[i]! });
    } else {
      skipped++;
    }
  }
  if (skipped > 0) {
    out.push({ kind: "separator", skippedCount: skipped });
  }
  return out;
}
