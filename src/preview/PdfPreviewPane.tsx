import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  clampWidthFraction,
  type DetectedFigureInSource,
} from "../../packages/transpilers/index.ts";
import {
  type CompileResult,
  formatAccelerationLabel,
} from "../compilerClient.ts";
import type { QuickFix } from "../diagnosticsClient.ts";
import { DiagnosticsPanel } from "../panels/DiagnosticsPanel.tsx";
import { readCompiledPdfBytes } from "../fsClient.ts";
import {
  formatUiMessage,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";
import {
  clientClickToPdfPoint,
  computeCenteredPageScrollTop,
  pdfRectToCssBox,
  type PdfSyncRect,
} from "../synctexClient.ts";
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
  highlightRect: PdfSyncRect | null;
  activeResizeFig: {
    includeLine: number;
    widthPct: number;
    page: number;
    topPt: number;
  } | null;
  onLiveDragPct: (pct: number) => void;
  onCommitDragPct: (includeLine: number, pct: number) => void;
  onBackwardSyncClick?: (page: number, xPt: number, yPt: number) => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  baseWidthPt,
  baseHeightPt,
  highlightRect,
  activeResizeFig,
  onLiveDragPct,
  onCommitDragPct,
  onBackwardSyncClick,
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

  const overlayBox =
    highlightRect && highlightRect.page === pageNumber
      ? pdfRectToCssBox(highlightRect, scale)
      : null;

  return (
    <div
      className="wq-pdf-page-slot"
      dir="ltr"
      data-page-number={pageNumber}
      style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
      title="Double-cliquez sur une ligne du PDF pour sauter au code LaTeX correspondant"
      onDoubleClick={(e) => {
        if (!onBackwardSyncClick) {
          return;
        }
        const bounds = e.currentTarget.getBoundingClientRect();
        const { xPt, yPt } = clientClickToPdfPoint(
          e.clientX - bounds.left,
          e.clientY - bounds.top,
          scale,
        );
        onBackwardSyncClick(pageNumber, xPt, yPt);
      }}
    >
      <canvas
        ref={visibleCanvasRef}
        className="wq-pdf-canvas"
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
      />
      {overlayBox && (
        <div
          className="wq-synctex-pdf-box"
          style={{
            left: `${overlayBox.left}px`,
            top: `${overlayBox.top}px`,
            width: `${overlayBox.width}px`,
            height: `${overlayBox.height}px`,
          }}
        />
      )}
      {activeResizeFig &&
        activeResizeFig.page === pageNumber &&
        (() => {
          const textWidthPx = cssWidth * 0.76;
          const boxWidthPx = Math.max(
            48,
            Math.round((activeResizeFig.widthPct / 100) * textWidthPx),
          );
          const boxLeftPx = Math.round((cssWidth - boxWidthPx) / 2);
          const boxTopPx = Math.max(
            24,
            Math.round(activeResizeFig.topPt * scale) - 90,
          );
          return (
            <div
              className="wq-pdf-resize-frame"
              style={{
                left: `${boxLeftPx}px`,
                top: `${boxTopPx}px`,
                width: `${boxWidthPx}px`,
                height: "110px",
              }}
            >
              <span className="wq-pdf-resize-badge">
                {activeResizeFig.widthPct} % de \textwidth
              </span>
              <div
                className="wq-pdf-resize-handle"
                title="Glisser à la souris pour redimensionner l'image sur \\textwidth"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const startX = e.clientX;
                  const startPct = activeResizeFig.widthPct;
                  let latestPct = startPct;

                  const onMove = (ev: MouseEvent) => {
                    const dx = ev.clientX - startX;
                    // Comme l'image est centrée, tirer le bord droit de +dx augmente la largeur de +2*dx
                    const deltaPct = Math.round(((dx * 2) / textWidthPx) * 100);
                    latestPct = Math.min(100, Math.max(15, startPct + deltaPct));
                    onLiveDragPct(latestPct);
                  };

                  const onUp = () => {
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                    onCommitDragPct(activeResizeFig.includeLine, latestPct);
                  };

                  window.addEventListener("mousemove", onMove);
                  window.addEventListener("mouseup", onUp);
                }}
              >
                ◢
              </div>
            </div>
          );
        })()}
      <span className="wq-pdf-page-tag">p. {pageNumber}</span>
    </div>
  );
}

export interface PdfPreviewHandle {
  highlightAndCenterRect: (rect: PdfSyncRect) => void;
}

interface PdfPreviewPaneProps {
  isCompiling: boolean;
  compileResult: CompileResult | null;
  figures: DetectedFigureInSource[];
  uiLang?: UiLang;
  onCompileFull: () => void;
  onBackwardSyncClick?: (page: number, xPt: number, yPt: number) => void;
  onJumpToLine: (line: number) => void;
  onApplyDiagnosticFix: (fix: QuickFix, line: number | null) => void;
  onResizeFigureWidth: (includeLine: number, newFraction: number) => void;
  onInstallPackage?: (styName: string) => void;
  installingPackage?: string | null;
  installFeedback?: {
    pkg: string;
    success: boolean;
    message: string;
    commandDisplay?: string;
  } | null;
}

export const PdfPreviewPane = forwardRef<PdfPreviewHandle, PdfPreviewPaneProps>(
  function PdfPreviewPane(
    {
      isCompiling,
      compileResult,
      figures,
      uiLang = "fr",
      onCompileFull,
      onBackwardSyncClick,
      onJumpToLine,
      onApplyDiagnosticFix,
      onResizeFigureWidth,
      onInstallPackage,
      installingPackage = null,
      installFeedback = null,
    },
    ref,
  ) {
    const t = UI_TRANSLATIONS[uiLang];
    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const activeDocRef = useRef<PDFDocumentProxy | null>(null);
    const highlightTimerRef = useRef<number | null>(null);
    const pendingScrollRestoreRef = useRef<{
      kind: "reload" | "zoom";
      snapshot: ScrollSnapshot;
      prevScale: number;
      nextScale: number;
    } | null>(null);

    const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
    const [pages, setPages] = useState<PageMetric[]>([]);
    const [scale, setScale] = useState<number>(1.0);
    const scaleRef = useRef<number>(1.0);
    scaleRef.current = scale;
    const [fitWidthMode, setFitWidthMode] = useState<boolean>(true);
    const [pdfDarkMode, setPdfDarkMode] = useState<boolean>(false);
    const currentPdfBytesRef = useRef<Uint8Array | null>(null);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [highlightRect, setHighlightRect] = useState<PdfSyncRect | null>(null);
    const [selectedFigIdx, setSelectedFigIdx] = useState<number | null>(null);
    const [dragPreviewPct, setDragPreviewPct] = useState<number | null>(null);
    const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        highlightAndCenterRect(rect: PdfSyncRect) {
          setHighlightRect(rect);
          setCurrentPage(rect.page);

          const scroller = scrollerRef.current;
          if (scroller) {
            const pageEl = scroller.querySelector<HTMLElement>(
              `[data-page-number="${rect.page}"]`,
            );
            if (pageEl) {
              const cssBox = pdfRectToCssBox(rect, scale);
              const targetScrollTop = computeCenteredPageScrollTop(
                pageEl.offsetTop,
                cssBox.top,
                cssBox.height,
                scroller.clientHeight,
                scroller.scrollHeight,
              );
              scroller.scrollTo({ top: targetScrollTop, behavior: "smooth" });
            }
          }

          if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
          }
          highlightTimerRef.current = window.setTimeout(() => {
            setHighlightRect(null);
          }, 2000);
        },
      }),
      [scale],
    );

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

    useEffect(() => {
      if (compileResult?.status === "error") {
        setShowLogDrawer(true);
      } else if (compileResult?.status === "success") {
        setShowLogDrawer(false);
      }
    }, [compileResult?.jobId, compileResult?.status]);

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
          currentPdfBytesRef.current = bytes;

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
              prevScale: scaleRef.current,
              nextScale: scaleRef.current,
            };
          }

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
    }, [
      compileResult?.jobId,
      compileResult?.pdfPath,
      compileResult?.status,
      fitWidthMode,
      takeScrollSnapshot,
    ]);

    useEffect(() => {
      return () => {
        if (highlightTimerRef.current !== null) {
          window.clearTimeout(highlightTimerRef.current);
        }
        if (activeDocRef.current) {
          void activeDocRef.current.destroy();
          activeDocRef.current = null;
        }
      };
    }, []);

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

    const handleFitPage = useCallback(() => {
      const el = scrollerRef.current;
      const first = pages[0];
      if (!el || !first) return;
      setFitWidthMode(false);
      const scaleW = (el.clientWidth - 36) / first.baseWidthPt;
      const scaleH = (el.clientHeight - 36) / first.baseHeightPt;
      applyZoom(clampZoom(Math.min(scaleW, scaleH)), false);
    }, [applyZoom, pages]);

    const handlePrintPdf = useCallback(() => {
      const bytes = currentPdfBytesRef.current;
      if (!bytes || bytes.byteLength === 0) return;
      const blob = new Blob(
        [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
        { type: "application/pdf" },
      );
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank", "noopener");
      if (!win) {
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "none";
        iframe.src = url;
        iframe.onload = () => {
          iframe.contentWindow?.print();
          window.setTimeout(() => {
            iframe.remove();
            URL.revokeObjectURL(url);
          }, 5000);
        };
        document.body.appendChild(iframe);
      }
    }, []);

    return (
      <div className="wq-pdf-shell">
        <div className="wq-pdf-toolbar">
          <div className="wq-pdf-toolbar-group">
            <span className="wq-pdf-page-indicator">
              {pages.length > 0
                ? formatUiMessage(t.pageOf, {
                    current: currentPage,
                    total: pages.length,
                  })
                : t.noPdf}
            </span>
            {isCompiling && (
              <span className="wq-pdf-live-pill">{t.recompiling}</span>
            )}
            {!isCompiling && compileResult && (
              <span
                className={`wq-status-pill ${compileResult.status === "success" ? "ok" : "err"}`}
                title="Mode d'accélération et durée de la dernière compilation"
              >
                {compileResult.status === "success"
                  ? `${formatAccelerationLabel(compileResult)} · ${(compileResult.durationMs / 1000).toFixed(2)} s`
                  : t.texError}
              </span>
            )}
            {!isCompiling &&
              compileResult?.acceleration === "active_section" && (
                <button
                  type="button"
                  className="wq-btn-inline"
                  onClick={onCompileFull}
                  title="Compiler toutes les sections du document (Ctrl+Entrée)"
                >
                  {t.fullDocument}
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
              {t.fitWidth}
            </button>
            <button
              type="button"
              className="wq-btn-inline"
              onClick={handleFitPage}
              disabled={pages.length === 0}
              title={t.pdfFitPageTitle}
            >
              {t.pdfFitPageBtn}
            </button>
            <button
              type="button"
              className={`wq-btn-inline ${pdfDarkMode ? "active" : ""}`}
              aria-pressed={pdfDarkMode}
              onClick={() => setPdfDarkMode((v) => !v)}
              disabled={pages.length === 0}
              title={t.pdfDarkModeTitle}
            >
              {t.pdfDarkModeBtn}
            </button>
            <button
              type="button"
              className="wq-btn-inline"
              onClick={handlePrintPdf}
              disabled={pages.length === 0}
              title={t.pdfPrintBtn}
            >
              {t.pdfPrintBtn}
            </button>
            {compileResult && (
              <button
                type="button"
                className={`wq-btn-inline ${showLogDrawer ? "active" : ""}`}
                onClick={() => setShowLogDrawer((v) => !v)}
              >
                {compileResult.diagnostics.length > 0
                  ? formatUiMessage(t.diagnosticsBtn, {
                      count: compileResult.diagnostics.length,
                    })
                  : t.logBtn}
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="wq-banner-error" role="alert">
            <span>
              {t.pdfReadErrorPrefix}
              {loadError}
            </span>
          </div>
        )}

        {figures.length > 0 && pages.length > 0 && (
          <div className="wq-pdf-figbar" aria-label={t.figuresLabel}>
            <span className="wq-figbar-label">{t.figuresLabel}</span>
            {figures.slice(0, 6).map((fig) => {
              const isSelected = selectedFigIdx === fig.index;
              const shownPct =
                isSelected && dragPreviewPct !== null
                  ? dragPreviewPct
                  : Math.round(fig.widthFraction * 100);
              return (
                <button
                  key={`${fig.includeLine}-${fig.index}`}
                  type="button"
                  className={`wq-btn-inline ${isSelected ? "active" : ""}`}
                  onClick={() => {
                    setSelectedFigIdx(isSelected ? null : fig.index);
                    setDragPreviewPct(null);
                    onJumpToLine(fig.includeLine);
                  }}
                  title={`Cliquer pour calibrer ${fig.imagePath} sur \\textwidth`}
                >
                  Fig. {fig.index} ({shownPct} %)
                </button>
              );
            })}

            {selectedFigIdx !== null &&
              (() => {
                const activeFig = figures.find((f) => f.index === selectedFigIdx);
                if (!activeFig) {
                  return null;
                }
                const livePct =
                  dragPreviewPct ?? Math.round(activeFig.widthFraction * 100);
                return (
                  <div className="wq-fig-slider-Overlay">
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={5}
                      value={livePct}
                      aria-label="Redimensionner la figure sur \\textwidth"
                      onChange={(e) => setDragPreviewPct(Number(e.target.value))}
                      onMouseUp={() => {
                        if (dragPreviewPct !== null) {
                          onResizeFigureWidth(
                            activeFig.includeLine,
                            clampWidthFraction(dragPreviewPct / 100),
                          );
                          setDragPreviewPct(null);
                        }
                      }}
                      onKeyUp={() => {
                        if (dragPreviewPct !== null) {
                          onResizeFigureWidth(
                            activeFig.includeLine,
                            clampWidthFraction(dragPreviewPct / 100),
                          );
                          setDragPreviewPct(null);
                        }
                      }}
                    />
                    <span className="wq-figbar-pct">
                      <code>{(livePct / 100).toFixed(2).replace(/0$/, "")}\textwidth</code>
                    </span>
                  </div>
                );
              })()}
          </div>
        )}

        <div
          ref={scrollerRef}
          dir="ltr"
          className={`wq-pdf-scroller ${pdfDarkMode ? "is-pdf-dark" : ""}`}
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
            {pages.map((pm) => {
              const selFig =
                selectedFigIdx !== null
                  ? figures.find((f) => f.index === selectedFigIdx) ?? null
                  : null;
              const activeResizeFig = selFig
                ? {
                    includeLine: selFig.includeLine,
                    widthPct:
                      dragPreviewPct ?? Math.round(selFig.widthFraction * 100),
                    page: highlightRect?.page ?? currentPage,
                    topPt: highlightRect?.yPt ?? pm.baseHeightPt * 0.35,
                  }
                : null;
              return (
                <PdfPageCanvas
                  key={pm.pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={pm.pageNumber}
                  scale={scale}
                  baseWidthPt={pm.baseWidthPt}
                  baseHeightPt={pm.baseHeightPt}
                  highlightRect={highlightRect}
                  activeResizeFig={activeResizeFig}
                  onLiveDragPct={(pct) => setDragPreviewPct(pct)}
                  onCommitDragPct={(incLine, pct) => {
                    setDragPreviewPct(null);
                    onResizeFigureWidth(incLine, clampWidthFraction(pct / 100));
                  }}
                  onBackwardSyncClick={onBackwardSyncClick}
                />
              );
            })}
            </div>
          ) : (
            <div className="wq-preview-placeholder" dir={uiLang === "ar" ? "rtl" : "ltr"}>
              <h2>{isCompiling ? t.compilingHeading : t.previewHeading}</h2>
              <p>
                {isCompiling ? t.compilingBody : t.previewEmptyBody}
              </p>
            </div>
          )}
        </div>

        {showLogDrawer && compileResult && (
          <DiagnosticsPanel
            diagnostics={compileResult.diagnostics}
            rawLogExcerpt={compileResult.logExcerpt}
            logPath={compileResult.logPath}
            engineName={compileResult.engine}
            uiLang={uiLang}
            onJumpToLine={onJumpToLine}
            onApplyFix={onApplyDiagnosticFix}
            onInstallPackage={onInstallPackage}
            installingPackage={installingPackage}
            installFeedback={installFeedback}
            onClose={() => setShowLogDrawer(false)}
          />
        )}
      </div>
    );
  },
);
