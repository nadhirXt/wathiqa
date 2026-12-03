import { stripUnescapedComment } from "../intellisense/documentContext.ts";

export type BilingualLanguageCode = "french" | "arabic" | "english";
export type BilingualDocMode = "auto" | BilingualLanguageCode;
export type ArabicDigitsMode = "western" | "eastern";

export interface DetectedBilingualStats {
  hasArabic: boolean;
  arabicChars: number;
  latinChars: number;
  dominantLang: BilingualLanguageCode;
  effectiveMainLang: BilingualLanguageCode;
  hasManagedBlock: boolean;
  managedMainLang: BilingualLanguageCode | null;
  managedArabicFont: string | null;
  managedDigits: ArabicDigitsMode | null;
  usesThemeInput: boolean;
  hasCustomLangSetup: boolean;
  hasManualBabelWithoutArabic: boolean;
}

const WATHIQA_LANG_PASS = "% [wathiqa-lang:pass]";
const WATHIQA_LANG_PASS_LINE = "\\PassOptionsToPackage{bidi=basic, provide=*}{babel}";
const WATHIQA_LANG_START = "% [wathiqa-lang:start]";
const WATHIQA_LANG_END = "% [wathiqa-lang:end]";

const ARABIC_CHAR_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function isStrongRtlCp(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) ||
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff) ||
    cp === 0x200f ||
    cp === 0x2067
  );
}

function isStrongLtrCp(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) ||
    (cp >= 0x0061 && cp <= 0x007a) ||
    (cp >= 0x00c0 && cp <= 0x00d6) ||
    (cp >= 0x00d8 && cp <= 0x00f6) ||
    (cp >= 0x00f8 && cp <= 0x02af) ||
    (cp >= 0x0370 && cp <= 0x03ff) ||
    (cp >= 0x0400 && cp <= 0x04ff) ||
    cp === 0x200e ||
    cp === 0x2066
  );
}

function sanitizeTexFontName(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? "")
    .replace(/[\r\n\x00-\x1f\x7f{}[\]\\$%&#~^]/g, "")
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Détecte la direction dominante d'un texte brut ou d'un bloc à partir de son
 * premier caractère fort (en ignorant espaces, chiffres, ponctuation et `\commandes`).
 */
export function detectTextScriptDirection(text: string): "ltr" | "rtl" {
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    if (ch === "\\") {
      i++;
      while (i < n && /[A-Za-z@*]/.test(text[i]!)) {
        i++;
      }
      continue;
    }
    const cp = text.codePointAt(i)!;
    if (isStrongRtlCp(cp)) {
      return "rtl";
    }
    if (isStrongLtrCp(cp)) {
      return "ltr";
    }
    i += cp > 0xffff ? 2 : 1;
  }
  return "ltr";
}

function stripNonProseForLangCount(body: string): string {
  const withoutComments = body
    .split(/\r?\n/)
    .map((l) => stripUnescapedComment(l))
    .join("\n");

  return withoutComments
    .replace(/\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?|tikzpicture|verbatim\*?|lstlisting|minted)\}[\s\S]*?\\end\{[^}]+\}/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^$\n]+\$/g, " ")
    .replace(/\\(?:label|ref|eqref|pageref|autoref|cite[pt]?|autocite|includegraphics|usepackage|documentclass|begin|end|input|include|bibliographystyle|bibliography)\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/g, " ")
    .replace(/\\[A-Za-z@]+\*?/g, " ");
}

function guessLatinLanguage(plainText: string): "french" | "english" {
  const lower = ` ${plainText.toLowerCase()} `;
  if (/[àâæçéèêëîïôœùûüÿ]/i.test(plainText)) {
    return "french";
  }
  const frHits = (lower.match(/\b(le|la|les|des|une|dans|avec|pour|est|sont|nous|vous|cette|introduction|chapitre|rapport)\b/g) ?? []).length;
  const enHits = (lower.match(/\b(the|and|for|with|this|that|are|was|were|from|introduction|chapter|report|section)\b/g) ?? []).length;
  return enHits > frHits + 1 ? "english" : "french";
}

function findUncommentedBeginDocument(normalized: string): number {
  const lines = normalized.split("\n");
  let offset = 0;
  for (const line of lines) {
    const code = stripUnescapedComment(line);
    const localIdx = code.indexOf("\\begin{document}");
    if (localIdx !== -1) {
      return offset + localIdx;
    }
    offset += line.length + 1;
  }
  return -1;
}

function detectHeadingsOrTitleScript(codeWithoutComments: string): {
  hasArabicHeadingOrTitle: boolean;
  hasLatinHeadingOrTitle: boolean;
} {
  let hasArabicHeadingOrTitle = false;
  let hasLatinHeadingOrTitle = false;

  const titleMatch = /\\title(?:\[[^\]]*\])?\{([^}]*)\}/.exec(
    codeWithoutComments,
  );
  if (titleMatch?.[1]?.trim()) {
    const dir = detectTextScriptDirection(titleMatch[1]);
    if (dir === "rtl") hasArabicHeadingOrTitle = true;
    else hasLatinHeadingOrTitle = true;
  }

  const firstHeadingMatch =
    /\\(?:part|chapter|section)\*?(?:\[[^\]]*\])?\{([^}]*)\}/.exec(
      codeWithoutComments,
    );
  if (firstHeadingMatch?.[1]?.trim()) {
    const dir = detectTextScriptDirection(firstHeadingMatch[1]);
    if (dir === "rtl") hasArabicHeadingOrTitle = true;
    else hasLatinHeadingOrTitle = true;
  }

  return { hasArabicHeadingOrTitle, hasLatinHeadingOrTitle };
}

/**
 * Analyse la proportion FR/EN/AR dans le document et l'état du préambule bilingue.
 */
export function analyzeDocumentLanguages(source: string): DetectedBilingualStats {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const beginDocIdx = findUncommentedBeginDocument(normalized);
  const preamble =
    beginDocIdx !== -1 ? normalized.slice(0, beginDocIdx) : normalized;
  const body =
    beginDocIdx !== -1
      ? normalized.slice(beginDocIdx + "\\begin{document}".length)
      : normalized;

  const startMarkerIdx = preamble.indexOf(WATHIQA_LANG_START);
  const endMarkerIdx =
    startMarkerIdx !== -1
      ? preamble.indexOf(WATHIQA_LANG_END, startMarkerIdx)
      : -1;
  const hasManagedBlock = startMarkerIdx !== -1 && endMarkerIdx > startMarkerIdx;

  let managedMainLang: BilingualLanguageCode | null = null;
  let managedArabicFont: string | null = null;
  let managedDigits: ArabicDigitsMode | null = null;
  let preambleOutsideManaged = preamble;

  if (hasManagedBlock) {
    const managedSlice = preamble.slice(
      startMarkerIdx,
      endMarkerIdx + WATHIQA_LANG_END.length,
    );
    preambleOutsideManaged =
      preamble.slice(0, startMarkerIdx) +
      preamble.slice(endMarkerIdx + WATHIQA_LANG_END.length);

    const mainM = /\\babelprovide\[[^\]]*\bmain\b[^\]]*\]\{(french|arabic|english)\}/.exec(
      managedSlice,
    );
    if (mainM?.[1]) {
      managedMainLang = mainM[1] as BilingualLanguageCode;
    }
    const fontM = /\\babelfont\[arabic\]\{rm\}(?:\[[^\]]*\])?\{([^}]+)\}/.exec(
      managedSlice,
    );
    if (fontM?.[1]) {
      managedArabicFont = fontM[1].trim();
    }
    managedDigits = /\bmaparabic\b/.test(managedSlice) ? "eastern" : "western";
  }

  const preambleCode = preambleOutsideManaged
    .split("\n")
    .map((l) => stripUnescapedComment(l))
    .join("\n");

  const usesThemeInput = /\\input\s*\{\s*(?:\.\/)?wathiqa-theme\.tex\s*\}/.test(
    preambleCode,
  );
  const hasBabelPkg = /\\usepackage(?:\s*\[[^\]]*\])?\s*\{\s*babel\s*\}/.test(
    preambleCode,
  );
  const hasPolyglossiaOrLegacyArabicPkg =
    /\\usepackage(?:\s*\[[^\]]*\])?\s*\{[^}]*\b(?:polyglossia|arabluatex|arabxetex|arabi)\b[^}]*\}/.test(
      preambleCode,
    ) || /\\set(?:main|other)language\b/.test(preambleCode);
  const hasArabicInManualPreamble =
    /\\usepackage\s*\[[^\]]*\barabic\b[^\]]*\]\s*\{\s*babel\s*\}/.test(
      preambleCode,
    ) ||
    /\\babelprovide(?:\s*\[[^\]]*\])?\s*\{\s*arabic\s*\}/.test(preambleCode) ||
    /\\babelfont\s*\[\s*arabic\s*\]/.test(preambleCode);

  const hasManualLangPkg =
    hasBabelPkg ||
    hasPolyglossiaOrLegacyArabicPkg ||
    /\\babelprovide\b/.test(preambleCode);

  const hasManualBabelWithoutArabic =
    !usesThemeInput &&
    hasBabelPkg &&
    !hasPolyglossiaOrLegacyArabicPkg &&
    !hasArabicInManualPreamble;

  const prose = stripNonProseForLangCount(body);
  let arabicChars = 0;
  let latinChars = 0;
  for (let i = 0; i < prose.length; ) {
    const cp = prose.codePointAt(i)!;
    if (
      (cp >= 0x0600 && cp <= 0x06ff) ||
      (cp >= 0x0750 && cp <= 0x077f) ||
      (cp >= 0x08a0 && cp <= 0x08ff) ||
      (cp >= 0xfb50 && cp <= 0xfdff) ||
      (cp >= 0xfe70 && cp <= 0xfeff)
    ) {
      arabicChars++;
    } else if (
      (cp >= 0x0041 && cp <= 0x005a) ||
      (cp >= 0x0061 && cp <= 0x007a) ||
      (cp >= 0x00c0 && cp <= 0x02af)
    ) {
      latinChars++;
    }
    i += cp > 0xffff ? 2 : 1;
  }

  const bodyCode = body
    .split("\n")
    .map((l) => stripUnescapedComment(l))
    .join("\n");
  const fullCodeWithoutComments = `${preambleCode}\n${bodyCode}`;
  const hasArabic = arabicChars > 0 || ARABIC_CHAR_RE.test(bodyCode);

  const { hasArabicHeadingOrTitle, hasLatinHeadingOrTitle } =
    detectHeadingsOrTitleScript(fullCodeWithoutComments);

  let dominantLang: BilingualLanguageCode;
  if (arabicChars > 0 && latinChars === 0) {
    dominantLang = "arabic";
  } else if (hasArabicHeadingOrTitle && arabicChars > latinChars) {
    dominantLang = "arabic";
  } else if (
    !hasLatinHeadingOrTitle &&
    arabicChars >= 60 &&
    arabicChars >= latinChars * 3
  ) {
    dominantLang = "arabic";
  } else {
    dominantLang = guessLatinLanguage(prose);
  }

  let effectiveMainLang: BilingualLanguageCode = managedMainLang ?? dominantLang;
  if (!managedMainLang && hasManualLangPkg) {
    const manualMain =
      /\\babelprovide\[[^\]]*\bmain\b[^\]]*\]\{(french|arabic|english)\}/.exec(
        preambleCode,
      ) ?? /\\setdefaultlanguage(?:\[[^\]]*\])?\{(french|arabic|english)\}/.exec(preambleCode);
    if (manualMain?.[1]) {
      effectiveMainLang = manualMain[1] as BilingualLanguageCode;
    } else if (/\\usepackage\[[^\]]*\barabic\b[^\]]*\]\{babel\}/.test(preambleCode)) {
      effectiveMainLang = "arabic";
    } else if (/\\usepackage\[[^\]]*\bfrench\b[^\]]*\]\{babel\}/.test(preambleCode)) {
      effectiveMainLang = "french";
    } else if (/\\usepackage\[[^\]]*\benglish\b[^\]]*\]\{babel\}/.test(preambleCode)) {
      effectiveMainLang = "english";
    }
  }

  return {
    hasArabic,
    arabicChars,
    latinChars,
    dominantLang,
    effectiveMainLang,
    hasManagedBlock,
    managedMainLang,
    managedArabicFont,
    managedDigits,
    usesThemeInput,
    hasCustomLangSetup: usesThemeInput || hasManualLangPkg,
    hasManualBabelWithoutArabic,
  };
}

function buildManagedBilingualBlock(opts: {
  mainLang: BilingualLanguageCode;
  secondaryLangs: readonly BilingualLanguageCode[];
  arabicFont: string;
  latinFont: string;
  digits: ArabicDigitsMode;
  defineLatinFont: boolean;
  babelAlreadyLoaded: boolean;
  fontspecAlreadyLoaded: boolean;
  makeArabicMainWithExistingBabel: boolean;
}): string {
  const safeAr = sanitizeTexFontName(opts.arabicFont, "Amiri");
  const safeLat = sanitizeTexFontName(opts.latinFont, "FreeSerif");

  const formatProvide = (lang: BilingualLanguageCode, isMain: boolean): string => {
    const items: string[] = ["import"];
    if (isMain) items.push("main");
    items.push("onchar=ids fonts");
    if (lang === "arabic" && opts.digits === "eastern") {
      items.push("maparabic");
    }
    return `  \\babelprovide[${items.join(", ")}]{${lang}}`;
  };

  const lines: string[] = [
    WATHIQA_LANG_START,
    "\\usepackage{iftex}",
    "\\ifTUTeX",
  ];

  if (!opts.fontspecAlreadyLoaded) {
    lines.push("  \\usepackage{fontspec}");
  }

  if (opts.babelAlreadyLoaded) {
    lines.push(formatProvide("arabic", opts.makeArabicMainWithExistingBabel));
  } else {
    lines.push(
      "  \\ifLuaTeX",
      "    \\usepackage[bidi=basic]{babel}",
      "  \\else",
      "    \\usepackage[bidi=default]{babel}",
      "  \\fi",
      formatProvide(opts.mainLang, true),
    );
    for (const sec of opts.secondaryLangs) {
      lines.push(formatProvide(sec, false));
    }
  }

  if (opts.defineLatinFont) {
    lines.push(`  \\babelfont{rm}{${safeLat}}`);
    lines.push("  \\babelfont{sf}{FreeSans}");
  }
  if (
    opts.babelAlreadyLoaded ||
    opts.mainLang === "arabic" ||
    opts.secondaryLangs.includes("arabic")
  ) {
    lines.push(`  \\babelfont[arabic]{rm}[Renderer=HarfBuzz]{${safeAr}}`);
    lines.push(`  \\babelfont[arabic]{sf}[Renderer=HarfBuzz]{${safeAr}}`);
  }
  lines.push("  \\providecommand{\\ar}[1]{\\foreignlanguage{arabic}{#1}}");
  lines.push("  \\providecommand{\\fr}[1]{\\foreignlanguage{french}{#1}}");
  lines.push("\\fi");
  lines.push(WATHIQA_LANG_END);
  return lines.join("\n");
}

function injectPassOptionsAfterDocumentclass(preamble: string): string {
  if (preamble.includes(WATHIQA_LANG_PASS)) {
    return preamble;
  }
  const lines = preamble.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const code = stripUnescapedComment(lines[i]!);
    if (/\\usepackage(?:\s*\[[^\]]*\])?\s*\{\s*babel\s*\}/.test(code)) {
      if (/\bbidi\s*=/.test(code)) {
        return preamble;
      }
      break;
    }
    if (/\\PassOptionsToPackage\s*\{[^}]*\bbidi\s*=[^}]*\}\s*\{\s*babel\s*\}/.test(code)) {
      return preamble;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const code = stripUnescapedComment(lines[i]!);
    if (/\\documentclass(?:\s*\[[^\]]*\])?\s*\{[^}]+\}/.test(code)) {
      lines.splice(i + 1, 0, WATHIQA_LANG_PASS, WATHIQA_LANG_PASS_LINE);
      return lines.join("\n");
    }
  }
  return `${WATHIQA_LANG_PASS}\n${WATHIQA_LANG_PASS_LINE}\n${preamble}`;
}

/**
 * Retire proprement les directives gérées par Wathiqa (`% [wathiqa-lang:pass]` et
 * `% [wathiqa-lang:start] ... % [wathiqa-lang:end]`) avant `\begin{document}`.
 */
export function stripManagedBilingualPreamble(source: string): string {
  if (
    !source.includes(WATHIQA_LANG_START) &&
    !source.includes(WATHIQA_LANG_PASS)
  ) {
    return source;
  }
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const normalized = withoutBom.replace(/\r\n/g, "\n");

  const beginDocIdx = findUncommentedBeginDocument(normalized);
  let preamble =
    beginDocIdx !== -1 ? normalized.slice(0, beginDocIdx) : normalized;
  const rest = beginDocIdx !== -1 ? normalized.slice(beginDocIdx) : "";

  const startIdx = preamble.indexOf(WATHIQA_LANG_START);
  const endIdx =
    startIdx !== -1 ? preamble.indexOf(WATHIQA_LANG_END, startIdx) : -1;
  if (startIdx !== -1 && endIdx > startIdx) {
    const before = preamble.slice(0, startIdx).replace(/\n$/, "");
    let after = preamble.slice(endIdx + WATHIQA_LANG_END.length);
    if (after.startsWith("\n")) {
      after = after.slice(1);
    }
    preamble = before ? `${before}\n${after}` : after;
  }

  if (preamble.includes(WATHIQA_LANG_PASS)) {
    const lines = preamble.split("\n");
    const filtered: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]?.trim() === WATHIQA_LANG_PASS) {
        if (lines[i + 1]?.trim() === WATHIQA_LANG_PASS_LINE) {
          i++;
        }
        continue;
      }
      filtered.push(lines[i]!);
    }
    preamble = filtered.join("\n");
  }

  const rebuilt = `${preamble}${rest}`;
  const formatted = nl === "\r\n" ? rebuilt.replace(/\n/g, "\r\n") : rebuilt;
  return hasBom ? `\uFEFF${formatted}` : formatted;
}

/**
 * Injecte ou met à jour de manière idempotente le préambule bilingue géré
 * (`% [wathiqa-lang:start] ... % [wathiqa-lang:end]`) juste avant `\begin{document}`.
 * Ne touche jamais aux documents contrôlés par `wathiqa-theme.tex` ou par une
 * configuration manuelle `polyglossia`/arabe existante, tout en enrichissant
 * sûrement un `.tex` français avec `\usepackage[french]{babel}`.
 */
export function syncBilingualPreamble(
  source: string,
  opts: {
    mode: BilingualDocMode;
    arabicFont?: string;
    latinFont?: string;
    digits?: ArabicDigitsMode;
    forceInject?: boolean;
  },
): string {
  const hasBom = source.startsWith("\uFEFF");
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const withoutBom = hasBom ? source.slice(1) : source;
  const normalized = withoutBom.replace(/\r\n/g, "\n");

  const beginDocIdx = findUncommentedBeginDocument(normalized);
  if (beginDocIdx === -1) {
    return source;
  }

  const stats = analyzeDocumentLanguages(normalized);
  if (
    stats.usesThemeInput ||
    (stats.hasCustomLangSetup &&
      !stats.hasManagedBlock &&
      !stats.hasManualBabelWithoutArabic)
  ) {
    return source;
  }

  const mainLang: BilingualLanguageCode =
    opts.mode === "auto" ? stats.dominantLang : opts.mode;

  const needArabicSupport =
    stats.hasArabic || mainLang === "arabic" || opts.forceInject === true;
  if (!stats.hasManagedBlock && !needArabicSupport) {
    return source;
  }

  const secondaryLangs: BilingualLanguageCode[] = [];
  if (mainLang === "arabic") {
    secondaryLangs.push(
      stats.latinChars > 0
        ? stats.dominantLang === "english"
          ? "english"
          : "french"
        : "french",
    );
  } else if (needArabicSupport) {
    secondaryLangs.push("arabic");
  }

  let preamble = normalized.slice(0, beginDocIdx);
  if (stats.hasManualBabelWithoutArabic && needArabicSupport) {
    preamble = injectPassOptionsAfterDocumentclass(preamble);
  }

  const startIdx = preamble.indexOf(WATHIQA_LANG_START);
  const endIdx =
    startIdx !== -1 ? preamble.indexOf(WATHIQA_LANG_END, startIdx) : -1;

  const preambleOutside =
    startIdx !== -1 && endIdx > startIdx
      ? preamble.slice(0, startIdx) + preamble.slice(endIdx + WATHIQA_LANG_END.length)
      : preamble;
  const preambleOutsideCode = preambleOutside
    .split("\n")
    .map((l) => stripUnescapedComment(l))
    .join("\n");
  const hasExplicitFontOutside = /\\(?:setmainfont|babelfont\{rm\})/.test(
    preambleOutsideCode,
  );
  const fontspecAlreadyLoaded =
    /\\usepackage(?:\s*\[[^\]]*\])?\s*\{\s*fontspec\s*\}/.test(
      preambleOutsideCode,
    );

  const block = buildManagedBilingualBlock({
    mainLang,
    secondaryLangs,
    arabicFont: opts.arabicFont || stats.managedArabicFont || "Amiri",
    latinFont: opts.latinFont || "FreeSerif",
    digits: opts.digits ?? stats.managedDigits ?? "western",
    defineLatinFont: !hasExplicitFontOutside,
    babelAlreadyLoaded: stats.hasManualBabelWithoutArabic,
    fontspecAlreadyLoaded,
    makeArabicMainWithExistingBabel:
      stats.hasManualBabelWithoutArabic && mainLang === "arabic",
  });

  let nextPreamble: string;
  if (startIdx !== -1 && endIdx > startIdx) {
    nextPreamble =
      preamble.slice(0, startIdx) +
      block +
      preamble.slice(endIdx + WATHIQA_LANG_END.length);
  } else {
    const trimmedPre = preamble.replace(/[ \t]*$/, "");
    const joiner = trimmedPre.endsWith("\n") ? "" : "\n";
    nextPreamble = `${trimmedPre}${joiner}${block}\n`;
  }

  const rebuilt = `${nextPreamble}${normalized.slice(beginDocIdx)}`;
  const formatted = nl === "\r\n" ? rebuilt.replace(/\n/g, "\r\n") : rebuilt;
  return hasBom ? `\uFEFF${formatted}` : formatted;
}
