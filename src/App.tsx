import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import { AppModalsHost } from "./components/AppModalsHost.tsx";
import { AppPdfDrawer } from "./components/AppPdfDrawer.tsx";
import { AppSidebar } from "./components/AppSidebar.tsx";
import { AppStatusBar } from "./components/AppStatusBar.tsx";
import { AppTopBar } from "./components/AppTopBar.tsx";
import { CommandPalette } from "./components/CommandPalette.tsx";
import { TexMissingBanner } from "./components/TexMissingBanner.tsx";
import { WelcomeScreen } from "./components/WelcomeScreen.tsx";
import type { CodeMirrorHandle } from "./editor/CodeMirrorPane.tsx";
import {
  WordVisualEditor,
  type WordVisualEditorHandle,
} from "./editor/visual/WordVisualEditor.tsx";
import { useCompilerLifecycle } from "./hooks/useCompilerLifecycle.ts";
import { useDocumentActions } from "./hooks/useDocumentActions.ts";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts.ts";
import { useWorkspaceDerivedState } from "./hooks/useWorkspaceDerivedState.ts";
import { getUiDirection } from "./i18n/index.ts";
import type { PdfPreviewHandle } from "./preview/PdfPreviewPane.tsx";
import { useDocumentStore } from "./stores/useDocumentStore.ts";
import { useThemeStore } from "./stores/useThemeStore.ts";
import { useUiStore, type WorkspaceViewMode } from "./stores/useUiStore.ts";
import { buildHeadingDecorationDataAttrs } from "./themeClient.ts";

export type { WorkspaceViewMode };

const LazyLatexCodeWindow = lazy(() =>
  import("./panels/LatexCodeWindow.tsx").then((m) => ({
    default: m.LatexCodeWindow,
  })),
);

const LazyMathSymbolsPanel = lazy(() =>
  import("./panels/MathSymbolsPanel.tsx").then((m) => ({
    default: m.MathSymbolsPanel,
  })),
);

export function App() {
  const editorRef = useRef<CodeMirrorHandle | null>(null);
  const visualEditorRef = useRef<WordVisualEditorHandle | null>(null);
  const pdfPreviewRef = useRef<PdfPreviewHandle | null>(null);

  const doc = useDocumentStore((s) => s.doc);
  const docSessionId = useDocumentStore((s) => s.docSessionId);
  const outline = useDocumentStore((s) => s.outline);
  const projectAssets = useDocumentStore((s) => s.projectAssets);
  const bilingualMode = useDocumentStore((s) => s.bilingualMode);
  const arabicDigits = useDocumentStore((s) => s.arabicDigits);
  const setDoc = useDocumentStore((s) => s.setDoc);
  const setCursor = useDocumentStore((s) => s.setCursor);
  const setDroppedImages = useDocumentStore((s) => s.setDroppedImages);

  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const setHoverPreviewFont = useThemeStore((s) => s.setHoverPreviewFont);

  const uiLang = useUiStore((s) => s.uiLang);
  const uiMode = useUiStore((s) => s.uiMode);
  const showWelcomeScreen = useUiStore((s) => s.showWelcomeScreen);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const sidebarTab = useUiStore((s) => s.sidebarTab);
  const showMathSymbols = useUiStore((s) => s.showMathSymbols);
  const showCodeWindow = useUiStore((s) => s.showCodeWindow);
  const codeWindowMode = useUiStore((s) => s.codeWindowMode);
  const showPdfViewer = useUiStore((s) => s.showPdfViewer);
  const isDraggingFiles = useUiStore((s) => s.isDraggingFiles);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const openDocumentStyleCard = useUiStore((s) => s.openDocumentStyleCard);
  const setShowMathSymbols = useUiStore((s) => s.setShowMathSymbols);
  const setShowCodeWindow = useUiStore((s) => s.setShowCodeWindow);
  const setCodeWindowMode = useUiStore((s) => s.setCodeWindowMode);
  const setShowPdfViewer = useUiStore((s) => s.setShowPdfViewer);
  const setShowCoverPageStudio = useUiStore((s) => s.setShowCoverPageStudio);
  const openTikzStudio = useUiStore((s) => s.openTikzStudio);
  const setShowImageTool = useUiStore((s) => s.setShowImageTool);
  const setShowTableEditor = useUiStore((s) => s.setShowTableEditor);

  const uiDir = getUiDirection(uiLang);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dir = uiDir;
      document.documentElement.lang = uiLang;
    }
  }, [uiDir, uiLang]);

  const compiler = useCompilerLifecycle({
    editorRef,
    visualEditorRef,
    pdfPreviewRef,
  });

  const actions = useDocumentActions({
    editorRef,
    visualEditorRef,
    compiler,
  });

  const derived = useWorkspaceDerivedState();

  const compileFull = useCallback(
    () => compiler.runCompilation("full"),
    [compiler],
  );

  const openPdfPreview = useCallback(() => {
    setShowPdfViewer(true);
    void compileFull();
  }, [compileFull, setShowPdfViewer]);

  const insertDisplayEquation = useCallback(() => {
    visualEditorRef.current?.insertLatexBlockAtCursor(
      "\\begin{equation}\n  E = mc^2\n\\end{equation}",
    );
  }, []);

  useKeyboardShortcuts({
    onSave: actions.handleSave,
    onCompileFull: compileFull,
  });

  return (
    <div
      className={`wq-shell ${isDraggingFiles ? "is-dragging" : ""}`}
      dir={uiDir}
      lang={uiLang}
    >
      <AppTopBar
        onSave={actions.handleSave}
        onCancelCompile={compiler.handleCancelCompile}
        onCompileFull={compileFull}
      />

      <TexMissingBanner />

      <CommandPalette
        onCompileFull={compileFull}
        onSave={actions.handleSave}
        onInsertDisplayEquation={insertDisplayEquation}
        onApplyQuickPreset={actions.handleApplyQuickPreset}
      />

      <AppModalsHost
        availableFonts={derived.availableFonts}
        activeDocFont={derived.activeDocFont}
        onSaveToPath={actions.handleSaveToPath}
        onInsertFigureFromTool={actions.handleInsertFigureFromTool}
        onInsertTableFromEditor={actions.handleInsertTableFromEditor}
        onCreateProDocument={actions.handleCreateProDocument}
        onNewDocument={actions.handleNewDocument}
        onAssignTikzHeading={actions.handleAssignTikzHeading}
        onUpdateTikzNumbering={actions.handleUpdateTikzNumbering}
        onInsertTikzDiagram={actions.handleInsertTikzDiagram}
        onApplyCoverPageTex={actions.handleApplyCoverPageTex}
        onRefreshTexEnv={compiler.refreshTexEnvironment}
        onInstallPackage={compiler.handleInstallMissingPackage}
      />

      <main
        className={`wq-workspace is-pure-word ${sidebarCollapsed ? "is-sidebar-collapsed" : ""} ${!sidebarCollapsed && sidebarTab === "theme" ? "is-theme-open" : ""}`}
      >
        <AppSidebar
          onRefreshDir={actions.refreshDir}
          onOpenFile={actions.handleOpenFile}
          onJumpToLine={compiler.jumpToSourceLine}
          onAppliedTheme={actions.handleAppliedTheme}
          onInsertLocalComponent={actions.handleInsertLocalComponent}
          onEnableChapters={() =>
            void actions.handleChangeDocumentLayout({ docClass: "report" })
          }
        />

        {showWelcomeScreen ? (
          <WelcomeScreen
            onCreateFromTemplate={actions.handleCreateProDocument}
            onStartBlank={actions.handleNewDocument}
            onOpenFile={actions.handleOpenFile}
          />
        ) : (
          <section
            className="wq-editor-pane"
            aria-label="Word Visuel"
            style={derived.visualThemeStyle}
            {...buildHeadingDecorationDataAttrs(activeThemeConfig)}
            data-enum-badge={
              activeThemeConfig?.tikzNumbering?.enumerateBadge?.enabled
                ? activeThemeConfig.tikzNumbering.enumerateBadge.shape
                : undefined
            }
            data-item-badge={
              activeThemeConfig?.tikzNumbering?.itemizeBadge?.enabled
                ? activeThemeConfig.tikzNumbering.itemizeBadge.shape
                : undefined
            }
            data-desc-badge={
              activeThemeConfig?.tikzNumbering?.descriptionBadge?.enabled
                ? activeThemeConfig.tikzNumbering.descriptionBadge.shape
                : undefined
            }
          >
            <WordVisualEditor
              ref={visualEditorRef}
              docSessionId={docSessionId}
              value={doc.content}
              projectTexPath={doc.path || null}
              uiLang={uiLang}
              uiMode={uiMode}
              hasChapters={outline.hasChapters}
              docClassInfo={derived.docClassInfo}
              chapterCount={derived.chapterCount}
              outline={outline}
              availableFonts={derived.availableFonts}
              activeDocFont={derived.activeDocFont}
              availableArabicFonts={derived.availableArabicFonts}
              activeArabicFont={derived.activeArabicFont}
              bilingualMode={bilingualMode}
              effectiveMainLang={derived.effectiveMainLang}
              arabicDigits={arabicDigits}
              activeMarginsCm={activeThemeConfig?.marginsCm.top ?? 2.5}
              activeMargins4Cm={activeThemeConfig?.marginsCm}
              activePaperSize={activeThemeConfig?.paper}
              activeLineSpacing={activeThemeConfig?.lineSpacing ?? "single"}
              themePalette={activeThemeConfig?.palette}
              themeColorRegistry={derived.themeColorRegistry}
              bibEntries={projectAssets.bibEntries}
              fullPageMode={!showCodeWindow && !showPdfViewer}
              onChange={(nextContent) =>
                setDoc((prev) => ({
                  ...prev,
                  content: compiler.applyAutoPackages(
                    nextContent,
                    prev.isReadonlyCorpus,
                  ),
                }))
              }
              onCursorLineChange={(ln) =>
                setCursor((prev) => ({ ...prev, line: ln }))
              }
              onEnsurePackages={actions.handleEnsurePackages}
              onChangeDocumentFont={(font) =>
                void actions.handleChangeDocumentFont(font)
              }
              onHoverPreviewFont={setHoverPreviewFont}
              onChangeArabicFont={(font) =>
                void actions.handleChangeArabicFont(font)
              }
              onChangeBilingualSettings={(patch) =>
                void actions.handleChangeBilingualSettings(patch)
              }
              onChangeDocumentLayout={(patch) =>
                void actions.handleChangeDocumentLayout(patch)
              }
              onUpdateTitleMeta={actions.handleUpdateTitleMeta}
              onOpenThemeTab={() => {
                setSidebarCollapsed(false);
                setSidebarTab("theme");
              }}
              onOpenHeadingsStyleCard={() => openDocumentStyleCard("headings")}
              onOpenTikzStudio={() =>
                openTikzStudio({ headingLevel: null, editTarget: null })
              }
              onOpenPdfPreview={openPdfPreview}
              onJumpToLine={(ln) => compiler.jumpToSourceLine(ln, true)}
              onSwitchToCodeMode={() => setShowCodeWindow(true)}
              onOpenCoverPageStudio={() => setShowCoverPageStudio(true)}
              customTikzHeadings={activeThemeConfig?.customTikzHeadings}
              onOpenTikzHeadingStudio={(level) =>
                openTikzStudio({ headingLevel: level, editTarget: null })
              }
              onEditTikzBlock={(payload, commitLatex) =>
                openTikzStudio({
                  headingLevel: null,
                  editTarget: { payload, commitLatex },
                })
              }
              onOpenImageTool={() => {
                setDroppedImages([]);
                setShowImageTool(true);
              }}
              onOpenAdvancedTableTool={() => setShowTableEditor(true)}
              showMathSymbols={showMathSymbols}
              onToggleMathSymbols={() => setShowMathSymbols((v) => !v)}
            />
          </section>
        )}

        {showMathSymbols && !showWelcomeScreen && (
          <Suspense
            fallback={
              <div className="wq-lazy-fallback">
                Chargement des symboles…
              </div>
            }
          >
            <LazyMathSymbolsPanel
              uiLang={uiLang}
              onInsertSymbol={(payload) =>
                visualEditorRef.current?.insertMathSymbol(payload)
              }
              onClose={() => setShowMathSymbols(false)}
            />
          </Suspense>
        )}

        {showCodeWindow && (
          <Suspense
            fallback={
              <div className="wq-lazy-fallback">
                Chargement de l'éditeur Code…
              </div>
            }
          >
            <LazyLatexCodeWindow
              editorRef={editorRef}
              docSessionId={docSessionId}
              docFileName={doc.fileName}
              docContent={doc.content}
              themeTexContent={derived.activeThemeTexPreview}
              uiLang={uiLang}
              layoutMode={codeWindowMode}
              completionData={derived.completionData}
              onChangeLayoutMode={setCodeWindowMode}
              onChangeDocContent={(nextContent) =>
                setDoc((prev) => ({ ...prev, content: nextContent }))
              }
              onCursorChange={setCursor}
              onForwardSync={() => void compiler.handleForwardSyncLine()}
              onClose={() => setShowCodeWindow(false)}
            />
          </Suspense>
        )}

        <AppPdfDrawer
          pdfPreviewRef={pdfPreviewRef}
          onCompileFull={compileFull}
          onExportPdfDownload={compiler.handleExportPdfDownload}
          onBackwardSync={(page, xPt, yPt) =>
            compiler.handleBackwardSync(page, xPt, yPt, actions.handleOpenFile)
          }
          onJumpToLine={(ln) => {
            visualEditorRef.current?.jumpToLine(ln);
            if (showCodeWindow) {
              compiler.jumpToSourceLine(ln, true);
            }
          }}
          onApplyDiagnosticFix={compiler.handleApplyDiagnosticFix}
          onResizeFigureWidth={actions.handleResizeFigureOnPdf}
          onInstallPackage={compiler.handleInstallMissingPackage}
        />
      </main>

      <AppStatusBar />
    </div>
  );
}
