import React, { lazy, type MutableRefObject, Suspense, useMemo } from "react";
import { parseFiguresInSource } from "../../packages/transpilers/index.ts";
import type { QuickFix } from "../diagnosticsClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { PdfPreviewHandle } from "../preview/PdfPreviewPane.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

const LazyPdfPreviewPane = lazy(() =>
  import("../preview/PdfPreviewPane.tsx").then((m) => ({
    default: m.PdfPreviewPane,
  })),
);

export interface AppPdfDrawerProps {
  pdfPreviewRef: MutableRefObject<PdfPreviewHandle | null>;
  onCompileFull: () => Promise<void>;
  onExportPdfDownload: () => Promise<void>;
  onBackwardSync: (page: number, xPt: number, yPt: number) => Promise<void>;
  onJumpToLine: (lineNumber: number) => void;
  onApplyDiagnosticFix: (fix: QuickFix, targetLine: number | null) => void;
  onResizeFigureWidth: (includeLine: number, newFraction: number) => void;
  onInstallPackage: (pkgName: string) => Promise<void>;
}

export const AppPdfDrawer: React.FC<AppPdfDrawerProps> = ({
  pdfPreviewRef,
  onCompileFull,
  onExportPdfDownload,
  onBackwardSync,
  onJumpToLine,
  onApplyDiagnosticFix,
  onResizeFigureWidth,
  onInstallPackage,
}) => {
  const showPdfViewer = useUiStore((s) => s.showPdfViewer);
  const pdfViewerFullscreen = useUiStore((s) => s.pdfViewerFullscreen);
  const uiLang = useUiStore((s) => s.uiLang);
  const setPdfViewerFullscreen = useUiStore((s) => s.setPdfViewerFullscreen);
  const setShowPdfViewer = useUiStore((s) => s.setShowPdfViewer);

  const docContent = useDocumentStore((s) => s.doc.content);

  const isCompiling = useCompilerStore((s) => s.isCompiling);
  const lastCompile = useCompilerStore((s) => s.lastCompile);
  const installingPackage = useCompilerStore((s) => s.installingPackage);
  const installFeedback = useCompilerStore((s) => s.installFeedback);

  const detectedFigures = useMemo(
    () => parseFiguresInSource(docContent),
    [docContent],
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
      <div className="wq-pdf-drawer-bar" dir="ltr">
        <strong>
          Aperçu PDF Typographique ({lastCompile?.engine ?? "LuaLaTeX"})
        </strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => void onCompileFull()}
          >
            ↻ Recompiler
          </button>
          <button
            type="button"
            className="wq-codewin-btn"
            style={{
              background: "#16a34a",
              borderColor: "#22c55e",
              color: "#fff",
            }}
            onClick={() => void onExportPdfDownload()}
          >
            ⬇ Exporter .pdf
          </button>
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => setPdfViewerFullscreen((v) => !v)}
          >
            {pdfViewerFullscreen ? "⤡ Réduire" : "⤢ Plein écran"}
          </button>
          <button
            type="button"
            className="wq-codewin-btn"
            onClick={() => {
              setPdfViewerFullscreen(false);
              setShowPdfViewer(false);
            }}
          >
            ✕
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
};
