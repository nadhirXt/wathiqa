import {
  transpileFigureLatex,
  transpileTableLatex,
  transpileWordInteractiveFigure,
  type FigureAlignment,
  type TableCellSpec,
  type TableColumnAlign,
  type TableStyleMode,
  type WordGridImageSlot,
  type WordImageLayoutMode,
} from "../../../packages/transpilers/index.ts";
import {
  analyzeDocumentLanguages,
  detectTextScriptDirection,
  type BilingualLanguageCode,
} from "./latexBilingual.ts";
import { isVerticalSpacingDirective } from "./latexSpacing.ts";
import {
  isPageNumberingDirectiveLine,
  isSetCounterPageLine,
  parsePageNumberingLatex,
} from "./latexPageNumbering.ts";

export interface TiptapMarkJson {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TiptapJsonNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapJsonNode[];
  marks?: TiptapMarkJson[];
  text?: string;
}

export interface LatexDocumentEnvelope {
  hasBom: boolean;
  lineEnding: "\n" | "\r\n";
  hasDocumentEnv: boolean;
  preamblePrefix: string;
  postambleSuffix: string;
  trailingSep: string;
  wasEmptyBody: boolean;
  titlePreview: {
    title: string;
    author: string;
    date: string;
  };
  preambleLineCount: number;
  detectedMainLang: BilingualLanguageCode;
  supportsBabelBidi: boolean;
}

export interface ParsedLatexTiptapDoc {
  doc: TiptapJsonNode;
  envelope: LatexDocumentEnvelope;
}

const META_ATTR_KEYS = new Set([
  "origRaw",
  "leadingSep",
  "origFingerprint",
  "sourceLine",
  "dirMode",
  "blockLang",
]);

function normalizeFingerprintValue(val: unknown): unknown {
  if (val === null || val === undefined) {
    return undefined;
  }
  if (Array.isArray(val)) {
    return val
      .map((item) => normalizeFingerprintValue(item))
      .filter((x) => x !== undefined);
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    const out: Record<string, unknown> = {};
    for (const k of sortedKeys) {
      if (META_ATTR_KEYS.has(k)) {
        continue;
      }
      const v = normalizeFingerprintValue(obj[k]);
      if (v !== undefined) {
        out[k] = v;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return val;
}

function normalizeNodeForFingerprint(node: TiptapJsonNode): Record<string, unknown> {
  const out: Record<string, unknown> = { type: node.type };

  if (node.text !== undefined) {
    out.text = node.text;
  }

  if (node.attrs) {
    const rawAttrs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.attrs)) {
      if (META_ATTR_KEYS.has(k)) {
        continue;
      }
      if (k === "colspan" && v === 1) continue;
      if (k === "rowspan" && v === 1) continue;
      if ((k === "starred" || k === "addToToc" || k === "colwidth") && (v === false || v === null)) {
        continue;
      }
      if ((k === "shortTitle" || k === "label") && (v === "" || v === null)) {
        continue;
      }
      if (k === "textAlign" && (v === null || v === "left")) {
        continue;
      }
      if (k === "dir" && (v === null || v === "auto")) {
        continue;
      }
      if (node.type === "figureBlock") {
        if (k === "layoutMode" && v === "fixed") continue;
        if (k === "alignment" && v === "center") continue;
        if (k === "wrapSide" && v === "r") continue;
        if (k === "gridItemsJson" && v === "") continue;
        if (k === "freeXCm" && v === 3) continue;
        if (k === "freeYCm" && v === 5) continue;
        if (k === "freeLayer" && v === "front") continue;
      }
      if (v !== null && v !== undefined) {
        rawAttrs[k] = v;
      }
    }
    const cleanAttrs = normalizeFingerprintValue(rawAttrs);
    if (cleanAttrs !== undefined) {
      out.attrs = cleanAttrs;
    }
  }

  if (node.marks && node.marks.length > 0) {
    const sortedMarks = [...node.marks]
      .map((m) => ({
        type: m.type,
        ...(normalizeFingerprintValue(m.attrs) !== undefined
          ? { attrs: normalizeFingerprintValue(m.attrs) }
          : {}),
      }))
      .sort((a, b) => a.type.localeCompare(b.type));
    out.marks = sortedMarks;
  }

  if (node.content && node.content.length > 0) {
    out.content = node.content.map((child) => normalizeNodeForFingerprint(child));
  }

  return out;
}

/**
 * Calcule une empreinte structurelle canonique d'un nœud TipTap (indépendante des
 * valeurs par défaut ajoutées par ProseMirror et excluant les métadonnées `origRaw`).
 */
export function computeNodeFingerprint(node: TiptapJsonNode): string {
  return JSON.stringify(normalizeNodeForFingerprint(node));
}

function attachPreserveAttrs(
  node: TiptapJsonNode,
  origRaw: string,
  leadingSep: string,
  sourceLine: number,
): TiptapJsonNode {
  const fp = computeNodeFingerprint(node);
  return {
    ...node,
    attrs: {
      ...(node.attrs ?? {}),
      origRaw,
      leadingSep,
      origFingerprint: fp,
      sourceLine,
    },
  };
}

const LATEX_ESCAPE_MAP: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "#": "\\#",
  "$": "\\$",
  "%": "\\%",
  "&": "\\&",
  "_": "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/**
 * Échappe les caractères spéciaux LaTeX dans du texte brut saisi en Mode Visuel (en une seule passe).
 */
export function escapeLatexPlainText(text: string): string {
  return text.replace(/[\\#$%&_{}~^]/g, (ch) => LATEX_ESCAPE_MAP[ch] ?? ch);
}

const NO_ARG_SPACE_SAFE_MACROS = new Set([
  "LaTeX",
  "TeX",
  "LaTeXe",
  "XeLaTeX",
  "LuaLaTeX",
  "BibTeX",
  "today",
]);

/**
 * Sérialise du texte saisi en Mode Visuel en conservant les commandes LaTeX
 * explicites (`\LaTeX`, `\TeX`, `\today`, `\cmd{...}`) tout en échappant le texte ordinaire.
 */
export function serializeVisualPlainText(text: string): string {
  let out = "";
  let plainBuf = "";
  let i = 0;

  const flushPlain = () => {
    if (plainBuf) {
      out += escapeLatexPlainText(plainBuf);
      plainBuf = "";
    }
  };

  while (i < text.length) {
    if (text[i] === "\\" && i + 1 < text.length && /[A-Za-z@]/.test(text[i + 1]!)) {
      const cmdMatch = /^\\([A-Za-z@]+\*?)/.exec(text.slice(i));
      if (cmdMatch) {
        flushPlain();
        const cmdName = cmdMatch[1]!;
        let cursor = i + cmdMatch[0].length;
        let consumedBrace = false;

        while (cursor < text.length) {
          let ws = cursor;
          while (ws < text.length && (text[ws] === " " || text[ws] === "\t")) {
            ws++;
          }
          if (text[ws] === "[") {
            const opt = readOptionalBracketArg(text, ws);
            if (opt) {
              cursor = opt.nextIdx;
              continue;
            }
          }
          if (text[ws] === "{") {
            const grp = readBalancedBraces(text, ws);
            if (grp) {
              cursor = grp.endIdx;
              consumedBrace = true;
              continue;
            }
          }
          break;
        }

        const rawSlice = text.slice(i, cursor);
        if (
          !consumedBrace &&
          NO_ARG_SPACE_SAFE_MACROS.has(cmdName) &&
          cursor < text.length &&
          /[ \t]/.test(text[cursor]!)
        ) {
          out += `${rawSlice}{}`;
        } else {
          out += rawSlice;
        }
        i = cursor;
        continue;
      }
    }
    plainBuf += text[i]!;
    i++;
  }

  flushPlain();
  return out;
}

function isEscapedAt(text: string, idx: number): boolean {
  let bs = 0;
  let j = idx - 1;
  while (j >= 0 && text[j] === "\\") {
    bs++;
    j--;
  }
  return bs % 2 === 1;
}

function findUncommentedToken(source: string, token: string, fromIdx = 0): number {
  let i = fromIdx;
  while (i <= source.length - token.length) {
    const ch = source[i]!;
    if (ch === "%" && !isEscapedAt(source, i)) {
      const nl = source.indexOf("\n", i);
      if (nl === -1) {
        return -1;
      }
      i = nl + 1;
      continue;
    }
    if (source.startsWith(token, i)) {
      const next = source[i + token.length] ?? "";
      if (!/[A-Za-z@]/.test(next)) {
        return i;
      }
    }
    i++;
  }
  return -1;
}

function readBalancedBraces(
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
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { content: text.slice(openIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

function readOptionalBracketArg(
  text: string,
  startIdx: number,
): { content: string; nextIdx: number } | null {
  let i = startIdx;
  while (i < text.length && /[ \t]/.test(text[i]!)) {
    i++;
  }
  if (text[i] !== "[") {
    return null;
  }
  let depth = 0;
  const openIdx = i;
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
        return {
          content: text.slice(openIdx + 1, i),
          nextIdx: i + 1,
        };
      }
    }
  }
  return null;
}

const VERBATIM_ENV_NAMES = new Set([
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
  "comment",
]);

function findMatchingEndEnv(body: string, envName: string, afterBeginIdx: number): number {
  const isVerbatim = VERBATIM_ENV_NAMES.has(envName);
  const beginTag = `\\begin{${envName}}`;
  const endTag = `\\end{${envName}}`;
  let depth = 1;
  let i = afterBeginIdx;

  while (i < body.length) {
    if (!isVerbatim && body[i] === "%" && !isEscapedAt(body, i)) {
      const nl = body.indexOf("\n", i);
      if (nl === -1) {
        break;
      }
      i = nl + 1;
      continue;
    }
    if (!isVerbatim && body.startsWith(beginTag, i)) {
      depth++;
      i += beginTag.length;
      continue;
    }
    if (body.startsWith(endTag, i)) {
      depth--;
      if (depth === 0) {
        return i + endTag.length;
      }
      i += endTag.length;
      continue;
    }
    i++;
  }
  return -1;
}

function findClosingDollarMath(text: string, startIdx: number, doubleDollar: boolean): number {
  let i = startIdx;
  while (i < text.length) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (doubleDollar) {
      if (text.startsWith("$$", i)) {
        return i + 2;
      }
    } else if (text[i] === "$") {
      return i + 1;
    }
    i++;
  }
  return -1;
}

function findClosingBracketMath(text: string, startIdx: number, endMarker: string): number {
  let i = startIdx;
  while (i < text.length) {
    if (text[i] === "\\" && !text.startsWith(endMarker, i)) {
      i += 2;
      continue;
    }
    if (text.startsWith(endMarker, i)) {
      return i + endMarker.length;
    }
    i++;
  }
  return -1;
}

const INLINE_FORMAT_MAP: Record<string, string> = {
  textbf: "bold",
  textit: "italic",
  emph: "italic",
  underline: "underline",
  texttt: "code",
  sout: "strike",
  textsuperscript: "superscript",
  textsubscript: "subscript",
};

const FONT_FAMILY_CMD_MAP: Record<string, "serif" | "sans" | "smallcaps"> = {
  textrm: "serif",
  textsf: "sans",
  textsc: "smallcaps",
};

const LATEX_FONT_SIZE_CMDS = new Set([
  "tiny",
  "scriptsize",
  "footnotesize",
  "small",
  "normalsize",
  "large",
  "Large",
  "LARGE",
  "huge",
  "Huge",
]);

const NAMED_LATEX_COLOR_HEX: Record<string, string> = {
  black: "#0F172A",
  white: "#FFFFFF",
  red: "#DC2626",
  blue: "#2563EB",
  green: "#16A34A",
  orange: "#EA580C",
  yellow: "#FACC15",
  purple: "#9333EA",
  violet: "#7C3AED",
  teal: "#0D9488",
  cyan: "#0891B2",
  magenta: "#DB2777",
  gray: "#64748B",
  darkgray: "#334155",
  lightgray: "#CBD5E1",
};

let activeNamedColorLookup: Record<string, string> = {};
let activeHexToColorNameLookup: Record<string, string> = {};

function parseLatexColorSpec(modelOpt: string | null, rawColor: string): string | null {
  const clean = rawColor.trim();
  if (!clean) return null;
  if (modelOpt?.trim().toUpperCase() === "HTML" || /^[0-9A-Fa-f]{6}$/.test(clean)) {
    return `#${clean.replace(/^#/, "").toUpperCase()}`;
  }
  const customNamed =
    activeNamedColorLookup[clean] ?? activeNamedColorLookup[clean.toLowerCase()];
  if (customNamed) {
    return customNamed;
  }
  const named = NAMED_LATEX_COLOR_HEX[clean.toLowerCase()];
  return named ?? null;
}

function mergeLatexStyleMarks(
  activeMarks: readonly TiptapMarkJson[],
  patch: Record<string, string>,
): TiptapMarkJson[] {
  const existing = activeMarks.find((m) => m.type === "latexTextStyle");
  const mergedAttrs = {
    ...(existing?.attrs ?? {}),
    ...patch,
  };
  return [
    ...activeMarks.filter((m) => m.type !== "latexTextStyle"),
    { type: "latexTextStyle", attrs: mergedAttrs },
  ];
}

function mergeAdjacentTextNodes(nodes: TiptapJsonNode[]): TiptapJsonNode[] {
  const out: TiptapJsonNode[] = [];
  for (const node of nodes) {
    if (node.type === "text" && node.text === "") {
      continue;
    }
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.type === "text" &&
      node.type === "text" &&
      JSON.stringify(prev.marks ?? []) === JSON.stringify(node.marks ?? [])
    ) {
      prev.text = (prev.text ?? "") + (node.text ?? "");
    } else {
      out.push(node);
    }
  }
  return out;
}

/**
 * Parse du texte LaTeX inline en nœuds inline TipTap (texte + marks, `hardBreak`,
 * `inlineMath`, `inlineLatexRaw`).
 */
export function parseInlineLatexToTiptap(
  raw: string,
  activeMarks: readonly TiptapMarkJson[] = [],
): TiptapJsonNode[] {
  const out: TiptapJsonNode[] = [];
  let plainBuf = "";
  let i = 0;

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      out.push({
        type: "text",
        text: plainBuf,
        ...(activeMarks.length > 0 ? { marks: [...activeMarks] } : {}),
      });
      plainBuf = "";
    }
  };

  while (i < raw.length) {
    const ch = raw[i]!;

    // Commentaire en fin de ligne dans un paragraphe multi-ligne -> inlineLatexRaw
    if (ch === "%") {
      flushPlain();
      const nl = raw.indexOf("\n", i);
      const commentEnd = nl === -1 ? raw.length : nl;
      out.push({
        type: "inlineLatexRaw",
        attrs: { rawLatex: raw.slice(i, commentEnd) },
      });
      i = commentEnd;
      continue;
    }

    // Saut de ligne simple dans un paragraphe LaTeX = espace en rendu Word
    if (ch === "\n") {
      plainBuf += " ";
      i++;
      while (i < raw.length && (raw[i] === " " || raw[i] === "\t")) {
        i++;
      }
      continue;
    }

    // Formule mathématique inline `$...$` (sans `$$`)
    if (ch === "$" && raw[i + 1] !== "$") {
      const endDollar = findClosingDollarMath(raw, i + 1, false);
      if (endDollar !== -1) {
        flushPlain();
        out.push({
          type: "inlineMath",
          attrs: { rawLatex: raw.slice(i, endDollar) },
        });
        i = endDollar;
        continue;
      }
    }

    // Formule mathématique inline `\(...\)`
    if (raw.startsWith("\\(", i)) {
      const endParen = findClosingBracketMath(raw, i + 2, "\\)");
      if (endParen !== -1) {
        flushPlain();
        out.push({
          type: "inlineMath",
          attrs: { rawLatex: raw.slice(i, endParen) },
        });
        i = endParen;
        continue;
      }
    }

    // Espace insécable `~` -> conserver en espace ou inlineLatexRaw
    if (ch === "~") {
      flushPlain();
      out.push({
        type: "inlineLatexRaw",
        attrs: { rawLatex: "~" },
      });
      i++;
      continue;
    }

    if (ch === "\\") {
      // Retour à la ligne forcé `\\` (avec option `[1ex]` éventuelle)
      if (raw[i + 1] === "\\") {
        flushPlain();
        const afterSlash = i + 2;
        const opt = readOptionalBracketArg(raw, afterSlash);
        if (opt) {
          out.push({
            type: "inlineLatexRaw",
            attrs: { rawLatex: raw.slice(i, opt.nextIdx) },
          });
          i = opt.nextIdx;
        } else {
          out.push({ type: "hardBreak" });
          i = afterSlash;
          if (raw[i] === "\n") {
            i++;
            while (i < raw.length && (raw[i] === " " || raw[i] === "\t")) {
              i++;
            }
          }
        }
        continue;
      }

      // Caractères échappés LaTeX simples (`\%`, `\&`, `\_`, `\#`, `\$`, `\{`, `\}`)
      const next = raw[i + 1] ?? "";
      if ("%&_#${}".includes(next)) {
        plainBuf += next;
        i += 2;
        continue;
      }

      // Espace fin `\,` / `\;` / `\ ` -> puce discrète préservée
      if (",;:!".includes(next) || next === " ") {
        flushPlain();
        out.push({
          type: "inlineLatexRaw",
          attrs: { rawLatex: raw.slice(i, i + 2) },
        });
        i += 2;
        continue;
      }

      // Commande `\nom...`
      const cmdMatch = /^\\([A-Za-z@]+\*?)/.exec(raw.slice(i));
      if (cmdMatch) {
        const cmdName = cmdMatch[1]!;
        let cursor = i + cmdMatch[0].length;
        const markType = INLINE_FORMAT_MAP[cmdName];

        if (markType) {
          let ws = cursor;
          while (ws < raw.length && (raw[ws] === " " || raw[ws] === "\t")) {
            ws++;
          }
          if (raw[ws] === "{") {
            const grp = readBalancedBraces(raw, ws);
            if (grp) {
              flushPlain();
              const nextMarks = activeMarks.some((m) => m.type === markType)
                ? activeMarks
                : [...activeMarks, { type: markType }];
              out.push(...parseInlineLatexToTiptap(grp.content, nextMarks));
              i = grp.endIdx;
              continue;
            }
          }
        }

        // Famille locale `\textrm{...}`, `\textsf{...}`, `\textsc{...}`
        const familyTag = FONT_FAMILY_CMD_MAP[cmdName];
        if (familyTag) {
          let ws = cursor;
          while (ws < raw.length && (raw[ws] === " " || raw[ws] === "\t")) ws++;
          if (raw[ws] === "{") {
            const grp = readBalancedBraces(raw, ws);
            if (grp) {
              flushPlain();
              const nextMarks = mergeLatexStyleMarks(activeMarks, { fontFamily: familyTag });
              out.push(...parseInlineLatexToTiptap(grp.content, nextMarks));
              i = grp.endIdx;
              continue;
            }
          }
        }

        // Couleur texte `\textcolor[HTML]{RRGGBB}{...}` ou `\textcolor{red}{...}`
        if (cmdName === "textcolor" || cmdName === "colorbox") {
          let ws = cursor;
          while (ws < raw.length && (raw[ws] === " " || raw[ws] === "\t")) ws++;
          const modelOpt = raw[ws] === "[" ? readOptionalBracketArg(raw, ws) : null;
          if (modelOpt) ws = modelOpt.nextIdx;
          while (ws < raw.length && (raw[ws] === " " || raw[ws] === "\t")) ws++;
          const clrGrp = raw[ws] === "{" ? readBalancedBraces(raw, ws) : null;
          if (clrGrp) {
            let ws2 = clrGrp.endIdx;
            while (ws2 < raw.length && (raw[ws2] === " " || raw[ws2] === "\t")) ws2++;
            const txtGrp = raw[ws2] === "{" ? readBalancedBraces(raw, ws2) : null;
            const resolvedHex = parseLatexColorSpec(modelOpt?.content ?? null, clrGrp.content);
            if (txtGrp && resolvedHex) {
              flushPlain();
              const nextMarks = mergeLatexStyleMarks(
                activeMarks,
                cmdName === "textcolor"
                  ? { color: resolvedHex }
                  : { highlight: resolvedHex },
              );
              out.push(...parseInlineLatexToTiptap(txtGrp.content, nextMarks));
              i = txtGrp.endIdx;
              continue;
            }
          }
        }

        // Lien `\href{url}{texte}`
        if (cmdName === "href") {
          let ws1 = cursor;
          while (ws1 < raw.length && (raw[ws1] === " " || raw[ws1] === "\t")) ws1++;
          const urlGrp = raw[ws1] === "{" ? readBalancedBraces(raw, ws1) : null;
          if (urlGrp) {
            let ws2 = urlGrp.endIdx;
            while (ws2 < raw.length && (raw[ws2] === " " || raw[ws2] === "\t")) ws2++;
            const lblGrp = raw[ws2] === "{" ? readBalancedBraces(raw, ws2) : null;
            if (lblGrp) {
              flushPlain();
              const nextMarks = [
                ...activeMarks.filter((m) => m.type !== "link"),
                { type: "link", attrs: { href: urlGrp.content.trim() } },
              ];
              out.push(...parseInlineLatexToTiptap(lblGrp.content, nextMarks));
              i = lblGrp.endIdx;
              continue;
            }
          }
        }

        // Toute autre macro inline (`\badgeStatut{...}{...}`, `\cite{...}`, `\ref{...}`, `\ar{...}`...)
        while (true) {
          let ws = cursor;
          while (ws < raw.length && (raw[ws] === " " || raw[ws] === "\t")) ws++;
          if (raw[ws] === "[") {
            const opt = readOptionalBracketArg(raw, ws);
            if (opt) {
              cursor = opt.nextIdx;
              continue;
            }
          }
          if (raw[ws] === "{") {
            const grp = readBalancedBraces(raw, ws);
            if (grp) {
              cursor = grp.endIdx;
              continue;
            }
          }
          break;
        }
        flushPlain();
        out.push({
          type: "inlineLatexRaw",
          attrs: { rawLatex: raw.slice(i, cursor) },
        });
        i = cursor;
        continue;
      }
    }

    // Groupe `{...}` : taille locale `{\large Texte}` ou police locale `{\fontspec{Nom} Texte}`, sinon `inlineLatexRaw`
    if (ch === "{") {
      const grp = readBalancedBraces(raw, i);
      if (grp) {
        const sizeM = /^\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\s+([\s\S]+)$/.exec(
          grp.content,
        );
        if (sizeM && LATEX_FONT_SIZE_CMDS.has(sizeM[1]!)) {
          flushPlain();
          const nextMarks = mergeLatexStyleMarks(activeMarks, { fontSize: sizeM[1]! });
          out.push(...parseInlineLatexToTiptap(sizeM[2]!, nextMarks));
          i = grp.endIdx;
          continue;
        }
        const fontspecPrefix = /^\\fontspec(?=[{\s])/.exec(grp.content);
        if (fontspecPrefix) {
          let fPos = fontspecPrefix[0].length;
          while (fPos < grp.content.length && (grp.content[fPos] === " " || grp.content[fPos] === "\t")) {
            fPos++;
          }
          if (grp.content[fPos] === "{") {
            const fontGrp = readBalancedBraces(grp.content, fPos);
            if (fontGrp) {
              const rawFontName = fontGrp.content.trim();
              const cleanFont = rawFontName.replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim();
              const afterFont = grp.content.slice(fontGrp.endIdx);
              const spaceAfter = /^\s+([\s\S]+)$/.exec(afterFont);
              if (
                cleanFont &&
                cleanFont === rawFontName &&
                cleanFont !== "serif" &&
                cleanFont !== "sans" &&
                cleanFont !== "mono" &&
                cleanFont !== "smallcaps" &&
                spaceAfter?.[1]
              ) {
                flushPlain();
                const nextMarks = mergeLatexStyleMarks(activeMarks, { fontFamily: cleanFont });
                out.push(...parseInlineLatexToTiptap(spaceAfter[1], nextMarks));
                i = grp.endIdx;
                continue;
              }
            }
          }
        }
        flushPlain();
        out.push({
          type: "inlineLatexRaw",
          attrs: { rawLatex: raw.slice(i, grp.endIdx) },
        });
        i = grp.endIdx;
        continue;
      }
    }

    plainBuf += ch;
    i++;
  }

  flushPlain();
  return mergeAdjacentTextNodes(out);
}

const HEADING_LEVEL_BY_CMD: Record<string, 1 | 2 | 3 | 4> = {
  part: 1,
  chapter: 1,
  section: 1,
  subsection: 2,
  subsubsection: 3,
  paragraph: 4,
  subparagraph: 4,
};

const STANDALONE_DIRECTIVES = new Set([
  "maketitle",
  "tableofcontents",
  "listoffigures",
  "listoftables",
  "newpage",
  "clearpage",
  "cleardoublepage",
  "pagebreak",
  "appendix",
  "input",
  "include",
  "bibliography",
  "bibliographystyle",
  "printbibliography",
  "nocite",
  "pagenumbering",
  "setcounter",
  "vspace",
  "vspace*",
  "medskip",
  "bigskip",
  "smallskip",
  "vfill",
  "noindent",
  "par",
  "hfill",
  "hline",
]);

function isDirectiveLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("\\")) {
    return false;
  }
  const m = /^\\([A-Za-z@]+\*?)(?=$|[\s[{])/.exec(trimmed);
  if (!m) {
    return false;
  }
  const cmd = m[1]!;
  if (cmd in HEADING_LEVEL_BY_CMD) {
    return true;
  }
  if (!STANDALONE_DIRECTIVES.has(cmd)) {
    return false;
  }
  // Pour `\noindent` : seulement autonome s'il n'y a rien d'autre sur la ligne
  if (cmd === "noindent") {
    return trimmed === "\\noindent";
  }
  return true;
}

function tryParseListEnvironment(raw: string, ordered: boolean): TiptapJsonNode | null {
  const tag = ordered ? "enumerate" : "itemize";
  const openRe = new RegExp(`^\\\\begin\\{${tag}\\}(\\s*\\[[^\\]]*\\])?`);
  const closeSuffix = `\\end{${tag}}`;
  const openMatch = openRe.exec(raw);
  if (!openMatch || !raw.endsWith(closeSuffix)) {
    return null;
  }
  const inner = raw.slice(openMatch[0].length, raw.length - closeSuffix.length);
  if (/\\begin\{/.test(inner)) {
    return null;
  }

  const lines = inner.split("\n");
  const itemBuffers: string[] = [];
  let hasSeenItem = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (hasSeenItem && itemBuffers.length > 0) {
        itemBuffers[itemBuffers.length - 1] += "\n";
      }
      continue;
    }
    if (/^%/.test(trimmed)) {
      return null;
    }
    const itemMatch = /^\\item(?=\s|$)(\s*\[[^\]]*\])?\s*([\s\S]*)$/.exec(trimmed);
    if (itemMatch) {
      if (itemMatch[1]) {
        // `\item[Etiquette]` -> préserver tel quel en rawLatexBlock pour ne pas perdre le label
        return null;
      }
      hasSeenItem = true;
      itemBuffers.push(itemMatch[2] ?? "");
    } else if (hasSeenItem && itemBuffers.length > 0) {
      itemBuffers[itemBuffers.length - 1] = `${itemBuffers[itemBuffers.length - 1]}\n${trimmed}`;
    } else {
      return null;
    }
  }

  if (itemBuffers.length === 0) {
    return null;
  }

  const listItems: TiptapJsonNode[] = itemBuffers.map((itemRaw) => {
    const inline = parseInlineLatexToTiptap(itemRaw.trim());
    return {
      type: "listItem",
      content: [
        {
          type: "paragraph",
          ...(inline.length > 0 ? { content: inline } : {}),
        },
      ],
    };
  });

  return {
    type: ordered ? "orderedList" : "bulletList",
    content: listItems,
  };
}

function readBalancedBrackets(text: string, openIndex: number): { content: string; endIndex: number } | null {
  if (text[openIndex] !== "[") {
    return null;
  }
  let bracketDepth = 0;
  let braceDepth = 0;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "{") {
      braceDepth++;
    } else if (ch === "}" && braceDepth > 0) {
      braceDepth--;
    } else if (braceDepth === 0) {
      if (ch === "[") {
        bracketDepth++;
      } else if (ch === "]") {
        bracketDepth--;
        if (bracketDepth === 0) {
          return {
            content: text.slice(openIndex + 1, i),
            endIndex: i,
          };
        }
      }
    }
  }
  return null;
}

function tryParseDescriptionEnvironment(raw: string): TiptapJsonNode | null {
  const openRe = /^\\begin\{description\}(\s*\[[^\]]*\])?/;
  const closeSuffix = "\\end{description}";
  const openMatch = openRe.exec(raw);
  if (!openMatch || !raw.endsWith(closeSuffix)) {
    return null;
  }
  const inner = raw.slice(openMatch[0].length, raw.length - closeSuffix.length);
  if (/\\begin\{/.test(inner)) {
    return null;
  }

  const lines = inner.split("\n");
  const entries: Array<{ term: string; details: string }> = [];
  let hasSeenItem = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (hasSeenItem && entries.length > 0) {
        entries[entries.length - 1]!.details += "\n";
      }
      continue;
    }
    if (/^%/.test(trimmed)) {
      return null;
    }
    const itemPrefix = /^\\item\s*/.exec(trimmed);
    if (itemPrefix) {
      const restStart = itemPrefix[0].length;
      if (trimmed[restStart] !== "[") {
        return null;
      }
      const bracket = readBalancedBrackets(trimmed, restStart);
      if (!bracket) {
        return null;
      }
      hasSeenItem = true;
      entries.push({
        term: bracket.content.trim(),
        details: trimmed.slice(bracket.endIndex + 1).trim(),
      });
    } else if (hasSeenItem && entries.length > 0) {
      const cur = entries[entries.length - 1]!;
      cur.details = cur.details ? `${cur.details}\n${trimmed}` : trimmed;
    } else {
      return null;
    }
  }

  if (entries.length === 0) {
    return null;
  }

  const items: TiptapJsonNode[] = entries.map(({ term, details }) => {
    const termInline = parseInlineLatexToTiptap(term.trim());
    const detailsInline = parseInlineLatexToTiptap(details.trim());
    return {
      type: "descriptionItem",
      content: [
        {
          type: "descriptionTerm",
          ...(termInline.length > 0 ? { content: termInline } : {}),
        },
        {
          type: "descriptionDetails",
          ...(detailsInline.length > 0 ? { content: detailsInline } : {}),
        },
      ],
    };
  });

  return {
    type: "descriptionList",
    content: items,
  };
}

function tryParseSimpleTable(raw: string): TiptapJsonNode | null {
  if (/\\(?:multirow|multicolumn|cmidrule|cline|tabularx|longtable|parbox|footnote|captionof)\b/.test(raw)) {
    return null;
  }

  let wrapInTableEnv = false;
  let placement = "htbp";
  let caption = "";
  let label = "";

  const tableEnvMatch = /^\\begin\{(table\*?)\}(?:\s*\[([^\]]*)\])?([\s\S]*)\\end\{\1\}$/.exec(
    raw,
  );
  let tabularBlock = raw;
  if (tableEnvMatch) {
    wrapInTableEnv = true;
    placement = tableEnvMatch[2]?.trim() || "htbp";
    const outerBody = tableEnvMatch[3] ?? "";

    const capStart = outerBody.search(/\\caption\s*\{/);
    if (capStart !== -1) {
      const braceAt = outerBody.indexOf("{", capStart);
      const grp = readBalancedBraces(outerBody, braceAt);
      if (grp) {
        caption = grp.content.trim();
      }
    }
    const lblMatch = /\\label\s*\{([^}]+)\}/.exec(outerBody);
    if (lblMatch?.[1]) {
      label = lblMatch[1].trim();
    }

    const tabMatch = /\\begin\{tabular\}\s*\{[^}]*\}[\s\S]*\\end\{tabular\}/.exec(
      outerBody,
    );
    if (!tabMatch) {
      return null;
    }
    tabularBlock = tabMatch[0];
  }

  const tabInnerMatch = /^\\begin\{tabular\}\s*\{([lcr|\s]+)\}([\s\S]*)\\end\{tabular\}$/.exec(
    tabularBlock.trim(),
  );
  if (!tabInnerMatch) {
    return null;
  }

  const colSpecRaw = tabInnerMatch[1]!.replace(/[^lcr]/g, "");
  if (!colSpecRaw || colSpecRaw.length > 12) {
    return null;
  }
  const colAligns = colSpecRaw.split("") as TableColumnAlign[];
  const tableStyle: TableStyleMode = /\\(toprule|midrule|bottomrule)\b/.test(
    tabularBlock,
  )
    ? "booktabs"
    : "plain";

  const bodyLines = tabInnerMatch[2]!
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 0 &&
        !l.startsWith("%") &&
        !/^\\(?:toprule|midrule|bottomrule|hline)$/.test(l),
    );

  // Vérifier si `midrule` apparaît juste après la première rangée pour détecter les en-têtes
  const rawInnerText = tabInnerMatch[2]!;
  const hasMidrule = /\\midrule\b/.test(rawInnerText);
  const firstHlineOrMid = rawInnerText.indexOf("\\midrule");
  let headerRows = hasMidrule && firstHlineOrMid !== -1 ? 1 : 0;
  if (!hasMidrule && /\\hline\b/.test(rawInnerText) && bodyLines.length > 1) {
    headerRows = 1;
  }

  const logicalRows: string[] = [];
  let accum = "";
  for (const line of bodyLines) {
    accum = accum ? `${accum} ${line}` : line;
    if (/\\\\\s*$/.test(accum)) {
      logicalRows.push(accum.replace(/\\\\\s*$/, "").trim());
      accum = "";
    }
  }
  if (accum.trim()) {
    logicalRows.push(accum.trim());
  }

  if (logicalRows.length === 0 || logicalRows.length > 30) {
    return null;
  }

  const rows: TiptapJsonNode[] = [];
  for (let r = 0; r < logicalRows.length; r++) {
    const rawCells = splitLatexTableRowCells(logicalRows[r]!);
    if (!rawCells || rawCells.length !== colAligns.length) {
      return null;
    }

    const rowNodes: TiptapJsonNode[] = [];
    for (let c = 0; c < rawCells.length; c++) {
      const cellInline = parseInlineLatexToTiptap(rawCells[c]!.trim());
      // Si la cellule contient une macro non triviale, garder le tableau entier en rawLatexBlock
      if (cellInline.some((n) => n.type === "inlineLatexRaw")) {
        return null;
      }
      rowNodes.push({
        type: r < headerRows ? "tableHeader" : "tableCell",
        content: [
          {
            type: "paragraph",
            ...(cellInline.length > 0 ? { content: cellInline } : {}),
          },
        ],
      });
    }
    rows.push({ type: "tableRow", content: rowNodes });
  }

  return {
    type: "table",
    attrs: {
      tableStyle,
      wrapInTableEnv,
      placement,
      caption,
      label,
      colAligns: colAligns.join(""),
    },
    content: rows,
  };
}

function splitLatexTableRowCells(row: string): string[] | null {
  const cells: string[] = [];
  let start = 0;
  let braceDepth = 0;
  let inInlineMath = false;

  for (let i = 0; i < row.length; i++) {
    const ch = row[i]!;
    if (ch === "\\" && i + 1 < row.length) {
      i++;
      continue;
    }
    if (ch === "$") {
      inInlineMath = !inInlineMath;
      continue;
    }
    if (!inInlineMath) {
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === "&" && braceDepth === 0) {
        cells.push(row.slice(start, i));
        start = i + 1;
      }
    }
  }
  cells.push(row.slice(start));
  return cells;
}

function extractCaptionAndLabel(body: string): { caption: string; label: string } {
  let caption = "";
  const capStart = body.search(/\\(?:caption|captionof\s*\{\s*figure\s*\})\s*\{/);
  if (capStart !== -1) {
    const afterCmd = body.slice(capStart).replace(/^\\captionof\s*\{\s*figure\s*\}/, "\\caption");
    const braceAt = afterCmd.indexOf("{");
    const grp = readBalancedBraces(afterCmd, braceAt);
    if (grp) {
      caption = grp.content.trim();
    }
  }
  const lblMatch = /\\label\s*\{([^}]+)\}/.exec(body);
  const label = lblMatch?.[1]?.trim() ?? "";
  return { caption, label };
}

function tryParseSimpleFigure(raw: string): TiptapJsonNode | null {
  if (/\\begin\{(?:minipage|tikzpicture|tabular)\b/.test(raw)) {
    return null;
  }
  const envMatch = /^\\begin\{(figure\*?)\}(?:\s*\[([^\]]*)\])?([\s\S]*)\\end\{\1\}$/.exec(
    raw,
  );
  if (!envMatch) {
    return null;
  }
  const placement = envMatch[2]?.trim() || "htbp";
  const body = envMatch[3] ?? "";

  // Mode 3 : Grille côte à côte (`subfigure`)
  if (/\\begin\{subfigure\}/.test(body)) {
    const subMatches = [
      ...body.matchAll(/\\begin\{subfigure\}(?:\[[^\]]*\])?\{[^}]*\}([\s\S]*?)\\end\{subfigure\}/g),
    ];
    if (subMatches.length >= 2 && subMatches.length <= 3) {
      const slots: WordGridImageSlot[] = [];
      let outerBody = body;
      for (const sm of subMatches) {
        outerBody = outerBody.replace(sm[0], "");
        const subInner = sm[1] ?? "";
        const inc = /\\includegraphics(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/.exec(subInner);
        if (!inc) return null;
        const meta = extractCaptionAndLabel(subInner);
        slots.push({
          imagePath: inc[1]!.trim(),
          ...(meta.caption ? { caption: meta.caption } : {}),
          ...(meta.label ? { label: meta.label } : {}),
        });
      }
      const mainMeta = extractCaptionAndLabel(outerBody);
      return {
        type: "figureBlock",
        attrs: {
          imagePath: slots[0]!.imagePath,
          widthFraction: 1,
          caption: mainMeta.caption,
          label: mainMeta.label,
          placement,
          layoutMode: "grid",
          gridItemsJson: JSON.stringify(slots),
        },
      };
    }
    return null;
  }

  const allIncludes = [
    ...body.matchAll(/\\includegraphics(?:\s*\[([^\]]*)\])?\s*\{([^}]+)\}/g),
  ];
  if (allIncludes.length !== 1) {
    return null;
  }

  const inc = allIncludes[0]!;
  const opts = inc[1] ?? "";
  const imagePath = inc[2]!.trim();
  let widthFraction = 0.75;
  const fracMatch = /width\s*=\s*([0-9]*\.?[0-9]+)?\s*\\(?:textwidth|linewidth|columnwidth)/.exec(
    opts,
  );
  if (fracMatch) {
    widthFraction = fracMatch[1]
      ? Math.min(1, Math.max(0.1, parseFloat(fracMatch[1])))
      : 1.0;
  }

  const { caption, label } = extractCaptionAndLabel(body);
  const alignment: FigureAlignment = /\\raggedright\b/.test(body)
    ? "left"
    : /\\raggedleft\b/.test(body)
      ? "right"
      : "center";

  return {
    type: "figureBlock",
    attrs: {
      imagePath,
      widthFraction: Math.round(widthFraction * 100) / 100,
      caption,
      label,
      placement,
      ...(alignment !== "center" ? { alignment } : {}),
    },
  };
}

function tryParseWrapFigure(raw: string): TiptapJsonNode | null {
  const m = /^\\begin\{wrapfigure\}\s*(?:\[[^\]]*\])?\s*\{([lLrR])\}\s*\{([0-9]*\.?[0-9]+)?\s*\\(?:textwidth|linewidth|columnwidth)\}([\s\S]*)\\end\{wrapfigure\}$/.exec(
    raw,
  );
  if (!m) return null;
  const wrapSide = m[1]!.toLowerCase() === "l" ? "l" : "r";
  const widthFraction = m[2] ? Math.min(0.85, Math.max(0.15, parseFloat(m[2]))) : 0.4;
  const body = m[3] ?? "";
  const inc = /\\includegraphics(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/.exec(body);
  if (!inc) return null;
  const { caption, label } = extractCaptionAndLabel(body);
  return {
    type: "figureBlock",
    attrs: {
      imagePath: inc[1]!.trim(),
      widthFraction: Math.round(widthFraction * 100) / 100,
      caption,
      label,
      placement: "H",
      layoutMode: "wrap",
      ...(wrapSide !== "r" ? { wrapSide } : {}),
    },
  };
}

function tryParseFreeTikzFigure(raw: string): TiptapJsonNode | null {
  const isEsoPicFree = raw.includes("wathiqa:free-figure-begin");
  const isLegacyTikzFree = raw.includes("wathiqa-free-figure");
  if (!isEsoPicFree && !isLegacyTikzFree) return null;

  const esoPosMatch = /\\put\(\\LenToUnit\{([0-9.]+)cm\}\s*,\s*\\LenToUnit\{-([0-9.]+)cm\}\)/.exec(
    raw,
  );
  const tikzPosMatch = /xshift\s*=\s*([0-9.]+)cm\s*,\s*yshift\s*=\s*-([0-9.]+)cm/.exec(raw);
  const minipageMatch = /\\begin\{minipage\}\{([0-9]*\.?[0-9]+)?\\textwidth\}/.exec(raw);
  const inc = /\\includegraphics(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/.exec(raw);
  if (!inc) return null;

  const posMatch = esoPosMatch ?? tikzPosMatch;
  const freeXCm = posMatch?.[1] ? parseFloat(posMatch[1]) : 3;
  const freeYCm = posMatch?.[2] ? parseFloat(posMatch[2]) : 5;
  const freeLayer: "front" | "behind" =
    raw.includes("\\AddToShipoutPictureBG*") || raw.includes("layer=behind")
      ? "behind"
      : "front";
  const widthFraction = minipageMatch
    ? minipageMatch[1]
      ? Math.min(1, Math.max(0.1, parseFloat(minipageMatch[1])))
      : 1
    : 0.45;
  const { caption, label } = extractCaptionAndLabel(raw);
  return {
    type: "figureBlock",
    attrs: {
      imagePath: inc[1]!.trim(),
      widthFraction: Math.round(widthFraction * 100) / 100,
      caption,
      label,
      placement: "H",
      layoutMode: "free",
      ...(freeXCm !== 3 ? { freeXCm } : {}),
      ...(freeYCm !== 5 ? { freeYCm } : {}),
      ...(freeLayer !== "front" ? { freeLayer } : {}),
    },
  };
}

function tryParseSimpleBlockquote(raw: string): TiptapJsonNode | null {
  const m = /^\\begin\{(quote|quotation|abstract)\}([\s\S]*)\\end\{\1\}$/.exec(raw);
  if (!m) {
    return null;
  }
  const envName = m[1]!;
  const inner = (m[2] ?? "").trim();
  if (!inner || /\\begin\{/.test(inner)) {
    return null;
  }
  const paras = inner.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);
  if (paras.length === 0) {
    return null;
  }
  return {
    type: "blockquote",
    attrs: { quoteEnv: envName },
    content: paras.map((p) => {
      const inline = parseInlineLatexToTiptap(p);
      return {
        type: "paragraph",
        ...(inline.length > 0 ? { content: inline } : {}),
      };
    }),
  };
}

const MATH_ENV_NAMES = new Set([
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "multline",
  "multline*",
]);

function resolveHeadingTiptapLevel(
  command: string,
  supportsChapters: boolean,
): 1 | 2 | 3 | 4 {
  if (supportsChapters) {
    if (command === "part" || command === "chapter") return 1;
    if (command === "section") return 2;
    if (command === "subsection") return 3;
    return 4;
  }
  return HEADING_LEVEL_BY_CMD[command] ?? 1;
}

export type SmartBlockKind =
  | "maketitle"
  | "toc"
  | "lof"
  | "lot"
  | "pagebreak"
  | "appendix"
  | "bibliography"
  | "vspace"
  | "pagenumbering";

function isBibDirectiveLine(line: string): boolean {
  const t = line.trim();
  return /^\\(?:nocite\s*\{[^}]*\}|bibliographystyle\s*\{[^}]*\}|bibliography\s*\{[^}]*\}|printbibliography(?:\s*\[[^\]]*\])?)$/.test(
    t,
  );
}

function classifySmartDirectiveKind(raw: string): SmartBlockKind | null {
  const trimmed = raw.trim();
  if (/^\\maketitle\b/.test(trimmed)) return "maketitle";
  if (/^\\tableofcontents\b/.test(trimmed)) return "toc";
  if (/^\\listoffigures\b/.test(trimmed)) return "lof";
  if (/^\\listoftables\b/.test(trimmed)) return "lot";
  if (/^\\(?:newpage|clearpage|cleardoublepage|pagebreak)\b/.test(trimmed)) {
    return "pagebreak";
  }
  if (/^\\appendix\b/.test(trimmed)) return "appendix";
  if (/^\\(?:bibliography\s*\{|printbibliography\b)/.test(trimmed)) {
    return "bibliography";
  }
  if (isVerticalSpacingDirective(trimmed)) {
    return "vspace";
  }
  if (parsePageNumberingLatex(trimmed) !== null) {
    return "pagenumbering";
  }
  return null;
}

function classifyRawBlock(
  raw: string,
  leadingSep: string,
  sourceLine: number,
  supportsChapters = false,
): TiptapJsonNode {
  // 1. Commentaire autonome `%...`
  if (raw.startsWith("%")) {
    return attachPreserveAttrs(
      {
        type: "rawLatexBlock",
        attrs: { envName: "comment", rawLatex: raw },
      },
      raw,
      leadingSep,
      sourceLine,
    );
  }

  // 2. Maths bloc `$$...$$` ou `\[...\]`
  if (
    (raw.startsWith("$$") && raw.endsWith("$$")) ||
    (raw.startsWith("\\[") && raw.endsWith("\\]"))
  ) {
    return attachPreserveAttrs(
      {
        type: "mathBlock",
        attrs: { rawLatex: raw, envName: raw.startsWith("$$") ? "$$" : "\\[" },
      },
      raw,
      leadingSep,
      sourceLine,
    );
  }

  // 3. Environnement `\begin{envName}...\end{envName}`
  const beginEnvMatch = /^\\begin\{([^}\s]+)\}/.exec(raw);
  if (beginEnvMatch) {
    const envName = beginEnvMatch[1]!;
    if (MATH_ENV_NAMES.has(envName)) {
      return attachPreserveAttrs(
        {
          type: "mathBlock",
          attrs: { rawLatex: raw, envName },
        },
        raw,
        leadingSep,
        sourceLine,
      );
    }
    if (envName === "itemize" || envName === "enumerate") {
      const listNode = tryParseListEnvironment(raw, envName === "enumerate");
      if (listNode) {
        return attachPreserveAttrs(listNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "description") {
      const descNode = tryParseDescriptionEnvironment(raw);
      if (descNode) {
        return attachPreserveAttrs(descNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "quote" || envName === "quotation" || envName === "abstract") {
      const quoteNode = tryParseSimpleBlockquote(raw);
      if (quoteNode) {
        return attachPreserveAttrs(quoteNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "figure" || envName === "figure*") {
      const figNode = tryParseSimpleFigure(raw);
      if (figNode) {
        return attachPreserveAttrs(figNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "wrapfigure") {
      const wrapNode = tryParseWrapFigure(raw);
      if (wrapNode) {
        return attachPreserveAttrs(wrapNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "tikzpicture") {
      const freeFig = tryParseFreeTikzFigure(raw);
      if (freeFig) {
        return attachPreserveAttrs(freeFig, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "table" || envName === "table*" || envName === "tabular") {
      const tblNode = tryParseSimpleTable(raw);
      if (tblNode) {
        return attachPreserveAttrs(tblNode, raw, leadingSep, sourceLine);
      }
    }
    if (envName === "otherlanguage") {
      const olMatch = /^\\begin\{otherlanguage\}\s*\{(arabic|french|english)\}([\s\S]*)\\end\{otherlanguage\}$/.exec(
        raw,
      );
      if (olMatch) {
        const blockLang = olMatch[1] as BilingualLanguageCode;
        const trimmedInner = (olMatch[2] ?? "").trim();
        if (trimmedInner) {
          const innerParsed = splitBodyIntoBlocks(
            trimmedInner,
            sourceLine,
            supportsChapters,
          );
          if (innerParsed.blocks.length === 1) {
            const single = innerParsed.blocks[0]!;
            if (
              single.type === "paragraph" ||
              single.type === "heading" ||
              single.type === "bulletList" ||
              single.type === "orderedList" ||
              single.type === "descriptionList" ||
              single.type === "blockquote"
            ) {
              const forcedDir = blockLang === "arabic" ? "rtl" : "ltr";
              return attachPreserveAttrs(
                {
                  ...single,
                  attrs: {
                    ...(single.attrs ?? {}),
                    dir: forcedDir,
                    blockLang,
                  },
                },
                raw,
                leadingSep,
                sourceLine,
              );
            }
          }
        }
      }
    }

    return attachPreserveAttrs(
      {
        type: "rawLatexBlock",
        attrs: { envName, rawLatex: raw },
      },
      raw,
      leadingSep,
      sourceLine,
    );
  }

  // 4. Titres LaTeX `\section{...}`, `\subsection*{...}`, `\chapter{...}`, `\subparagraph{...}`...
  const headMatch = /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*)?(?=\s*(?:\[|\{))/.exec(
    raw,
  );
  if (headMatch) {
    const command = headMatch[1]!;
    const starred = headMatch[2] === "*";
    let cursor = headMatch[0].length;
    const shortArg = readOptionalBracketArg(raw, cursor);
    if (shortArg) {
      cursor = shortArg.nextIdx;
    }
    while (cursor < raw.length && /[ \t]/.test(raw[cursor]!)) {
      cursor++;
    }
    const titleGrp = raw[cursor] === "{" ? readBalancedBraces(raw, cursor) : null;
    if (titleGrp) {
      let rest = raw.slice(titleGrp.endIdx).trim();
      let label = "";
      let addToToc = false;

      const consumeLabel = () => {
        const lblM = /^\\label\s*\{([^}]+)\}([\s\S]*)$/.exec(rest);
        if (lblM) {
          label = lblM[1]!.trim();
          rest = lblM[2]!.trim();
          return true;
        }
        return false;
      };

      const consumeAddToToc = () => {
        const tocM = /^(?:\\phantomsection\s*)?\\addcontentsline\s*\{toc\}\s*\{([^}]+)\}\s*\{/.exec(
          rest,
        );
        if (!tocM) return false;
        const braceOpen = rest.indexOf("{", tocM[0].length - 1);
        const tocGrp = readBalancedBraces(rest, braceOpen);
        if (!tocGrp) return false;
        addToToc = true;
        rest = rest.slice(tocGrp.endIdx).trim();
        return true;
      };

      consumeLabel();
      consumeAddToToc();
      if (!label) consumeLabel();

      if (!rest) {
        const inlineTitle = parseInlineLatexToTiptap(titleGrp.content);
        return attachPreserveAttrs(
          {
            type: "heading",
            attrs: {
              level: resolveHeadingTiptapLevel(command, supportsChapters),
              command,
              starred,
              ...(addToToc ? { addToToc: true } : {}),
              shortTitle: shortArg?.content ?? "",
              label,
            },
            ...(inlineTitle.length > 0 ? { content: inlineTitle } : {}),
          },
          raw,
          leadingSep,
          sourceLine,
        );
      }
    }
  }

  // 5. Blocs intelligents (`\maketitle`, `\tableofcontents`, `\newpage`, `\vspace`, `\pagenumbering`, bibliographie groupée, etc.) et directives autonomes
  if (raw.includes("\n")) {
    if (parsePageNumberingLatex(raw) !== null) {
      return attachPreserveAttrs(
        {
          type: "smartBlock",
          attrs: { kind: "pagenumbering", rawLatex: raw },
        },
        raw,
        leadingSep,
        sourceLine,
      );
    }
    const bibLines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    if (
      bibLines.length >= 2 &&
      bibLines.length <= 3 &&
      bibLines.every((l) => isBibDirectiveLine(l)) &&
      bibLines.some((l) => /^\\(?:bibliography\s*\{|printbibliography\b)/.test(l))
    ) {
      return attachPreserveAttrs(
        {
          type: "smartBlock",
          attrs: { kind: "bibliography", rawLatex: raw },
        },
        raw,
        leadingSep,
        sourceLine,
      );
    }
  }
  if (isDirectiveLine(raw) && !raw.includes("\n")) {
    const smartKind = classifySmartDirectiveKind(raw);
    if (smartKind) {
      return attachPreserveAttrs(
        {
          type: "smartBlock",
          attrs: { kind: smartKind, rawLatex: raw },
        },
        raw,
        leadingSep,
        sourceLine,
      );
    }
    return attachPreserveAttrs(
      {
        type: "rawLatexBlock",
        attrs: { envName: "directive", rawLatex: raw },
      },
      raw,
      leadingSep,
      sourceLine,
    );
  }

  // 6. Paragraphe standard
  const inlineContent = parseInlineLatexToTiptap(raw);
  const isRtlParagraph = detectTextScriptDirection(raw) === "rtl";
  return attachPreserveAttrs(
    {
      type: "paragraph",
      ...(isRtlParagraph ? { attrs: { dir: "rtl" } } : {}),
      ...(inlineContent.length > 0 ? { content: inlineContent } : {}),
    },
    raw,
    leadingSep,
    sourceLine,
  );
}

function splitBodyIntoBlocks(
  body: string,
  baseLineOffset: number,
  supportsChapters = false,
): { blocks: TiptapJsonNode[]; trailingSep: string } {
  const blocks: TiptapJsonNode[] = [];
  let pos = 0;

  const countLineAt = (charOffset: number): number => {
    let lines = baseLineOffset;
    for (let k = 0; k < charOffset; k++) {
      if (body[k] === "\n") {
        lines++;
      }
    }
    return lines;
  };

  while (pos < body.length) {
    const wsStart = pos;
    while (pos < body.length && /[ \t\n]/.test(body[pos]!)) {
      pos++;
    }
    const leadingSep = body.slice(wsStart, pos);
    if (pos >= body.length) {
      return { blocks, trailingSep: leadingSep };
    }

    const blockStart = pos;
    const sourceLine = countLineAt(blockStart);

    // 0. Bloc TikZ Wathiqa embarqué (`% wathiqa:tikz-begin ...` jusqu'à `% wathiqa:tikz-end`)
    if (body.startsWith("% wathiqa:tikz-begin ", pos)) {
      const endMarkerIdx = body.indexOf("\n% wathiqa:tikz-end", pos);
      if (endMarkerIdx !== -1) {
        const markerEnd = endMarkerIdx + "\n% wathiqa:tikz-end".length;
        const raw = body.slice(blockStart, markerEnd);
        blocks.push(
          attachPreserveAttrs(
            {
              type: "rawLatexBlock",
              attrs: { envName: "wathiqa-tikz", rawLatex: raw },
            },
            raw,
            leadingSep,
            sourceLine,
          ),
        );
        pos = markerEnd;
        continue;
      }
    }

    // 0b. Image position libre Wathiqa (`% wathiqa:free-figure-begin` jusqu'à `% wathiqa:free-figure-end`)
    if (body.startsWith("% wathiqa:free-figure-begin", pos)) {
      const endMarkerIdx = body.indexOf("\n% wathiqa:free-figure-end", pos);
      if (endMarkerIdx !== -1) {
        const markerEnd = endMarkerIdx + "\n% wathiqa:free-figure-end".length;
        const raw = body.slice(blockStart, markerEnd);
        const parsedFig = tryParseFreeTikzFigure(raw);
        if (parsedFig) {
          blocks.push(attachPreserveAttrs(parsedFig, raw, leadingSep, sourceLine));
          pos = markerEnd;
          continue;
        }
      }
    }

    // 0c. TikZ brut en position libre (`% wathiqa:free-raw-tikz-begin` jusqu'à `% wathiqa:free-raw-tikz-end`)
    if (body.startsWith("% wathiqa:free-raw-tikz-begin", pos)) {
      const endMarkerIdx = body.indexOf("\n% wathiqa:free-raw-tikz-end", pos);
      if (endMarkerIdx !== -1) {
        const markerEnd = endMarkerIdx + "\n% wathiqa:free-raw-tikz-end".length;
        const raw = body.slice(blockStart, markerEnd);
        blocks.push(
          attachPreserveAttrs(
            {
              type: "rawLatexBlock",
              attrs: { envName: "tikzpicture", rawLatex: raw },
            },
            raw,
            leadingSep,
            sourceLine,
          ),
        );
        pos = markerEnd;
        continue;
      }
    }

    // 1. Lignes de commentaires consécutives `% ...`
    if (body[pos] === "%") {
      let end = pos;
      while (end < body.length) {
        const nl = body.indexOf("\n", end);
        if (nl === -1) {
          end = body.length;
          break;
        }
        end = nl;
        // Vérifier si la ligne suivante immédiate (sans ligne vide) commence aussi par `%`
        let nextScan = nl + 1;
        while (nextScan < body.length && (body[nextScan] === " " || body[nextScan] === "\t")) {
          nextScan++;
        }
        if (body[nextScan] === "%") {
          end = nextScan;
          continue;
        }
        break;
      }
      const raw = body.slice(blockStart, end);
      blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
      pos = end;
      continue;
    }

    // 2. Environnement `\begin{envName}`
    if (body.startsWith("\\begin{", pos)) {
      const envMatch = /^\\begin\{([^}\s]+)\}/.exec(body.slice(pos));
      if (envMatch) {
        const envName = envMatch[1]!;
        const endPos = findMatchingEndEnv(body, envName, pos + envMatch[0].length);
        if (endPos !== -1) {
          const raw = body.slice(blockStart, endPos);
          blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
          pos = endPos;
          continue;
        }
      }
    }

    // 3. Bloc maths `$$...$$`
    if (body.startsWith("$$", pos)) {
      const endPos = findClosingDollarMath(body, pos + 2, true);
      if (endPos !== -1) {
        const raw = body.slice(blockStart, endPos);
        blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
        pos = endPos;
        continue;
      }
    }

    // 4. Bloc maths `\[...\]`
    if (body.startsWith("\\[", pos)) {
      const endPos = findClosingBracketMath(body, pos + 2, "\\]");
      if (endPos !== -1) {
        const raw = body.slice(blockStart, endPos);
        blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
        pos = endPos;
        continue;
      }
    }

    // 5. Titre `\section{...}` ou directive sur une ligne
    const currentLineEnd = body.indexOf("\n", pos);
    const lineSlice = body.slice(pos, currentLineEnd === -1 ? body.length : currentLineEnd);
    const headCandidate = /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*)?(?=\s*(?:\[|\{))/.exec(
      lineSlice,
    );
    if (headCandidate) {
      let cur = pos + headCandidate[0].length;
      const opt = readOptionalBracketArg(body, cur);
      if (opt) cur = opt.nextIdx;
      while (cur < body.length && (body[cur] === " " || body[cur] === "\t")) cur++;
      const grp = body[cur] === "{" ? readBalancedBraces(body, cur) : null;
      if (grp) {
        let afterGrp = grp.endIdx;
        const afterOnLineEnd =
          body.indexOf("\n", afterGrp) === -1 ? body.length : body.indexOf("\n", afterGrp);
        const afterOnLine = body.slice(afterGrp, afterOnLineEnd);
        let inlineScan = afterOnLine.trimStart();
        const consumeInlineLabel = () => {
          const m = /^\\label\s*\{[^}]+\}/.exec(inlineScan);
          if (!m) return false;
          inlineScan = inlineScan.slice(m[0].length).trimStart();
          return true;
        };
        const consumeInlineToc = () => {
          const m = /^(?:\\phantomsection\s*)?\\addcontentsline\s*\{toc\}\s*\{[^}]+\}\s*\{/.exec(
            inlineScan,
          );
          if (!m) return false;
          const bOpen = inlineScan.indexOf("{", m[0].length - 1);
          const g = readBalancedBraces(inlineScan, bOpen);
          if (!g) return false;
          inlineScan = inlineScan.slice(g.endIdx).trimStart();
          return true;
        };
        consumeInlineLabel();
        const hadSameLineToc = consumeInlineToc();
        consumeInlineLabel();

        if (!inlineScan.trim()) {
          afterGrp += afterOnLine.trimEnd().length;
          // Inclure un éventuel `\addcontentsline{toc}{...}{...}` sur la ligne immédiate suivante
          if (!hadSameLineToc && body[afterGrp] === "\n") {
            let nextLineStart = afterGrp + 1;
            while (nextLineStart < body.length && (body[nextLineStart] === " " || body[nextLineStart] === "\t")) {
              nextLineStart++;
            }
            const nextLineEnd = body.indexOf("\n", nextLineStart);
            const nextLineSlice = body.slice(
              nextLineStart,
              nextLineEnd === -1 ? body.length : nextLineEnd,
            );
            const tocLineM = /^(?:\\phantomsection\s*)?\\addcontentsline\s*\{toc\}\s*\{[^}]+\}\s*\{/.exec(
              nextLineSlice,
            );
            if (tocLineM) {
              const bIdx = nextLineStart + tocLineM[0].length - 1;
              const tocGrp = readBalancedBraces(body, bIdx);
              if (tocGrp) {
                const afterToc = body.slice(
                  tocGrp.endIdx,
                  nextLineEnd === -1 ? body.length : nextLineEnd,
                );
                if (/^\s*$/.test(afterToc)) {
                  afterGrp = tocGrp.endIdx + afterToc.trimEnd().length;
                }
              }
            }
          }
          const raw = body.slice(blockStart, afterGrp);
          blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
          pos = afterGrp;
          continue;
        }
      }
    }

    if (isDirectiveLine(lineSlice)) {
      let lineEndPos =
        currentLineEnd === -1 ? body.length : blockStart + lineSlice.trimEnd().length;
      if (isPageNumberingDirectiveLine(lineSlice) && currentLineEnd !== -1) {
        const nextStart = currentLineEnd + 1;
        const nextNl = body.indexOf("\n", nextStart);
        const nextRaw = body.slice(nextStart, nextNl === -1 ? body.length : nextNl);
        if (isSetCounterPageLine(nextRaw)) {
          lineEndPos = nextNl === -1 ? body.length : nextStart + nextRaw.trimEnd().length;
        }
      } else if (isBibDirectiveLine(lineSlice)) {
        const groupedLines: string[] = [lineSlice.trim()];
        let scanEnd = lineEndPos;
        let scanPos = currentLineEnd === -1 ? body.length : currentLineEnd + 1;
        while (groupedLines.length < 3 && scanPos < body.length) {
          const nextNl = body.indexOf("\n", scanPos);
          const nextRaw = body.slice(scanPos, nextNl === -1 ? body.length : nextNl);
          if (!isBibDirectiveLine(nextRaw)) break;
          groupedLines.push(nextRaw.trim());
          scanEnd = nextNl === -1 ? body.length : scanPos + nextRaw.trimEnd().length;
          scanPos = nextNl === -1 ? body.length : nextNl + 1;
        }
        if (
          groupedLines.length >= 2 &&
          groupedLines.some((l) => /^\\(?:bibliography\s*\{|printbibliography\b)/.test(l))
        ) {
          lineEndPos = scanEnd;
        }
      }
      const raw = body.slice(blockStart, lineEndPos);
      blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
      pos = lineEndPos;
      continue;
    }

    // 6. Paragraphe textuel jusqu'à ligne vide ou bloc structurel suivant
    let end = blockStart;
    while (end < body.length) {
      const nl = body.indexOf("\n", end);
      if (nl === -1) {
        end = body.length;
        break;
      }
      // Vérifier ce qui commence sur la ligne suivante
      let nextPos = nl + 1;
      if (nextPos >= body.length) {
        end = nl;
        break;
      }
      // Ligne vide (uniquement espaces/tabs avant \n) -> fin du paragraphe
      let scan = nextPos;
      while (scan < body.length && (body[scan] === " " || body[scan] === "\t")) {
        scan++;
      }
      if (scan >= body.length || body[scan] === "\n") {
        end = nl;
        break;
      }
      const nextLineEnd = body.indexOf("\n", scan);
      const nextLine = body.slice(scan, nextLineEnd === -1 ? body.length : nextLineEnd);
      if (
        nextLine.startsWith("%") ||
        nextLine.startsWith("\\begin{") ||
        nextLine.startsWith("$$") ||
        nextLine.startsWith("\\[") ||
        /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*)?(?=\s*(?:\[|\{))/.test(
          nextLine,
        ) ||
        isDirectiveLine(nextLine)
      ) {
        end = nl;
        break;
      }
      end = nextLineEnd === -1 ? body.length : nextLineEnd;
    }

    const raw = body.slice(blockStart, end);
    blocks.push(classifyRawBlock(raw, leadingSep, sourceLine, supportsChapters));
    pos = end;
  }

  return { blocks, trailingSep: "" };
}

function extractPreambleTitleMeta(preamble: string): {
  title: string;
  author: string;
  date: string;
} {
  const extractCmd = (cmd: string): string => {
    const idx = findUncommentedToken(preamble, `\\${cmd}{`);
    if (idx === -1) {
      const idxSp = findUncommentedToken(preamble, `\\${cmd} `);
      if (idxSp === -1) return "";
      const b = preamble.indexOf("{", idxSp);
      return b !== -1 ? (readBalancedBraces(preamble, b)?.content.trim() ?? "") : "";
    }
    const braceIdx = preamble.indexOf("{", idx);
    return readBalancedBraces(preamble, braceIdx)?.content.trim() ?? "";
  };

  return {
    title: extractCmd("title"),
    author: extractCmd("author"),
    date: extractCmd("date"),
  };
}

/**
 * Convertit un document source LaTeX en arbre JSON TipTap + enveloppe de préservation.
 */
export function latexToTiptapDoc(
  source: string,
  options?: { nameToHex?: Record<string, string> },
): ParsedLatexTiptapDoc {
  const hasBom = source.startsWith("\uFEFF");
  const lineEnding: "\n" | "\r\n" = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const normalized = withoutBom.replace(/\r\n/g, "\n");

  // Auto-index any \definecolor{Name}{HTML}{RRGGBB} in preamble + theme registry
  const colorMap: Record<string, string> = { ...(options?.nameToHex ?? {}) };
  for (const m of normalized.matchAll(/\\definecolor\s*\{([^}]+)\}\s*\{HTML\}\s*\{([0-9A-Fa-f]{6})\}/g)) {
    const cname = m[1]!.trim();
    const chex = `#${m[2]!.toUpperCase()}`;
    colorMap[cname] = chex;
    colorMap[cname.toLowerCase()] = chex;
  }
  activeNamedColorLookup = colorMap;

  const beginDocIdx = findUncommentedToken(normalized, "\\begin{document}");
  const endDocIdx =
    beginDocIdx !== -1
      ? findUncommentedToken(
          normalized,
          "\\end{document}",
          beginDocIdx + "\\begin{document}".length,
        )
      : -1;

  let hasDocumentEnv = false;
  let preamblePrefix = "";
  let body = normalized;
  let postambleSuffix = "";

  if (beginDocIdx !== -1 && endDocIdx > beginDocIdx) {
    hasDocumentEnv = true;
    const bodyStart = beginDocIdx + "\\begin{document}".length;
    preamblePrefix = normalized.slice(0, bodyStart);
    body = normalized.slice(bodyStart, endDocIdx);
    postambleSuffix = normalized.slice(endDocIdx);
  }

  const preambleLineCount = preamblePrefix
    ? preamblePrefix.split("\n").length
    : 0;
  const baseLineOffset = preamblePrefix
    ? preamblePrefix.split("\n").length
    : 1;
  const supportsChapters =
    /\\documentclass(?:\s*\[[^\]]*\])?\s*\{\s*(report|book|memoir|scrreprt|scrbook|thesis|extreport|extbook)\s*\}/.test(
      preamblePrefix,
    ) || /\\chapter\*?(?=\s*(?:\[|\{))/.test(body);

  const { blocks, trailingSep } = splitBodyIntoBlocks(
    body,
    baseLineOffset,
    supportsChapters,
  );
  const wasEmptyBody = blocks.length === 0;
  const langStats = analyzeDocumentLanguages(normalized);
  const preambleCode = preamblePrefix
    .split("\n")
    .map((line) => line.replace(/(^|[^\\])%.*$/, "$1"))
    .join("\n");
  const hasManualPolyglossia =
    hasDocumentEnv &&
    !langStats.hasManagedBlock &&
    !langStats.usesThemeInput &&
    /\\usepackage(?:\s*\[[^\]]*\])?\s*\{\s*polyglossia\s*\}/.test(preambleCode);
  const supportsBabelBidi = hasDocumentEnv
    ? !hasManualPolyglossia
    : langStats.hasArabic &&
      /\\(?:begin\{otherlanguage\}|usepackage(?:\s*\[[^\]]*\])?\s*\{babel\})/.test(
        normalized,
      );

  return {
    doc: {
      type: "doc",
      content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
    },
    envelope: {
      hasBom,
      lineEnding,
      hasDocumentEnv,
      preamblePrefix,
      postambleSuffix,
      trailingSep,
      wasEmptyBody,
      titlePreview: extractPreambleTitleMeta(preamblePrefix),
      preambleLineCount,
      detectedMainLang: langStats.effectiveMainLang,
      supportsBabelBidi,
    },
  };
}

function serializeInlineNodesToLatex(nodes: readonly TiptapJsonNode[] | undefined): string {
  if (!nodes || nodes.length === 0) {
    return "";
  }
  let out = "";
  let hasLineContent = false;
  let hasParagraphContent = false;

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx]!;
    if (node.type === "hardBreak") {
      let hasFollowingContent = false;
      for (let j = idx + 1; j < nodes.length; j++) {
        const next = nodes[j]!;
        if (next.type === "hardBreak") continue;
        if (next.type === "text" && (next.text ?? "").length === 0) continue;
        hasFollowingContent = true;
        break;
      }
      if (!hasFollowingContent) {
        continue;
      }
      if (!hasLineContent) {
        if (hasParagraphContent) {
          out += "\\par\\vspace{0.6em}\n";
        }
        continue;
      }
      out += "\\\\\n";
      hasLineContent = false;
      continue;
    }
    if (node.type === "inlineMath") {
      const raw = typeof node.attrs?.rawLatex === "string" ? node.attrs.rawLatex : "$x$";
      out += raw;
      hasLineContent = true;
      hasParagraphContent = true;
      continue;
    }
    if (node.type === "inlineLatexRaw") {
      const raw = typeof node.attrs?.rawLatex === "string" ? node.attrs.rawLatex : "";
      out += raw;
      if (raw.trim().length > 0) {
        hasLineContent = true;
        hasParagraphContent = true;
      }
      continue;
    }
    if (node.type === "text") {
      const textVal = node.text ?? "";
      if (textVal.trim().length > 0) {
        hasLineContent = true;
        hasParagraphContent = true;
      }
      const marks = node.marks ?? [];
      const isCodeMark = marks.some((m) => m.type === "code");
      let chunk = isCodeMark
        ? escapeLatexPlainText(node.text ?? "")
        : serializeVisualPlainText(node.text ?? "");
      for (const mark of marks) {
        if (mark.type === "bold") chunk = `\\textbf{${chunk}}`;
        else if (mark.type === "italic") chunk = `\\textit{${chunk}}`;
        else if (mark.type === "underline") chunk = `\\underline{${chunk}}`;
        else if (mark.type === "code") chunk = `\\texttt{${chunk}}`;
        else if (mark.type === "strike") chunk = `\\sout{${chunk}}`;
        else if (mark.type === "superscript") chunk = `\\textsuperscript{${chunk}}`;
        else if (mark.type === "subscript") chunk = `\\textsubscript{${chunk}}`;
        else if (mark.type === "latexTextStyle" && mark.attrs) {
          const ff = mark.attrs.fontFamily;
          if (ff === "serif") chunk = `\\textrm{${chunk}}`;
          else if (ff === "sans") chunk = `\\textsf{${chunk}}`;
          else if (ff === "mono") chunk = `\\texttt{${chunk}}`;
          else if (ff === "smallcaps") chunk = `\\textsc{${chunk}}`;
          else if (typeof ff === "string" && ff.trim()) {
            const safeFont = ff.replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim();
            if (safeFont) {
              chunk = `{\\fontspec{${safeFont}} ${chunk}}`;
            }
          }
          const hexColor =
            typeof mark.attrs.color === "string"
              ? mark.attrs.color.trim().replace(/^#/, "").toUpperCase()
              : "";
          if (/^[0-9A-F]{6}$/.test(hexColor)) {
            const named = activeHexToColorNameLookup[hexColor];
            chunk = named
              ? `\\textcolor{${named}}{${chunk}}`
              : `\\textcolor[HTML]{${hexColor}}{${chunk}}`;
          }
          const hexHi =
            typeof mark.attrs.highlight === "string"
              ? mark.attrs.highlight.trim().replace(/^#/, "").toUpperCase()
              : "";
          if (/^[0-9A-F]{6}$/.test(hexHi)) {
            const namedHi = activeHexToColorNameLookup[hexHi];
            chunk = namedHi
              ? `\\colorbox{${namedHi}}{${chunk}}`
              : `\\colorbox[HTML]{${hexHi}}{${chunk}}`;
          }
          const fsSize = mark.attrs.fontSize;
          if (typeof fsSize === "string" && LATEX_FONT_SIZE_CMDS.has(fsSize)) {
            chunk = `{\\${fsSize} ${chunk}}`;
          }
        } else if (mark.type === "link" && typeof mark.attrs?.href === "string") {
          chunk = `\\href{${mark.attrs.href}}{${chunk}}`;
        }
      }
      out += chunk;
    }
  }
  return out;
}

function extractPlainTextFromNodes(nodes: readonly TiptapJsonNode[] | undefined): string {
  if (!nodes) return "";
  return nodes
    .map((n) => {
      if (n.type === "text") return n.text ?? "";
      if (n.type === "inlineMath" && typeof n.attrs?.rawLatex === "string") {
        return n.attrs.rawLatex;
      }
      return extractPlainTextFromNodes(n.content);
    })
    .join("");
}

function serializeHeadingNode(node: TiptapJsonNode, hasHyperref = false): string {
  const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
  const origCmd = typeof node.attrs?.command === "string" ? node.attrs.command : "";
  const starred = node.attrs?.starred === true;
  const addToToc = starred && node.attrs?.addToToc === true;
  const cmd =
    origCmd && origCmd in HEADING_LEVEL_BY_CMD
      ? origCmd
      : level === 1
        ? "section"
        : level === 2
          ? "subsection"
          : level === 3
            ? "subsubsection"
            : "paragraph";

  const shortTitle =
    typeof node.attrs?.shortTitle === "string" ? node.attrs.shortTitle.trim() : "";
  const label = typeof node.attrs?.label === "string" ? node.attrs.label.trim() : "";
  const inline = serializeInlineNodesToLatex(node.content);
  const opt = shortTitle ? `[${shortTitle}]` : "";
  const lbl = label ? `\\label{${label}}` : "";
  const base = `\\${cmd}${starred ? "*" : ""}${opt}{${inline}}${lbl}`;
  if (addToToc) {
    const tocEntry = shortTitle || inline;
    return hasHyperref
      ? `${base}\n\\phantomsection\n\\addcontentsline{toc}{${cmd}}{${tocEntry}}`
      : `${base}\n\\addcontentsline{toc}{${cmd}}{${tocEntry}}`;
  }
  return base;
}

function serializeListNode(node: TiptapJsonNode, ordered: boolean): string {
  const env = ordered ? "enumerate" : "itemize";
  const items = (node.content ?? []).map((li) => {
    const firstPara = li.content?.[0];
    const lineText = serializeInlineNodesToLatex(firstPara?.content).trim();
    return `  \\item ${lineText}`;
  });
  return `\\begin{${env}}\n${items.join("\n")}\n\\end{${env}}`;
}

function serializeDescriptionListNode(node: TiptapJsonNode): string {
  const items = (node.content ?? []).map((di) => {
    const termNode = di.content?.find((c) => c.type === "descriptionTerm");
    const detailsNode = di.content?.find((c) => c.type === "descriptionDetails");
    const termText = serializeInlineNodesToLatex(termNode?.content).trim();
    const detailsText = serializeInlineNodesToLatex(detailsNode?.content).trim();
    return detailsText
      ? `  \\item[${termText}] ${detailsText}`
      : `  \\item[${termText}]`;
  });
  return `\\begin{description}\n${items.join("\n")}\n\\end{description}`;
}

function serializeBlockquoteNode(node: TiptapJsonNode): string {
  const envName =
    typeof node.attrs?.quoteEnv === "string" && node.attrs.quoteEnv
      ? node.attrs.quoteEnv
      : "quote";
  const paras = (node.content ?? []).map((p) => serializeInlineNodesToLatex(p.content));
  return `\\begin{${envName}}\n${paras.join("\n\n")}\n\\end{${envName}}`;
}

function serializeTableNode(node: TiptapJsonNode): string {
  const rowsNodes = node.content ?? [];
  if (rowsNodes.length === 0) {
    return "";
  }
  const style: TableStyleMode =
    node.attrs?.tableStyle === "plain" ? "plain" : "booktabs";
  const wrapInTableEnv = node.attrs?.wrapInTableEnv !== false;
  const placement =
    typeof node.attrs?.placement === "string" && node.attrs.placement
      ? node.attrs.placement
      : "htbp";
  const caption =
    typeof node.attrs?.caption === "string" ? node.attrs.caption : "";
  const label = typeof node.attrs?.label === "string" ? node.attrs.label : "";

  let headerRowCount = 0;
  const specRows: TableCellSpec[][] = rowsNodes.map((rowNode, rIdx) => {
    const cells = rowNode.content ?? [];
    if (rIdx === headerRowCount && cells.some((c) => c.type === "tableHeader")) {
      headerRowCount++;
    }
    return cells.map((cell) => {
      const para = cell.content?.[0];
      const cellText = extractPlainTextFromNodes(para?.content);
      const hasBold = Boolean(
        para?.content?.some((n) => n.marks?.some((m) => m.type === "bold")),
      );
      const hasItalic = Boolean(
        para?.content?.some((n) => n.marks?.some((m) => m.type === "italic")),
      );
      return {
        text: cellText,
        ...(typeof cell.attrs?.colspan === "number" && cell.attrs.colspan > 1
          ? { colSpan: cell.attrs.colspan }
          : {}),
        ...(typeof cell.attrs?.rowspan === "number" && cell.attrs.rowspan > 1
          ? { rowSpan: cell.attrs.rowspan }
          : {}),
        ...(hasBold ? { bold: true } : {}),
        ...(hasItalic ? { italic: true } : {}),
      };
    });
  });

  const maxCols = Math.max(1, ...specRows.map((r) => r.length));
  const rawAligns =
    typeof node.attrs?.colAligns === "string" ? node.attrs.colAligns : "";
  const columns: TableColumnAlign[] = Array.from({ length: maxCols }, (_, cIdx) => {
    const ch = rawAligns[cIdx];
    return ch === "c" || ch === "r" || ch === "l" ? ch : "l";
  });

  return transpileTableLatex({
    columns,
    rows: specRows,
    headerRowCount,
    style,
    wrapInTableEnv,
    placement,
    caption,
    label,
  }).latex.trimEnd();
}

function serializeFigureNode(node: TiptapJsonNode): string {
  const imagePath =
    typeof node.attrs?.imagePath === "string"
      ? node.attrs.imagePath
      : "example-image-a";
  const widthFraction =
    typeof node.attrs?.widthFraction === "number" ? node.attrs.widthFraction : 0.75;
  const placement =
    typeof node.attrs?.placement === "string" ? node.attrs.placement : "H";
  const caption =
    typeof node.attrs?.caption === "string" ? node.attrs.caption : "";
  const label = typeof node.attrs?.label === "string" ? node.attrs.label : "";
  const layoutMode: WordImageLayoutMode =
    node.attrs?.layoutMode === "wrap" ||
    node.attrs?.layoutMode === "grid" ||
    node.attrs?.layoutMode === "free"
      ? node.attrs.layoutMode
      : "fixed";
  const alignment: FigureAlignment =
    node.attrs?.alignment === "left" || node.attrs?.alignment === "right"
      ? node.attrs.alignment
      : "center";
  const wrapSide: "l" | "r" = node.attrs?.wrapSide === "l" ? "l" : "r";
  const freeXCm = typeof node.attrs?.freeXCm === "number" ? node.attrs.freeXCm : 3;
  const freeYCm = typeof node.attrs?.freeYCm === "number" ? node.attrs.freeYCm : 5;
  const freeLayer: "front" | "behind" =
    node.attrs?.freeLayer === "behind" ? "behind" : "front";

  let gridItems: WordGridImageSlot[] | undefined;
  if (layoutMode === "grid" && typeof node.attrs?.gridItemsJson === "string" && node.attrs.gridItemsJson) {
    try {
      const parsed = JSON.parse(node.attrs.gridItemsJson) as WordGridImageSlot[];
      if (Array.isArray(parsed) && parsed.length >= 2) {
        gridItems = parsed;
      }
    } catch {
      // Fallback default 2 slots
    }
  }

  return transpileWordInteractiveFigure({
    layoutMode,
    imagePath,
    widthFraction,
    alignment,
    placement,
    caption,
    label,
    wrapSide,
    gridItems,
    freeXCm,
    freeYCm,
    freeLayer,
  }).latex.trimEnd();
}

function serializeChangedBlock(node: TiptapJsonNode, hasHyperref = false): string {
  switch (node.type) {
    case "heading":
      return serializeHeadingNode(node, hasHyperref);
    case "paragraph":
      return serializeInlineNodesToLatex(node.content);
    case "bulletList":
      return serializeListNode(node, false);
    case "orderedList":
      return serializeListNode(node, true);
    case "descriptionList":
      return serializeDescriptionListNode(node);
    case "blockquote":
      return serializeBlockquoteNode(node);
    case "table":
      return serializeTableNode(node);
    case "figureBlock":
      return serializeFigureNode(node);
    case "mathBlock":
      return typeof node.attrs?.rawLatex === "string" ? node.attrs.rawLatex : "$$\n$$";
    case "smartBlock": {
      if (typeof node.attrs?.rawLatex === "string" && node.attrs.rawLatex.trim()) {
        return node.attrs.rawLatex;
      }
      const kind = node.attrs?.kind;
      if (kind === "maketitle") return "\\maketitle";
      if (kind === "toc") return "\\tableofcontents";
      if (kind === "lof") return "\\listoffigures";
      if (kind === "lot") return "\\listoftables";
      if (kind === "pagebreak") return "\\newpage";
      if (kind === "appendix") return "\\appendix";
      if (kind === "vspace") return "\\vspace{1cm}";
      if (kind === "pagenumbering") return "\\pagenumbering{arabic}";
      return "\\bibliographystyle{apalike}\n\\bibliography{references}";
    }
    case "rawLatexBlock":
      return typeof node.attrs?.rawLatex === "string" ? node.attrs.rawLatex : "";
    default:
      return serializeInlineNodesToLatex(node.content);
  }
}

const WRAPPABLE_TEXT_BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "descriptionList",
  "blockquote",
]);

function serializeChangedBlockWithBidi(
  node: TiptapJsonNode,
  mainLang: BilingualLanguageCode,
  wrapOpposite: boolean,
  hasHyperref = false,
): string {
  const base = serializeChangedBlock(node, hasHyperref);
  if (!wrapOpposite || !WRAPPABLE_TEXT_BLOCK_TYPES.has(node.type) || !base.trim()) {
    return base;
  }
  const plainText = extractPlainTextFromNodes(node.content);
  const explicitDir =
    node.attrs?.dir === "rtl" || node.attrs?.dir === "ltr"
      ? (node.attrs.dir as "ltr" | "rtl")
      : null;
  const blockDir = explicitDir ?? detectTextScriptDirection(plainText);
  const mainDir = mainLang === "arabic" ? "rtl" : "ltr";
  if (blockDir === mainDir) {
    return base;
  }
  const rawBlockLang = node.attrs?.blockLang;
  const targetLang: BilingualLanguageCode =
    blockDir === "rtl"
      ? "arabic"
      : rawBlockLang === "french" || rawBlockLang === "english"
        ? rawBlockLang
        : mainLang === "arabic"
          ? "french"
          : mainLang;
  return `\\begin{otherlanguage}{${targetLang}}\n${base}\n\\end{otherlanguage}`;
}

/**
 * Reconstruit le document `.tex` complet depuis le JSON TipTap + son enveloppe.
 * Tout bloc dont l'empreinte structurelle correspond à `origFingerprint` est réémis
 * octet par octet via `leadingSep + origRaw`.
 */
export function tiptapDocToLatex(
  doc: TiptapJsonNode,
  envelope: LatexDocumentEnvelope,
  options?: {
    mainDocumentLang?: BilingualLanguageCode;
    wrapOppositeDirBlocks?: boolean;
    hexToNamedColor?: Record<string, string>;
  },
): string {
  const hasThemeInput = /\\input\s*\{\s*(?:(?:\.wathiqa\/)?wathiqa-theme\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-theme\.tex)\s*\}/.test(
    envelope.preamblePrefix,
  );
  const hasHyperref = envelope.preamblePrefix
    .split(/\r?\n/)
    .map((line) => line.replace(/(?<!\\)%.*$/, ""))
    .some((line) => /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bhyperref\b[^}]*\}/.test(line));
  activeHexToColorNameLookup =
    hasThemeInput && options?.hexToNamedColor ? options.hexToNamedColor : {};
  const blocks = doc.content ?? [];
  const mainLang = options?.mainDocumentLang ?? envelope.detectedMainLang;
  const wrapOpposite =
    options?.wrapOppositeDirBlocks ?? envelope.supportsBabelBidi;
  let assembledBody = "";

  const isSingleEmptyPlaceholder =
    envelope.wasEmptyBody &&
    blocks.length === 1 &&
    blocks[0]?.type === "paragraph" &&
    (!blocks[0].content || blocks[0].content.length === 0) &&
    !blocks[0].attrs?.origRaw;

  if (isSingleEmptyPlaceholder) {
    assembledBody = envelope.trailingSep;
  } else {
    const usedOrigKeys = new Set<string>();
    for (let i = 0; i < blocks.length; i++) {
      const node = blocks[i]!;
      const origRaw =
        typeof node.attrs?.origRaw === "string" ? node.attrs.origRaw : null;
      const origFp =
        typeof node.attrs?.origFingerprint === "string"
          ? node.attrs.origFingerprint
          : null;
      const storedSep =
        typeof node.attrs?.leadingSep === "string" ? node.attrs.leadingSep : null;

      const currentFp = computeNodeFingerprint(node);
      const isUnmodified =
        origRaw !== null && origFp !== null && currentFp === origFp;

      // Éviter qu'une duplication copier-coller réutilise un `leadingSep` vide déjà utilisé plus haut
      const origSignature = origRaw !== null ? `${origFp}:${origRaw}` : "";
      const isFreshCloneOfFirst =
        i > 0 &&
        origRaw !== null &&
        storedSep === "" &&
        usedOrigKeys.has(origSignature);

      if (isUnmodified && !isFreshCloneOfFirst) {
        usedOrigKeys.add(origSignature);
        const sep = storedSep ?? (i === 0 ? (envelope.hasDocumentEnv ? "\n" : "") : "\n\n");
        assembledBody += sep + origRaw;
      } else {
        const serialized = serializeChangedBlockWithBidi(
          node,
          mainLang,
          wrapOpposite,
          hasHyperref,
        );
        let sep = storedSep ?? (i === 0 ? (envelope.hasDocumentEnv ? "\n" : "") : "\n\n");
        if (i > 0 && (!sep || !sep.includes("\n"))) {
          sep = "\n\n";
        }
        if (serialized.length > 0 || !isUnmodified) {
          assembledBody += sep + serialized;
        }
      }
    }
    assembledBody += envelope.trailingSep;
  }

  let full = `${envelope.preamblePrefix}${assembledBody}${envelope.postambleSuffix}`;
  if (envelope.lineEnding === "\r\n") {
    full = full.replace(/\n/g, "\r\n");
  }
  if (envelope.hasBom) {
    full = `\uFEFF${full}`;
  }
  return full;
}
