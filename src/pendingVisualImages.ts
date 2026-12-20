import type { VisualPageSpec } from "../packages/transpilers/index.ts";
import { importProjectImageBytes, isTauriRuntime } from "./fsClient.ts";

export const PENDING_VISUAL_IMAGE_PREFIX = "wathiqa-pending://";

export interface PendingVisualImageRecord {
  src: string;
  fileName: string;
  bytes: Uint8Array;
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  isPdf: boolean;
}

const pendingImages = new Map<string, PendingVisualImageRecord>();

function sanitizePendingName(rawName: string): string {
  const base = rawName.replace(/\\/g, "/").split("/").pop() || "logo.png";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "logo.png";
}

export function isPendingVisualImageSrc(src: string | null | undefined): boolean {
  return typeof src === "string" && src.trim().startsWith(PENDING_VISUAL_IMAGE_PREFIX);
}

export function registerPendingVisualImage(params: {
  fileName: string;
  bytes: Uint8Array;
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  isPdf?: boolean;
}): PendingVisualImageRecord {
  const id = Math.random().toString(36).slice(2, 10);
  const safeName = sanitizePendingName(params.fileName);
  const src = `${PENDING_VISUAL_IMAGE_PREFIX}${id}/${safeName}`;
  const record: PendingVisualImageRecord = {
    src,
    fileName: safeName,
    bytes: new Uint8Array(params.bytes),
    previewUrl: params.previewUrl,
    naturalWidth: params.naturalWidth,
    naturalHeight: params.naturalHeight,
    isPdf: Boolean(params.isPdf),
  };
  pendingImages.set(src, record);
  return record;
}

export function getPendingVisualImage(
  src: string | null | undefined,
): PendingVisualImageRecord | null {
  if (!src) return null;
  return pendingImages.get(src.trim()) ?? null;
}

/**
 * Écrit sur disque (`images/`) tous les logos encore en mémoire (`wathiqa-pending://`)
 * dans une VisualPageSpec dès que le document `.tex` est enregistré.
 */
export async function persistPendingImagesInSpec(
  projectTexPath: string,
  spec: VisualPageSpec,
): Promise<{ spec: VisualPageSpec; persistedCount: number }> {
  if (!isTauriRuntime() || !projectTexPath.trim()) {
    return { spec, persistedCount: 0 };
  }
  let persistedCount = 0;
  const nextElements = await Promise.all(
    spec.elements.map(async (el) => {
      if (el.type !== "image" || !isPendingVisualImageSrc(el.src)) {
        return el;
      }
      const record = getPendingVisualImage(el.src);
      if (!record) {
        return el;
      }
      try {
        const imported = await importProjectImageBytes({
          projectTexPath,
          fileName: record.fileName,
          bytes: record.bytes,
        });
        persistedCount += 1;
        return {
          ...el,
          src: imported.latexPath,
        };
      } catch {
        return el;
      }
    }),
  );

  return {
    spec: persistedCount > 0 ? { ...spec, elements: nextElements } : spec,
    persistedCount,
  };
}
