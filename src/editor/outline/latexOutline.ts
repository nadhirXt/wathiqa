import { stripUnescapedComment } from "../intellisense/documentContext.ts";

export interface OutlineHeadingItem {
  id: string;
  level: 1 | 2 | 3 | 4 | 5;
  command: string;
  numberLabel: string;
  title: string;
  line: number;
  starred: boolean;
  isAppendix: boolean;
  inToc?: boolean;
}

export interface OutlineFloatItem {
  id: string;
  kind: "figure" | "table";
  number: number;
  title: string;
  line: number;
}

export interface LatexOutline {
  headings: OutlineHeadingItem[];
  figures: OutlineFloatItem[];
  tables: OutlineFloatItem[];
  hasChapters: boolean;
}

const VERBATIM_ENV_SET = new Set([
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
  "comment",
]);

function extractBalancedGroup(
  text: string,
  openBraceIdx: number,
): { content: string; endIndex: number } | null {
  if (openBraceIdx < 0 || text[openBraceIdx] !== "{") {
    return null;
  }
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return {
          content: text.slice(openBraceIdx + 1, i),
          endIndex: i,
        };
      }
    }
  }
  return null;
}

function skipOptionalBracket(text: string, startIdx: number): number {
  let i = startIdx;
  while (i < text.length && /\s/.test(text[i]!)) {
    i++;
  }
  if (text[i] !== "[") {
    return i;
  }
  let depth = 0;
  for (; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "[") {
      depth++;
    } else if (ch === "]") {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
  }
  while (i < text.length && /\s/.test(text[i]!)) {
    i++;
  }
  return i;
}

function cleanLatexHeadingTitle(raw: string): string {
  let text = raw
    .replace(/\\label\s*\{[^{}]*\}/g, "")
    .replace(/\\footnote\s*\{[^{}]*\}/g, "")
    .replace(/\\\\/g, " ")
    .replace(/\\LaTeX\b/g, "LaTeX")
    .replace(/\\TeX\b/g, "TeX");

  for (let pass = 0; pass < 3; pass++) {
    text = text.replace(
      /\\(?:textbf|textit|emph|underline|texttt|textsc|textsf|textrm|ar|fr|en|textarabic|foreignlanguage\{[^{}]*\})\s*\{([^{}]*)\}/g,
      "$1",
    );
  }

  return text.replace(/\s+/g, " ").trim();
}

function toAlphaUpper(n: number): string {
  if (n <= 0) {
    return String(n);
  }
  let value = n;
  let result = "";
  while (value > 0) {
    const rem = (value - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function sanitizeCodeLines(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const cleaned: string[] = [];
  const verbatimStack: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!;
    const stripped = stripUnescapedComment(rawLine);

    if (verbatimStack.length > 0) {
      cleaned.push("");
      const top = verbatimStack[verbatimStack.length - 1]!;
      if (stripped.includes(`\\end{${top}}`)) {
        verbatimStack.pop();
      }
      continue;
    }

    const beginRe = /\\begin\{([^}\s]+)\}/g;
    let enteredVerbatim = false;
    let bm: RegExpExecArray | null;
    while ((bm = beginRe.exec(stripped)) !== null) {
      const envName = bm[1]!;
      if (VERBATIM_ENV_SET.has(envName) && !stripped.includes(`\\end{${envName}}`)) {
        verbatimStack.push(envName);
        enteredVerbatim = true;
      }
    }

    cleaned.push(enteredVerbatim ? "" : stripped);
  }

  return cleaned;
}

/**
 * Extrait la table des matières auto-numérotée (`1.`, `1.1`, `1.1.1`, `\appendix` -> `A.`),
 * les figures et les tableaux d'un document LaTeX avec leurs numéros de ligne exacts.
 */
export function extractLatexOutline(source: string): LatexOutline {
  const codeLines = sanitizeCodeLines(source);
  const fullCode = codeLines.join("\n");

  const hasChapters = /\\chapter\*?\s*(?:\[|\{)/.test(fullCode);

  const lineStartOffsets: number[] = [];
  let offset = 0;
  for (const line of codeLines) {
    lineStartOffsets.push(offset);
    offset += line.length + 1;
  }

  const offsetToLine = (targetOffset: number): number => {
    let low = 0;
    let high = lineStartOffsets.length - 1;
    let best = 0;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lineStartOffsets[mid]! <= targetOffset) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return best + 1;
  };

  let docBodyStart = 0;
  const beginDocIdx = fullCode.indexOf("\\begin{document}");
  if (beginDocIdx !== -1) {
    docBodyStart = beginDocIdx + "\\begin{document}".length;
  }
  const endDocIdx = fullCode.lastIndexOf("\\end{document}");
  const docBodyEnd = endDocIdx > docBodyStart ? endDocIdx : fullCode.length;

  let partCount = 0;
  let chapterCount = 0;
  let sectionCount = 0;
  let subsectionCount = 0;
  let subsubsectionCount = 0;
  let inAppendix = false;

  const headings: OutlineHeadingItem[] = [];
  const tokenRe = /\\appendix\b|\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*)?(?=\s*(?:\[|\{))/g;
  tokenRe.lastIndex = docBodyStart;

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(fullCode)) !== null) {
    if (m.index >= docBodyEnd) {
      break;
    }
    if (m[0] === "\\appendix") {
      inAppendix = true;
      if (hasChapters) {
        chapterCount = 0;
        sectionCount = 0;
      } else {
        sectionCount = 0;
      }
      subsectionCount = 0;
      subsubsectionCount = 0;
      continue;
    }

    const command = m[1]!;
    const starred = m[2] === "*";
    const afterCmd = m.index + m[0].length;
    const bracePos = skipOptionalBracket(fullCode, afterCmd);
    const group = extractBalancedGroup(fullCode, bracePos);
    if (!group) {
      continue;
    }

    const rawTitle = group.content;
    const cleanedTitle = cleanLatexHeadingTitle(rawTitle);
    const line = offsetToLine(m.index);

    let level: 1 | 2 | 3 | 4 | 5 = 1;
    let numberLabel = "";

    if (command === "part") {
      level = 1;
      if (!starred) {
        partCount++;
        numberLabel = `${partCount}.`;
      }
    } else if (command === "chapter") {
      level = 1;
      if (!starred) {
        chapterCount++;
        sectionCount = 0;
        subsectionCount = 0;
        subsubsectionCount = 0;
        numberLabel = inAppendix ? `${toAlphaUpper(chapterCount)}.` : `${chapterCount}.`;
      }
    } else if (command === "section") {
      level = hasChapters ? 2 : 1;
      if (!starred) {
        sectionCount++;
        subsectionCount = 0;
        subsubsectionCount = 0;
        if (hasChapters) {
          const chPrefix = inAppendix ? toAlphaUpper(chapterCount) : String(chapterCount);
          numberLabel = `${chPrefix}.${sectionCount}`;
        } else {
          numberLabel = inAppendix
            ? `${toAlphaUpper(sectionCount)}.`
            : `${sectionCount}.`;
        }
      }
    } else if (command === "subsection") {
      level = hasChapters ? 3 : 2;
      if (!starred) {
        subsectionCount++;
        subsubsectionCount = 0;
        if (hasChapters) {
          const chPrefix = inAppendix ? toAlphaUpper(chapterCount) : String(chapterCount);
          numberLabel = `${chPrefix}.${sectionCount}.${subsectionCount}`;
        } else {
          const secPrefix = inAppendix ? toAlphaUpper(sectionCount) : String(sectionCount);
          numberLabel = `${secPrefix}.${subsectionCount}`;
        }
      }
    } else if (command === "subsubsection") {
      level = hasChapters ? 4 : 3;
      if (!starred) {
        subsubsectionCount++;
        if (hasChapters) {
          const chPrefix = inAppendix ? toAlphaUpper(chapterCount) : String(chapterCount);
          numberLabel = `${chPrefix}.${sectionCount}.${subsectionCount}.${subsubsectionCount}`;
        } else {
          const secPrefix = inAppendix ? toAlphaUpper(sectionCount) : String(sectionCount);
          numberLabel = `${secPrefix}.${subsectionCount}.${subsubsectionCount}`;
        }
      }
    } else {
      level = hasChapters ? 5 : 4;
      numberLabel = "";
    }

    const tailSlice = fullCode.slice(group.endIndex + 1, group.endIndex + 240);
    const hasAddToToc =
      starred &&
      /^(?:\s|\\label\s*\{[^}]+\}|\\phantomsection\b)*\\addcontentsline\s*\{toc\}\s*\{[^}]+\}\s*\{/.test(
        tailSlice,
      );

    headings.push({
      id: `h-${line}-${headings.length}`,
      level,
      command,
      numberLabel,
      title: cleanedTitle || "(Sans titre)",
      line,
      starred,
      isAppendix: inAppendix,
      inToc: !starred || hasAddToToc,
    });
  }

  // Extraction des Figures et Tableaux dans le corps du document
  const figures: OutlineFloatItem[] = [];
  const tables: OutlineFloatItem[] = [];
  const floatRe = /\\begin\{(figure\*?|table\*?)\}([\s\S]*?)\\end\{\1\}/g;
  floatRe.lastIndex = docBodyStart;

  let fm: RegExpExecArray | null;
  while ((fm = floatRe.exec(fullCode)) !== null) {
    if (fm.index >= docBodyEnd) {
      break;
    }
    const envName = fm[1]!;
    const blockBody = fm[2] ?? "";
    const line = offsetToLine(fm.index);
    const isFigure = envName.startsWith("figure");

    let captionText = "";
    const capCmdIdx = blockBody.search(/\\caption\*?\s*(?:\[|\{)/);
    if (capCmdIdx !== -1) {
      const capAfter = blockBody.slice(capCmdIdx).replace(/^\\caption\*?/, "");
      const capBracePos = skipOptionalBracket(capAfter, 0);
      const capGroup = extractBalancedGroup(capAfter, capBracePos);
      if (capGroup) {
        captionText = cleanLatexHeadingTitle(capGroup.content);
      }
    }

    if (isFigure) {
      const num = figures.length + 1;
      let fallbackName = `Figure ${num}`;
      if (!captionText) {
        const imgMatch = /\\includegraphics(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/.exec(
          blockBody,
        );
        if (imgMatch?.[1]) {
          const base = imgMatch[1].trim().split("/").pop() ?? imgMatch[1].trim();
          fallbackName = base;
        }
      }
      figures.push({
        id: `fig-${line}-${num}`,
        kind: "figure",
        number: num,
        title: captionText || fallbackName,
        line,
      });
    } else {
      const num = tables.length + 1;
      tables.push({
        id: `tbl-${line}-${num}`,
        kind: "table",
        number: num,
        title: captionText || `Tableau ${num}`,
        line,
      });
    }
  }

  return { headings, figures, tables, hasChapters };
}

/**
 * Retourne l'identifiant du titre actif correspondant à la ligne courante du curseur.
 */
export function findActiveOutlineId(
  outline: LatexOutline,
  currentLine: number,
): string | null {
  let active: OutlineHeadingItem | null = null;
  for (const h of outline.headings) {
    if (h.line <= currentLine) {
      active = h;
    } else {
      break;
    }
  }
  return active ? active.id : null;
}
