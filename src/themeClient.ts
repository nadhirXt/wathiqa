import { invoke } from "@tauri-apps/api/core";
import {
  checkThemeFileProtection,
  clampNumber,
  createThemePreset,
  ensureThemeInputInDocument,
  injectInlineThemeInPreamble,
  isActiveHeadingDecoration,
  LATEX_ORIGINAL_MAIN_FONT,
  LATEX_ORIGINAL_MATH_FONT,
  LATEX_ORIGINAL_MONO_FONT,
  LATEX_ORIGINAL_SANS_FONT,
  normalizeHexColor,
  PAIRED_MATH_FONTS,
  parseThemeConfig,
  sanitizeIdentifierName,
  type HeadingLevelId,
  type ThemeDocumentKind,
  type ThemeInjectionMode,
  type ThemePaletteConfig,
  type ThemeProfileId,
  type ThemeProtectionReport,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "../packages/transpilers/index.ts";
import { stripManagedBilingualPreamble } from "./editor/visual/latexBilingual.ts";
import { isTauriRuntime } from "./fsClient.ts";

export interface SystemFontsCatalog {
  allFonts: string[];
  arabicFonts: string[];
  mathFonts?: string[];
  source: string;
}

export interface LoadedProjectTheme {
  projectDir: string;
  themeJsonPath: string;
  themeTexPath: string;
  themeJson: string | null;
  themeTex: string | null;
  isReadonlyCorpus: boolean;
}

export interface SavedProjectTheme {
  themeJsonPath: string;
  themeTexPath: string;
  sha256Tex: string;
}

export interface SavedUserThemeItem {
  id: string;
  name: string;
  updatedAt: number;
  themeJson: string;
}

export type ThemeStudioGuardMode =
  | "normal"
  | "conflict_prompt"
  | "keep_manual_raw"
  | "revert_authorized";

export interface ThemeStudioInitState {
  config: WathiqaThemeConfig;
  guardMode: ThemeStudioGuardMode;
  protection: ThemeProtectionReport;
  jsonParseError: string | null;
}

export interface QuickPalettePreset {
  id: string;
  label: string;
  palette: ThemePaletteConfig;
}

export type AcademicFontRole = "serif" | "sans" | "mono" | "arabic";

export interface AcademicFontMeta {
  family: string;
  role: AcademicFontRole;
  badge: string;
  description: string;
  sampleText: string;
  pairedMath?: string;
  alwaysInclude?: boolean;
}

export interface FontOptionEntry {
  family: string;
  role: AcademicFontRole | "system";
  badge?: string;
  description?: string;
  sampleText: string;
  isLatexOriginal?: boolean;
}

export interface PartitionedFontCatalog {
  pinned: FontOptionEntry[];
  academic: FontOptionEntry[];
  system: FontOptionEntry[];
}

export interface MathFontOption {
  value: string;
  label: string;
  badge?: string;
}

export const ACADEMIC_LATEX_FONTS: readonly AcademicFontMeta[] = [
  {
    family: LATEX_ORIGINAL_MAIN_FONT,
    role: "serif",
    badge: "Original LaTeX",
    description: "Police classique par défaut de LaTeX (Computer / Latin Modern)",
    sampleText: "Théorème 1.2 — AaBbCc 0123",
    pairedMath: LATEX_ORIGINAL_MATH_FONT,
    alwaysInclude: true,
  },
  {
    family: LATEX_ORIGINAL_SANS_FONT,
    role: "sans",
    badge: "Original LaTeX",
    description: "Sans-serif natif de LaTeX",
    sampleText: "Section 2.1 — AaBbCc 0123",
    pairedMath: LATEX_ORIGINAL_MATH_FONT,
    alwaysInclude: true,
  },
  {
    family: LATEX_ORIGINAL_MONO_FONT,
    role: "mono",
    badge: "Original LaTeX",
    description: "Chasse fixe native de LaTeX",
    sampleText: "\\newcommand{\\fx}{x^2}",
    alwaysInclude: true,
  },
  {
    family: "TeX Gyre Termes",
    role: "serif",
    badge: "Times · IEEE",
    description: "Standard des revues scientifiques IEEE et ACM",
    sampleText: "Journal Article — AaBbCc 0123",
    pairedMath: "TeX Gyre Termes Math",
  },
  {
    family: "TeX Gyre Pagella",
    role: "serif",
    badge: "Palatino · Thèse",
    description: "Classique des ouvrages et thèses universitaires",
    sampleText: "Mémoire & Thèse — AaBbCc 0123",
    pairedMath: "TeX Gyre Pagella Math",
  },
  {
    family: "TeX Gyre Bonum",
    role: "serif",
    badge: "Bookman",
    description: "Empattements ouverts, grande lisibilité imprimée",
    sampleText: "Chapitre III — AaBbCc 0123",
    pairedMath: "TeX Gyre Bonum Math",
  },
  {
    family: "TeX Gyre Schola",
    role: "serif",
    badge: "Schoolbook",
    description: "Clarté des manuels et polycopiés de cours",
    sampleText: "Cours magistral — AaBbCc 0123",
    pairedMath: "TeX Gyre Schola Math",
  },
  {
    family: "Libertinus Serif",
    role: "serif",
    badge: "Libertinus",
    description: "Typographie académique moderne et riche",
    sampleText: "Monographie — AaBbCc 0123",
    pairedMath: "Libertinus Math",
  },
  {
    family: "STIX Two Text",
    role: "serif",
    badge: "STIX · AMS",
    description: "Conçue pour les éditeurs scientifiques (AMS/SIAM)",
    sampleText: "Transactions — AaBbCc 0123",
    pairedMath: "STIX Two Math",
  },
  {
    family: "EB Garamond",
    role: "serif",
    badge: "Garamond",
    description: "Élégance classique pour lettres et sciences humaines",
    sampleText: "Humanités — AaBbCc 0123",
  },
  {
    family: "TeX Gyre Heros",
    role: "sans",
    badge: "Helvetica · LaTeX",
    description: "Titres sobres et diapositives académiques",
    sampleText: "1. Introduction — AaBbCc",
  },
  {
    family: "TeX Gyre Adventor",
    role: "sans",
    badge: "Géométrique",
    description: "Titres modernes épurés",
    sampleText: "Présentation — AaBbCc",
  },
  {
    family: "Fira Sans",
    role: "sans",
    badge: "Metropolis",
    description: "Recommandée pour Beamer Metropolis",
    sampleText: "Diapositive — AaBbCc",
    pairedMath: "Fira Math",
  },
  {
    family: "TeX Gyre Cursor",
    role: "mono",
    badge: "Courier · LaTeX",
    description: "Listings de code et algorithmes",
    sampleText: "for (i = 0; i < n; i++)",
  },
  {
    family: "DejaVu Sans Mono",
    role: "mono",
    badge: "Unicode Mono",
    description: "Monospace à couverture Unicode étendue",
    sampleText: "λx. f(x) ∈ ℝ",
  },
  {
    family: "FreeSerif",
    role: "serif",
    badge: "GNU FreeFont",
    description: "Large couverture multilingue latin/arabe",
    sampleText: "Multilingue — AaBbCc",
  },
  {
    family: "FreeSans",
    role: "sans",
    badge: "GNU FreeFont",
    description: "Sans-serif multilingue",
    sampleText: "Titres — AaBbCc",
  },
  {
    family: "Amiri",
    role: "arabic",
    badge: "Naskh · Classique",
    description: "Référence académique pour l'arabe (Al-Amiriya)",
    sampleText: "بحث علمي متكامل ٢٠٢٦",
    alwaysInclude: true,
  },
  {
    family: "Noto Naskh Arabic",
    role: "arabic",
    badge: "Noto Naskh",
    description: "Corps de texte arabe moderne et net",
    sampleText: "وثيقة علمية حديثة ٢٠٢٦",
  },
  {
    family: "Scheherazade New",
    role: "arabic",
    badge: "Naskh · Étendu",
    description: "Prise en charge complète des voyelles et signes",
    sampleText: "نَصٌّ عَرَبِيٌّ مُشَكَّلٌ",
  },
];

export const QUICK_PALETTES: readonly QuickPalettePreset[] = [
  {
    id: "latex-noir",
    label: "LaTeX Noir Pur",
    palette: {
      primary: "#000000",
      accent: "#1E3A5F",
      text: "#000000",
      muted: "#475569",
      surface: "#F8FAFC",
      border: "#94A3B8",
    },
  },
  {
    id: "academic-bordeaux",
    label: "Académique Bordeaux",
    palette: {
      primary: "#1E3A5F",
      accent: "#8B2635",
      text: "#111827",
      muted: "#475569",
      surface: "#F8FAFC",
      border: "#CBD5E1",
    },
  },
  {
    id: "marine-gold",
    label: "Marine & Or",
    palette: {
      primary: "#003A70",
      accent: "#D49B15",
      text: "#0F172A",
      muted: "#475569",
      surface: "#F5F8FC",
      border: "#B8C7D9",
    },
  },
  {
    id: "forest-slate",
    label: "Forêt & Ardoise",
    palette: {
      primary: "#14532D",
      accent: "#B45309",
      text: "#0F172A",
      muted: "#475569",
      surface: "#F0FDF4",
      border: "#BBF7D0",
    },
  },
  {
    id: "charcoal-silver",
    label: "Charbon & Argent",
    palette: {
      primary: "#1E293B",
      accent: "#64748B",
      text: "#0F172A",
      muted: "#475569",
      surface: "#F8FAFC",
      border: "#CBD5E1",
    },
  },
];

const FALLBACK_FONTS: SystemFontsCatalog = {
  allFonts: [
    LATEX_ORIGINAL_MAIN_FONT,
    LATEX_ORIGINAL_SANS_FONT,
    LATEX_ORIGINAL_MONO_FONT,
    LATEX_ORIGINAL_MATH_FONT,
    "TeX Gyre Termes",
    "TeX Gyre Pagella",
    "TeX Gyre Heros",
    "TeX Gyre Cursor",
    "Amiri",
    "DejaVu Sans",
    "DejaVu Sans Mono",
    "DejaVu Serif",
    "FreeMono",
    "FreeSans",
    "FreeSerif",
  ],
  arabicFonts: ["Amiri", "FreeSerif", "Noto Naskh Arabic"],
  mathFonts: [
    LATEX_ORIGINAL_MATH_FONT,
    "TeX Gyre Termes Math",
    "TeX Gyre Pagella Math",
    "TeX Gyre DejaVu Math",
  ],
  source: "fallback",
};

const LOCAL_USER_THEMES_KEY = "wathiqa.userThemes.v1";

export async function listSystemFonts(): Promise<SystemFontsCatalog> {
  if (!isTauriRuntime()) {
    return FALLBACK_FONTS;
  }
  return invoke<SystemFontsCatalog>("list_system_fonts");
}

export async function loadProjectTheme(
  projectTexPath: string,
): Promise<LoadedProjectTheme | null> {
  if (!isTauriRuntime() || !projectTexPath.trim()) {
    return null;
  }
  return invoke<LoadedProjectTheme>("load_project_theme", {
    projectTexPath,
  });
}

export async function saveProjectTheme(params: {
  projectTexPath: string;
  themeJson: string;
  themeTex: string;
  forceOverwrite: boolean;
}): Promise<SavedProjectTheme> {
  return invoke<SavedProjectTheme>("save_project_theme", {
    projectTexPath: params.projectTexPath,
    themeJson: params.themeJson,
    themeTex: params.themeTex,
    forceOverwrite: params.forceOverwrite,
  });
}

function readLocalUserThemes(): SavedUserThemeItem[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(LOCAL_USER_THEMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedUserThemeItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalUserThemes(items: SavedUserThemeItem[]): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(LOCAL_USER_THEMES_KEY, JSON.stringify(items));
    }
  } catch {
    // Stockage local indisponible
  }
}

export async function listUserThemes(): Promise<SavedUserThemeItem[]> {
  if (isTauriRuntime()) {
    return invoke<SavedUserThemeItem[]>("list_user_themes");
  }
  return readLocalUserThemes().sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveUserTheme(params: {
  id: string;
  name: string;
  themeJson: string;
}): Promise<SavedUserThemeItem> {
  if (isTauriRuntime()) {
    return invoke<SavedUserThemeItem>("save_user_theme", {
      id: params.id,
      name: params.name,
      themeJson: params.themeJson,
    });
  }
  const safeId =
    params.id
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "-")
      .slice(0, 64) || `theme-${Date.now()}`;
  const item: SavedUserThemeItem = {
    id: safeId,
    name: params.name.trim() || safeId,
    updatedAt: Math.floor(Date.now() / 1000),
    themeJson: params.themeJson,
  };
  const existing = readLocalUserThemes().filter((t) => t.id !== safeId);
  writeLocalUserThemes([item, ...existing]);
  return item;
}

export async function deleteUserTheme(id: string): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>("delete_user_theme", { id });
  }
  const existing = readLocalUserThemes();
  const next = existing.filter((t) => t.id !== id);
  writeLocalUserThemes(next);
  return next.length !== existing.length;
}

export function exportThemeAsSty(
  config: WathiqaThemeConfig,
  packageName = "wathiqa-custom-theme",
): string {
  const safePkg = sanitizeIdentifierName(packageName, "wathiqa-custom-theme")
    .replace(/\s+/g, "-")
    .toLowerCase();
  const transpiled = transpileThemeToLatex(config);
  const body = transpiled.texBody
    .split("\n")
    .map((line) =>
      line.replace(/^\\usepackage(\[[^\]]*\])?\{([^}]+)\}/, (_m, opt, pkg) =>
        opt ? `\\RequirePackage${opt}{${pkg}}` : `\\RequirePackage{${pkg}}`,
      ),
    )
    .join("\n");
  return [
    "\\NeedsTeXFormat{LaTeX2e}",
    `\\ProvidesPackage{${safePkg}}[2026/12/05 Theme LaTeX genere par Wathiqa]`,
    "",
    body,
    "\\endinput",
    "",
  ].join("\n");
}

function stripLatexLineComments(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "%") {
          let backslashes = 0;
          let j = i - 1;
          while (j >= 0 && line[j] === "\\") {
            backslashes++;
            j--;
          }
          if (backslashes % 2 === 0) {
            return line.slice(0, i);
          }
        }
      }
      return line;
    })
    .join("\n");
}

/**
 * Détecte la classe LaTeX du document courant (`article`, `report`, `book`, `beamer`)
 * en ignorant les `\documentclass` mis en commentaire.
 */
export function detectDocumentKindFromSource(texSource: string): ThemeDocumentKind {
  const codeOnly = stripLatexLineComments(texSource);
  const match = /\\documentclass(?:\s*\[[^\]]*\])?\s*\{\s*([^}\s]+)\s*\}/.exec(
    codeOnly,
  );
  const cls = (match?.[1] ?? "").toLowerCase();
  if (cls === "beamer") {
    return "beamer";
  }
  if (cls === "report" || cls === "scrreprt") {
    return "report";
  }
  if (cls === "book" || cls === "scrbook") {
    return "book";
  }
  return "article";
}

export function suggestInitialPresetForSource(texSource: string): ThemeProfileId {
  const kind = detectDocumentKindFromSource(texSource);
  if (kind === "beamer") {
    return "beamer";
  }
  if (kind === "report") {
    return "thesis";
  }
  if (kind === "book") {
    return "book-academic";
  }
  return "latex-classic";
}

/**
 * Calcule l'état initial du Studio de Thèmes à partir des fichiers sur disque
 * (`.wathiqa/theme.json`, `wathiqa-theme.tex`) et impose le dialogue S10 en cas de
 * modification manuelle détectée via `wathiqa-hash`.
 */
export function resolveThemeStudioInitialState(
  loaded: LoadedProjectTheme | null,
  currentDocSource: string,
): ThemeStudioInitState {
  const detectedKind = detectDocumentKindFromSource(currentDocSource);
  const suggestedPreset = suggestInitialPresetForSource(currentDocSource);
  let config = createThemePreset(suggestedPreset);
  let jsonParseError: string | null = null;

  if (loaded?.themeJson && loaded.themeJson.trim().length > 0) {
    try {
      config = parseThemeConfig(loaded.themeJson);
    } catch (err) {
      jsonParseError = String(err);
      config = {
        ...config,
        documentKind: detectedKind,
      };
    }
  } else {
    config = {
      ...config,
      documentKind: detectedKind,
    };
  }

  const protection = checkThemeFileProtection(loaded?.themeTex ?? null);
  const guardMode: ThemeStudioGuardMode =
    protection.status === "modified_manually" ? "conflict_prompt" : "normal";

  return {
    config,
    guardMode,
    protection,
    jsonParseError,
  };
}

export function transitionThemeGuardMode(
  _current: ThemeStudioGuardMode,
  action: "keep_manual" | "revert_visual",
): ThemeStudioGuardMode {
  return action === "keep_manual" ? "keep_manual_raw" : "revert_authorized";
}

export function canSaveThemeToDisk(
  guardMode: ThemeStudioGuardMode,
  isReadonlyCorpus: boolean,
  hasProjectPath: boolean,
): boolean {
  if (isReadonlyCorpus || !hasProjectPath) {
    return false;
  }
  return guardMode === "normal" || guardMode === "revert_authorized";
}

/**
 * Débloque l'application immédiate d'un thème dans l'espace de travail (brouillon non
 * enregistré ou aperçu isolé `corpus/`), tout en respectant le verrou S10 si le
 * fichier `wathiqa-theme.tex` a été modifié manuellement.
 */
export function canApplyThemeInWorkspace(guardMode: ThemeStudioGuardMode): boolean {
  return guardMode === "normal" || guardMode === "revert_authorized";
}

function splitCommentIndex(line: string): number {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%") {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && line[j] === "\\") {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) {
        return i;
      }
    }
  }
  return -1;
}

function disableConflictingGeometryInPreamble(texSource: string): string {
  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  const lines = texSource.split(/\r?\n/);
  let changed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const commentAt = splitCommentIndex(line);
    const codePart = commentAt === -1 ? line : line.slice(0, commentAt);
    const trailingComment = commentAt === -1 ? "" : line.slice(commentAt);

    if (codePart.includes("\\begin{document}")) {
      break;
    }

    const match = /^(\s*)(\\usepackage(?:\s*\[[^\]]*\])?\s*\{\s*geometry\s*\})(\s*)$/.exec(
      codePart,
    );
    if (match) {
      const indent = match[1] ?? "";
      const pkgStmt = match[2] ?? "";
      const afterStmt = match[3] ?? "";
      lines[i] = `${indent}% [wathiqa-theme] ${pkgStmt}${afterStmt}${trailingComment}`;
      changed = true;
    }
  }

  return changed ? lines.join(nl) : texSource;
}

/**
 * Prépare la source `.tex` pour recevoir le thème :
 * 1. Neutralise non destructivement tout `\usepackage[...]{geometry}` si le thème gère `geometry`.
 * 2. Insère soit `\input{wathiqa-theme.tex}` (`external_file`), soit le bloc inline (`inline_preamble`).
 */
export function prepareDocumentForTheme(
  texSource: string,
  opts: {
    injectInput: boolean;
    documentKind: ThemeDocumentKind;
    injectionMode?: ThemeInjectionMode;
    texBody?: string;
    customMarginsEnabled?: boolean;
    themeFile?: string;
  },
): string {
  if (!opts.injectInput) {
    return texSource;
  }
  const withoutManagedBidi = stripManagedBilingualPreamble(texSource);
  const emitsGeometry =
    opts.documentKind !== "beamer" && opts.customMarginsEnabled !== false;
  const withoutClash = emitsGeometry
    ? disableConflictingGeometryInPreamble(withoutManagedBidi)
    : withoutManagedBidi;

  if (opts.injectionMode === "inline_preamble" && opts.texBody !== undefined) {
    return injectInlineThemeInPreamble(withoutClash, opts.texBody, opts.themeFile);
  }
  return ensureThemeInputInDocument(withoutClash, opts.themeFile);
}

function cleanCssFontFamily(raw: string, fallback: string): string {
  const cleaned = raw.replace(/["\\;{}\r\n]/g, "").trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function buildFontCssStack(fontName: string, role: "main" | "sans" | "mono" | "arabic"): string {
  const clean = cleanCssFontFamily(fontName, LATEX_ORIGINAL_MAIN_FONT);
  const quotes = `"${clean}"`;
  if (clean === LATEX_ORIGINAL_MAIN_FONT) {
    return `${quotes}, "LM Roman 10", "Latin Modern Roman", "Computer Modern", Georgia, serif`;
  }
  if (clean === LATEX_ORIGINAL_SANS_FONT) {
    return `${quotes}, "LM Sans 10", "Latin Modern Sans", system-ui, sans-serif`;
  }
  if (clean === LATEX_ORIGINAL_MONO_FONT) {
    return `${quotes}, "LM Mono 10", "Latin Modern Mono", "DejaVu Sans Mono", monospace`;
  }
  if (role === "arabic") {
    return `${quotes}, "Amiri", "Noto Naskh Arabic", serif`;
  }
  if (role === "mono") {
    return `${quotes}, "DejaVu Sans Mono", ui-monospace, monospace`;
  }
  if (role === "sans") {
    return `${quotes}, system-ui, -apple-system, sans-serif`;
  }
  return `${quotes}, "Georgia", "Amiri", serif`;
}

/**
 * Génère les variables CSS appliquées au Mode Visuel à partir de la
 * configuration de thème courante (et d'une éventuelle police survolée façon Word).
 */
export function buildVisualThemeCssVars(
  config: WathiqaThemeConfig | null,
  hoverPreviewFont?: string | null,
): Record<string, string> {
  if (!config) {
    if (hoverPreviewFont && hoverPreviewFont.trim()) {
      return {
        "--wq-doc-font-main": buildFontCssStack(hoverPreviewFont, "main"),
      };
    }
    return {};
  }

  const p = config.printMonochrome
    ? {
        primary: "#111111",
        accent: "#444444",
        text: "#000000",
        muted: "#555555",
        surface: "#F4F4F4",
        border: "#888888",
      }
    : config.palette;

  const ov = config.printMonochrome ? undefined : config.colorOverrides;

  const primary = `#${normalizeHexColor(p.primary, "#003A70")}`;
  const accent = `#${normalizeHexColor(p.accent, "#D49B15")}`;
  const text = `#${normalizeHexColor(ov?.bodyText ?? p.text, "#0F172A")}`;
  const muted = `#${normalizeHexColor(p.muted, "#475569")}`;
  const surface = `#${normalizeHexColor(p.surface, "#F5F8FC")}`;
  const border = `#${normalizeHexColor(p.border, "#CBD5E1")}`;
  const pageBg = ov?.pageBackground
    ? `#${normalizeHexColor(ov.pageBackground, "#FFFFFF")}`
    : "#FFFFFF";

  const effectiveMain =
    hoverPreviewFont && hoverPreviewFont.trim()
      ? hoverPreviewFont
      : config.fonts.main;
  const effectiveHeadings =
    config.fonts.headings && config.fonts.headings.trim()
      ? config.fonts.headings
      : config.headingsGranular?.mode === "latex-default"
        ? effectiveMain
        : config.fonts.sans;

  const lineHeight =
    config.typography?.customLineStretch !== undefined
      ? String(
          clampNumber(config.typography.customLineStretch * 1.45, 1.2, 2.8, 1.75),
        )
      : config.lineSpacing === "double"
        ? "2.25"
        : config.lineSpacing === "onehalf"
          ? "1.95"
          : "1.65";

  const padX = `${Math.round(Math.min(56, Math.max(16, config.marginsCm.left * 14)))}px`;
  const padY = `${Math.round(Math.min(40, Math.max(14, config.marginsCm.top * 8)))}px`;

  const h1Color = `#${normalizeHexColor(
    ov?.sectionHeading ?? ov?.chapterHeading ?? p.primary,
    primary,
  )}`;
  const h2Color = `#${normalizeHexColor(
    ov?.subsectionHeading ?? (config.headingStyle === "minimal" ? text : p.accent),
    primary,
  )}`;
  const h3Color = `#${normalizeHexColor(
    ov?.subsubsectionHeading ?? p.muted,
    muted,
  )}`;
  const linkColor = `#${normalizeHexColor(ov?.linkColor ?? p.primary, primary)}`;

  const h1Border =
    config.headingsGranular?.mode === "latex-default" ||
    config.headingStyle === "minimal"
      ? "none"
      : config.headingStyle === "accent-bar"
        ? `2px solid #${normalizeHexColor(ov?.headingRule ?? accent, accent)}`
        : `1px solid #${normalizeHexColor(ov?.headingRule ?? border, border)}`;

  const parIndent =
    config.typography?.paragraphMode === "parskip"
      ? "0em"
      : config.typography?.parIndentEm !== undefined
        ? `${config.typography.parIndentEm}em`
        : "0em";
  const parGap =
    config.typography?.paragraphMode === "parskip" &&
    config.typography.parSkipPt !== undefined
      ? `${Math.max(0.4, config.typography.parSkipPt / 10).toFixed(2)}em`
      : "0.78em";

  const badgeRadius = (shape: string | undefined): string => {
    if (shape === "circle") return "999px";
    if (shape === "square") return "0px";
    if (shape === "pill") return "999px";
    if (shape === "diamond") return "2px";
    return "4px";
  };
  const enumB = config.tikzNumbering?.enumerateBadge;
  const itemB = config.tikzNumbering?.itemizeBadge;
  const descB = config.tikzNumbering?.descriptionBadge;

  const hexToRgbaCss = (hex: string, alpha: number): string => {
    const clean = normalizeHexColor(hex, "1E3A8A");
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const headingDecoVars: Record<string, string> = {};
  const decoLevels: readonly HeadingLevelId[] = [
    "part",
    "chapter",
    "section",
    "subsection",
    "subsubsection",
  ];
  for (const lvl of decoLevels) {
    const spec = config.headingDecorations?.[lvl];
    if (!isActiveHeadingDecoration(spec)) continue;
    const acc = `#${normalizeHexColor(spec.accentColor ?? primary, primary)}`;
    const sec = `#${normalizeHexColor(spec.secondaryColor ?? accent, accent)}`;
    const isDark =
      spec.boxStyle === "solid-banner" || spec.boxStyle === "gradient";
    const fg = `#${normalizeHexColor(
      spec.textColor ?? (isDark ? "#FFFFFF" : primary),
      isDark ? "FFFFFF" : primary,
    )}`;
    const numFg = `#${normalizeHexColor(spec.numTextColor ?? "#FFFFFF", "FFFFFF")}`;
    const rPx = Math.round(clampNumber(spec.cornerRadiusMm ?? 2, 0, 8, 2, 1) * 3);

    const bg =
      spec.boxStyle === "soft-band"
        ? hexToRgbaCss(acc, 0.1)
        : spec.boxStyle === "solid-banner"
          ? acc
          : spec.boxStyle === "gradient"
            ? `linear-gradient(90deg, ${acc}, ${sec})`
            : spec.boxStyle === "framed"
              ? hexToRgbaCss(acc, 0.05)
              : spec.boxStyle === "tab"
                ? hexToRgbaCss(acc, 0.08)
                : "transparent";

    const borderCss =
      spec.boxStyle === "framed"
        ? `1.5px solid ${acc}`
        : spec.boxStyle === "tab"
          ? `1px solid ${hexToRgbaCss(acc, 0.34)}`
          : "none";

    const borderStart =
      spec.boxStyle === "tab"
        ? `4px solid ${acc}`
        : spec.lineStyle === "left-bar"
          ? `3.5px solid ${sec}`
          : "none";

    const borderBottom =
      spec.lineStyle === "underline"
        ? `2px solid ${sec}`
        : spec.lineStyle === "double-rule"
          ? `3px double ${sec}`
          : spec.lineStyle === "accent-line"
            ? `1px solid ${hexToRgbaCss(sec, 0.35)}`
            : "none";

    const pad =
      spec.boxStyle !== "none"
        ? "9px 13px"
        : spec.lineStyle === "left-bar"
          ? "4px 6px 4px 12px"
          : "4px 0 6px";

    const shadow =
      spec.dropShadow && spec.boxStyle !== "none"
        ? "0 3px 10px rgba(15, 23, 42, 0.15)"
        : "none";

    const isCircle = spec.numShape === "circle";
    const isHex = spec.numShape === "hexagon";
    const isRibbon = spec.numShape === "ribbon";
    const isPill = spec.numShape === "pill";
    const isSquare = spec.numShape === "square";
    const isGiant = spec.numShape === "giant";

    const numBg = isGiant
      ? "transparent"
      : isDark
        ? "rgba(255, 255, 255, 0.22)"
        : acc;
    const numColor = isGiant ? (isDark ? numFg : acc) : numFg;
    const numBorder =
      !isGiant && isDark ? "1px solid rgba(255, 255, 255, 0.45)" : "none";
    const numRadius =
      isCircle || isPill
        ? "999px"
        : isSquare || isHex || isRibbon || isGiant
          ? "0px"
          : `${Math.max(2, Math.min(8, rPx))}px`;
    const numClip = isHex
      ? "polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0% 50%)"
      : isRibbon
        ? "polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%)"
        : "none";
    const numPad = isGiant
      ? "0 10px 0 0"
      : isCircle || isHex
        ? "0 4px"
        : isRibbon
          ? "2px 13px 2px 8px"
          : "2px 8px";
    const numShadow =
      spec.dropShadow && spec.boxStyle === "none" && !isGiant
        ? "0 2px 5px rgba(15, 23, 42, 0.2)"
        : "none";

    const compactBadge = isCircle || isHex || isGiant;
    const safePrefix = (spec.prefixLabel ?? "")
      .replace(/["\\\r\n]/g, "")
      .trim();
    const cssPrefix =
      safePrefix && !compactBadge ? `"${safePrefix} "` : `""`;

    const k = `--wq-hdeco-${lvl}`;
    headingDecoVars[`${k}-bg`] = bg;
    headingDecoVars[`${k}-fg`] = fg;
    headingDecoVars[`${k}-border`] = borderCss;
    headingDecoVars[`${k}-border-start`] = borderStart;
    headingDecoVars[`${k}-border-bottom`] = borderBottom;
    headingDecoVars[`${k}-pad`] = pad;
    headingDecoVars[`${k}-radius`] = `${rPx}px`;
    headingDecoVars[`${k}-shadow`] = shadow;
    headingDecoVars[`${k}-align`] = spec.align ?? "left";
    headingDecoVars[`${k}-accent`] = acc;
    headingDecoVars[`${k}-sec`] = sec;
    headingDecoVars[`${k}-num-bg`] = numBg;
    headingDecoVars[`${k}-num-fg`] = numColor;
    headingDecoVars[`${k}-num-border`] = numBorder;
    headingDecoVars[`${k}-num-radius`] = numRadius;
    headingDecoVars[`${k}-num-clip`] = numClip;
    headingDecoVars[`${k}-num-pad`] = numPad;
    headingDecoVars[`${k}-num-shadow`] = numShadow;
    headingDecoVars[`${k}-prefix`] = cssPrefix;
  }

  return {
    "--wq-doc-primary": primary,
    "--wq-doc-accent": accent,
    "--wq-doc-text": text,
    "--wq-doc-muted": muted,
    "--wq-doc-surface": surface,
    "--wq-doc-border": border,
    "--wq-doc-page-bg": pageBg,
    "--wq-doc-h1-color": h1Color,
    "--wq-doc-h2-color": h2Color,
    "--wq-doc-h3-color": h3Color,
    "--wq-doc-link-color": linkColor,
    "--wq-doc-font-main": buildFontCssStack(effectiveMain, "main"),
    "--wq-doc-font-headings": buildFontCssStack(effectiveHeadings, "sans"),
    "--wq-doc-font-sans": buildFontCssStack(config.fonts.sans, "sans"),
    "--wq-doc-font-mono": buildFontCssStack(config.fonts.mono, "mono"),
    "--wq-doc-font-arabic": buildFontCssStack(config.fonts.arabic, "arabic"),
    "--wq-doc-line-height": lineHeight,
    "--wq-doc-pad-x": padX,
    "--wq-doc-pad-y": padY,
    "--wq-doc-h1-border": h1Border,
    "--wq-doc-par-indent": parIndent,
    "--wq-doc-par-gap": parGap,
    "--wq-enum-bg": `#${normalizeHexColor(enumB?.fillColor ?? primary, primary)}`,
    "--wq-enum-fg": `#${normalizeHexColor(enumB?.textColor ?? "#FFFFFF", "FFFFFF")}`,
    "--wq-enum-border": `#${normalizeHexColor(enumB?.strokeColor ?? enumB?.fillColor ?? primary, primary)}`,
    "--wq-enum-radius": badgeRadius(enumB?.shape),
    "--wq-item-bg": `#${normalizeHexColor(itemB?.fillColor ?? accent, accent)}`,
    "--wq-item-border": `#${normalizeHexColor(itemB?.strokeColor ?? itemB?.fillColor ?? accent, accent)}`,
    "--wq-item-radius": badgeRadius(itemB?.shape),
    "--wq-desc-bg": `#${normalizeHexColor(descB?.fillColor ?? primary, primary)}`,
    "--wq-desc-fg": `#${normalizeHexColor(descB?.textColor ?? "#FFFFFF", "FFFFFF")}`,
    "--wq-desc-border": `#${normalizeHexColor(descB?.strokeColor ?? descB?.fillColor ?? primary, primary)}`,
    "--wq-desc-radius": badgeRadius(descB?.shape),
    ...headingDecoVars,
  };
}

/**
 * Attributs `data-hdeco-*` posés sur `.wq-editor-pane` pour activer le rendu
 * temps réel des décorations de titres directement sur la feuille Word.
 */
export function buildHeadingDecorationDataAttrs(
  config: WathiqaThemeConfig | null,
): Record<string, string> {
  if (!config?.headingDecorations) return {};
  const attrs: Record<string, string> = {};
  const levels: readonly HeadingLevelId[] = [
    "part",
    "chapter",
    "section",
    "subsection",
    "subsubsection",
  ];
  for (const lvl of levels) {
    const spec = config.headingDecorations[lvl];
    if (!isActiveHeadingDecoration(spec)) continue;
    attrs[`data-hdeco-${lvl}`] = "1";
    attrs[`data-hdeco-${lvl}-num`] = spec.numShape;
    if (spec.lineStyle !== "none") {
      attrs[`data-hdeco-${lvl}-line`] = spec.lineStyle;
    }
  }
  return attrs;
}

export function buildFontOptionsList(
  installed: readonly string[],
  currentFont: string,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const trimmedCurrent = currentFont.trim();
  if (trimmedCurrent) {
    seen.add(trimmedCurrent);
    out.push(trimmedCurrent);
  }
  for (const font of installed) {
    const clean = font.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Partitionne le catalogue des polices façon Microsoft Word :
 * 1. Police originale LaTeX épinglée en tête (ex. Latin Modern Roman)
 * 2. Polices Académiques LaTeX réellement installées
 * 3. Toutes les autres polices installées sur l'ordinateur
 */
export function partitionFontCatalog(
  installedAll: readonly string[],
  installedArabic: readonly string[],
  role: "all" | AcademicFontRole = "all",
): PartitionedFontCatalog {
  const pool = role === "arabic" ? installedArabic : installedAll;
  const installedByLower = new Map<string, string>();
  for (const f of pool) {
    const clean = f.trim();
    if (clean && !installedByLower.has(clean.toLowerCase())) {
      installedByLower.set(clean.toLowerCase(), clean);
    }
  }

  const pinnedFamily =
    role === "arabic"
      ? "Amiri"
      : role === "sans"
        ? LATEX_ORIGINAL_SANS_FONT
        : role === "mono"
          ? LATEX_ORIGINAL_MONO_FONT
          : LATEX_ORIGINAL_MAIN_FONT;

  const pinned: FontOptionEntry[] = [];
  const academic: FontOptionEntry[] = [];
  const system: FontOptionEntry[] = [];
  const usedLower = new Set<string>();

  for (const meta of ACADEMIC_LATEX_FONTS) {
    if (role !== "all" && meta.role !== role) {
      continue;
    }
    const matchedInstalled = installedByLower.get(meta.family.toLowerCase());
    if (!matchedInstalled && !meta.alwaysInclude) {
      continue;
    }
    const resolvedFamily = matchedInstalled ?? meta.family;
    const entry: FontOptionEntry = {
      family: resolvedFamily,
      role: meta.role,
      badge: meta.badge,
      description: meta.description,
      sampleText: meta.sampleText,
      isLatexOriginal:
        meta.family === LATEX_ORIGINAL_MAIN_FONT ||
        meta.family === LATEX_ORIGINAL_SANS_FONT ||
        meta.family === LATEX_ORIGINAL_MONO_FONT,
    };

    usedLower.add(resolvedFamily.toLowerCase());
    if (meta.family === pinnedFamily) {
      pinned.push(entry);
    } else {
      academic.push(entry);
    }
  }

  for (const raw of pool) {
    const clean = raw.trim();
    if (!clean || usedLower.has(clean.toLowerCase())) {
      continue;
    }
    usedLower.add(clean.toLowerCase());
    system.push({
      family: clean,
      role: "system",
      sampleText: role === "arabic" ? "نموذج خط النظام ٢٠٢٦" : "AaBbCc Éé 0123",
    });
  }

  return { pinned, academic, system };
}

export function buildMathFontOptions(
  installedMath: readonly string[],
  mainFont: string,
): MathFontOption[] {
  const paired = PAIRED_MATH_FONTS[mainFont.trim()] ?? LATEX_ORIGINAL_MATH_FONT;
  const out: MathFontOption[] = [
    {
      value: "latex-default",
      label: "Latin Modern Math (Original LaTeX)",
      badge: "Original LaTeX",
    },
    {
      value: "auto-match",
      label: `Assortir au texte (${paired})`,
      badge: "Auto",
    },
  ];
  const seen = new Set<string>(["latex-default", "auto-match"]);
  for (const mf of installedMath) {
    const clean = mf.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push({
        value: clean,
        label: clean,
        badge: clean === LATEX_ORIGINAL_MATH_FONT ? "Original" : "unicode-math",
      });
    }
  }
  return out;
}
