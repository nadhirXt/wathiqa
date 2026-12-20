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
