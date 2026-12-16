import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./fsClient.ts";

export type TexDistroKind = "tex_live" | "mik_tex" | "tiny_tex_bundled" | "unknown";

export interface TexToolStatus {
  found: boolean;
  path: string | null;
}

export interface TexEnvironmentInfo {
  distro: TexDistroKind;
  distroLabel: string;
  activeBinDir: string | null;
  customBinDir: string | null;
  bundledTinytexDir: string | null;
  usingBundledTinytex: boolean;
  pdflatex: TexToolStatus;
  lualatex: TexToolStatus;
  xelatex: TexToolStatus;
  latexmk: TexToolStatus;
  biber: TexToolStatus;
  bibtex: TexToolStatus;
  makeindex: TexToolStatus;
  kpsewhich: TexToolStatus;
  tlmgr: TexToolStatus;
  miktexPkg: TexToolStatus;
  perlAvailable: boolean;
  canUseLatexmk: boolean;
  canInstallPackages: boolean;
  searchedDirs: string[];
}

export interface LocalPackageIndex {
  packages: string[];
  classes: string[];
  source: string;
  rootsScanned: string[];
  durationMs: number;
}

export interface PackageInstallResult {
  packageName: string;
  manager: string;
  success: boolean;
  commandDisplay: string;
  output: string;
}

export interface BibEntrySummary {
  key: string;
  entryType: string;
  title: string | null;
  author: string | null;
  year: string | null;
  sourceFile: string;
}

export interface ProjectCompletionAssets {
  bibEntries: BibEntrySummary[];
  images: string[];
  texFiles: string[];
}

const CUSTOM_BIN_STORAGE_KEY = "wathiqa.customTexBinDir";
const SHELL_ESCAPE_PREFIX = "wathiqa.shellEscape:";

export async function detectTexEnvironment(
  customBinDir?: string | null,
): Promise<TexEnvironmentInfo | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<TexEnvironmentInfo>("detect_tex_environment", {
    customBinDir: customBinDir?.trim() || null,
  });
}

export async function indexLocalPackages(
  customBinDir?: string | null,
  projectTexPath?: string | null,
  forceRefresh = false,
): Promise<LocalPackageIndex | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<LocalPackageIndex>("index_local_packages", {
    customBinDir: customBinDir?.trim() || null,
    projectTexPath: projectTexPath?.trim() || null,
    forceRefresh,
  });
}

export async function installMissingPackage(
  packageName: string,
  customBinDir?: string | null,
): Promise<PackageInstallResult> {
  const cleanName = normalizePackageInstallName(packageName);
  if (!isTauriRuntime()) {
    return {
      packageName: cleanName,
      manager: "none",
      success: false,
      commandDisplay: `tlmgr install ${cleanName}`,
      output: "L'installation de paquets nécessite l'application bureau Tauri.",
    };
  }
  return invoke<PackageInstallResult>("install_missing_package", {
    packageName: cleanName,
    customBinDir: customBinDir?.trim() || null,
  });
}

export function loadCustomTexBinDir(): string {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return "";
    }
    return window.localStorage.getItem(CUSTOM_BIN_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveCustomTexBinDir(dir: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const clean = dir.trim();
      if (clean) {
        window.localStorage.setItem(CUSTOM_BIN_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(CUSTOM_BIN_STORAGE_KEY);
      }
    }
  } catch {
    // Stockage local indisponible
  }
}

export function normalizeProjectShellEscapeKey(
  projectTexPath: string | null,
): string {
  const clean = projectTexPath?.replace(/\\/g, "/").trim() ?? "";
  return `${SHELL_ESCAPE_PREFIX}${clean || "__unsaved_draft__"}`;
}

export function loadProjectShellEscape(projectTexPath: string | null): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }
    const raw = window.localStorage.getItem(
      normalizeProjectShellEscapeKey(projectTexPath),
    );
    return raw === "1" || raw === "true";
  } catch {
    return false;
  }
}

export function saveProjectShellEscape(
  projectTexPath: string | null,
  enabled: boolean,
): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const key = normalizeProjectShellEscapeKey(projectTexPath);
      if (enabled) {
        window.localStorage.setItem(key, "1");
      } else {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Stockage local indisponible
  }
}

export function normalizePackageInstallName(rawStyOrCls: string): string {
  return rawStyOrCls
    .trim()
    .replace(/\.(sty|cls)$/i, "");
}

export function formatDistroBadge(
  env: TexEnvironmentInfo | null,
  pkgCount: number | null,
): string {
  if (!env) {
    return "TeX : …";
  }
  if (env.distro === "unknown") {
    return "TeX non détecté";
  }
  const base =
    env.distro === "tiny_tex_bundled"
      ? "TinyTeX embarqué"
      : env.distro === "mik_tex"
        ? "MiKTeX"
        : "TeX Live";
  if (pkgCount !== null && pkgCount > 0) {
    return `${base} · ${pkgCount} paquets`;
  }
  return base;
}

export async function scanProjectCompletionAssets(
  projectTexPath: string | null,
): Promise<ProjectCompletionAssets> {
  if (!isTauriRuntime() || !projectTexPath?.trim()) {
    return { bibEntries: [], images: [], texFiles: [] };
  }
  return invoke<ProjectCompletionAssets>("scan_project_completion_assets", {
    projectTexPath: projectTexPath.trim(),
  });
}
