import React, { lazy, memo, Suspense, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type {
  BibEntry,
  BibStyleId,
  TikzHeadingLevel,
  TikzNumberingDecorationConfig,
  TocTargetId,
  VisualPageSpec,
  WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { MathEquationKind } from "../editor/math/mathEquationModel.ts";
import { IconClose, IconSave } from "./UiIcons.tsx";
import type { CreatedProDocumentPayload } from "../panels/NewDocumentWizardModal.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  saveCustomTexBinDir,
  saveProjectShellEscape,
} from "../texEnvClient.ts";

const LazyImageToolPanel = lazy(() =>
  import("../panels/ImageToolPanel.tsx").then((m) => ({
    default: m.ImageToolPanel,
  })),
);

const LazyTableEditorPanel = lazy(() =>
  import("../panels/TableEditorPanel.tsx").then((m) => ({
    default: m.TableEditorPanel,
  })),
);

const LazyNewDocumentWizardModal = lazy(() =>
  import("../panels/NewDocumentWizardModal.tsx").then((m) => ({
    default: m.NewDocumentWizardModal,
  })),
);

const LazyTexEnvPanel = lazy(() =>
  import("../panels/TexEnvPanel.tsx").then((m) => ({
    default: m.TexEnvPanel,
  })),
);

const LazyBibManagerPanel = lazy(() =>
  import("../panels/BibManagerPanel.tsx").then((m) => ({
    default: m.BibManagerPanel,
  })),
);

const LazyMathEquationModal = lazy(() =>
  import("../panels/MathEquationModal.tsx").then((m) => ({
    default: m.MathEquationModal,
  })),
);

const LazyAlgorithmBuilderModal = lazy(() =>
  import("../panels/AlgorithmBuilderModal.tsx").then((m) => ({
    default: m.AlgorithmBuilderModal,
  })),
);

const LazyTikzStudioModal = lazy(() =>
  import("../canvas/TikzStudioModal.tsx").then((m) => ({
    default: m.TikzStudioModal,
  })),
);

const LazyCoverPageStudioModal = lazy(() =>
  import("../panels/CoverPageStudioModal.tsx").then((m) => ({
    default: m.CoverPageStudioModal,
  })),
);

const ModalLoadingFallback: React.FC<{ label: string }> = ({ label }) => (
  <div className="wq-lazy-modal-backdrop" role="status" aria-live="polite">
    <div className="wq-lazy-modal-card">{label}</div>
  </div>
);

export interface AppModalsHostProps {
  availableFonts: string[];
  activeDocFont: string;
  onSaveToPath: (targetPath: string) => Promise<void>;
  onInsertFigureFromTool: (
    latexBlock: string,
    requiredPackages: string[],
  ) => void;
  onInsertTableFromEditor: (
    latexBlock: string,
    requiredPackages: string[],
  ) => void;
  onCreateProDocument: (payload: CreatedProDocumentPayload) => void;
  onNewDocument: () => void;
  onAssignTikzHeading: (
    level: TikzHeadingLevel,
    figure: WathiqaFigureSpec | null,
  ) => void;
  onAssignTikzToc: (
    target: TocTargetId,
    figure: WathiqaFigureSpec | null,
  ) => void;
  onUpdateTikzNumbering: (next: TikzNumberingDecorationConfig) => void;
  onInsertTikzDiagram: (payload: {
    latexBlock: string;
    requiredPackages: string[];
    requiredTikzLibraries: string[];
  }) => void;
  onApplyCoverPageTex: (
    nextTex: string,
    msg: string,
    ephemeralPage?: {
      relPath: string;
      generatedLatex: string;
      spec: VisualPageSpec;
    },
  ) => void;
  onRefreshTexEnv: (
    binDir: string,
    projectPath: string | null,
    forceRefresh?: boolean,
  ) => Promise<void>;
  onInstallPackage: (pkgName: string) => Promise<void>;
  onSaveBibEntries: (
    entries: BibEntry[],
    serializedBib: string,
    style: BibStyleId,
    applyStyleToDoc: boolean,
    includeUncited?: boolean,
  ) => Promise<void>;
  onInsertCitation: (citeLatex: string) => void;
  onInsertEquation: (payload: {
    rawLatex: string;
    innerLatex: string;
    kind: MathEquationKind;
    requiredPackages: ("amsmath" | "amssymb")[];
  }) => void;
  onInsertAlgorithm: (payload: {
    latexBlock: string;
    requiredPackages: string[];
  }) => void;
  onOpenCoverTexInTab?: (absPath: string) => void;
  onOpenCoverCodeTab?: () => void;
}

export const AppModalsHost: React.FC<AppModalsHostProps> = memo(({
  availableFonts,
  activeDocFont,
  onSaveToPath,
  onInsertFigureFromTool,
  onInsertTableFromEditor,
  onCreateProDocument,
  onNewDocument,
  onAssignTikzHeading,
  onAssignTikzToc,
  onUpdateTikzNumbering,
  onInsertTikzDiagram,
  onApplyCoverPageTex,
  onRefreshTexEnv,
  onInstallPackage,
  onSaveBibEntries,
  onInsertCitation,
  onInsertEquation,
  onInsertAlgorithm,
  onOpenCoverTexInTab,
  onOpenCoverCodeTab,
}) => {
  const {
    uiLang,
    isDraggingFiles,
    errorMsg,
    showSaveAs,
    showImageTool,
    showTableEditor,
    showNewDocWizard,
    showTikzStudio,
    showCoverPageStudio,
    showTexEnvModal,
    showBibManager,
    showAlgorithmModal,
    showMathEquationModal,
    mathEquationEditTarget,
    tikzInitialHeadingLevel,
    tikzInitialHeadingFigure,
    tikzInitialTocTarget,
    tikzInitialTocFigure,
    tikzEditTarget,
    setErrorMsg,
    setShowSaveAs,
    setShowImageTool,
    setShowTableEditor,
    setShowNewDocWizard,
    closeTikzStudio,
    setShowCoverPageStudio,
    setShowTexEnvModal,
    setShowBibManager,
    setShowAlgorithmModal,
    closeMathEquationModal,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      isDraggingFiles: s.isDraggingFiles,
      errorMsg: s.errorMsg,
      showSaveAs: s.showSaveAs,
      showImageTool: s.showImageTool,
      showTableEditor: s.showTableEditor,
      showNewDocWizard: s.showNewDocWizard,
      showTikzStudio: s.showTikzStudio,
      showCoverPageStudio: s.showCoverPageStudio,
      showTexEnvModal: s.showTexEnvModal,
      showBibManager: s.showBibManager,
      showAlgorithmModal: s.showAlgorithmModal,
      showMathEquationModal: s.showMathEquationModal,
      mathEquationEditTarget: s.mathEquationEditTarget,
      tikzInitialHeadingLevel: s.tikzInitialHeadingLevel,
      tikzInitialHeadingFigure: s.tikzInitialHeadingFigure,
      tikzInitialTocTarget: s.tikzInitialTocTarget,
      tikzInitialTocFigure: s.tikzInitialTocFigure,
      tikzEditTarget: s.tikzEditTarget,
      setErrorMsg: s.setErrorMsg,
      setShowSaveAs: s.setShowSaveAs,
      setShowImageTool: s.setShowImageTool,
      setShowTableEditor: s.setShowTableEditor,
      setShowNewDocWizard: s.setShowNewDocWizard,
      closeTikzStudio: s.closeTikzStudio,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      setShowTexEnvModal: s.setShowTexEnvModal,
      setShowBibManager: s.setShowBibManager,
      setShowAlgorithmModal: s.setShowAlgorithmModal,
      closeMathEquationModal: s.closeMathEquationModal,
    })),
  );

  const {
    docPath,
    isReadonlyCorpus,
    docContentForCover,
    docContentForBib,
    entries,
    bibEntries,
    ephemeralBibTex,
    ephemeralVisualPages,
    ephemeralVisualSpecs,
    droppedImages,
    saveAsPath,
    setSaveAsPath,
  } = useDocumentStore(
    useShallow((s) => ({
      docPath: s.doc.path,
      isReadonlyCorpus: s.doc.isReadonlyCorpus,
      docContentForCover: showCoverPageStudio ? s.doc.content : "",
      docContentForBib: showBibManager ? s.doc.content : "",
      entries: s.entries,
      bibEntries: s.projectAssets.bibEntries,
      ephemeralBibTex: s.ephemeralBibTex,
      ephemeralVisualPages: s.ephemeralVisualPages,
      ephemeralVisualSpecs: s.ephemeralVisualSpecs,
      droppedImages: s.droppedImages,
      saveAsPath: s.saveAsPath,
      setSaveAsPath: s.setSaveAsPath,
    })),
  );

  const { activeThemeConfig, fontsCatalog } = useThemeStore(
    useShallow((s) => ({
      activeThemeConfig: s.activeThemeConfig,
      fontsCatalog: s.fontsCatalog,
    })),
  );

  const {
    texEnvInfo,
    localPackageIndex,
    customTexBinDir,
    allowShellEscape,
    installingPackage,
    installFeedback,
    setCustomTexBinDir,
    setAllowShellEscape,
  } = useCompilerStore(
    useShallow((s) => ({
      texEnvInfo: s.texEnvInfo,
      localPackageIndex: s.localPackageIndex,
      customTexBinDir: s.customTexBinDir,
      allowShellEscape: s.allowShellEscape,
      installingPackage: s.installingPackage,
      installFeedback: s.installFeedback,
      setCustomTexBinDir: s.setCustomTexBinDir,
      setAllowShellEscape: s.setAllowShellEscape,
    })),
  );

  const t = UI_TRANSLATIONS[uiLang];
  const folderImages = useMemo(
    () => entries.filter((e) => e.isImage),
    [entries],
  );

  return (
    <>
      {isDraggingFiles && <div className="wq-drop-banner">{t.dropBanner}</div>}

      {errorMsg && (
        <div className="wq-banner-error" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            onClick={() => setErrorMsg(null)}
            aria-label={t.close}
          >
            <IconClose size={13} />
            <span>{t.close}</span>
          </button>
        </div>
      )}

      {showSaveAs && (
        <form
          className="wq-saveas-bar"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setShowSaveAs(false);
            }
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (saveAsPath.trim()) {
              void onSaveToPath(saveAsPath.trim());
            }
          }}
        >
          <label htmlFor="saveas-input">{t.saveAsLabel}</label>
          <input
            id="saveas-input"
            type="text"
            dir="ltr"
            autoFocus
            value={saveAsPath}
            onChange={(e) => setSaveAsPath(e.target.value)}
            placeholder="/chemin/vers/mon-document.tex"
          />
          <button type="submit" className="wq-modal-btn is-sm is-primary">
            <IconSave size={13} />
            <span>{t.validate}</span>
          </button>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            onClick={() => setShowSaveAs(false)}
          >
            <IconClose size={13} />
            <span>{t.cancel}</span>
          </button>
        </form>
      )}

      {showImageTool && (
        <Suspense
          fallback={<ModalLoadingFallback label={t.imageModalTitle} />}
        >
          <LazyImageToolPanel
            projectTexPath={docPath || null}
            isReadonlyCorpus={isReadonlyCorpus}
            folderImages={folderImages}
            initialPaths={droppedImages}
            uiLang={uiLang}
            onInsertFigure={onInsertFigureFromTool}
            onClose={() => setShowImageTool(false)}
          />
        </Suspense>
      )}

      {showTableEditor && (
        <Suspense
          fallback={<ModalLoadingFallback label={t.tableModalTitle} />}
        >
          <LazyTableEditorPanel
            uiLang={uiLang}
            onInsertTable={onInsertTableFromEditor}
            onClose={() => setShowTableEditor(false)}
          />
        </Suspense>
      )}

      {showNewDocWizard && (
        <Suspense
          fallback={<ModalLoadingFallback label={t.btnNew} />}
        >
          <LazyNewDocumentWizardModal
            isOpen={showNewDocWizard}
            installedFonts={availableFonts}
            arabicFonts={fontsCatalog?.arabicFonts ?? []}
            uiLang={uiLang}
            onCreateProDocument={onCreateProDocument}
            onCreateMinimalBlank={onNewDocument}
            onClose={() => setShowNewDocWizard(false)}
          />
        </Suspense>
      )}

      {showTikzStudio && (
        <Suspense
          fallback={<ModalLoadingFallback label="Chargement de l'Atelier TikZ…" />}
        >
          <LazyTikzStudioModal
            isOpen={showTikzStudio}
            themePalette={activeThemeConfig?.palette}
            themeFontFamily={activeDocFont}
            availableFonts={availableFonts}
            targetTextWidthCm={
              activeThemeConfig
                ? (activeThemeConfig.paper === "letterpaper" ? 21.59 : 21.0) -
                  activeThemeConfig.marginsCm.left -
                  activeThemeConfig.marginsCm.right
                : 16.0
            }
            uiLang={uiLang}
            initialPayload={tikzEditTarget?.payload ?? null}
            initialHeadingLevel={tikzInitialHeadingLevel}
            initialHeadingFigure={tikzInitialHeadingFigure}
            initialTocTarget={tikzInitialTocTarget}
            initialTocFigure={tikzInitialTocFigure}
            customTikzHeadings={activeThemeConfig?.customTikzHeadings}
            customTikzTocHeader={activeThemeConfig?.toc?.customTikzHeader}
            customTikzTocLevels={activeThemeConfig?.toc?.customTikzLevels}
            onAssignTikzHeading={onAssignTikzHeading}
            onAssignTikzToc={onAssignTikzToc}
            tikzNumbering={activeThemeConfig?.tikzNumbering}
            onUpdateTikzNumbering={onUpdateTikzNumbering}
            onInsertTikzDiagram={onInsertTikzDiagram}
            onClose={closeTikzStudio}
          />
        </Suspense>
      )}

      {showCoverPageStudio && (
        <Suspense
          fallback={
            <ModalLoadingFallback label="Chargement de l'Atelier Page de Garde…" />
          }
        >
          <LazyCoverPageStudioModal
            isOpen={showCoverPageStudio}
            projectTexPath={docPath || null}
            currentTexContent={docContentForCover}
            isReadonlyCorpus={isReadonlyCorpus}
            folderImages={folderImages}
            installedFonts={availableFonts}
            arabicFonts={fontsCatalog?.arabicFonts ?? []}
            uiLang={uiLang}
            initialEphemeralPages={ephemeralVisualPages}
            initialEphemeralSpecs={ephemeralVisualSpecs}
            onOpenCoverTexInTab={onOpenCoverTexInTab}
            onOpenCoverCodeTab={onOpenCoverCodeTab}
            onApplyDocumentTex={onApplyCoverPageTex}
            onClose={() => setShowCoverPageStudio(false)}
          />
        </Suspense>
      )}

      {showTexEnvModal && (
        <Suspense
          fallback={<ModalLoadingFallback label={t.texEnvModalTitle} />}
        >
          <LazyTexEnvPanel
            uiLang={uiLang}
            envInfo={texEnvInfo}
            pkgIndex={localPackageIndex}
            customBinDir={customTexBinDir}
            isReadonlyCorpus={isReadonlyCorpus}
            allowShellEscape={isReadonlyCorpus ? false : allowShellEscape}
            installingPackage={installingPackage}
            installFeedback={installFeedback}
            onApplyCustomBinDir={(nextDir) => {
              saveCustomTexBinDir(nextDir);
              setCustomTexBinDir(nextDir);
              void onRefreshTexEnv(nextDir, docPath || null, true);
            }}
            onReindexPackages={() =>
              void onRefreshTexEnv(customTexBinDir, docPath || null, true)
            }
            onToggleShellEscape={(enabled) => {
              if (isReadonlyCorpus) return;
              setAllowShellEscape(enabled);
              saveProjectShellEscape(docPath || null, enabled);
            }}
            onInstallPackage={(pkgName) => void onInstallPackage(pkgName)}
            onClose={() => setShowTexEnvModal(false)}
          />
        </Suspense>
      )}

      {showBibManager && (
        <Suspense
          fallback={<ModalLoadingFallback label="Bibliographie (.bib)…" />}
        >
          <LazyBibManagerPanel
            uiLang={uiLang}
            initialBibEntries={bibEntries}
            initialRawBib={ephemeralBibTex ?? undefined}
            hasCitationsInDoc={/\\cite[a-z*]*\s*(?:\[[^\]]*\])?\s*\{/.test(
              docContentForBib,
            )}
            onSaveBibEntries={onSaveBibEntries}
            onInsertCitation={onInsertCitation}
            onClose={() => setShowBibManager(false)}
          />
        </Suspense>
      )}

      {showAlgorithmModal && (
        <Suspense fallback={<ModalLoadingFallback label={t.algoModalTitle} />}>
          <LazyAlgorithmBuilderModal
            uiLang={uiLang}
            onInsert={onInsertAlgorithm}
            onClose={() => setShowAlgorithmModal(false)}
          />
        </Suspense>
      )}

      {showMathEquationModal && (
        <Suspense
          fallback={<ModalLoadingFallback label={t.mathEqModalTitle} />}
        >
          <LazyMathEquationModal
            uiLang={uiLang}
            initialRawLatex={mathEquationEditTarget?.initialRawLatex}
            initialKind={mathEquationEditTarget?.initialKind}
            onInsert={(payload) => {
              if (mathEquationEditTarget?.commitLatex) {
                mathEquationEditTarget.commitLatex(payload.rawLatex, payload.kind);
              } else {
                onInsertEquation(payload);
              }
              closeMathEquationModal();
            }}
            onClose={closeMathEquationModal}
          />
        </Suspense>
      )}
    </>
  );
});
