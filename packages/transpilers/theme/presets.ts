import type {
  AcademicChapterVisualStyle,
  HeadingAlign,
  HeadingFontRole,
  HeadingLatexSize,
  HeadingLevelId,
  HeadingLevelStyle,
  HeadingNumberingStyle,
  HeadingRuleKind,
  LegacyThemeProfileId,
  ThemeDocumentKind,
  ThemeHeadingStyle,
  ThemeLanguageCode,
  ThemeLineSpacing,
  ThemePaletteConfig,
  ThemePaperSize,
  ThemeProfileId,
  WathiqaThemeConfig,
} from "./types.ts";

export const DEFAULT_THEME_SOURCE_PATH = ".wathiqa/theme.json";

export const WATHIQA_INLINE_THEME_START = "% [wathiqa-theme:start]";
export const WATHIQA_INLINE_THEME_END = "% [wathiqa-theme:end]";

export const LATEX_ORIGINAL_MAIN_FONT = "Latin Modern Roman";
export const LATEX_ORIGINAL_SANS_FONT = "Latin Modern Sans";
export const LATEX_ORIGINAL_MONO_FONT = "Latin Modern Mono";
export const LATEX_ORIGINAL_MATH_FONT = "Latin Modern Math";

export const PAIRED_MATH_FONTS: Readonly<Record<string, string>> = Object.freeze({
  "Latin Modern Roman": "Latin Modern Math",
  "TeX Gyre Termes": "TeX Gyre Termes Math",
  "TeX Gyre Pagella": "TeX Gyre Pagella Math",
  "TeX Gyre Bonum": "TeX Gyre Bonum Math",
  "TeX Gyre Schola": "TeX Gyre Schola Math",
  "DejaVu Serif": "TeX Gyre DejaVu Math",
  "DejaVu Sans": "TeX Gyre DejaVu Math",
  "Libertinus Serif": "Libertinus Math",
  "STIX Two Text": "STIX Two Math",
  "Fira Sans": "Fira Math",
});

/**
 * Les 4 profils historiques (`T2.3` / `T2.4` / S07) conservés à l'identique pour
 * compatibilité 100 % avec les Golden Files existants.
 */
export const THEME_PRESET_IDS: readonly LegacyThemeProfileId[] = [
  "academic",
  "corporate",
  "print-bw",
  "beamer",
];

/**
 * Les 5 bases académiques déverrouillées proposées en tête du Studio de Thèmes.
 */
export const ACADEMIC_PRESET_IDS: readonly ThemeProfileId[] = [
  "latex-classic",
  "thesis",
  "ieee-acm",
  "book-academic",
  "beamer",
];

export const ALL_THEME_PRESET_IDS: readonly ThemeProfileId[] = [
  "latex-classic",
  "thesis",
  "ieee-acm",
  "book-academic",
  "academic",
  "corporate",
  "print-bw",
  "beamer",
];

export const VALID_DOCUMENT_KINDS: readonly ThemeDocumentKind[] = [
  "article",
  "report",
  "book",
  "beamer",
];
export const VALID_PAPER_SIZES: readonly ThemePaperSize[] = [
  "a4paper",
  "letterpaper",
];
export const VALID_LANGUAGES: readonly ThemeLanguageCode[] = [
  "french",
  "english",
  "arabic",
];
export const VALID_LINE_SPACINGS: readonly ThemeLineSpacing[] = [
  "single",
  "onehalf",
  "double",
];
export const VALID_HEADING_STYLES: readonly ThemeHeadingStyle[] = [
  "classic",
  "accent-bar",
  "minimal",
];
export const VALID_HEADING_SIZES: readonly HeadingLatexSize[] = [
  "Huge",
  "huge",
  "LARGE",
  "Large",
  "large",
  "normalsize",
];
export const VALID_HEADING_ROLES: readonly HeadingFontRole[] = [
  "inherit",
  "serif",
  "sans",
  "custom",
];
export const VALID_HEADING_ALIGNS: readonly HeadingAlign[] = [
  "left",
  "center",
  "right",
];
export const VALID_HEADING_NUMS: readonly HeadingNumberingStyle[] = [
  "arabic",
  "roman",
  "Alpha",
  "none",
];
export const VALID_HEADING_RULES: readonly HeadingRuleKind[] = [
  "none",
  "bottom",
  "top-bottom",
  "left-bar",
  "framed",
];
export const VALID_CHAPTER_VISUAL_STYLES: readonly AcademicChapterVisualStyle[] = [
  "classic",
  "giant-number",
  "color-banner",
  "double-rule",
  "academic-frame",
  "left-bar",
];

export const MONOCHROME_PALETTE: Readonly<ThemePaletteConfig> = Object.freeze({
  primary: "#111111",
  accent: "#444444",
  text: "#000000",
  muted: "#555555",
  surface: "#F4F4F4",
  border: "#888888",
});

export function defaultHeadingLevelStyle(
  level: HeadingLevelId,
): HeadingLevelStyle {
  switch (level) {
    case "part":
      return {
        fontRole: "inherit",
        size: "Huge",
        bold: true,
        italic: false,
        smallCaps: true,
        align: "center",
        numbering: "roman",
        rule: "top-bottom",
        ruleWidthPt: 0.8,
        spaceBeforeEx: 4,
        spaceAfterEx: 3,
        visualStyle: "classic",
      };
    case "chapter":
      return {
        fontRole: "inherit",
        size: "Huge",
        bold: true,
        italic: false,
        smallCaps: false,
        align: "left",
        numbering: "arabic",
        rule: "none",
        ruleWidthPt: 0.6,
        spaceBeforeEx: 3.5,
        spaceAfterEx: 2.3,
        visualStyle: "classic",
      };
    case "section":
      return {
        fontRole: "inherit",
        size: "Large",
        bold: true,
        italic: false,
        smallCaps: false,
        align: "left",
        numbering: "arabic",
        rule: "none",
        ruleWidthPt: 0.5,
        spaceBeforeEx: 3.2,
        spaceAfterEx: 1.5,
      };
    case "subsection":
      return {
        fontRole: "inherit",
        size: "large",
        bold: true,
        italic: false,
        smallCaps: false,
        align: "left",
        numbering: "arabic",
        rule: "none",
        ruleWidthPt: 0.4,
        spaceBeforeEx: 2.5,
        spaceAfterEx: 1.1,
      };
    case "subsubsection":
      return {
        fontRole: "inherit",
        size: "normalsize",
        bold: true,
        italic: false,
        smallCaps: false,
        align: "left",
        numbering: "arabic",
        rule: "none",
        ruleWidthPt: 0.4,
        spaceBeforeEx: 2,
        spaceAfterEx: 0.8,
      };
    case "paragraph":
      return {
        fontRole: "inherit",
        size: "normalsize",
        bold: true,
        italic: false,
        smallCaps: false,
        align: "left",
        numbering: "none",
        rule: "none",
        ruleWidthPt: 0.4,
        spaceBeforeEx: 1.5,
        spaceAfterEx: 0.6,
        paragraphHeadingMode: "runin",
      };
    case "subparagraph":
      return {
        fontRole: "inherit",
        size: "normalsize",
        bold: true,
        italic: true,
        smallCaps: false,
        align: "left",
        numbering: "none",
        rule: "none",
        ruleWidthPt: 0.4,
        spaceBeforeEx: 1.2,
        spaceAfterEx: 0.5,
        paragraphHeadingMode: "runin",
      };
  }
}

/**
 * Crée une configuration de thème complète à partir d'un identifiant de profil
 * (bases académiques déverrouillées + profils historiques rétrocompatibles).
 */
export function createThemePreset(profile: ThemeProfileId): WathiqaThemeConfig {
  switch (profile) {
    case "latex-classic":
      return {
        schemaVersion: 1,
        profile: "latex-classic",
        name: "Article LaTeX Classique",
        documentKind: "article",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.5, left: 2.5, right: 2.5, headHeightPt: 15 },
        fonts: {
          main: LATEX_ORIGINAL_MAIN_FONT,
          sans: LATEX_ORIGINAL_SANS_FONT,
          mono: LATEX_ORIGINAL_MONO_FONT,
          arabic: "Amiri",
          math: "latex-default",
        },
        palette: {
          primary: "#000000",
          accent: "#1E3A5F",
          text: "#000000",
          muted: "#334155",
          surface: "#F8FAFC",
          border: "#94A3B8",
        },
        lineSpacing: "single",
        headingStyle: "minimal",
        headerFooter: {
          enabled: false,
          headerLeft: "",
          headerRight: "",
          footerCenter: "\\thepage",
          headRulePt: 0,
        },
        callouts: {
          enabled: false,
          borderRadiusMm: 0,
          ruleWidthPt: 0.6,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
        minimalOutput: true,
        injectionMode: "external_file",
        customMarginsEnabled: false,
        headingsGranular: {
          mode: "latex-default",
          levels: {},
        },
        theorems: {
          mode: "none",
          numberWithin: "section",
        },
      };

    case "thesis":
      return {
        schemaVersion: 1,
        profile: "thesis",
        name: "Thèse Académique",
        documentKind: "report",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.5, left: 3, right: 2.5, headHeightPt: 15 },
        fonts: {
          main: LATEX_ORIGINAL_MAIN_FONT,
          sans: LATEX_ORIGINAL_SANS_FONT,
          mono: LATEX_ORIGINAL_MONO_FONT,
          arabic: "Amiri",
          math: "latex-default",
        },
        palette: {
          primary: "#0F172A",
          accent: "#1E3A5F",
          text: "#000000",
          muted: "#475569",
          surface: "#F8FAFC",
          border: "#CBD5E1",
        },
        lineSpacing: "onehalf",
        headingStyle: "classic",
        headerFooter: {
          enabled: true,
          headerLeft: "\\leftmark",
          headerRight: "",
          footerCenter: "\\thepage",
          headRulePt: 0.4,
          twoside: true,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 1,
          ruleWidthPt: 0.6,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
        minimalOutput: true,
        injectionMode: "external_file",
        customMarginsEnabled: true,
        headingsGranular: {
          mode: "latex-default",
          levels: {},
        },
        theorems: {
          mode: "amsthm-classic",
          numberWithin: "chapter",
        },
      };

    case "ieee-acm":
      return {
        schemaVersion: 1,
        profile: "ieee-acm",
        name: "Article IEEE / ACM",
        documentKind: "article",
        paper: "a4paper",
        marginsCm: { top: 1.8, bottom: 1.8, left: 1.8, right: 1.8, headHeightPt: 14 },
        fonts: {
          main: "TeX Gyre Termes",
          sans: "TeX Gyre Heros",
          mono: "TeX Gyre Cursor",
          arabic: "Amiri",
          math: "TeX Gyre Termes Math",
        },
        palette: {
          primary: "#000000",
          accent: "#1E3A5F",
          text: "#000000",
          muted: "#334155",
          surface: "#F8FAFC",
          border: "#94A3B8",
        },
        lineSpacing: "single",
        headingStyle: "minimal",
        headerFooter: {
          enabled: false,
          headerLeft: "",
          headerRight: "",
          footerCenter: "\\thepage",
          headRulePt: 0,
        },
        callouts: {
          enabled: false,
          borderRadiusMm: 0,
          ruleWidthPt: 0.6,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
        minimalOutput: true,
        injectionMode: "external_file",
        customMarginsEnabled: true,
        headingsGranular: {
          mode: "latex-default",
          levels: {},
        },
        theorems: {
          mode: "amsthm-classic",
          numberWithin: "section",
        },
        typography: {
          paragraphMode: "indent",
          parIndentEm: 1.2,
          captions: {
            enabled: true,
            fontSize: "footnotesize",
            labelFormat: "bold",
            separator: "period",
            align: "justified",
          },
        },
      };

    case "book-academic":
      return {
        schemaVersion: 1,
        profile: "book-academic",
        name: "Livre Universitaire",
        documentKind: "book",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.8, left: 2.8, right: 2.4, headHeightPt: 15 },
        fonts: {
          main: "TeX Gyre Pagella",
          sans: "TeX Gyre Heros",
          mono: "DejaVu Sans Mono",
          arabic: "Amiri",
          math: "TeX Gyre Pagella Math",
        },
        palette: {
          primary: "#1E3A5F",
          accent: "#7C2D12",
          text: "#0F172A",
          muted: "#475569",
          surface: "#F8FAFC",
          border: "#CBD5E1",
        },
        lineSpacing: "onehalf",
        headingStyle: "classic",
        headerFooter: {
          enabled: true,
          headerLeft: "\\leftmark",
          headerRight: "\\rightmark",
          footerCenter: "\\thepage",
          headRulePt: 0.4,
          twoside: true,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 1.5,
          ruleWidthPt: 0.8,
          borderStyle: "left-bar",
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
        minimalOutput: true,
        injectionMode: "external_file",
        customMarginsEnabled: true,
        headingsGranular: {
          mode: "preset",
          levels: {},
        },
        theorems: {
          mode: "tcolorbox-academic",
          numberWithin: "chapter",
        },
      };

    case "academic":
      return {
        schemaVersion: 1,
        profile: "academic",
        name: "Académique",
        documentKind: "article",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.5, left: 2.5, right: 2.5, headHeightPt: 15 },
        fonts: {
          main: "FreeSerif",
          sans: "FreeSans",
          mono: "DejaVu Sans Mono",
          arabic: "Amiri",
        },
        palette: {
          primary: "#1E3A5F",
          accent: "#8B2635",
          text: "#111827",
          muted: "#475569",
          surface: "#F8FAFC",
          border: "#CBD5E1",
        },
        lineSpacing: "onehalf",
        headingStyle: "classic",
        headerFooter: {
          enabled: true,
          headerLeft: "\\leftmark",
          headerRight: "",
          footerCenter: "\\thepage",
          headRulePt: 0.4,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 2,
          ruleWidthPt: 0.8,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
      };

    case "corporate":
      return {
        schemaVersion: 1,
        profile: "corporate",
        name: "Corporate / Institutionnel",
        documentKind: "report",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.5, left: 2.5, right: 2.5, headHeightPt: 16 },
        fonts: {
          main: "FreeSerif",
          sans: "FreeSans",
          mono: "DejaVu Sans Mono",
          arabic: "Amiri",
        },
        palette: {
          primary: "#003A70",
          accent: "#D49B15",
          text: "#0F172A",
          muted: "#475569",
          surface: "#F5F8FC",
          border: "#B8C7D9",
        },
        lineSpacing: "onehalf",
        headingStyle: "accent-bar",
        headerFooter: {
          enabled: true,
          headerLeft: "Rapport Institutionnel",
          headerRight: "Exercice 2026",
          footerCenter: "\\thepage",
          headRulePt: 0.6,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 2,
          ruleWidthPt: 1,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
      };

    case "print-bw":
      return {
        schemaVersion: 1,
        profile: "print-bw",
        name: "Impression N&B",
        documentKind: "report",
        paper: "a4paper",
        marginsCm: { top: 2.5, bottom: 2.5, left: 2.5, right: 2.5, headHeightPt: 15 },
        fonts: {
          main: "FreeSerif",
          sans: "FreeSans",
          mono: "DejaVu Sans Mono",
          arabic: "Amiri",
        },
        palette: {
          primary: "#003A70",
          accent: "#D49B15",
          text: "#0F172A",
          muted: "#475569",
          surface: "#F5F8FC",
          border: "#B8C7D9",
        },
        lineSpacing: "onehalf",
        headingStyle: "minimal",
        headerFooter: {
          enabled: true,
          headerLeft: "Document d'impression",
          headerRight: "",
          footerCenter: "\\thepage",
          headRulePt: 0.5,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 1,
          ruleWidthPt: 0.8,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: true,
      };

    case "beamer":
      return {
        schemaVersion: 1,
        profile: "beamer",
        name: "Présentation Beamer",
        documentKind: "beamer",
        paper: "a4paper",
        marginsCm: { top: 1, bottom: 1, left: 1, right: 1 },
        fonts: {
          main: "FreeSans",
          sans: "FreeSans",
          mono: "DejaVu Sans Mono",
          arabic: "Amiri",
        },
        palette: {
          primary: "#003A70",
          accent: "#D49B15",
          text: "#0F172A",
          muted: "#475569",
          surface: "#F5F8FC",
          border: "#CBD5E1",
        },
        lineSpacing: "single",
        headingStyle: "classic",
        headerFooter: {
          enabled: false,
          headerLeft: "",
          headerRight: "",
          footerCenter: "",
          headRulePt: 0,
        },
        callouts: {
          enabled: true,
          borderRadiusMm: 2,
          ruleWidthPt: 0.8,
        },
        languages: {
          main: "french",
          secondary: [],
        },
        printMonochrome: false,
        beamerTheme: "Madrid",
        beamerColorTheme: "default",
      };
  }
}
