import type { GeneratedHeaderCheck } from "../hash/guard.ts";
import type { ThemeDocumentComponentsConfig } from "../components/transpileDocumentComponents.ts";
import type {
  CustomTikzHeadingsMap,
  TikzNumberingDecorationConfig,
} from "../tikz/tikzDecorations.ts";
import type { WathiqaFigureSpec } from "../tikz/transpileTikz.ts";

export type LegacyThemeProfileId =
  | "academic"
  | "corporate"
  | "print-bw"
  | "beamer";

export type AcademicThemeProfileId =
  | "latex-classic"
  | "thesis"
  | "ieee-acm"
  | "book-academic";

export type ThemeProfileId = LegacyThemeProfileId | AcademicThemeProfileId;
export type ThemeDocumentKind = "article" | "report" | "book" | "beamer";
export type ThemePaperSize = "a4paper" | "letterpaper";
export type ThemeLanguageCode = "french" | "english" | "arabic";
export type ThemeLineSpacing = "single" | "onehalf" | "double";
export type ThemeHeadingStyle = "classic" | "accent-bar" | "minimal";
export type ThemeInjectionMode = "external_file" | "inline_preamble";

export type HeadingLevelId =
  | "part"
  | "chapter"
  | "section"
  | "subsection"
  | "subsubsection"
  | "paragraph"
  | "subparagraph";

export type AcademicChapterVisualStyle =
  | "classic"
  | "giant-number"
  | "color-banner"
  | "double-rule"
  | "academic-frame"
  | "left-bar";

export type ParagraphHeadingMode = "runin" | "hang" | "accent";

export type HeadingFontRole = "inherit" | "serif" | "sans" | "custom";
export type HeadingLatexSize =
  | "Huge"
  | "huge"
  | "LARGE"
  | "Large"
  | "large"
  | "normalsize";
export type HeadingAlign = "left" | "center" | "right";
export type HeadingNumberingStyle = "arabic" | "roman" | "Alpha" | "none";
export type HeadingRuleKind =
  | "none"
  | "bottom"
  | "top-bottom"
  | "left-bar"
  | "framed";

export type HeadingNumShape =
  | "none"
  | "circle"
  | "square"
  | "rounded"
  | "pill"
  | "hexagon"
  | "ribbon"
  | "giant";

export type HeadingBoxStyle =
  | "none"
  | "soft-band"
  | "solid-banner"
  | "gradient"
  | "framed"
  | "tab";

export type HeadingLineStyle =
  | "none"
  | "underline"
  | "double-rule"
  | "left-bar"
  | "accent-line";

export interface HeadingDecorationSpec {
  enabled: boolean;
  /** Forme du badge de numéro ({NUM}) */
  numShape: HeadingNumShape;
  /** Conteneur visuel autour du titre */
  boxStyle: HeadingBoxStyle;
  /** Ligne ou connecteur décoratif */
  lineStyle: HeadingLineStyle;
  /** Couleur principale (badge, bandeau ou barre) */
  accentColor?: string;
  /** Couleur secondaire (dégradé ou filet) */
  secondaryColor?: string;
  /** Couleur du texte du titre */
  textColor?: string;
  /** Couleur du texte dans le badge numéro */
  numTextColor?: string;
  /** Préfixe optionnel avant le numéro (ex. "Chapitre", "Partie") */
  prefixLabel?: string;
  /** Ombre portée légère */
  dropShadow?: boolean;
  /** Rayon d'arrondi en mm (0..8) */
  cornerRadiusMm?: number;
  /** Alignement du titre */
  align?: HeadingAlign;
  /** Police libre du titre : vide / "latex-original" (Computer Modern par défaut), "serif", "sans", "mono" ou nom de police système. */
  fontFamily?: string;
}

export type HeadingDecorationsMap = Partial<
  Record<HeadingLevelId, HeadingDecorationSpec>
>;

export interface HeadingLevelStyle {
  fontRole: HeadingFontRole;
  customFont?: string;
  size: HeadingLatexSize;
  bold: boolean;
  italic: boolean;
  smallCaps: boolean;
  align: HeadingAlign;
  numbering: HeadingNumberingStyle;
  rule: HeadingRuleKind;
  ruleWidthPt: number;
  spaceBeforeEx: number;
  spaceAfterEx: number;
  /** Couleur séparée du numéro/préfixe (ex. #B45309) */
  numberColor?: string;
  /** Préfixe personnalisé pour part/chapter (ex. "Chapitre", "Partie", "الفصل") */
  prefixLabel?: string;
  /** Style visuel académique pour part/chapter */
  visualStyle?: AcademicChapterVisualStyle;
  /** Mode d'affichage pour \paragraph{} */
  paragraphHeadingMode?: ParagraphHeadingMode;
}

export interface ThemeHeadingsGranularConfig {
  mode: "latex-default" | "preset" | "granular";
  chapterStyle?: "hang" | "display" | "frame";
  levels: Partial<Record<HeadingLevelId, HeadingLevelStyle>>;
}

export interface ThemeMarginsCm {
  top: number;
  bottom: number;
  left: number;
  right: number;
  headHeightPt?: number;
}

export interface ThemeFontsConfig {
  main: string;
  sans: string;
  mono: string;
  arabic: string;
  headings?: string;
  math?: string;
}

export interface ThemePaletteConfig {
  primary: string;
  accent: string;
  text: string;
  muted: string;
  surface: string;
  border: string;
}

export interface ThemeColorOverrides {
  pageBackground?: string;
  bodyText?: string;
  partHeading?: string;
  chapterHeading?: string;
  sectionHeading?: string;
  subsectionHeading?: string;
  subsubsectionHeading?: string;
  paragraphHeading?: string;
  subparagraphHeading?: string;
  headingRule?: string;
  linksEnabled?: boolean;
  linkColor?: string;
  citeColor?: string;
  urlColor?: string;
  headerFooterText?: string;
  headerFooterRule?: string;
  calloutFrame?: string;
  calloutBackground?: string;
  calloutTitleText?: string;
}

export interface ThemeHeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter?: string;
  headerRight: string;
  footerLeft?: string;
  footerCenter: string;
  footerRight?: string;
  headRulePt: number;
  footRulePt?: number;
  twoside?: boolean;
}

export type ThemeCalloutBorderStyle = "framed" | "left-bar" | "minimal";

export interface ThemeCalloutConfig {
  enabled: boolean;
  borderRadiusMm: number;
  ruleWidthPt: number;
  borderStyle?: ThemeCalloutBorderStyle;
}

export interface ThemeTheoremsConfig {
  mode: "none" | "amsthm-classic" | "tcolorbox-academic";
  numberWithin: "none" | "section" | "chapter";
}

export interface ThemeCaptionConfig {
  enabled: boolean;
  fontSize: "footnotesize" | "small" | "normalsize";
  labelFormat: "bold" | "italic" | "smallcaps" | "plain";
  separator: "colon" | "period" | "endash" | "space";
  align: "justified" | "centering";
}

export interface ThemeListConfig {
  enabled: boolean;
  compact: boolean;
  itemSepPt?: number;
  bullet: "bullet" | "endash" | "diamond" | "triangleright";
}

export interface ThemeTypographyConfig {
  paragraphMode: "indent" | "parskip";
  parIndentEm?: number;
  parSkipPt?: number;
  customLineStretch?: number;
  paragraphAlign?: "justified" | "left";
  indentFirst?: boolean;
  captions?: ThemeCaptionConfig;
  lists?: ThemeListConfig;
}

export interface ThemeLanguageConfig {
  main: ThemeLanguageCode;
  secondary: ThemeLanguageCode[];
  autoScriptDetect?: boolean;
  arabicDigits?: "western" | "eastern";
}

/**
 * Presets et options de la Table des matières stylisée (`T3.6` — `toc.ts`).
 */
export type TocPresetId =
  | "classic"
  | "modern-badges"
  | "framed-tikz"
  | "academic-bilingual";

export type TocHeaderStyle = "classic" | "rule" | "banner";
export type TocBadgeShape =
  | "none"
  | "circle"
  | "square"
  | "rounded"
  | "pill"
  | "hexagon"
  | "ribbon";
export type TocLeaderStyle = "dots" | "line" | "dashed" | "none";
export type TocFontSizeToken =
  | "large"
  | "normalsize"
  | "small"
  | "footnotesize"
  | "scriptsize";
export type TocTargetId = "header" | HeadingLevelId;

export interface TocHeaderDecorationSpec {
  enabled: boolean;
  boxStyle: HeadingBoxStyle;
  lineStyle: HeadingLineStyle;
  accentColor?: string;
  secondaryColor?: string;
  textColor?: string;
  dropShadow?: boolean;
  cornerRadiusMm?: number;
  align?: HeadingAlign;
  /** Police libre de l'en-tête TDM : vide / "latex-original" (Computer Modern par défaut), "serif", "sans", "mono". */
  fontFamily?: string;
}

export interface TocLevelDecorationSpec {
  enabled: boolean;
  badgeShape: TocBadgeShape;
  pageBadgeShape: TocBadgeShape;
  leaderStyle: TocLeaderStyle;
  accentColor?: string;
  secondaryColor?: string;
  textColor?: string;
  numTextColor?: string;
  bold?: boolean;
  italic?: boolean;
  fontSize?: TocFontSizeToken;
  /** Police libre de la ligne TDM : vide / "latex-original" (Computer Modern par défaut), "serif", "sans", "mono". */
  fontFamily?: string;
  indentEm?: number;
  spaceBeforeEm?: number;
}

export type TocLevelsDecorationMap = Partial<
  Record<HeadingLevelId, TocLevelDecorationSpec>
>;

export type CustomTikzTocLevelsMap = Partial<
  Record<HeadingLevelId, WathiqaFigureSpec>
>;

export interface ThemeTocConfig {
  enabled?: boolean;
  preset?: TocPresetId;
  title?: string;
  headerStyle?: TocHeaderStyle;
  badgeShape?: TocBadgeShape;
  pageBadgeShape?: TocBadgeShape;
  leaderStyle?: TocLeaderStyle;
  framed?: boolean;
  primaryColor?: string;
  accentColor?: string;
  /** Décoration modulaire avancée de l'en-tête TDM */
  headerDecoration?: TocHeaderDecorationSpec;
  /** Décorations granulaires par niveau (part -> subparagraph) */
  levels?: TocLevelsDecorationMap;
  /** Dessin TikZ libre pour l'en-tête TDM ({TITRE}) */
  customTikzHeader?: WathiqaFigureSpec;
  /** Dessins TikZ libres par niveau TDM ({NUM}, {TITRE}, {PAGE}) */
  customTikzLevels?: CustomTikzTocLevelsMap;
  /** Appliquer le même style d'en-tête et de lignes à \listoffigures */
  applyToListOfFigures?: boolean;
  /** Appliquer le même style d'en-tête et de lignes à \listoftables */
  applyToListOfTables?: boolean;
  [key: string]: unknown;
}

/**
 * Options de cadres de page, filigranes, badges fancyhdr & boîtes TikZ (`T3.7` — `pageFrame.ts`).
 */
export type PageFrameBorderStyle =
  | "none"
  | "simple"
  | "double"
  | "corners"
  | "accent-bar";

export type PageFrameFancyBadgeStyle = "none" | "pill" | "circle" | "ribbon";

export interface ThemePageFrameConfig {
  enabled?: boolean;
  borderStyle?: PageFrameBorderStyle;
  marginMm?: number;
  lineWidthPt?: number;
  cornerRadiusMm?: number;
  borderColor?: string;
  accentColor?: string;
  firstPageOnly?: boolean;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkAngle?: number;
  fancyBadgeStyle?: PageFrameFancyBadgeStyle;
  tikzTheoremBoxes?: boolean;
  [key: string]: unknown;
}

export interface WathiqaThemeConfig {
  schemaVersion: 1;
  profile: ThemeProfileId;
  name: string;
  documentKind: ThemeDocumentKind;
  paper: ThemePaperSize;
  marginsCm: ThemeMarginsCm;
  fonts: ThemeFontsConfig;
  palette: ThemePaletteConfig;
  lineSpacing: ThemeLineSpacing;
  headingStyle: ThemeHeadingStyle;
  headerFooter: ThemeHeaderFooterConfig;
  callouts: ThemeCalloutConfig;
  languages: ThemeLanguageConfig;
  printMonochrome: boolean;
  beamerTheme?: string;
  beamerColorTheme?: string;
  minimalOutput?: boolean;
  injectionMode?: ThemeInjectionMode;
  customMarginsEnabled?: boolean;
  colorOverrides?: ThemeColorOverrides;
  headingsGranular?: ThemeHeadingsGranularConfig;
  theorems?: ThemeTheoremsConfig;
  typography?: ThemeTypographyConfig;
  components?: ThemeDocumentComponentsConfig;
  /** Registre automatique de nuances nommées (`wathiqaSwatch1..N` -> `#RRGGBB`) centralisées dans `wathiqa-theme.tex`. */
  customSwatches?: Record<string, string>;
  /** Décorations visuelles modulaires par niveau de titre (badge + conteneur + ligne). */
  headingDecorations?: HeadingDecorationsMap;
  /** Styles de titres TikZ dessinés dans l'Atelier TikZ et assignés aux 7 niveaux (\part à \subparagraph). */
  customTikzHeadings?: CustomTikzHeadingsMap;
  /** Décorations TikZ des numérotations (listes enumerate, numéros de page, exercices). */
  tikzNumbering?: TikzNumberingDecorationConfig;
  /** Profondeur maximale de numérotation LaTeX (`\setcounter{secnumdepth}{N}`, `-1` à `5` : 3=subsubsection, 4=paragraph, 5=subparagraph). */
  secnumdepth?: number;
  /** Profondeur maximale affichée dans la Table des matières (`\setcounter{tocdepth}{N}`, `-1` à `5`). */
  tocdepth?: number;
  /** Configuration extensible de Table des matières (`T3.6` — `toc.ts`). */
  toc?: ThemeTocConfig;
  /** Configuration extensible de cadres de page (`T3.7` — `pageFrame.ts`). */
  pageFrame?: ThemePageFrameConfig;
}

export interface TranspiledThemeResult {
  /** Contenu complet de `wathiqa-theme.tex` incluant l'en-tête `wathiqa-hash`. */
  texWithHeader: string;
  /** Corps LaTeX pur sous l'en-tête `wathiqa-hash`. */
  texBody: string;
  /** Empreinte SHA-256 du corps généré. */
  contentHash: string;
  /** Indique si le thème requiert un moteur Unicode (`lualatex`/`xelatex`) pour l'arabe, `fontspec` ou `unicode-math`. */
  requiresUnicodeEngine: boolean;
  /** Liste triée des paquets principaux utilisés par ce thème. */
  packagesUsed: string[];
}

export type ThemeProtectionStatus =
  | "missing"
  | "untouched"
  | "modified_manually";

export interface ThemeProtectionReport {
  status: ThemeProtectionStatus;
  check: GeneratedHeaderCheck | null;
}

export type ThemeExtensionSlotId =
  | "after-headings"
  | "after-blocks"
  | "after-components";

/**
 * Contexte précalculé partagé entre tous les émetteurs de sections du moteur de thèmes
 * (dont les futures extensions `toc.ts` et `pageFrame.ts`).
 */
export interface ThemeTranspileContext {
  config: WathiqaThemeConfig;
  isBeamer: boolean;
  supportsChapters: boolean;
  isMinimal: boolean;
  langs: ThemeLanguageConfig & { hasArabic: boolean };
  effectivePalette: ThemePaletteConfig;
  overrides: ThemeColorOverrides | undefined;
  colors: {
    primaryHex: string;
    accentHex: string;
    textHex: string;
    mutedHex: string;
    surfaceHex: string;
    borderHex: string;
  };
  fonts: {
    main: string;
    sans: string;
    mono: string;
    arabic: string;
    headings: string;
    math: string | null;
    customLevelFonts: Partial<Record<HeadingLevelId, string>>;
    isPureOriginalLatexFonts: boolean;
    needsUnicodeFonts: boolean;
  };
  margins: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    headHeightPt: number;
  };
  flags: {
    hasHeadingDecorations: boolean;
    hasCustomTikzHeadings: boolean;
    headingsMode: "latex-default" | "preset" | "granular";
    willEmitTitlesec: boolean;
    willEmitTheoremsTcb: boolean;
  };
  packages: Set<string>;
}

/**
 * Contrat d'extension déterministe permettant de brancher `toc.ts` (`T3.6`),
 * `pageFrame.ts` (`T3.7`) ou tout futur module sans modifier l'assembleur central.
 */
export interface ThemeExtensionHook {
  id: string;
  slot: ThemeExtensionSlotId;
  emit(ctx: ThemeTranspileContext, lines: string[]): void;
}

export interface TranspileThemeOptions {
  extensions?: readonly ThemeExtensionHook[];
}
