import { normalizeHexColor, normalizeOptionalHexColor } from "./typography.ts";
import type {
  ThemeExtensionHook,
  ThemeTocConfig,
  ThemeTranspileContext,
  TocBadgeShape,
  TocHeaderStyle,
  TocLeaderStyle,
  TocPresetId,
} from "./types.ts";

export const VALID_TOC_PRESETS: readonly TocPresetId[] = [
  "classic",
  "modern-badges",
  "framed-tikz",
  "academic-bilingual",
];

export const VALID_TOC_HEADER_STYLES: readonly TocHeaderStyle[] = [
  "classic",
  "rule",
  "banner",
];

export const VALID_TOC_BADGE_SHAPES: readonly TocBadgeShape[] = [
  "none",
  "circle",
  "square",
  "rounded",
  "pill",
];

export const VALID_TOC_LEADER_STYLES: readonly TocLeaderStyle[] = [
  "dots",
  "line",
  "none",
];

export interface ResolvedTocOptions {
  preset: TocPresetId;
  title: string | undefined;
  headerStyle: TocHeaderStyle;
  badgeShape: TocBadgeShape;
  pageBadgeShape: TocBadgeShape;
  leaderStyle: TocLeaderStyle;
  framed: boolean;
  primaryHex: string;
  accentHex: string;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function sanitizeTocTitle(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[{}\\%#$^_~]/g, "")
    .trim()
    .slice(0, 64);
}

function resolvePresetFromConfig(toc: ThemeTocConfig): TocPresetId {
  if (
    typeof toc.preset === "string" &&
    (VALID_TOC_PRESETS as readonly string[]).includes(toc.preset)
  ) {
    return toc.preset as TocPresetId;
  }
  // Compatibilité ascendante avec les clés historiques (`style: "modern" | "minimal"`)
  if (toc.style === "modern") {
    return "modern-badges";
  }
  if (toc.style === "framed") {
    return "framed-tikz";
  }
  return "classic";
}

export function getTocPresetDefaults(preset: TocPresetId): {
  headerStyle: TocHeaderStyle;
  badgeShape: TocBadgeShape;
  leaderStyle: TocLeaderStyle;
  framed: boolean;
} {
  switch (preset) {
    case "modern-badges":
      return {
        headerStyle: "banner",
        badgeShape: "rounded",
        leaderStyle: "dots",
        framed: false,
      };
    case "framed-tikz":
      return {
        headerStyle: "banner",
        badgeShape: "circle",
        leaderStyle: "dots",
        framed: true,
      };
    case "academic-bilingual":
      return {
        headerStyle: "rule",
        badgeShape: "square",
        leaderStyle: "line",
        framed: false,
      };
    case "classic":
    default:
      return {
        headerStyle: "rule",
        badgeShape: "none",
        leaderStyle: "dots",
        framed: false,
      };
  }
}

/**
 * Parse et assainit `config.toc` en préservant la compatibilité ascendante des clés libres.
 */
export function parseTocConfig(
  raw: unknown,
  fallback: ThemeTocConfig | undefined,
): ThemeTocConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const out: ThemeTocConfig = {};

  if (typeof raw.enabled === "boolean") {
    out.enabled = raw.enabled;
  }
  if (
    typeof raw.preset === "string" &&
    (VALID_TOC_PRESETS as readonly string[]).includes(raw.preset)
  ) {
    out.preset = raw.preset as TocPresetId;
  }
  if (typeof raw.title === "string") {
    const cleanTitle = sanitizeTocTitle(raw.title);
    if (cleanTitle) {
      out.title = cleanTitle;
    }
  }
  if (
    typeof raw.headerStyle === "string" &&
    (VALID_TOC_HEADER_STYLES as readonly string[]).includes(raw.headerStyle)
  ) {
    out.headerStyle = raw.headerStyle as TocHeaderStyle;
  }
  if (
    typeof raw.badgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(raw.badgeShape)
  ) {
    out.badgeShape = raw.badgeShape as TocBadgeShape;
  }
  if (
    typeof raw.pageBadgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(raw.pageBadgeShape)
  ) {
    out.pageBadgeShape = raw.pageBadgeShape as TocBadgeShape;
  }
  if (
    typeof raw.leaderStyle === "string" &&
    (VALID_TOC_LEADER_STYLES as readonly string[]).includes(raw.leaderStyle)
  ) {
    out.leaderStyle = raw.leaderStyle as TocLeaderStyle;
  }
  if (typeof raw.framed === "boolean") {
    out.framed = raw.framed;
  }
  const cleanPrimary = normalizeOptionalHexColor(raw.primaryColor);
  if (cleanPrimary) {
    out.primaryColor = cleanPrimary;
  }
  const cleanAccent = normalizeOptionalHexColor(raw.accentColor);
  if (cleanAccent) {
    out.accentColor = cleanAccent;
  }
  if (typeof raw.style === "string" && raw.style.trim()) {
    out.style = raw.style.replace(/[{}\\%#$^_~\r\n]/g, "").slice(0, 32);
  }

  return Object.keys(out).length > 0 ? out : fallback;
}

export function resolveEffectiveTocOptions(
  toc: ThemeTocConfig,
  ctx: ThemeTranspileContext,
): ResolvedTocOptions {
  const preset = resolvePresetFromConfig(toc);
  const defaults = getTocPresetDefaults(preset);

  const headerStyle: TocHeaderStyle =
    typeof toc.headerStyle === "string" &&
    (VALID_TOC_HEADER_STYLES as readonly string[]).includes(toc.headerStyle)
      ? (toc.headerStyle as TocHeaderStyle)
      : defaults.headerStyle;
  const badgeShape: TocBadgeShape =
    typeof toc.badgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(toc.badgeShape)
      ? (toc.badgeShape as TocBadgeShape)
      : defaults.badgeShape;
  const pageBadgeShape: TocBadgeShape =
    typeof toc.pageBadgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(toc.pageBadgeShape)
      ? (toc.pageBadgeShape as TocBadgeShape)
      : "none";
  const leaderStyle: TocLeaderStyle =
    typeof toc.leaderStyle === "string" &&
    (VALID_TOC_LEADER_STYLES as readonly string[]).includes(toc.leaderStyle)
      ? (toc.leaderStyle as TocLeaderStyle)
      : defaults.leaderStyle;
  const framed =
    typeof toc.framed === "boolean" ? toc.framed : defaults.framed;

  const title =
    typeof toc.title === "string" ? sanitizeTocTitle(toc.title) || undefined : undefined;

  const primaryHex = ctx.config.printMonochrome
    ? ctx.colors.primaryHex
    : normalizeHexColor(toc.primaryColor ?? ctx.colors.primaryHex, ctx.colors.primaryHex);
  const accentHex = ctx.config.printMonochrome
    ? ctx.colors.accentHex
    : normalizeHexColor(toc.accentColor ?? ctx.colors.accentHex, ctx.colors.accentHex);

  return {
    preset,
    title,
    headerStyle,
    badgeShape,
    pageBadgeShape,
    leaderStyle,
    framed,
    primaryHex,
    accentHex,
  };
}

function buildTocBadgeShapeOpts(shape: TocBadgeShape): string[] {
  switch (shape) {
    case "circle":
      return ["circle", "inner sep=1.4pt", "minimum size=1.45em"];
    case "square":
      return ["rectangle", "rounded corners=0pt", "inner xsep=3.2pt", "inner ysep=1.8pt", "minimum width=1.45em"];
    case "pill":
      return ["rectangle", "rounded corners=6pt", "inner xsep=4.8pt", "inner ysep=1.6pt", "minimum width=1.5em"];
    case "rounded":
    default:
      return ["rectangle", "rounded corners=2.5pt", "inner xsep=3.4pt", "inner ysep=1.7pt", "minimum width=1.45em"];
  }
}

function buildLeaderExpr(
  leaderStyle: TocLeaderStyle,
  boldPage: boolean,
  hasPageBadge: boolean,
): string {
  const pageExpr = hasPageBadge
    ? boldPage
      ? "\\wathiqaTocPageBadge{\\thecontentspage}"
      : "\\wathiqaTocSubPageBadge{\\thecontentspage}"
    : boldPage
      ? "{\\bfseries\\color{WathiqaTocPrimary}\\contentspage}"
      : "{\\color{WathiqaMuted}\\contentspage}";
  if (leaderStyle === "none") {
    return `\\hfill ${pageExpr}`;
  }
  if (leaderStyle === "line") {
    return `\\hspace{0.45em}\\titlerule*[0.25pc]{\\color{WathiqaBorder}\\rule[0.35ex]{0.25pc}{0.45pt}}\\hspace{0.45em}${pageExpr}`;
  }
  return `\\hspace{0.35em}\\titlerule*[0.5pc]{\\color{WathiqaBorder}.}\\hspace{0.35em}${pageExpr}`;
}

/**
 * Émet la personnalisation de Table des matières (`titletoc` + `tikz` + `tcolorbox` optionnel).
 * Compatible `article`, `report`, `book`, `hyperref`, `babel` (FR/EN/AR) et `tocdepth` (-1..5).
 */
export function emitTocSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const toc = ctx.config.toc;
  if (ctx.isBeamer || !toc?.enabled) {
    return;
  }

  const opts = resolveEffectiveTocOptions(toc, ctx);
  const hasPageBadge = opts.pageBadgeShape !== "none";
  const needsTikz =
    opts.badgeShape !== "none" ||
    hasPageBadge ||
    (opts.headerStyle === "banner" && !opts.framed);

  lines.push(
    `% --- Table des matières personnalisée (T3.6 · ${opts.preset} · titletoc + TikZ) ---`,
  );
  if (!ctx.packages.has("titletoc")) {
    ctx.packages.add("titletoc");
    lines.push("\\usepackage{titletoc}");
  }
  if (needsTikz && !ctx.packages.has("tikz")) {
    ctx.packages.add("tikz");
    lines.push("\\usepackage{tikz}");
  }
  if (opts.framed) {
    if (!ctx.packages.has("tcolorbox")) {
      ctx.packages.add("tcolorbox");
      lines.push("\\usepackage{tcolorbox}");
    }
    lines.push("\\tcbuselibrary{breakable}");
  }

  lines.push(`\\definecolor{WathiqaTocPrimary}{HTML}{${opts.primaryHex}}`);
  lines.push(`\\definecolor{WathiqaTocAccent}{HTML}{${opts.accentHex}}`);

  if (opts.title) {
    lines.push(`\\AtBeginDocument{\\renewcommand{\\contentsname}{${opts.title}}}`);
  }

  if (opts.badgeShape !== "none") {
    const shapeOpts = buildTocBadgeShapeOpts(opts.badgeShape).join(", ");
    lines.push("\\DeclareRobustCommand{\\wathiqaTocBadge}[1]{%");
    lines.push(
      `  \\tikz[baseline=(char.base)]{\\node[draw=WathiqaTocPrimary, fill=WathiqaTocPrimary, text=white, font=\\sffamily\\bfseries\\scriptsize, align=center, ${shapeOpts}] (char) {#1};}%`,
    );
    lines.push("}");
    lines.push("\\DeclareRobustCommand{\\wathiqaTocSubBadge}[1]{%");
    lines.push(
      `  \\tikz[baseline=(char.base)]{\\node[draw=WathiqaTocAccent, fill=WathiqaSurface, text=WathiqaTocPrimary, font=\\sffamily\\bfseries\\scriptsize, align=center, ${shapeOpts}] (char) {#1};}%`,
    );
    lines.push("}");
  }

  if (hasPageBadge) {
    const pageShapeOpts = buildTocBadgeShapeOpts(opts.pageBadgeShape).join(", ");
    lines.push("\\DeclareRobustCommand{\\wathiqaTocPageBadge}[1]{%");
    lines.push(
      `  \\tikz[baseline=(char.base)]{\\node[draw=WathiqaTocPrimary, fill=WathiqaTocPrimary, text=white, font=\\sffamily\\bfseries\\scriptsize, align=center, ${pageShapeOpts}] (char) {#1};}%`,
    );
    lines.push("}");
    lines.push("\\DeclareRobustCommand{\\wathiqaTocSubPageBadge}[1]{%");
    lines.push(
      `  \\tikz[baseline=(char.base)]{\\node[draw=WathiqaBorder, fill=WathiqaSurface, text=WathiqaTocPrimary, font=\\sffamily\\scriptsize, align=center, ${pageShapeOpts}] (char) {#1};}%`,
    );
    lines.push("}");
  }

  const majorLeader = buildLeaderExpr(opts.leaderStyle, true, hasPageBadge);
  const minorLeader = buildLeaderExpr(opts.leaderStyle, false, hasPageBadge);
  const hasBadges = opts.badgeShape !== "none";

  // Niveau part
  lines.push("\\titlecontents{part}[0pt]");
  lines.push("  {\\addvspace{1.1em}\\bfseries\\large\\color{WathiqaTocPrimary}}");
  lines.push(
    hasBadges
      ? "  {\\wathiqaTocBadge{\\thecontentslabel}\\hspace{0.6em}}"
      : "  {\\thecontentslabel\\hspace{0.6em}}",
  );
  lines.push("  {}");
  lines.push(`  {${majorLeader}}`);

  if (ctx.supportsChapters) {
    lines.push("\\titlecontents{chapter}[2.4em]");
    lines.push("  {\\addvspace{0.85em}\\bfseries\\color{WathiqaTocPrimary}}");
    lines.push(
      hasBadges
        ? "  {\\contentslabel[\\wathiqaTocBadge{\\thecontentslabel}]{2.4em}}"
        : "  {\\contentslabel{2.2em}}",
    );
    lines.push("  {\\hspace*{-2.4em}}");
    lines.push(`  {${majorLeader}}`);

    lines.push("\\titlecontents{section}[4.4em]");
    lines.push("  {\\addvspace{0.35em}\\bfseries\\color{WathiqaText}}");
    lines.push(
      hasBadges
        ? "  {\\contentslabel[\\wathiqaTocSubBadge{\\thecontentslabel}]{2.4em}}"
        : "  {\\contentslabel{2.4em}}",
    );
    lines.push("  {\\hspace*{-2.4em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{subsection}[6.4em]");
    lines.push("  {\\addvspace{0.2em}\\small\\color{WathiqaText}}");
    lines.push("  {\\contentslabel{2.8em}}");
    lines.push("  {\\hspace*{-2.8em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{subsubsection}[8.2em]");
    lines.push("  {\\addvspace{0.12em}\\footnotesize\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{3.4em}}");
    lines.push("  {\\hspace*{-3.4em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{paragraph}[9.8em]");
    lines.push("  {\\addvspace{0.08em}\\footnotesize\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{4.0em}}");
    lines.push("  {\\hspace*{-4.0em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{subparagraph}[11.2em]");
    lines.push("  {\\addvspace{0.06em}\\footnotesize\\itshape\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{4.6em}}");
    lines.push("  {\\hspace*{-4.6em}}");
    lines.push(`  {${minorLeader}}`);
  } else {
    lines.push("\\titlecontents{section}[2.4em]");
    lines.push("  {\\addvspace{0.6em}\\bfseries\\color{WathiqaTocPrimary}}");
    lines.push(
      hasBadges
        ? "  {\\contentslabel[\\wathiqaTocBadge{\\thecontentslabel}]{2.4em}}"
        : "  {\\contentslabel{2.2em}}",
    );
    lines.push("  {\\hspace*{-2.4em}}");
    lines.push(`  {${majorLeader}}`);

    lines.push("\\titlecontents{subsection}[4.6em]");
    lines.push("  {\\addvspace{0.25em}\\small\\color{WathiqaText}}");
    lines.push(
      hasBadges
        ? "  {\\contentslabel[\\wathiqaTocSubBadge{\\thecontentslabel}]{2.6em}}"
        : "  {\\contentslabel{2.6em}}",
    );
    lines.push("  {\\hspace*{-2.6em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{subsubsection}[6.8em]");
    lines.push("  {\\addvspace{0.15em}\\footnotesize\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{3.2em}}");
    lines.push("  {\\hspace*{-3.2em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{paragraph}[8.6em]");
    lines.push("  {\\addvspace{0.1em}\\footnotesize\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{3.8em}}");
    lines.push("  {\\hspace*{-3.8em}}");
    lines.push(`  {${minorLeader}}`);

    lines.push("\\titlecontents{subparagraph}[10.2em]");
    lines.push("  {\\addvspace{0.08em}\\footnotesize\\itshape\\color{WathiqaMuted}}");
    lines.push("  {\\contentslabel{4.4em}}");
    lines.push("  {\\hspace*{-4.4em}}");
    lines.push(`  {${minorLeader}}`);
  }

  // En-tête de la Table des matières & encadrement optionnel tcolorbox
  if (opts.framed) {
    lines.push("\\makeatletter");
    lines.push("\\renewcommand{\\tableofcontents}{%");
    lines.push("  \\@mkboth{\\MakeUppercase\\contentsname}{\\MakeUppercase\\contentsname}%");
    lines.push(
      "  \\begin{tcolorbox}[breakable, colback=WathiqaSurface, colframe=WathiqaTocPrimary, colbacktitle=WathiqaTocPrimary, coltitle=white, fonttitle=\\sffamily\\bfseries\\large, title={\\contentsname}, arc=3pt, boxrule=0.8pt, left=10pt, right=10pt, top=8pt, bottom=8pt]%",
    );
    lines.push("  \\@starttoc{toc}%");
    lines.push("  \\end{tcolorbox}%");
    lines.push("}");
    lines.push("\\makeatother");
  } else if (opts.headerStyle === "banner") {
    const alignOpt = ctx.langs.main === "arabic" ? "right" : "left";
    lines.push("\\makeatletter");
    lines.push("\\renewcommand{\\tableofcontents}{%");
    lines.push("  \\@mkboth{\\MakeUppercase\\contentsname}{\\MakeUppercase\\contentsname}%");
    lines.push("  \\par\\medskip\\noindent%");
    lines.push(
      `  \\begin{tikzpicture}\\node[fill=WathiqaTocPrimary, draw=WathiqaTocAccent, line width=0.8pt, text=white, rounded corners=3pt, inner xsep=10pt, inner ysep=6pt, font=\\sffamily\\bfseries\\large, text width=\\dimexpr\\linewidth-22pt\\relax, align=${alignOpt}] {\\contentsname};\\end{tikzpicture}%`,
    );
    lines.push("  \\par\\vspace{0.8em}%");
    lines.push("  \\@starttoc{toc}%");
    lines.push("  \\par\\medskip%");
    lines.push("}");
    lines.push("\\makeatother");
  } else if (opts.headerStyle === "rule") {
    lines.push("\\makeatletter");
    lines.push("\\renewcommand{\\tableofcontents}{%");
    lines.push("  \\@mkboth{\\MakeUppercase\\contentsname}{\\MakeUppercase\\contentsname}%");
    lines.push("  \\par\\medskip\\noindent{\\Large\\bfseries\\color{WathiqaTocPrimary}\\contentsname}\\par\\vspace{3pt}%");
    lines.push("  {\\noindent\\color{WathiqaTocAccent}\\rule{\\linewidth}{1.2pt}}\\par\\vspace{0.8em}%");
    lines.push("  \\@starttoc{toc}%");
    lines.push("  \\par\\medskip%");
    lines.push("}");
    lines.push("\\makeatother");
  }

  lines.push("");
}

export const tocExtensionHook: ThemeExtensionHook = {
  id: "toc",
  slot: "after-blocks",
  emit: emitTocSection,
};