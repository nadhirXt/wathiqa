import { writeZipEntries } from "./zipWriter.ts";

export interface DocxExportOptions {
  fileName?: string;
  defaultTitle?: string;
  defaultAuthor?: string;
}

export interface DocxExportStats {
  headings: number;
  paragraphs: number;
  lists: number;
  tables: number;
  equations: number;
  footnotes: number;
  hasArabic: boolean;
}

export interface DocxExportResult {
  bytes: Uint8Array;
  suggestedFileName: string;
  stats: DocxExportStats;
}

interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  mono?: boolean;
  sup?: boolean;
  sub?: boolean;
  rtl?: boolean;
  math?: boolean;
  footnoteId?: number;
}

interface FootnoteItem {
  id: number;
  runs: InlineRun[];
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

function hasArabicText(text: string): boolean {
  return ARABIC_RE.test(text);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripLatexComments(src: string): string {
  return src
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*%/.test(line)) return "";
      let out = "";
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "%") {
          let bs = 0;
          for (let j = i - 1; j >= 0 && line[j] === "\\"; j--) bs++;
          if (bs % 2 === 0) break;
        }
        out += line[i];
      }
      return out;
    })
    .join("\n");
}

function readBalanced(
  src: string,
  start: number,
  openChar: string,
  closeChar: string,
): { value: string; nextIndex: number } | null {
  if (src[start] !== openChar) return null;
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return { value: src.slice(start + 1, i), nextIndex: i + 1 };
      }
    }
    i++;
  }
  return null;
}

function skipWs(src: string, start: number): number {
  let i = start;
  while (i < src.length && /\s/.test(src[i] ?? "")) i++;
  return i;
}

function extractCommandArg(src: string, cmdName: string): string {
  const re = new RegExp(`\\\\${cmdName}(?![A-Za-z])\\s*`);
  const m = re.exec(src);
  if (!m) return "";
  const arg = readBalanced(src, m.index + m[0].length, "{", "}");
  return arg ? arg.value.trim() : "";
}

function unescapeLatexText(raw: string): string {
  return raw
    .replace(/\\\\/g, " ")
    .replace(/\\textbackslash(?:\{\}|\s*)/g, "\\")
    .replace(/\\texteuro(?:\{\}|\s*)/g, "€")
    .replace(/\\textdegree(?:\{\}|\s*)/g, "°")
    .replace(/\\LaTeX(?:\{\}|\s*)/g, "LaTeX")
    .replace(/\\TeX(?:\{\}|\s*)/g, "TeX")
    .replace(/\\([%&#_${}])/g, "$1")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/``/g, "«\u00A0")
    .replace(/''/g, "\u00A0»")
    .replace(/~/g, " ")
    .replace(/\\,/g, " ")
    .replace(/\\;/g, " ")
    .replace(/\\quad\b|\\qquad\b/g, "  ");
}

function renderPlainLatex(raw: string): string {
  let out = raw;
  out = out.replace(/\\(?:textbf|textit|emph|underline|texttt|ar|fr|small|large|Large|LARGE|bfseries|scshape|color\{[^}]*\})/g, "");
  out = out.replace(/\\foreignlanguage\{[^}]*\}/g, "");
  out = out.replace(/\\(?:label|ref|pageref|eqref)\{([^}]*)\}/g, (_m, k: string) => `[${k}]`);
  out = out.replace(/\\(?:ac|acs|acl|acf|acp|cite|citep|citet)\{([^}]*)\}/g, (_m, k: string) => k);
  out = out.replace(/[{}]/g, "");
  return unescapeLatexText(out).replace(/\s+/g, " ").trim();
}

function parseInlineRuns(
  raw: string,
  inherited: Omit<InlineRun, "text" | "footnoteId">,
  footnotes: FootnoteItem[],
  stats: DocxExportStats,
  acronymsMap: Map<string, string>,
): InlineRun[] {
  const runs: InlineRun[] = [];
  let buf = "";

  const flush = () => {
    if (!buf) return;
    const text = unescapeLatexText(buf);
    buf = "";
    if (!text) return;
    if (hasArabicText(text)) stats.hasArabic = true;
    runs.push({ ...inherited, text, rtl: inherited.rtl || hasArabicText(text) });
  };

  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === "$") {
      flush();
      const end = raw.indexOf("$", i + 1);
      if (end > i) {
        const mathContent = raw.slice(i + 1, end).trim();
        if (mathContent) {
          runs.push({ ...inherited, text: mathContent, math: true, italic: true });
        }
        i = end + 1;
        continue;
      }
      buf += ch;
      i++;
      continue;
    }

    if (ch === "\\") {
      const nextCh = raw[i + 1] ?? "";
      if (
        nextCh === "%" ||
        nextCh === "&" ||
        nextCh === "#" ||
        nextCh === "_" ||
        nextCh === "$" ||
        nextCh === "{" ||
        nextCh === "}" ||
        nextCh === " " ||
        nextCh === "," ||
        nextCh === ";"
      ) {
        buf += nextCh === "," || nextCh === ";" ? " " : nextCh;
        i += 2;
        continue;
      }
      if (nextCh === "\\") {
        flush();
        runs.push({ ...inherited, text: "\n" });
        i += 2;
        continue;
      }

      const cmdMatch = /^\\([A-Za-z]+)/.exec(raw.slice(i));
      if (!cmdMatch) {
        i++;
        continue;
      }
      const cmd = cmdMatch[1] ?? "";
      let pos = skipWs(raw, i + cmdMatch[0].length);

      if (
        cmd === "textbf" ||
        cmd === "textit" ||
        cmd === "emph" ||
        cmd === "underline" ||
        cmd === "texttt" ||
        cmd === "sout" ||
        cmd === "textsuperscript" ||
        cmd === "textsubscript" ||
        cmd === "ar"
      ) {
        const arg = readBalanced(raw, pos, "{", "}");
        if (arg) {
          flush();
          const nextStyle: Omit<InlineRun, "text" | "footnoteId"> = { ...inherited };
          if (cmd === "textbf") nextStyle.bold = true;
          else if (cmd === "textit" || cmd === "emph") nextStyle.italic = true;
          else if (cmd === "underline") nextStyle.underline = true;
          else if (cmd === "texttt") nextStyle.mono = true;
          else if (cmd === "sout") nextStyle.strike = true;
          else if (cmd === "textsuperscript") nextStyle.sup = true;
          else if (cmd === "textsubscript") nextStyle.sub = true;
          else if (cmd === "ar") nextStyle.rtl = true;
          runs.push(...parseInlineRuns(arg.value, nextStyle, footnotes, stats, acronymsMap));
          i = arg.nextIndex;
          continue;
        }
      }

      if (cmd === "foreignlanguage") {
        const langArg = readBalanced(raw, pos, "{", "}");
        if (langArg) {
          const textArg = readBalanced(raw, skipWs(raw, langArg.nextIndex), "{", "}");
          if (textArg) {
            flush();
            const isAr = langArg.value.trim().toLowerCase() === "arabic";
            runs.push(
              ...parseInlineRuns(
                textArg.value,
                { ...inherited, rtl: inherited.rtl || isAr },
                footnotes,
                stats,
                acronymsMap,
              ),
            );
            i = textArg.nextIndex;
            continue;
          }
        }
      }

      if (cmd === "footnote") {
        const arg = readBalanced(raw, pos, "{", "}");
        if (arg) {
          flush();
          const id = footnotes.length + 1;
          stats.footnotes++;
          const fnRuns = parseInlineRuns(arg.value, {}, footnotes, stats, acronymsMap);
          footnotes.push({ id, runs: fnRuns });
          runs.push({ text: "", footnoteId: id });
          i = arg.nextIndex;
          continue;
        }
      }

      if (cmd === "ac" || cmd === "acs" || cmd === "acl" || cmd === "acf" || cmd === "acp") {
        const arg = readBalanced(raw, pos, "{", "}");
        if (arg) {
          const key = arg.value.trim();
          const resolved = acronymsMap.get(key) ?? key;
          buf += cmd === "acp" ? `${resolved}s` : resolved;
          i = arg.nextIndex;
          continue;
        }
      }

      if (cmd === "cite" || cmd === "citep" || cmd === "citet") {
        if (raw[pos] === "[") {
          const opt = readBalanced(raw, pos, "[", "]");
          if (opt) pos = skipWs(raw, opt.nextIndex);
        }
        const arg = readBalanced(raw, pos, "{", "}");
        if (arg) {
          buf += `[${arg.value.trim()}]`;
          i = arg.nextIndex;
          continue;
        }
      }

      if (cmd === "label" || cmd === "index" || cmd === "noindent" || cmd === "centering") {
        if (cmd === "label" || cmd === "index") {
          const arg = readBalanced(raw, pos, "{", "}");
          if (arg) {
            i = arg.nextIndex;
            continue;
          }
        }
        i = pos;
        continue;
      }

      if (cmd === "ref" || cmd === "eqref" || cmd === "pageref") {
        const arg = readBalanced(raw, pos, "{", "}");
        if (arg) {
          buf += cmd === "eqref" ? `(${arg.value.trim()})` : `[${arg.value.trim()}]`;
          i = arg.nextIndex;
          continue;
        }
      }

      if (cmd === "href") {
        const urlArg = readBalanced(raw, pos, "{", "}");
        if (urlArg) {
          const txtArg = readBalanced(raw, skipWs(raw, urlArg.nextIndex), "{", "}");
          if (txtArg) {
            flush();
            runs.push(...parseInlineRuns(txtArg.value, { ...inherited, underline: true }, footnotes, stats, acronymsMap));
            i = txtArg.nextIndex;
            continue;
          }
        }
      }

      if (cmd === "url") {
        const urlArg = readBalanced(raw, pos, "{", "}");
        if (urlArg) {
          flush();
          runs.push({ ...inherited, text: urlArg.value.trim(), underline: true });
          i = urlArg.nextIndex;
          continue;
        }
      }

      if (cmd === "LaTeX") {
        buf += "LaTeX";
        i = pos;
        continue;
      }
      if (cmd === "TeX") {
        buf += "TeX";
        i = pos;
        continue;
      }
      if (cmd === "texteuro") {
        buf += "€";
        i = pos;
        continue;
      }
      if (cmd === "quad" || cmd === "qquad") {
        buf += "  ";
        i = pos;
        continue;
      }

      // Unknown formatting command with optional braces: unwrap content safely
      const maybeArg = readBalanced(raw, pos, "{", "}");
      if (maybeArg && (cmd === "textcolor" || cmd === "color")) {
        i = maybeArg.nextIndex;
        continue;
      }
      if (maybeArg && cmd === "textsc") {
        flush();
        runs.push(...parseInlineRuns(maybeArg.value, inherited, footnotes, stats, acronymsMap));
        i = maybeArg.nextIndex;
        continue;
      }
      if (cmd === "today") {
        buf += new Date().toISOString().slice(0, 10);
        i = pos;
        continue;
      }

      i += cmdMatch[0].length;
      continue;
    }

    if (ch === "{" || ch === "}") {
      i++;
      continue;
    }
    if (ch === "~") {
      buf += " ";
      i++;
      continue;
    }
    buf += ch;
    i++;
  }

  flush();
  return runs;
}

function renderRunsXml(runs: readonly InlineRun[]): string {
  const parts: string[] = [];
  for (const run of runs) {
    if (run.footnoteId !== undefined) {
      parts.push(`<w:r><w:footnoteReference w:id="${run.footnoteId}"/></w:r>`);
      continue;
    }
    if (run.text === "\n") {
      parts.push("<w:r><w:br/></w:r>");
      continue;
    }
    const rPr: string[] = [];
    if (run.bold) rPr.push("<w:b/>");
    if (run.italic) rPr.push("<w:i/>");
    if (run.underline) rPr.push('<w:u w:val="single"/>');
    if (run.strike) rPr.push("<w:strike/>");
    if (run.sup) rPr.push('<w:vertAlign w:val="superscript"/>');
    if (run.sub) rPr.push('<w:vertAlign w:val="subscript"/>');
    if (run.mono) rPr.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>');
    else if (run.math) rPr.push('<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>');
    if (run.rtl) rPr.push("<w:rtl/>");
    const rPrXml = rPr.length > 0 ? `<w:rPr>${rPr.join("")}</w:rPr>` : "";
    const spaceAttr = /^\s|\s$/.test(run.text) ? ' xml:space="preserve"' : "";
    parts.push(`<w:r>${rPrXml}<w:t${spaceAttr}>${escapeXml(run.text)}</w:t></w:r>`);
  }
  return parts.join("");
}

function renderParagraphXml(
  runs: readonly InlineRun[],
  opts: { style?: string; rtl?: boolean; align?: "left" | "center" | "right" | "both" } = {},
): string {
  const pPr: string[] = [];
  if (opts.style) pPr.push(`<w:pStyle w:val="${opts.style}"/>`);
  const isRtl = opts.rtl ?? runs.some((r) => r.rtl && r.text.trim().length > 0);
  if (isRtl) pPr.push("<w:bidi/>");
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  else if (isRtl) pPr.push('<w:jc w:val="right"/>');
  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join("")}</w:pPr>` : "";
  return `<w:p>${pPrXml}${renderRunsXml(runs)}</w:p>`;
}

function parseTabularXml(
  tabularBody: string,
  footnotes: FootnoteItem[],
  stats: DocxExportStats,
  acronymsMap: Map<string, string>,
): string | null {
  const cleaned = tabularBody
    .replace(/\\(?:toprule|midrule|bottomrule|hline|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\})/g, "")
    .trim();
  if (!cleaned) return null;

  const rawRows = cleaned
    .split(/\\\\(?:\[[^\]]*\])?/)
    .map((r) => r.trim())
    .filter(Boolean);
  if (rawRows.length === 0) return null;

  const rowsXml: string[] = [];
  let maxCols = 0;

  rawRows.forEach((rawRow, rIdx) => {
    const rawCells = rawRow.split(/(?<!\\)&/).map((c) => c.trim());
    let colCount = 0;
    const cellsXml: string[] = [];

    for (const rawCell of rawCells) {
      let span = 1;
      let cellContent = rawCell;
      const mcMatch = /^\\multicolumn\{(\d+)\}\{[^}]*\}/.exec(rawCell);
      if (mcMatch) {
        span = Math.max(1, Number.parseInt(mcMatch[1] ?? "1", 10) || 1);
        const contentArg = readBalanced(rawCell, skipWs(rawCell, mcMatch[0].length), "{", "}");
        if (contentArg) {
          cellContent = contentArg.value.trim();
        }
      }
      colCount += span;
      const runs = parseInlineRuns(
        cellContent,
        rIdx === 0 ? { bold: true } : {},
        footnotes,
        stats,
        acronymsMap,
      );
      const tcPrParts: string[] = [];
      if (span > 1) tcPrParts.push(`<w:gridSpan w:val="${span}"/>`);
      if (rIdx === 0) tcPrParts.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
      const tcPrXml = tcPrParts.length > 0 ? `<w:tcPr>${tcPrParts.join("")}</w:tcPr>` : "";
      cellsXml.push(`<w:tc>${tcPrXml}${renderParagraphXml(runs)}</w:tc>`);
    }

    maxCols = Math.max(maxCols, colCount);
    rowsXml.push(`<w:tr>${cellsXml.join("")}</w:tr>`);
  });

  if (maxCols === 0) return null;
  stats.tables++;
  const tblPr = [
    "<w:tblPr>",
    '<w:tblW w:w="0" w:type="auto"/>',
    "<w:tblBorders>",
    '<w:top w:val="single" w:sz="6" w:space="0" w:color="334155"/>',
    '<w:left w:val="none"/>',
    '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="334155"/>',
    '<w:right w:val="none"/>',
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>',
    '<w:insideV w:val="none"/>',
    "</w:tblBorders>",
    "</w:tblPr>",
  ].join("");
  return `<w:tbl>${tblPr}${rowsXml.join("")}</w:tbl>`;
}

function collectAcronymsMap(tex: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /\\acro\{([^}]+)\}(?:\[([^\]]+)\])?\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tex)) !== null) {
    const key = (m[1] ?? "").trim();
    const shortVal = (m[2] ?? key).trim();
    if (key) map.set(key, shortVal);
  }
  return map;
}

function extractEnvironmentBody(
  src: string,
  envName: string,
  startAfterBegin: number,
): { body: string; nextIndex: number } | null {
  const tokenRe = new RegExp(`\\\\(begin|end)\\{${envName}\\}`, "g");
  tokenRe.lastIndex = startAfterBegin;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(src)) !== null) {
    if (m[1] === "begin") depth++;
    else {
      depth--;
      if (depth === 0) {
        return {
          body: src.slice(startAfterBegin, m.index),
          nextIndex: m.index + m[0].length,
        };
      }
    }
  }
  return null;
}

function buildStylesXml(): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/><w:color w:val="1E3A5F"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:sz w:val="22"/><w:color w:val="475569"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="1E3A5F"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="220" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="1E3A5F"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="180" w:after="60"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/><w:color w:val="0F766E"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="140" w:after="40"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="22"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="480"/></w:pPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360" w:right="360"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="1E3A5F"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>',
    "</w:styles>",
  ].join("");
}

function buildFootnotesXml(footnotes: readonly FootnoteItem[]): string {
  const items = footnotes.map(
    (fn) => `<w:footnote w:id="${fn.id}">${renderParagraphXml(fn.runs)}</w:footnote>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>',
    '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>',
    ...items,
    "</w:footnotes>",
  ].join("");
}

export function exportLatexToDocx(
  texSource: string,
  options: DocxExportOptions = {},
): DocxExportResult {
  const cleaned = stripLatexComments(texSource);
  const beginDocMatch = /\\begin\{document\}/.exec(cleaned);
  const endDocIdx = cleaned.indexOf("\\end{document}");

  const preamble = beginDocMatch ? cleaned.slice(0, beginDocMatch.index) : "";
  const bodyRaw = beginDocMatch
    ? cleaned.slice(
        beginDocMatch.index + beginDocMatch[0].length,
        endDocIdx >= 0 ? endDocIdx : cleaned.length,
      )
    : cleaned;

  const title = renderPlainLatex(extractCommandArg(preamble, "title")) || options.defaultTitle || "";
  const author = renderPlainLatex(extractCommandArg(preamble, "author")) || options.defaultAuthor || "";
  const dateRaw = extractCommandArg(preamble, "date");
  const date = dateRaw === "\\today" ? new Date().toISOString().slice(0, 10) : renderPlainLatex(dateRaw);

  const acronymsMap = collectAcronymsMap(cleaned);
  const footnotes: FootnoteItem[] = [];
  const stats: DocxExportStats = {
    headings: 0,
    paragraphs: 0,
    lists: 0,
    tables: 0,
    equations: 0,
    footnotes: 0,
    hasArabic: false,
  };
  const bodyXml: string[] = [];
  const hasChapters =
    /\\(?:part|chapter)\*?\s*\{/.test(bodyRaw) ||
    /\\documentclass(?:\[[^\]]*\])?\{(?:report|book|memoir)\}/.test(preamble);
  const headingStyleMap: Record<string, string> = hasChapters
    ? {
        part: "Heading1",
        chapter: "Heading1",
        section: "Heading2",
        subsection: "Heading3",
        subsubsection: "Heading4",
      }
    : {
        part: "Heading1",
        chapter: "Heading1",
        section: "Heading1",
        subsection: "Heading2",
        subsubsection: "Heading3",
      };

  const emitBlock = (src: string, forceRtl: boolean) => {
    let i = 0;
    const len = src.length;

    while (i < len) {
      i = skipWs(src, i);
      if (i >= len) break;

      // Display math \[ ... \] or $$ ... $$
      if (src.startsWith("\\[", i) || src.startsWith("$$", i)) {
        const delim = src.startsWith("\\[", i) ? "\\]" : "$$";
        const end = src.indexOf(delim, i + 2);
        if (end > i) {
          const expr = src.slice(i + 2, end).replace(/\s+/g, " ").trim();
          if (expr) {
            stats.equations++;
            bodyXml.push(
              renderParagraphXml([{ text: expr, math: true, italic: true }], {
                align: "center",
              }),
            );
          }
          i = end + delim.length;
          continue;
        }
      }

      // Environments
      const envMatch = /^\\begin\{([A-Za-z*]+)\}/.exec(src.slice(i));
      if (envMatch) {
        const envName = envMatch[1] ?? "";
        let startAfter = i + envMatch[0].length;
        // Skip optional [...] args on environments like table[htbp] or acronym[API]
        const wsAfter = skipWs(src, startAfter);
        if (src[wsAfter] === "[") {
          const opt = readBalanced(src, wsAfter, "[", "]");
          if (opt) startAfter = opt.nextIndex;
        }
        const extracted = extractEnvironmentBody(src, envName, startAfter);
        if (extracted) {
          const { body, nextIndex } = extracted;
          if (envName === "otherlanguage") {
            const langArg = readBalanced(src, skipWs(src, i + envMatch[0].length), "{", "}");
            const isAr = langArg?.value.trim().toLowerCase() === "arabic";
            const innerStart = langArg ? langArg.nextIndex : startAfter;
            const inner = src.slice(innerStart, nextIndex - `\\end{${envName}}`.length);
            if (isAr) stats.hasArabic = true;
            emitBlock(inner, forceRtl || isAr);
          } else if (envName === "abstract" || envName === "tcolorbox" || envName === "quote") {
            const innerParagraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
            for (const para of innerParagraphs) {
              const runs = parseInlineRuns(para.replace(/\n/g, " "), { rtl: forceRtl }, footnotes, stats, acronymsMap);
              if (runs.length > 0) {
                stats.paragraphs++;
                bodyXml.push(renderParagraphXml(runs, { style: "Quote", rtl: forceRtl || undefined }));
              }
            }
          } else if (envName === "itemize" || envName === "enumerate") {
            const items = body.split(/\\item\b/).slice(1);
            items.forEach((rawItem, idx) => {
              const cleanItem = rawItem.replace(/\s+/g, " ").trim();
              if (!cleanItem) return;
              const prefix = envName === "enumerate" ? `${idx + 1}. ` : "• ";
              const runs = [
                { text: prefix, bold: envName === "enumerate", rtl: forceRtl },
                ...parseInlineRuns(cleanItem, { rtl: forceRtl }, footnotes, stats, acronymsMap),
              ];
              stats.lists++;
              bodyXml.push(
                renderParagraphXml(runs, { style: "ListParagraph", rtl: forceRtl || undefined }),
              );
            });
          } else if (envName === "tabular") {
            let tabBody = body;
            const wsCol = skipWs(body, 0);
            if (body[wsCol] === "{") {
              const colSpec = readBalanced(body, wsCol, "{", "}");
              if (colSpec) tabBody = body.slice(colSpec.nextIndex);
            }
            const tblXml = parseTabularXml(tabBody, footnotes, stats, acronymsMap);
            if (tblXml) bodyXml.push(tblXml);
          } else if (envName === "table") {
            const capArg = extractCommandArg(body, "caption");
            if (capArg) {
              const runs = parseInlineRuns(capArg, { bold: true, italic: true, rtl: forceRtl }, footnotes, stats, acronymsMap);
              bodyXml.push(renderParagraphXml(runs, { align: "center" }));
            }
            const tabBegin = /\\begin\{tabular\}/.exec(body);
            if (tabBegin) {
              const tabExtracted = extractEnvironmentBody(
                body,
                "tabular",
                tabBegin.index + tabBegin[0].length,
              );
              if (tabExtracted) {
                let tabBody = tabExtracted.body;
                const wsCol = skipWs(tabBody, 0);
                if (tabBody[wsCol] === "{") {
                  const colSpec = readBalanced(tabBody, wsCol, "{", "}");
                  if (colSpec) tabBody = tabBody.slice(colSpec.nextIndex);
                }
                const tblXml = parseTabularXml(tabBody, footnotes, stats, acronymsMap);
                if (tblXml) bodyXml.push(tblXml);
              }
            }
          } else if (envName === "acronym") {
            const acroRe = /\\acro\{([^}]+)\}(?:\[([^\]]+)\])?\{([^}]+)\}/g;
            let am: RegExpExecArray | null;
            while ((am = acroRe.exec(body)) !== null) {
              const key = (am[1] ?? "").trim();
              const shortVal = (am[2] ?? key).trim();
              const longVal = (am[3] ?? key).trim();
              bodyXml.push(
                renderParagraphXml([
                  { text: `${shortVal} — `, bold: true, rtl: forceRtl },
                  { text: unescapeLatexText(longVal), rtl: forceRtl },
                ]),
              );
            }
          } else if (
            envName === "equation" ||
            envName === "equation*" ||
            envName === "align" ||
            envName === "align*" ||
            envName === "gather" ||
            envName === "gather*"
          ) {
            const expr = body.replace(/\\label\{[^}]*\}/g, "").replace(/\s+/g, " ").trim();
            if (expr) {
              stats.equations++;
              bodyXml.push(
                renderParagraphXml([{ text: expr, math: true, italic: true }], {
                  align: "center",
                }),
              );
            }
          } else if (envName === "center" || envName === "titlepage" || envName === "document") {
            emitBlock(body, forceRtl);
          }
          i = nextIndex;
          continue;
        }
      }

      // \maketitle
      if (src.startsWith("\\maketitle", i)) {
        if (title) {
          const isAr = forceRtl || hasArabicText(title);
          if (isAr) stats.hasArabic = true;
          bodyXml.push(renderParagraphXml([{ text: title, rtl: isAr }], { style: "Title", rtl: isAr }));
        }
        const meta = [author, date].filter(Boolean).join(" — ");
        if (meta) {
          const isAr = forceRtl || hasArabicText(meta);
          bodyXml.push(renderParagraphXml([{ text: meta, rtl: isAr }], { style: "Subtitle", rtl: isAr }));
        }
        i += "\\maketitle".length;
        continue;
      }

      // Headings
      const headMatch = /^\\(part|chapter|section|subsection|subsubsection)\*?\s*/.exec(
        src.slice(i),
      );
      if (headMatch) {
        const levelCmd = headMatch[1] ?? "section";
        const arg = readBalanced(src, i + headMatch[0].length, "{", "}");
        if (arg) {
          const runs = parseInlineRuns(arg.value.trim(), { rtl: forceRtl }, footnotes, stats, acronymsMap);
          stats.headings++;
          bodyXml.push(
            renderParagraphXml(runs, {
              style: headingStyleMap[levelCmd] ?? "Heading2",
              rtl: forceRtl || undefined,
            }),
          );
          i = arg.nextIndex;
          continue;
        }
      }

      // Skip standalone layout commands
      const skipMatch = /^\\(?:tableofcontents|listoffigures|listoftables|clearpage|newpage|pagebreak|maketitle|sloppy|vfill|medskip|smallskip|bigskip|par)\b/.exec(
        src.slice(i),
      );
      if (skipMatch) {
        i += skipMatch[0].length;
        continue;
      }
      if (/^\\vspace\*?\{[^}]*\}/.test(src.slice(i))) {
        const vm = /^\\vspace\*?\{[^}]*\}/.exec(src.slice(i))!;
        i += vm[0].length;
        continue;
      }

      // Regular paragraph up to blank line, next \begin{, display math, or heading
      const rest = src.slice(i);
      const boundary = /\n\s*\n|\\begin\{|\\\[|\$\$|\\(?:part|chapter|section|subsection|subsubsection)\*?\s*\{/.exec(
        rest,
      );
      const chunk = boundary ? rest.slice(0, boundary.index) : rest;
      const normalizedPara = chunk.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
      i += boundary ? boundary.index : rest.length;

      if (normalizedPara) {
        const runs = parseInlineRuns(normalizedPara, { rtl: forceRtl }, footnotes, stats, acronymsMap);
        if (runs.length > 0) {
          stats.paragraphs++;
          bodyXml.push(renderParagraphXml(runs, { rtl: forceRtl || undefined }));
        }
      }
      if (i === len) break;
    }
  };

  emitBlock(bodyRaw, false);

  const hasFootnotes = footnotes.length > 0;
  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    ...(hasFootnotes
      ? [
          '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>',
        ]
      : []),
    "</Types>",
  ].join("");

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>',
    "</Relationships>",
  ].join("");

  const docRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    ...(hasFootnotes
      ? [
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>',
        ]
      : []),
    "</Relationships>",
  ].join("");

  const coreXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    `<dc:title>${escapeXml(title || "Document Wathiqa")}</dc:title>`,
    `<dc:creator>${escapeXml(author || "Wathiqa")}</dc:creator>`,
    "</cp:coreProperties>",
  ].join("");

  const documentXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    "<w:body>",
    ...bodyXml,
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>',
    "</w:body>",
    "</w:document>",
  ].join("");

  const zipEntries = [
    { path: "[Content_Types].xml", data: contentTypesXml },
    { path: "_rels/.rels", data: rootRelsXml },
    { path: "docProps/core.xml", data: coreXml },
    { path: "word/styles.xml", data: buildStylesXml() },
    { path: "word/_rels/document.xml.rels", data: docRelsXml },
    { path: "word/document.xml", data: documentXml },
    ...(hasFootnotes ? [{ path: "word/footnotes.xml", data: buildFootnotesXml(footnotes) }] : []),
  ];

  const baseName = (options.fileName ?? "document.tex")
    .replace(/\.tex$/i, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-");

  return {
    bytes: writeZipEntries(zipEntries),
    suggestedFileName: `${baseName || "document"}.docx`,
    stats,
  };
}
