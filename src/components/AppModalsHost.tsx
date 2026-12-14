import React, { lazy, Suspense, useMemo } from "react";
import type {
  TikzHeadingLevel,
  TikzNumberingDecorationConfig,
  VisualPageSpec,
  WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { ImageToolPanel } from "../panels/ImageToolPanel.tsx";
import {
  type CreatedProDocumentPayload,
  NewDocumentWizardModal,
} from "../panels/NewDocumentWizardModal.tsx";
import { TableEditorPanel } from "../panels/TableEditorPanel.tsx";
import { TexEnvPanel } from "../panels/TexEnvPanel.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  saveCustomTexBinDir,
  saveProjectShellEscape,
} from "../texEnvClient.ts";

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
}

export const AppModalsHost: React.FC<AppModalsHostProps> = ({
  availableFonts,
  activeDocFont,
  onSaveToPath,
  onInsertFigureFromTool,
  onInsertTableFromEditor,
  onCreateProDocument,
  onNewDocument,
  onAssignTikzHeading,
  onUpdateTikzNumbering,
  onInsertTikzDiagram,
  onApplyCoverPageTex,
  onRefreshTexEnv,
  onInstallPackage,
}) => {
  const doc = useDocumentStore((s) => s.doc);
  const entries = useDocumentStore((s) => s.entries);
  const droppedImages = useDocumentStore((s) => s.droppedImages);
  const saveAsPath = useDocumentStore((s) => s.saveAsPath);
  const setSaveAsPath = useDocumentStore((s) => s.setSaveAsPath);

  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const fontsCatalog = useThemeStore((s) => s.fontsCatalog);

  const texEnvInfo = useCompilerStore((s) => s.texEnvInfo);
  const localPackageIndex = useCompilerStore((s) => s.localPackageIndex);
  const customTexBinDir = useCompilerStore((s) => s.customTexBinDir);
  const allowShellEscape = useCompilerStore((s) => s.allowShellEscape);
  const installingPackage = useCompilerStore((s) => s.installingPackage);
  const installFeedback = useCompilerStore((s) => s.installFeedback);
  const setCustomTexBinDir = useCompilerStore((s) => s.setCustomTexBinDir);
  const setAllowShellEscape = useCompilerStore((s) => s.setAllowShellEscape);

  const uiLang = useUiStore((s) => s.uiLang);
  const isDraggingFiles = useUiStore((s) => s.isDraggingFiles);
  const errorMsg = useUiStore((s) => s.errorMsg);
  const showSaveAs = useUiStore((s) => s.showSaveAs);
  const showImageTool = useUiStore((s) => s.showImageTool);
  const showTableEditor = useUiStore((s) => s.showTableEditor);
  const showNewDocWizard = useUiStore((s) => s.showNewDocWizard);
  const showTikzStudio = useUiStore((s) => s.showTikzStudio);
  const showCoverPageStudio = useUiStore((s) => s.showCoverPageStudio);
  const showTexEnvModal = useUiStore((s) => s.showTexEnvModal);
  const tikzInitialHeadingLevel = useUiStore((s) => s.tikzInitialHeadingLevel);
  const tikzInitialHeadingFigure = useUiStore(
    (s) => s.tikzInitialHeadingFigure,
  );
  const tikzEditTarget = useUiStore((s) => s.tikzEditTarget);

  const setErrorMsg = useUiStore((s) => s.setErrorMsg);
  const setShowSaveAs = useUiStore((s) => s.setShowSaveAs);
  const setShowImageTool = useUiStore((s) => s.setShowImageTool);
  const setShowTableEditor = useUiStore((s) => s.setShowTableEditor);
  const setShowNewDocWizard = useUiStore((s) => s.setShowNewDocWizard);
  const closeTikzStudio = useUiStore((s) => s.closeTikzStudio);
  const setShowCoverPageStudio = useUiStore((s) => s.setShowCoverPageStudio);
  const setShowTexEnvModal = useUiStore((s) => s.setShowTexEnvModal);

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
            className="wq-btn-inline"
            onClick={() => setErrorMsg(null)}
          >
            {t.close}
          </button>
        </div>
      )}

      {showSaveAs && (
        <form
          className="wq-saveas-bar"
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
            value={saveAsPath}
            onChange={(e) => setSaveAsPath(e.target.value)}
            placeholder="/chemin/vers/mon-document.tex"
          />
          <button type="submit" className="wq-btn wq-btn-primary">
            {t.validate}
          </button>
          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowSaveAs(false)}
          >
            {t.cancel}
          </button>
        </form>
      )}

      {showImageTool && (
        <ImageToolPanel
          projectTexPath={doc.path || null}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          folderImages={folderImages}
          initialPaths={droppedImages}
          uiLang={uiLang}
          onInsertFigure={onInsertFigureFromTool}
          onClose={() => setShowImageTool(false)}
        />
      )}

      {showTableEditor && (
        <TableEditorPanel
          uiLang={uiLang}
          onInsertTable={onInsertTableFromEditor}
          onClose={() => setShowTableEditor(false)}
        />
      )}

      {showNewDocWizard && (
        <NewDocumentWizardModal
          isOpen={showNewDocWizard}
          installedFonts={availableFonts}
          arabicFonts={fontsCatalog?.arabicFonts ?? []}
          uiLang={uiLang}
          onCreateProDocument={onCreateProDocument}
          onCreateMinimalBlank={onNewDocument}
          onClose={() => setShowNewDocWizard(false)}
        />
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
            customTikzHeadings={activeThemeConfig?.customTikzHeadings}
            onAssignTikzHeading={onAssignTikzHeading}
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
            projectTexPath={doc.path || null}
            currentTexContent={doc.content}
            isReadonlyCorpus={doc.isReadonlyCorpus}
            folderImages={folderImages}
            installedFonts={availableFonts}
            arabicFonts={fontsCatalog?.arabicFonts ?? []}
            uiLang={uiLang}
            onApplyDocumentTex={onApplyCoverPageTex}
            onClose={() => setShowCoverPageStudio(false)}
          />
        </Suspense>
      )}

      {showTexEnvModal && (
        <TexEnvPanel
          uiLang={uiLang}
          envInfo={texEnvInfo}
          pkgIndex={localPackageIndex}
          customBinDir={customTexBinDir}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          allowShellEscape={doc.isReadonlyCorpus ? false : allowShellEscape}
          installingPackage={installingPackage}
          installFeedback={installFeedback}
          onApplyCustomBinDir={(nextDir) => {
            saveCustomTexBinDir(nextDir);
            setCustomTexBinDir(nextDir);
            void onRefreshTexEnv(nextDir, doc.path || null, true);
          }}
          onReindexPackages={() =>
            void onRefreshTexEnv(customTexBinDir, doc.path || null, true)
          }
          onToggleShellEscape={(enabled) => {
            if (doc.isReadonlyCorpus) return;
            setAllowShellEscape(enabled);
            saveProjectShellEscape(doc.path || null, enabled);
          }}
          onInstallPackage={(pkgName) => void onInstallPackage(pkgName)}
          onClose={() => setShowTexEnvModal(false)}
        />
      )}
    </>
  );
};
