export type TextDirection = "ltr" | "rtl";

/**
 * Seules les commandes de bloc / titre / puce délèguent la direction de toute la ligne
 * à leur contenu textuel (`\section{مقدمة}`, `\item العنصر`).
 * Une macro en ligne en début de ligne coupée (`\ar{مرحبا}، puis le texte...`) reste `ltr`.
 */
const BLOCK_TEXT_LATEX_CMDS = new Set([
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
  "item",
  "title",
  "subtitle",
  "caption",
]);

function isStrongRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hébreu
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabe
    (cp >= 0x0750 && cp <= 0x077f) || // Supplément arabe
    (cp >= 0x08a0 && cp <= 0x08ff) || // Arabe étendu-A
    (cp >= 0xfb50 && cp <= 0xfdff) || // Formes de présentation arabes A
    (cp >= 0xfe70 && cp <= 0xfeff) || // Formes de présentation arabes B
    cp === 0x200f || // RLM
    cp === 0x2067 // RLI
  );
}

function isStrongLtrCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) || // A-Z
    (cp >= 0x0061 && cp <= 0x007a) || // a-z
    (cp >= 0x00c0 && cp <= 0x00d6) || // Latin-1 lettres accentuées
    (cp >= 0x00d8 && cp <= 0x00f6) ||
    (cp >= 0x00f8 && cp <= 0x02af) || // Latin étendu
    (cp >= 0x0370 && cp <= 0x03ff) || // Grec
    (cp >= 0x0400 && cp <= 0x04ff) || // Cyrillique
    cp === 0x200e || // LRM
    cp === 0x2066 // LRI
  );
}

function skipBalancedBrackets(text: string, start: number): number {
  let i = start;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "[") {
      depth++;
    } else if (ch === "]") {
      depth--;
      if (depth <= 0) {
        return i + 1;
      }
    }
    i++;
  }
  return i;
}

/**
 * Détermine la direction dominante (`ltr` ou `rtl`) d'une ligne source LaTeX.
 */
export function detectLatexLineDirection(line: string): TextDirection {
  let i = 0;
  const n = line.length;

  while (i < n && (line[i] === " " || line[i] === "\t" || line[i] === "%")) {
    if (
      line[i] === "%" &&
      (line.slice(i, i + 6).includes("!TEX") ||
        line.slice(i, i + 16).includes("wathiqa-hash"))
    ) {
      return "ltr";
    }
    i++;
  }

  while (i < n && line[i] === "\\") {
    i++;
    const cmdStart = i;
    while (i < n && /[A-Za-z@]/.test(line[i]!)) {
      i++;
    }
    const cmdName = line.slice(cmdStart, i);
    if (!cmdName || !BLOCK_TEXT_LATEX_CMDS.has(cmdName)) {
      return "ltr";
    }
    if (i < n && line[i] === "*") {
      i++;
    }
    while (i < n && (line[i] === " " || line[i] === "\t")) {
      i++;
    }
    if (i < n && line[i] === "[") {
      i = skipBalancedBrackets(line, i);
    }
    while (i < n && (line[i] === " " || line[i] === "\t" || line[i] === "{")) {
      i++;
    }
  }

  for (let pos = i; pos < n; ) {
    const cp = line.codePointAt(pos)!;
    if (cp === 0x5c /* '\' */) {
      return "ltr";
    }
    if (isStrongRtlCodePoint(cp)) {
      return "rtl";
    }
    if (isStrongLtrCodePoint(cp)) {
      return "ltr";
    }
    pos += cp > 0xffff ? 2 : 1;
  }

  return "ltr";
}
