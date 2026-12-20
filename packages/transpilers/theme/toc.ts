import {
  ALL_HEADING_DECORATION_LEVELS,
  HEADING_FONT_LATEX_ORIGINAL,
  isActiveHeadingDecoration,
  VALID_HEADING_BOX_STYLES,
  VALID_HEADING_LINE_STYLES,
} from "./headingDecorations.ts";
import {
  estimateTikzWidthCm,
} from "../tikz/tikzDecorations.ts";
import {
  parseWfigJson,
  transpileTikzToLatex,
  type TikzNodeShape,
  type WathiqaFigureSpec,
} from "../tikz/transpileTikz.ts";
import {
  clampNumber,
  formatNum,
  normalizeHexColor,
  normalizeOptionalHexColor,
} from "./typography.ts";
import type {
  CustomTikzTocLevelsMap,
  HeadingAlign,
  HeadingBoxStyle,
  HeadingLevelId,
  HeadingLineStyle,
  ThemeDocumentKind,
  ThemeExtensionHook,
  ThemePaletteConfig,
  ThemeTocConfig,
  ThemeTranspileContext,
  TocBadgeShape,
  TocFontSizeToken,
  TocHeaderDecorationSpec,
  TocHeaderStyle,
  TocLeaderStyle,
  TocLevelDecorationSpec,
  TocLevelsDecorationMap,
  TocPresetId,
  WathiqaThemeConfig,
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
  "hexagon",
  "ribbon",
];

export const VALID_TOC_LEADER_STYLES: readonly TocLeaderStyle[] = [
  "dots",
  "line",
  "dashed",
  "none",
];

export const VALID_TOC_FONT_SIZES: readonly TocFontSizeToken[] = [
  "large",
  "normalsize",
  "small",
  "footnotesize",
  "scriptsize",
];

const VALID_TOC_ALIGNS: readonly HeadingAlign[] = ["left", "center", "right"];

const TOC_LEVEL_MACRO_SUFFIX: Record<HeadingLevelId, string> = {
  part: "Part",
  chapter: "Chapter",
  section: "Section",
  subsection: "Subsection",
  subsubsection: "Subsubsection",
  paragraph: "Paragraph",
  subparagraph: "Subparagraph",
};

const TOC_LEVEL_DEPTH_THRESHOLD: Record<
  HeadingLevelId,
  { article: number; report: number }
> = {
  part: { article: -1, report: -2 },
  chapter: { article: -1, report: -1 },
  section: { article: 0, report: 0 },
  subsection: { article: 1, report: 1 },
  subsubsection: { article: 2, report: 2 },
  paragraph: { article: 3, report: 3 },
  subparagraph: { article: 4, report: 4 },
};

export interface TocHeaderStarter {
  id: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  spec: Omit<TocHeaderDecorationSpec, "accentColor" | "secondaryColor" | "textColor">;
}

export const TOC_HEADER_STARTERS: readonly TocHeaderStarter[] = [
  {
    id: "hdr-banner",
    labelFr: "Bannière pleine",
    labelEn: "Solid Banner",
    labelAr: "لافتة ممتلئة",
    spec: {
      enabled: true,
      boxStyle: "solid-banner",
      lineStyle: "none",
      cornerRadiusMm: 2.5,
      dropShadow: false,
      align: "left",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    },
  },
  {
    id: "hdr-gradient",
    labelFr: "Dégradé + Ombre",
    labelEn: "Gradient + Shadow",
    labelAr: "متدرج + ظل",
    spec: {
      enabled: true,
      boxStyle: "gradient",
      lineStyle: "none",
      cornerRadiusMm: 3,
      dropShadow: true,
      align: "left",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    },
  },
  {
    id: "hdr-soft-accent",
    labelFr: "Bandeau + Accent",
    labelEn: "Soft Band + Accent",
    labelAr: "شريط ناعم + خط",
    spec: {
      enabled: true,
      boxStyle: "soft-band",
      lineStyle: "accent-line",
      cornerRadiusMm: 2,
      dropShadow: false,
      align: "left",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    },
  },
  {
    id: "hdr-double-rule",
    labelFr: "Centré + Double filet",
    labelEn: "Centered + Double Rule",
    labelAr: "متوسط + خط مزدوج",
    spec: {
      enabled: true,
      boxStyle: "none",
      lineStyle: "double-rule",
      cornerRadiusMm: 0,
      dropShadow: false,
      align: "center",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    },
  },
  {
    id: "hdr-framed",
    labelFr: "Cadre académique",
    labelEn: "Academic Frame",
    labelAr: "إطار أكاديمي",
    spec: {
      enabled: true,
      boxStyle: "framed",
      lineStyle: "left-bar",
      cornerRadiusMm: 2,
      dropShadow: false,
      align: "left",
      fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    },
  },
];

export interface TocLevelStarter {
  id: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  spec: Pick<
    TocLevelDecorationSpec,
    "badgeShape" | "pageBadgeShape" | "leaderStyle" | "bold" | "italic"
  >;
}

export const TOC_LEVEL_STARTERS: readonly TocLevelStarter[] = [
  {
    id: "lvl-rounded-dots",
    labelFr: "Badge arrondi + Points",
    labelEn: "Rounded + Dots",
    labelAr: "شارة دائرية + نقاط",
    spec: {
      badgeShape: "rounded",
      pageBadgeShape: "none",
      leaderStyle: "dots",
      bold: true,
      italic: false,
    },
  },
  {
    id: "lvl-circle-pill",
    labelFr: "Cercle + Page pilule",
    labelEn: "Circle + Page Pill",
    labelAr: "دائرة + صفحة كبسولة",
    spec: {
      badgeShape: "circle",
      pageBadgeShape: "pill",
      leaderStyle: "dots",
      bold: true,
      italic: false,
    },
  },
  {
    id: "lvl-ribbon-line",
    labelFr: "Ruban + Ligne fine",
    labelEn: "Ribbon + Fine Line",
    labelAr: "شريط + خط متصل",
    spec: {
      badgeShape: "ribbon",
      pageBadgeShape: "rounded",
      leaderStyle: "line",
      bold: true,
      italic: false,
    },
  },
  {
    id: "lvl-hex-dashed",
    labelFr: "Hexagone + Tirets",
    labelEn: "Hexagon + Dashed",
    labelAr: "سداسي + خط متقطع",
    spec: {
      badgeShape: "hexagon",
      pageBadgeShape: "circle",
      leaderStyle: "dashed",
      bold: true,
      italic: false,
    },
  },
  {
    id: "lvl-minimal-clean",
    labelFr: "Épuré sans badge",
    labelEn: "Clean Minimal",
    labelAr: "بسيط بدون شارة",
    spec: {
      badgeShape: "none",
      pageBadgeShape: "none",
      leaderStyle: "dots",
      bold: false,
      italic: false,
    },
  },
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

function sanitizeTocFontFamily(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    trimmed === HEADING_FONT_LATEX_ORIGINAL ||
    trimmed === "serif" ||
    trimmed === "sans" ||
    trimmed === "mono"
  ) {
    return trimmed;
  }
  return undefined;
}

function resolveTocFontCmd(fontFamily: string | undefined): string {
  const raw = fontFamily?.trim() ?? "";
  if (raw === "sans") return "\\sffamily";
  if (raw === "mono") return "\\ttfamily";
  if (raw === "serif") return "\\rmfamily";
  return "\\normalfont\\rmfamily";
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

export function defaultTocHeaderDecoration(
  palette?: ThemePaletteConfig,
): TocHeaderDecorationSpec {
  const primary = palette?.primary ?? "#1E3A8A";
  const accent = palette?.accent ?? "#2563EB";
  return {
    enabled: false,
    boxStyle: "soft-band",
    lineStyle: "accent-line",
    accentColor: primary,
    secondaryColor: accent,
    textColor: primary,
    dropShadow: false,
    cornerRadiusMm: 2.5,
    align: "left",
    fontFamily: HEADING_FONT_LATEX_ORIGINAL,
  };
}

export function defaultTocLevelDecoration(
  level: HeadingLevelId,
  palette?: ThemePaletteConfig,
  documentKind?: ThemeDocumentKind,
): TocLevelDecorationSpec {
  const primary = palette?.primary ?? "#1E3A8A";
  const accent = palette?.accent ?? "#2563EB";
  const text = palette?.text ?? "#0F172A";
  const muted = palette?.muted ?? "#475569";
  const supportsChapters = documentKind === "report" || documentKind === "book";

  const defaultsByLevel: Record<
    HeadingLevelId,
    {
      indentEm: number;
      spaceBeforeEm: number;
      fontSize: TocFontSizeToken;
      bold: boolean;
      italic: boolean;
      major: boolean;
      mutedText: boolean;
    }
  > = {
    part: {
      indentEm: 0,
      spaceBeforeEm: 1.1,
      fontSize: "large",
      bold: true,
      italic: false,
      major: true,
      mutedText: false,
    },
    chapter: {
      indentEm: 2.4,
      spaceBeforeEm: 0.85,
      fontSize: "normalsize",
      bold: true,
      italic: false,
      major: true,
      mutedText: false,
    },
    section: {
      indentEm: supportsChapters ? 4.4 : 2.4,
      spaceBeforeEm: supportsChapters ? 0.35 : 0.6,
      fontSize: "normalsize",
      bold: true,
      italic: false,
      major: !supportsChapters,
      mutedText: false,
    },
    subsection: {
      indentEm: supportsChapters ? 6.4 : 4.6,
      spaceBeforeEm: supportsChapters ? 0.2 : 0.25,
      fontSize: "small",
      bold: false,
      italic: false,
      major: false,
      mutedText: false,
    },
    subsubsection: {
      indentEm: supportsChapters ? 8.2 : 6.8,
      spaceBeforeEm: supportsChapters ? 0.12 : 0.15,
      fontSize: "footnotesize",
      bold: false,
      italic: false,
      major: false,
      mutedText: true,
    },
    paragraph: {
      indentEm: supportsChapters ? 9.8 : 8.6,
      spaceBeforeEm: 0.1,
      fontSize: "footnotesize",
      bold: false,
      italic: false,
      major: false,
      mutedText: true,
    },
    subparagraph: {
      indentEm: supportsChapters ? 11.2 : 10.2,
      spaceBeforeEm: 0.08,
      fontSize: "footnotesize",
      bold: false,
      italic: true,
      major: false,
      mutedText: true,
    },
  };

  const d = defaultsByLevel[level];
  return {
    enabled: false,
    badgeShape: d.major ? "rounded" : "none",
    pageBadgeShape: "none",
    leaderStyle: "dots",
    accentColor: primary,
    secondaryColor: accent,
    textColor: d.major ? primary : d.mutedText ? muted : text,
    numTextColor: "#FFFFFF",
    bold: d.bold,
    italic: d.italic,
    fontSize: d.fontSize,
    fontFamily: HEADING_FONT_LATEX_ORIGINAL,
    indentEm: d.indentEm,
    spaceBeforeEm: d.spaceBeforeEm,
  };
}

export function isActiveTocHeaderDecoration(
  spec: TocHeaderDecorationSpec | undefined | null,
): spec is TocHeaderDecorationSpec {
  return Boolean(spec && spec.enabled);
}

export function isActiveTocLevelDecoration(
  spec: TocLevelDecorationSpec | undefined | null,
): spec is TocLevelDecorationSpec {
  return Boolean(spec && spec.enabled);
}

export function hasAdvancedTocCustomization(
  toc: ThemeTocConfig | undefined | null,
): boolean {
  if (!toc) return false;
  if (isActiveTocHeaderDecoration(toc.headerDecoration)) return true;
  if (toc.customTikzHeader && toc.customTikzHeader.nodes.length > 0) return true;
  if (toc.applyToListOfFigures || toc.applyToListOfTables) return true;
  if (toc.badgeShape === "hexagon" || toc.badgeShape === "ribbon") return true;
  if (toc.pageBadgeShape === "hexagon" || toc.pageBadgeShape === "ribbon") return true;
  if (toc.leaderStyle === "dashed") return true;
  if (toc.levels) {
    for (const lvl of ALL_HEADING_DECORATION_LEVELS) {
      if (isActiveTocLevelDecoration(toc.levels[lvl])) return true;
    }
  }
  if (toc.customTikzLevels) {
    for (const lvl of ALL_HEADING_DECORATION_LEVELS) {
      if (toc.customTikzLevels[lvl] && toc.customTikzLevels[lvl]!.nodes.length > 0) {
        return true;
      }
    }
  }
  return false;
}

function parseTocHeaderDecoration(
  raw: unknown,
): TocHeaderDecorationSpec | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const enabled = Boolean(raw.enabled);
  const boxStyle: HeadingBoxStyle =
    typeof raw.boxStyle === "string" &&
    (VALID_HEADING_BOX_STYLES as readonly string[]).includes(raw.boxStyle)
      ? (raw.boxStyle as HeadingBoxStyle)
      : "none";
  const lineStyle: HeadingLineStyle =
    typeof raw.lineStyle === "string" &&
    (VALID_HEADING_LINE_STYLES as readonly string[]).includes(raw.lineStyle)
      ? (raw.lineStyle as HeadingLineStyle)
      : "none";
  const align: HeadingAlign =
    typeof raw.align === "string" &&
    (VALID_TOC_ALIGNS as readonly string[]).includes(raw.align)
      ? (raw.align as HeadingAlign)
      : "left";

  const out: TocHeaderDecorationSpec = {
    enabled,
    boxStyle,
    lineStyle,
    align,
    dropShadow: Boolean(raw.dropShadow),
    cornerRadiusMm: clampNumber(Number(raw.cornerRadiusMm ?? 2.5), 0, 8, 2.5, 1),
  };

  const accentColor = normalizeOptionalHexColor(raw.accentColor);
  if (accentColor) out.accentColor = accentColor;
  const secondaryColor = normalizeOptionalHexColor(raw.secondaryColor);
  if (secondaryColor) out.secondaryColor = secondaryColor;
  const textColor = normalizeOptionalHexColor(raw.textColor);
  if (textColor) out.textColor = textColor;
  const fontFamily = sanitizeTocFontFamily(raw.fontFamily);
  if (fontFamily) out.fontFamily = fontFamily;

  return out;
}

function parseTocLevelDecoration(
  raw: unknown,
): TocLevelDecorationSpec | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const enabled = Boolean(raw.enabled);
  const badgeShape: TocBadgeShape =
    typeof raw.badgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(raw.badgeShape)
      ? (raw.badgeShape as TocBadgeShape)
      : "none";
  const pageBadgeShape: TocBadgeShape =
    typeof raw.pageBadgeShape === "string" &&
    (VALID_TOC_BADGE_SHAPES as readonly string[]).includes(raw.pageBadgeShape)
      ? (raw.pageBadgeShape as TocBadgeShape)
      : "none";
  const leaderStyle: TocLeaderStyle =
    typeof raw.leaderStyle === "string" &&
    (VALID_TOC_LEADER_STYLES as readonly string[]).includes(raw.leaderStyle)
      ? (raw.leaderStyle as TocLeaderStyle)
      : "dots";

  const out: TocLevelDecorationSpec = {
    enabled,
    badgeShape,
    pageBadgeShape,
    leaderStyle,
  };

  const accentColor = normalizeOptionalHexColor(raw.accentColor);
  if (accentColor) out.accentColor = accentColor;
  const secondaryColor = normalizeOptionalHexColor(raw.secondaryColor);
  if (secondaryColor) out.secondaryColor = secondaryColor;
  const textColor = normalizeOptionalHexColor(raw.textColor);
  if (textColor) out.textColor = textColor;
  const numTextColor = normalizeOptionalHexColor(raw.numTextColor);
  if (numTextColor) out.numTextColor = numTextColor;
  if (typeof raw.bold === "boolean") out.bold = raw.bold;
  if (typeof raw.italic === "boolean") out.italic = raw.italic;
  if (
    typeof raw.fontSize === "string" &&
    (VALID_TOC_FONT_SIZES as readonly string[]).includes(raw.fontSize)
  ) {
    out.fontSize = raw.fontSize as TocFontSizeToken;
  }
  const fontFamily = sanitizeTocFontFamily(raw.fontFamily);
  if (fontFamily) out.fontFamily = fontFamily;
  if (typeof raw.indentEm === "number" && Number.isFinite(raw.indentEm)) {
    out.indentEm = clampNumber(raw.indentEm, 0, 14, 0, 2);
  }
  if (typeof raw.spaceBeforeEm === "number" && Number.isFinite(raw.spaceBeforeEm)) {
    out.spaceBeforeEm = clampNumber(raw.spaceBeforeEm, 0, 3, 0.25, 2);
  }

  return out;
}

function parseOptionalWfig(raw: unknown): WathiqaFigureSpec | undefined {
  if (!isPlainRecord(raw)) return undefined;
  try {
    const parsed = parseWfigJson(JSON.stringify(raw));
    return parsed.nodes.length > 0 ? parsed : undefined;
  } catch {
    return undefined;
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

  const headerDeco = parseTocHeaderDecoration(raw.headerDecoration);
  if (headerDeco) {
    out.headerDecoration = headerDeco;
  }

  if (isPlainRecord(raw.levels)) {
    const parsedLevels: TocLevelsDecorationMap = {};
    for (const lvl of ALL_HEADING_DECORATION_LEVELS) {
      const parsedLvl = parseTocLevelDecoration(raw.levels[lvl]);
      if (parsedLvl) {
        parsedLevels[lvl] = parsedLvl;
      }
    }
    if (Object.keys(parsedLevels).length > 0) {
      out.levels = parsedLevels;
    }
  }

  const parsedCustomHeader = parseOptionalWfig(raw.customTikzHeader);
  if (parsedCustomHeader) {
    out.customTikzHeader = parsedCustomHeader;
  }

  if (isPlainRecord(raw.customTikzLevels)) {
    const parsedCustomLevels: CustomTikzTocLevelsMap = {};
    for (const lvl of ALL_HEADING_DECORATION_LEVELS) {
      const parsedFig = parseOptionalWfig(raw.customTikzLevels[lvl]);
      if (parsedFig) {
        parsedCustomLevels[lvl] = parsedFig;
      }
    }
    if (Object.keys(parsedCustomLevels).length > 0) {
      out.customTikzLevels = parsedCustomLevels;
    }
  }

  if (typeof raw.applyToListOfFigures === "boolean") {
    out.applyToListOfFigures = raw.applyToListOfFigures;
  }
  if (typeof raw.applyToListOfTables === "boolean") {
    out.applyToListOfTables = raw.applyToListOfTables;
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

/**
 * Synchronise automatiquement le style des titres (`part` -> `subparagraph`)
 * vers la Table des matières (couleurs, formes de badges, polices, en-tête).
 */
export function copyHeadingDecorationsToToc(
  config: WathiqaThemeConfig,
): ThemeTocConfig {
  const prevToc = config.toc ?? {};
  const nextLevels: TocLevelsDecorationMap = { ...(prevToc.levels ?? {}) };
  const supportsChapters =
    config.documentKind === "report" || config.documentKind === "book";

  const headingColorOverrideByLevel: Record<
    HeadingLevelId,
    string | undefined
  > = {
    part: config.colorOverrides?.partHeading,
    chapter: config.colorOverrides?.chapterHeading,
    section: config.colorOverrides?.sectionHeading,
    subsection: config.colorOverrides?.subsectionHeading,
    subsubsection: config.colorOverrides?.subsubsectionHeading,
    paragraph: config.colorOverrides?.paragraphHeading,
    subparagraph: config.colorOverrides?.subparagraphHeading,
  };

  for (const level of ALL_HEADING_DECORATION_LEVELS) {
    const base = defaultTocLevelDecoration(
      level,
      config.palette,
      config.documentKind,
    );
    const hDeco = config.headingDecorations?.[level];
    const hGran = config.headingsGranular?.levels?.[level];
    const hColor = headingColorOverrideByLevel[level];

    if (isActiveHeadingDecoration(hDeco)) {
      const mappedBadge: TocBadgeShape =
        hDeco.numShape === "giant" ? "rounded" : hDeco.numShape;
      const accent = hDeco.accentColor ?? config.palette.primary;
      const secondary = hDeco.secondaryColor ?? config.palette.accent;
      const isDarkBox =
        hDeco.boxStyle === "solid-banner" || hDeco.boxStyle === "gradient";
      const rawText = hDeco.textColor ?? accent;
      // Évite du texte blanc illisible sur fond blanc de la TDM
      const safeTextColor =
        isDarkBox && rawText.toUpperCase() === "#FFFFFF" ? accent : rawText;
      const fontFamily = sanitizeTocFontFamily(hDeco.fontFamily) ?? HEADING_FONT_LATEX_ORIGINAL;

      nextLevels[level] = {
        ...base,
        enabled: true,
        badgeShape: mappedBadge,
        pageBadgeShape:
          level === "part" ||
          level === "chapter" ||
          (!supportsChapters && level === "section")
            ? mappedBadge === "hexagon" || mappedBadge === "ribbon"
              ? "rounded"
              : mappedBadge
            : "none",
        leaderStyle: prevToc.leaderStyle ?? base.leaderStyle,
        accentColor: accent,
        secondaryColor: secondary,
        textColor: safeTextColor,
        numTextColor: hDeco.numTextColor ?? "#FFFFFF",
        fontFamily,
      };
    } else if (hColor || hGran) {
      const fontFamily =
        hGran?.fontRole === "sans"
          ? "sans"
          : hGran?.fontRole === "serif"
            ? "serif"
            : HEADING_FONT_LATEX_ORIGINAL;
      nextLevels[level] = {
        ...base,
        enabled: true,
        accentColor: hColor ?? base.accentColor,
        textColor: hColor ?? base.textColor,
        bold: hGran?.bold ?? base.bold,
        italic: hGran?.italic ?? base.italic,
        fontFamily,
      };
    }
  }

  // En-tête TDM hérité du plus haut titre décoré (chapter > section > part)
  const headerSourceOrder: HeadingLevelId[] = supportsChapters
    ? ["chapter", "section", "part"]
    : ["section", "part", "chapter"];
  const sourceHeading = headerSourceOrder
    .map((lvl) => config.headingDecorations?.[lvl])
    .find((spec) => isActiveHeadingDecoration(spec));

  const nextHeaderDecoration: TocHeaderDecorationSpec = sourceHeading
    ? {
        enabled: true,
        boxStyle: sourceHeading.boxStyle,
        lineStyle: sourceHeading.lineStyle,
        accentColor: sourceHeading.accentColor ?? config.palette.primary,
        secondaryColor: sourceHeading.secondaryColor ?? config.palette.accent,
        textColor: sourceHeading.textColor ?? config.palette.primary,
        dropShadow: Boolean(sourceHeading.dropShadow),
        cornerRadiusMm: sourceHeading.cornerRadiusMm ?? 2.5,
        align: sourceHeading.align ?? "left",
        fontFamily:
          sanitizeTocFontFamily(sourceHeading.fontFamily) ??
          HEADING_FONT_LATEX_ORIGINAL,
      }
    : {
        ...defaultTocHeaderDecoration(config.palette),
        enabled: true,
      };

  return {
    ...prevToc,
    enabled: true,
    primaryColor: sourceHeading?.accentColor ?? config.palette.primary,
    accentColor: sourceHeading?.secondaryColor ?? config.palette.accent,
    headerDecoration: nextHeaderDecoration,
    levels: nextLevels,
  };
}

/**
 * Passerelle Atelier TikZ pour l'en-tête de la Table des matières (`{TITRE}`).
 */
export function tocHeaderDecorationToTikzFigure(
  spec: TocHeaderDecorationSpec,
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
  const radiusMm = clampNumber(spec.cornerRadiusMm ?? 2.5, 0, 8, 2.5, 1);
  const fontFam =
    spec.fontFamily === "sans"
      ? "sans"
      : spec.fontFamily === "mono"
        ? "mono"
        : "serif";

  const nodes: WathiqaFigureSpec["nodes"] = [];

  if (spec.boxStyle !== "none") {
    const isSoft = spec.boxStyle === "soft-band" || spec.boxStyle === "tab";
    const fill =
      spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient"
        ? accent
        : spec.boxStyle === "framed"
          ? "#F8FAFC"
          : "#EFF6FF";
    nodes.push({
      id: "toc_hdr_bg",
      shape: "rounded",
      xCm: 7.2,
      yCm: 0,
      widthCm: 14.4,
      heightCm: 1.35,
      label: "{TITRE}",
      fillColor: fill,
      ...(spec.boxStyle === "gradient"
        ? { fillColor2: secondary, gradientAngle: "horizontal" as const }
        : {}),
      strokeColor:
        spec.boxStyle === "framed" || spec.boxStyle === "tab" ? accent : "none",
      textColor,
      strokeWidthPt: spec.boxStyle === "framed" ? 1.1 : isSoft ? 0.6 : 0,
      cornerRadiusMm: radiusMm,
      dropShadow: Boolean(spec.dropShadow),
      fontBold: true,
      fontSize: "Large",
      fontFamily: fontFam,
      textAlign: spec.align ?? "left",
    });
  } else {
    nodes.push({
      id: "toc_hdr_title",
      shape: "text",
      xCm: 7.2,
      yCm: 0,
      widthCm: 14.0,
      heightCm: 0.95,
      label: "{TITRE}",
      fillColor: "none",
      strokeColor: "none",
      textColor,
      fontBold: true,
      fontSize: "Large",
      fontFamily: fontFam,
      textAlign: spec.align ?? "left",
    });
  }

  if (spec.lineStyle === "left-bar") {
    nodes.push({
      id: "toc_hdr_bar",
      shape: "rectangle",
      xCm: 0.12,
      yCm: 0,
      widthCm: 0.18,
      heightCm: 1.3,
      label: "",
      fillColor: secondary,
      strokeColor: "none",
      cornerRadiusMm: 0.5,
    });
  } else if (spec.lineStyle !== "none") {
    nodes.push({
      id: "toc_hdr_rule",
      shape: "line",
      xCm: 7.2,
      yCm: -0.78,
      widthCm: 14.4,
      heightCm: 0.12,
      label: "",
      strokeColor: secondary,
      strokeWidthPt: spec.lineStyle === "accent-line" ? 1.8 : 1.1,
    });
    if (spec.lineStyle === "double-rule") {
      nodes.push({
        id: "toc_hdr_rule2",
        shape: "line",
        xCm: 7.2,
        yCm: -0.92,
        widthCm: 14.4,
        heightCm: 0.08,
        label: "",
        strokeColor: secondary,
        strokeWidthPt: 0.5,
      });
    }
  }

  return {
    schemaVersion: 1,
    id: "toc_header_deco",
    title: "En-tête Table des matières",
    scale: 1,
    gridStepCm: 0.5,
    nodes,
    edges: [],
    groups: [],
  };
}

/**
 * Passerelle Atelier TikZ pour un niveau de ligne TDM (`{NUM}`, `{TITRE}`, `{PAGE}`).
 */
export function tocLevelDecorationToTikzFigure(
  level: HeadingLevelId,
  spec: TocLevelDecorationSpec,
  palette?: ThemePaletteConfig,
): WathiqaFigureSpec {
  const accent = `#${normalizeHexColor(spec.accentColor ?? palette?.primary ?? "#1E3A8A", "1E3A8A")}`;
  const secondary = `#${normalizeHexColor(spec.secondaryColor ?? palette?.accent ?? "#2563EB", "2563EB")}`;
  const textColor = `#${normalizeHexColor(spec.textColor ?? palette?.text ?? "#0F172A", "0F172A")}`;
  const numFg = `#${normalizeHexColor(spec.numTextColor ?? "#FFFFFF", "FFFFFF")}`;
  const fontFam =
    spec.fontFamily === "sans"
      ? "sans"
      : spec.fontFamily === "mono"
        ? "mono"
        : "serif";

  const shapeMap: Record<Exclude<TocBadgeShape, "none">, TikzNodeShape> = {
    circle: "circle",
    square: "rectangle",
    rounded: "rounded",
    pill: "rounded",
    hexagon: "hexagon",
    ribbon: "ribbon",
  };

  const nodes: WathiqaFigureSpec["nodes"] = [];

  if (spec.badgeShape !== "none") {
    const tikzShape = shapeMap[spec.badgeShape];
    nodes.push({
      id: "toc_num",
      shape: tikzShape,
      xCm: 0.75,
      yCm: 0,
      widthCm: spec.badgeShape === "circle" || spec.badgeShape === "hexagon" ? 0.85 : 1.15,
      heightCm: 0.75,
      label: "{NUM}",
      fillColor: accent,
      strokeColor: accent,
      textColor: numFg,
      strokeWidthPt: 0.8,
      cornerRadiusMm:
        spec.badgeShape === "pill" ? 4.5 : spec.badgeShape === "square" ? 0 : 1.8,
      fontBold: true,
      fontSize: "small",
      fontFamily: fontFam,
      textAlign: "center",
    });
  } else {
    nodes.push({
      id: "toc_num",
      shape: "text",
      xCm: 0.65,
      yCm: 0,
      widthCm: 1.0,
      heightCm: 0.65,
      label: "{NUM}",
      fillColor: "none",
      strokeColor: "none",
      textColor: accent,
      fontBold: Boolean(spec.bold),
      fontSize: "normalsize",
      fontFamily: fontFam,
      textAlign: "left",
    });
  }

  nodes.push({
    id: "toc_title",
    shape: "text",
    xCm: 6.7,
    yCm: 0,
    widthCm: 10.2,
    heightCm: 0.72,
    label: "{TITRE}",
    fillColor: "none",
    strokeColor: "none",
    textColor,
    fontBold: Boolean(spec.bold),
    fontItalic: Boolean(spec.italic),
    fontSize: "normalsize",
    fontFamily: fontFam,
    textAlign: "left",
  });

  if (spec.leaderStyle !== "none") {
    nodes.push({
      id: "toc_leader",
      shape: "line",
      xCm: 7.2,
      yCm: -0.45,
      widthCm: 14.2,
      heightCm: 0.08,
      label: "",
      strokeColor: secondary,
      strokeWidthPt: spec.leaderStyle === "line" ? 0.7 : 0.6,
      strokeStyle:
        spec.leaderStyle === "dots"
          ? "dotted"
          : spec.leaderStyle === "dashed"
            ? "dashed"
            : "solid",
    });
  }

  if (spec.pageBadgeShape !== "none") {
    const pShape = shapeMap[spec.pageBadgeShape];
    nodes.push({
      id: "toc_page",
      shape: pShape,
      xCm: 13.7,
      yCm: 0,
      widthCm: spec.pageBadgeShape === "circle" || spec.pageBadgeShape === "hexagon" ? 0.8 : 1.0,
      heightCm: 0.7,
      label: "{PAGE}",
      fillColor: accent,
      strokeColor: accent,
      textColor: numFg,
      strokeWidthPt: 0.7,
      cornerRadiusMm:
        spec.pageBadgeShape === "pill" ? 4.5 : spec.pageBadgeShape === "square" ? 0 : 1.8,
      fontBold: true,
      fontSize: "small",
      fontFamily: fontFam,
      textAlign: "center",
    });
  } else {
    nodes.push({
      id: "toc_page",
      shape: "text",
      xCm: 13.7,
      yCm: 0,
      widthCm: 1.0,
      heightCm: 0.65,
      label: "{PAGE}",
      fillColor: "none",
      strokeColor: "none",
      textColor: accent,
      fontBold: Boolean(spec.bold),
      fontSize: "normalsize",
      fontFamily: fontFam,
      textAlign: "right",
    });
  }

  return {
    schemaVersion: 1,
    id: `toc_level_${level}`,
    title: `Ligne TDM \\${level}{}`,
    scale: 1,
    gridStepCm: 0.5,
    nodes,
    edges: [],
    groups: [],
  };
}

function buildTocBadgeShapeOpts(
  shape: TocBadgeShape,
  libs?: Set<string>,
): string[] {
  switch (shape) {
    case "circle":
      return ["circle", "inner sep=1.4pt", "minimum size=1.45em"];
    case "square":
      return [
        "rectangle",
        "rounded corners=0pt",
        "inner xsep=3.2pt",
        "inner ysep=1.8pt",
        "minimum width=1.45em",
      ];
    case "pill":
      return [
        "rectangle",
        "rounded corners=6pt",
        "inner xsep=4.8pt",
        "inner ysep=1.6pt",
        "minimum width=1.5em",
      ];
    case "hexagon":
      libs?.add("shapes.geometric");
      return [
        "regular polygon",
        "regular polygon sides=6",
        "inner sep=1.1pt",
        "minimum size=1.55em",
      ];
    case "ribbon":
      libs?.add("shapes.symbols");
      return [
        "signal",
        "signal to=east",
        "signal pointer angle=120",
        "inner xsep=4.2pt",
        "inner ysep=1.7pt",
        "minimum width=1.6em",
      ];
    case "rounded":
    default:
      return [
        "rectangle",
        "rounded corners=2.5pt",
        "inner xsep=3.4pt",
        "inner ysep=1.7pt",
        "minimum width=1.45em",
      ];
  }
}

function buildLeaderExpr(
  leaderStyle: TocLeaderStyle,
  boldPage: boolean,
  hasPageBadge: boolean,
  leaderColor = "WathiqaBorder",
): string {
  const pageExpr = hasPageBadge
    ? boldPage
      ? "\\wathiqaTocPageBadge{\\thecontentspage}"
      : "\\wathiqaTocSubPageBadge{\\thecontentspage}"
    : boldPage
      ? "{\\bfseries\\color{WathiqaTocPrimary}\\contentspage}"
      : "{\\color{WathiqaMuted}\\contentspage}";
  return buildLeaderExprWithPage(leaderStyle, leaderColor, pageExpr);
}

function buildLeaderExprWithPage(
  leaderStyle: TocLeaderStyle,
  leaderColor: string,
  pageExpr: string,
): string {
  if (leaderStyle === "none") {
    return `\\hfill ${pageExpr}`;
  }
  if (leaderStyle === "line") {
    return `\\hspace{0.45em}\\titlerule*[0.25pc]{\\color{${leaderColor}}\\rule[0.35ex]{0.25pc}{0.45pt}}\\hspace{0.45em}${pageExpr}`;
  }
  if (leaderStyle === "dashed") {
    return `\\hspace{0.45em}\\titlerule*[0.55pc]{\\color{${leaderColor}}\\rule[0.35ex]{0.28pc}{0.5pt}}\\hspace{0.45em}${pageExpr}`;
  }
  return `\\hspace{0.35em}\\titlerule*[0.5pc]{\\color{${leaderColor}}.}\\hspace{0.35em}${pageExpr}`;
}

function emitLegacyTocSection(
  ctx: ThemeTranspileContext,
  opts: ResolvedTocOptions,
  lines: string[],
): void {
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

function emitModularTocHeaderMacro(
  spec: TocHeaderDecorationSpec,
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const isDarkBox =
    spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient";
  const accentHex = ctx.config.printMonochrome
    ? ctx.colors.primaryHex
    : normalizeHexColor(spec.accentColor ?? ctx.colors.primaryHex, ctx.colors.primaryHex);
  const secHex = ctx.config.printMonochrome
    ? ctx.colors.accentHex
    : normalizeHexColor(spec.secondaryColor ?? ctx.colors.accentHex, ctx.colors.accentHex);
  const defaultTextHex = isDarkBox ? "FFFFFF" : accentHex;
  const textHex = ctx.config.printMonochrome
    ? defaultTextHex
    : normalizeHexColor(spec.textColor ?? defaultTextHex, defaultTextHex);

  lines.push(`\\definecolor{WathiqaTocHdrAccent}{HTML}{${accentHex}}`);
  lines.push(`\\definecolor{WathiqaTocHdrSec}{HTML}{${secHex}}`);
  lines.push(`\\definecolor{WathiqaTocHdrText}{HTML}{${textHex}}`);

  const fontCmd = resolveTocFontCmd(spec.fontFamily);
  const align: HeadingAlign =
    spec.align ?? (ctx.langs.main === "arabic" ? "right" : "left");
  const alignCmd =
    align === "center"
      ? "\\centering"
      : align === "right"
        ? "\\raggedleft"
        : "\\raggedright";
  const radiusMm = clampNumber(spec.cornerRadiusMm ?? 2.5, 0, 8, 2.5, 1);

  if (spec.boxStyle === "none" && spec.lineStyle === "none") {
    lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
    lines.push(
      `  \\par\\medskip\\noindent{${alignCmd}${fontCmd}\\Large\\bfseries\\color{WathiqaTocHdrText} #1\\par}\\vspace{0.75em}%`,
    );
    lines.push("}");
    return;
  }

  const xPadPt = spec.boxStyle === "none" ? 2 : 10;
  const yPadPt = spec.boxStyle === "none" ? 3 : 6;
  const widthSubPt = xPadPt * 2 + 2;
  const boxOpts: string[] = [
    `inner xsep=${xPadPt}pt`,
    `inner ysep=${yPadPt}pt`,
    `text width=\\dimexpr\\linewidth-${widthSubPt}pt\\relax`,
    `align=${align}`,
    `rounded corners=${formatNum(radiusMm)}mm`,
  ];

  if (spec.boxStyle === "solid-banner") {
    boxOpts.push("fill=WathiqaTocHdrAccent", "draw=none");
  } else if (spec.boxStyle === "gradient") {
    boxOpts.push(
      "left color=WathiqaTocHdrAccent",
      "right color=WathiqaTocHdrSec",
      "draw=none",
    );
  } else if (spec.boxStyle === "soft-band") {
    boxOpts.push(
      "fill=WathiqaTocHdrAccent!9!white",
      "draw=WathiqaTocHdrAccent!28!white",
      "line width=0.5pt",
    );
  } else if (spec.boxStyle === "framed") {
    boxOpts.push(
      "fill=WathiqaTocHdrAccent!4!white",
      "draw=WathiqaTocHdrAccent",
      "line width=0.9pt",
    );
  } else if (spec.boxStyle === "tab") {
    boxOpts.push(
      "fill=WathiqaTocHdrAccent!7!white",
      "draw=WathiqaTocHdrAccent!35!white",
      "line width=0.6pt",
    );
  } else {
    boxOpts.push("fill=none", "draw=none");
  }

  const shadowOpt = spec.dropShadow && spec.boxStyle !== "none"
    ? ", drop shadow={opacity=0.18, shadow xshift=1.4pt, shadow yshift=-1.4pt}"
    : "";

  const extraDraws: string[] = [];
  if (spec.boxStyle === "tab") {
    extraDraws.push(
      "  \\draw[WathiqaTocHdrAccent, line width=2.4pt] (box.north west) -- (box.north east);",
    );
  }
  if (spec.lineStyle === "underline") {
    extraDraws.push(
      "  \\draw[WathiqaTocHdrSec, line width=1.1pt] (box.south west) -- (box.south east);",
    );
  } else if (spec.lineStyle === "double-rule") {
    extraDraws.push(
      "  \\draw[WathiqaTocHdrSec, line width=1.2pt] (box.south west) -- (box.south east);",
    );
    extraDraws.push(
      "  \\draw[WathiqaTocHdrSec, line width=0.45pt] ([yshift=-2.6pt]box.south west) -- ([yshift=-2.6pt]box.south east);",
    );
  } else if (spec.lineStyle === "left-bar") {
    extraDraws.push(
      "  \\draw[WathiqaTocHdrSec, line width=2.8pt] (box.north west) -- (box.south west);",
    );
  } else if (spec.lineStyle === "accent-line") {
    extraDraws.push(
      "  \\draw[WathiqaTocHdrSec!30!white, line width=0.5pt] (box.south west) -- (box.south east);",
    );
    extraDraws.push(
      "  \\draw[WathiqaTocHdrAccent, line width=2pt] (box.south west) -- ([xshift=2.8cm]box.south west);",
    );
  }

  lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
  lines.push("  \\par\\medskip\\noindent%");
  lines.push("  \\begin{tikzpicture}");
  lines.push(
    `  \\node[${boxOpts.join(", ")}${shadowOpt}] (box) at (0,0) {{${alignCmd}${fontCmd}\\Large\\bfseries\\color{WathiqaTocHdrText} #1}};`,
  );
  lines.push(...extraDraws);
  lines.push("  \\end{tikzpicture}%");
  lines.push("  \\par\\vspace{0.8em}%");
  lines.push("}");
}

function emitDefaultLevelTitleContents(
  level: HeadingLevelId,
  supportsChapters: boolean,
  hasBadges: boolean,
  majorLeader: string,
  minorLeader: string,
  lines: string[],
): void {
  if (level === "part") {
    lines.push("\\titlecontents{part}[0pt]");
    lines.push("  {\\addvspace{1.1em}\\bfseries\\large\\color{WathiqaTocPrimary}}");
    lines.push(
      hasBadges
        ? "  {\\wathiqaTocBadge{\\thecontentslabel}\\hspace{0.6em}}"
        : "  {\\thecontentslabel\\hspace{0.6em}}",
    );
    lines.push("  {}");
    lines.push(`  {${majorLeader}}`);
    return;
  }
  if (level === "chapter") {
    lines.push("\\titlecontents{chapter}[2.4em]");
    lines.push("  {\\addvspace{0.85em}\\bfseries\\color{WathiqaTocPrimary}}");
    lines.push(
      hasBadges
        ? "  {\\contentslabel[\\wathiqaTocBadge{\\thecontentslabel}]{2.4em}}"
        : "  {\\contentslabel{2.2em}}",
    );
    lines.push("  {\\hspace*{-2.4em}}");
    lines.push(`  {${majorLeader}}`);
    return;
  }
  if (level === "section") {
    if (supportsChapters) {
      lines.push("\\titlecontents{section}[4.4em]");
      lines.push("  {\\addvspace{0.35em}\\bfseries\\color{WathiqaText}}");
      lines.push(
        hasBadges
          ? "  {\\contentslabel[\\wathiqaTocSubBadge{\\thecontentslabel}]{2.4em}}"
          : "  {\\contentslabel{2.4em}}",
      );
      lines.push("  {\\hspace*{-2.4em}}");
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
    }
    return;
  }
  if (level === "subsection") {
    if (supportsChapters) {
      lines.push("\\titlecontents{subsection}[6.4em]");
      lines.push("  {\\addvspace{0.2em}\\small\\color{WathiqaText}}");
      lines.push("  {\\contentslabel{2.8em}}");
      lines.push("  {\\hspace*{-2.8em}}");
      lines.push(`  {${minorLeader}}`);
    } else {
      lines.push("\\titlecontents{subsection}[4.6em]");
      lines.push("  {\\addvspace{0.25em}\\small\\color{WathiqaText}}");
      lines.push(
        hasBadges
          ? "  {\\contentslabel[\\wathiqaTocSubBadge{\\thecontentslabel}]{2.6em}}"
          : "  {\\contentslabel{2.6em}}",
      );
      lines.push("  {\\hspace*{-2.6em}}");
      lines.push(`  {${minorLeader}}`);
    }
    return;
  }
  if (level === "subsubsection") {
    const indent = supportsChapters ? "8.2em" : "6.8em";
    const lbl = supportsChapters ? "3.4em" : "3.2em";
    const sp = supportsChapters ? "0.12em" : "0.15em";
    lines.push(`\\titlecontents{subsubsection}[${indent}]`);
    lines.push(`  {\\addvspace{${sp}}\\footnotesize\\color{WathiqaMuted}}`);
    lines.push(`  {\\contentslabel{${lbl}}}`);
    lines.push(`  {\\hspace*{-${lbl}}}`);
    lines.push(`  {${minorLeader}}`);
    return;
  }
  if (level === "paragraph") {
    const indent = supportsChapters ? "9.8em" : "8.6em";
    const lbl = supportsChapters ? "4.0em" : "3.8em";
    const sp = supportsChapters ? "0.08em" : "0.1em";
    lines.push(`\\titlecontents{paragraph}[${indent}]`);
    lines.push(`  {\\addvspace{${sp}}\\footnotesize\\color{WathiqaMuted}}`);
    lines.push(`  {\\contentslabel{${lbl}}}`);
    lines.push(`  {\\hspace*{-${lbl}}}`);
    lines.push(`  {${minorLeader}}`);
    return;
  }
  const indent = supportsChapters ? "11.2em" : "10.2em";
  const lbl = supportsChapters ? "4.6em" : "4.4em";
  const sp = supportsChapters ? "0.06em" : "0.08em";
  lines.push(`\\titlecontents{subparagraph}[${indent}]`);
  lines.push(`  {\\addvspace{${sp}}\\footnotesize\\itshape\\color{WathiqaMuted}}`);
  lines.push(`  {\\contentslabel{${lbl}}}`);
  lines.push(`  {\\hspace*{-${lbl}}}`);
  lines.push(`  {${minorLeader}}`);
}

function emitListCommandOverride(
  cmdName: "\\tableofcontents" | "\\listoffigures" | "\\listoftables",
  titleMacro: "\\contentsname" | "\\listfigurename" | "\\listtablename",
  ext: "toc" | "lof" | "lot",
  framed: boolean,
  hasCustomOrModularHeader: boolean,
  lines: string[],
): void {
  lines.push(`\\renewcommand{${cmdName}}{%`);
  lines.push(`  \\@mkboth{\\MakeUppercase${titleMacro}}{\\MakeUppercase${titleMacro}}%`);
  if (framed && !hasCustomOrModularHeader) {
    lines.push(
      `  \\begin{tcolorbox}[breakable, colback=WathiqaSurface, colframe=WathiqaTocPrimary, colbacktitle=WathiqaTocPrimary, coltitle=white, fonttitle=\\sffamily\\bfseries\\large, title={${titleMacro}}, arc=3pt, boxrule=0.8pt, left=10pt, right=10pt, top=8pt, bottom=8pt]%`,
    );
    lines.push(`  \\@starttoc{${ext}}%`);
    lines.push("  \\end{tcolorbox}%");
  } else if (framed && hasCustomOrModularHeader) {
    lines.push(`  \\wathiqaRenderTocTitle{${titleMacro}}%`);
    lines.push(
      "  \\begin{tcolorbox}[breakable, colback=WathiqaSurface, colframe=WathiqaTocPrimary, arc=3pt, boxrule=0.8pt, left=10pt, right=10pt, top=8pt, bottom=8pt]%",
    );
    lines.push(`  \\@starttoc{${ext}}%`);
    lines.push("  \\end{tcolorbox}%");
  } else {
    lines.push(`  \\wathiqaRenderTocTitle{${titleMacro}}%`);
    lines.push(`  \\@starttoc{${ext}}%`);
    lines.push("  \\par\\medskip%");
  }
  lines.push("}");
}

function emitAdvancedTocSection(
  ctx: ThemeTranspileContext,
  toc: ThemeTocConfig,
  opts: ResolvedTocOptions,
  lines: string[],
): void {
  const orderedLevels: HeadingLevelId[] = [
    "part",
    ...(ctx.supportsChapters ? (["chapter"] as const) : []),
    "section",
    "subsection",
    "subsubsection",
    "paragraph",
    "subparagraph",
  ];

  const customHeader =
    toc.customTikzHeader && toc.customTikzHeader.nodes.length > 0
      ? toc.customTikzHeader
      : undefined;
  const headerDeco = !customHeader && isActiveTocHeaderDecoration(toc.headerDecoration)
    ? toc.headerDecoration
    : undefined;
  const hasCustomOrModularHeader = Boolean(customHeader || headerDeco);

  const tikzLibs = new Set<string>();
  const extraPackages = new Set<string>();
  let needsTikz =
    opts.badgeShape !== "none" ||
    opts.pageBadgeShape !== "none" ||
    (opts.headerStyle === "banner" && !opts.framed) ||
    Boolean(customHeader);

  if (headerDeco && (headerDeco.boxStyle !== "none" || headerDeco.lineStyle !== "none")) {
    needsTikz = true;
    tikzLibs.add("calc");
    if (headerDeco.dropShadow) tikzLibs.add("shadows");
  }
  if (opts.badgeShape === "hexagon" || opts.pageBadgeShape === "hexagon") {
    tikzLibs.add("shapes.geometric");
  }
  if (opts.badgeShape === "ribbon" || opts.pageBadgeShape === "ribbon") {
    tikzLibs.add("shapes.symbols");
  }

  // Pré-transpile les dessins TikZ libres (en-tête + niveaux) pour collecter les dépendances
  let compiledCustomHeader: { texBody: string; estWidth: number } | undefined;
  if (customHeader) {
    const res = transpileTikzToLatex(customHeader);
    for (const p of res.dependencies.packages) extraPackages.add(p);
    for (const l of res.dependencies.tikzLibraries) tikzLibs.add(l);
    const estWidth = estimateTikzWidthCm(customHeader);
    if (estWidth > 14.5) extraPackages.add("graphicx");
    compiledCustomHeader = { texBody: res.texBody.trim(), estWidth };
  }

  const compiledCustomLevels = new Map<
    HeadingLevelId,
    { texBody: string; estWidth: number }
  >();
  for (const lvl of orderedLevels) {
    const fig = toc.customTikzLevels?.[lvl];
    if (fig && fig.nodes.length > 0) {
      needsTikz = true;
      const res = transpileTikzToLatex(fig);
      for (const p of res.dependencies.packages) extraPackages.add(p);
      for (const l of res.dependencies.tikzLibraries) tikzLibs.add(l);
      const estWidth = estimateTikzWidthCm(fig);
      if (estWidth > 14.5) extraPackages.add("graphicx");
      compiledCustomLevels.set(lvl, { texBody: res.texBody.trim(), estWidth });
    } else {
      const lvlSpec = toc.levels?.[lvl];
      if (isActiveTocLevelDecoration(lvlSpec)) {
        if (lvlSpec.badgeShape !== "none" || lvlSpec.pageBadgeShape !== "none") {
          needsTikz = true;
        }
        if (
          lvlSpec.badgeShape === "hexagon" ||
          lvlSpec.pageBadgeShape === "hexagon"
        ) {
          tikzLibs.add("shapes.geometric");
        }
        if (
          lvlSpec.badgeShape === "ribbon" ||
          lvlSpec.pageBadgeShape === "ribbon"
        ) {
          tikzLibs.add("shapes.symbols");
        }
      }
    }
  }

  lines.push(
    `% --- Table des matières personnalisée granulaire (T3.6+ · ${opts.preset} · titletoc + TikZ) ---`,
  );
  if (!ctx.packages.has("titletoc")) {
    ctx.packages.add("titletoc");
    lines.push("\\usepackage{titletoc}");
  }
  if (needsTikz && !ctx.packages.has("tikz")) {
    ctx.packages.add("tikz");
    lines.push("\\usepackage{tikz}");
  }
  if (extraPackages.has("graphicx") && !ctx.packages.has("graphicx")) {
    ctx.packages.add("graphicx");
    lines.push("\\usepackage{graphicx}");
  }
  if (opts.framed) {
    if (!ctx.packages.has("tcolorbox")) {
      ctx.packages.add("tcolorbox");
      lines.push("\\usepackage{tcolorbox}");
    }
    lines.push("\\tcbuselibrary{breakable}");
  }
  if (needsTikz && tikzLibs.size > 0) {
    lines.push(`\\usetikzlibrary{${Array.from(tikzLibs).sort().join(",")}}`);
  }

  // Si l'utilisateur personnalise paragraph/subparagraph sans tocdepth explicite, l'inclure
  const hasDeepCustomToc =
    ctx.config.tocdepth === undefined &&
    (["paragraph", "subparagraph"] as const).some(
      (lvl) =>
        isActiveTocLevelDecoration(toc.levels?.[lvl]) ||
        compiledCustomLevels.has(lvl),
    );
  if (hasDeepCustomToc) {
    lines.push("\\setcounter{tocdepth}{5}");
  }

  lines.push(`\\definecolor{WathiqaTocPrimary}{HTML}{${opts.primaryHex}}`);
  lines.push(`\\definecolor{WathiqaTocAccent}{HTML}{${opts.accentHex}}`);

  if (opts.title) {
    lines.push(`\\AtBeginDocument{\\renewcommand{\\contentsname}{${opts.title}}}`);
  }

  // Badges globaux (utilisés pour les niveaux sans surcharge individuelle et pour LOF/LOT)
  const hasGlobalBadges = opts.badgeShape !== "none";
  const hasGlobalPageBadges = opts.pageBadgeShape !== "none";

  if (hasGlobalBadges) {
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

  if (hasGlobalPageBadges) {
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

  const majorLeader = buildLeaderExpr(opts.leaderStyle, true, hasGlobalPageBadges);
  const minorLeader = buildLeaderExpr(opts.leaderStyle, false, hasGlobalPageBadges);

  if (compiledCustomLevels.size > 0) {
    lines.push("\\ifdefined\\wathiqaTocMeasureBox\\else\\newsavebox{\\wathiqaTocMeasureBox}\\fi");
    lines.push("\\newcommand{\\wathiqaTocCurNum}{}");
  }

  // Émission par niveau (`part` -> `subparagraph`)
  for (const level of orderedLevels) {
    const suffix = TOC_LEVEL_MACRO_SUFFIX[level];
    const customFig = compiledCustomLevels.get(level);

    if (customFig) {
      const bodyWithArgs = customFig.texBody
        .replace(/\\\{NUM\\\}/g, "#1")
        .replace(/\\\{TITRE\\\}/g, "#2")
        .replace(/\\\{PAGE\\\}/g, "#3");
      const wrapped =
        customFig.estWidth > 14.5
          ? `\\resizebox{\\linewidth}{!}{%\n${bodyWithArgs}%\n}`
          : bodyWithArgs;
      const macroName = `\\wathiqaTikzToc${suffix}`;
      const depthMin = ctx.supportsChapters
        ? TOC_LEVEL_DEPTH_THRESHOLD[level].report
        : TOC_LEVEL_DEPTH_THRESHOLD[level].article;

      lines.push(`\\newcommand{${macroName}}[3]{%`);
      lines.push(`  \\noindent ${wrapped}%`);
      lines.push("}");
      lines.push("\\makeatletter");
      lines.push(`\\providecommand*\\l@${level}[2]{}`);
      lines.push(`\\renewcommand*\\l@${level}[2]{%`);
      lines.push(`  \\ifnum \\c@tocdepth >${depthMin}\\relax`);
      lines.push("    \\gdef\\wathiqaTocCurNum{}%");
      lines.push("    \\begingroup");
      lines.push("      \\def\\numberline##1{\\gdef\\wathiqaTocCurNum{##1}\\ignorespaces}%");
      lines.push("      \\def\\hyper@linkstart##1##2{}\\def\\hyper@linkend{}%");
      lines.push("      \\sbox{\\wathiqaTocMeasureBox}{#1}%");
      lines.push("    \\endgroup");
      lines.push("    \\par\\addvspace{0.35em}\\noindent%");
      lines.push("    \\begingroup");
      lines.push("      \\def\\numberline##1{\\ignorespaces}%");
      lines.push(`      ${macroName}{\\wathiqaTocCurNum}{#1}{#2}%`);
      lines.push("    \\endgroup");
      lines.push("    \\par%");
      lines.push("  \\fi");
      lines.push("}");
      lines.push("\\makeatother");
      continue;
    }

    const lvlSpec = toc.levels?.[level];
    if (isActiveTocLevelDecoration(lvlSpec)) {
      const fb = defaultTocLevelDecoration(
        level,
        ctx.effectivePalette,
        ctx.config.documentKind,
      );
      const accentHex = ctx.config.printMonochrome
        ? ctx.colors.primaryHex
        : normalizeHexColor(lvlSpec.accentColor ?? fb.accentColor ?? opts.primaryHex, opts.primaryHex);
      const secHex = ctx.config.printMonochrome
        ? ctx.colors.accentHex
        : normalizeHexColor(lvlSpec.secondaryColor ?? fb.secondaryColor ?? opts.accentHex, opts.accentHex);
      const textHex = ctx.config.printMonochrome
        ? ctx.colors.textHex
        : normalizeHexColor(lvlSpec.textColor ?? fb.textColor ?? ctx.colors.textHex, ctx.colors.textHex);
      const numFgHex = normalizeHexColor(lvlSpec.numTextColor ?? "#FFFFFF", "FFFFFF");

      const cAccent = `WathiqaToc${suffix}Accent`;
      const cSec = `WathiqaToc${suffix}Sec`;
      const cText = `WathiqaToc${suffix}Text`;
      const cNumFg = `WathiqaToc${suffix}NumFg`;

      lines.push(`\\definecolor{${cAccent}}{HTML}{${accentHex}}`);
      lines.push(`\\definecolor{${cSec}}{HTML}{${secHex}}`);
      lines.push(`\\definecolor{${cText}}{HTML}{${textHex}}`);
      lines.push(`\\definecolor{${cNumFg}}{HTML}{${numFgHex}}`);

      const badgeMacro = `\\wathiqaToc${suffix}Badge`;
      if (lvlSpec.badgeShape !== "none") {
        const shapeOpts = buildTocBadgeShapeOpts(lvlSpec.badgeShape).join(", ");
        lines.push(`\\DeclareRobustCommand{${badgeMacro}}[1]{%`);
        lines.push(
          `  \\tikz[baseline=(char.base)]{\\node[draw=${cAccent}, fill=${cAccent}, text=${cNumFg}, font=\\sffamily\\bfseries\\scriptsize, align=center, ${shapeOpts}] (char) {#1};}%`,
        );
        lines.push("}");
      }

      const pageBadgeMacro = `\\wathiqaToc${suffix}PageBadge`;
      if (lvlSpec.pageBadgeShape !== "none") {
        const pOpts = buildTocBadgeShapeOpts(lvlSpec.pageBadgeShape).join(", ");
        lines.push(`\\DeclareRobustCommand{${pageBadgeMacro}}[1]{%`);
        lines.push(
          `  \\tikz[baseline=(char.base)]{\\node[draw=${cAccent}, fill=${cAccent}, text=${cNumFg}, font=\\sffamily\\bfseries\\scriptsize, align=center, ${pOpts}] (char) {#1};}%`,
        );
        lines.push("}");
      }

      const fontCmd = resolveTocFontCmd(lvlSpec.fontFamily);
      const sizeCmd = `\\${lvlSpec.fontSize ?? fb.fontSize ?? "normalsize"}`;
      const boldCmd = (lvlSpec.bold ?? fb.bold) ? "\\bfseries" : "";
      const italicCmd = (lvlSpec.italic ?? fb.italic) ? "\\itshape" : "";
      const spaceBefore = clampNumber(
        lvlSpec.spaceBeforeEm ?? fb.spaceBeforeEm ?? 0.25,
        0,
        3,
        0.25,
        2,
      );
      const indentEm = clampNumber(
        lvlSpec.indentEm ?? fb.indentEm ?? 0,
        0,
        14,
        0,
        2,
      );
      const labelWidthEm =
        level === "chapter" || level === "section"
          ? 2.4
          : level === "subsection"
            ? 2.8
            : level === "subsubsection"
              ? 3.4
              : level === "paragraph"
                ? 4.0
                : 4.6;

      const pageExpr =
        lvlSpec.pageBadgeShape !== "none"
          ? `${pageBadgeMacro}{\\thecontentspage}`
          : `{${boldCmd}\\color{${cAccent}}\\contentspage}`;
      const leaderExpr = buildLeaderExprWithPage(
        lvlSpec.leaderStyle,
        `${cSec}!55!white`,
        pageExpr,
      );

      lines.push(`\\titlecontents{${level}}[${formatNum(indentEm)}em]`);
      lines.push(
        `  {\\addvspace{${formatNum(spaceBefore)}em}${fontCmd}${sizeCmd}${boldCmd}${italicCmd}\\color{${cText}}}`,
      );
      if (level === "part" || indentEm < labelWidthEm) {
        lines.push(
          lvlSpec.badgeShape !== "none"
            ? `  {${badgeMacro}{\\thecontentslabel}\\hspace{0.55em}}`
            : "  {\\thecontentslabel\\hspace{0.55em}}",
        );
        lines.push("  {}");
      } else {
        lines.push(
          lvlSpec.badgeShape !== "none"
            ? `  {\\contentslabel[${badgeMacro}{\\thecontentslabel}]{${formatNum(labelWidthEm)}em}}`
            : `  {\\contentslabel{${formatNum(labelWidthEm)}em}}`,
        );
        lines.push(`  {\\hspace*{-${formatNum(labelWidthEm)}em}}`);
      }
      lines.push(`  {${leaderExpr}}`);
      continue;
    }

    // Niveau non surchargé : comportement preset global
    emitDefaultLevelTitleContents(
      level,
      ctx.supportsChapters,
      hasGlobalBadges,
      majorLeader,
      minorLeader,
      lines,
    );
  }

  // Listes dérivées : Liste des figures & Liste des tableaux
  const emitDerivedListEntry = (entryType: "figure" | "table") => {
    const refLevel: HeadingLevelId = ctx.supportsChapters ? "section" : "section";
    const refSpec = isActiveTocLevelDecoration(toc.levels?.[refLevel])
      ? toc.levels?.[refLevel]
      : undefined;
    if (refSpec) {
      const suffix = TOC_LEVEL_MACRO_SUFFIX[refLevel];
      const fontCmd = resolveTocFontCmd(refSpec.fontFamily);
      const sizeCmd = `\\${refSpec.fontSize ?? "small"}`;
      const boldCmd = refSpec.bold ? "\\bfseries" : "";
      const italicCmd = refSpec.italic ? "\\itshape" : "";
      const cAccent = `WathiqaToc${suffix}Accent`;
      const cSec = `WathiqaToc${suffix}Sec`;
      const cText = `WathiqaToc${suffix}Text`;
      const pageExpr =
        refSpec.pageBadgeShape !== "none"
          ? `\\wathiqaToc${suffix}PageBadge{\\thecontentspage}`
          : `{${boldCmd}\\color{${cAccent}}\\contentspage}`;
      const leaderExpr = buildLeaderExprWithPage(
        refSpec.leaderStyle,
        `${cSec}!55!white`,
        pageExpr,
      );
      lines.push(`\\titlecontents{${entryType}}[2.8em]`);
      lines.push(
        `  {\\addvspace{0.25em}${fontCmd}${sizeCmd}${boldCmd}${italicCmd}\\color{${cText}}}`,
      );
      lines.push(
        refSpec.badgeShape !== "none"
          ? `  {\\contentslabel[\\wathiqaToc${suffix}Badge{\\thecontentslabel}]{2.8em}}`
          : "  {\\contentslabel{2.8em}}",
      );
      lines.push("  {\\hspace*{-2.8em}}");
      lines.push(`  {${leaderExpr}}`);
    } else {
      lines.push(`\\titlecontents{${entryType}}[2.8em]`);
      lines.push("  {\\addvspace{0.25em}\\small\\color{WathiqaText}}");
      lines.push(
        hasGlobalBadges
          ? "  {\\contentslabel[\\wathiqaTocSubBadge{\\thecontentslabel}]{2.8em}}"
          : "  {\\contentslabel{2.8em}}",
      );
      lines.push("  {\\hspace*{-2.8em}}");
      lines.push(`  {${minorLeader}}`);
    }
  };

  if (toc.applyToListOfFigures) {
    emitDerivedListEntry("figure");
  }
  if (toc.applyToListOfTables) {
    emitDerivedListEntry("table");
  }

  // En-tête unifié `\wathiqaRenderTocTitle[1]` (utilisé par TDM, LOF et LOT)
  if (compiledCustomHeader) {
    const bodyWithTitle = compiledCustomHeader.texBody.replace(
      /\\\{TITRE\\\}/g,
      "#1",
    );
    const wrapped =
      compiledCustomHeader.estWidth > 14.5
        ? `\\resizebox{\\linewidth}{!}{%\n${bodyWithTitle}%\n}`
        : bodyWithTitle;
    lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
    lines.push(`  \\par\\medskip\\noindent ${wrapped}\\par\\vspace{0.8em}%`);
    lines.push("}");
  } else if (headerDeco) {
    emitModularTocHeaderMacro(headerDeco, ctx, lines);
  } else if (opts.headerStyle === "banner") {
    const alignOpt = ctx.langs.main === "arabic" ? "right" : "left";
    lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
    lines.push("  \\par\\medskip\\noindent%");
    lines.push(
      `  \\begin{tikzpicture}\\node[fill=WathiqaTocPrimary, draw=WathiqaTocAccent, line width=0.8pt, text=white, rounded corners=3pt, inner xsep=10pt, inner ysep=6pt, font=\\sffamily\\bfseries\\large, text width=\\dimexpr\\linewidth-22pt\\relax, align=${alignOpt}] {#1};\\end{tikzpicture}%`,
    );
    lines.push("  \\par\\vspace{0.8em}%");
    lines.push("}");
  } else if (opts.headerStyle === "rule") {
    lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
    lines.push(
      "  \\par\\medskip\\noindent{\\Large\\bfseries\\color{WathiqaTocPrimary}#1}\\par\\vspace{3pt}%",
    );
    lines.push(
      "  {\\noindent\\color{WathiqaTocAccent}\\rule{\\linewidth}{1.2pt}}\\par\\vspace{0.8em}%",
    );
    lines.push("}");
  } else {
    lines.push("\\newcommand{\\wathiqaRenderTocTitle}[1]{%");
    lines.push(
      "  \\par\\medskip\\noindent{\\Large\\bfseries\\color{WathiqaTocPrimary}#1}\\par\\vspace{0.75em}%",
    );
    lines.push("}");
  }

  const shouldOverrideTocCommand =
    opts.framed ||
    hasCustomOrModularHeader ||
    opts.headerStyle === "banner" ||
    opts.headerStyle === "rule";

  if (
    shouldOverrideTocCommand ||
    toc.applyToListOfFigures ||
    toc.applyToListOfTables
  ) {
    lines.push("\\makeatletter");
    if (shouldOverrideTocCommand) {
      emitListCommandOverride(
        "\\tableofcontents",
        "\\contentsname",
        "toc",
        opts.framed,
        hasCustomOrModularHeader,
        lines,
      );
    }
    if (toc.applyToListOfFigures) {
      emitListCommandOverride(
        "\\listoffigures",
        "\\listfigurename",
        "lof",
        opts.framed,
        hasCustomOrModularHeader,
        lines,
      );
    }
    if (toc.applyToListOfTables) {
      emitListCommandOverride(
        "\\listoftables",
        "\\listtablename",
        "lot",
        opts.framed,
        hasCustomOrModularHeader,
        lines,
      );
    }
    lines.push("\\makeatother");
  }

  lines.push("");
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
  if (!hasAdvancedTocCustomization(toc)) {
    emitLegacyTocSection(ctx, opts, lines);
    return;
  }

  emitAdvancedTocSection(ctx, toc, opts, lines);
}

export const tocExtensionHook: ThemeExtensionHook = {
  id: "toc",
  slot: "after-blocks",
  emit: emitTocSection,
};
