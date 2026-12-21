import { parseDocumentComponentsConfig } from "../components/transpileDocumentComponents.ts";
import { verifyGeneratedLatex } from "../hash/guard.ts";
import {
  ALL_TIKZ_HEADING_LEVELS,
  type CustomTikzHeadingsMap,
} from "../tikz/tikzDecorations.ts";
import { parseWfigJson } from "../tikz/transpileTikz.ts";
import {
  ALL_HEADING_DECORATION_LEVELS,
  VALID_HEADING_BOX_STYLES,
  VALID_HEADING_LINE_STYLES,
  VALID_HEADING_NUM_SHAPES,
} from "./headingDecorations.ts";
import { parseTikzNumberingConfig } from "./numbering.ts";
import { parsePageFrameConfig } from "./pageFrame.ts";
import { parseTocConfig } from "./toc.ts";
import {
  ALL_THEME_PRESET_IDS,
  createThemePreset,
  defaultHeadingLevelStyle,
  VALID_CHAPTER_VISUAL_STYLES,
  VALID_DOCUMENT_KINDS,
  VALID_HEADING_ALIGNS,
  VALID_HEADING_NUMS,
  VALID_HEADING_ROLES,
  VALID_HEADING_RULES,
  VALID_HEADING_SIZES,
  VALID_HEADING_STYLES,
  VALID_LANGUAGES,
  VALID_LINE_SPACINGS,
  VALID_PAPER_SIZES,
  WATHIQA_INLINE_THEME_END,
  WATHIQA_INLINE_THEME_START,
} from "./presets.ts";
import {
  clampNumber,
  normalizeHexColor,
  normalizeLanguages,
  normalizeOptionalHexColor,
  sanitizeCommentText,
  sanitizeIdentifierName,
} from "./typography.ts";
import type {
  AcademicChapterVisualStyle,
  HeadingAlign,
  HeadingBoxStyle,
  HeadingDecorationSpec,
  HeadingDecorationsMap,
  HeadingFontRole,
  HeadingLatexSize,
  HeadingLevelId,
  HeadingLevelStyle,
  HeadingLineStyle,
  HeadingNumberingStyle,
  HeadingNumShape,
  HeadingRuleKind,
  ParagraphHeadingMode,
  ThemeCalloutConfig,
  ThemeCaptionConfig,
  ThemeColorOverrides,
  ThemeDocumentKind,
  ThemeFontsConfig,
  ThemeHeaderFooterConfig,
  ThemeHeadingsGranularConfig,
  ThemeHeadingStyle,
  ThemeLanguageCode,
  ThemeLanguageConfig,
  ThemeLineSpacing,
  ThemeListConfig,
  ThemeMarginsCm,
  ThemePageFrameConfig,
  ThemePaletteConfig,
  ThemePaperSize,
  ThemeProfileId,
  ThemeProtectionReport,
  ThemeTheoremsConfig,
  ThemeTocConfig,
  ThemeTypographyConfig,
  WathiqaThemeConfig,
} from "./types.ts";

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Sérialise une configuration de thème vers `.wathiqa/theme.json` de façon déterministe.
 */
export function serializeThemeConfig(config: WathiqaThemeConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

function parseColorOverrides(raw: unknown): ThemeColorOverrides | undefined {
  if (!isPlainRecord(raw)) {
    return undefined;
  }
  const out: ThemeColorOverrides = {};
  const hexKeys = [
    "pageBackground",
    "bodyText",
    "partHeading",
    "chapterHeading",
    "sectionHeading",
    "subsectionHeading",
    "subsubsectionHeading",
    "paragraphHeading",
    "subparagraphHeading",
    "headingRule",
    "linkColor",
    "citeColor",
    "urlColor",
    "headerFooterText",
    "headerFooterRule",
    "calloutFrame",
    "calloutBackground",
    "calloutTitleText",
  ] as const;

  for (const key of hexKeys) {
    const clean = normalizeOptionalHexColor(raw[key]);
    if (clean) {
      out[key] = clean;
    }
  }
  if (typeof raw.linksEnabled === "boolean") {
    out.linksEnabled = raw.linksEnabled;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseHeadingLevelStyle(
  level: HeadingLevelId,
  raw: unknown,
): HeadingLevelStyle | undefined {
  if (!isPlainRecord(raw)) {
    return undefined;
  }
  const fb = defaultHeadingLevelStyle(level);
  const fontRole: HeadingFontRole =
    typeof raw.fontRole === "string" &&
    (VALID_HEADING_ROLES as readonly string[]).includes(raw.fontRole)
      ? (raw.fontRole as HeadingFontRole)
      : fb.fontRole;
  const size: HeadingLatexSize =
    typeof raw.size === "string" &&
    (VALID_HEADING_SIZES as readonly string[]).includes(raw.size)
      ? (raw.size as HeadingLatexSize)
      : fb.size;
  const align: HeadingAlign =
    typeof raw.align === "string" &&
    (VALID_HEADING_ALIGNS as readonly string[]).includes(raw.align)
      ? (raw.align as HeadingAlign)
      : fb.align;
  const numbering: HeadingNumberingStyle =
    typeof raw.numbering === "string" &&
    (VALID_HEADING_NUMS as readonly string[]).includes(raw.numbering)
      ? (raw.numbering as HeadingNumberingStyle)
      : fb.numbering;
  const rule: HeadingRuleKind =
    typeof raw.rule === "string" &&
    (VALID_HEADING_RULES as readonly string[]).includes(raw.rule)
      ? (raw.rule as HeadingRuleKind)
      : fb.rule;

  const customFont =
    typeof raw.customFont === "string" && raw.customFont.trim()
      ? sanitizeIdentifierName(raw.customFont, "")
      : undefined;

  const numberColor =
    typeof raw.numberColor === "string" && raw.numberColor.trim()
      ? `#${normalizeHexColor(raw.numberColor, "1E3A5F")}`
      : undefined;

  const prefixLabel =
    typeof raw.prefixLabel === "string"
      ? raw.prefixLabel.replace(/[{}\\%#$^_~\r\n]/g, "").slice(0, 32)
      : undefined;

  const visualStyle: AcademicChapterVisualStyle | undefined =
    typeof raw.visualStyle === "string" &&
    (VALID_CHAPTER_VISUAL_STYLES as readonly string[]).includes(raw.visualStyle)
      ? (raw.visualStyle as AcademicChapterVisualStyle)
      : fb.visualStyle;

  const paragraphHeadingMode: ParagraphHeadingMode | undefined =
    raw.paragraphHeadingMode === "runin" ||
    raw.paragraphHeadingMode === "hang" ||
    raw.paragraphHeadingMode === "accent"
      ? raw.paragraphHeadingMode
      : fb.paragraphHeadingMode;

  return {
    fontRole,
    ...(customFont ? { customFont } : {}),
    size,
    bold: typeof raw.bold === "boolean" ? raw.bold : fb.bold,
    italic: typeof raw.italic === "boolean" ? raw.italic : fb.italic,
    smallCaps: typeof raw.smallCaps === "boolean" ? raw.smallCaps : fb.smallCaps,
    align,
    numbering,
    rule,
    ruleWidthPt: clampNumber(
      typeof raw.ruleWidthPt === "number" ? raw.ruleWidthPt : fb.ruleWidthPt,
      0.2,
      4,
      fb.ruleWidthPt,
      2,
    ),
    spaceBeforeEx: clampNumber(
      typeof raw.spaceBeforeEx === "number"
        ? raw.spaceBeforeEx
        : fb.spaceBeforeEx,
      0,
      8,
      fb.spaceBeforeEx,
      2,
    ),
    spaceAfterEx: clampNumber(
      typeof raw.spaceAfterEx === "number" ? raw.spaceAfterEx : fb.spaceAfterEx,
      0,
      6,
      fb.spaceAfterEx,
      2,
    ),
    ...(numberColor ? { numberColor } : {}),
    ...(prefixLabel !== undefined ? { prefixLabel } : {}),
    ...(visualStyle ? { visualStyle } : {}),
    ...(paragraphHeadingMode ? { paragraphHeadingMode } : {}),
  };
}

function parseHeadingsGranular(
  raw: unknown,
  fallback: ThemeHeadingsGranularConfig | undefined,
): ThemeHeadingsGranularConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const mode =
    raw.mode === "latex-default" ||
    raw.mode === "preset" ||
    raw.mode === "granular"
      ? raw.mode
      : (fallback?.mode ?? "preset");
  const chapterStyle =
    raw.chapterStyle === "hang" ||
    raw.chapterStyle === "display" ||
    raw.chapterStyle === "frame"
      ? raw.chapterStyle
      : fallback?.chapterStyle;

  const rawLevels = isPlainRecord(raw.levels) ? raw.levels : {};
  const levels: Partial<Record<HeadingLevelId, HeadingLevelStyle>> = {};
  for (const lvl of [
    "part",
    "chapter",
    "section",
    "subsection",
    "subsubsection",
    "paragraph",
    "subparagraph",
  ] as const) {
    const parsedLvl = parseHeadingLevelStyle(lvl, rawLevels[lvl]);
    if (parsedLvl) {
      levels[lvl] = parsedLvl;
    } else if (fallback?.levels[lvl]) {
      levels[lvl] = fallback.levels[lvl];
    }
  }

  return {
    mode,
    ...(chapterStyle ? { chapterStyle } : {}),
    levels,
  };
}

function parseTheoremsConfig(
  raw: unknown,
  fallback: ThemeTheoremsConfig | undefined,
): ThemeTheoremsConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const mode =
    raw.mode === "none" ||
    raw.mode === "amsthm-classic" ||
    raw.mode === "tcolorbox-academic"
      ? raw.mode
      : (fallback?.mode ?? "none");
  const numberWithin =
    raw.numberWithin === "none" ||
    raw.numberWithin === "section" ||
    raw.numberWithin === "chapter"
      ? raw.numberWithin
      : (fallback?.numberWithin ?? "section");
  return { mode, numberWithin };
}

function parseTypographyConfig(
  raw: unknown,
  fallback: ThemeTypographyConfig | undefined,
): ThemeTypographyConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const paragraphMode =
    raw.paragraphMode === "indent" || raw.paragraphMode === "parskip"
      ? raw.paragraphMode
      : (fallback?.paragraphMode ?? "indent");
  const parIndentEm =
    typeof raw.parIndentEm === "number"
      ? clampNumber(raw.parIndentEm, 0, 4, 1.5, 2)
      : fallback?.parIndentEm;
  const parSkipPt =
    typeof raw.parSkipPt === "number"
      ? clampNumber(raw.parSkipPt, 0, 24, 6, 1)
      : fallback?.parSkipPt;
  const customLineStretch =
    typeof raw.customLineStretch === "number"
      ? clampNumber(raw.customLineStretch, 0.85, 3, 1.15, 2)
      : fallback?.customLineStretch;
  const paragraphAlign =
    raw.paragraphAlign === "justified" || raw.paragraphAlign === "left"
      ? raw.paragraphAlign
      : fallback?.paragraphAlign;
  const indentFirst =
    typeof raw.indentFirst === "boolean"
      ? raw.indentFirst
      : fallback?.indentFirst;

  let captions: ThemeCaptionConfig | undefined = fallback?.captions;
  if (isPlainRecord(raw.captions)) {
    const rc = raw.captions;
    captions = {
      enabled: typeof rc.enabled === "boolean" ? rc.enabled : true,
      fontSize:
        rc.fontSize === "footnotesize" ||
        rc.fontSize === "small" ||
        rc.fontSize === "normalsize"
          ? rc.fontSize
          : "small",
      labelFormat:
        rc.labelFormat === "bold" ||
        rc.labelFormat === "italic" ||
        rc.labelFormat === "smallcaps" ||
        rc.labelFormat === "plain"
          ? rc.labelFormat
          : "bold",
      separator:
        rc.separator === "colon" ||
        rc.separator === "period" ||
        rc.separator === "endash" ||
        rc.separator === "space"
          ? rc.separator
          : "colon",
      align: rc.align === "centering" ? "centering" : "justified",
    };
  }

  let lists: ThemeListConfig | undefined = fallback?.lists;
  if (isPlainRecord(raw.lists)) {
    const rl = raw.lists;
    const itemSepPt =
      typeof rl.itemSepPt === "number"
        ? clampNumber(rl.itemSepPt, 0, 16, 3, 1)
        : undefined;
    lists = {
      enabled: typeof rl.enabled === "boolean" ? rl.enabled : true,
      compact: typeof rl.compact === "boolean" ? rl.compact : false,
      ...(itemSepPt !== undefined ? { itemSepPt } : {}),
      bullet:
        rl.bullet === "endash" ||
        rl.bullet === "diamond" ||
        rl.bullet === "triangleright"
          ? rl.bullet
          : "bullet",
    };
  }

  return {
    paragraphMode,
    ...(parIndentEm !== undefined ? { parIndentEm } : {}),
    ...(parSkipPt !== undefined ? { parSkipPt } : {}),
    ...(customLineStretch !== undefined ? { customLineStretch } : {}),
    ...(paragraphAlign !== undefined ? { paragraphAlign } : {}),
    ...(indentFirst !== undefined ? { indentFirst } : {}),
    ...(captions ? { captions } : {}),
    ...(lists ? { lists } : {}),
  };
}

/**
 * Parse et valide un contenu JSON `.wathiqa/theme.json`, en fusionnant sur le profil cible
 * et en bornant / assainissant chaque champ numérique ou textuel.
 */
export function parseThemeConfig(rawJson: string): WathiqaThemeConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`theme.json invalide (JSON malformé) : ${String(err)}`);
  }

  if (!isPlainRecord(parsed)) {
    throw new Error("theme.json invalide : objet JSON attendu à la racine.");
  }
  if (parsed.schemaVersion !== 1) {
    throw new Error(
      `theme.json : schemaVersion non supportée (${String(parsed.schemaVersion)}), version 1 requise.`,
    );
  }

  const rawProfile = parsed.profile;
  const profile: ThemeProfileId =
    typeof rawProfile === "string" &&
    (ALL_THEME_PRESET_IDS as readonly string[]).includes(rawProfile)
      ? (rawProfile as ThemeProfileId)
      : "academic";

  const base = createThemePreset(profile);

  const documentKind: ThemeDocumentKind =
    typeof parsed.documentKind === "string" &&
    (VALID_DOCUMENT_KINDS as readonly string[]).includes(parsed.documentKind)
      ? (parsed.documentKind as ThemeDocumentKind)
      : base.documentKind;

  const paper: ThemePaperSize =
    typeof parsed.paper === "string" &&
    (VALID_PAPER_SIZES as readonly string[]).includes(parsed.paper)
      ? (parsed.paper as ThemePaperSize)
      : base.paper;

  const lineSpacing: ThemeLineSpacing =
    typeof parsed.lineSpacing === "string" &&
    (VALID_LINE_SPACINGS as readonly string[]).includes(parsed.lineSpacing)
      ? (parsed.lineSpacing as ThemeLineSpacing)
      : base.lineSpacing;

  const headingStyle: ThemeHeadingStyle =
    typeof parsed.headingStyle === "string" &&
    (VALID_HEADING_STYLES as readonly string[]).includes(parsed.headingStyle)
      ? (parsed.headingStyle as ThemeHeadingStyle)
      : base.headingStyle;

  const rawMargins = isPlainRecord(parsed.marginsCm) ? parsed.marginsCm : {};
  const headHeightPt =
    typeof rawMargins.headHeightPt === "number"
      ? clampNumber(
          rawMargins.headHeightPt,
          12,
          48,
          base.marginsCm.headHeightPt ?? 15,
          1,
        )
      : base.marginsCm.headHeightPt;

  const marginsCm: ThemeMarginsCm = {
    top: clampNumber(
      typeof rawMargins.top === "number" ? rawMargins.top : base.marginsCm.top,
      0.5,
      6,
      base.marginsCm.top,
    ),
    bottom: clampNumber(
      typeof rawMargins.bottom === "number"
        ? rawMargins.bottom
        : base.marginsCm.bottom,
      0.5,
      6,
      base.marginsCm.bottom,
    ),
    left: clampNumber(
      typeof rawMargins.left === "number"
        ? rawMargins.left
        : base.marginsCm.left,
      0.5,
      6,
      base.marginsCm.left,
    ),
    right: clampNumber(
      typeof rawMargins.right === "number"
        ? rawMargins.right
        : base.marginsCm.right,
      0.5,
      6,
      base.marginsCm.right,
    ),
    ...(headHeightPt !== undefined ? { headHeightPt } : {}),
  };

  const rawFonts = isPlainRecord(parsed.fonts) ? parsed.fonts : {};
  const headingsFont =
    typeof rawFonts.headings === "string"
      ? rawFonts.headings.trim() === ""
        ? ""
        : sanitizeIdentifierName(rawFonts.headings, "")
      : base.fonts.headings;
  const mathFont =
    typeof rawFonts.math === "string"
      ? rawFonts.math.trim() === ""
        ? "latex-default"
        : sanitizeIdentifierName(rawFonts.math, "latex-default")
      : base.fonts.math;

  const fonts: ThemeFontsConfig = {
    main: sanitizeIdentifierName(
      typeof rawFonts.main === "string" ? rawFonts.main : base.fonts.main,
      base.fonts.main,
    ),
    sans: sanitizeIdentifierName(
      typeof rawFonts.sans === "string" ? rawFonts.sans : base.fonts.sans,
      base.fonts.sans,
    ),
    mono: sanitizeIdentifierName(
      typeof rawFonts.mono === "string" ? rawFonts.mono : base.fonts.mono,
      base.fonts.mono,
    ),
    arabic: sanitizeIdentifierName(
      typeof rawFonts.arabic === "string" ? rawFonts.arabic : base.fonts.arabic,
      base.fonts.arabic,
    ),
    ...(headingsFont !== undefined ? { headings: headingsFont } : {}),
    ...(mathFont !== undefined ? { math: mathFont } : {}),
  };

  const rawPalette = isPlainRecord(parsed.palette) ? parsed.palette : {};
  const palette: ThemePaletteConfig = {
    primary: `#${normalizeHexColor(typeof rawPalette.primary === "string" ? rawPalette.primary : base.palette.primary, base.palette.primary)}`,
    accent: `#${normalizeHexColor(typeof rawPalette.accent === "string" ? rawPalette.accent : base.palette.accent, base.palette.accent)}`,
    text: `#${normalizeHexColor(typeof rawPalette.text === "string" ? rawPalette.text : base.palette.text, base.palette.text)}`,
    muted: `#${normalizeHexColor(typeof rawPalette.muted === "string" ? rawPalette.muted : base.palette.muted, base.palette.muted)}`,
    surface: `#${normalizeHexColor(typeof rawPalette.surface === "string" ? rawPalette.surface : base.palette.surface, base.palette.surface)}`,
    border: `#${normalizeHexColor(typeof rawPalette.border === "string" ? rawPalette.border : base.palette.border, base.palette.border)}`,
  };

  const rawHf = isPlainRecord(parsed.headerFooter) ? parsed.headerFooter : {};
  const cleanSingleLine = (v: unknown, fb: string): string =>
    typeof v === "string"
      ? v.replace(/[\r\n\x00-\x1f\x7f]/g, " ").trim().slice(0, 200)
      : fb;

  const headerCenter =
    typeof rawHf.headerCenter === "string"
      ? cleanSingleLine(rawHf.headerCenter, "")
      : base.headerFooter.headerCenter;
  const footerLeft =
    typeof rawHf.footerLeft === "string"
      ? cleanSingleLine(rawHf.footerLeft, "")
      : base.headerFooter.footerLeft;
  const footerRight =
    typeof rawHf.footerRight === "string"
      ? cleanSingleLine(rawHf.footerRight, "")
      : base.headerFooter.footerRight;
  const footRulePt =
    typeof rawHf.footRulePt === "number"
      ? clampNumber(rawHf.footRulePt, 0, 3, 0, 2)
      : base.headerFooter.footRulePt;
  const twoside =
    typeof rawHf.twoside === "boolean"
      ? rawHf.twoside
      : base.headerFooter.twoside;

  const headerFooter: ThemeHeaderFooterConfig = {
    enabled:
      typeof rawHf.enabled === "boolean"
        ? rawHf.enabled
        : base.headerFooter.enabled,
    headerLeft: cleanSingleLine(rawHf.headerLeft, base.headerFooter.headerLeft),
    ...(headerCenter !== undefined ? { headerCenter } : {}),
    headerRight: cleanSingleLine(
      rawHf.headerRight,
      base.headerFooter.headerRight,
    ),
    ...(footerLeft !== undefined ? { footerLeft } : {}),
    footerCenter: cleanSingleLine(
      rawHf.footerCenter,
      base.headerFooter.footerCenter,
    ),
    ...(footerRight !== undefined ? { footerRight } : {}),
    headRulePt: clampNumber(
      typeof rawHf.headRulePt === "number"
        ? rawHf.headRulePt
        : base.headerFooter.headRulePt,
      0,
      3,
      base.headerFooter.headRulePt,
      2,
    ),
    ...(footRulePt !== undefined ? { footRulePt } : {}),
    ...(twoside !== undefined ? { twoside } : {}),
  };

  const rawCallouts = isPlainRecord(parsed.callouts) ? parsed.callouts : {};
  const borderStyle =
    rawCallouts.borderStyle === "framed" ||
    rawCallouts.borderStyle === "left-bar" ||
    rawCallouts.borderStyle === "minimal"
      ? rawCallouts.borderStyle
      : base.callouts.borderStyle;

  const callouts: ThemeCalloutConfig = {
    enabled:
      typeof rawCallouts.enabled === "boolean"
        ? rawCallouts.enabled
        : base.callouts.enabled,
    borderRadiusMm: clampNumber(
      typeof rawCallouts.borderRadiusMm === "number"
        ? rawCallouts.borderRadiusMm
        : base.callouts.borderRadiusMm,
      0,
      10,
      base.callouts.borderRadiusMm,
      1,
    ),
    ruleWidthPt: clampNumber(
      typeof rawCallouts.ruleWidthPt === "number"
        ? rawCallouts.ruleWidthPt
        : base.callouts.ruleWidthPt,
      0.2,
      4,
      base.callouts.ruleWidthPt,
      2,
    ),
    ...(borderStyle !== undefined ? { borderStyle } : {}),
  };

  const rawLangs = isPlainRecord(parsed.languages) ? parsed.languages : {};
  const rawMainLang =
    typeof rawLangs.main === "string" &&
    (VALID_LANGUAGES as readonly string[]).includes(rawLangs.main)
      ? (rawLangs.main as ThemeLanguageCode)
      : base.languages.main;
  const rawSecLangs: ThemeLanguageCode[] = Array.isArray(rawLangs.secondary)
    ? rawLangs.secondary.filter(
        (l): l is ThemeLanguageCode =>
          typeof l === "string" &&
          (VALID_LANGUAGES as readonly string[]).includes(l),
      )
    : base.languages.secondary;
  const normalizedLangs = normalizeLanguages({
    main: rawMainLang,
    secondary: rawSecLangs,
  });
  const langOut: ThemeLanguageConfig = {
    main: normalizedLangs.main,
    secondary: normalizedLangs.secondary,
    ...(typeof rawLangs.autoScriptDetect === "boolean"
      ? { autoScriptDetect: rawLangs.autoScriptDetect }
      : base.languages.autoScriptDetect !== undefined
        ? { autoScriptDetect: base.languages.autoScriptDetect }
        : {}),
    ...(rawLangs.arabicDigits === "western" ||
    rawLangs.arabicDigits === "eastern"
      ? { arabicDigits: rawLangs.arabicDigits }
      : base.languages.arabicDigits !== undefined
        ? { arabicDigits: base.languages.arabicDigits }
        : {}),
  };

  const beamerTheme =
    typeof parsed.beamerTheme === "string"
      ? sanitizeIdentifierName(parsed.beamerTheme, base.beamerTheme ?? "Madrid")
      : base.beamerTheme;
  const beamerColorTheme =
    typeof parsed.beamerColorTheme === "string"
      ? sanitizeIdentifierName(
          parsed.beamerColorTheme,
          base.beamerColorTheme ?? "default",
        )
      : base.beamerColorTheme;

  const minimalOutput =
    typeof parsed.minimalOutput === "boolean"
      ? parsed.minimalOutput
      : base.minimalOutput;
  const injectionMode =
    parsed.injectionMode === "external_file" ||
    parsed.injectionMode === "inline_preamble"
      ? parsed.injectionMode
      : base.injectionMode;
  const customMarginsEnabled =
    typeof parsed.customMarginsEnabled === "boolean"
      ? parsed.customMarginsEnabled
      : base.customMarginsEnabled;

  const colorOverrides =
    parseColorOverrides(parsed.colorOverrides) ?? base.colorOverrides;
  const headingsGranular = parseHeadingsGranular(
    parsed.headingsGranular,
    base.headingsGranular,
  );
  const theorems = parseTheoremsConfig(parsed.theorems, base.theorems);
  const typography = parseTypographyConfig(parsed.typography, base.typography);
  const components = parseDocumentComponentsConfig(
    parsed.components,
    base.components,
  );

  let customSwatches: Record<string, string> | undefined = base.customSwatches;
  if (isPlainRecord(parsed.customSwatches)) {
    const swOut: Record<string, string> = {};
    for (const [rawKey, rawVal] of Object.entries(parsed.customSwatches)) {
      if (
        /^wathiqaSwatch[0-9]{1,3}$/.test(rawKey) &&
        typeof rawVal === "string"
      ) {
        swOut[rawKey] = `#${normalizeHexColor(rawVal, "1E3A5F")}`;
      }
    }
    if (Object.keys(swOut).length > 0) {
      customSwatches = swOut;
    }
  }

  let headingDecorations: HeadingDecorationsMap | undefined =
    base.headingDecorations;
  if (isPlainRecord(parsed.headingDecorations)) {
    const decoOut: HeadingDecorationsMap = {};
    for (const lvl of ALL_HEADING_DECORATION_LEVELS) {
      const cand = parsed.headingDecorations[lvl];
      if (!isPlainRecord(cand)) continue;
      const numShape: HeadingNumShape =
        typeof cand.numShape === "string" &&
        (VALID_HEADING_NUM_SHAPES as readonly string[]).includes(cand.numShape)
          ? (cand.numShape as HeadingNumShape)
          : "none";
      const boxStyle: HeadingBoxStyle =
        typeof cand.boxStyle === "string" &&
        (VALID_HEADING_BOX_STYLES as readonly string[]).includes(cand.boxStyle)
          ? (cand.boxStyle as HeadingBoxStyle)
          : "none";
      const lineStyle: HeadingLineStyle =
        typeof cand.lineStyle === "string" &&
        (VALID_HEADING_LINE_STYLES as readonly string[]).includes(cand.lineStyle)
          ? (cand.lineStyle as HeadingLineStyle)
          : "none";
      const align: HeadingAlign | undefined =
        typeof cand.align === "string" &&
        (VALID_HEADING_ALIGNS as readonly string[]).includes(cand.align)
          ? (cand.align as HeadingAlign)
          : undefined;
      const accentColor = normalizeOptionalHexColor(cand.accentColor);
      const secondaryColor = normalizeOptionalHexColor(cand.secondaryColor);
      const textColor = normalizeOptionalHexColor(cand.textColor);
      const numTextColor = normalizeOptionalHexColor(cand.numTextColor);
      const prefixLabel =
        typeof cand.prefixLabel === "string"
          ? cand.prefixLabel.replace(/[{}\\%#$^_~\r\n]/g, "").slice(0, 32)
          : undefined;
      const cornerRadiusMm =
        typeof cand.cornerRadiusMm === "number"
          ? clampNumber(cand.cornerRadiusMm, 0, 8, 2, 1)
          : undefined;
      const parsedSpec: HeadingDecorationSpec = {
        enabled: Boolean(cand.enabled),
        numShape,
        boxStyle,
        lineStyle,
        ...(accentColor ? { accentColor } : {}),
        ...(secondaryColor ? { secondaryColor } : {}),
        ...(textColor ? { textColor } : {}),
        ...(numTextColor ? { numTextColor } : {}),
        ...(prefixLabel !== undefined ? { prefixLabel } : {}),
        ...(typeof cand.dropShadow === "boolean" ? { dropShadow: cand.dropShadow } : {}),
        ...(cornerRadiusMm !== undefined ? { cornerRadiusMm } : {}),
        ...(align ? { align } : {}),
      };
      decoOut[lvl] = parsedSpec;
    }
    if (Object.keys(decoOut).length > 0) {
      headingDecorations = decoOut;
    }
  }

  let customTikzHeadings: CustomTikzHeadingsMap | undefined =
    base.customTikzHeadings;
  if (isPlainRecord(parsed.customTikzHeadings)) {
    const out: CustomTikzHeadingsMap = {};
    for (const lvl of ALL_TIKZ_HEADING_LEVELS) {
      const candidate = parsed.customTikzHeadings[lvl];
      if (isPlainRecord(candidate)) {
        try {
          out[lvl] = parseWfigJson(JSON.stringify(candidate));
        } catch {
          // Ignore invalid figure entry
        }
      }
    }
    if (Object.keys(out).length > 0) {
      customTikzHeadings = out;
    }
  }

  const tikzNumbering = parseTikzNumberingConfig(
    parsed.tikzNumbering,
    base.palette.primary,
    base.tikzNumbering,
  );

  const parseDepthCounter = (
    rawVal: unknown,
    fallbackVal: number | undefined,
  ): number | undefined => {
    if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      return Math.round(Math.min(5, Math.max(-1, rawVal)));
    }
    return fallbackVal;
  };
  const secnumdepth = parseDepthCounter(parsed.secnumdepth, base.secnumdepth);
  const tocdepth = parseDepthCounter(parsed.tocdepth, base.tocdepth);

  const toc: ThemeTocConfig | undefined = parseTocConfig(parsed.toc, base.toc);
  const pageFrame: ThemePageFrameConfig | undefined = parsePageFrameConfig(
    parsed.pageFrame,
    base.pageFrame,
  );

  return {
    schemaVersion: 1,
    profile,
    name: sanitizeCommentText(
      typeof parsed.name === "string" ? parsed.name : base.name,
      base.name,
    ),
    documentKind,
    paper,
    marginsCm,
    fonts,
    palette,
    lineSpacing,
    headingStyle,
    headerFooter,
    callouts,
    languages: langOut,
    printMonochrome:
      typeof parsed.printMonochrome === "boolean"
        ? parsed.printMonochrome
        : base.printMonochrome,
    ...(beamerTheme !== undefined ? { beamerTheme } : {}),
    ...(beamerColorTheme !== undefined ? { beamerColorTheme } : {}),
    ...(minimalOutput !== undefined ? { minimalOutput } : {}),
    ...(injectionMode !== undefined ? { injectionMode } : {}),
    ...(customMarginsEnabled !== undefined ? { customMarginsEnabled } : {}),
    ...(colorOverrides !== undefined ? { colorOverrides } : {}),
    ...(headingsGranular !== undefined ? { headingsGranular } : {}),
    ...(theorems !== undefined ? { theorems } : {}),
    ...(typography !== undefined ? { typography } : {}),
    ...(components !== undefined ? { components } : {}),
    ...(customSwatches !== undefined ? { customSwatches } : {}),
    ...(headingDecorations !== undefined ? { headingDecorations } : {}),
    ...(customTikzHeadings !== undefined ? { customTikzHeadings } : {}),
    ...(tikzNumbering !== undefined ? { tikzNumbering } : {}),
    ...(secnumdepth !== undefined ? { secnumdepth } : {}),
    ...(tocdepth !== undefined ? { tocdepth } : {}),
    ...(toc !== undefined ? { toc } : {}),
    ...(pageFrame !== undefined ? { pageFrame } : {}),
  };
}

/**
 * Vérifie la protection `wathiqa-hash` d'un fichier `wathiqa-theme.tex` existant (Principe 4 / S10).
 * Un fichier modifié manuellement ne doit JAMAIS être écrasé sans confirmation explicite.
 */
export function checkThemeFileProtection(
  existingTexContent: string | null,
): ThemeProtectionReport {
  if (existingTexContent === null || existingTexContent.trim().length === 0) {
    return { status: "missing", check: null };
  }
  const check = verifyGeneratedLatex(existingTexContent);
  return {
    status:
      check.hasHeader && check.isUntouched ? "untouched" : "modified_manually",
    check,
  };
}

function findUncommentedBeginDocumentIndex(texSource: string): number {
  let pos = 0;
  while (pos < texSource.length) {
    const idx = texSource.indexOf("\\begin{document}", pos);
    if (idx === -1) {
      return -1;
    }
    const lineStart = texSource.lastIndexOf("\n", idx) + 1;
    const prefix = texSource.slice(lineStart, idx);
    let commented = false;
    for (let i = 0; i < prefix.length; i++) {
      if (prefix[i] === "%") {
        let backslashes = 0;
        let j = i - 1;
        while (j >= 0 && prefix[j] === "\\") {
          backslashes++;
          j--;
        }
        if (backslashes % 2 === 0) {
          commented = true;
          break;
        }
      }
    }
    if (!commented) {
      return idx;
    }
    pos = idx + 16;
  }
  return -1;
}

/**
 * Retire tout bloc `% [wathiqa-theme:start] ... % [wathiqa-theme:end]` du préambule
 * tout en préservant les fins de ligne `LF` ou `CRLF`.
 */
export function removeInlineThemeFromPreamble(texSource: string): string {
  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  const normalized = texSource.replace(/\r\n/g, "\n");
  const startIdx = normalized.indexOf(WATHIQA_INLINE_THEME_START);
  if (startIdx === -1) {
    return texSource;
  }
  const endIdx = normalized.indexOf(WATHIQA_INLINE_THEME_END, startIdx);
  if (endIdx === -1) {
    return texSource;
  }
  let cutEnd = endIdx + WATHIQA_INLINE_THEME_END.length;
  while (normalized[cutEnd] === "\n") {
    cutEnd++;
  }
  const before = normalized.slice(0, startIdx);
  const after = normalized.slice(cutEnd);
  const rebuilt = `${before}${after}`;
  return nl === "\r\n" ? rebuilt.replace(/\n/g, "\r\n") : rebuilt;
}

function sanitizeThemeRelPath(raw: string, fallback = "wathiqa-theme.tex"): string {
  const norm = raw.replace(/\\/g, "/").trim().replace(/^\/+/, "");
  if (!norm || norm.includes("..")) return fallback;
  const parts = norm
    .split("/")
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, ""))
    .filter((seg) => seg.length > 0 && seg !== ".");
  return parts.length > 0 ? parts.join("/") : fallback;
}

/**
 * Retire toute directive non commentée `\input{wathiqa-theme.tex}` ou `\input{<stem>/<stem>-theme.tex}` du préambule.
 */
export function removeThemeInputFromDocument(
  texSource: string,
  themeFile = "wathiqa-theme.tex",
): string {
  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  const cleanName = sanitizeThemeRelPath(themeFile, "wathiqa-theme.tex");
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const inputLineRe = new RegExp(
    `^\\s*\\\\input\\{\\s*(?:(?:\\./)?${escaped}|(?:\\.wathiqa/)?wathiqa-theme\\.tex|[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+-theme\\.tex)\\s*\\}\\s*$`,
  );

  const lines = texSource.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let removed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (inputLineRe.test(line)) {
      removed = true;
      if (out.length > 0 && lines[i + 1] === "") {
        i++;
      }
      continue;
    }
    out.push(line);
  }

  if (!removed) {
    return texSource;
  }
  return out.join(nl);
}

/**
 * Injecte directement le corps LaTeX du thème dans le préambule entre
 * `% [wathiqa-theme:start]` et `% [wathiqa-theme:end]`, en retirant
 * automatiquement un éventuel `\input{wathiqa-theme.tex}`.
 */
export function injectInlineThemeInPreamble(
  texSource: string,
  texBody: string,
  themeFile = "wathiqa-theme.tex",
): string {
  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  const withoutExternal = removeThemeInputFromDocument(texSource, themeFile);
  const withoutOldInline = removeInlineThemeFromPreamble(withoutExternal);
  const cleanBody = texBody.replace(/\r\n/g, "\n").trim();
  const block = [
    WATHIQA_INLINE_THEME_START,
    ...cleanBody.split("\n"),
    WATHIQA_INLINE_THEME_END,
  ].join(nl);

  const beginDocIdx = findUncommentedBeginDocumentIndex(withoutOldInline);
  if (beginDocIdx !== -1) {
    const before = withoutOldInline.slice(0, beginDocIdx);
    const after = withoutOldInline.slice(beginDocIdx);
    const sep = before.endsWith("\n") ? "" : nl;
    return `${before}${sep}${block}${nl}${nl}${after}`;
  }

  const sep =
    withoutOldInline.endsWith("\n") || withoutOldInline.length === 0 ? "" : nl;
  return `${withoutOldInline}${sep}${block}${nl}`;
}

/**
 * Insère `\input{wathiqa-theme.tex}` dans le préambule juste avant `\begin{document}`
 * s'il n'y est pas déjà présent. Opération idempotente, tolérante aux commentaires
 * et conservant fidèlement `LF`/`CRLF`.
 */
export function ensureThemeInputInDocument(
  texSource: string,
  themeFile = "wathiqa-theme.tex",
): string {
  const withoutInline = removeInlineThemeFromPreamble(texSource);
  const cleanName = sanitizeThemeRelPath(themeFile, "wathiqa-theme.tex");
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nl = withoutInline.includes("\r\n") ? "\r\n" : "\n";
  const directive = `\\input{${cleanName}}`;
  const alreadyIncluded = new RegExp(`\\\\input\\{\\s*${escaped}\\s*\\}`).test(
    withoutInline,
  );
  if (alreadyIncluded) {
    return withoutInline;
  }
  const legacyOrOtherRe =
    /\\input\{\s*(?:(?:\.wathiqa\/)?wathiqa-theme\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-theme\.tex)\s*\}/g;
  if (legacyOrOtherRe.test(withoutInline)) {
    return withoutInline.replace(legacyOrOtherRe, directive);
  }
  const beginDocIdx = findUncommentedBeginDocumentIndex(withoutInline);
  if (beginDocIdx !== -1) {
    const before = withoutInline.slice(0, beginDocIdx);
    const after = withoutInline.slice(beginDocIdx);
    const sep = before.endsWith("\n") ? "" : nl;
    return `${before}${sep}${directive}${nl}${nl}${after}`;
  }

  const sep =
    withoutInline.endsWith("\n") || withoutInline.length === 0 ? "" : nl;
  return `${withoutInline}${sep}${directive}${nl}`;
}
