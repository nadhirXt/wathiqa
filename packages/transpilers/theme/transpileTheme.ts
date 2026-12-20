import { emitDocumentComponentsLatex } from "../components/transpileDocumentComponents.ts";
import { verifyGeneratedLatex, wrapGeneratedLatex } from "../hash/guard.ts";
import {
  emitBeamerThemeSection,
  emitCalloutsAndTheoremsSection,
  emitColorPaletteSection,
  emitHeaderFooterSection,
} from "./blocks.ts";
import {
  ALL_HEADING_DECORATION_LEVELS,
  defaultHeadingDecoration,
  hasAnyActiveHeadingDecoration,
  HEADING_DECORATION_STARTERS,
  headingDecorationToTikzFigure,
  isActiveHeadingDecoration,
  VALID_HEADING_BOX_STYLES,
  VALID_HEADING_LINE_STYLES,
  VALID_HEADING_NUM_SHAPES,
} from "./headingDecorations.ts";
import { emitHeadingsSection } from "./headings.ts";
import { emitTikzNumberingSection } from "./numbering.ts";
import {
  pageFrameExtensionHook,
  VALID_PAGE_FRAME_BADGE_STYLES,
  VALID_PAGE_FRAME_BORDER_STYLES,
} from "./pageFrame.ts";
import {
  copyHeadingDecorationsToToc,
  defaultTocHeaderDecoration,
  defaultTocLevelDecoration,
  getTocPresetDefaults,
  hasAdvancedTocCustomization,
  isActiveTocHeaderDecoration,
  isActiveTocLevelDecoration,
  TOC_HEADER_STARTERS,
  TOC_LEVEL_STARTERS,
  tocExtensionHook,
  tocHeaderDecorationToTikzFigure,
  tocLevelDecorationToTikzFigure,
  VALID_TOC_BADGE_SHAPES,
  VALID_TOC_FONT_SIZES,
  VALID_TOC_HEADER_STYLES,
  VALID_TOC_LEADER_STYLES,
  VALID_TOC_PRESETS,
} from "./toc.ts";
import {
  DEFAULT_THEME_SOURCE_PATH,
  LATEX_ORIGINAL_MAIN_FONT,
  LATEX_ORIGINAL_MONO_FONT,
  LATEX_ORIGINAL_SANS_FONT,
  MONOCHROME_PALETTE,
} from "./presets.ts";
import {
  clampNumber,
  emitFineTypographySection,
  emitLanguagesAndFontsSection,
  emitLayoutAndSpacingSection,
  normalizeHexColor,
  normalizeLanguages,
  resolveEffectiveMathFont,
  sanitizeCommentText,
  sanitizeIdentifierName,
} from "./typography.ts";
import type {
  HeadingLevelId,
  ThemeExtensionHook,
  ThemeExtensionSlotId,
  ThemeTranspileContext,
  TranspiledThemeResult,
  TranspileThemeOptions,
  WathiqaThemeConfig,
} from "./types.ts";

// Ré-export complet de l'API publique pour préserver 100 % de compatibilité
// avec `packages/transpilers/index.ts` et les imports directs existants.
export * from "./types.ts";
export {
  ACADEMIC_PRESET_IDS,
  ALL_THEME_PRESET_IDS,
  createThemePreset,
  defaultHeadingLevelStyle,
  LATEX_ORIGINAL_MAIN_FONT,
  LATEX_ORIGINAL_MATH_FONT,
  LATEX_ORIGINAL_MONO_FONT,
  LATEX_ORIGINAL_SANS_FONT,
  PAIRED_MATH_FONTS,
  THEME_PRESET_IDS,
  WATHIQA_INLINE_THEME_END,
  WATHIQA_INLINE_THEME_START,
} from "./presets.ts";
export {
  clampNumber,
  normalizeHexColor,
  normalizeLanguages,
  resolveEffectiveMathFont,
  sanitizeCommentText,
  sanitizeHeaderFooterText,
  sanitizeIdentifierName,
} from "./typography.ts";
export {
  buildThemeColorRegistry,
  ensureNamedThemeColorsForHexList,
} from "./blocks.ts";
export {
  ALL_HEADING_DECORATION_LEVELS,
  defaultHeadingDecoration,
  hasAnyActiveHeadingDecoration,
  HEADING_DECORATION_STARTERS,
  headingDecorationToTikzFigure,
  isActiveHeadingDecoration,
  VALID_HEADING_BOX_STYLES,
  VALID_HEADING_LINE_STYLES,
  VALID_HEADING_NUM_SHAPES,
};
export {
  copyHeadingDecorationsToToc,
  defaultTocHeaderDecoration,
  defaultTocLevelDecoration,
  getTocPresetDefaults,
  hasAdvancedTocCustomization,
  isActiveTocHeaderDecoration,
  isActiveTocLevelDecoration,
  TOC_HEADER_STARTERS,
  TOC_LEVEL_STARTERS,
  tocExtensionHook,
  tocHeaderDecorationToTikzFigure,
  tocLevelDecorationToTikzFigure,
  VALID_TOC_BADGE_SHAPES,
  VALID_TOC_FONT_SIZES,
  VALID_TOC_HEADER_STYLES,
  VALID_TOC_LEADER_STYLES,
  VALID_TOC_PRESETS,
};
export {
  pageFrameExtensionHook,
  VALID_PAGE_FRAME_BADGE_STYLES,
  VALID_PAGE_FRAME_BORDER_STYLES,
};
export {
  checkThemeFileProtection,
  ensureThemeInputInDocument,
  injectInlineThemeInPreamble,
  parseThemeConfig,
  removeInlineThemeFromPreamble,
  removeThemeInputFromDocument,
  serializeThemeConfig,
} from "./serializer.ts";

/**
 * Registre extensible des modules additionnels exécutés lors de la transpilation :
 * brancher ici `tocExtensionHook` (`T3.6` — `toc.ts`) et `pageFrameExtensionHook`
 * (`T3.7` — `pageFrame.ts`) sans modifier l'assembleur central.
 */
export const DEFAULT_THEME_EXTENSIONS: readonly ThemeExtensionHook[] = [
  tocExtensionHook,
  pageFrameExtensionHook,
];

const GRANULAR_HEADING_LEVELS: readonly HeadingLevelId[] = [
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
];

function buildThemeTranspileContext(
  config: WathiqaThemeConfig,
): ThemeTranspileContext {
  const isBeamer = config.documentKind === "beamer";
  const supportsChapters =
    config.documentKind === "report" || config.documentKind === "book";
  const isMinimal = config.minimalOutput === true;
  const langs = normalizeLanguages(config.languages);
  const packages = new Set<string>(["iftex"]);

  const effectivePalette = config.printMonochrome
    ? MONOCHROME_PALETTE
    : config.palette;
  const overrides = config.printMonochrome ? undefined : config.colorOverrides;

  const colors = {
    primaryHex: normalizeHexColor(effectivePalette.primary, "#003A70"),
    accentHex: normalizeHexColor(effectivePalette.accent, "#D49B15"),
    textHex: normalizeHexColor(
      overrides?.bodyText ?? effectivePalette.text,
      "#0F172A",
    ),
    mutedHex: normalizeHexColor(effectivePalette.muted, "#475569"),
    surfaceHex: normalizeHexColor(effectivePalette.surface, "#F5F8FC"),
    borderHex: normalizeHexColor(effectivePalette.border, "#CBD5E1"),
  };

  const mainFont = sanitizeIdentifierName(
    config.fonts.main,
    isMinimal ? LATEX_ORIGINAL_MAIN_FONT : "FreeSerif",
  );
  const sansFont = sanitizeIdentifierName(
    config.fonts.sans,
    isMinimal ? LATEX_ORIGINAL_SANS_FONT : "FreeSans",
  );
  const monoFont = sanitizeIdentifierName(
    config.fonts.mono,
    isMinimal ? LATEX_ORIGINAL_MONO_FONT : "DejaVu Sans Mono",
  );
  const arabicFont = sanitizeIdentifierName(config.fonts.arabic, "Amiri");
  const headingsFont =
    config.fonts.headings && config.fonts.headings.trim()
      ? sanitizeIdentifierName(config.fonts.headings, "")
      : "";
  const mathFont = resolveEffectiveMathFont(config.fonts.math, mainFont);

  const customLevelFonts: Partial<Record<HeadingLevelId, string>> = {};
  if (config.headingsGranular?.mode === "granular") {
    for (const lvl of GRANULAR_HEADING_LEVELS) {
      const cf = config.headingsGranular.levels[lvl]?.customFont?.trim();
      if (config.headingsGranular.levels[lvl]?.fontRole === "custom" && cf) {
        const clean = sanitizeIdentifierName(cf, "");
        if (clean) {
          customLevelFonts[lvl] = clean;
        }
      }
    }
  }
  const hasCustomGranularFont = Object.keys(customLevelFonts).length > 0;

  const isPureOriginalLatexFonts =
    mainFont === LATEX_ORIGINAL_MAIN_FONT &&
    sansFont === LATEX_ORIGINAL_SANS_FONT &&
    monoFont === LATEX_ORIGINAL_MONO_FONT &&
    !headingsFont &&
    !mathFont &&
    !hasCustomGranularFont;

  const needsUnicodeFonts =
    langs.hasArabic ||
    (!isPureOriginalLatexFonts && isMinimal) ||
    Boolean(mathFont) ||
    Boolean(headingsFont) ||
    hasCustomGranularFont;

  const hasHeadingColorOverrides = Boolean(
    overrides?.partHeading ||
      overrides?.chapterHeading ||
      overrides?.sectionHeading ||
      overrides?.subsectionHeading ||
      overrides?.subsubsectionHeading ||
      overrides?.paragraphHeading ||
      overrides?.subparagraphHeading ||
      overrides?.headingRule,
  );
  const hasHeadingDecorations =
    !isBeamer && hasAnyActiveHeadingDecoration(config.headingDecorations);
  const hasCustomTikzHeadings = Boolean(
    !isBeamer &&
      config.customTikzHeadings &&
      Object.values(config.customTikzHeadings).some(
        (spec) => spec && spec.nodes.length > 0,
      ),
  );
  const headingsMode = config.headingsGranular?.mode ?? "preset";
  const willEmitTitlesec =
    !isBeamer &&
    (headingsMode !== "latex-default" ||
      hasHeadingColorOverrides ||
      Boolean(headingsFont) ||
      hasHeadingDecorations ||
      hasCustomTikzHeadings);
  const willEmitTheoremsTcb = config.theorems?.mode === "tcolorbox-academic";

  return {
    config,
    isBeamer,
    supportsChapters,
    isMinimal,
    langs,
    effectivePalette,
    overrides,
    colors,
    fonts: {
      main: mainFont,
      sans: sansFont,
      mono: monoFont,
      arabic: arabicFont,
      headings: headingsFont,
      math: mathFont,
      customLevelFonts,
      isPureOriginalLatexFonts,
      needsUnicodeFonts,
    },
    margins: {
      top: clampNumber(config.marginsCm.top, 0.5, 6, 2.5),
      bottom: clampNumber(config.marginsCm.bottom, 0.5, 6, 2.5),
      left: clampNumber(config.marginsCm.left, 0.5, 6, 2.5),
      right: clampNumber(config.marginsCm.right, 0.5, 6, 2.5),
      headHeightPt: clampNumber(
        config.marginsCm.headHeightPt ?? 15,
        12,
        48,
        15,
        1,
      ),
    },
    flags: {
      hasHeadingDecorations,
      hasCustomTikzHeadings,
      headingsMode,
      willEmitTitlesec,
      willEmitTheoremsTcb,
    },
    packages,
  };
}

function runExtensionsForSlot(
  extensions: readonly ThemeExtensionHook[],
  slot: ThemeExtensionSlotId,
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  for (const hook of extensions) {
    if (hook.slot === slot) {
      hook.emit(ctx, lines);
    }
  }
}

/**
 * Transpileur pur et déterministe : `.wathiqa/theme.json` -> `wathiqa-theme.tex`.
 * Orchestre les modules indépendants (`typography`, `blocks`, `headings`, `numbering`,
 * `components` et hooks extensibles `toc.ts` / `pageFrame.ts`) et protège la sortie par `wathiqa-hash`.
 */
export function transpileThemeToLatex(
  config: WathiqaThemeConfig,
  sourcePath = DEFAULT_THEME_SOURCE_PATH,
  options?: TranspileThemeOptions,
): TranspiledThemeResult {
  const ctx = buildThemeTranspileContext(config);
  const extensions = options?.extensions
    ? [
        ...DEFAULT_THEME_EXTENSIONS.filter(
          (def) => !options.extensions!.some((ext) => ext.id === def.id),
        ),
        ...options.extensions,
      ]
    : DEFAULT_THEME_EXTENSIONS;

  const lines: string[] = [
    `% Profil Wathiqa : ${sanitizeCommentText(config.name, config.profile)} (${config.profile}${config.printMonochrome ? " · N&B" : ""})`,
    "\\usepackage{iftex}",
    "",
  ];

  emitLanguagesAndFontsSection(ctx, lines);
  emitLayoutAndSpacingSection(ctx, lines);
  emitColorPaletteSection(ctx, lines);

  if (ctx.isBeamer) {
    emitBeamerThemeSection(ctx, lines);
  } else {
    emitHeaderFooterSection(ctx, lines);
    emitHeadingsSection(ctx, lines);
    emitTikzNumberingSection(ctx, lines);
    runExtensionsForSlot(extensions, "after-headings", ctx, lines);
  }

  emitCalloutsAndTheoremsSection(ctx, lines);
  runExtensionsForSlot(extensions, "after-blocks", ctx, lines);

  emitFineTypographySection(ctx, lines);

  if (config.components && !ctx.isBeamer) {
    const compLines = emitDocumentComponentsLatex(
      config.components,
      ctx.supportsChapters,
      ctx.packages,
    );
    if (compLines.length > 0) {
      lines.push(...compLines);
    }
  }
  runExtensionsForSlot(extensions, "after-components", ctx, lines);

  const texBody = lines.join("\n");
  const texWithHeader = wrapGeneratedLatex(
    sanitizeCommentText(sourcePath, DEFAULT_THEME_SOURCE_PATH),
    texBody,
  );
  const verified = verifyGeneratedLatex(texWithHeader);

  return {
    texWithHeader,
    texBody,
    contentHash: verified.actualHash,
    requiresUnicodeEngine: ctx.fonts.needsUnicodeFonts,
    packagesUsed: Array.from(ctx.packages).sort(),
  };
}
