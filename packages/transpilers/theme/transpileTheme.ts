import {
  type GeneratedHeaderCheck,
  verifyGeneratedLatex,
  wrapGeneratedLatex,
} from "../hash/guard.ts";

export type ThemeProfileId = "academic" | "corporate" | "print-bw" | "beamer";
export type ThemeDocumentKind = "article" | "report" | "book" | "beamer";
export type ThemePaperSize = "a4paper" | "letterpaper";
export type ThemeLanguageCode = "french" | "english" | "arabic";
export type ThemeLineSpacing = "single" | "onehalf" | "double";
export type ThemeHeadingStyle = "classic" | "accent-bar" | "minimal";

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
}

export interface ThemePaletteConfig {
  primary: string;
  accent: string;
  text: string;
  muted: string;
  surface: string;
  border: string;
}

export interface ThemeHeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerRight: string;
  footerCenter: string;
  headRulePt: number;
}

export interface ThemeCalloutConfig {
  enabled: boolean;
  borderRadiusMm: number;
  ruleWidthPt: number;
}

export interface ThemeLanguageConfig {
  main: ThemeLanguageCode;
  secondary: ThemeLanguageCode[];
  autoScriptDetect?: boolean;
  arabicDigits?: "western" | "eastern";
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
}

export interface TranspiledThemeResult {
  /** Contenu complet de `wathiqa-theme.tex` incluant l'en-tête `wathiqa-hash`. */
  texWithHeader: string;
  /** Corps LaTeX pur sous l'en-tête `wathiqa-hash`. */
  texBody: string;
  /** Empreinte SHA-256 du corps généré. */
  contentHash: string;
  /** Indique si le thème requiert un moteur Unicode (`lualatex`/`xelatex`) pour l'arabe ou `fontspec`. */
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

const DEFAULT_THEME_SOURCE_PATH = ".wathiqa/theme.json";

export const THEME_PRESET_IDS: readonly ThemeProfileId[] = [
  "academic",
  "corporate",
  "print-bw",
  "beamer",
];

const VALID_DOCUMENT_KINDS: readonly ThemeDocumentKind[] = [
  "article",
  "report",
  "book",
  "beamer",
];
const VALID_PAPER_SIZES: readonly ThemePaperSize[] = ["a4paper", "letterpaper"];
const VALID_LANGUAGES: readonly ThemeLanguageCode[] = [
  "french",
  "english",
  "arabic",
];
const VALID_LINE_SPACINGS: readonly ThemeLineSpacing[] = [
  "single",
  "onehalf",
  "double",
];
const VALID_HEADING_STYLES: readonly ThemeHeadingStyle[] = [
  "classic",
  "accent-bar",
  "minimal",
];

const MONOCHROME_PALETTE: Readonly<ThemePaletteConfig> = Object.freeze({
  primary: "#111111",
  accent: "#444444",
  text: "#000000",
  muted: "#555555",
  surface: "#F4F4F4",
  border: "#888888",
});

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

function formatNum(value: number): string {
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

/**
 * Les 4 profils officiels en 1 clic (`T2.3` / `T2.4` / S07) :
 * `academic`, `corporate`, `print-bw`, `beamer`.
 */
export function createThemePreset(profile: ThemeProfileId): WathiqaThemeConfig {
  switch (profile) {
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

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Sérialise une configuration de thème vers `.wathiqa/theme.json` de façon déterministe.
 */
export function serializeThemeConfig(config: WathiqaThemeConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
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
    (THEME_PRESET_IDS as readonly string[]).includes(rawProfile)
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
      typeof rawMargins.left === "number" ? rawMargins.left : base.marginsCm.left,
      0.5,
      6,
      base.marginsCm.left,
    ),
    right: clampNumber(
      typeof rawMargins.right === "number" ? rawMargins.right : base.marginsCm.right,
      0.5,
      6,
      base.marginsCm.right,
    ),
    ...(headHeightPt !== undefined ? { headHeightPt } : {}),
  };

  const rawFonts = isPlainRecord(parsed.fonts) ? parsed.fonts : {};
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

  const headerFooter: ThemeHeaderFooterConfig = {
    enabled:
      typeof rawHf.enabled === "boolean" ? rawHf.enabled : base.headerFooter.enabled,
    headerLeft: cleanSingleLine(rawHf.headerLeft, base.headerFooter.headerLeft),
    headerRight: cleanSingleLine(rawHf.headerRight, base.headerFooter.headerRight),
    footerCenter: cleanSingleLine(
      rawHf.footerCenter,
      base.headerFooter.footerCenter,
    ),
    headRulePt: clampNumber(
      typeof rawHf.headRulePt === "number"
        ? rawHf.headRulePt
        : base.headerFooter.headRulePt,
      0,
      3,
      base.headerFooter.headRulePt,
      2,
    ),
  };

  const rawCallouts = isPlainRecord(parsed.callouts) ? parsed.callouts : {};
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
  if (typeof rawLangs.autoScriptDetect === "boolean") {
    normalizedLangs.autoScriptDetect = rawLangs.autoScriptDetect;
  }
  if (rawLangs.arabicDigits === "western" || rawLangs.arabicDigits === "eastern") {
    normalizedLangs.arabicDigits = rawLangs.arabicDigits;
  }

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
    languages: {
      main: normalizedLangs.main,
      secondary: normalizedLangs.secondary,
    },
    printMonochrome:
      typeof parsed.printMonochrome === "boolean"
        ? parsed.printMonochrome
        : base.printMonochrome,
    ...(beamerTheme !== undefined ? { beamerTheme } : {}),
    ...(beamerColorTheme !== undefined ? { beamerColorTheme } : {}),
  };
}

/**
 * Transpileur pur et déterministe : `.wathiqa/theme.json` -> `wathiqa-theme.tex`.
 * Génère du LaTeX 100 % standard compatible TeX Live (`lualatex`, `xelatex`, `pdflatex`),
 * Overleaf et TeXstudio, protégé par l'en-tête `wathiqa-hash`.
 */
export function transpileThemeToLatex(
  config: WathiqaThemeConfig,
  sourcePath = DEFAULT_THEME_SOURCE_PATH,
): TranspiledThemeResult {
  const isBeamer = config.documentKind === "beamer";
  const langs = normalizeLanguages(config.languages);
  const packages = new Set<string>(["iftex"]);

  const effectivePalette = config.printMonochrome
    ? MONOCHROME_PALETTE
    : config.palette;

  const primaryHex = normalizeHexColor(effectivePalette.primary, "#003A70");
  const accentHex = normalizeHexColor(effectivePalette.accent, "#D49B15");
  const textHex = normalizeHexColor(effectivePalette.text, "#0F172A");
  const mutedHex = normalizeHexColor(effectivePalette.muted, "#475569");
  const surfaceHex = normalizeHexColor(effectivePalette.surface, "#F5F8FC");
  const borderHex = normalizeHexColor(effectivePalette.border, "#CBD5E1");

  const mainFont = sanitizeIdentifierName(config.fonts.main, "FreeSerif");
  const sansFont = sanitizeIdentifierName(config.fonts.sans, "FreeSans");
  const monoFont = sanitizeIdentifierName(config.fonts.mono, "DejaVu Sans Mono");
  const arabicFont = sanitizeIdentifierName(config.fonts.arabic, "Amiri");

  const mTop = clampNumber(config.marginsCm.top, 0.5, 6, 2.5);
  const mBottom = clampNumber(config.marginsCm.bottom, 0.5, 6, 2.5);
  const mLeft = clampNumber(config.marginsCm.left, 0.5, 6, 2.5);
  const mRight = clampNumber(config.marginsCm.right, 0.5, 6, 2.5);
  const headHeightPt = clampNumber(
    config.marginsCm.headHeightPt ?? 15,
    12,
    48,
    15,
    1,
  );

  const lines: string[] = [];

  lines.push(
    `% Profil Wathiqa : ${sanitizeCommentText(config.name, config.profile)} (${config.profile}${config.printMonochrome ? " · N&B" : ""})`,
  );
  lines.push("\\usepackage{iftex}");
  lines.push("");

  // 1. Langues (`babel` LTR/RTL) et polices (`fontspec` sous LuaLaTeX/XeLaTeX, repli `lmodern` sous pdfLaTeX)
  lines.push("% --- 1. Langues et polices ---");
  packages.add("babel");
  packages.add("fontspec");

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

    lines.push("\\usepackage{fontspec}");
    lines.push("\\ifLuaTeX");
    lines.push("  \\usepackage[bidi=basic]{babel}");
    lines.push("\\else");
    lines.push("  \\usepackage[bidi=default]{babel}");
    lines.push("\\fi");
    lines.push(formatProvide(langs.main, true));
    for (const sec of langs.secondary) {
      lines.push(formatProvide(sec, false));
    }
    lines.push(`\\babelfont{rm}{${mainFont}}`);
    lines.push(`\\babelfont{sf}{${sansFont}}`);
    lines.push(`\\babelfont{tt}{${monoFont}}`);
    if (autoOnchar) {
      lines.push(`\\babelfont[arabic]{rm}[Renderer=HarfBuzz]{${arabicFont}}`);
      lines.push(`\\babelfont[arabic]{sf}[Renderer=HarfBuzz]{${arabicFont}}`);
    } else {
      lines.push(`\\babelfont[arabic]{rm}{${arabicFont}}`);
      lines.push(`\\babelfont[arabic]{sf}{${arabicFont}}`);
    }
    lines.push("\\providecommand{\\ar}[1]{\\foreignlanguage{arabic}{#1}}");
    if (langs.main === "french" || langs.secondary.includes("french")) {
      lines.push("\\providecommand{\\fr}[1]{\\foreignlanguage{french}{#1}}");
    }
    if (langs.main === "english" || langs.secondary.includes("english")) {
      lines.push("\\providecommand{\\en}[1]{\\foreignlanguage{english}{#1}}");
    }
  } else {
    const babelOpts = [...langs.secondary, langs.main].join(", ");
    lines.push("\\ifTUTeX");
    lines.push("  \\usepackage{fontspec}");
    lines.push(`  \\setmainfont{${mainFont}}`);
    lines.push(`  \\setsansfont{${sansFont}}`);
    lines.push(`  \\setmonofont{${monoFont}}`);
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\else");
    lines.push("  \\usepackage[utf8]{inputenc}");
    lines.push("  \\usepackage[T1]{fontenc}");
    lines.push("  \\usepackage{lmodern}");
    lines.push(`  \\usepackage[${babelOpts}, provide=*]{babel}`);
    lines.push("\\fi");
  }
  lines.push("");

  // 2. Mise en page (`geometry` pour documents standards, `\setbeamersize` pour Beamer sans conflit)
  lines.push("% --- 2. Mise en page et marges ---");
  if (isBeamer) {
    lines.push(
      `\\setbeamersize{text margin left=${formatNum(mLeft)}cm, text margin right=${formatNum(mRight)}cm}`,
    );
  } else {
    packages.add("geometry");
    const paperOpt = config.paper === "letterpaper" ? "letterpaper" : "a4paper";
    const geoParts = [
      paperOpt,
      `top=${formatNum(mTop)}cm`,
      `bottom=${formatNum(mBottom)}cm`,
      `left=${formatNum(mLeft)}cm`,
      `right=${formatNum(mRight)}cm`,
    ];
    if (config.headerFooter.enabled) {
      geoParts.push(`headheight=${formatNum(headHeightPt)}pt`);
    }
    lines.push(`\\usepackage[${geoParts.join(", ")}]{geometry}`);

    if (config.lineSpacing !== "single") {
      packages.add("setspace");
      lines.push("\\usepackage{setspace}");
      lines.push(
        config.lineSpacing === "double" ? "\\doublespacing" : "\\onehalfspacing",
      );
    }
  }
  lines.push("");

  // 3. Palette de couleurs (`xcolor` déjà chargé par Beamer)
  lines.push("% --- 3. Palette de couleurs ---");
  packages.add("xcolor");
  if (!isBeamer) {
    lines.push("\\usepackage{xcolor}");
  }
  lines.push(`\\definecolor{WathiqaPrimary}{HTML}{${primaryHex}}`);
  lines.push(`\\definecolor{WathiqaAccent}{HTML}{${accentHex}}`);
  lines.push(`\\definecolor{WathiqaText}{HTML}{${textHex}}`);
  lines.push(`\\definecolor{WathiqaMuted}{HTML}{${mutedHex}}`);
  lines.push(`\\definecolor{WathiqaSurface}{HTML}{${surfaceHex}}`);
  lines.push(`\\definecolor{WathiqaBorder}{HTML}{${borderHex}}`);
  if (!isBeamer) {
    lines.push("\\AtBeginDocument{\\color{WathiqaText}}");
  }
  lines.push("");

  // 4. Styles de titres / Beamer / En-têtes & pieds de page (`fancyhdr` / `titlesec`)
  if (isBeamer) {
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
    lines.push("\\setbeamercolor{palette tertiary}{bg=WathiqaPrimary!85!black, fg=white}");
    lines.push("\\setbeamercolor{frametitle}{bg=WathiqaPrimary, fg=white}");
    lines.push("\\setbeamercolor{alerted text}{fg=WathiqaAccent}");
    lines.push("\\setbeamercolor{block title}{bg=WathiqaPrimary, fg=white}");
    lines.push("\\setbeamercolor{block body}{bg=WathiqaSurface, fg=WathiqaText}");
    lines.push("\\setbeamertemplate{navigation symbols}{}");
    lines.push("");
  } else {
    if (config.headerFooter.enabled) {
      packages.add("fancyhdr");
      const hLeft = sanitizeHeaderFooterText(config.headerFooter.headerLeft);
      const hRight = sanitizeHeaderFooterText(config.headerFooter.headerRight);
      const fCenter = sanitizeHeaderFooterText(config.headerFooter.footerCenter);
      const headRule = clampNumber(config.headerFooter.headRulePt, 0, 3, 0.4, 2);

      lines.push("% --- 4. En-têtes et pieds de page (fancyhdr) ---");
      lines.push("\\usepackage{fancyhdr}");
      lines.push("\\pagestyle{fancy}");
      lines.push("\\fancyhf{}");
      if (hLeft) {
        lines.push(`\\fancyhead[L]{\\small\\color{WathiqaMuted}${hLeft}}`);
      }
      if (hRight) {
        lines.push(`\\fancyhead[R]{\\small\\color{WathiqaMuted}${hRight}}`);
      }
      if (fCenter) {
        lines.push(`\\fancyfoot[C]{\\small\\color{WathiqaMuted}${fCenter}}`);
      }
      lines.push(`\\renewcommand{\\headrulewidth}{${formatNum(headRule)}pt}`);
      lines.push(
        "\\renewcommand{\\headrule}{\\hbox to\\headwidth{\\color{WathiqaBorder}\\leaders\\hrule height \\headrulewidth\\hfill}}",
      );
      lines.push("");
    }

    packages.add("titlesec");
    lines.push("% --- 5. Hiérarchie des titres (titlesec) ---");
    lines.push("\\usepackage{titlesec}");
    if (config.headingStyle === "accent-bar") {
      lines.push(
        "\\titleformat{\\section}{\\normalfont\\Large\\bfseries\\color{WathiqaPrimary}}{\\thesection}{0.6em}{}[{\\color{WathiqaAccent}\\titlerule[1pt]}]",
      );
      lines.push(
        "\\titleformat{\\subsection}{\\normalfont\\large\\bfseries\\color{WathiqaPrimary!85!black}}{\\thesubsection}{0.5em}{}",
      );
    } else if (config.headingStyle === "minimal") {
      lines.push(
        "\\titleformat{\\section}{\\normalfont\\Large\\bfseries\\color{WathiqaPrimary}}{\\thesection}{0.6em}{}",
      );
      lines.push(
        "\\titleformat{\\subsection}{\\normalfont\\large\\bfseries\\color{WathiqaText}}{\\thesubsection}{0.5em}{}",
      );
    } else {
      lines.push(
        "\\titleformat{\\section}{\\normalfont\\Large\\bfseries\\color{WathiqaPrimary}}{\\thesection}{0.6em}{}[{\\color{WathiqaBorder}\\titlerule[0.5pt]}]",
      );
      lines.push(
        "\\titleformat{\\subsection}{\\normalfont\\large\\bfseries\\color{WathiqaAccent}}{\\thesubsection}{0.5em}{}",
      );
    }
    lines.push("");
  }

  // 5 / 6. Encadrés (`tcolorbox`)
  if (config.callouts.enabled) {
    packages.add("tcolorbox");
    const radius = clampNumber(config.callouts.borderRadiusMm, 0, 10, 2, 1);
    const rule = clampNumber(config.callouts.ruleWidthPt, 0.2, 4, 0.8, 2);

    lines.push(
      isBeamer
        ? "% --- 5. Encadrés (tcolorbox) ---"
        : "% --- 6. Encadrés (tcolorbox) ---",
    );
    lines.push("\\usepackage{tcolorbox}");
    lines.push("\\newtcolorbox{wathiqaBox}[1][]{%");
    lines.push("  colback=WathiqaSurface,");
    lines.push("  colframe=WathiqaPrimary,");
    lines.push("  coltitle=white,");
    lines.push("  fonttitle=\\bfseries,");
    lines.push(`  arc=${formatNum(radius)}mm,`);
    lines.push(`  boxrule=${formatNum(rule)}pt,`);
    lines.push("  #1");
    lines.push("}");
    lines.push("\\newtcolorbox{wathiqaNote}[1][]{%");
    lines.push("  colback=WathiqaSurface,");
    lines.push("  colframe=WathiqaAccent,");
    lines.push("  coltitle=white,");
    lines.push("  fonttitle=\\bfseries,");
    lines.push(`  arc=${formatNum(radius)}mm,`);
    lines.push(`  boxrule=${formatNum(rule)}pt,`);
    lines.push("  #1");
    lines.push("}");
    lines.push("");
  }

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
    requiresUnicodeEngine: langs.hasArabic,
    packagesUsed: Array.from(packages).sort(),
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
    status: check.hasHeader && check.isUntouched ? "untouched" : "modified_manually",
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
 * Insère `\input{wathiqa-theme.tex}` dans le préambule juste avant `\begin{document}`
 * s'il n'y est pas déjà présent. Opération idempotente, tolérante aux commentaires
 * et conservant fidèlement `LF`/`CRLF`.
 */
export function ensureThemeInputInDocument(
  texSource: string,
  themeFile = "wathiqa-theme.tex",
): string {
  const cleanName = sanitizeIdentifierName(themeFile, "wathiqa-theme.tex");
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const alreadyIncluded = new RegExp(`\\\\input\\{\\s*${escaped}\\s*\\}`).test(
    texSource,
  );
  if (alreadyIncluded) {
    return texSource;
  }

  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  const directive = `\\input{${cleanName}}`;
  const beginDocIdx = findUncommentedBeginDocumentIndex(texSource);
  if (beginDocIdx !== -1) {
    const before = texSource.slice(0, beginDocIdx);
    const after = texSource.slice(beginDocIdx);
    const sep = before.endsWith("\n") ? "" : nl;
    return `${before}${sep}${directive}${nl}${nl}${after}`;
  }

  const sep = texSource.endsWith("\n") || texSource.length === 0 ? "" : nl;
  return `${texSource}${sep}${directive}${nl}`;
}
