import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  type CompileResult,
  formatAccelerationLabel,
} from "../compilerClient.ts";
import { readCompiledPdfBytes } from "../fsClient.ts";
import {
  clampZoom,
  computeFitWidthScale,
  computeReloadedScrollPosition,
  computeZoomedScrollPosition,
  PDF_ZOOM_STEP,
  type ScrollSnapshot,
} from "./scrollAnchor.ts";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PageMetric {
  pageNumber: number;
  baseWidthPt: number;
  baseHeightPt: number;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  baseWidthPt: number;
  baseHeightPt: number;
}

/**
 * Rendu d'une page PDF par double tampon hors écran :
 * l'ancienne image reste affichée sur le `<canvas>` visible jusqu'à la fin exacte
 * du tracé de la nouvelle page -> zéro flash blanc, zéro clignotement.
 */
function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  baseWidthPt,
  baseHeightPt,
}: PdfPageCanvasProps) {
  const visibleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cssWidth = Math.max(1, Math.round(baseWidthPt * scale));
  const cssHeight = Math.max(1, Math.round(baseHeightPt * scale));

  useEffect(() => {
    let cancelled = false;
    let activeRenderTask: ReturnType<PDFPageProxy["render"]> | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) {
          return;
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale: scale * dpr });

        const offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.floor(viewport.width));
        offscreen.height = Math.max(1, Math.floor(viewport.height));
        const offCtx = offscreen.getContext("2d", { alpha: false });
        if (!offCtx) {
          return;
        }

        offCtx.fillStyle = "#ffffff";
        offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

        activeRenderTask = page.render({
          canvasContext: offCtx,
          viewport,
        });
        await activeRenderTask.promise;

        if (cancelled) {
          return;
        }

        const visible = visibleCanvasRef.current;
        if (!visible) {
          return;
        }
        if (
          visible.width !== offscreen.width ||
          visible.height !== offscreen.height
        ) {
          visible.width = offscreen.width;
          visible.height = offscreen.height;
        }
        const visCtx = visible.getContext("2d", { alpha: false });
        if (visCtx) {
          visCtx.drawImage(offscreen, 0, 0);
        }
      } catch {
        // Annulation normale lors d'un zoom ou rechargement rapide
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (activeRenderTask) {
        activeRenderTask.cancel();
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div
      className="wq-pdf-page-slot"
      data-page-number={pageNumber}
      style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
    >
      <canvas
        ref={visibleCanvasRef}
        className="wq-pdf-canvas"
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
      />
      <span className="wq-pdf-page-tag">p. {pageNumber}</span>
    </div>
  );
}

interface PdfPreviewPaneProps {
  isCompiling: boolean;
  compileResult: CompileResult | null;
  onCompileFull: () => void;
}

export function PdfPreviewPane({
  isCompiling,
  compileResult,
  onCompileFull,
}: PdfPreviewPaneProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeDocRef = useRef<PDFDocumentProxy | null>(null);
  const pendingScrollRestoreRef = useRef<{
    kind: "reload" | "zoom";
    snapshot: ScrollSnapshot;
    prevScale: number;
    nextScale: number;
  } | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageMetric[]>([]);
  const [scale, setScale] = useState<number>(1.0);
  const [fitWidthMode, setFitWidthMode] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const takeScrollSnapshot = useCallback((): ScrollSnapshot | null => {
    const el = scrollerRef.current;
    if (!el) {
      return null;
    }
    return {
      scrollTop: el.scrollTop,
      scrollLeft: el.scrollLeft,
      scrollHeight: el.scrollHeight,
      scrollWidth: el.scrollWidth,
      clientHeight: el.clientHeight,
      clientWidth: el.clientWidth,
    };
  }, []);

  const applyZoom = useCallback(
    (nextRaw: number, disableFitWidth = true) => {
      const next = clampZoom(nextRaw);
      if (disableFitWidth) {
        setFitWidthMode(false);
      }
      setScale((prev) => {
        if (prev === next) {
          return prev;
        }
        const snap = takeScrollSnapshot();
        if (snap) {
          pendingScrollRestoreRef.current = {
            kind: "zoom",
            snapshot: snap,
            prevScale: prev,
            nextScale: next,
          };
        }
        return next;
      });
    },
    [takeScrollSnapshot],
  );

  // Ouvre automatiquement le tiroir de journal en cas d'erreur TeX
  useEffect(() => {
    if (compileResult?.status === "error") {
      setShowLogDrawer(true);
    } else if (compileResult?.status === "success") {
      setShowLogDrawer(false);
    }
  }, [compileResult?.jobId, compileResult?.status]);

  // Charge le nouveau PDF en arrière-plan sans démonter l'ancien document (zéro clignotement)
  useEffect(() => {
    const pdfPath = compileResult?.pdfPath;
    const jobId = compileResult?.jobId;
    if (!pdfPath || compileResult?.status !== "success") {
      return;
    }

    let cancelled = false;

    const loadNewPdf = async () => {
      try {
        setLoadError(null);
        const bytes = await readCompiledPdfBytes(pdfPath);
        if (cancelled) {
          return;
        }

        const loadingTask = pdfjsLib.getDocument({ data: bytes });
        const nextDoc = await loadingTask.promise;
        if (cancelled) {
          await nextDoc.destroy();
          return;
        }

        const nextMetrics: PageMetric[] = [];
        for (let i = 1; i <= nextDoc.numPages; i++) {
          const page = await nextDoc.getPage(i);
          const vp = page.getViewport({ scale: 1.0 });
          nextMetrics.push({
            pageNumber: i,
            baseWidthPt: vp.width,
            baseHeightPt: vp.height,
          });
        }

        if (cancelled) {
          await nextDoc.destroy();
          return;
        }

        const snap = takeScrollSnapshot();
        if (snap && activeDocRef.current !== null) {
          pendingScrollRestoreRef.current = {
            kind: "reload",
            snapshot: snap,
            prevScale: scale,
            nextScale: scale,
          };
        }

        // Ajuste l'échelle initiale à la largeur du panneau lors de la toute première ouverture
        if (
          activeDocRef.current === null &&
          fitWidthMode &&
          scrollerRef.current &&
          nextMetrics[0]
        ) {
          const fitted = computeFitWidthScale(
            scrollerRef.current.clientWidth,
            nextMetrics[0].baseWidthPt,
          );
          setScale(fitted);
        }

        const previousDoc = activeDocRef.current;
        activeDocRef.current = nextDoc;
        setPages(nextMetrics);
        setPdfDoc(nextDoc);
        setCurrentPage((p) => Math.min(Math.max(1, p), nextDoc.numPages));

        if (previousDoc && previousDoc !== nextDoc) {
          void previousDoc.destroy();
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(String(err));
        }
      }
    };

    void jobId;
    void loadNewPdf();

    return () => {
      cancelled = true;
    };
  }, [compileResult?.jobId, compileResult?.pdfPath, compileResult?.status, fitWidthMode, scale, takeScrollSnapshot]);

  // Nettoyage final au démontage du panneau
  useEffect(() => {
    return () => {
      if (activeDocRef.current) {
        void activeDocRef.current.destroy();
        activeDocRef.current = null;
      }
    };
  }, []);

  // Restaure synchroniquement le défilement exact avant peinture écran (`useLayoutEffect`)
  useLayoutEffect(() => {
    const pending = pendingScrollRestoreRef.current;
    const el = scrollerRef.current;
    if (!pending || !el) {
      return;
    }
    pendingScrollRestoreRef.current = null;

    const target =
      pending.kind === "reload"
        ? computeReloadedScrollPosition(
            pending.snapshot,
            el.scrollHeight,
            el.scrollWidth,
          )
        : computeZoomedScrollPosition(
            pending.snapshot,
            pending.prevScale,
            pending.nextScale,
            el.scrollHeight,
            el.scrollWidth,
          );

    el.scrollTop = target.scrollTop;
    el.scrollLeft = target.scrollLeft;
  }, [pdfDoc, pages, scale]);

  // Suivi de la page courante au défilement + Ctrl+Molette pour zoomer
  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || pages.length === 0) {
      return;
    }
    const probeY = el.scrollTop + el.clientHeight * 0.3;
    let accY = 16;
    for (const pm of pages) {
      const pageH = Math.round(pm.baseHeightPt * scale) + 14;
      if (probeY < accY + pageH) {
        setCurrentPage(pm.pageNumber);
        return;
      }
      accY += pageH;
    }
    setCurrentPage(pages.length);
  }, [pages, scale]);

  const handleFitWidth = useCallback(() => {
    const el = scrollerRef.current;
    const first = pages[0];
    if (!el || !first) {
      return;
    }
    setFitWidthMode(true);
    applyZoom(computeFitWidthScale(el.clientWidth, first.baseWidthPt), false);
  }, [applyZoom, pages]);

  return (
    <div className="wq-pdf-shell">
      <div className="wq-pdf-toolbar">
        <div className="wq-pdf-toolbar-group">
          <span className="wq-pdf-page-indicator">
            {pages.length > 0 ? `Page ${currentPage} / ${pages.length}` : "Aucun PDF"}
          </span>
          {isCompiling && (
            <span className="wq-pdf-live-pill">Recompilation…</span>
          )}
          {!isCompiling && compileResult && (
            <span
              className={`wq-status-pill ${compileResult.status === "success" ? "ok" : "err"}`}
              title="Mode d'accélération et durée de la dernière compilation"
            >
              {compileResult.status === "success"
                ? `${formatAccelerationLabel(compileResult)} · ${(compileResult.durationMs / 1000).toFixed(2)} s`
                : "Erreur TeX"}
            </span>
          )}
          {!isCompiling && compileResult?.acceleration === "active_section" && (
            <button
              type="button"
              className="wq-btn-inline"
              onClick={onCompileFull}
              title="Compiler toutes les sections du document (Ctrl+Entrée)"
            >
              Document entier
            </button>
          )}
        </div>

        <div className="wq-pdf-toolbar-group">
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => applyZoom(scale - PDF_ZOOM_STEP)}
            disabled={pages.length === 0}
            title="Zoom arrière (-15 %)"
          >
            −
          </button>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => applyZoom(1.0)}
            disabled={pages.length === 0}
            title="Réinitialiser le zoom à 100 %"
          >
            {Math.round(scale * 100)} %
          </button>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => applyZoom(scale + PDF_ZOOM_STEP)}
            disabled={pages.length === 0}
            title="Zoom avant (+15 %)"
          >
            +
          </button>
          <button
            type="button"
            className={`wq-btn-inline ${fitWidthMode ? "active" : ""}`}
            onClick={handleFitWidth}
            disabled={pages.length === 0}
            title="Ajuster à la largeur du panneau"
          >
            Largeur
          </button>
          {compileResult && (
            <button
              type="button"
              className={`wq-btn-inline ${showLogDrawer ? "active" : ""}`}
              onClick={() => setShowLogDrawer((v) => !v)}
            >
              Journal
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <div className="wq-banner-error" role="alert">
          <span>Erreur de lecture PDF : {loadError}</span>
        </div>
      )}

      <div
        ref={scrollerRef}
        className="wq-pdf-scroller"
        onScroll={handleScroll}
        onWheel={(e) => {
          if ((e.ctrlKey || e.metaKey) && pages.length > 0) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? PDF_ZOOM_STEP : -PDF_ZOOM_STEP;
            applyZoom(scale + delta);
          }
        }}
      >
        {pdfDoc && pages.length > 0 ? (
          <div className="wq-pdf-pages-stack">
            {pages.map((pm) => (
              <PdfPageCanvas
                key={pm.pageNumber}
                pdfDoc={pdfDoc}
                pageNumber={pm.pageNumber}
                scale={scale}
                baseWidthPt={pm.baseWidthPt}
                baseHeightPt={pm.baseHeightPt}
              />
            ))}
          </div>
        ) : (
          <div className="wq-preview-placeholder">
            <h2>{isCompiling ? "Compilation en cours…" : "Aperçu PDF"}</h2>
            <p>
              {isCompiling
                ? "Génération du document par latexmk…"
                : "Appuyez sur Compiler (Ctrl+Entrée) pour afficher votre PDF ici."}
            </p>
          </div>
        )}
      </div>

      {showLogDrawer && compileResult && (
        <div className="wq-pdf-log-drawer">
          <div className="wq-log-drawer-header">
            <span>
              Journal <code>{compileResult.engine}</code>
            </span>
            <button
              type="button"
              className="wq-btn-inline"
              onClick={() => setShowLogDrawer(false)}
            >
              Fermer
            </button>
          </div>
          <pre>{compileResult.logExcerpt || "Aucune sortie."}</pre>
        </div>
      )}
    </div>
  );
}
