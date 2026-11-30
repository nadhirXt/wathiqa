export interface LineFoldSpan {
  /** Index de ligne de départ (0-indexé), le pli commence à la fin de cette ligne. */
  fromLine: number;
  /** Index de dernière ligne repliée (0-indexé). */
  toLine: number;
}

const SECTION_RANKS: Record<string, number> = {
  part: 1,
  chapter: 2,
  section: 3,
  subsection: 4,
  subsubsection: 5,
};

/**
 * Retire la partie commentée non échappée (`% ...`, mais pas `\%`) d'une ligne LaTeX.
 */
export function stripUnescapedLatexComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%") {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && line[j] === "\\") {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

const BEGIN_ENV_RE = /\\begin\s*\{\s*([^}\s]+)\s*\}/g;
const SECTION_CMD_RE = /^\s*\\(part|chapter|section|subsection|subsubsection)\*?\s*(?:\[|\{)/;

function countEnvDelta(cleanLine: string, envName: string): number {
  let delta = 0;
  const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tokenRe = new RegExp(`\\\\(begin|end)\\s*\\{\\s*${escaped}\\s*\\}`, "g");
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleanLine)) !== null) {
    delta += match[1] === "begin" ? 1 : -1;
  }
  return delta;
}

/**
 * Calcule la plage de pliage pour un environnement `\begin{...}` ou un titre `\section{...}`
 * à la ligne `startLine` (0-indexée).
 */
export function computeLatexFoldSpan(
  lines: readonly string[],
  startLine: number,
): LineFoldSpan | null {
  if (startLine < 0 || startLine >= lines.length) {
    return null;
  }

  const firstClean = stripUnescapedLatexComment(lines[startLine]!);

  // 1. Pliage d'environnement `\begin{env} ... \end{env}`
  BEGIN_ENV_RE.lastIndex = 0;
  const beginMatch = BEGIN_ENV_RE.exec(firstClean);
  if (beginMatch && beginMatch[1]) {
    const envName = beginMatch[1];
    let depth = countEnvDelta(firstClean, envName);
    if (depth > 0) {
      for (let lineIdx = startLine + 1; lineIdx < lines.length; lineIdx++) {
        const clean = stripUnescapedLatexComment(lines[lineIdx]!);
        depth += countEnvDelta(clean, envName);
        if (depth <= 0) {
          const toLine = lineIdx > startLine + 1 ? lineIdx - 1 : lineIdx;
          return { fromLine: startLine, toLine };
        }
      }
    }
  }

  // 2. Pliage de section (`\part`, `\chapter`, `\section`, `\subsection`, `\subsubsection`)
  const secMatch = SECTION_CMD_RE.exec(firstClean);
  if (secMatch && secMatch[1]) {
    const startRank = SECTION_RANKS[secMatch[1]]!;
    let endExclusive = lines.length;

    for (let lineIdx = startLine + 1; lineIdx < lines.length; lineIdx++) {
      const clean = stripUnescapedLatexComment(lines[lineIdx]!);
      if (/\\end\s*\{\s*(document|otherlanguage|Arabic)\s*\}/.test(clean)) {
        endExclusive = lineIdx;
        break;
      }
      const nextSec = SECTION_CMD_RE.exec(clean);
      if (nextSec && nextSec[1]) {
        const nextRank = SECTION_RANKS[nextSec[1]]!;
        if (nextRank <= startRank) {
          endExclusive = lineIdx;
          break;
        }
      }
    }

    let toLine = endExclusive - 1;
    while (toLine > startLine && lines[toLine]!.trim() === "") {
      toLine--;
    }
    if (toLine > startLine) {
      return { fromLine: startLine, toLine };
    }
  }

  return null;
}
