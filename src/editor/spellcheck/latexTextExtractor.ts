/**
 * T3.12 — Extracteur de texte prose LaTeX pour le correcteur orthographique.
 *
 * Garantit que le correcteur orthographique ne touche JAMAIS :
 * - au préambule (\documentclass, \usepackage, \newcommand, ...)
 * - aux commentaires (% ...)
 * - aux formules mathématiques ($...$, $$...$$, \(...\), \[...\], equation/align/...)
 * - aux environnements de code ou dessin (verbatim, lstlisting, minted, tikzpicture, ...)
 * - aux noms de commandes (\section, \textbf, ...) ni aux arguments techniques
 *   (\label, \ref, \cite, \includegraphics, \input, \url, \begin, \end, \texttt, ...)
 */

export type SpellLang = "fr" | "en" | "ar";

export interface ExtractedProseWord {
  word: string;
  from: number;
  to: number;
  line: number;
  col: number;
  scriptLang: "ar" | "latin";
}

const SKIP_ENVS = new Set([
  "equation",
  "equation*",
  "align",
  "align*",
  "alignat",
  "alignat*",
  "gather",
  "gather*",
  "multline",
  "multline*",
  "eqnarray",
  "eqnarray*",
  "math",
  "displaymath",
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
  "tikzpicture",
  "pgfpicture",
  "filecontents",
  "filecontents*",
  "tabular",
]);

/** Commandes dont tous les arguments {...} sont techniques (non prose). */
const SKIP_ALL_ARGS_CMDS = new Set([
  "documentclass",
  "usepackage",
  "RequirePackage",
  "usetikzlibrary",
  "usepgfplotslibrary",
  "begin",
  "end",
  "label",
  "ref",
  "eqref",
  "pageref",
  "autoref",
  "cref",
  "Cref",
  "cite",
  "citep",
  "citet",
  "autocite",
  "parencite",
  "textcite",
  "nocite",
  "bibliography",
  "bibliographystyle",
  "addbibresource",
  "includegraphics",
  "graphicspath",
  "input",
  "include",
  "includeonly",
  "url",
  "texttt",
  "verb",
  "lstinline",
  "color",
  "textcolor",
  "definecolor",
  "colorlet",
  "setmainfont",
  "setsansfont",
  "setmonofont",
  "newfontfamily",
  "fontspec",
  "babelprovide",
  "selectlanguage",
  "foreignlanguage",
  "hspace",
  "vspace",
  "setlength",
  "addtolength",
  "setcounter",
  "stepcounter",
  "newcommand",
  "renewcommand",
  "providecommand",
  "DeclareMathOperator",
  "pagestyle",
  "thispagestyle",
  "geometry",
  "hypersetup",
  "tikzset",
  "pgfplotsset",
]);

/** Commandes dont seul le 1er argument {...} est technique, le 2e étant de la prose (ex: \href{url}{texte}). */
const SKIP_FIRST_ARG_ONLY_CMDS = new Set([
  "href",
  "textcolor",
  "colorbox",
  "foreignlanguage",
]);

function isEscaped(src: string, idx: number): boolean {
  let bs = 0;
  let j = idx - 1;
  while (j >= 0 && src[j] === "\\") {
    bs += 1;
    j -= 1;
  }
  return bs % 2 === 1;
}

function skipBalanced(src: string, start: number, openCh: string, closeCh: string): number {
  if (src[start] !== openCh) return start;
  let depth = 1;
  let i = start + 1;
  while (i < src.length && depth > 0) {
    const ch = src[i]!;
    if (ch === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (ch === openCh) depth += 1;
    else if (ch === closeCh) depth -= 1;
    i += 1;
  }
  return i;
}

function buildLineStarts(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i += 1) {
    if (src[i] === "\n") {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLineCol(lineStarts: number[], offset: number): { line: number; col: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid]! <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const idx = Math.max(0, hi);
  return {
    line: idx + 1,
    col: offset - lineStarts[idx]! + 1,
  };
}

/**
 * Extrait uniquement les mots de prose (FR/EN/AR) avec leurs positions exactes
 * dans le source `.tex`, en ignorant le préambule, les commentaires, les maths
 * et toutes les macros techniques LaTeX.
 */
export function extractLatexProseWords(source: string): ExtractedProseWord[] {
  const len = source.length;
  const masked = new Uint8Array(len); // 0 = prose possible, 1 = ignoré

  // 1. Si \begin{document} est présent, ignorer le préambule
  const beginDocIdx = source.indexOf("\\begin{document}");
  let i = 0;
  if (beginDocIdx !== -1) {
    const bodyStart = beginDocIdx + "\\begin{document}".length;
    masked.fill(1, 0, bodyStart);
    i = bodyStart;
  }

  // Ignorer tout ce qui suit \end{document}
  const endDocIdx = source.indexOf("\\end{document}");
  const limit = endDocIdx !== -1 ? endDocIdx : len;
  if (endDocIdx !== -1) {
    masked.fill(1, endDocIdx, len);
  }

  while (i < limit) {
    const ch = source[i]!;

    // Commentaires % ... \n
    if (ch === "%" && !isEscaped(source, i)) {
      const nl = source.indexOf("\n", i);
      const end = nl === -1 ? limit : Math.min(nl, limit);
      masked.fill(1, i, end);
      i = end;
      continue;
    }

    // Maths $$...$$ ou $...$
    if (ch === "$" && !isEscaped(source, i)) {
      const isDouble = source[i + 1] === "$";
      const delim = isDouble ? "$$" : "$";
      let j = i + delim.length;
      while (j < limit) {
        if (source[j] === "$" && !isEscaped(source, j)) {
          if (isDouble && source[j + 1] === "$") {
            j += 2;
            break;
          }
          if (!isDouble) {
            j += 1;
            break;
          }
        }
        j += 1;
      }
      masked.fill(1, i, Math.min(j, limit));
      i = j;
      continue;
    }

    // Commandes \...
    if (ch === "\\") {
      const next = source[i + 1];
      // Maths \[ ... \] et \( ... \)
      if (next === "[" || next === "(") {
        const closeSeq = next === "[" ? "\\]" : "\\)";
        const closeIdx = source.indexOf(closeSeq, i + 2);
        const end = closeIdx === -1 ? limit : Math.min(closeIdx + 2, limit);
        masked.fill(1, i, end);
        i = end;
        continue;
      }

      // Commande alphabétique \foo ou \foo*
      if (next && /[A-Za-z@]/.test(next)) {
        let j = i + 1;
        while (j < limit && /[A-Za-z@]/.test(source[j]!)) j += 1;
        const cmdName = source.slice(i + 1, j);
        if (source[j] === "*") j += 1;

        // Masquer le nom de la commande elle-même
        masked.fill(1, i, j);

        // \verb|...|
        if (cmdName === "verb" && j < limit) {
          const delimCh = source[j]!;
          const closeVerb = source.indexOf(delimCh, j + 1);
          const end = closeVerb === -1 ? limit : Math.min(closeVerb + 1, limit);
          masked.fill(1, j, end);
          i = end;
          continue;
        }

        // \begin{env} -> si env est dans SKIP_ENVS, masquer jusqu'à \end{env}
        if (cmdName === "begin") {
          let k = j;
          while (k < limit && /[ \t]/.test(source[k]!)) k += 1;
          if (source[k] === "{") {
            const closeBrace = skipBalanced(source, k, "{", "}");
            const envName = source.slice(k + 1, closeBrace - 1).trim();
            masked.fill(1, j, Math.min(closeBrace, limit));
            if (SKIP_ENVS.has(envName)) {
              const endTag = `\\end{${envName}}`;
              const endPos = source.indexOf(endTag, closeBrace);
              const envEnd = endPos === -1 ? limit : Math.min(endPos + endTag.length, limit);
              masked.fill(1, closeBrace, envEnd);
              i = envEnd;
              continue;
            }
            // Ignorer options [...] immédiates de \begin{env}[...]
            let optPos = closeBrace;
            while (optPos < limit && /[ \t]/.test(source[optPos]!)) optPos += 1;
            if (source[optPos] === "[") {
              const optEnd = skipBalanced(source, optPos, "[", "]");
              masked.fill(1, optPos, Math.min(optEnd, limit));
              i = optEnd;
              continue;
            }
            i = closeBrace;
            continue;
          }
        }

        // Commandes avec 1er arg technique + 2e arg prose (\href{url}{texte}, \textcolor{red}{texte})
        if (SKIP_FIRST_ARG_ONLY_CMDS.has(cmdName)) {
          let k = j;
          while (k < limit && /[ \t]/.test(source[k]!)) k += 1;
          if (source[k] === "[") {
            const optEnd = skipBalanced(source, k, "[", "]");
            masked.fill(1, k, Math.min(optEnd, limit));
            k = optEnd;
            while (k < limit && /[ \t]/.test(source[k]!)) k += 1;
          }
          if (source[k] === "{") {
            const argEnd = skipBalanced(source, k, "{", "}");
            masked.fill(1, k, Math.min(argEnd, limit));
            i = argEnd;
            continue;
          }
        }

        // Commandes entièrement techniques : masquer options [...] et arguments {...}
        if (SKIP_ALL_ARGS_CMDS.has(cmdName)) {
          let k = j;
          while (k < limit) {
            while (k < limit && /[ \t]/.test(source[k]!)) k += 1;
            if (source[k] === "[") {
              const end = skipBalanced(source, k, "[", "]");
              masked.fill(1, k, Math.min(end, limit));
              k = end;
            } else if (source[k] === "{") {
              const end = skipBalanced(source, k, "{", "}");
              masked.fill(1, k, Math.min(end, limit));
              k = end;
            } else {
              break;
            }
          }
          i = k;
          continue;
        }

        // Pour les autres commandes (\section[short]{Titre}, \textbf{mot}), masquer les [...] optionnels
        let k = j;
        while (k < limit && /[ \t]/.test(source[k]!)) k += 1;
        if (source[k] === "[") {
          const optEnd = skipBalanced(source, k, "[", "]");
          masked.fill(1, k, Math.min(optEnd, limit));
          i = optEnd;
          continue;
        }

        i = j;
        continue;
      }

      // Commande d'un seul caractère (\%, \&, \_, \\, \,)
      masked.fill(1, i, Math.min(i + 2, limit));
      i += 2;
      continue;
    }

    i += 1;
  }

  // 2. Extraire les mots latins et arabes dans les zones non masquées
  const lineStarts = buildLineStarts(source);
  const words: ExtractedProseWord[] = [];
  const wordRegex = /[\p{L}\u0621-\u064A\u0671-\u06D3]+(?:['’-][\p{L}]+)*/gu;

  let match: RegExpExecArray | null;
  while ((match = wordRegex.exec(source)) !== null) {
    const from = match.index;
    const rawWord = match[0]!;
    const to = from + rawWord.length;

    if (from >= limit || rawWord.length < 2) continue;

    let isMasked = false;
    for (let p = from; p < to; p += 1) {
      if (masked[p] === 1) {
        isMasked = true;
        break;
      }
    }
    if (isMasked) continue;

    // Ignorer les sigles TOUT EN MAJUSCULES (ex: PDF, CNRS, LaTeX, IEEE, UTF)
    if (/^[A-Z]{2,}$/.test(rawWord)) continue;

    const isArabic = /[\u0600-\u06FF]/.test(rawWord);
    const { line, col } = offsetToLineCol(lineStarts, from);
    words.push({
      word: rawWord,
      from,
      to,
      line,
      col,
      scriptLang: isArabic ? "ar" : "latin",
    });
  }

  return words;
}
