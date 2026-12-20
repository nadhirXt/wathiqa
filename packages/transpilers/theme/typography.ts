import {
  LATEX_ORIGINAL_MAIN_FONT,
  LATEX_ORIGINAL_MATH_FONT,
  PAIRED_MATH_FONTS,
  VALID_LANGUAGES,
} from "./presets.ts";
import type {
  HeadingLevelId,
  ThemeLanguageCode,
  ThemeLanguageConfig,
  ThemeTranspileContext,
} from "./types.ts";

export function clampNumber(
  value: number,
  min: number,
  max: number,
  fallback: number,
  decimals = 2,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.min(max, Math.max(min, value));
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

export function formatNum(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * Valide et normalise une couleur hexadécimale `#RRGGBB` vers `RRGGBB` (pour `xcolor` HTML).
 * Empêche toute injection LaTeX dans `\definecolor`.
 */
export function normalizeHexColor(raw: string, fallbackHex: string): string {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(raw.trim());
  if (match && match[1]) {
    return match[1].toUpperCase();
  }
  const fb = /^#?([0-9a-fA-F]{6})$/.exec(fallbackHex.trim());
  return fb && fb[1] ? fb[1].toUpperCase() : "003A70";
}

export function normalizeOptionalHexColor(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  const match = /^#?([0-9a-fA-F]{6})$/.exec(raw.trim());
  return match && match[1] ? `#${match[1].toUpperCase()}` : undefined;
}

/**
 * Nettoie un nom de police système ou un nom de thème Beamer (alphanumérique, espaces, tirets, points).
 * Bloque toute injection de commande TeX (`\`, `{`, `}`, `%`, `#`).
 */
export function sanitizeIdentifierName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Nettoie un texte destiné à une ligne de commentaire LaTeX `% ...` :
 * supprime uniquement les sauts de ligne (`\r`, `\n`, séparateurs Unicode) pour empêcher
 * toute évasion du commentaire tout en conservant fidèlement les accents français.
 */
export function sanitizeCommentText(raw: string, fallback = "Thème"): string {
  const cleaned = raw
    .replace(/[\r\n\u0085\u2028\u2029\x00-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

/**
 * Échappe le texte libre d'en-tête/pied de page tout en préservant les jetons sûrs
 * `\thepage`, `\leftmark` et `\rightmark`.
 */
export function sanitizeHeaderFooterText(raw: string): string {
  const trimmed = raw
    .replace(/[\r\n\u0085\u2028\u2029\x00-\x1f\x7f]/g, " ")
    .trim();
  if (!trimmed) {
    return "";
  }
  const tokens: string[] = [];
  const placeholderText = trimmed.replace(
    /\\(thepage|leftmark|rightmark)\b/g,
    (match) => {
      const idx = tokens.length;
      tokens.push(match);
      return `@@WATHIQATOKEN${idx}@@`;
    },
  );

  const ESCAPE_MAP: Record<string, string> = {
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

  let escaped = placeholderText.replace(
    /[\\#$%&_{}~^]/g,
    (ch) => ESCAPE_MAP[ch] ?? ch,
  );

  tokens.forEach((tok, idx) => {
    escaped = escaped.replace(`@@WATHIQATOKEN${idx}@@`, tok);
  });

  return escaped;
}

export function resolveEffectiveMathFont(
  mathChoice: string | undefined,
  mainFont: string,
): string | null {
  if (!mathChoice) {
    return null;
  }
  const trimmed = mathChoice.trim();
  if (!trimmed || trimmed === "latex-default") {
    return null;
  }
  if (trimmed === "auto-match") {
    const cleanMain = sanitizeIdentifierName(mainFont, LATEX_ORIGINAL_MAIN_FONT);
    return PAIRED_MATH_FONTS[cleanMain] ?? LATEX_ORIGINAL_MATH_FONT;
  }
  return sanitizeIdentifierName(trimmed, LATEX_ORIGINAL_MATH_FONT);
}

export function normalizeLanguages(
  cfg: ThemeLanguageConfig,
): ThemeLanguageConfig & { hasArabic: boolean } {
  const main: ThemeLanguageCode = VALID_LANGUAGES.includes(cfg.main)
    ? cfg.main
    : "french";
  const seen = new Set<ThemeLanguageCode>([main]);
  const secondary: ThemeLanguageCode[] = [];
  for (const lang of cfg.secondary) {
    if (VALID_LANGUAGES.includes(lang) && !seen.has(lang)) {
      seen.add(lang);
      secondary.push(lang);
    }
  }
  const out: ThemeLanguageConfig & { hasArabic: boolean } = {
    main,
    secondary,
    hasArabic: main === "arabic" || secondary.includes("arabic"),
  };
  if (typeof cfg.autoScriptDetect === "boolean") {
    out.autoScriptDetect = cfg.autoScriptDetect;
  }
  if (cfg.arabicDigits === "western" || cfg.arabicDigits === "eastern") {
    out.arabicDigits = cfg.arabicDigits;
  }
  return out;
}

export function levelFontMacro(lvl: HeadingLevelId): string {
  return `\\wathiqaHeadFont${lvl[0]!.toUpperCase()}${lvl.slice(1)}`;
}

/**
 * Émet la section 1 : langues (`babel` LTR/RTL) et polices (`fontspec` / `unicode-math` / `lmodern`).
 */
export function emitLanguagesAndFontsSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, langs, fonts, isMinimal, packages } = ctx;
  lines.push("% --- 1. Langues et polices ---");
  packages.add("babel");

  if (langs.hasArabic) {
    const autoOnchar = config.languages.autoScriptDetect === true;
    const easternDigits = config.languages.arabicDigits === "eastern";
    const formatProvide = (langCode: ThemeLanguageCode, isMain: boolean): string => {
      const opts: string[] = ["import"];
      if (isMain) opts.push("main");
      if (autoOnchar) {
        opts.push("onchar=ids fonts");
        if (langCode === "arabic" && easternDigits) {
          opts.push("maparabic");
        }
      }
      return `\\babelprovide[${opts.join(", ")}]{${langCode}}`;
    };

    packages.add("fontspec");
    lines.push("\\usepackage{fontspec}");
    if (fonts.math) {
      packages.add("unicode-math");
      lines.push("\\usepackage{unicode-math}");
    }
    lines.push("\\ifLuaTeX");
    lines.push("  \\usepackage[bidi=basic]{babel}");
    lines.push("\\else");
    lines.push("  \\usepackage[bidi=default]{babel}");
    lines.push("\\fi");
    lines.push(formatProvide(langs.main, true));
    for (const sec of langs.secondary) {
      lines.push(formatProvide(sec, false));
    }
    lines.push(`\\babelfont{rm}{${fonts.main}}`);
    lines.push(`\\babelfont{sf}{${fonts.sans}}`);
    lines.push(`\\babelfont{tt}{${fonts.mono}}`);
    if (autoOnchar) {
      lines.push(`\\babelfont[arabic]{rm}[Renderer=HarfBuzz]{${fonts.arabic}}`);
      lines.push(`\\babelfont[arabic]{sf}[Renderer=HarfBuzz]{${fonts.arabic}}`);
    } else {
      lines.push(`\\babelfont[arabic]{rm}{${fonts.arabic}}`);
      lines.push(`\\babelfont[arabic]{sf}{${fonts.arabic}}`);
    }
    if (fonts.math) {
      lines.push(`\\setmathfont{${fonts.math}}`);
    }
    if (fonts.headings) {
      lines.push(`\\newfontfamily\\wathiqaHeadingFont{${fonts.headings}}`);
    }
    for (const [lvl, cf] of Object.entries(fonts.customLevelFonts) as Array<
      [HeadingLevelId, string]
    >) {
      lines.push(`\\newfontfamily${levelFontMacro(lvl)}{${cf}}`);
    }
    lines.push("\\providecommand{\\ar}[1]{\\foreignlanguage{arabic}{#1}}");
    if (langs.main === "french" || langs.secondary.includes("french")) {
      lines.push("\\providecommand{\\fr}[1]{\\foreignlanguage{french}{#1}}");
    }
    if (langs.main === "english" || langs.secondary.includes("english")) {
      lines.push("\\providecommand{\\en}[1]{\\foreignlanguage{english}{#1}}");
    }
  } else if (isMinimal && fonts.isPureOriginalLatexFonts) {
    const babelOpts = [...langs.secondary, langs.main].join(", ");
    packages.add("lmodern");
    lines.push("\\ifTUTeX");
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\else");
    lines.push("  \\usepackage[utf8]{inputenc}");
    lines.push("  \\usepackage[T1]{fontenc}");
    lines.push("  \\usepackage{lmodern}");
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\fi");
  } else {
    const babelOpts = [...langs.secondary, langs.main].join(", ");
    packages.add("fontspec");
    lines.push("\\ifTUTeX");
    lines.push("  \\usepackage{fontspec}");
    if (fonts.math) {
      packages.add("unicode-math");
      lines.push("  \\usepackage{unicode-math}");
    }
    lines.push(`  \\setmainfont{${fonts.main}}`);
    lines.push(`  \\setsansfont{${fonts.sans}}`);
    lines.push(`  \\setmonofont{${fonts.mono}}`);
    if (fonts.math) {
      lines.push(`  \\setmathfont{${fonts.math}}`);
    }
    if (fonts.headings) {
      lines.push(`  \\newfontfamily\\wathiqaHeadingFont{${fonts.headings}}`);
    }
    for (const [lvl, cf] of Object.entries(fonts.customLevelFonts) as Array<
      [HeadingLevelId, string]
    >) {
      lines.push(`  \\newfontfamily${levelFontMacro(lvl)}{${cf}}`);
    }
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\else");
    lines.push("  \\usepackage[utf8]{inputenc}");
    lines.push("  \\usepackage[T1]{fontenc}");
    lines.push("  \\usepackage{lmodern}");
    if (fonts.headings) {
      lines.push("  \\providecommand{\\wathiqaHeadingFont}{}");
    }
    for (const lvl of Object.keys(fonts.customLevelFonts) as HeadingLevelId[]) {
      lines.push(`  \\providecommand{${levelFontMacro(lvl)}}{}`);
    }
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\fi");
  }
  lines.push("");
}

/**
 * Émet la section 2 : mise en page (`geometry` / `\setbeamersize`) et interligne (`setspace`).
 */
export function emitLayoutAndSpacingSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, isMinimal, margins, packages } = ctx;
  const emitMargins = !isMinimal || config.customMarginsEnabled !== false;
  const hasSpacing =
    config.lineSpacing !== "single" ||
    config.typography?.customLineStretch !== undefined;

  if (!isBeamer && !emitMargins && !hasSpacing) {
    return;
  }

  lines.push("% --- 2. Mise en page et marges ---");
  if (isBeamer) {
    lines.push(
      `\\setbeamersize{text margin left=${formatNum(margins.left)}cm, text margin right=${formatNum(margins.right)}cm}`,
    );
  } else {
    if (emitMargins) {
      packages.add("geometry");
      const paperOpt = config.paper === "letterpaper" ? "letterpaper" : "a4paper";
      const geoParts = [
        paperOpt,
        `top=${formatNum(margins.top)}cm`,
        `bottom=${formatNum(margins.bottom)}cm`,
        `left=${formatNum(margins.left)}cm`,
        `right=${formatNum(margins.right)}cm`,
      ];
      if (config.headerFooter.enabled) {
        geoParts.push(`headheight=${formatNum(margins.headHeightPt)}pt`);
      }
      lines.push(`\\usepackage[${geoParts.join(", ")}]{geometry}`);
    }

    if (config.typography?.customLineStretch !== undefined) {
      packages.add("setspace");
      lines.push("\\usepackage{setspace}");
      lines.push(
        `\\setstretch{${formatNum(clampNumber(config.typography.customLineStretch, 0.85, 3, 1.15, 2))}}`,
      );
    } else if (config.lineSpacing !== "single") {
      packages.add("setspace");
      lines.push("\\usepackage{setspace}");
      lines.push(
        config.lineSpacing === "double" ? "\\doublespacing" : "\\onehalfspacing",
      );
    }
  }
  lines.push("");
}

/**
 * Émet la typographie fine : paragraphes (`parskip`, `indentfirst`, `ragged2e`),
 * légendes (`caption`) et listes (`enumitem`).
 */
export function emitFineTypographySection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, packages } = ctx;
  if (!config.typography || isBeamer) {
    return;
  }

  const typoLines: string[] = [];
  if (config.typography.paragraphMode === "parskip") {
    packages.add("parskip");
    typoLines.push("\\usepackage{parskip}");
    if (config.typography.parSkipPt !== undefined) {
      typoLines.push(
        `\\setlength{\\parskip}{${formatNum(config.typography.parSkipPt)}pt}`,
      );
    }
    if (
      config.typography.parIndentEm !== undefined &&
      config.typography.parIndentEm > 0
    ) {
      typoLines.push(
        `\\setlength{\\parindent}{${formatNum(config.typography.parIndentEm)}em}`,
      );
    }
  } else {
    if (config.typography.parIndentEm !== undefined) {
      typoLines.push(
        `\\setlength{\\parindent}{${formatNum(config.typography.parIndentEm)}em}`,
      );
    }
    if (
      config.typography.parSkipPt !== undefined &&
      config.typography.parSkipPt > 0
    ) {
      typoLines.push(
        `\\setlength{\\parskip}{${formatNum(config.typography.parSkipPt)}pt}`,
      );
    }
  }

  if (config.typography.indentFirst) {
    packages.add("indentfirst");
    typoLines.push("\\usepackage{indentfirst}");
  }
  if (config.typography.paragraphAlign === "left") {
    packages.add("ragged2e");
    typoLines.push("\\usepackage{ragged2e}");
    typoLines.push("\\AtBeginDocument{\\RaggedRight}");
  }

  if (config.typography.captions?.enabled) {
    packages.add("caption");
    const cap = config.typography.captions;
    const capOpts: string[] = [`font=${cap.fontSize}`];
    if (cap.labelFormat === "bold") capOpts.push("labelfont=bf");
    else if (cap.labelFormat === "italic") capOpts.push("labelfont=it");
    else if (cap.labelFormat === "smallcaps") capOpts.push("labelfont=sc");
    capOpts.push(`labelsep=${cap.separator}`);
    if (cap.align === "centering") capOpts.push("justification=centering");
    typoLines.push("\\makeatletter");
    typoLines.push("\\@ifpackageloaded{caption}{%");
    typoLines.push(`  \\captionsetup{${capOpts.join(", ")}}%`);
    typoLines.push("}{%");
    typoLines.push(`  \\usepackage[${capOpts.join(", ")}]{caption}%`);
    typoLines.push("}");
    typoLines.push("\\makeatother");
  }

  if (config.typography.lists?.enabled) {
    packages.add("enumitem");
    const lst = config.typography.lists;
    typoLines.push("\\usepackage{enumitem}");
    const spacingSpec = lst.compact
      ? "noitemsep, topsep=3pt"
      : `itemsep=${formatNum(lst.itemSepPt ?? 3)}pt`;
    typoLines.push(`\\setlist{${spacingSpec}}`);
    if (lst.bullet !== "bullet") {
      const bulletTex =
        lst.bullet === "endash"
          ? "\\textendash"
          : lst.bullet === "diamond"
            ? "$\\diamond$"
            : "$\\triangleright$";
      typoLines.push(`\\setlist[itemize,1]{label=${bulletTex}}`);
    }
  }

  if (typoLines.length > 0) {
    lines.push("% --- Typographie fine (paragraphes, légendes, listes) ---");
    lines.push(...typoLines);
    lines.push("");
  }
}
