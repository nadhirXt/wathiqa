import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { inferImageMimeType, readProjectImageBytes } from "./fsClient.ts";
import { getPendingVisualImage, isPendingVisualImageSrc } from "./pendingVisualImages.ts";

if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ResolvedVisualImagePreview {
  url: string;
  naturalWidth: number;
  naturalHeight: number;
  isPdf: boolean;
  revoke?: () => void;
}

/**
 * Parse viewBox / width / height d'un SVG en secours lorsque WebKitGTK retourne 0×0.
 */
export function parseSvgNaturalSize(
  svgText: string,
): { width: number; height: number } | null {
  const svgTagMatch = svgText.match(/<svg\b[^>]*>/i);
  if (!svgTagMatch) return null;
  const tag = svgTagMatch[0];

  const vbMatch = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const nums = vbMatch[1]!
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && Number.isFinite(nums[2]) && Number.isFinite(nums[3]) && nums[2]! > 0 && nums[3]! > 0) {
      return { width: nums[2]!, height: nums[3]! };
    }
  }

  const wMatch = tag.match(/\bwidth\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)/i);
  const hMatch = tag.match(/\bheight\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)/i);
  const w = wMatch ? Number(wMatch[1]) : 0;
  const h = hMatch ? Number(hMatch[1]) : 0;
  if (w > 0 && h > 0) {
    return { width: w, height: h };
  }
  return null;
}

export function probeImageDimensionsFromUrl(
  url: string,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width || 0;
      const height = img.naturalHeight || img.height || 0;
      resolve(width > 0 && height > 0 ? { width, height } : null);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Rend la page 1 d'un logo PDF en PNG net (fond transparent) via pdfjs-dist.
 */
export async function renderPdfFirstPagePreview(
  bytes: Uint8Array,
  maxDimPx = 512,
): Promise<ResolvedVisualImagePreview | null> {
  let pdfDoc: Awaited<ReturnType<typeof pdfjsLib.getDocument>["promise"]> | null = null;
  try {
    const task = pdfjsLib.getDocument({ data: bytes.slice() });
    pdfDoc = await task.promise;
    const page = await pdfDoc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const baseMax = Math.max(1, baseViewport.width, baseViewport.height);
    const renderScale = Math.max(0.5, Math.min(4, maxDimPx / baseMax));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return null;

    await page.render({
      canvasContext: ctx,
      viewport,
      background: "rgba(0,0,0,0)",
    }).promise;

    const dataUrl = canvas.toDataURL("image/png");
    return {
      url: dataUrl,
      naturalWidth: baseViewport.width,
      naturalHeight: baseViewport.height,
      isPdf: true,
    };
  } catch {
    return null;
  } finally {
    if (pdfDoc) {
      void pdfDoc.destroy().catch(() => {});
    }
  }
}

async function resolveBytesPreview(
  bytes: Uint8Array,
  fileNameOrPath: string,
): Promise<ResolvedVisualImagePreview | null> {
  const lower = fileNameOrPath.trim().toLowerCase();
  const looksPdf =
    lower.endsWith(".pdf") ||
    (bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d);

  if (looksPdf) {
    return renderPdfFirstPagePreview(bytes);
  }

  const mime = inferImageMimeType(fileNameOrPath);
  const blob = new Blob([new Uint8Array(bytes)], { type: mime });
  const blobUrl = URL.createObjectURL(blob);

  let dims = await probeImageDimensionsFromUrl(blobUrl);
  if ((!dims || dims.width <= 0 || dims.height <= 0) && mime === "image/svg+xml") {
    try {
      const svgText = new TextDecoder("utf-8").decode(bytes);
      dims = parseSvgNaturalSize(svgText);
    } catch {
      // ignore decode failure
    }
  }

  return {
    url: blobUrl,
    naturalWidth: dims?.width ?? 0,
    naturalHeight: dims?.height ?? 0,
    isPdf: false,
    revoke: () => URL.revokeObjectURL(blobUrl),
  };
}

export async function resolveFilePreview(file: File): Promise<{
  bytes: Uint8Array;
  preview: ResolvedVisualImagePreview;
} | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) return null;
  const preview = await resolveBytesPreview(bytes, file.name);
  if (!preview) return null;
  return { bytes, preview };
}

export async function resolveProjectImagePreview(
  projectTexPath: string | null,
  rawSrc: string,
): Promise<ResolvedVisualImagePreview | null> {
  const src = rawSrc.trim();
  if (!src) return null;

  if (isPendingVisualImageSrc(src)) {
    const pending = getPendingVisualImage(src);
    if (!pending) return null;
    return {
      url: pending.previewUrl,
      naturalWidth: pending.naturalWidth,
      naturalHeight: pending.naturalHeight,
      isPdf: pending.isPdf,
    };
  }

  if (/^(data:|blob:|https?:)/i.test(src)) {
    const dims = await probeImageDimensionsFromUrl(src);
    return {
      url: src,
      naturalWidth: dims?.width ?? 0,
      naturalHeight: dims?.height ?? 0,
      isPdf: false,
    };
  }

  const bytes = await readProjectImageBytes(projectTexPath, src);
  if (!bytes) return null;
  return resolveBytesPreview(bytes, src);
}
