import { stripUnescapedComment } from "../intellisense/documentContext.ts";

export type LatexFontSizeOption = "10pt" | "11pt" | "12pt";
export type LatexPaperSizeOption = "a4paper" | "letterpaper";

export interface DocumentClassInfo {
  docClass: string;
  options: string[];
  fontSizePt: LatexFontSizeOption;
  paperSize: LatexPaperSizeOption;
  twocolumn: boolean;
  supportsChapters: boolean;
}

const CHAPTER_CLASSES = new Set([
  "report",
  "book",
  "memoir",
  "scrreprt",
  "scrbook",
  "thesis",
  "extreport",
  "extbook",
]);

const VERBATIM_ENVS = new Set([
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
  "comment",
]);

function splitCommentSuffix(line: string): { code: string; comment: string } {
  const code = stripUnescapedComment(line);
  return { code, comment: line.slice(code.length) };
}

function readBalancedBracesAt(
  text: string,
  openIdx: number,
): { content: string; endIdx: number } | null {
  if (openIdx < 0 || text[openIdx] !== "{") {
    return null;
  }
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { content: text.slice(openIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

/**
 * Détecte `\documentclass[...]{...}` (hors commentaires `%`) et ses options principales.
 */
export function detectDocumentClassInfo(source: string): DocumentClassInfo {
  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const code = stripUnescapedComment(rawLine);
    const m = /\\documentclass(?:\s*\[([^\]]*)\])?\s*\{\s*([^}\s]+)\s*\}/.exec(code);
    if (m) {
      const rawOpts = (m[1] ?? "")
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);
      const docClass = m[2]!.trim();
      const fontSizePt: LatexFontSizeOption = rawOpts.includes("12pt")
        ? "12pt"
        : rawOpts.includes("11pt")
          ? "11pt"
          : "10pt";
      const paperSize: LatexPaperSizeOption = rawOpts.includes("letterpaper")
        ? "letterpaper"
        : "a4paper";
      const twocolumn = rawOpts.includes("twocolumn");
      return {
        docClass,
        options: rawOpts,
        fontSizePt,
        paperSize,
        twocolumn,
        supportsChapters: CHAPTER_CLASSES.has(docClass),
      };
    }
    if (code.includes("\\begin{document}")) {
      break;
    }
  }

  return {
    docClass: "article",
    options: [],
    fontSizePt: "10pt",
    paperSize: "a4paper",
    twocolumn: false,
    supportsChapters: false,
  };
}

/**
 * Compte les `\chapter` / `\chapter*` actifs (hors commentaires et verbatim).
 */
export function countChaptersInSource(source: string): number {
  const lines = source.split(/\r?\n/);
  let count = 0;
  const verbStack: string[] = [];

  for (const rawLine of lines) {
    const code = stripUnescapedComment(rawLine);
    if (verbStack.length > 0) {
      const top = verbStack[verbStack.length - 1]!;
      if (code.includes(`\\end{${top}}`)) {
        verbStack.pop();
      }
      continue;
    }
    const beginM = /\\begin\{([^}\s]+)\}/.exec(code);
    if (beginM && VERBATIM_ENVS.has(beginM[1]!) && !code.includes(`\\end{${beginM[1]!}}`)) {
      verbStack.push(beginM[1]!);
      continue;
    }
    const matches = code.match(/\\chapter\*?(?=\s*(?:\[|\{))/g);
    if (matches) {
      count += matches.length;
    }
  }
  return count;
}

/**
 * Met à jour chirurgicalement `\documentclass[options]{classe}` en préservant
 * BOM, CRLF, commentaires et les autres options existantes.
 * Peut aussi convertir les `\chapter` en `\section` (avec décalage d'un niveau)
 * lors d'un passage vers une classe sans chapitres comme `article`.
 */
export function updateDocumentClassInSource(
  source: string,
  updates: {
    docClass?: string;
    fontSizePt?: LatexFontSizeOption;
    paperSize?: LatexPaperSizeOption;
    twocolumn?: boolean;
    convertChaptersToSections?: boolean;
  },
): string {
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const lines = withoutBom.replace(/\r\n/g, "\n").split("\n");

  let updatedClassLine = false;
  let inBody = false;
  const verbStack: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const { code, comment } = splitCommentSuffix(line);

    if (verbStack.length > 0) {
      const top = verbStack[verbStack.length - 1]!;
      if (code.includes(`\\end{${top}}`)) {
        verbStack.pop();
      }
      continue;
    }

    const beginM = /\\begin\{([^}\s]+)\}/.exec(code);
    if (beginM) {
      if (beginM[1] === "document") {
        inBody = true;
      } else if (VERBATIM_ENVS.has(beginM[1]!) && !code.includes(`\\end{${beginM[1]!}}`)) {
        verbStack.push(beginM[1]!);
        continue;
      }
    }

    if (!updatedClassLine && !inBody) {
      const clsMatch = /^([\s\S]*?)(\\documentclass(?:\s*\[([^\]]*)\])?\s*\{\s*([^}\s]+)\s*\})([\s\S]*)$/.exec(
        code,
      );
      if (clsMatch) {
        const before = clsMatch[1] ?? "";
        const rawOptsStr = clsMatch[3] ?? "";
        const currentClass = clsMatch[4]!.trim();
        const after = clsMatch[5] ?? "";

        let opts = rawOptsStr
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean);

        if (updates.fontSizePt) {
          opts = opts.filter((o) => o !== "10pt" && o !== "11pt" && o !== "12pt");
          opts.unshift(updates.fontSizePt);
        }
        if (updates.paperSize) {
          opts = opts.filter((o) => o !== "a4paper" && o !== "letterpaper");
          const sizePos = opts.findIndex((o) => /^(10|11|12)pt$/.test(o));
          opts.splice(sizePos === -1 ? 0 : sizePos + 1, 0, updates.paperSize);
        }
        if (updates.twocolumn !== undefined) {
          opts = opts.filter((o) => o !== "twocolumn" && o !== "onecolumn");
          if (updates.twocolumn) {
            opts.push("twocolumn");
          }
        }

        const nextClass = updates.docClass?.trim() || currentClass;
        const optPart = opts.length > 0 ? `[${opts.join(",")}]` : "";
        lines[i] = `${before}\\documentclass${optPart}{${nextClass}}${after}${comment}`;
        updatedClassLine = true;
        continue;
      }
    }

    if (updates.convertChaptersToSections && inBody) {
      const nextCode = code.replace(
        /\\(chapter|section|subsection)(\*?)(?=\s*(?:\[|\{))/g,
        (_full, cmd: string, star: string) => {
          const downgraded =
            cmd === "chapter"
              ? "section"
              : cmd === "section"
                ? "subsection"
                : "subsubsection";
          return `\\${downgraded}${star}`;
        },
      );
      if (nextCode !== code) {
        lines[i] = `${nextCode}${comment}`;
      }
    }
  }

  const joined = lines.join(nl);
  return hasBom ? `\uFEFF${joined}` : joined;
}

/**
 * Met à jour ou insère `\title{...}`, `\author{...}`, `\date{...}` dans le préambule.
 */
export function updatePreambleTitleMetadata(
  source: string,
  meta: { title?: string; author?: string; date?: string },
): string {
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  let normalized = withoutBom.replace(/\r\n/g, "\n");

  const beginDocIdx = normalized.indexOf("\\begin{document}");
  const preambleEnd = beginDocIdx !== -1 ? beginDocIdx : normalized.length;
  let preamble = normalized.slice(0, preambleEnd);
  const rest = normalized.slice(preambleEnd);

  const fields: Array<["title" | "author" | "date", string | undefined]> = [
    ["title", meta.title],
    ["author", meta.author],
    ["date", meta.date],
  ];

  const missingCmds: string[] = [];
  for (const [cmd, nextVal] of fields) {
    if (nextVal === undefined) {
      continue;
    }
    const re = new RegExp(`(^[^%\\n]*\\\\${cmd})\\s*\\{`, "m");
    const match = re.exec(preamble);
    if (match && match.index !== undefined) {
      const braceIdx = preamble.indexOf("{", match.index + match[1]!.length);
      const grp = readBalancedBracesAt(preamble, braceIdx);
      if (grp) {
        preamble =
          preamble.slice(0, braceIdx + 1) +
          nextVal +
          preamble.slice(grp.endIdx - 1);
        continue;
      }
    }
    if (nextVal.trim().length > 0) {
      missingCmds.push(`\\${cmd}{${nextVal}}`);
    }
  }

  if (missingCmds.length > 0) {
    const insertBlock = `${missingCmds.join("\n")}\n`;
    preamble = preamble.endsWith("\n")
      ? `${preamble}${insertBlock}`
      : `${preamble}\n${insertBlock}`;
  }

  normalized = `${preamble}${rest}`;
  const out = nl === "\r\n" ? normalized.replace(/\n/g, "\r\n") : normalized;
  return hasBom ? `\uFEFF${out}` : out;
}

/**
 * Règle rapidement les marges du document (`geometry`) si aucun `wathiqa-theme.tex` ne les contrôle.
 */
export function updatePreambleMarginsQuick(source: string, marginsCm: number): string {
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const normalized = withoutBom.replace(/\r\n/g, "\n");
  const valStr = `${Number(marginsCm.toFixed(2))}cm`;

  const lines = normalized.split("\n");
  let foundGeometry = false;
  let beginDocLine = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const { code, comment } = splitCommentSuffix(lines[i]!);
    if (code.includes("\\begin{document}")) {
      beginDocLine = i;
      break;
    }
    const geoM = /^(\s*)\\usepackage(?:\s*\[([^\]]*)\])?\s*\{\s*geometry\s*\}(\s*)$/.exec(
      code,
    );
    if (geoM) {
      foundGeometry = true;
      const indent = geoM[1] ?? "";
      const rawOpts = geoM[2] ?? "";
      const after = geoM[3] ?? "";
      if (rawOpts.trim()) {
        if (/\bmargin\s*=/.test(rawOpts)) {
          const nextOpts = rawOpts.replace(/\bmargin\s*=\s*[^,\]]+/, `margin=${valStr}`);
          lines[i] = `${indent}\\usepackage[${nextOpts}]{geometry}${after}${comment}`;
        } else {
          lines[i] = `${indent}\\usepackage[margin=${valStr}, ${rawOpts.trim()}]{geometry}${after}${comment}`;
        }
      } else {
        lines[i] = `${indent}\\usepackage[margin=${valStr}]{geometry}${after}${comment}`;
      }
      break;
    }
  }

  if (!foundGeometry) {
    lines.splice(beginDocLine, 0, `\\usepackage[margin=${valStr}]{geometry}`);
  }

  const out = lines.join(nl);
  return hasBom ? `\uFEFF${out}` : out;
}

/**
 * Règle rapidement l'interligne du document via `\usepackage{setspace}`.
 */
export function updatePreambleLineSpacingQuick(
  source: string,
  spacing: "single" | "onehalf" | "double",
): string {
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const normalized = withoutBom.replace(/\r\n/g, "\n");

  const cmd =
    spacing === "double"
      ? "\\doublespacing"
      : spacing === "onehalf"
        ? "\\onehalfspacing"
        : "\\singlespacing";

  const lines = normalized.split("\n");
  let hasSetspace = false;
  const filteredLines: string[] = [];
  let inPreamble = true;

  for (const line of lines) {
    const code = stripUnescapedComment(line);
    if (inPreamble && code.includes("\\begin{document}")) {
      if (!hasSetspace) {
        filteredLines.push("\\usepackage{setspace}");
      }
      filteredLines.push(cmd);
      inPreamble = false;
      filteredLines.push(line);
      continue;
    }
    if (inPreamble) {
      if (/\\usepackage(?:\[[^\]]*\])?\{setspace\}/.test(code)) {
        hasSetspace = true;
      }
      if (/^\s*\\(?:single|onehalf|double)spacing\b/.test(code)) {
        continue;
      }
    }
    filteredLines.push(line);
  }

  const out = filteredLines.join(nl);
  return hasBom ? `\uFEFF${out}` : out;
}
