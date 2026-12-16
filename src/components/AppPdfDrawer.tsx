import React, { lazy, memo, type MutableRefObject, Suspense, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { parseFiguresInSource } from "../../packages/transpilers/index.ts";
import type { QuickFix } from "../diagnosticsClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { PdfPreviewHandle } from "../preview/PdfPreviewPane.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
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
  onBackwardSync: (page: number, xPt: number, yPt: number) => Promise<void>;
  onJumpToLine: (lineNumber: number) => void;
  onApplyDiagnosticFix: (fix: QuickFix, targetLine: number | null) => void;
  onResizeFigureWidth: (includeLine: number, newFraction: number) => void;
  onInstallPackage: (pkgName: string) => Promise<void>;
}

export const AppPdfDrawer: React.FC<AppPdfDrawerProps> = memo(({
  pdfPreviewRef,
  onCompileFull,
  onExportPdfDownload,
  onExportPdfA,
  onBackwardSync,
  onJumpToLine,
  onApplyDiagnosticFix,
  onResizeFigureWidth,
  onInstallPackage,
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

  const docContent = useDocumentStore((s) =>
    showPdfViewer ? s.doc.content : "",
  );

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
    () => (showPdfViewer ? parseFiguresInSource(docContent) : []),
    [docContent, showPdfViewer],
  );

  if (!showPdfViewer) {
    return null;
  }

  const t = UI_TRANSLATIONS[uiLang];

  return (
    <section
      className={`wq-pdf-drawer ${pdfViewerFullscreen ? "is-fullscreen" : ""}`}
      aria-label={t.previewHeading}
    >
      <div className="wq-pdf-drawer-bar">
        <strong className="wq-pdf-drawer-title">
          <IconPdf size={15} />
          <span>
            Aperçu PDF Typographique (
            <span dir="ltr">{lastCompile?.engine ?? "LuaLaTeX"}</span>)
          </span>
        </strong>
        <div className="wq-pdf-drawer-actions">
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => void onCompileFull()}
          >
            <IconRefresh size={13} />
            <span>Recompiler</span>
          </button>
          <button
            type="button"
            className="wq-codewin-btn is-primary"
            onClick={() => void onExportPdfDownload()}
          >
            <IconDownload size={13} />
            <span>Exporter .pdf</span>
          </button>
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => void onExportPdfA()}
            title={t.exportPdfATitle}
          >
            <IconDownload size={13} />
            <span>{t.exportPdfABtn}</span>
          </button>
          <button
            type="button"
            aria-pressed={pdfViewerFullscreen}
            className="wq-codewin-btn"
            onClick={() => setPdfViewerFullscreen((v) => !v)}
          >
            {pdfViewerFullscreen ? "Réduire" : "Plein écran"}
          </button>
          <button
            type="button"
            className="wq-codewin-btn is-icon"
            aria-label={t.close}
            title={t.close}
            onClick={() => {
              setPdfViewerFullscreen(false);
              setShowPdfViewer(false);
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
