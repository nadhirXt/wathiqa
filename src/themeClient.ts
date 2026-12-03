import { invoke } from "@tauri-apps/api/core";
import {
  checkThemeFileProtection,
  createThemePreset,
  ensureThemeInputInDocument,
  normalizeHexColor,
  parseThemeConfig,
  type ThemeDocumentKind,
  type ThemePaletteConfig,
  type ThemeProfileId,
  type ThemeProtectionReport,
  type WathiqaThemeConfig,
} from "../packages/transpilers/index.ts";
import { stripManagedBilingualPreamble } from "./editor/visual/latexBilingual.ts";
import { isTauriRuntime } from "./fsClient.ts";

export interface SystemFontsCatalog {
  allFonts: string[];
  arabicFonts: string[];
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

export const QUICK_PALETTES: readonly QuickPalettePreset[] = [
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
    "Amiri",
    "DejaVu Sans",
    "DejaVu Sans Mono",
    "DejaVu Serif",
    "FreeMono",
    "FreeSans",
    "FreeSerif",
    "Latin Modern Roman",
  ],
  arabicFonts: ["Amiri", "FreeSerif", "Noto Naskh Arabic"],
  source: "fallback",
};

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
  if (kind === "report" || kind === "book") {
    return "corporate";
  }
  return "academic";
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
 * Prépare la source `.tex` pour recevoir `wathiqa-theme.tex` :
 * 1. Neutralise non destructivement tout `\usepackage[...]{geometry}` dans le préambule
 *    (hors Beamer) afin d'éviter `Option clash for package geometry`.
 * 2. Insère `\input{wathiqa-theme.tex}` avant `\begin{document}` de manière idempotente.
 */
export function prepareDocumentForTheme(
  texSource: string,
  opts: { injectInput: boolean; documentKind: ThemeDocumentKind },
): string {
  if (!opts.injectInput) {
    return texSource;
  }
  const withoutManagedBidi = stripManagedBilingualPreamble(texSource);
  const withoutClash =
    opts.documentKind === "beamer"
      ? withoutManagedBidi
      : disableConflictingGeometryInPreamble(withoutManagedBidi);
  return ensureThemeInputInDocument(withoutClash);
}

function cleanCssFontFamily(raw: string, fallback: string): string {
  const cleaned = raw.replace(/["\\;{}\r\n]/g, "").trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Génère les variables CSS appliquées au Mode Visuel CodeMirror à partir de la
 * configuration de thème courante.
 */
export function buildVisualThemeCssVars(
  config: WathiqaThemeConfig | null,
): Record<string, string> {
  if (!config) {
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

  const primary = `#${normalizeHexColor(p.primary, "#003A70")}`;
  const accent = `#${normalizeHexColor(p.accent, "#D49B15")}`;
  const text = `#${normalizeHexColor(p.text, "#0F172A")}`;
  const muted = `#${normalizeHexColor(p.muted, "#475569")}`;
  const surface = `#${normalizeHexColor(p.surface, "#F5F8FC")}`;
  const border = `#${normalizeHexColor(p.border, "#CBD5E1")}`;

  const mainFont = cleanCssFontFamily(config.fonts.main, "FreeSerif");
  const sansFont = cleanCssFontFamily(config.fonts.sans, "FreeSans");
  const monoFont = cleanCssFontFamily(config.fonts.mono, "DejaVu Sans Mono");
  const arabicFont = cleanCssFontFamily(config.fonts.arabic, "Amiri");

  const lineHeight =
    config.lineSpacing === "double"
      ? "2.25"
      : config.lineSpacing === "onehalf"
        ? "1.95"
        : "1.65";

  const padX = `${Math.round(Math.min(56, Math.max(16, config.marginsCm.left * 14)))}px`;
  const padY = `${Math.round(Math.min(40, Math.max(14, config.marginsCm.top * 8)))}px`;

  const h1Border =
    config.headingStyle === "minimal"
      ? "none"
      : config.headingStyle === "accent-bar"
        ? `2px solid ${accent}`
        : `1px solid ${border}`;

  return {
    "--wq-doc-primary": primary,
    "--wq-doc-accent": accent,
    "--wq-doc-text": text,
    "--wq-doc-muted": muted,
    "--wq-doc-surface": surface,
    "--wq-doc-border": border,
    "--wq-doc-font-main": `"${mainFont}", "Georgia", "Amiri", serif`,
    "--wq-doc-font-sans": `"${sansFont}", system-ui, -apple-system, sans-serif`,
    "--wq-doc-font-mono": `"${monoFont}", "DejaVu Sans Mono", ui-monospace, monospace`,
    "--wq-doc-font-arabic": `"${arabicFont}", "Amiri", serif`,
    "--wq-doc-line-height": lineHeight,
    "--wq-doc-pad-x": padX,
    "--wq-doc-pad-y": padY,
    "--wq-doc-h1-border": h1Border,
  };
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
