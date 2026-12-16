import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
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
import {
  type TikzEditTarget,
  useUiStore,
  type WorkspaceViewMode,
} from "./stores/useUiStore.ts";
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

const LazySpellcheckPanel = lazy(() =>
  import("./panels/SpellcheckPanel.tsx").then((m) => ({
    default: m.SpellcheckPanel,
  })),
);

export function App() {
  const editorRef = useRef<CodeMirrorHandle | null>(null);
  const visualEditorRef = useRef<WordVisualEditorHandle | null>(null);
  const pdfPreviewRef = useRef<PdfPreviewHandle | null>(null);
  const docxInputRef = useRef<HTMLInputElement | null>(null);

  const {
    doc,
    docSessionId,
    outline,
    projectAssets,
    bilingualMode,
    arabicDigits,
    setDoc,
    setCursor,
    setDroppedImages,
  } = useDocumentStore(
    useShallow((s) => ({
      doc: s.doc,
      docSessionId: s.docSessionId,
      outline: s.outline,
      projectAssets: s.projectAssets,
      bilingualMode: s.bilingualMode,
      arabicDigits: s.arabicDigits,
      setDoc: s.setDoc,
      setCursor: s.setCursor,
      setDroppedImages: s.setDroppedImages,
    })),
  );

  const { activeThemeConfig, setHoverPreviewFont } = useThemeStore(
    useShallow((s) => ({
      activeThemeConfig: s.activeThemeConfig,
      setHoverPreviewFont: s.setHoverPreviewFont,
    })),
  );

  const {
    uiLang,
    uiMode,
    showWelcomeScreen,
    sidebarCollapsed,
    sidebarTab,
    showMathSymbols,
    showSpellcheck,
    showCodeWindow,
    codeWindowMode,
    showPdfViewer,
    isDraggingFiles,
    setSidebarCollapsed,
    setSidebarTab,
    openDocumentStyleCard,
    setShowMathSymbols,
    setShowSpellcheck,
    setShowCodeWindow,
    setCodeWindowMode,
    setShowPdfViewer,
    setShowCoverPageStudio,
    openTikzStudio,
    openMathEquationModal,
    setShowImageTool,
    setShowTableEditor,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      showWelcomeScreen: s.showWelcomeScreen,
      sidebarCollapsed: s.sidebarCollapsed,
      sidebarTab: s.sidebarTab,
      showMathSymbols: s.showMathSymbols,
      showSpellcheck: s.showSpellcheck,
      showCodeWindow: s.showCodeWindow,
      codeWindowMode: s.codeWindowMode,
      showPdfViewer: s.showPdfViewer,
      isDraggingFiles: s.isDraggingFiles,
      setSidebarCollapsed: s.setSidebarCollapsed,
      setSidebarTab: s.setSidebarTab,
      openDocumentStyleCard: s.openDocumentStyleCard,
      setShowMathSymbols: s.setShowMathSymbols,
      setShowSpellcheck: s.setShowSpellcheck,
      setShowCodeWindow: s.setShowCodeWindow,
      setCodeWindowMode: s.setCodeWindowMode,
      setShowPdfViewer: s.setShowPdfViewer,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      openTikzStudio: s.openTikzStudio,
      openMathEquationModal: s.openMathEquationModal,
      setShowImageTool: s.setShowImageTool,
      setShowTableEditor: s.setShowTableEditor,
    })),
  );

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

  const handleEnableChapters = useCallback(() => {
    void actions.handleChangeDocumentLayout({ docClass: "report" });
  }, [actions]);

  const handleVisualChange = useCallback(
    (nextContent: string) =>
      setDoc((prev) => ({
        ...prev,
        content: compiler.applyAutoPackages(nextContent, prev.isReadonlyCorpus),
      })),
    [compiler, setDoc],
  );

  const handleCursorLineChange = useCallback(
    (ln: number) => setCursor((prev) => ({ ...prev, line: ln })),
    [setCursor],
  );

  const handleChangeDocFont = useCallback(
    (font: string) => {
      void actions.handleChangeDocumentFont(font);
    },
    [actions],
  );

  const handleChangeArFont = useCallback(
    (font: string) => {
      void actions.handleChangeArabicFont(font);
    },
    [actions],
  );

  const handleChangeBilingual = useCallback(
    (patch: Parameters<typeof actions.handleChangeBilingualSettings>[0]) => {
      void actions.handleChangeBilingualSettings(patch);
    },
    [actions],
  );

  const handleChangeLayout = useCallback(
    (patch: Parameters<typeof actions.handleChangeDocumentLayout>[0]) => {
      void actions.handleChangeDocumentLayout(patch);
    },
    [actions],
  );

  const handleOpenThemeTab = useCallback(() => {
    setSidebarCollapsed(false);
    setSidebarTab("theme");
  }, [setSidebarCollapsed, setSidebarTab]);

  const handleOpenHeadingsStyleCard = useCallback(
    () => openDocumentStyleCard("headings"),
    [openDocumentStyleCard],
  );

  const handleOpenTikzStudio = useCallback(
    () => openTikzStudio({ headingLevel: null, editTarget: null }),
    [openTikzStudio],
  );

  const handleVisualJumpToLine = useCallback(
    (ln: number) => compiler.jumpToSourceLine(ln, true),
    [compiler],
  );

  const handleSwitchToCodeMode = useCallback(
    () => setShowCodeWindow(true),
    [setShowCodeWindow],
  );

  const handleOpenCoverPageStudio = useCallback(
    () => setShowCoverPageStudio(true),
    [setShowCoverPageStudio],
  );

  const handleOpenTikzHeadingStudio = useCallback(
    (level: Parameters<typeof actions.handleAssignTikzHeading>[0]) =>
      openTikzStudio({ headingLevel: level, editTarget: null }),
    [actions, openTikzStudio],
  );

  const handleEditTikzBlock = useCallback(
    (
      payload: TikzEditTarget["payload"],
      commitLatex: TikzEditTarget["commitLatex"],
    ) =>
      openTikzStudio({
        headingLevel: null,
        editTarget: { payload, commitLatex },
      }),
    [openTikzStudio],
  );

  const handleOpenImageTool = useCallback(() => {
    setDroppedImages([]);
    setShowImageTool(true);
  }, [setDroppedImages, setShowImageTool]);

  const handleOpenAdvancedTableTool = useCallback(
    () => setShowTableEditor(true),
    [setShowTableEditor],
  );

  const handleToggleMathSymbols = useCallback(
    () => setShowMathSymbols((v) => !v),
    [setShowMathSymbols],
  );

  const handleInsertEquation = useCallback(
    (payload: {
      rawLatex: string;
      innerLatex: string;
      kind: import("./editor/math/mathEquationModel.ts").MathEquationKind;
      requiredPackages: ("amsmath" | "amssymb")[];
    }) => {
      if (payload.requiredPackages.length > 0) {
        actions.handleEnsurePackages(payload.requiredPackages);
      }
      if (visualEditorRef.current) {
        visualEditorRef.current.insertEquation(payload.rawLatex, payload.kind);
      } else {
        setDoc((prev) => ({
          ...prev,
          content: `${prev.content}\n${payload.rawLatex}\n`,
        }));
      }
    },
    [actions, setDoc],
  );

  const handlePdfBackwardSync = useCallback(
    (page: number, xPt: number, yPt: number) =>
      compiler.handleBackwardSync(page, xPt, yPt, actions.handleOpenFile),
    [actions, compiler],
  );

  const handlePdfJumpToLine = useCallback(
    (ln: number) => {
      visualEditorRef.current?.jumpToLine(ln);
      if (useUiStore.getState().showCodeWindow) {
        compiler.jumpToSourceLine(ln, true);
      }
    },
    [compiler],
  );

  const triggerImportDocx = useCallback(() => {
    docxInputRef.current?.click();
  }, []);

  const headingDecoAttrs = useMemo(
    () => buildHeadingDecorationDataAttrs(activeThemeConfig),
    [activeThemeConfig],
  );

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

      <input
        ref={docxInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) {
            void actions.handleImportDocxFile(file);
          }
        }}
      />

      <CommandPalette
        onCompileFull={compileFull}
        onSave={actions.handleSave}
        onInsertDisplayEquation={insertDisplayEquation}
        onApplyQuickPreset={actions.handleApplyQuickPreset}
        onImportDocx={triggerImportDocx}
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
        onSaveBibEntries={actions.handleSaveBibEntries}
        onInsertCitation={actions.handleInsertCitation}
        onInsertEquation={handleInsertEquation}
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
          onEnableChapters={handleEnableChapters}
        />

        {showWelcomeScreen ? (
          <WelcomeScreen
            onCreateFromTemplate={actions.handleCreateProDocument}
            onStartBlank={actions.handleNewDocument}
            onOpenFile={actions.handleOpenFile}
            onImportDocx={triggerImportDocx}
          />
        ) : (
          <section
            className="wq-editor-pane"
            aria-label="Word Visuel"
            style={derived.visualThemeStyle}
            {...headingDecoAttrs}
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
              onChange={handleVisualChange}
              onCursorLineChange={handleCursorLineChange}
              onEnsurePackages={actions.handleEnsurePackages}
              onChangeDocumentFont={handleChangeDocFont}
              onHoverPreviewFont={setHoverPreviewFont}
              onChangeArabicFont={handleChangeArFont}
              onChangeBilingualSettings={handleChangeBilingual}
              onChangeDocumentLayout={handleChangeLayout}
              onUpdateTitleMeta={actions.handleUpdateTitleMeta}
              onOpenThemeTab={handleOpenThemeTab}
              onOpenHeadingsStyleCard={handleOpenHeadingsStyleCard}
              onOpenTikzStudio={handleOpenTikzStudio}
              onOpenPdfPreview={openPdfPreview}
              onJumpToLine={handleVisualJumpToLine}
              onSwitchToCodeMode={handleSwitchToCodeMode}
              onOpenCoverPageStudio={handleOpenCoverPageStudio}
              customTikzHeadings={activeThemeConfig?.customTikzHeadings}
              onOpenTikzHeadingStudio={handleOpenTikzHeadingStudio}
              onEditTikzBlock={handleEditTikzBlock}
              onOpenImageTool={handleOpenImageTool}
              onOpenAdvancedTableTool={handleOpenAdvancedTableTool}
              showMathSymbols={showMathSymbols}
              onToggleMathSymbols={handleToggleMathSymbols}
              onOpenMathEquationModal={openMathEquationModal}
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

        {showSpellcheck && !showWelcomeScreen && (
          <Suspense
            fallback={
              <div className="wq-lazy-fallback">
                Chargement du correcteur…
              </div>
            }
          >
            <LazySpellcheckPanel
              uiLang={uiLang}
              docContent={doc.content}
              onReplaceContent={(nextContent) =>
                setDoc((prev) => ({ ...prev, content: nextContent }))
              }
              onJumpToLine={handlePdfJumpToLine}
              onClose={() => setShowSpellcheck(false)}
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
          onExportPdfA={compiler.handleExportPdfA}
          onBackwardSync={handlePdfBackwardSync}
          onJumpToLine={handlePdfJumpToLine}
          onApplyDiagnosticFix={compiler.handleApplyDiagnosticFix}
          onResizeFigureWidth={actions.handleResizeFigureOnPdf}
          onInstallPackage={compiler.handleInstallMissingPackage}
        />
      </main>

      <AppStatusBar />
    </div>
  );
}
