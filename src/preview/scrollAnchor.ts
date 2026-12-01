export interface ScrollSnapshot {
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  scrollWidth: number;
  clientHeight: number;
  clientWidth: number;
}

export const MIN_PDF_ZOOM = 0.4;
export const MAX_PDF_ZOOM = 3.0;
export const PDF_ZOOM_STEP = 0.15;

export function clampZoom(scale: number): number {
  const clamped = Math.min(MAX_PDF_ZOOM, Math.max(MIN_PDF_ZOOM, scale));
  return Math.round(clamped * 100) / 100;
}

export function computeFitWidthScale(
  containerWidthPx: number,
  pageWidthPoints: number,
  horizontalPaddingPx = 32,
): number {
  if (containerWidthPx <= horizontalPaddingPx || pageWidthPoints <= 0) {
    return 1.0;
  }
  const available = containerWidthPx - horizontalPaddingPx;
  return clampZoom(available / pageWidthPoints);
}

/**
 * Restaure exactement la position de défilement lors du rechargement d'un PDF recompilé
 * au même niveau de zoom (zéro saut en haut de page, zéro dérive de pixels).
 */
export function computeReloadedScrollPosition(
  prev: ScrollSnapshot,
  nextScrollHeight: number,
  nextScrollWidth: number,
): { scrollTop: number; scrollLeft: number } {
  const maxTop = Math.max(0, nextScrollHeight - prev.clientHeight);
  const maxLeft = Math.max(0, nextScrollWidth - prev.clientWidth);
  return {
    scrollTop: Math.min(Math.max(0, prev.scrollTop), maxTop),
    scrollLeft: Math.min(Math.max(0, prev.scrollLeft), maxLeft),
  };
}

/**
 * Recalcule le défilement lors d'un changement de zoom pour garder le centre
 * visible de la page exactement au milieu de la fenêtre.
 */
export function computeZoomedScrollPosition(
  prev: ScrollSnapshot,
  prevScale: number,
  nextScale: number,
  nextScrollHeight: number,
  nextScrollWidth: number,
): { scrollTop: number; scrollLeft: number } {
  if (prevScale <= 0 || nextScale <= 0) {
    return { scrollTop: prev.scrollTop, scrollLeft: prev.scrollLeft };
  }
  const factor = nextScale / prevScale;
  const centerY = prev.scrollTop + prev.clientHeight / 2;
  const centerX = prev.scrollLeft + prev.clientWidth / 2;

  const targetTop = centerY * factor - prev.clientHeight / 2;
  const targetLeft = centerX * factor - prev.clientWidth / 2;

  const maxTop = Math.max(0, nextScrollHeight - prev.clientHeight);
  const maxLeft = Math.max(0, nextScrollWidth - prev.clientWidth);

  return {
    scrollTop: Math.round(Math.min(Math.max(0, targetTop), maxTop)),
    scrollLeft: Math.round(Math.min(Math.max(0, targetLeft), maxLeft)),
  };
}
