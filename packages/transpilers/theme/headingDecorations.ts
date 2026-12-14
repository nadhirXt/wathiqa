import type {
  TikzNodeFontFamily,
  TikzNodeShape,
  WathiqaFigureSpec,
} from "../tikz/transpileTikz.ts";
import { LATEX_ORIGINAL_MAIN_FONT } from "./presets.ts";
import {
  clampNumber,
  formatNum,
  levelFontMacro,
  normalizeHexColor,
  sanitizeIdentifierName,
} from "./typography.ts";
import type {
  HeadingBoxStyle,
  HeadingDecorationSpec,
  HeadingDecorationsMap,
  HeadingLevelId,
  HeadingLineStyle,
  HeadingNumShape,
  ThemePaletteConfig,
  ThemeTranspileContext,
} from "./types.ts";

export const VALID_HEADING_NUM_SHAPES: readonly HeadingNumShape[] = [
  "none",
  "circle",
  "square",
  "rounded",
  "pill",
  "hexagon",
  "ribbon",
  "giant",
];

export const VALID_HEADING_BOX_STYLES: readonly HeadingBoxStyle[] = [
  "none",
  "soft-band",
  "solid-banner",
  "gradient",
  "framed",
  "tab",
];

export const VALID_HEADING_LINE_STYLES: readonly HeadingLineStyle[] = [
  "none",
  "underline",
  "double-rule",
  "left-bar",
  "accent-line",
];

export const ALL_HEADING_DECORATION_LEVELS: readonly HeadingLevelId[] = [
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
];

const MACRO_SUFFIX_BY_LEVEL: Record<HeadingLevelId, string> = {
  part: "Part",
  chapter: "Chapter",
  section: "Section",
  subsection: "Subsection",
  subsubsection: "Subsubsection",
  paragraph: "Paragraph",
  subparagraph: "Subparagraph",
};

const TITLE_SIZE_BY_LEVEL: Record<HeadingLevelId, string> = {
  part: "\\Huge",
  chapter: "\\huge",
  section: "\\Large",
  subsection: "\\large",
  subsubsection: "\\normalsize",
  paragraph: "\\normalsize",
  subparagraph: "\\small",
};

const GIANT_SIZE_BY_LEVEL: Record<HeadingLevelId, string> = {
  part: "\\fontsize{36}{38}\\selectfont",
  chapter: "\\fontsize{34}{36}\\selectfont",
  section: "\\fontsize{24}{26}\\selectfont",
  subsection: "\\fontsize{20}{22}\\selectfont",
  subsubsection: "\\fontsize{16}{18}\\selectfont",
  paragraph: "\\fontsize{14}{16}\\selectfont",
  subparagraph: "\\fontsize{13}{15}\\selectfont",
};

const BADGE_FONT_SIZE_BY_LEVEL: Record<HeadingLevelId, string> = {
  part: "\\Large",
  chapter: "\\large",
  section: "\\normalsize",
  subsection: "\\small",
  subsubsection: "\\footnotesize",
  paragraph: "\\footnotesize",
  subparagraph: "\\scriptsize",
};

export interface HeadingDecorationStarter {
  id: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  spec: Omit<HeadingDecorationSpec, "accentColor" | "secondaryColor" | "textColor" | "numTextColor">;
}

export const HEADING_DECORATION_STARTERS: readonly HeadingDecorationStarter[] = [
  {
    id: "pill-band",
    labelFr: "Pastille + Bandeau",
    labelEn: "Pill + Soft Band",
    labelAr: "شارة + شريط ناعم",
    spec: {
      enabled: true,
      numShape: "pill",
      boxStyle: "soft-band",
      lineStyle: "accent-line",
      cornerRadiusMm: 2,
      dropShadow: false,
      align: "left",
    },
  },
  {
    id: "circle-underline",
    labelFr: "Cercle + Filet",
    labelEn: "Circle + Underline",
    labelAr: "دائرة + خط سفلي",
    spec: {
      enabled: true,
      numShape: "circle",
      boxStyle: "none",
      lineStyle: "underline",
      cornerRadiusMm: 2,
      dropShadow: true,
      align: "left",
    },
  },
  {
    id: "gradient-banner",
    labelFr: "Bannière dégradée",
    labelEn: "Gradient Banner",
    labelAr: "لافتة متدرجة",
    spec: {
      enabled: true,
      numShape: "rounded",
      boxStyle: "gradient",
      lineStyle: "none",
      cornerRadiusMm: 3,
      dropShadow: true,
      align: "left",
    },
  },
  {
    id: "giant-number",
    labelFr: "N° Géant + Double filet",
    labelEn: "Giant Number + Rule",
    labelAr: "رقم كبير + خط مزدوج",
    spec: {
      enabled: true,
      numShape: "giant",
      boxStyle: "none",
      lineStyle: "double-rule",
      cornerRadiusMm: 0,
      dropShadow: false,
      align: "left",
    },
  },
  {
    id: "ribbon-tab",
    labelFr: "Ruban + Onglet",
    labelEn: "Ribbon + Tab Card",
    labelAr: "شريط سهمي + بطاقة",
    spec: {
      enabled: true,
      numShape: "ribbon",
      boxStyle: "tab",
      lineStyle: "none",
      cornerRadiusMm: 2,
      dropShadow: false,
      align: "left",
    },
  },
  {
    id: "hex-frame",
    labelFr: "Hexagone + Cadre",
    labelEn: "Hexagon + Frame",
    labelAr: "سداسي + إطار",
    spec: {
      enabled: true,
      numShape: "hexagon",
      boxStyle: "framed",
      lineStyle: "none",
      cornerRadiusMm: 2.5,
      dropShadow: true,
      align: "left",
    },
  },
];

export const HEADING_FONT_LATEX_ORIGINAL = "latex-original";

const BUILTIN_HEADING_FONT_TOKENS = new Set([
  "",
  HEADING_FONT_LATEX_ORIGINAL,
  "serif",
  "sans",
  "mono",
]);

/**
 * Indique si la décoration de titre définit une police différente de la police
 * originale LaTeX (Computer Modern / Latin Modern).
 */
export function hasHeadingDecorationFontOverride(
  spec: HeadingDecorationSpec | undefined | null,
): boolean {
  const raw = spec?.fontFamily?.trim() ?? "";
  return raw.length > 0 && raw !== HEADING_FONT_LATEX_ORIGINAL;
}

/**
 * Retourne le nom de police système (`\newfontfamily`) si l'utilisateur a choisi
 * une police libre sur ce niveau (et non un mot-clé LaTeX ou la police originale).
 */
export function resolveHeadingDecorationCustomFontName(
  spec: HeadingDecorationSpec | undefined | null,
): string | null {
  const raw = spec?.fontFamily?.trim() ?? "";
  if (!raw || BUILTIN_HEADING_FONT_TOKENS.has(raw)) return null;
  if (raw === LATEX_ORIGINAL_MAIN_FONT) return null;
  const clean = sanitizeIdentifierName(raw, "");
  return clean || null;
}

export function hasVisualHeadingDecoration(
  spec: HeadingDecorationSpec | undefined | null,
): boolean {
  if (!spec || !spec.enabled) return false;
  return (
    spec.numShape !== "none" ||
    spec.boxStyle !== "none" ||
    spec.lineStyle !== "none"
  );
}

export function isActiveHeadingDecoration(
  spec: HeadingDecorationSpec | undefined | null,
): spec is HeadingDecorationSpec {
  if (!spec || !spec.enabled) return false;
  return (
    hasVisualHeadingDecoration(spec) || hasHeadingDecorationFontOverride(spec)
  );
}

export function defaultHeadingDecoration(
  level: HeadingLevelId,
  palette?: ThemePaletteConfig,
): HeadingDecorationSpec {
  const primary = palette?.primary ?? "#1E3A8A";
  const accent = palette?.accent ?? "#2563EB";
  if (level === "part" || level === "chapter") {
    return {
      enabled: false,
      numShape: "giant",
      boxStyle: "soft-band",
      lineStyle: "double-rule",
      accentColor: primary,
      secondaryColor: accent,
      textColor: primary,
      numTextColor: "#FFFFFF",
      prefixLabel: level === "part" ? "Partie" : "Chapitre",
      dropShadow: false,
      cornerRadiusMm: 2.5,
      align: level === "part" ? "center" : "left",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    };
  }
  return {
    enabled: false,
    numShape: "rounded",
    boxStyle: "soft-band",
    lineStyle: "accent-line",
    accentColor: primary,
    secondaryColor: accent,
    textColor: primary,
    numTextColor: "#FFFFFF",
    dropShadow: false,
    cornerRadiusMm: 2,
    align: "left",
    fontFamily: HEADING_FONT_LATEX_ORIGINAL,
  };
}

function escapeTexText(raw: string): string {
  return raw
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/[{}]/g, "")
    .replace(/%/g, "\\%")
    .replace(/#/g, "\\#")
    .replace(/\$/g, "\\$")
    .replace(/&/g, "\\&")
    .replace(/_/g, "\\_")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/~/g, "\\textasciitilde{}")
    .trim();
}

export function hasAnyActiveHeadingDecoration(
  map: HeadingDecorationsMap | undefined,
): boolean {
  if (!map) return false;
  return ALL_HEADING_DECORATION_LEVELS.some((lvl) =>
    isActiveHeadingDecoration(map[lvl]),
  );
}

/**
 * Émet les macros TikZ + `titlesec` pour toutes les décorations de titres
 * actives configurées dans le Constructeur de décorations.
 *
 * Garanties :
 * - Zéro `tikzpicture` imbriqué (le badge est composé via `\sbox{\wathiqaDecoNumBox}`).
 * - Largeur calculée dynamiquement avec `\linewidth` -> zéro `Overfull \hbox`.
 * - Gestion propre des titres étoilés (`\section*`, `\chapter*`) via `numberless` :
 *   le badge `{NUM}` est masqué, le bandeau/cadre/filet reste intact.
 * - Compatible `pdfLaTeX`, `LuaLaTeX`, `XeLaTeX`, `\tableofcontents` et `hyperref`.
 */
export function emitHeadingDecorationsLatex(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, supportsChapters, colors, fonts, packages } = ctx;
  const map = config.headingDecorations;
  if (!map) return;

  const customTikz = config.customTikzHeadings;
  const orderedLevels: HeadingLevelId[] = [
    "part",
    ...(supportsChapters ? (["chapter"] as const) : []),
    "section",
    "subsection",
    "subsubsection",
    "paragraph",
    "subparagraph",
  ];

  const activeEntries = orderedLevels
    .map((level) => ({ level, spec: map[level] }))
    .filter((entry): entry is { level: HeadingLevelId; spec: HeadingDecorationSpec } => {
      if (!isActiveHeadingDecoration(entry.spec)) return false;
      // Si un dessin TikZ libre est assigné sur ce même niveau, il reste prioritaire
      const custom = customTikz?.[entry.level];
      if (custom && custom.nodes.length > 0) return false;
      return true;
    });

  if (activeEntries.length === 0) return;

  const visualEntries = activeEntries.filter(({ spec }) =>
    hasVisualHeadingDecoration(spec),
  );

  const libs = new Set<string>(["calc"]);
  for (const { spec } of visualEntries) {
    if (spec.numShape === "hexagon") libs.add("shapes.geometric");
    if (spec.numShape === "ribbon") libs.add("shapes.symbols");
    if (spec.dropShadow) libs.add("shadows");
  }

  packages.add("xcolor");
  if (visualEntries.length > 0) {
    packages.add("tikz");
  }

  const needsDeepNum = activeEntries.some(
    ({ level, spec }) =>
      (level === "paragraph" || level === "subparagraph") &&
      spec.numShape !== "none",
  );
  const allowParagraphNum =
    needsDeepNum ||
    (config.secnumdepth !== undefined && config.secnumdepth >= 4);
  const allowSubparagraphNum =
    needsDeepNum ||
    (config.secnumdepth !== undefined && config.secnumdepth >= 5);

  lines.push("");
  lines.push("% --- Décorations visuelles & polices des titres (Wathiqa) ---");
  if (visualEntries.length > 0) {
    lines.push("\\usepackage{tikz}");
    lines.push(`\\usetikzlibrary{${Array.from(libs).sort().join(",")}}`);
    lines.push("\\ifdefined\\wathiqaDecoNumBox\\else\\newsavebox{\\wathiqaDecoNumBox}\\fi");
  }
  if (needsDeepNum && config.secnumdepth === undefined) {
    lines.push("\\setcounter{secnumdepth}{5}");
  }

  const resolveLevelFontCmd = (
    level: HeadingLevelId,
    spec: HeadingDecorationSpec,
  ): string => {
    const rawFont = spec.fontFamily?.trim() ?? "";
    if (rawFont === "sans") return "\\sffamily";
    if (rawFont === "mono") return "\\ttfamily";
    if (rawFont === "serif") return "\\rmfamily";
    if (rawFont === HEADING_FONT_LATEX_ORIGINAL) return "\\normalfont\\rmfamily";
    if (rawFont && fonts.customLevelFonts[level]) {
      return levelFontMacro(level);
    }
    if (fonts.headings) return "\\wathiqaHeadingFont";
    return "\\normalfont\\rmfamily";
  };

  for (const { level, spec } of activeEntries) {
    const suffix = MACRO_SUFFIX_BY_LEVEL[level];
    const levelFontCmd = resolveLevelFontCmd(level, spec);
    const titleSize = TITLE_SIZE_BY_LEVEL[level];

    // Cas léger : l'utilisateur change uniquement la police du titre sans boîte/badge/ligne
    if (!hasVisualHeadingDecoration(spec)) {
      const textHex = normalizeHexColor(
        spec.textColor ?? colors.primaryHex,
        colors.primaryHex,
      );
      const cText = `WathiqaDeco${suffix}Text`;
      lines.push(`\\definecolor{${cText}}{HTML}{${textHex}}`);
      const align = spec.align ?? "left";
      const alignCmd =
        align === "center"
          ? "\\filcenter"
          : align === "right"
            ? "\\filleft"
            : "\\raggedright";
      const isRunin = level === "paragraph" || level === "subparagraph";
      const shapeOpt = isRunin ? "[runin]" : level === "part" ? "[display]" : "";
      const numExpr =
        level === "part"
          ? "\\thepart"
          : level === "chapter"
            ? "\\thechapter"
            : level === "section"
              ? "\\thesection"
              : level === "subsection"
                ? "\\thesubsection"
                : level === "subsubsection"
                  ? "\\thesubsubsection"
                  : level === "paragraph"
                    ? allowParagraphNum
                      ? "\\theparagraph"
                      : ""
                    : allowSubparagraphNum
                      ? "\\thesubparagraph"
                      : "";
      const sepExpr = numExpr ? "0.6em" : "0pt";
      lines.push(
        `\\titleformat{\\${level}}${shapeOpt}{${levelFontCmd}${titleSize}\\bfseries${isRunin ? "" : alignCmd}\\color{${cText}}}{${numExpr}}{${sepExpr}}{}`,
      );
      continue;
    }

    const isDarkBox =
      spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient";

    const accentHex = normalizeHexColor(
      spec.accentColor ?? colors.primaryHex,
      colors.primaryHex,
    );
    const secHex = normalizeHexColor(
      spec.secondaryColor ?? colors.accentHex,
      colors.accentHex,
    );
    const defaultTextHex = isDarkBox ? "FFFFFF" : colors.primaryHex;
    const textHex = normalizeHexColor(
      spec.textColor ?? defaultTextHex,
      defaultTextHex,
    );
    const numFgHex = normalizeHexColor(spec.numTextColor ?? "FFFFFF", "FFFFFF");

    const cAccent = `WathiqaDeco${suffix}Accent`;
    const cSec = `WathiqaDeco${suffix}Sec`;
    const cText = `WathiqaDeco${suffix}Text`;
    const cNumFg = `WathiqaDeco${suffix}NumFg`;

    lines.push(`\\definecolor{${cAccent}}{HTML}{${accentHex}}`);
    lines.push(`\\definecolor{${cSec}}{HTML}{${secHex}}`);
    lines.push(`\\definecolor{${cText}}{HTML}{${textHex}}`);
    lines.push(`\\definecolor{${cNumFg}}{HTML}{${numFgHex}}`);

    const radiusMm = clampNumber(spec.cornerRadiusMm ?? 2, 0, 8, 2, 1);
    const radiusStr = `${formatNum(radiusMm)}mm`;
    const badgeFontSize = BADGE_FONT_SIZE_BY_LEVEL[level];
    const giantSize = GIANT_SIZE_BY_LEVEL[level];
    const align = spec.align ?? "left";
    const alignCmd =
      align === "center"
        ? "\\centering"
        : align === "right"
          ? "\\raggedleft"
          : "\\raggedright";
    const cleanPrefix = spec.prefixLabel ? escapeTexText(spec.prefixLabel) : "";

    // 1. Construction du badge numéro dans \wathiqaDecoNumBox (si #1 non vide)
    const badgeFillExpr = isDarkBox ? `white!22!${cAccent}` : cAccent;
    const badgeDrawExpr = isDarkBox ? `white!45!${cAccent}` : cAccent;
    const badgeShadow =
      spec.dropShadow && spec.boxStyle === "none"
        ? ", drop shadow={opacity=0.22, shadow xshift=0.6pt, shadow yshift=-0.8pt}"
        : "";
    const compactBadge =
      spec.numShape === "circle" ||
      spec.numShape === "hexagon" ||
      spec.numShape === "giant";
    const numPayload =
      cleanPrefix && !compactBadge ? `${cleanPrefix}~#1` : "#1";
    const aboveTitlePrefix =
      cleanPrefix && compactBadge
        ? `{${levelFontCmd}\\footnotesize\\scshape\\color{${isDarkBox ? "white!85!" + cAccent : cSec}}${cleanPrefix}}\\par\\vspace{1pt}`
        : "";

    let numBoxCode = "\\sbox{\\wathiqaDecoNumBox}{}";
    if (spec.numShape === "giant") {
      const giantColor = isDarkBox ? cNumFg : cAccent;
      numBoxCode = `\\sbox{\\wathiqaDecoNumBox}{{\\color{${giantColor}}${levelFontCmd}${giantSize}\\bfseries #1}}`;
    } else if (spec.numShape !== "none") {
      const badgeOpts: string[] = [
        `fill=${badgeFillExpr}`,
        `text=${cNumFg}`,
        `font=${levelFontCmd}\\bfseries${badgeFontSize}`,
        "align=center",
      ];
      if (isDarkBox) {
        badgeOpts.push(`draw=${badgeDrawExpr}`, "line width=0.5pt");
      }
      if (spec.numShape === "circle") {
        badgeOpts.push("circle", "minimum size=1.9em", "inner sep=2pt");
      } else if (spec.numShape === "square") {
        badgeOpts.push(
          "rectangle",
          "rounded corners=0pt",
          "minimum height=1.75em",
          "minimum width=1.75em",
          "inner xsep=5pt",
          "inner ysep=2.5pt",
        );
      } else if (spec.numShape === "rounded") {
        badgeOpts.push(
          "rectangle",
          `rounded corners=${radiusStr}`,
          "minimum height=1.75em",
          "minimum width=1.75em",
          "inner xsep=6pt",
          "inner ysep=2.5pt",
        );
      } else if (spec.numShape === "pill") {
        badgeOpts.push(
          "rectangle",
          "rounded corners=9pt",
          "minimum height=1.65em",
          "inner xsep=8pt",
          "inner ysep=2.5pt",
        );
      } else if (spec.numShape === "hexagon") {
        badgeOpts.push(
          "regular polygon",
          "regular polygon sides=6",
          "minimum size=2.05em",
          "inner sep=1.5pt",
        );
      } else if (spec.numShape === "ribbon") {
        badgeOpts.push(
          "signal",
          "signal to=east",
          "signal from=nowhere",
          "minimum height=1.75em",
          "inner xsep=8pt",
          "inner ysep=2.5pt",
        );
      }
      numBoxCode = `\\sbox{\\wathiqaDecoNumBox}{\\tikz[baseline=(n.base)]{\\node[${badgeOpts.join(", ")}${badgeShadow}] (n) {${numPayload}};}}`;
    }

    // 2. Options du conteneur externe (boxStyle)
    const hasLeftBar = spec.lineStyle === "left-bar";
    const isBoxed = spec.boxStyle !== "none";
    const innerXPt = isBoxed ? 9 : hasLeftBar ? 9 : 2;
    const innerYPt = isBoxed ? 6.5 : 3.5;
    const subtractPt = innerXPt * 2 + 4;
    const boxShadow =
      spec.dropShadow && isBoxed
        ? ", drop shadow={opacity=0.2, shadow xshift=1pt, shadow yshift=-1.4pt}"
        : "";

    const boxOpts: string[] = [
      `inner xsep=${innerXPt}pt`,
      `inner ysep=${innerYPt}pt`,
      `text width=\\dimexpr\\linewidth-${subtractPt}pt\\relax`,
      "anchor=north west",
    ];
    if (spec.boxStyle === "soft-band") {
      boxOpts.push(`fill=${cAccent}!10!white`, `rounded corners=${radiusStr}`);
    } else if (spec.boxStyle === "solid-banner") {
      boxOpts.push(`fill=${cAccent}`, `rounded corners=${radiusStr}`);
    } else if (spec.boxStyle === "gradient") {
      boxOpts.push(
        `left color=${cAccent}`,
        `right color=${cSec}`,
        `rounded corners=${radiusStr}`,
      );
    } else if (spec.boxStyle === "framed") {
      boxOpts.push(
        `fill=${cAccent}!5!white`,
        `draw=${cAccent}`,
        "line width=0.95pt",
        `rounded corners=${radiusStr}`,
      );
    } else if (spec.boxStyle === "tab") {
      boxOpts.push(
        `fill=${cAccent}!8!white`,
        `draw=${cAccent}!35!white`,
        "line width=0.6pt",
        `rounded corners=${radiusStr}`,
      );
    }

    // 3. Lignes décoratives & onglet dessinés autour de (box)
    const extraDrawLines: string[] = [];
    if (spec.boxStyle === "tab") {
      extraDrawLines.push(
        `  \\fill[${cAccent}] (box.north west) rectangle ([xshift=4pt]box.south west);`,
      );
    }
    if (spec.lineStyle === "underline") {
      extraDrawLines.push(
        `  \\draw[${cSec}, line width=1.1pt] (box.south west) -- (box.south east);`,
      );
    } else if (spec.lineStyle === "double-rule") {
      extraDrawLines.push(
        `  \\draw[${cSec}, line width=1.15pt] (box.south west) -- (box.south east);`,
      );
      extraDrawLines.push(
        `  \\draw[${cSec}!55!white, line width=0.45pt] ([yshift=-2.5pt]box.south west) -- ([yshift=-2.5pt]box.south east);`,
      );
    } else if (spec.lineStyle === "left-bar") {
      extraDrawLines.push(
        `  \\draw[${cSec}, line width=3.2pt] (box.north west) -- (box.south west);`,
      );
    } else if (spec.lineStyle === "accent-line") {
      extraDrawLines.push(
        `  \\draw[${cSec}!30!white, line width=0.5pt] (box.south west) -- (box.south east);`,
      );
      extraDrawLines.push(
        `  \\draw[${cAccent}, line width=2pt] (box.south west) -- ([xshift=2.6cm]box.south west);`,
      );
    }

    // 4. Assemblage du contenu interne (badge + titre avec gestion propre des titres étoilés)
    const titleInner = `${aboveTitlePrefix}{${levelFontCmd}${titleSize}\\bfseries\\color{${cText}} #2}`;
    const gapExpr = spec.numShape === "giant" ? "0.75em" : "0.65em";
    const giantDivider =
      spec.numShape === "giant"
        ? `\\hspace{0.45em}{\\color{${isDarkBox ? "white!60!" + cAccent : cSec}}\\vrule width 1.4pt height 1.35em depth 0.35em}\\hspace{0.55em}`
        : `\\hspace{${gapExpr}}`;
    const innerSubtractPt = spec.numShape === "giant" ? 26 : 16;

    const contentBlock =
      align === "center"
        ? [
            "    \\ifdim\\wd\\wathiqaDecoNumBox>0pt",
            `      {\\centering\\usebox{\\wathiqaDecoNumBox}\\par\\vspace{4pt}${titleInner}\\par}%`,
            "    \\else",
            `      {\\centering ${titleInner}\\par}%`,
            "    \\fi",
          ]
        : [
            "    \\ifdim\\wd\\wathiqaDecoNumBox>0pt",
            `      \\begin{minipage}[c]{\\wd\\wathiqaDecoNumBox}\\usebox{\\wathiqaDecoNumBox}\\end{minipage}${giantDivider}%`,
            `      \\begin{minipage}[c]{\\dimexpr\\linewidth-\\wd\\wathiqaDecoNumBox-${innerSubtractPt}pt\\relax}${alignCmd} ${titleInner}\\end{minipage}%`,
            "    \\else",
            `      {${alignCmd} ${titleInner}\\par}%`,
            "    \\fi",
          ];

    const macroName = `\\wathiqaDecoHeading${suffix}`;
    const numExpr =
      level === "part"
        ? "\\thepart"
        : level === "chapter"
          ? "\\thechapter"
          : level === "section"
            ? "\\thesection"
            : level === "subsection"
              ? "\\thesubsection"
              : level === "subsubsection"
                ? "\\thesubsubsection"
                : level === "paragraph"
                  ? allowParagraphNum
                    ? "\\theparagraph"
                    : ""
                  : allowSubparagraphNum
                    ? "\\thesubparagraph"
                    : "";

    lines.push(`\\newcommand{${macroName}}[2]{%`);
    lines.push("  \\if\\relax\\detokenize{#1}\\relax");
    lines.push("    \\sbox{\\wathiqaDecoNumBox}{}%");
    lines.push("  \\else");
    lines.push(`    ${numBoxCode}%`);
    lines.push("  \\fi");
    lines.push("  \\noindent\\begin{tikzpicture}");
    lines.push(`  \\node[${boxOpts.join(", ")}${boxShadow}] (box) at (0,0) {%`);
    lines.push(...contentBlock);
    lines.push("  };");
    lines.push(...extraDrawLines);
    lines.push("  \\end{tikzpicture}%");
    lines.push("}");

    lines.push(
      `\\titleformat{\\${level}}[block]{\\normalfont}{}{0pt}{${macroName}{${numExpr}}}`,
    );
    lines.push(
      `\\titleformat{name=\\${level},numberless}[block]{\\normalfont}{}{0pt}{${macroName}{}}`,
    );

    if (level === "paragraph" || level === "subparagraph") {
      const beforeEx = level === "paragraph" ? "1.6ex" : "1.2ex";
      const afterEx = level === "paragraph" ? "0.9ex" : "0.7ex";
      lines.push(`\\titlespacing*{\\${level}}{0pt}{${beforeEx}}{${afterEx}}`);
    }
  }
}

/**
 * Passerelle hybride : convertit une décoration modulaire assemblée par briques
 * en une figure TikZ libre (`WathiqaFigureSpec`) directement éditable dans
 * l'Atelier TikZ Pro (avec `{NUM}` et `{TITRE}`).
 */
export function headingDecorationToTikzFigure(
  level: HeadingLevelId,
  spec: HeadingDecorationSpec,
  palette?: ThemePaletteConfig,
): WathiqaFigureSpec {
  const accent = `#${normalizeHexColor(spec.accentColor ?? palette?.primary ?? "#1E3A8A", "1E3A8A")}`;
  const secondary = `#${normalizeHexColor(spec.secondaryColor ?? palette?.accent ?? "#2563EB", "2563EB")}`;
  const isDarkBox =
    spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient";
  const textColor = `#${normalizeHexColor(
    spec.textColor ?? (isDarkBox ? "#FFFFFF" : palette?.primary ?? "#1E3A8A"),
    isDarkBox ? "FFFFFF" : "1E3A8A",
  )}`;
  const numFg = `#${normalizeHexColor(spec.numTextColor ?? "#FFFFFF", "FFFFFF")}`;
  const radiusMm = clampNumber(spec.cornerRadiusMm ?? 2, 0, 8, 2, 1);

  const nodes: WathiqaFigureSpec["nodes"] = [];

  const hasNum = spec.numShape !== "none";
  const numShapeToTikz: Record<Exclude<HeadingNumShape, "none">, TikzNodeShape> = {
    circle: "circle",
    square: "rectangle",
    rounded: "rounded",
    pill: "rounded",
    hexagon: "hexagon",
    ribbon: "ribbon",
    giant: "text",
  };

  if (spec.boxStyle !== "none") {
    const isSoft = spec.boxStyle === "soft-band" || spec.boxStyle === "tab";
    const fill =
      spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient"
        ? accent
        : spec.boxStyle === "framed"
          ? "#F8FAFC"
          : "#EFF6FF";
    nodes.push({
      id: "bg",
      shape: "rounded",
      xCm: 7.2,
      yCm: 0,
      widthCm: 14.4,
      heightCm: level === "chapter" || level === "part" ? 1.7 : 1.25,
      label: hasNum ? "" : "{TITRE}",
      fillColor: fill,
      ...(spec.boxStyle === "gradient"
        ? { fillColor2: secondary, gradientAngle: "horizontal" as const }
        : {}),
      strokeColor:
        spec.boxStyle === "framed" || spec.boxStyle === "tab"
          ? accent
          : "none",
      textColor,
      strokeWidthPt: spec.boxStyle === "framed" ? 1.1 : isSoft ? 0.6 : 0,
      cornerRadiusMm: radiusMm,
      dropShadow: Boolean(spec.dropShadow),
      fontBold: true,
      fontSize: level === "chapter" || level === "part" ? "LARGE" : "Large",
      fontFamily: "sans",
      textAlign: spec.align ?? "left",
    });
  }

  if (spec.numShape !== "none") {
    const tikzShape = numShapeToTikz[spec.numShape];
    const cleanPrefix = spec.prefixLabel?.trim();
    const numLabel =
      cleanPrefix &&
      spec.numShape !== "circle" &&
      spec.numShape !== "hexagon" &&
      spec.numShape !== "giant"
        ? `${cleanPrefix} {NUM}`
        : "{NUM}";
    nodes.push({
      id: "num",
      shape: tikzShape,
      xCm: cleanPrefix && spec.numShape !== "circle" && spec.numShape !== "hexagon" ? 1.5 : 1.0,
      yCm: 0,
      widthCm:
        spec.numShape === "circle" || spec.numShape === "hexagon"
          ? 1.15
          : cleanPrefix
            ? 2.5
            : 1.35,
      heightCm: spec.numShape === "circle" || spec.numShape === "hexagon" ? 1.15 : 0.95,
      label: numLabel,
      fillColor:
        spec.numShape === "giant"
          ? "none"
          : isDarkBox
            ? secondary
            : accent,
      strokeColor: spec.numShape === "giant" ? "none" : accent,
      textColor: spec.numShape === "giant" ? (isDarkBox ? "#FFFFFF" : accent) : numFg,
      strokeWidthPt: spec.numShape === "giant" ? 0 : 0.8,
      cornerRadiusMm:
        spec.numShape === "pill"
          ? 5
          : spec.numShape === "square"
            ? 0
            : radiusMm,
      dropShadow: Boolean(spec.dropShadow) && spec.boxStyle === "none",
      fontBold: true,
      fontSize: spec.numShape === "giant" ? "huge" : "large",
      fontFamily: "sans",
      textAlign: "center",
    });
  }

  if (hasNum || spec.boxStyle === "none") {
    nodes.push({
      id: "title",
      shape: "text",
      xCm: hasNum ? 8.3 : 7.0,
      yCm: 0,
      widthCm: hasNum ? 11.4 : 13.8,
      heightCm: 0.95,
      label: "{TITRE}",
      fillColor: "none",
      strokeColor: "none",
      textColor,
      fontBold: true,
      fontSize: level === "chapter" || level === "part" ? "LARGE" : "Large",
      fontFamily: "sans",
      textAlign: spec.align ?? "left",
    });
  }

  if (spec.lineStyle !== "none") {
    if (spec.lineStyle === "left-bar") {
      nodes.push({
        id: "bar",
        shape: "rectangle",
        xCm: 0.12,
        yCm: 0,
        widthCm: 0.16,
        heightCm: level === "chapter" || level === "part" ? 1.65 : 1.2,
        label: "",
        fillColor: secondary,
        strokeColor: "none",
        cornerRadiusMm: 0.5,
      });
    } else {
      nodes.push({
        id: "rule",
        shape: "line",
        xCm: 7.2,
        yCm: level === "chapter" || level === "part" ? -0.95 : -0.72,
        widthCm: 14.4,
        heightCm: 0.12,
        label: "",
        strokeColor: secondary,
        strokeWidthPt: spec.lineStyle === "accent-line" ? 1.8 : 1.2,
      });
      if (spec.lineStyle === "double-rule") {
        nodes.push({
          id: "rule2",
          shape: "line",
          xCm: 7.2,
          yCm: level === "chapter" || level === "part" ? -1.1 : -0.86,
          widthCm: 14.4,
          heightCm: 0.08,
          label: "",
          strokeColor: secondary,
          strokeWidthPt: 0.5,
        });
      }
    }
  }

  return {
    schemaVersion: 1,
    id: `heading_deco_${level}`,
    title: `Décoration \\${level}{}`,
    scale: 1,
    gridStepCm: 0.5,
    nodes,
    edges: [],
    groups: [],
  };
}
