import React, { lazy, memo, type MutableRefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { parseFiguresInSource } from "../../packages/transpilers/index.ts";
import type { QuickFix } from "../diagnosticsClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { PdfPreviewHandle } from "../preview/PdfPreviewPane.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  IconChevronDown,
  IconClose,
  IconDownload,
  IconPdf,
  IconRefresh,
} from "./UiIcons.tsx";

const LazyPdfPreviewPane = lazy(() =>
  import("../preview/PdfPreviewPane.tsx").then((m) => ({
    default: m.PdfPreviewPane,
  })),
);

export interface AppPdfDrawerProps {
  pdfPreviewRef: MutableRefObject<PdfPreviewHandle | null>;
  onCompileFull: () => Promise<void>;
  onExportPdfDownload: () => Promise<void>;
  onExportPdfA: () => Promise<void>;
  onExportDocx?: () => void;
  onBackwardSync: (page: number, xPt: number, yPt: number) => Promise<void>;
  onJumpToLine: (lineNumber: number) => void;
  onApplyDiagnosticFix: (fix: QuickFix, targetLine: number | null) => void;
  onResizeFigureWidth: (includeLine: number, newFraction: number) => void;
  onInstallPackage: (pkgName: string) => Promise<void>;
  embedded?: boolean;
  onCloseEmbedded?: () => void;
  onResizeHandlePointerDown?: (ev: React.PointerEvent<HTMLDivElement>) => void;
  onResizeHandleDoubleClick?: () => void;
}

export const AppPdfDrawer: React.FC<AppPdfDrawerProps> = memo(({
  pdfPreviewRef,
  onCompileFull,
  onExportPdfDownload,
  onExportPdfA,
  onExportDocx,
  onBackwardSync,
  onJumpToLine,
  onApplyDiagnosticFix,
  onResizeFigureWidth,
  onInstallPackage,
  embedded = false,
  onCloseEmbedded,
  onResizeHandlePointerDown,
  onResizeHandleDoubleClick,
}) => {
  const {
    showPdfViewer,
    pdfViewerFullscreen,
    uiLang,
    setPdfViewerFullscreen,
    setShowPdfViewer,
  } = useUiStore(
    useShallow((s) => ({
      showPdfViewer: s.showPdfViewer,
      pdfViewerFullscreen: s.pdfViewerFullscreen,
      uiLang: s.uiLang,
      setPdfViewerFullscreen: s.setPdfViewerFullscreen,
      setShowPdfViewer: s.setShowPdfViewer,
    })),
  );

  const isVisible = embedded || showPdfViewer;
  const docContent = useDocumentStore((s) => (isVisible ? s.doc.content : ""));

  const { isCompiling, lastCompile, installingPackage, installFeedback } =
    useCompilerStore(
      useShallow((s) => ({
        isCompiling: s.isCompiling,
        lastCompile: s.lastCompile,
        installingPackage: s.installingPackage,
        installFeedback: s.installFeedback,
      })),
    );

  const detectedFigures = useMemo(
    () => (isVisible ? parseFiguresInSource(docContent) : []),
    [docContent, isVisible],
  );

  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(ev.target as Node)) {
        setExportOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setExportOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

  if (!isVisible) {
    return null;
  }

  const t = UI_TRANSLATIONS[uiLang];
  const engineName = lastCompile?.engine ?? "LuaLaTeX";
  const exportLabel =
    uiLang === "ar" ? "تصدير" : uiLang === "en" ? "Export" : "Export";

  return (
    <section
      className={`wq-pdf-drawer ${embedded ? "is-embedded" : ""} ${pdfViewerFullscreen ? "is-fullscreen" : ""}`}
      aria-label={t.previewHeading}
    >
      {!embedded && !pdfViewerFullscreen && onResizeHandlePointerDown && (
        <div
          className="wq-pane-resize-handle is-pdf-drawer"
          role="separator"
          aria-orientation="vertical"
          title={t.resizePaneTitle}
          onPointerDown={onResizeHandlePointerDown}
          onDoubleClick={onResizeHandleDoubleClick}
        />
      )}
      <div className="wq-pdf-drawer-bar">
        <strong className="wq-pdf-drawer-title" title={`${t.previewHeading} (${engineName})`}>
          <IconPdf size={14} />
          <span>PDF</span>
          {isCompiling ? (
            <span className="wq-pdf-status-badge is-busy">…</span>
          ) : lastCompile ? (
            <span
              className={`wq-pdf-status-badge ${
                lastCompile.status === "success"
                  ? "is-ok"
                  : lastCompile.status === "partial"
                    ? "is-warn"
                    : "is-err"
              }`}
              title={engineName}
            >
              {lastCompile.status === "success"
                ? `${(lastCompile.durationMs / 1000).toFixed(2)}s`
                : lastCompile.status === "partial"
                  ? `⚠ ${lastCompile.diagnostics.length} · ${(lastCompile.durationMs / 1000).toFixed(2)}s`
                  : t.texError}
            </span>
          ) : null}
        </strong>
        <div className="wq-pdf-drawer-actions">
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => void onCompileFull()}
            title="Recompiler (F5)"
          >
            <IconRefresh size={12} />
            <span>Recompiler</span>
          </button>
          <div className="wq-pdf-export-wrap" ref={exportRef}>
            <button
              type="button"
              className="wq-codewin-btn is-primary"
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              onClick={() => setExportOpen((v) => !v)}
            >
              <IconDownload size={12} />
              <span>{exportLabel}</span>
              <IconChevronDown size={12} />
            </button>
            {exportOpen && (
              <div className="wq-pdf-export-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="wq-topbar-popover-item"
                  onClick={() => {
                    setExportOpen(false);
                    void onExportPdfDownload();
                  }}
                >
                  <span>Exporter .pdf</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="wq-topbar-popover-item"
                  onClick={() => {
                    setExportOpen(false);
                    void onExportPdfA();
                  }}
                >
                  <span>{t.exportPdfABtn}</span>
                </button>
                {onExportDocx && (
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setExportOpen(false);
                      onExportDocx();
                    }}
                  >
                    <span>{t.exportDocxBtn}</span>
                  </button>
                )}
                <div className="wq-topbar-popover-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="wq-topbar-popover-item"
                  onClick={() => {
                    setExportOpen(false);
                    pdfPreviewRef.current?.printPdf();
                  }}
                >
                  <span>{t.pdfPrintBtn}</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-pressed={pdfViewerFullscreen}
            className="wq-codewin-btn"
            onClick={() => setPdfViewerFullscreen((v) => !v)}
            title={pdfViewerFullscreen ? "Réduire" : "Plein écran"}
          >
            {pdfViewerFullscreen ? "↙" : "↗"}
          </button>
          <button
            type="button"
            className="wq-codewin-btn is-icon"
            aria-label={t.close}
            title={t.close}
            onClick={() => {
              setPdfViewerFullscreen(false);
              if (embedded && onCloseEmbedded) {
                onCloseEmbedded();
              } else {
                setShowPdfViewer(false);
              }
            }}
          >
            <IconClose size={13} />
          </button>
        </div>
      </div>
      <Suspense
        fallback={
          <div className="wq-lazy-fallback">Chargement de l'aperçu PDF…</div>
        }
      >
        <LazyPdfPreviewPane
          ref={pdfPreviewRef}
          isCompiling={isCompiling}
          compileResult={lastCompile}
          figures={detectedFigures}
          uiLang={uiLang}
          onCompileFull={() => void onCompileFull()}
          onBackwardSyncClick={(page, xPt, yPt) =>
            void onBackwardSync(page, xPt, yPt)
          }
          onJumpToLine={onJumpToLine}
          onApplyDiagnosticFix={onApplyDiagnosticFix}
          onResizeFigureWidth={onResizeFigureWidth}
          onInstallPackage={(sty) => void onInstallPackage(sty)}
          installingPackage={installingPackage}
          installFeedback={installFeedback}
        />
      </Suspense>
    </section>
  );
});
