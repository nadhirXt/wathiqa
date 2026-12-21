import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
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

type PdfReadingTheme = "light" | "sepia" | "dark";
type PdfSidebarTab = "thumbnails" | "outline";

interface PageMetric {
  pageNumber: number;
  baseWidthPt: number;
  baseHeightPt: number;
}

interface OutlineItem {
  title: string;
  pageNumber: number | null;
  children: OutlineItem[];
}

interface SearchMatch {
  pageNumber: number;
  matchIndexInPage: number;
}

const ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

function highlightTextLayerMatches(
  container: HTMLDivElement,
  query: string,
  activeIndexInPage: number,
): void {
  const spans = Array.from(container.querySelectorAll("span"));
  for (const sp of spans) {
    sp.classList.remove("wq-pdf-search-hit", "is-current");
  }
  const needle = query.trim().toLowerCase();
  if (!needle) return;

  let hitIdx = 0;
  for (const sp of spans) {
    const txt = (sp.textContent ?? "").toLowerCase();
    if (!txt) continue;
    let pos = txt.indexOf(needle);
    if (pos !== -1) {
      while (pos !== -1) {
        sp.classList.add("wq-pdf-search-hit");
        if (hitIdx === activeIndexInPage) {
          sp.classList.add("is-current");
        }
        hitIdx += 1;
        pos = txt.indexOf(needle, pos + needle.length);
      }
    }
  }
}

interface PdfThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  rotation: number;
  isActive: boolean;
  onSelect: (pageNumber: number) => void;
}

function PdfThumbnail({
  pdfDoc,
  pageNumber,
  rotation,
  isActive,
  onSelect,
}: PdfThumbnailProps) {
  const slotRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(pageNumber <= 6);

  useEffect(() => {
    if (inView) return;
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: "200px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let task: ReturnType<PDFPageProxy["render"]> | null = null;
    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: 0.22 * dpr, rotation });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
      } catch {
        // Cancelled on unmount/rotation
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdfDoc, pageNumber, rotation, inView]);

  return (
    <button
      ref={slotRef}
      type="button"
      className={`wq-pdf-thumb ${isActive ? "is-active" : ""}`}
      onClick={() => onSelect(pageNumber)}
      title={`p. ${pageNumber}`}
    >
      <canvas ref={canvasRef} className="wq-pdf-thumb-canvas" />
      <span className="wq-pdf-thumb-num">{pageNumber}</span>
    </button>
  );
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
  baseWidthPt: number;
  baseHeightPt: number;
  highlightRect: PdfSyncRect | null;
  searchQuery: string;
  activeMatchIndexInPage: number;
  activeResizeFig: {
    includeLine: number;
    widthPct: number;
    page: number;
    topPt: number;
  } | null;
  onLiveDragPct: (pct: number) => void;
  onCommitDragPct: (includeLine: number, pct: number) => void;
  onBackwardSyncClick?: (page: number, xPt: number, yPt: number) => void;
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  rotation,
  baseWidthPt,
  baseHeightPt,
  highlightRect,
  searchQuery,
  activeMatchIndexInPage,
  activeResizeFig,
  onLiveDragPct,
  onCommitDragPct,
  onBackwardSyncClick,
  scrollRootRef,
}: PdfPageCanvasProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const visibleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 3);

  const isSwapped = rotation === 90 || rotation === 270;
  const effW = isSwapped ? baseHeightPt : baseWidthPt;
  const effH = isSwapped ? baseWidthPt : baseHeightPt;
  const cssWidth = Math.max(1, Math.round(effW * scale));
  const cssHeight = Math.max(1, Math.round(effH * scale));

  useEffect(() => {
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldRender(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
        }
      },
      {
        root: scrollRootRef.current,
        rootMargin: "600px 0px",
      },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    if (!shouldRender) return;
    let cancelled = false;
    let activeRenderTask: ReturnType<PDFPageProxy["render"]> | null = null;
    let activeTextLayer: pdfjsLib.TextLayer | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale: scale * dpr, rotation });

        const offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.floor(viewport.width));
        offscreen.height = Math.max(1, Math.floor(viewport.height));
        const offCtx = offscreen.getContext("2d", { alpha: false });
        if (!offCtx) return;

        offCtx.fillStyle = "#ffffff";
        offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

        activeRenderTask = page.render({
          canvasContext: offCtx,
          viewport,
        });
        await activeRenderTask.promise;
        if (cancelled) return;

        const visible = visibleCanvasRef.current;
        if (!visible) return;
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

        const textContainer = textLayerRef.current;
        if (textContainer) {
          textContainer.innerHTML = "";
          const textViewport = page.getViewport({ scale, rotation });
          activeTextLayer = new pdfjsLib.TextLayer({
            textContentSource: page.streamTextContent(),
            container: textContainer,
            viewport: textViewport,
          });
          await activeTextLayer.render();
          if (!cancelled) {
            highlightTextLayerMatches(
              textContainer,
              searchQuery,
              activeMatchIndexInPage,
            );
          }
        }
      } catch {
        // Annulation normale lors d'un zoom ou rechargement rapide
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      activeRenderTask?.cancel();
      activeTextLayer?.cancel();
    };
  }, [pdfDoc, pageNumber, scale, rotation, shouldRender]);

  // Re-highlight matches instantly when query or active index changes
  useEffect(() => {
    const textContainer = textLayerRef.current;
    if (!textContainer) return;
    highlightTextLayerMatches(
      textContainer,
      searchQuery,
      activeMatchIndexInPage,
    );
  }, [searchQuery, activeMatchIndexInPage]);

  const overlayBox =
    highlightRect && highlightRect.page === pageNumber
      ? pdfRectToCssBox(highlightRect, scale)
      : null;

  return (
    <div
      ref={slotRef}
      className="wq-pdf-page-slot"
      dir="ltr"
      data-page-number={pageNumber}
      style={{
        width: `${cssWidth}px`,
        height: `${cssHeight}px`,
        ["--scale-factor" as string]: String(scale),
      }}
      title="Double-cliquez sur une ligne du PDF pour sauter au code LaTeX correspondant"
      onDoubleClick={(e) => {
        if (!onBackwardSyncClick) return;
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
      <div
        ref={textLayerRef}
        className="wq-pdf-text-layer textLayer"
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
    const shellRef = useRef<HTMLDivElement | null>(null);
    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const findInputRef = useRef<HTMLInputElement | null>(null);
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
    const [readingTheme, setReadingTheme] = useState<PdfReadingTheme>("light");
    const [rotation, setRotation] = useState<number>(0);
    const [twoPageSpread, setTwoPageSpread] = useState<boolean>(false);
    const [showSidebar, setShowSidebar] = useState<boolean>(false);
    const [sidebarTab, setSidebarTab] = useState<PdfSidebarTab>("thumbnails");
    const [outline, setOutline] = useState<OutlineItem[]>([]);
    const [showFindBar, setShowFindBar] = useState<boolean>(false);
    const [findQuery, setFindQuery] = useState<string>("");
    const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);
    const pageTextCacheRef = useRef<string[]>([]);
    const [pageTextVersion, setPageTextVersion] = useState<number>(0);

    const currentPdfBytesRef = useRef<Uint8Array | null>(null);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageInputDraft, setPageInputDraft] = useState<string>("1");
    const [highlightRect, setHighlightRect] = useState<PdfSyncRect | null>(null);
    const [selectedFigIdx, setSelectedFigIdx] = useState<number | null>(null);
    const [dragPreviewPct, setDragPreviewPct] = useState<number | null>(null);
    const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
      setPageInputDraft(String(currentPage));
    }, [currentPage]);

    const scrollToPage = useCallback((targetPage: number) => {
      const clamped = Math.max(1, Math.min(pages.length || 1, targetPage));
      setCurrentPage(clamped);
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const el = scroller.querySelector<HTMLElement>(
        `[data-page-number="${clamped}"]`,
      );
      if (el) {
        scroller.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: "smooth" });
      }
    }, [pages.length]);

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
      if (!el) return null;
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
          if (prev === next) return prev;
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
      if (!pdfPath || compileResult?.status !== "success") return;

      let cancelled = false;

      const loadNewPdf = async () => {
        try {
          setLoadError(null);
          const bytes = await readCompiledPdfBytes(pdfPath);
          if (cancelled) return;
          currentPdfBytesRef.current = bytes;

          const loadingTask = pdfjsLib.getDocument({ data: bytes });
          const nextDoc = await loadingTask.promise;
          if (cancelled) {
            await nextDoc.destroy();
            return;
          }

          const nextMetrics: PageMetric[] = [];
          const nextTexts: string[] = [];
          for (let i = 1; i <= nextDoc.numPages; i++) {
            const page = await nextDoc.getPage(i);
            const vp = page.getViewport({ scale: 1.0 });
            nextMetrics.push({
              pageNumber: i,
              baseWidthPt: vp.width,
              baseHeightPt: vp.height,
            });
            try {
              const tc = await page.getTextContent();
              nextTexts.push(
                tc.items
                  .map((it) => ("str" in it ? it.str : ""))
                  .join(" "),
              );
            } catch {
              nextTexts.push("");
            }
          }

          if (cancelled) {
            await nextDoc.destroy();
            return;
          }

          // Resolve bookmarks outline
          const resolveOutline = async (
            items: Awaited<ReturnType<PDFDocumentProxy["getOutline"]>> | null,
          ): Promise<OutlineItem[]> => {
            if (!items || items.length === 0) return [];
            const out: OutlineItem[] = [];
            for (const item of items) {
              let pageNumber: number | null = null;
              try {
                let dest = item.dest;
                if (typeof dest === "string") {
                  dest = await nextDoc.getDestination(dest);
                }
                if (Array.isArray(dest) && dest[0]) {
                  const idx = await nextDoc.getPageIndex(dest[0] as never);
                  pageNumber = idx + 1;
                }
              } catch {
                pageNumber = null;
              }
              const children = item.items?.length
                ? await resolveOutline(item.items as typeof items)
                : [];
              out.push({ title: item.title, pageNumber, children });
            }
            return out;
          };

          const rawOutline = await nextDoc.getOutline().catch(() => null);
          const resolvedOutline = await resolveOutline(rawOutline);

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
          pageTextCacheRef.current = nextTexts;
          setPageTextVersion((v) => v + 1);
          setOutline(resolvedOutline);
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

    // Auto-refit width when viewer container resizes (drawer drag, sidebar toggle, fullscreen)
    useEffect(() => {
      if (!fitWidthMode || pages.length === 0) return;
      const scroller = scrollerRef.current;
      const first = pages[0];
      if (!scroller || !first || typeof ResizeObserver === "undefined") return;

      let rafId = 0;
      const isSwapped = rotation === 90 || rotation === 270;
      const refWidthPt = isSwapped ? first.baseHeightPt : first.baseWidthPt;
      const ro = new ResizeObserver(() => {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => {
          const avail = twoPageSpread
            ? Math.max(180, (scroller.clientWidth - 48) / 2)
            : scroller.clientWidth;
          const next = computeFitWidthScale(avail, refWidthPt);
          setScale((prev) => (Math.abs(prev - next) >= 0.02 ? next : prev));
        });
      });
      ro.observe(scroller);
      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, [fitWidthMode, pages, rotation, twoPageSpread]);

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
      if (!pending || !el) return;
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

    // Compute search matches across cached page texts
    const searchMatches = useMemo<SearchMatch[]>(() => {
      const needle = findQuery.trim().toLowerCase();
      if (!needle) return [];
      const matches: SearchMatch[] = [];
      pageTextCacheRef.current.forEach((txt, idx) => {
        const lower = txt.toLowerCase();
        let pos = lower.indexOf(needle);
        let inPage = 0;
        while (pos !== -1) {
          matches.push({ pageNumber: idx + 1, matchIndexInPage: inPage });
          inPage += 1;
          pos = lower.indexOf(needle, pos + needle.length);
        }
      });
      return matches;
    }, [findQuery, pageTextVersion]);

    useEffect(() => {
      setActiveMatchIdx(0);
    }, [findQuery]);

    const jumpToMatch = useCallback(
      (idx: number) => {
        if (searchMatches.length === 0) return;
        const wrapped =
          ((idx % searchMatches.length) + searchMatches.length) %
          searchMatches.length;
        setActiveMatchIdx(wrapped);
        scrollToPage(searchMatches[wrapped]!.pageNumber);
      },
      [searchMatches, scrollToPage],
    );

    const activeMatch =
      searchMatches.length > 0
        ? searchMatches[activeMatchIdx % searchMatches.length]!
        : null;

    const handleScroll = useCallback(() => {
      const el = scrollerRef.current;
      if (!el || pages.length === 0) return;
      const probeY = el.scrollTop + el.clientHeight * 0.3;
      const isSwapped = rotation === 90 || rotation === 270;
      let accY = 16;
      const step = twoPageSpread ? 2 : 1;
      for (let i = 0; i < pages.length; i += step) {
        const pm = pages[i]!;
        const effH = isSwapped ? pm.baseWidthPt : pm.baseHeightPt;
        const pageH = Math.round(effH * scale) + 14;
        if (probeY < accY + pageH) {
          setCurrentPage(pm.pageNumber);
          return;
        }
        accY += pageH;
      }
      setCurrentPage(pages.length);
    }, [pages, scale, rotation, twoPageSpread]);

    const handleFitWidth = useCallback(() => {
      const el = scrollerRef.current;
      const first = pages[0];
      if (!el || !first) return;
      const isSwapped = rotation === 90 || rotation === 270;
      const refW = isSwapped ? first.baseHeightPt : first.baseWidthPt;
      const avail = twoPageSpread
        ? Math.max(180, (el.clientWidth - 48) / 2)
        : el.clientWidth;
      setFitWidthMode(true);
      applyZoom(computeFitWidthScale(avail, refW), false);
    }, [applyZoom, pages, rotation, twoPageSpread]);

    const handleFitPage = useCallback(() => {
      const el = scrollerRef.current;
      const first = pages[0];
      if (!el || !first) return;
      const isSwapped = rotation === 90 || rotation === 270;
      const refW = isSwapped ? first.baseHeightPt : first.baseWidthPt;
      const refH = isSwapped ? first.baseWidthPt : first.baseHeightPt;
      setFitWidthMode(false);
      const scaleW = (el.clientWidth - 36) / refW;
      const scaleH = (el.clientHeight - 36) / refH;
      applyZoom(clampZoom(Math.min(scaleW, scaleH)), false);
    }, [applyZoom, pages, rotation]);

    const cycleReadingTheme = useCallback(() => {
      setReadingTheme((prev) =>
        prev === "light" ? "sepia" : prev === "sepia" ? "dark" : "light",
      );
    }, []);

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

    const commitPageInput = () => {
      const parsed = Number.parseInt(pageInputDraft, 10);
      if (Number.isFinite(parsed)) {
        scrollToPage(parsed);
      } else {
        setPageInputDraft(String(currentPage));
      }
    };

    const renderOutlineTree = (items: OutlineItem[], depth = 0) => (
      <ul className="wq-pdf-outline-list" style={{ paddingInlineStart: depth ? 12 : 0 }}>
        {items.map((item, idx) => (
          <li key={`${depth}-${idx}-${item.title}`}>
            <button
              type="button"
              className="wq-pdf-outline-item"
              disabled={item.pageNumber === null}
              onClick={() => {
                if (item.pageNumber !== null) scrollToPage(item.pageNumber);
              }}
              title={item.title}
            >
              <span className="wq-pdf-outline-title">{item.title}</span>
              {item.pageNumber !== null && (
                <span className="wq-pdf-outline-pg">{item.pageNumber}</span>
              )}
            </button>
            {item.children.length > 0 && renderOutlineTree(item.children, depth + 1)}
          </li>
        ))}
      </ul>
    );

    const themeLabel =
      readingTheme === "light"
        ? t.pdfThemeLight
        : readingTheme === "sepia"
          ? t.pdfThemeSepia
          : t.pdfThemeDark;

    return (
      <div
        ref={shellRef}
        className="wq-pdf-shell"
        tabIndex={-1}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && pages.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            setShowFindBar(true);
            window.requestAnimationFrame(() => findInputRef.current?.focus());
          }
        }}
      >
        <div className="wq-pdf-toolbar">
          <div className="wq-pdf-toolbar-group">
            <button
              type="button"
              className={`wq-btn-inline ${showSidebar ? "active" : ""}`}
              aria-pressed={showSidebar}
              onClick={() => setShowSidebar((v) => !v)}
              disabled={pages.length === 0}
              title={t.pdfSidebarTitle}
            >
              ☰ {t.pdfSidebarBtn}
            </button>

            <div className="wq-pdf-page-nav" dir="ltr">
              <button
                type="button"
                className="wq-btn-inline"
                disabled={pages.length === 0 || currentPage <= 1}
                onClick={() => scrollToPage(currentPage - 1)}
                title={t.pdfPrevPage}
                aria-label={t.pdfPrevPage}
              >
                ◀
              </button>
              <input
                type="text"
                inputMode="numeric"
                className="wq-pdf-page-input"
                value={pageInputDraft}
                disabled={pages.length === 0}
                title={t.pdfPageInputTitle}
                aria-label={t.pdfPageInputTitle}
                onChange={(e) => setPageInputDraft(e.target.value)}
                onBlur={commitPageInput}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitPageInput();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <span className="wq-pdf-page-indicator">
                / {pages.length > 0 ? pages.length : "—"}
              </span>
              <button
                type="button"
                className="wq-btn-inline"
                disabled={pages.length === 0 || currentPage >= pages.length}
                onClick={() => scrollToPage(currentPage + 1)}
                title={t.pdfNextPage}
                aria-label={t.pdfNextPage}
              >
                ▶
              </button>
            </div>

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
              className={`wq-btn-inline ${showFindBar ? "active" : ""}`}
              aria-pressed={showFindBar}
              disabled={pages.length === 0}
              onClick={() => {
                setShowFindBar((prev) => {
                  const next = !prev;
                  if (next) {
                    window.requestAnimationFrame(() => findInputRef.current?.focus());
                  }
                  return next;
                });
              }}
              title={`${t.pdfFindBtn} (Ctrl+F)`}
            >
              🔍
            </button>

            <button
              type="button"
              className="wq-btn-inline"
              onClick={() => applyZoom(scale - PDF_ZOOM_STEP)}
              disabled={pages.length === 0}
              title="Zoom arrière (-15 %)"
            >
              −
            </button>
            <select
              className="wq-pdf-zoom-select"
              value={
                ZOOM_PRESETS.some((p) => Math.abs(p - scale) < 0.01)
                  ? String(ZOOM_PRESETS.find((p) => Math.abs(p - scale) < 0.01))
                  : "custom"
              }
              disabled={pages.length === 0}
              aria-label="Zoom PDF"
              onChange={(e) => {
                if (e.target.value !== "custom") {
                  applyZoom(Number(e.target.value));
                }
              }}
            >
              {!ZOOM_PRESETS.some((p) => Math.abs(p - scale) < 0.01) && (
                <option value="custom">{Math.round(scale * 100)} %</option>
              )}
              {ZOOM_PRESETS.map((z) => (
                <option key={z} value={String(z)}>
                  {Math.round(z * 100)} %
                </option>
              ))}
            </select>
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
              className={`wq-btn-inline ${twoPageSpread ? "active" : ""}`}
              aria-pressed={twoPageSpread}
              onClick={() => setTwoPageSpread((v) => !v)}
              disabled={pages.length < 2}
              title={t.pdfSpreadTitle}
            >
              {twoPageSpread ? t.pdfSpreadDouble : t.pdfSpreadSingle}
            </button>
            <button
              type="button"
              className="wq-btn-inline"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              disabled={pages.length === 0}
              title={t.pdfRotateTitle}
            >
              ↻
            </button>
            <button
              type="button"
              className={`wq-btn-inline ${readingTheme !== "light" ? "active" : ""}`}
              onClick={cycleReadingTheme}
              disabled={pages.length === 0}
              title={t.pdfThemeTitle}
            >
              {themeLabel}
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

        {showFindBar && (
          <div className="wq-pdf-findbar" role="search">
            <input
              ref={findInputRef}
              type="text"
              className="wq-pdf-find-input"
              placeholder={t.pdfFindPlaceholder}
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  jumpToMatch(activeMatchIdx + (e.shiftKey ? -1 : 1));
                } else if (e.key === "Escape") {
                  setShowFindBar(false);
                  setFindQuery("");
                }
              }}
            />
            <span className="wq-pdf-find-count">
              {findQuery.trim()
                ? searchMatches.length > 0
                  ? `${(activeMatchIdx % searchMatches.length) + 1} / ${searchMatches.length}`
                  : t.pdfFindNoResults
                : ""}
            </span>
            <button
              type="button"
              className="wq-btn-inline"
              disabled={searchMatches.length === 0}
              onClick={() => jumpToMatch(activeMatchIdx - 1)}
              title={t.pdfFindPrev}
            >
              ↑
            </button>
            <button
              type="button"
              className="wq-btn-inline"
              disabled={searchMatches.length === 0}
              onClick={() => jumpToMatch(activeMatchIdx + 1)}
              title={t.pdfFindNext}
            >
              ↓
            </button>
            <button
              type="button"
              className="wq-btn-inline"
              onClick={() => {
                setShowFindBar(false);
                setFindQuery("");
              }}
              aria-label={t.close}
            >
              ×
            </button>
          </div>
        )}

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
                if (!activeFig) return null;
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

        <div className="wq-pdf-workspace">
          {showSidebar && pdfDoc && pages.length > 0 && (
            <aside className="wq-pdf-sidebar" aria-label={t.pdfSidebarBtn}>
              <div className="wq-pdf-sidebar-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === "thumbnails"}
                  className={`wq-pdf-sidebar-tab ${sidebarTab === "thumbnails" ? "is-active" : ""}`}
                  onClick={() => setSidebarTab("thumbnails")}
                >
                  {t.pdfThumbnailsTab}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === "outline"}
                  className={`wq-pdf-sidebar-tab ${sidebarTab === "outline" ? "is-active" : ""}`}
                  onClick={() => setSidebarTab("outline")}
                >
                  {t.pdfOutlineTab}
                </button>
              </div>
              <div className="wq-pdf-sidebar-body">
                {sidebarTab === "thumbnails" ? (
                  <div className="wq-pdf-thumbs-list">
                    {pages.map((pm) => (
                      <PdfThumbnail
                        key={pm.pageNumber}
                        pdfDoc={pdfDoc}
                        pageNumber={pm.pageNumber}
                        rotation={rotation}
                        isActive={currentPage === pm.pageNumber}
                        onSelect={scrollToPage}
                      />
                    ))}
                  </div>
                ) : outline.length > 0 ? (
                  renderOutlineTree(outline)
                ) : (
                  <p className="wq-pdf-outline-empty">{t.pdfOutlineEmpty}</p>
                )}
              </div>
            </aside>
          )}

          <div
            ref={scrollerRef}
            dir="ltr"
            className={`wq-pdf-scroller ${
              readingTheme === "dark"
                ? "is-pdf-dark"
                : readingTheme === "sepia"
                  ? "is-pdf-sepia"
                  : ""
            }`}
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
              <div className={`wq-pdf-pages-stack ${twoPageSpread ? "is-spread" : ""}`}>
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
                      rotation={rotation}
                      baseWidthPt={pm.baseWidthPt}
                      baseHeightPt={pm.baseHeightPt}
                      highlightRect={highlightRect}
                      searchQuery={findQuery}
                      activeMatchIndexInPage={
                        activeMatch && activeMatch.pageNumber === pm.pageNumber
                          ? activeMatch.matchIndexInPage
                          : -1
                      }
                      activeResizeFig={activeResizeFig}
                      onLiveDragPct={(pct) => setDragPreviewPct(pct)}
                      onCommitDragPct={(incLine, pct) => {
                        setDragPreviewPct(null);
                        onResizeFigureWidth(incLine, clampWidthFraction(pct / 100));
                      }}
                      onBackwardSyncClick={onBackwardSyncClick}
                      scrollRootRef={scrollerRef}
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
