import {
  clampNumber,
  formatNum,
  normalizeHexColor,
  sanitizeHeaderFooterText,
  sanitizeIdentifierName,
} from "./typography.ts";
import type {
  ThemeLanguageCode,
  ThemeTranspileContext,
  WathiqaThemeConfig,
} from "./types.ts";

function getTheoremLabels(lang: ThemeLanguageCode): {
  theorem: string;
  lemma: string;
  proposition: string;
  corollary: string;
  definition: string;
  example: string;
  remark: string;
} {
  if (lang === "english") {
    return {
      theorem: "Theorem",
      lemma: "Lemma",
      proposition: "Proposition",
      corollary: "Corollary",
      definition: "Definition",
      example: "Example",
      remark: "Remark",
    };
  }
  if (lang === "arabic") {
    return {
      theorem: "مبرهنة",
      lemma: "توطئة",
      proposition: "قضية",
      corollary: "نتيجة",
      definition: "تعريف",
      example: "مثال",
      remark: "ملاحظة",
    };
  }
  return {
    theorem: "Théorème",
    lemma: "Lemme",
    proposition: "Proposition",
    corollary: "Corollaire",
    definition: "Définition",
    example: "Exemple",
    remark: "Remarque",
  };
}

/**
 * Émet la section 3 : palette de couleurs (`xcolor`), fond de page et liens (`hyperref`).
 */
export function emitColorPaletteSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, isMinimal, effectivePalette, overrides, colors, flags, packages } =
    ctx;

  const pageBgHex = overrides?.pageBackground
    ? normalizeHexColor(overrides.pageBackground, "FFFFFF")
    : null;
  const hasPageBg = Boolean(pageBgHex && pageBgHex !== "FFFFFF");
  const hasLinksSetup = Boolean(!isBeamer && overrides?.linksEnabled);
  const hasNonBlackBodyText = colors.textHex !== "000000";
  const hasCustomSwatches = Boolean(
    config.customSwatches && Object.keys(config.customSwatches).length > 0,
  );

  const needsColorBlock =
    !isMinimal ||
    isBeamer ||
    hasNonBlackBodyText ||
    hasPageBg ||
    hasLinksSetup ||
    config.headerFooter.enabled ||
    flags.willEmitTitlesec ||
    config.callouts.enabled ||
    flags.willEmitTheoremsTcb ||
    Boolean(config.toc?.enabled) ||
    Boolean(config.pageFrame?.enabled) ||
    hasCustomSwatches;

  if (!needsColorBlock) {
    return;
  }

  lines.push("% --- 3. Palette de couleurs ---");
  packages.add("xcolor");
  if (!isBeamer) {
    lines.push("\\usepackage{xcolor}");
  }
  lines.push(`\\definecolor{WathiqaPrimary}{HTML}{${colors.primaryHex}}`);
  lines.push(`\\definecolor{WathiqaAccent}{HTML}{${colors.accentHex}}`);
  lines.push(`\\definecolor{WathiqaText}{HTML}{${colors.textHex}}`);
  lines.push(`\\definecolor{WathiqaMuted}{HTML}{${colors.mutedHex}}`);
  lines.push(`\\definecolor{WathiqaSurface}{HTML}{${colors.surfaceHex}}`);
  lines.push(`\\definecolor{WathiqaBorder}{HTML}{${colors.borderHex}}`);

  if (config.customSwatches) {
    for (const [swName, swHex] of Object.entries(config.customSwatches)) {
      if (/^wathiqaSwatch[0-9]{1,3}$/.test(swName)) {
        lines.push(
          `\\definecolor{${swName}}{HTML}{${normalizeHexColor(swHex, colors.primaryHex)}}`,
        );
      }
    }
  }

  if (hasPageBg && pageBgHex && !isBeamer) {
    lines.push(`\\definecolor{WathiqaPageBg}{HTML}{${pageBgHex}}`);
    lines.push("\\pagecolor{WathiqaPageBg}");
  }
  if (!isBeamer && (!isMinimal || hasNonBlackBodyText)) {
    lines.push("\\AtBeginDocument{\\color{WathiqaText}}");
  }
  if (hasLinksSetup) {
    packages.add("hyperref");
    const linkHex = normalizeHexColor(
      overrides?.linkColor ?? effectivePalette.primary,
      colors.primaryHex,
    );
    const citeHex = normalizeHexColor(
      overrides?.citeColor ?? effectivePalette.accent,
      colors.accentHex,
    );
    const urlHex = normalizeHexColor(
      overrides?.urlColor ?? effectivePalette.accent,
      colors.accentHex,
    );
    lines.push(`\\definecolor{WathiqaLinkColor}{HTML}{${linkHex}}`);
    lines.push(`\\definecolor{WathiqaCiteColor}{HTML}{${citeHex}}`);
    lines.push(`\\definecolor{WathiqaUrlColor}{HTML}{${urlHex}}`);
    lines.push("\\makeatletter");
    lines.push("\\@ifpackageloaded{hyperref}{%");
    lines.push(
      "  \\hypersetup{colorlinks=true, linkcolor=WathiqaLinkColor, citecolor=WathiqaCiteColor, urlcolor=WathiqaUrlColor}%",
    );
    lines.push("}{%");
    lines.push(
      "  \\usepackage[colorlinks=true, linkcolor=WathiqaLinkColor, citecolor=WathiqaCiteColor, urlcolor=WathiqaUrlColor]{hyperref}%",
    );
    lines.push("}");
    lines.push("\\makeatother");
  }
  lines.push("");
}

/**
 * Émet la section 4 Beamer : thème, palette et suppression des icônes de navigation.
 */
export function emitBeamerThemeSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config } = ctx;
  const beamerTheme = sanitizeIdentifierName(
    config.beamerTheme ?? "Madrid",
    "Madrid",
  );
  const beamerColor = sanitizeIdentifierName(
    config.beamerColorTheme ?? "default",
    "default",
  );
  lines.push("% --- 4. Thème Beamer ---");
  lines.push(`\\usetheme{${beamerTheme}}`);
  if (beamerColor !== "default") {
    lines.push(`\\usecolortheme{${beamerColor}}`);
  }
  lines.push("\\setbeamercolor{structure}{fg=WathiqaPrimary}");
  lines.push("\\setbeamercolor{palette primary}{bg=WathiqaPrimary, fg=white}");
  lines.push("\\setbeamercolor{palette secondary}{bg=WathiqaAccent, fg=white}");
  lines.push(
    "\\setbeamercolor{palette tertiary}{bg=WathiqaPrimary!85!black, fg=white}",
  );
  lines.push("\\setbeamercolor{frametitle}{bg=WathiqaPrimary, fg=white}");
  lines.push("\\setbeamercolor{alerted text}{fg=WathiqaAccent}");
  lines.push("\\setbeamercolor{block title}{bg=WathiqaPrimary, fg=white}");
  lines.push("\\setbeamercolor{block body}{bg=WathiqaSurface, fg=WathiqaText}");
  lines.push("\\setbeamertemplate{navigation symbols}{}");
  lines.push("");
}

/**
 * Émet la section 4 (non-Beamer) : en-têtes et pieds de page (`fancyhdr`).
 */
export function emitHeaderFooterSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, overrides, colors, packages } = ctx;
  if (isBeamer || !config.headerFooter.enabled) {
    return;
  }

  packages.add("fancyhdr");
  const hLeft = sanitizeHeaderFooterText(config.headerFooter.headerLeft);
  const hCenter = sanitizeHeaderFooterText(
    config.headerFooter.headerCenter ?? "",
  );
  const hRight = sanitizeHeaderFooterText(config.headerFooter.headerRight);
  const fLeft = sanitizeHeaderFooterText(config.headerFooter.footerLeft ?? "");
  const fCenter = sanitizeHeaderFooterText(config.headerFooter.footerCenter);
  const fRight = sanitizeHeaderFooterText(
    config.headerFooter.footerRight ?? "",
  );
  const headRule = clampNumber(config.headerFooter.headRulePt, 0, 3, 0.4, 2);
  const footRule = clampNumber(
    config.headerFooter.footRulePt ?? 0,
    0,
    3,
    0,
    2,
  );

  let hfTextRef = "WathiqaMuted";
  if (overrides?.headerFooterText) {
    const hfTextHex = normalizeHexColor(
      overrides.headerFooterText,
      colors.mutedHex,
    );
    lines.push(`\\definecolor{WathiqaHfText}{HTML}{${hfTextHex}}`);
    hfTextRef = "WathiqaHfText";
  }
  let hfRuleRef = "WathiqaBorder";
  if (overrides?.headerFooterRule) {
    const hfRuleHex = normalizeHexColor(
      overrides.headerFooterRule,
      colors.borderHex,
    );
    lines.push(`\\definecolor{WathiqaHfRule}{HTML}{${hfRuleHex}}`);
    hfRuleRef = "WathiqaHfRule";
  }

  lines.push("% --- 4. En-têtes et pieds de page (fancyhdr) ---");
  lines.push("\\usepackage{fancyhdr}");
  lines.push("\\pagestyle{fancy}");
  lines.push("\\fancyhf{}");

  if (config.headerFooter.twoside) {
    lines.push("\\makeatletter");
    lines.push("\\if@twoside");
    if (hLeft) {
      lines.push(`  \\fancyhead[LE,RO]{\\small\\color{${hfTextRef}}${hLeft}}`);
    }
    if (hRight) {
      lines.push(`  \\fancyhead[RE,LO]{\\small\\color{${hfTextRef}}${hRight}}`);
    }
    lines.push("\\else");
    if (hLeft) {
      lines.push(`  \\fancyhead[L]{\\small\\color{${hfTextRef}}${hLeft}}`);
    }
    if (hRight) {
      lines.push(`  \\fancyhead[R]{\\small\\color{${hfTextRef}}${hRight}}`);
    }
    lines.push("\\fi");
    lines.push("\\makeatother");
  } else {
    if (hLeft) {
      lines.push(`\\fancyhead[L]{\\small\\color{${hfTextRef}}${hLeft}}`);
    }
    if (hRight) {
      lines.push(`\\fancyhead[R]{\\small\\color{${hfTextRef}}${hRight}}`);
    }
  }

  if (hCenter) {
    lines.push(`\\fancyhead[C]{\\small\\color{${hfTextRef}}${hCenter}}`);
  }
  if (fLeft) {
    lines.push(`\\fancyfoot[L]{\\small\\color{${hfTextRef}}${fLeft}}`);
  }
  if (fCenter) {
    lines.push(`\\fancyfoot[C]{\\small\\color{${hfTextRef}}${fCenter}}`);
  }
  if (fRight) {
    lines.push(`\\fancyfoot[R]{\\small\\color{${hfTextRef}}${fRight}}`);
  }
  lines.push(`\\renewcommand{\\headrulewidth}{${formatNum(headRule)}pt}`);
  lines.push(
    `\\renewcommand{\\headrule}{\\hbox to\\headwidth{\\color{${hfRuleRef}}\\leaders\\hrule height \\headrulewidth\\hfill}}`,
  );
  if (footRule > 0) {
    lines.push(`\\renewcommand{\\footrulewidth}{${formatNum(footRule)}pt}`);
    lines.push(
      `\\renewcommand{\\footrule}{\\hbox to\\headwidth{\\color{${hfRuleRef}}\\leaders\\hrule height \\footrulewidth\\hfill}}`,
    );
  }
  lines.push("");
}

/**
 * Émet les encadrés (`tcolorbox`) et les environnements de théorèmes (`amsthm` / `tcolorbox`).
 */
export function emitCalloutsAndTheoremsSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, supportsChapters, langs, overrides, colors, flags, packages } =
    ctx;
  const tcbNeeded = config.callouts.enabled || flags.willEmitTheoremsTcb;

  if (tcbNeeded) {
    packages.add("tcolorbox");
    const radius = clampNumber(config.callouts.borderRadiusMm, 0, 10, 2, 1);
    const rule = clampNumber(config.callouts.ruleWidthPt, 0.2, 4, 0.8, 2);
    const borderStyle = config.callouts.borderStyle;

    let boxFrameRef = "WathiqaPrimary";
    let boxBgRef = "WathiqaSurface";
    let boxTitleTextRef = "white";
    if (overrides?.calloutFrame) {
      lines.push(
        `\\definecolor{WathiqaBoxFrame}{HTML}{${normalizeHexColor(overrides.calloutFrame, colors.primaryHex)}}`,
      );
      boxFrameRef = "WathiqaBoxFrame";
    }
    if (overrides?.calloutBackground) {
      lines.push(
        `\\definecolor{WathiqaBoxBg}{HTML}{${normalizeHexColor(overrides.calloutBackground, colors.surfaceHex)}}`,
      );
      boxBgRef = "WathiqaBoxBg";
    }
    if (overrides?.calloutTitleText) {
      lines.push(
        `\\definecolor{WathiqaBoxTitle}{HTML}{${normalizeHexColor(overrides.calloutTitleText, "FFFFFF")}}`,
      );
      boxTitleTextRef = "WathiqaBoxTitle";
    }

    lines.push(
      isBeamer
        ? "% --- 5. Encadrés (tcolorbox) ---"
        : "% --- 6. Encadrés (tcolorbox) ---",
    );
    lines.push("\\usepackage{tcolorbox}");

    const geometryRuleLines =
      borderStyle === "left-bar"
        ? [
            "  arc=0mm,",
            "  boxrule=0pt,",
            `  leftrule=${formatNum(Math.max(2, rule * 3))}pt,`,
          ]
        : borderStyle === "minimal"
          ? [
              "  arc=0mm,",
              "  boxrule=0pt,",
              `  toprule=${formatNum(rule)}pt,`,
              `  bottomrule=${formatNum(rule)}pt,`,
            ]
          : [
              `  arc=${formatNum(radius)}mm,`,
              `  boxrule=${formatNum(rule)}pt,`,
            ];

    if (config.callouts.enabled) {
      lines.push("\\newtcolorbox{wathiqaBox}[1][]{%");
      lines.push(`  colback=${boxBgRef},`);
      lines.push(`  colframe=${boxFrameRef},`);
      lines.push(`  coltitle=${boxTitleTextRef},`);
      lines.push("  fonttitle=\\bfseries,");
      lines.push(...geometryRuleLines);
      lines.push("  #1");
      lines.push("}");
      lines.push("\\newtcolorbox{wathiqaNote}[1][]{%");
      lines.push(`  colback=${boxBgRef},`);
      lines.push("  colframe=WathiqaAccent,");
      lines.push(`  coltitle=${boxTitleTextRef},`);
      lines.push("  fonttitle=\\bfseries,");
      lines.push(...geometryRuleLines);
      lines.push("  #1");
      lines.push("}");
    }

    if (flags.willEmitTheoremsTcb && !isBeamer) {
      const thmLabels = getTheoremLabels(langs.main);
      lines.push("\\makeatletter");
      lines.push(
        `\\@ifundefined{theorem}{\\newtcolorbox[auto counter]{theorem}[1][]{colback=${boxBgRef}, colframe=${boxFrameRef}, coltitle=${boxTitleTextRef}, fonttitle=\\bfseries, title={${thmLabels.theorem}~\\thetcbcounter}, arc=${formatNum(radius)}mm, boxrule=${formatNum(rule)}pt, #1}}{}`,
      );
      lines.push(
        `\\@ifundefined{definition}{\\newtcolorbox[auto counter]{definition}[1][]{colback=${boxBgRef}, colframe=WathiqaAccent, coltitle=${boxTitleTextRef}, fonttitle=\\bfseries, title={${thmLabels.definition}~\\thetcbcounter}, arc=${formatNum(radius)}mm, boxrule=${formatNum(rule)}pt, #1}}{}`,
      );
      lines.push(
        `\\@ifundefined{remark}{\\newtcolorbox{remark}[1][]{colback=${boxBgRef}, colframe=WathiqaBorder, coltitle=WathiqaText, fonttitle=\\bfseries, title={${thmLabels.remark}}, arc=0mm, boxrule=0pt, leftrule=2pt, #1}}{}`,
      );
      lines.push("\\makeatother");
    }
    lines.push("");
  }

  if (config.theorems?.mode === "amsthm-classic" && !isBeamer) {
    packages.add("amsthm");
    const thmLabels = getTheoremLabels(langs.main);
    const rawWithin = config.theorems.numberWithin;
    const withinOpt =
      rawWithin === "chapter"
        ? supportsChapters
          ? "[chapter]"
          : "[section]"
        : rawWithin === "section"
          ? "[section]"
          : "";

    lines.push("% --- Théorèmes académiques (amsthm) ---");
    lines.push("\\usepackage{amsthm}");
    lines.push("\\makeatletter");
    lines.push("\\theoremstyle{plain}");
    lines.push(
      `\\@ifundefined{theorem}{\\newtheorem{theorem}{${thmLabels.theorem}}${withinOpt}}{}`,
    );
    lines.push(
      `\\@ifundefined{lemma}{\\newtheorem{lemma}[theorem]{${thmLabels.lemma}}}{}`,
    );
    lines.push(
      `\\@ifundefined{proposition}{\\newtheorem{proposition}[theorem]{${thmLabels.proposition}}}{}`,
    );
    lines.push(
      `\\@ifundefined{corollary}{\\newtheorem{corollary}[theorem]{${thmLabels.corollary}}}{}`,
    );
    lines.push("\\theoremstyle{definition}");
    lines.push(
      `\\@ifundefined{definition}{\\newtheorem{definition}[theorem]{${thmLabels.definition}}}{}`,
    );
    lines.push(
      `\\@ifundefined{example}{\\newtheorem{example}[theorem]{${thmLabels.example}}}{}`,
    );
    lines.push("\\theoremstyle{remark}");
    lines.push(
      `\\@ifundefined{remark}{\\newtheorem*{remark}{${thmLabels.remark}}}{}`,
    );
    lines.push("\\makeatother");
    lines.push("");
  }
}

/**
 * Construit les tables de correspondance bidirectionnelles entre couleurs HEX (`RRGGBB`)
 * et noms sémantiques LaTeX définis dans `wathiqa-theme.tex` (`WathiqaPrimary`, `wathiqaSwatch1`, etc.).
 */
export function buildThemeColorRegistry(
  config: WathiqaThemeConfig | null | undefined,
): { nameToHex: Record<string, string>; hexToName: Record<string, string> } {
  const nameToHex: Record<string, string> = {};
  const hexToName: Record<string, string> = {};
  if (!config) {
    return { nameToHex, hexToName };
  }

  const register = (name: string, rawHex: string) => {
    const hex6 = normalizeHexColor(rawHex, "000000").toUpperCase();
    const css = `#${hex6}`;
    nameToHex[name] = css;
    nameToHex[name.toLowerCase()] = css;
    if (!hexToName[hex6]) {
      hexToName[hex6] = name;
    }
  };

  register("WathiqaPrimary", config.palette.primary);
  register("WathiqaAccent", config.palette.accent);
  register("WathiqaText", config.palette.text);
  register("WathiqaMuted", config.palette.muted);
  register("WathiqaSurface", config.palette.surface);
  register("WathiqaBorder", config.palette.border);

  if (config.customSwatches) {
    for (const [swName, swHex] of Object.entries(config.customSwatches)) {
      if (/^wathiqaSwatch[0-9]{1,3}$/.test(swName)) {
        register(swName, swHex);
      }
    }
  }

  return { nameToHex, hexToName };
}

/**
 * Enregistre automatiquement toute nouvelle couleur HEX dans `config.customSwatches`
 * si elle n'appartient pas déjà à la palette nommée du thème.
 */
export function ensureNamedThemeColorsForHexList(
  config: WathiqaThemeConfig,
  hexList: readonly string[],
): { nextConfig: WathiqaThemeConfig; changed: boolean } {
  const reg = buildThemeColorRegistry(config);
  const nextSwatches: Record<string, string> = { ...(config.customSwatches ?? {}) };
  let changed = false;

  for (const raw of hexList) {
    const clean = raw.trim().replace(/^#/, "").toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(clean)) continue;
    if (reg.hexToName[clean]) continue;

    let idx = 1;
    while (nextSwatches[`wathiqaSwatch${idx}`] && idx < 99) {
      idx++;
    }
    const swName = `wathiqaSwatch${idx}`;
    nextSwatches[swName] = `#${clean}`;
    reg.hexToName[clean] = swName;
    changed = true;
  }

  if (!changed) {
    return { nextConfig: config, changed: false };
  }
  return {
    nextConfig: {
      ...config,
      customSwatches: nextSwatches,
    },
    changed: true,
  };
}
