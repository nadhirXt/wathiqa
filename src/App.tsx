import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { AppModalsHost } from "./components/AppModalsHost.tsx";
import { AppPdfDrawer } from "./components/AppPdfDrawer.tsx";
import { AppSidebar } from "./components/AppSidebar.tsx";
import { AppStatusBar } from "./components/AppStatusBar.tsx";
import { AppTabsBar } from "./components/AppTabsBar.tsx";
import { AppTopBar } from "./components/AppTopBar.tsx";
import { CommandPalette } from "./components/CommandPalette.tsx";
import { ModalDialogShell } from "./components/ModalDialogShell.tsx";
import { TexMissingBanner } from "./components/TexMissingBanner.tsx";
import { WelcomeScreen } from "./components/WelcomeScreen.tsx";
import type { CodeMirrorHandle } from "./editor/CodeMirrorPane.tsx";
import { dirnameOf, normalizeFsPath } from "./editor/project/texRootResolver.ts";
import {
  WordVisualEditor,
  type WordVisualEditorHandle,
} from "./editor/visual/WordVisualEditor.tsx";
import { useAutoSave } from "./hooks/useAutoSave.ts";
import { useCompilerLifecycle } from "./hooks/useCompilerLifecycle.ts";
import { useDocumentActions } from "./hooks/useDocumentActions.ts";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts.ts";
import { useWorkspaceDerivedState } from "./hooks/useWorkspaceDerivedState.ts";
import { getUiDirection, UI_TRANSLATIONS } from "./i18n/index.ts";
import { formatBytesCompact } from "./panels/logFilter.ts";
import type { PdfPreviewHandle } from "./preview/PdfPreviewPane.tsx";
import { useCompilerStore } from "./stores/useCompilerStore.ts";
import { useDocumentStore } from "./stores/useDocumentStore.ts";
import { useThemeStore } from "./stores/useThemeStore.ts";
import {
  type TikzEditTarget,
  useUiStore,
  type WorkspaceViewMode,
} from "./stores/useUiStore.ts";
import {
  getThemeTexRelPath,
  getVisualPageTexRelPath,
  sanitizeDocStem,
} from "../packages/transpilers/index.ts";
import { verifyGeneratedLatex } from "../packages/transpilers/hash/guard.ts";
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

const LazyProjectSearchPanel = lazy(() =>
  import("./panels/ProjectSearchPanel.tsx").then((m) => ({
    default: m.ProjectSearchPanel,
  })),
);

const LazyHistoryPanel = lazy(() =>
  import("./panels/HistoryPanel.tsx").then((m) => ({
    default: m.HistoryPanel,
  })),
);

const LazyCommentsPanel = lazy(() =>
  import("./panels/CommentsPanel.tsx").then((m) => ({
    default: m.CommentsPanel,
  })),
);

const LazyExportBundleModal = lazy(() =>
  import("./panels/ExportBundleModal.tsx").then((m) => ({
    default: m.ExportBundleModal,
  })),
);

const LazyGlossaryPanel = lazy(() =>
  import("./panels/GlossaryPanel.tsx").then((m) => ({
    default: m.GlossaryPanel,
  })),
);

export function App() {
  const editorRef = useRef<CodeMirrorHandle | null>(null);
  const visualEditorRef = useRef<WordVisualEditorHandle | null>(null);
  const pdfPreviewRef = useRef<PdfPreviewHandle | null>(null);
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const {
    doc,
    docSessionId,
    outline,
    cursor,
    projectAssets,
    bilingualMode,
    arabicDigits,
    currentDir,
    externalConflicts,
    ephemeralVisualPages,
    setDoc,
    setCursor,
    setDroppedImages,
  } = useDocumentStore(
    useShallow((s) => ({
      doc: s.doc,
      docSessionId: s.docSessionId,
      outline: s.outline,
      cursor: s.cursor,
      projectAssets: s.projectAssets,
      bilingualMode: s.bilingualMode,
      arabicDigits: s.arabicDigits,
      currentDir: s.currentDir,
      externalConflicts: s.externalConflicts,
      ephemeralVisualPages: s.ephemeralVisualPages,
      setDoc: s.setDoc,
      setCursor: s.setCursor,
      setDroppedImages: s.setDroppedImages,
    })),
  );

  const lastCompiledMasterPath = useCompilerStore(
    (s) => s.lastCompiledMasterPath,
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
    workspaceView,
    codeSplitRatio,
    uiScale,
    pageZoom,
    sidebarWidth,
    pdfDrawerWidth,
    showWelcomeScreen,
    sidebarCollapsed,
    sidebarTab,
    showMathSymbols,
    showSpellcheck,
    showProjectSearch,
    showHistoryModal,
    showCommentsPanel,
    showExportBundleModal,
    showGlossaryModal,
    autosaveEnabled,
    showCodeWindow,
    codeWindowMode,
    codeWindowActiveTab,
    showPdfViewer,
    isDraggingFiles,
    setCodeSplitRatio,
    setSidebarWidth,
    setPdfDrawerWidth,
    setSidebarCollapsed,
    setSidebarTab,
    openDocumentStyleCard,
    setShowMathSymbols,
    setShowSpellcheck,
    setShowProjectSearch,
    setShowHistoryModal,
    setShowCommentsPanel,
    setShowExportBundleModal,
    setShowGlossaryModal,
    setAutosaveEnabled,
    setStatusMsg,
    setShowCodeWindow,
    setCodeWindowMode,
    setCodeWindowActiveTab,
    setShowPdfViewer,
    reconcileLayoutForViewport,
    setShowCoverPageStudio,
    openTikzStudio,
    openMathEquationModal,
    setShowImageTool,
    setShowTableEditor,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      workspaceView: s.workspaceView,
      codeSplitRatio: s.codeSplitRatio,
      uiScale: s.uiScale,
      pageZoom: s.pageZoom,
      sidebarWidth: s.sidebarWidth,
      pdfDrawerWidth: s.pdfDrawerWidth,
      showWelcomeScreen: s.showWelcomeScreen,
      sidebarCollapsed: s.sidebarCollapsed,
      sidebarTab: s.sidebarTab,
      showMathSymbols: s.showMathSymbols,
      showSpellcheck: s.showSpellcheck,
      showProjectSearch: s.showProjectSearch,
      showHistoryModal: s.showHistoryModal,
      showCommentsPanel: s.showCommentsPanel,
      showExportBundleModal: s.showExportBundleModal,
      showGlossaryModal: s.showGlossaryModal,
      autosaveEnabled: s.autosaveEnabled,
      showCodeWindow: s.showCodeWindow,
      codeWindowMode: s.codeWindowMode,
      codeWindowActiveTab: s.codeWindowActiveTab,
      showPdfViewer: s.showPdfViewer,
      isDraggingFiles: s.isDraggingFiles,
      setCodeSplitRatio: s.setCodeSplitRatio,
      setSidebarWidth: s.setSidebarWidth,
      setPdfDrawerWidth: s.setPdfDrawerWidth,
      setSidebarCollapsed: s.setSidebarCollapsed,
      setSidebarTab: s.setSidebarTab,
      openDocumentStyleCard: s.openDocumentStyleCard,
      setShowMathSymbols: s.setShowMathSymbols,
      setShowSpellcheck: s.setShowSpellcheck,
      setShowProjectSearch: s.setShowProjectSearch,
      setShowHistoryModal: s.setShowHistoryModal,
      setShowCommentsPanel: s.setShowCommentsPanel,
      setShowExportBundleModal: s.setShowExportBundleModal,
      setShowGlossaryModal: s.setShowGlossaryModal,
      setAutosaveEnabled: s.setAutosaveEnabled,
      setStatusMsg: s.setStatusMsg,
      setShowCodeWindow: s.setShowCodeWindow,
      setCodeWindowMode: s.setCodeWindowMode,
      setCodeWindowActiveTab: s.setCodeWindowActiveTab,
      setShowPdfViewer: s.setShowPdfViewer,
      reconcileLayoutForViewport: s.reconcileLayoutForViewport,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      openTikzStudio: s.openTikzStudio,
      openMathEquationModal: s.openMathEquationModal,
      setShowImageTool: s.setShowImageTool,
      setShowTableEditor: s.setShowTableEditor,
    })),
  );

  const uiDir = getUiDirection(uiLang);
  const t = UI_TRANSLATIONS[uiLang];
  const effectiveView: WorkspaceViewMode =
    uiMode === "pro" ? workspaceView : "visual-word";
  const activeConflict = doc.path
    ? externalConflicts[normalizeFsPath(doc.path)] ?? null
    : null;
  const projectSearchDir = lastCompiledMasterPath
    ? dirnameOf(lastCompiledMasterPath)
    : doc.path
      ? dirnameOf(doc.path)
      : currentDir;

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dir = uiDir;
      document.documentElement.lang = uiLang;
    }
  }, [uiDir, uiLang]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--wq-ui-scale", String(uiScale));
    rootStyle.setProperty("--wq-page-zoom", String(pageZoom));
    rootStyle.setProperty("--wq-sidebar-width", `${sidebarWidth}px`);
    rootStyle.setProperty("--wq-pdf-drawer-width", `${pdfDrawerWidth}px`);
  }, [uiScale, pageZoom, sidebarWidth, pdfDrawerWidth]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const isVisualWord = effectiveView === "visual-word";
    reconcileLayoutForViewport(window.innerWidth, isVisualWord);
    let rafId: number | null = null;
    const onResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        reconcileLayoutForViewport(window.innerWidth, isVisualWord);
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [effectiveView, reconcileLayoutForViewport]);

  const handleSidebarResizePointerDown = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startWidth = sidebarWidth;
      const dirSign = uiDir === "rtl" ? -1 : 1;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";

      const onMove = (moveEv: PointerEvent) => {
        const delta = (moveEv.clientX - startX) * dirSign;
        setSidebarWidth(startWidth + delta);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [setSidebarWidth, sidebarWidth, uiDir],
  );

  const handlePdfDrawerResizePointerDown = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startWidth = pdfDrawerWidth;
      const dirSign = uiDir === "rtl" ? 1 : -1;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";

      const onMove = (moveEv: PointerEvent) => {
        const delta = (moveEv.clientX - startX) * dirSign;
        setPdfDrawerWidth(startWidth + delta);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [pdfDrawerWidth, setPdfDrawerWidth, uiDir],
  );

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

  useAutoSave();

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

  const handleInsertInlineLatex = useCallback(
    (snippet: string) => {
      if (!snippet.trim()) return;
      if (
        (effectiveView === "code-split" ||
          useUiStore.getState().showCodeWindow) &&
        editorRef.current
      ) {
        editorRef.current.insertBlockAtCursor(snippet);
      } else if (visualEditorRef.current) {
        visualEditorRef.current.insertLatexBlockAtCursor(snippet);
      } else {
        setDoc((prev) => ({
          ...prev,
          content: `${prev.content}${snippet}`,
        }));
      }
      setStatusMsg(`${t.glossaryInsertedStatus} : ${snippet}`);
    },
    [effectiveView, setDoc, setStatusMsg, t.glossaryInsertedStatus],
  );

  const handleInsertAlgorithm = useCallback(
    (payload: { latexBlock: string; requiredPackages: string[] }) => {
      if (payload.requiredPackages.length > 0) {
        actions.handleEnsurePackages(payload.requiredPackages);
      }
      if (
        (effectiveView === "code-split" || useUiStore.getState().showCodeWindow) &&
        editorRef.current
      ) {
        editorRef.current.insertBlockAtCursor(payload.latexBlock);
      } else if (visualEditorRef.current) {
        visualEditorRef.current.insertLatexBlockAtCursor(payload.latexBlock);
      } else {
        setDoc((prev) => ({
          ...prev,
          content: `${prev.content}\n${payload.latexBlock}\n`,
        }));
      }
      setStatusMsg(t.algoInsertedStatus);
    },
    [actions, effectiveView, setDoc, setStatusMsg, t.algoInsertedStatus],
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
      } else if (editorRef.current) {
        editorRef.current.insertBlockAtCursor(payload.rawLatex);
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
      if (effectiveView === "code-split") {
        compiler.jumpToSourceLine(ln, true);
        return;
      }
      visualEditorRef.current?.jumpToLine(ln);
      if (useUiStore.getState().showCodeWindow) {
        compiler.jumpToSourceLine(ln, true);
      }
    },
    [compiler, effectiveView],
  );

  const handleProSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const container = splitContainerRef.current;
      if (!container) return;
      e.preventDefault();
      const onMove = (ev: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0) return;
        const rawRatio =
          uiDir === "rtl"
            ? (rect.right - ev.clientX) / rect.width
            : (ev.clientX - rect.left) / rect.width;
        setCodeSplitRatio(rawRatio);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [setCodeSplitRatio, uiDir],
  );

  const triggerImportDocx = useCallback(() => {
    docxInputRef.current?.click();
  }, []);

  const headingDecoAttrs = useMemo(
    () => buildHeadingDecorationDataAttrs(activeThemeConfig),
    [activeThemeConfig],
  );

  const activeDocRef = doc.path || doc.fileName;
  const activeDocStem = sanitizeDocStem(activeDocRef);
  const coverTexRelPath = getVisualPageTexRelPath("cover", activeDocRef);
  const legacyCoverTexRelPath = getVisualPageTexRelPath("cover");
  const coverFileName = `${activeDocStem}-cover.tex`;
  const themeTexRelPath = getThemeTexRelPath(activeDocRef);
  const themeFileName = `${activeDocStem}-theme.tex`;
  const activeCoverTexContent =
    ephemeralVisualPages[coverTexRelPath] ??
    ephemeralVisualPages[legacyCoverTexRelPath] ??
    "";
  const activeCoverIsCustom = useMemo(() => {
    if (!activeCoverTexContent) return false;
    return (
      activeCoverTexContent.includes("% wathiqa-custom-cover") ||
      !verifyGeneratedLatex(activeCoverTexContent).isUntouched
    );
  }, [activeCoverTexContent]);

  useEffect(() => {
    if (
      (showCodeWindow || effectiveView === "code-split") &&
      codeWindowActiveTab === "cover" &&
      !activeCoverTexContent
    ) {
      void actions.loadCoverTexForCurrentDoc();
    }
  }, [
    actions,
    activeCoverTexContent,
    codeWindowActiveTab,
    effectiveView,
    showCodeWindow,
  ]);

  useKeyboardShortcuts({
    onSave: actions.handleSave,
    onSaveAs: actions.handleSaveAs,
    onOpenFile: actions.handleBrowseOpenFile,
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
        onOpenBrowse={actions.handleBrowseOpenFile}
        onOpenImagePicker={actions.handlePickAndInsertImage}
        onCancelCompile={compiler.handleCancelCompile}
        onCompileFull={compileFull}
        onCleanAux={compiler.requestCleanAuxPreview}
        onExportDocx={actions.handleExportDocx}
        onSwitchWorkspaceView={compiler.switchWorkspaceView}
      />

      <TexMissingBanner />

      {!showWelcomeScreen && (
        <AppTabsBar
          onSwitchTab={actions.handleSwitchTab}
          onCloseTab={actions.handleCloseTab}
          onSaveAndCloseTab={actions.handleSaveAndCloseTab}
          onNewTab={actions.handleNewDocument}
          onOpenFile={actions.handleOpenFile}
          onTogglePinMaster={actions.handleTogglePinMaster}
        />
      )}

      {activeConflict && !showWelcomeScreen && (
        <div
          className="wq-disk-conflict-banner"
          role="alert"
          aria-live="assertive"
        >
          <span>
            {t.diskConflictMessage}{" "}
            <strong dir="ltr">{doc.fileName}</strong>
          </span>
          <div className="wq-disk-conflict-actions">
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              onClick={() => void actions.handleReloadFromDisk()}
            >
              {t.diskConflictReloadBtn}
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-danger"
              onClick={() => void actions.handleForceOverwriteDisk()}
            >
              {t.diskConflictOverwriteBtn}
            </button>
            <button
              type="button"
              className="wq-btn"
              onClick={actions.handleDismissExternalConflict}
            >
              {t.diskConflictDismissBtn}
            </button>
          </div>
        </div>
      )}

      {actions.pendingRecoveryDraft && !showWelcomeScreen && (
        <div className="wq-disk-conflict-banner" role="status">
          <span>
            {t.recoveryBannerText}{" "}
            <strong dir="ltr">{actions.pendingRecoveryDraft.fileName}</strong>
          </span>
          <div className="wq-disk-conflict-actions">
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              onClick={actions.handleApplyRecoveryDraft}
            >
              {t.recoveryRestoreBtn}
            </button>
            <button
              type="button"
              className="wq-btn"
              onClick={actions.handleDiscardRecoveryDraft}
            >
              {t.recoveryDiscardBtn}
            </button>
          </div>
        </div>
      )}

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
        onExportDocx={actions.handleExportDocx}
        onInjectEssentialPackages={actions.handleInjectEssentialPackages}
        onCleanAux={compiler.requestCleanAuxPreview}
        onSwitchWorkspaceView={compiler.switchWorkspaceView}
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
        onAssignTikzToc={actions.handleAssignTikzToc}
        onUpdateTikzNumbering={actions.handleUpdateTikzNumbering}
        onInsertTikzDiagram={actions.handleInsertTikzDiagram}
        onApplyCoverPageTex={actions.handleApplyCoverPageTex}
        onRefreshTexEnv={compiler.refreshTexEnvironment}
        onInstallPackage={compiler.handleInstallMissingPackage}
        onSaveBibEntries={actions.handleSaveBibEntries}
        onInsertCitation={actions.handleInsertCitation}
        onInsertEquation={handleInsertEquation}
        onInsertAlgorithm={handleInsertAlgorithm}
        onOpenCoverTexInTab={(absPath) => {
          setShowCoverPageStudio(false);
          void actions.handleOpenFile(absPath);
        }}
        onOpenCoverCodeTab={actions.handleOpenCoverCodeEditor}
      />

      <main
        className={`wq-workspace is-pure-word ${sidebarCollapsed ? "is-sidebar-collapsed" : ""} ${!sidebarCollapsed && sidebarTab === "theme" ? "is-theme-open" : ""}`}
      >
        {!showWelcomeScreen && (
          <>
            <AppSidebar
              onRefreshDir={actions.refreshDir}
              onOpenFile={actions.handleOpenFile}
              onJumpToLine={compiler.jumpToSourceLine}
              onAppliedTheme={actions.handleAppliedTheme}
              onInsertLocalComponent={actions.handleInsertLocalComponent}
              onEnableChapters={handleEnableChapters}
            />
            {!sidebarCollapsed && (
              <div
                className="wq-pane-resize-handle is-sidebar"
                role="separator"
                aria-orientation="vertical"
                title={t.resizePaneTitle}
                onPointerDown={handleSidebarResizePointerDown}
                onDoubleClick={() =>
                  setSidebarWidth(sidebarTab === "theme" ? 336 : 256)
                }
              />
            )}
          </>
        )}

        {showWelcomeScreen ? (
          <WelcomeScreen
            onCreateFromTemplate={actions.handleCreateProDocument}
            onStartBlank={actions.handleNewDocument}
            onOpenFile={actions.handleOpenFile}
            onBrowseOpenFile={actions.handleBrowseOpenFile}
            onImportDocx={triggerImportDocx}
          />
        ) : effectiveView === "code-split" ? (
          <div className="wq-pro-split" ref={splitContainerRef}>
            <div
              className="wq-pro-split-left"
              style={{ flexBasis: `${Math.round(codeSplitRatio * 1000) / 10}%` }}
            >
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
                  themeFileName={themeFileName}
                  themeRelPath={themeTexRelPath}
                  coverTexContent={activeCoverTexContent}
                  coverFileName={coverFileName}
                  coverRelPath={coverTexRelPath}
                  coverIsCustom={activeCoverIsCustom}
                  activeTab={codeWindowActiveTab}
                  uiLang={uiLang}
                  layoutMode="embedded"
                  completionData={derived.completionData}
                  onChangeActiveTab={setCodeWindowActiveTab}
                  onChangeLayoutMode={setCodeWindowMode}
                  onChangeDocContent={(nextContent) =>
                    setDoc((prev) => ({ ...prev, content: nextContent }))
                  }
                  onChangeCoverContent={actions.handleUpdateCoverTexDraft}
                  onSaveCoverContent={() => void actions.handleSaveCoverTexCustom()}
                  onOpenCoverStudio={() => setShowCoverPageStudio(true)}
                  onResetCoverToStudio={() => void actions.handleResetCoverTexToVisual()}
                  onCursorChange={setCursor}
                  onForwardSync={() => void compiler.handleForwardSyncLine()}
                  onClose={() => compiler.switchWorkspaceView("visual-word")}
                />
              </Suspense>
            </div>
            <div
              className="wq-pro-split-handle"
              role="separator"
              aria-orientation="vertical"
              title={t.splitHandleTitle}
              onPointerDown={handleProSplitPointerDown}
              onDoubleClick={() => setCodeSplitRatio(0.5)}
            />
            <div className="wq-pro-split-right">
              <AppPdfDrawer
                embedded
                onCloseEmbedded={() =>
                  compiler.switchWorkspaceView("visual-word")
                }
                pdfPreviewRef={pdfPreviewRef}
                onCompileFull={compileFull}
                onExportPdfDownload={compiler.handleExportPdfDownload}
                onExportPdfA={compiler.handleExportPdfA}
                onExportDocx={actions.handleExportDocx}
                onBackwardSync={handlePdfBackwardSync}
                onJumpToLine={handlePdfJumpToLine}
                onApplyDiagnosticFix={compiler.handleApplyDiagnosticFix}
                onResizeFigureWidth={actions.handleResizeFigureOnPdf}
                onInstallPackage={compiler.handleInstallMissingPackage}
              />
            </div>
          </div>
        ) : effectiveView === "pdf-full" ? (
          <div className="wq-pro-pdf-full">
            <AppPdfDrawer
              embedded
              onCloseEmbedded={() =>
                compiler.switchWorkspaceView("visual-word")
              }
              pdfPreviewRef={pdfPreviewRef}
              onCompileFull={compileFull}
              onExportPdfDownload={compiler.handleExportPdfDownload}
              onExportPdfA={compiler.handleExportPdfA}
              onExportDocx={actions.handleExportDocx}
              onBackwardSync={handlePdfBackwardSync}
              onJumpToLine={handlePdfJumpToLine}
              onApplyDiagnosticFix={compiler.handleApplyDiagnosticFix}
              onResizeFigureWidth={actions.handleResizeFigureOnPdf}
              onInstallPackage={compiler.handleInstallMissingPackage}
            />
          </div>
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
              onInjectEssentialPackages={actions.handleInjectEssentialPackages}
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
              onEditCoverCode={actions.handleOpenCoverCodeEditor}
              customTikzHeadings={activeThemeConfig?.customTikzHeadings}
              onOpenTikzHeadingStudio={handleOpenTikzHeadingStudio}
              onEditTikzBlock={handleEditTikzBlock}
              onOpenImageTool={actions.handlePickAndInsertImage}
              onDropImageFiles={(files) => void actions.handleInsertImagesDirect(files)}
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

        {showProjectSearch && !showWelcomeScreen && (
          <Suspense
            fallback={
              <div className="wq-lazy-fallback">
                Chargement de la recherche…
              </div>
            }
          >
            <LazyProjectSearchPanel
              projectDir={projectSearchDir}
              uiLang={uiLang}
              onJumpToMatch={actions.handleJumpToProjectMatch}
              onClose={() => setShowProjectSearch(false)}
            />
          </Suspense>
        )}

        {showCommentsPanel && !showWelcomeScreen && (
          <Suspense
            fallback={
              <div className="wq-lazy-fallback">
                Chargement des commentaires…
              </div>
            }
          >
            <LazyCommentsPanel
              projectTexPath={lastCompiledMasterPath || doc.path}
              activeDocPath={doc.path}
              activeDocFileName={doc.fileName}
              activeDocContent={doc.content}
              cursorLine={cursor.line}
              isReadonlyCorpus={doc.isReadonlyCorpus}
              uiLang={uiLang}
              onJumpToMatch={actions.handleJumpToProjectMatch}
              onClose={() => setShowCommentsPanel(false)}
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

        {showCodeWindow && effectiveView === "visual-word" && (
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
              themeFileName={themeFileName}
              themeRelPath={themeTexRelPath}
              coverTexContent={activeCoverTexContent}
              coverFileName={coverFileName}
              coverRelPath={coverTexRelPath}
              coverIsCustom={activeCoverIsCustom}
              activeTab={codeWindowActiveTab}
              uiLang={uiLang}
              layoutMode={codeWindowMode}
              completionData={derived.completionData}
              onChangeActiveTab={setCodeWindowActiveTab}
              onChangeLayoutMode={setCodeWindowMode}
              onChangeDocContent={(nextContent) =>
                setDoc((prev) => ({ ...prev, content: nextContent }))
              }
              onChangeCoverContent={actions.handleUpdateCoverTexDraft}
              onSaveCoverContent={() => void actions.handleSaveCoverTexCustom()}
              onOpenCoverStudio={() => setShowCoverPageStudio(true)}
              onResetCoverToStudio={() => void actions.handleResetCoverTexToVisual()}
              onCursorChange={setCursor}
              onForwardSync={() => void compiler.handleForwardSyncLine()}
              onClose={() => setShowCodeWindow(false)}
            />
          </Suspense>
        )}

        {effectiveView === "visual-word" && (
          <AppPdfDrawer
            pdfPreviewRef={pdfPreviewRef}
            onCompileFull={compileFull}
            onExportPdfDownload={compiler.handleExportPdfDownload}
            onExportPdfA={compiler.handleExportPdfA}
            onExportDocx={actions.handleExportDocx}
            onBackwardSync={handlePdfBackwardSync}
            onJumpToLine={handlePdfJumpToLine}
            onApplyDiagnosticFix={compiler.handleApplyDiagnosticFix}
            onResizeFigureWidth={actions.handleResizeFigureOnPdf}
            onInstallPackage={compiler.handleInstallMissingPackage}
            onResizeHandlePointerDown={handlePdfDrawerResizePointerDown}
            onResizeHandleDoubleClick={() => setPdfDrawerWidth(480)}
          />
        )}
      </main>

      <AppStatusBar />

      {showGlossaryModal && (
        <Suspense
          fallback={
            <div className="wq-lazy-modal-backdrop">
              <div className="wq-lazy-modal-card">Chargement…</div>
            </div>
          }
        >
          <LazyGlossaryPanel
            docContent={doc.content}
            isReadonlyCorpus={doc.isReadonlyCorpus}
            uiLang={uiLang}
            onApplyContent={(nextContent) => {
              setDoc((prev) => ({ ...prev, content: nextContent }));
              setStatusMsg(t.glossaryAppliedStatus);
            }}
            onInsertSnippet={handleInsertInlineLatex}
            onClose={() => setShowGlossaryModal(false)}
          />
        </Suspense>
      )}

      {showExportBundleModal && (
        <Suspense
          fallback={
            <div className="wq-lazy-modal-backdrop">
              <div className="wq-lazy-modal-card">Chargement…</div>
            </div>
          }
        >
          <LazyExportBundleModal
            masterTexPath={lastCompiledMasterPath || doc.path}
            uiLang={uiLang}
            onStatus={setStatusMsg}
            onClose={() => setShowExportBundleModal(false)}
          />
        </Suspense>
      )}

      {showHistoryModal && (
        <Suspense
          fallback={
            <div className="wq-lazy-modal-backdrop">
              <div className="wq-lazy-modal-card">Chargement…</div>
            </div>
          }
        >
          <LazyHistoryPanel
            docPath={doc.path}
            docFileName={doc.fileName}
            isReadonlyCorpus={doc.isReadonlyCorpus}
            currentContent={doc.content}
            autosaveEnabled={autosaveEnabled}
            uiLang={uiLang}
            onToggleAutosave={setAutosaveEnabled}
            onRestoreContent={actions.handleRestoreHistoryContent}
            onClose={() => setShowHistoryModal(false)}
          />
        </Suspense>
      )}

      {compiler.cleanAuxPreview && (
        <ModalDialogShell
          title={t.cleanAuxModalTitle}
          subtitle={t.cleanAuxModalDesc}
          closeLabel={t.close}
          size="md"
          dir={uiDir}
          lang={uiLang}
          onClose={compiler.cancelCleanAux}
          footerStart={
            <span className="wq-cleanaux-total" dir="ltr">
              {compiler.cleanAuxPreview.files.length} ·{" "}
              {formatBytesCompact(compiler.cleanAuxPreview.totalBytes)}
            </span>
          }
          footerEnd={
            <>
              <button
                type="button"
                className="wq-btn"
                onClick={compiler.cancelCleanAux}
              >
                {t.tabCancel}
              </button>
              <button
                type="button"
                className="wq-btn wq-btn-danger"
                disabled={compiler.isCleaningAux}
                onClick={() =>
                  void compiler.confirmCleanAux(actions.refreshDir)
                }
              >
                {t.cleanAuxConfirmBtn} ({compiler.cleanAuxPreview.files.length})
              </button>
            </>
          }
        >
          <ul className="wq-cleanaux-list">
            {compiler.cleanAuxPreview.files.map((item) => (
              <li key={item.path} className="wq-cleanaux-item">
                <span className="wq-cleanaux-name" dir="ltr">
                  {item.displayName}
                </span>
                <span className="wq-cleanaux-size" dir="ltr">
                  {formatBytesCompact(item.sizeBytes)}
                </span>
              </li>
            ))}
          </ul>
        </ModalDialogShell>
      )}
    </div>
  );
}
