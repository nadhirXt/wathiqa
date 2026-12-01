import { invoke } from "@tauri-apps/api/core";

export interface ForwardSyncRequest {
  synctexPath: string;
  line: number;
  column?: number;
}

export interface PdfSyncRect {
  page: number;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
}

export interface BackwardSyncRequest {
  synctexPath: string;
  userTexPath: string | null;
  page: number;
  xPt: number;
  yPt: number;
}

export interface SourceSyncLocation {
  filePath: string;
  line: number;
  column: number;
  isCurrentDocument: boolean;
}

/**
 * Convertit les coordonnées pixels d'un clic sur une page PDF rendue à l'échelle `scale`
 * en coordonnées points PDF (`bp`, `1/72 in`) attendues par `synctex edit`.
 */
export function clientClickToPdfPoint(
  offsetXpx: number,
  offsetYpx: number,
  scale: number,
): { xPt: number; yPt: number } {
  const safeScale = scale > 0 ? scale : 1.0;
  return {
    xPt: Math.max(0, Math.round((offsetXpx / safeScale) * 100) / 100),
    yPt: Math.max(0, Math.round((offsetYpx / safeScale) * 100) / 100),
  };
}

/**
 * Convertit un rectangle SyncTeX en points PDF vers sa boîte CSS en pixels sur la page zoomée.
 */
export function pdfRectToCssBox(
  rect: PdfSyncRect,
  scale: number,
): { left: number; top: number; width: number; height: number } {
  const safeScale = scale > 0 ? scale : 1.0;
  return {
    left: Math.max(0, Math.round(rect.xPt * safeScale) - 3),
    top: Math.max(0, Math.round(rect.yPt * safeScale) - 2),
    width: Math.max(18, Math.round(rect.widthPt * safeScale) + 6),
    height: Math.max(14, Math.round(rect.heightPt * safeScale) + 4),
  };
}

/**
 * Calcule le `scrollTop` optimal pour centrer verticalement la zone SyncTeX dans l'aperçu PDF.
 */
export function computeCenteredPageScrollTop(
  pageOffsetTopPx: number,
  boxTopPx: number,
  boxHeightPx: number,
  viewportHeightPx: number,
  scrollHeightPx: number,
): number {
  const boxCenterY = pageOffsetTopPx + boxTopPx + boxHeightPx / 2;
  const rawTop = boxCenterY - viewportHeightPx / 2;
  const maxTop = Math.max(0, scrollHeightPx - viewportHeightPx);
  return Math.round(Math.min(Math.max(0, rawTop), maxTop));
}

export async function synctexForward(
  request: ForwardSyncRequest,
): Promise<PdfSyncRect> {
  return invoke<PdfSyncRect>("synctex_forward", { request });
}

export async function synctexBackward(
  request: BackwardSyncRequest,
): Promise<SourceSyncLocation> {
  return invoke<SourceSyncLocation>("synctex_backward", { request });
}
