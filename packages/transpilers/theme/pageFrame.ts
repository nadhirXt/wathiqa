import {
  clampNumber,
  formatNum,
  normalizeHexColor,
  normalizeOptionalHexColor,
} from "./typography.ts";
import type {
  PageFrameBorderStyle,
  PageFrameFancyBadgeStyle,
  ThemeExtensionHook,
  ThemeLanguageCode,
  ThemePageFrameConfig,
  ThemeTranspileContext,
} from "./types.ts";

export const VALID_PAGE_FRAME_BORDER_STYLES: readonly PageFrameBorderStyle[] = [
  "none",
  "simple",
  "double",
  "corners",
  "accent-bar",
];

export const VALID_PAGE_FRAME_BADGE_STYLES: readonly PageFrameFancyBadgeStyle[] =
  ["none", "pill", "circle", "ribbon"];

export interface ResolvedPageFrameOptions {
  borderStyle: PageFrameBorderStyle;
  marginMm: number;
  lineWidthPt: number;
  cornerRadiusMm: number;
  borderHex: string;
  accentHex: string;
  firstPageOnly: boolean;
  watermarkText: string | undefined;
  watermarkOpacity: number;
  watermarkAngle: number;
  fancyBadgeStyle: PageFrameFancyBadgeStyle;
  tikzTheoremBoxes: boolean;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function sanitizeWatermarkText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[{}\\%#$^_~&]/g, "")
    .trim()
    .slice(0, 48);
}

function getBoxLabels(lang: ThemeLanguageCode): {
  theorem: string;
  definition: string;
  exercise: string;
} {
  if (lang === "english") {
    return {
      theorem: "Theorem",
      definition: "Definition",
      exercise: "Exercise",
    };
  }
  if (lang === "arabic") {
    return {
      theorem: "مبرهنة",
      definition: "تعريف",
      exercise: "تمرين",
    };
  }
  return {
    theorem: "Théorème",
    definition: "Définition",
    exercise: "Exercice",
  };
}

/**
 * Parse et assainit `config.pageFrame` en préservant les clés historiques libres.
 */
export function parsePageFrameConfig(
  raw: unknown,
  fallback: ThemePageFrameConfig | undefined,
): ThemePageFrameConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const out: ThemePageFrameConfig = {};

  if (typeof raw.enabled === "boolean") {
    out.enabled = raw.enabled;
  }
  if (
    typeof raw.borderStyle === "string" &&
    (VALID_PAGE_FRAME_BORDER_STYLES as readonly string[]).includes(
      raw.borderStyle,
    )
  ) {
    out.borderStyle = raw.borderStyle as PageFrameBorderStyle;
  }
  if (typeof raw.marginMm === "number" && Number.isFinite(raw.marginMm)) {
    out.marginMm = clampNumber(raw.marginMm, 5, 25, 12, 1);
  }
  if (typeof raw.lineWidthPt === "number" && Number.isFinite(raw.lineWidthPt)) {
    out.lineWidthPt = clampNumber(raw.lineWidthPt, 0.4, 3, 0.8, 2);
  }
  if (
    typeof raw.cornerRadiusMm === "number" &&
    Number.isFinite(raw.cornerRadiusMm)
  ) {
    out.cornerRadiusMm = clampNumber(raw.cornerRadiusMm, 0, 10, 2, 1);
  }
  const cleanBorder = normalizeOptionalHexColor(raw.borderColor);
  if (cleanBorder) {
    out.borderColor = cleanBorder;
  }
  const cleanAccent = normalizeOptionalHexColor(raw.accentColor);
  if (cleanAccent) {
    out.accentColor = cleanAccent;
  }
  if (typeof raw.firstPageOnly === "boolean") {
    out.firstPageOnly = raw.firstPageOnly;
  }
  if (typeof raw.watermarkText === "string") {
    const cleanWm = sanitizeWatermarkText(raw.watermarkText);
    if (cleanWm) {
      out.watermarkText = cleanWm;
    }
  }
  if (
    typeof raw.watermarkOpacity === "number" &&
    Number.isFinite(raw.watermarkOpacity)
  ) {
    out.watermarkOpacity = clampNumber(raw.watermarkOpacity, 0.03, 0.35, 0.08, 2);
  }
  if (
    typeof raw.watermarkAngle === "number" &&
    Number.isFinite(raw.watermarkAngle)
  ) {
    out.watermarkAngle = clampNumber(raw.watermarkAngle, -60, 60, 45, 0);
  }
  if (
    typeof raw.fancyBadgeStyle === "string" &&
    (VALID_PAGE_FRAME_BADGE_STYLES as readonly string[]).includes(
      raw.fancyBadgeStyle,
    )
  ) {
    out.fancyBadgeStyle = raw.fancyBadgeStyle as PageFrameFancyBadgeStyle;
  }
  if (typeof raw.tikzTheoremBoxes === "boolean") {
    out.tikzTheoremBoxes = raw.tikzTheoremBoxes;
  }
  // Compatibilité ascendante avec les clés libres historiques (ex. `style`, `border`)
  if (typeof raw.style === "string" && raw.style.trim()) {
    out.style = raw.style.replace(/[{}\\%#$^_~\r\n]/g, "").slice(0, 32);
  }
  if (typeof raw.border === "string" && raw.border.trim()) {
    out.border = raw.border.replace(/[{}\\%#$^_~\r\n]/g, "").slice(0, 32);
  }

  return Object.keys(out).length > 0 ? out : fallback;
}

export function resolveEffectivePageFrameOptions(
  pf: ThemePageFrameConfig,
  ctx: ThemeTranspileContext,
): ResolvedPageFrameOptions {
  let borderStyle: PageFrameBorderStyle = "simple";
  if (
    typeof pf.borderStyle === "string" &&
    (VALID_PAGE_FRAME_BORDER_STYLES as readonly string[]).includes(
      pf.borderStyle,
    )
  ) {
    borderStyle = pf.borderStyle as PageFrameBorderStyle;
  } else if (pf.style === "double-border") {
    borderStyle = "double";
  }

  const marginMm = clampNumber(pf.marginMm ?? 12, 5, 25, 12, 1);
  const lineWidthPt = clampNumber(pf.lineWidthPt ?? 0.8, 0.4, 3, 0.8, 2);
  const cornerRadiusMm = clampNumber(pf.cornerRadiusMm ?? 2, 0, 10, 2, 1);
  const borderHex = ctx.config.printMonochrome
    ? ctx.colors.primaryHex
    : normalizeHexColor(
        pf.borderColor ?? ctx.colors.primaryHex,
        ctx.colors.primaryHex,
      );
  const accentHex = ctx.config.printMonochrome
    ? ctx.colors.accentHex
    : normalizeHexColor(
        pf.accentColor ?? ctx.colors.accentHex,
        ctx.colors.accentHex,
      );
  const firstPageOnly = Boolean(pf.firstPageOnly);
  const watermarkText =
    typeof pf.watermarkText === "string"
      ? sanitizeWatermarkText(pf.watermarkText) || undefined
      : undefined;
  const watermarkOpacity = clampNumber(
    pf.watermarkOpacity ?? 0.08,
    0.03,
    0.35,
    0.08,
    2,
  );
  const watermarkAngle = clampNumber(pf.watermarkAngle ?? 45, -60, 60, 45, 0);
  const fancyBadgeStyle: PageFrameFancyBadgeStyle =
    typeof pf.fancyBadgeStyle === "string" &&
    (VALID_PAGE_FRAME_BADGE_STYLES as readonly string[]).includes(
      pf.fancyBadgeStyle,
    )
      ? (pf.fancyBadgeStyle as PageFrameFancyBadgeStyle)
      : "none";
  const tikzTheoremBoxes = Boolean(pf.tikzTheoremBoxes);

  return {
    borderStyle,
    marginMm,
    lineWidthPt,
    cornerRadiusMm,
    borderHex,
    accentHex,
    firstPageOnly,
    watermarkText,
    watermarkOpacity,
    watermarkAngle,
    fancyBadgeStyle,
    tikzTheoremBoxes,
  };
}

/**
 * Émet les cadres de page & filigranes (`eso-pic` + TikZ), badges `fancyhdr` TikZ
 * et boîtes `tcolorbox` + overlay TikZ pour Théorèmes / Définitions / Exercices (`T3.7`).
 */
export function emitPageFrameSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const pf = ctx.config.pageFrame;
  if (ctx.isBeamer || !pf?.enabled) {
    return;
  }

  const opts = resolveEffectivePageFrameOptions(pf, ctx);
  const hasShipoutBg =
    opts.borderStyle !== "none" || Boolean(opts.watermarkText);
  const hasFancyBadge = opts.fancyBadgeStyle !== "none";
  const hasAnyFeature =
    hasShipoutBg || hasFancyBadge || opts.tikzTheoremBoxes;

  if (!hasAnyFeature) {
    return;
  }

  lines.push(
    "% --- Cadres de page, Filigranes, Badges & Boîtes TikZ (T3.7) ---",
  );
  if (!ctx.packages.has("tikz")) {
    ctx.packages.add("tikz");
    lines.push("\\usepackage{tikz}");
  }
  if (hasShipoutBg && !ctx.packages.has("eso-pic")) {
    ctx.packages.add("eso-pic");
    lines.push("\\usepackage{eso-pic}");
  }

  lines.push(`\\definecolor{WathiqaFrameColor}{HTML}{${opts.borderHex}}`);
  lines.push(`\\definecolor{WathiqaFrameAccent}{HTML}{${opts.accentHex}}`);

  // 1. Cadre de page & filigrane via eso-pic + TikZ
  if (hasShipoutBg) {
    const cmd = opts.firstPageOnly
      ? "\\AddToShipoutPictureBG*"
      : "\\AddToShipoutPictureBG";
    const m = `${formatNum(opts.marginMm)}mm`;
    const mInner = `${formatNum(opts.marginMm + 1.8)}mm`;
    const lw = `${formatNum(opts.lineWidthPt)}pt`;
    const rad = `${formatNum(opts.cornerRadiusMm)}mm`;

    lines.push(`${cmd}{%`);
    lines.push("  \\begin{tikzpicture}[remember picture, overlay]");

    if (opts.borderStyle === "simple") {
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}, rounded corners=${rad}] ([xshift=${m}, yshift=${m}]current page.south west) rectangle ([xshift=-${m}, yshift=-${m}]current page.north east);`,
      );
    } else if (opts.borderStyle === "double") {
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}, rounded corners=${rad}] ([xshift=${m}, yshift=${m}]current page.south west) rectangle ([xshift=-${m}, yshift=-${m}]current page.north east);`,
      );
      lines.push(
        `    \\draw[WathiqaFrameAccent, line width=${formatNum(Math.max(0.4, opts.lineWidthPt * 0.55))}pt, rounded corners=${rad}] ([xshift=${mInner}, yshift=${mInner}]current page.south west) rectangle ([xshift=-${mInner}, yshift=-${mInner}]current page.north east);`,
      );
    } else if (opts.borderStyle === "corners") {
      const arm = "14mm";
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}] ([xshift=${m}, yshift=-${m}]current page.north west) -- ++(${arm},0) ([xshift=${m}, yshift=-${m}]current page.north west) -- ++(0,-${arm});`,
      );
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}] ([xshift=-${m}, yshift=-${m}]current page.north east) -- ++(-${arm},0) ([xshift=-${m}, yshift=-${m}]current page.north east) -- ++(0,-${arm});`,
      );
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}] ([xshift=${m}, yshift=${m}]current page.south west) -- ++(${arm},0) ([xshift=${m}, yshift=${m}]current page.south west) -- ++(0,${arm});`,
      );
      lines.push(
        `    \\draw[WathiqaFrameColor, line width=${lw}] ([xshift=-${m}, yshift=${m}]current page.south east) -- ++(-${arm},0) ([xshift=-${m}, yshift=${m}]current page.south east) -- ++(0,${arm});`,
      );
    } else if (opts.borderStyle === "accent-bar") {
      lines.push(
        `    \\fill[WathiqaFrameColor] (current page.south west) rectangle ([xshift=4mm]current page.north west);`,
      );
      lines.push(
        `    \\draw[WathiqaFrameAccent, line width=${lw}] ([xshift=5.2mm, yshift=${m}]current page.south west) -- ([xshift=5.2mm, yshift=-${m}]current page.north west);`,
      );
    }

    if (opts.watermarkText) {
      lines.push(
        `    \\node[rotate=${formatNum(opts.watermarkAngle)}, scale=3.6, text=WathiqaFrameColor, opacity=${formatNum(opts.watermarkOpacity)}, font=\\sffamily\\bfseries] at (current page.center) {${opts.watermarkText}};`,
      );
    }

    lines.push("  \\end{tikzpicture}%");
    lines.push("}");
  }

  // 2. En-têtes & pieds décoratifs TikZ (fancyhdr + badge de numéro de page)
  if (hasFancyBadge) {
    if (!ctx.packages.has("fancyhdr")) {
      ctx.packages.add("fancyhdr");
      lines.push("\\usepackage{fancyhdr}");
      lines.push("\\pagestyle{fancy}");
      lines.push("\\fancyhf{}");
    }
    const badgeOpts =
      opts.fancyBadgeStyle === "circle"
        ? "circle, fill=WathiqaFrameColor, text=white, inner sep=2pt, minimum size=1.6em, font=\\sffamily\\bfseries\\footnotesize"
        : opts.fancyBadgeStyle === "ribbon"
          ? "rectangle, rounded corners=1.5pt, fill=WathiqaFrameColor, draw=WathiqaFrameAccent, line width=0.7pt, text=white, inner xsep=7pt, inner ysep=2.2pt, font=\\sffamily\\bfseries\\footnotesize"
          : "rectangle, rounded corners=7pt, fill=WathiqaFrameColor, text=white, inner xsep=6.5pt, inner ysep=2pt, font=\\sffamily\\bfseries\\footnotesize";

    lines.push("\\DeclareRobustCommand{\\wathiqaPageBadge}[1]{%");
    lines.push(
      `  \\tikz[baseline=(p.base)]{\\node[${badgeOpts}] (p) {#1};}%`,
    );
    lines.push("}");
    lines.push("\\fancyfoot[C]{\\wathiqaPageBadge{\\thepage}}");
  }

  // 3. Boîtes tcolorbox + overlay TikZ pour Théorèmes, Définitions & Exercices
  if (opts.tikzTheoremBoxes) {
    if (!ctx.packages.has("tcolorbox")) {
      ctx.packages.add("tcolorbox");
      lines.push("\\usepackage{tcolorbox}");
    }
    lines.push("\\tcbuselibrary{skins,breakable}");
    const labels = getBoxLabels(ctx.langs.main);

    lines.push(
      "\\newtcolorbox[auto counter]{wathiqaTheorem}[1][]{%",
    );
    lines.push("  enhanced, breakable,");
    lines.push("  colback=WathiqaSurface, colframe=WathiqaFrameColor,");
    lines.push("  boxrule=0.6pt, leftrule=2.4pt, arc=2mm,");
    lines.push("  top=10pt, bottom=7pt, left=10pt, right=10pt,");
    lines.push(
      `  title={${labels.theorem}~\\thetcbcounter},`,
    );
    lines.push("  fonttitle=\\sffamily\\bfseries\\small,");
    lines.push("  coltitle=white, colbacktitle=WathiqaFrameColor,");
    lines.push(
      "  attach boxed title to top left={yshift=-2mm, xshift=4mm},",
    );
    lines.push(
      "  boxed title style={arc=2mm, boxrule=0pt, colback=WathiqaFrameColor},",
    );
    lines.push(
      "  overlay={\\fill[WathiqaFrameAccent] (frame.north west) rectangle ([xshift=2.4pt]frame.south west);},",
    );
    lines.push("  #1");
    lines.push("}");

    lines.push(
      "\\newtcolorbox[auto counter]{wathiqaDefinition}[1][]{%",
    );
    lines.push("  enhanced, breakable,");
    lines.push("  colback=WathiqaSurface, colframe=WathiqaFrameAccent,");
    lines.push("  boxrule=0.6pt, leftrule=2.4pt, arc=2mm,");
    lines.push("  top=10pt, bottom=7pt, left=10pt, right=10pt,");
    lines.push(
      `  title={${labels.definition}~\\thetcbcounter},`,
    );
    lines.push("  fonttitle=\\sffamily\\bfseries\\small,");
    lines.push("  coltitle=white, colbacktitle=WathiqaFrameAccent,");
    lines.push(
      "  attach boxed title to top left={yshift=-2mm, xshift=4mm},",
    );
    lines.push(
      "  boxed title style={arc=2mm, boxrule=0pt, colback=WathiqaFrameAccent},",
    );
    lines.push(
      "  overlay={\\fill[WathiqaFrameColor] ([yshift=-6pt]frame.north west) rectangle ([xshift=2.4pt, yshift=6pt]frame.south west);},",
    );
    lines.push("  #1");
    lines.push("}");

    lines.push(
      "\\newtcolorbox[auto counter]{wathiqaExercise}[1][]{%",
    );
    lines.push("  enhanced, breakable,");
    lines.push("  colback=white, colframe=WathiqaBorder,");
    lines.push("  boxrule=0.6pt, arc=2mm,");
    lines.push("  top=10pt, bottom=7pt, left=10pt, right=10pt,");
    lines.push(
      `  title={${labels.exercise}~\\thetcbcounter},`,
    );
    lines.push("  fonttitle=\\sffamily\\bfseries\\small,");
    lines.push("  coltitle=white, colbacktitle=WathiqaFrameColor,");
    lines.push(
      "  attach boxed title to top left={yshift=-2mm, xshift=4mm},",
    );
    lines.push(
      "  boxed title style={arc=4mm, boxrule=0pt, colback=WathiqaFrameColor},",
    );
    lines.push(
      "  overlay={\\draw[WathiqaFrameAccent, line width=1.2pt] ([xshift=-4mm]frame.north east) -- (frame.north east) -- ([yshift=-4mm]frame.north east);},",
    );
    lines.push("  #1");
    lines.push("}");
  }

  lines.push("");
}

export const pageFrameExtensionHook: ThemeExtensionHook = {
  id: "pageFrame",
  slot: "after-blocks",
  emit: emitPageFrameSection,
};
