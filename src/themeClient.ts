import { invoke } from "@tauri-apps/api/core";
import {
  checkThemeFileProtection,
  createThemePreset,
  parseThemeConfig,
  type ThemeDocumentKind,
  type ThemePaletteConfig,
  type ThemeProfileId,
  type ThemeProtectionReport,
  type WathiqaThemeConfig,
} from "../packages/transpilers/index.ts";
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
