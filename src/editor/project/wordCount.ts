export interface LatexWordCountStats {
  words: number;
  mathBlocks: number;
  characters: number;
}

const MATH_ENV_NAMES = [
  "equation\\*?",
  "align\\*?",
  "alignat\\*?",
  "gather\\*?",
  "multline\\*?",
  "eqnarray\\*?",
  "flalign\\*?",
  "math",
  "displaymath",
] as const;

const NON_TEXT_ENV_NAMES = [
  "verbatim\\*?",
  "lstlisting",
  "minted",
  "tikzpicture",
  "filecontents\\*?",
  "comment",
] as const;

const STRIP_MACRO_WITH_ARG_RE =
  /\\(?:label|ref|eqref|pageref|autoref|cref|Cref|cite|citet|citep|parencite|textcite|autocite|nocite|includegraphics|input|include|bibliography|bibliographystyle|addbibresource|usepackage|RequirePackage|documentclass|begin|end|hspace|vspace|color|setlength|addtolength|pagestyle|thispagestyle)\*?(?:\s*\[[^\]]*\])?(?:\s*\{[^{}]*\})*/g;

const STRIP_FIRST_ARG_KEEP_SECOND_RE = /\\(?:textcolor|href)\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}\s*\{/g;

const MULTILINGUAL_WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

function extractDocumentBody(source: string): string {
  const beginMatch = /^[^%\n]*\\begin\s*\{\s*document\s*\}/m.exec(source);
  if (!beginMatch) {
    return source;
  }
  const bodyStart = beginMatch.index + beginMatch[0].length;
  const rest = source.slice(bodyStart);
  const endMatch = /^[^%\n]*\\end\s*\{\s*document\s*\}/m.exec(rest);
  return endMatch ? rest.slice(0, endMatch.index) : rest;
}

function stripUnescapedComments(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/(?<!\\)%.*$/, ""))
    .join("\n");
}

/**
 * Compteur de mots LaTeX pur TypeScript :
 * - ignore préambule (si `\begin{document}` présent), commentaires `%`, environnements bruts/TikZ
 * - compte les blocs mathématiques à part (`mathBlocks`)
 * - conserve le texte des titres/mises en forme (`\section`, `\textbf`, `\caption`, `\footnote`, etc.)
 * - supporte FR / EN / AR (lettres Unicode).
 */
export function countLatexWords(source: string): LatexWordCountStats {
  if (!source || !source.trim()) {
    return { words: 0, mathBlocks: 0, characters: 0 };
  }

  // 1. Retirer commentaires sur le document complet avant extraction du corps
  const uncommentedFull = stripUnescapedComments(source);
  let text = extractDocumentBody(uncommentedFull);

  // 2. Retirer les environnements non textuels (code, TikZ, commentaires)
  for (const env of NON_TEXT_ENV_NAMES) {
    const re = new RegExp(`\\\\begin\\s*\\{\\s*${env}\\s*\\}[\\s\\S]*?\\\\end\\s*\\{\\s*${env}\\s*\\}`, "g");
    text = text.replace(re, " ");
  }

  // 3. Compter et retirer les blocs mathématiques
  let mathBlocks = 0;
  const countAndStrip = (re: RegExp) => {
    text = text.replace(re, () => {
      mathBlocks += 1;
      return " ";
    });
  };

  for (const env of MATH_ENV_NAMES) {
    const re = new RegExp(`\\\\begin\\s*\\{\\s*${env}\\s*\\}[\\s\\S]*?\\\\end\\s*\\{\\s*${env}\\s*\\}`, "g");
    countAndStrip(re);
  }
  countAndStrip(/\$\$[\s\S]*?\$\$/g);
  countAndStrip(/\\\[[\s\S]*?\\\]/g);
  countAndStrip(/\\\([\s\S]*?\\\)/g);
  countAndStrip(/(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g);

  // 4. Retirer les macros non textuelles + leurs arguments
  text = text.replace(STRIP_FIRST_ARG_KEEP_SECOND_RE, " {");
  text = text.replace(STRIP_MACRO_WITH_ARG_RE, " ");

  // 5. Conserver le texte intérieur des macros de structure/style : retirer noms \cmd* et options [...]
  text = text.replace(/\\[%&$#_{}]/g, " ");
  text = text.replace(/\\[a-zA-Z@]+\*?(?:\s*\[[^\]]*\])?/g, " ");
  text = text.replace(/[{}~]/g, " ");

  const wordMatches = text.match(MULTILINGUAL_WORD_RE);
  const words = wordMatches ? wordMatches.length : 0;
  const characters = text.replace(/\s+/g, " ").trim().length;

  return { words, mathBlocks, characters };
}

export function formatWordCount(
  words: number,
  lang: "fr" | "en" | "ar",
): string {
  const safe = Math.max(0, Math.round(words));
  const formatted =
    lang === "fr"
      ? safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f")
      : safe.toLocaleString(lang === "ar" ? "ar-EG" : "en-US");
  const unit = lang === "ar" ? "كلمة" : lang === "en" ? "words" : "mots";
  return `${formatted} ${unit}`;
}
