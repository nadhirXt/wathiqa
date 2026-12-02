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
  return /\.(png|jpe?g|pdf|eps)$/i.test(filePath.trim());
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

function inferImageMimeType(imagePath: string): string {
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
  return "image/png";
}

/**
 * Charge une image raster du projet via Tauri sous forme d'URL `blob:` pour l'aperçu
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
  try {
    const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
      "read_project_image",
      {
        projectTexPath,
        imagePath: imagePath.trim(),
      },
    );
    const bytes =
      raw instanceof Uint8Array
        ? new Uint8Array(raw)
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(raw);
    const blob = new Blob([bytes], { type: inferImageMimeType(imagePath) });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function parentDirectoryOf(fullPath: string): string {
  const normalized = fullPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  if (idx <= 0) {
    return "/";
  }
  return normalized.slice(0, idx);
}
