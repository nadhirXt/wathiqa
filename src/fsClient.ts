import { invoke } from "@tauri-apps/api/core";

export type LineEnding = "LF" | "CRLF";

export interface TexDocument {
  path: string;
  fileName: string;
  content: string;
  lineEnding: LineEnding;
  hasBom: boolean;
  sha256: string;
  hasWathiqaDir: boolean;
  wathiqaDir: string | null;
  isReadonlyCorpus: boolean;
}

export interface SaveResult {
  path: string;
  sha256: string;
  bytesWritten: number;
  lineEnding: LineEnding;
}

export interface DirEntryItem {
  name: string;
  path: string;
  isDir: boolean;
  isTex: boolean;
  isImage: boolean;
}

export interface ImportedImage {
  latexPath: string;
  fullPath: string;
  copiedToImagesDir: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isSupportedGraphicPath(filePath: string): boolean {
  return /\.(png|jpe?g|pdf|eps|webp|svg)$/i.test(filePath.trim());
}

export async function openTexDocument(path: string): Promise<TexDocument> {
  return invoke<TexDocument>("open_tex_document", { path });
}

export async function saveTexDocument(params: {
  path: string;
  content: string;
  lineEnding: LineEnding;
  hasBom: boolean;
}): Promise<SaveResult> {
  return invoke<SaveResult>("save_tex_document", {
    path: params.path,
    content: params.content,
    lineEnding: params.lineEnding,
    hasBom: params.hasBom,
  });
}

export async function listDirectory(
  path?: string,
): Promise<[string, DirEntryItem[]]> {
  return invoke<[string, DirEntryItem[]]>("list_directory", {
    path: path ?? null,
  });
}

export async function importProjectImage(params: {
  projectTexPath: string | null;
  sourceImagePath: string;
  copyToImagesDir: boolean;
}): Promise<ImportedImage> {
  return invoke<ImportedImage>("import_project_image", {
    projectTexPath: params.projectTexPath,
    sourceImagePath: params.sourceImagePath,
    copyToImagesDir: params.copyToImagesDir,
  });
}

export async function importProjectImageBytes(params: {
  projectTexPath: string | null;
  fileName: string;
  bytes: Uint8Array;
}): Promise<ImportedImage> {
  return invoke<ImportedImage>("import_project_image_bytes", {
    projectTexPath: params.projectTexPath,
    fileName: params.fileName,
    bytes: Array.from(params.bytes),
  });
}

export async function readCompiledPdfBytes(path: string): Promise<Uint8Array> {
  const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
    "read_compiled_pdf",
    { path },
  );
  if (raw instanceof Uint8Array) {
    return new Uint8Array(raw);
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw);
  }
  return new Uint8Array(raw);
}

export function inferImageMimeType(imagePath: string): string {
  const clean = imagePath.trim().toLowerCase();
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (clean.endsWith(".webp")) {
    return "image/webp";
  }
  if (clean.endsWith(".gif")) {
    return "image/gif";
  }
  if (clean.endsWith(".svg")) {
    return "image/svg+xml";
  }
  if (clean.endsWith(".pdf")) {
    return "application/pdf";
  }
  return "image/png";
}

/**
 * Lit les octets bruts d'une image/logo (PNG, JPG, WebP, GIF, SVG, PDF) appartenant au projet.
 */
export async function readProjectImageBytes(
  projectTexPath: string | null,
  imagePath: string,
): Promise<Uint8Array | null> {
  if (!isTauriRuntime() || !projectTexPath || !imagePath.trim()) {
    return null;
  }
  if (/\.eps$/i.test(imagePath.trim())) {
    return null;
  }
  try {
    const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
      "read_project_image",
      {
        projectTexPath,
        imagePath: imagePath.trim(),
      },
    );
    if (raw instanceof Uint8Array) {
      return new Uint8Array(raw);
    }
    if (raw instanceof ArrayBuffer) {
      return new Uint8Array(raw);
    }
    return new Uint8Array(raw);
  } catch {
    return null;
  }
}

/**
 * Charge une image raster/SVG du projet via Tauri sous forme d'URL `blob:` pour l'aperçu
 * en Mode Visuel Word (à révoquer avec `URL.revokeObjectURL` au démontage).
 */
export async function readProjectImageBlobUrl(
  projectTexPath: string | null,
  imagePath: string,
): Promise<string | null> {
  if (!isTauriRuntime() || !projectTexPath || !imagePath.trim()) {
    return null;
  }
  if (/\.(pdf|eps)$/i.test(imagePath.trim())) {
    return null;
  }
  const bytes = await readProjectImageBytes(projectTexPath, imagePath);
  if (!bytes) {
    return null;
  }
  const blob = new Blob([new Uint8Array(bytes)], { type: inferImageMimeType(imagePath) });
  return URL.createObjectURL(blob);
}

export function parentDirectoryOf(fullPath: string): string {
  const normalized = fullPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  if (idx <= 0) {
    return "/";
  }
  return normalized.slice(0, idx);
}

export interface ProjectSearchMatch {
  filePath: string;
  relativePath: string;
  line: number;
  column: number;
  lineText: string;
}

export interface ProjectSearchResult {
  matches: ProjectSearchMatch[];
  truncated: boolean;
  filesScanned: number;
}

export async function searchProjectFiles(params: {
  dir: string;
  query: string;
  caseSensitive?: boolean;
}): Promise<ProjectSearchResult> {
  return invoke<ProjectSearchResult>("search_project_files", {
    dir: params.dir,
    query: params.query,
    caseSensitive: params.caseSensitive ?? false,
  });
}

export async function getFileSha256(path: string): Promise<string | null> {
  return invoke<string | null>("get_file_sha256", { path });
}

const LAST_BROWSE_DIR_KEY = "wathiqa.lastBrowseDir";

export function loadLastBrowseDir(): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(LAST_BROWSE_DIR_KEY);
      return raw && raw.trim() ? raw.trim() : null;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLastBrowseDir(dir: string | null | undefined): void {
  if (!dir || !dir.trim()) return;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(LAST_BROWSE_DIR_KEY, dir.trim());
    }
  } catch {
    // ignore storage errors
  }
}

export async function pickOpenTexFile(initialDir?: string | null): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const picked = await invoke<string | null>("pick_open_tex_file", {
    initialDir: initialDir ?? loadLastBrowseDir() ?? null,
  });
  if (picked) {
    saveLastBrowseDir(parentDirectoryOf(picked));
  }
  return picked;
}

export async function pickSaveTexFile(
  initialDir?: string | null,
  defaultName?: string | null,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const picked = await invoke<string | null>("pick_save_tex_file", {
    initialDir: initialDir ?? loadLastBrowseDir() ?? null,
    defaultName: defaultName ?? "document.tex",
  });
  if (picked) {
    saveLastBrowseDir(parentDirectoryOf(picked));
  }
  return picked;
}

export async function pickImageFiles(
  initialDir?: string | null,
  multiple = false,
): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const picked = await invoke<string[]>("pick_image_files", {
    initialDir: initialDir ?? loadLastBrowseDir() ?? null,
    multiple,
  });
  if (picked.length > 0 && picked[0]) {
    saveLastBrowseDir(parentDirectoryOf(picked[0]));
  }
  return picked;
}

export async function readLocalGraphicBytes(path: string): Promise<Uint8Array | null> {
  if (!isTauriRuntime() || !path.trim()) return null;
  try {
    const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
      "read_local_graphic_bytes",
      { path: path.trim() },
    );
    if (raw instanceof Uint8Array) return new Uint8Array(raw);
    if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
    return new Uint8Array(raw);
  } catch {
    return null;
  }
}

export async function copyDocumentSupportAssets(
  oldTexPath: string,
  newTexPath: string,
): Promise<number> {
  if (!isTauriRuntime() || !oldTexPath.trim() || !newTexPath.trim()) return 0;
  try {
    return await invoke<number>("copy_document_support_assets", {
      oldTexPath,
      newTexPath,
    });
  } catch {
    return 0;
  }
}

export async function saveExportedBinary(params: {
  defaultName: string;
  initialDir?: string | null;
  filterName: string;
  filterExt: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<{ saved: boolean; path?: string }> {
  if (isTauriRuntime()) {
    const savedPath = await invoke<string | null>("save_exported_binary", {
      defaultName: params.defaultName,
      initialDir: params.initialDir ?? loadLastBrowseDir() ?? null,
      filterName: params.filterName,
      filterExt: params.filterExt,
      bytes: Array.from(params.bytes),
    });
    if (savedPath) {
      saveLastBrowseDir(parentDirectoryOf(savedPath));
      return { saved: true, path: savedPath };
    }
    return { saved: false };
  }
  const blob = new Blob([params.bytes.slice().buffer as ArrayBuffer], {
    type: params.mimeType,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = params.defaultName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { saved: true, path: params.defaultName };
}
