import type React from "react";
import { memo, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { EngineChoice } from "../compilerClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore, type WorkspaceViewMode } from "../stores/useUiStore.ts";
import {
  IconChevronDown,
  IconCode,
  IconCoverPage,
  IconFolder,
  IconImage,
  IconMoreHorizontal,
  IconPalette,
  IconPdf,
  IconPlus,
  IconSave,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSpellcheck,
  IconTable,
  IconTikz,
} from "./UiIcons.tsx";

export interface AppTopBarProps {
  onSave: () => Promise<void>;
  onOpenBrowse?: () => Promise<void>;
  onOpenImagePicker?: () => void;
  onCancelCompile: () => Promise<void>;
  onCompileFull: () => Promise<void>;
  onCleanAux: () => Promise<void>;
  onExportDocx: () => void;
  onSwitchWorkspaceView: (view: WorkspaceViewMode) => void;
}

export const AppTopBar: React.FC<AppTopBarProps> = memo(({
  onSave,
  onOpenBrowse,
  onOpenImagePicker,
  onCancelCompile,
  onCompileFull,
  onCleanAux,
  onExportDocx,
  onSwitchWorkspaceView,
}) => {
  const {
    fileName,
    docPath,
    isReadonlyCorpus,
    hasWathiqaDir,
    isDirty,
    setDroppedImages,
  } = useDocumentStore(
    useShallow((s) => ({
      fileName: s.doc.fileName,
      docPath: s.doc.path,
      isReadonlyCorpus: s.doc.isReadonlyCorpus,
      hasWathiqaDir: s.doc.hasWathiqaDir,
      isDirty: s.isDirty,
      setDroppedImages: s.setDroppedImages,
    })),
  );

  const { isCompiling, allowShellEscape, engineChoice, setEngineChoice } =
    useCompilerStore(
      useShallow((s) => ({
        isCompiling: s.isCompiling,
        allowShellEscape: s.allowShellEscape,
        engineChoice: s.engineChoice,
        setEngineChoice: s.setEngineChoice,
      })),
    );

  const {
    uiLang,
    uiMode,
    workspaceView,
    sidebarCollapsed,
    sidebarTab,
    showCoverPageStudio,
    showTikzStudio,
    showCodeWindow,
    showPdfViewer,
    showSpellcheck,
    setUiMode,
    setSidebarCollapsed,
    setSidebarTab,
    setShowWelcomeScreen,
    setShowCommandPalette,
    setShowNewDocWizard,
    setShowImageTool,
    setShowTableEditor,
    setShowCoverPageStudio,
    openTikzStudio,
    setUiLang,
    setShowCodeWindow,
    setShowPdfViewer,
    setShowSpellcheck,
    setShowHistoryModal,
    setShowCommentsPanel,
    setShowExportBundleModal,
    setShowGlossaryModal,
    setShowTexEnvModal,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      workspaceView: s.workspaceView,
      sidebarCollapsed: s.sidebarCollapsed,
      sidebarTab: s.sidebarTab,
      showCoverPageStudio: s.showCoverPageStudio,
      showTikzStudio: s.showTikzStudio,
      showCodeWindow: s.showCodeWindow,
      showPdfViewer: s.showPdfViewer,
      showSpellcheck: s.showSpellcheck,
      setUiMode: s.setUiMode,
      setSidebarCollapsed: s.setSidebarCollapsed,
      setSidebarTab: s.setSidebarTab,
      setShowWelcomeScreen: s.setShowWelcomeScreen,
      setShowCommandPalette: s.setShowCommandPalette,
      setShowNewDocWizard: s.setShowNewDocWizard,
      setShowImageTool: s.setShowImageTool,
      setShowTableEditor: s.setShowTableEditor,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      openTikzStudio: s.openTikzStudio,
      setUiLang: s.setUiLang,
      setShowCodeWindow: s.setShowCodeWindow,
      setShowPdfViewer: s.setShowPdfViewer,
      setShowSpellcheck: s.setShowSpellcheck,
      setShowHistoryModal: s.setShowHistoryModal,
      setShowCommentsPanel: s.setShowCommentsPanel,
      setShowExportBundleModal: s.setShowExportBundleModal,
      setShowGlossaryModal: s.setShowGlossaryModal,
      setShowTexEnvModal: s.setShowTexEnvModal,
    })),
  );

  const t = UI_TRANSLATIONS[uiLang];
  const isPro = uiMode === "pro";
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(ev.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [toolsMenuOpen]);

  useEffect(() => {
    if (!isPro) setToolsMenuOpen(false);
  }, [isPro]);

  const toggleStylePanel = () => {
    setShowWelcomeScreen(false);
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      setSidebarTab("theme");
    } else if (sidebarTab === "theme") {
      setSidebarCollapsed(true);
    } else {
      setSidebarTab("theme");
    }
  };

  return (
    <header className={`wq-topbar ${isPro ? "is-pro" : "is-simple"}`}>
      {/* Zone 1 : Marque, Sidebar & Identité du document */}
      <div className="wq-brand">
        <button
          type="button"
          className={`wq-btn wq-btn-icon ${!sidebarCollapsed ? "active" : ""}`}
          aria-pressed={!sidebarCollapsed}
          onClick={() => setSidebarCollapsed((v) => !v)}
          title={
            sidebarCollapsed
              ? "Afficher le panneau latéral (Style & Plan)"
              : "Replier le panneau latéral (Mode concentration)"
          }
          aria-label={
            sidebarCollapsed
              ? "Afficher le panneau latéral"
              : "Replier le panneau latéral"
          }
        >
          <IconSidebar size={16} />
        </button>

        <button
          type="button"
          className="wq-brand-home"
          onClick={() => setShowWelcomeScreen(true)}
          title={t.welcomeTitle}
        >
          <img src="/wathiqa-logo.svg" alt="" className="wq-brand-logo" aria-hidden="true" />
          <strong>{t.brandName}</strong>
        </button>

        <span className="wq-file-pill" dir="ltr" title={docPath || fileName}>
          <span className="wq-file-pill-name">{fileName}</span>
          {isDirty && <span className="wq-dirty-dot" aria-label="Modifié" />}
        </span>

        {isReadonlyCorpus && (
          <span className="wq-badge wq-badge-warn">{t.readonlyCorpusBadge}</span>
        )}
        {isPro && hasWathiqaDir && (
          <span className="wq-badge wq-badge-info">{t.wathiqaActiveBadge}</span>
        )}
      </div>

      {/* Zone 2 : Actions document, Studios (Pro) & Palette Ctrl+K */}
      <div className="wq-topbar-center">
        <div className="wq-topbar-group">
          <button
            type="button"
            className="wq-btn"
            onClick={() =>
              isPro ? setShowNewDocWizard(true) : setShowWelcomeScreen(true)
            }
            title={t.btnNew}
          >
            <IconPlus size={16} />
            <span className="wq-btn-label">{t.btnNew}</span>
          </button>
          {onOpenBrowse && (
            <button
              type="button"
              className="wq-btn wq-btn-subtle"
              onClick={() => void onOpenBrowse()}
              title={`${t.welcomeOpenTexBtn} (Ctrl+O)`}
            >
              <IconFolder size={16} />
              <span className="wq-btn-label">
                {uiLang === "ar" ? "فتح" : uiLang === "en" ? "Open" : "Ouvrir"}
              </span>
            </button>
          )}
          <button
            type="button"
            className={`wq-btn wq-btn-subtle ${isDirty ? "is-dirty" : ""}`}
            onClick={() => void onSave()}
            title={`${isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave} (Ctrl+S)`}
          >
            <IconSave size={16} />
            <span className="wq-btn-label">
              {isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave}
            </span>
          </button>
          <button
            type="button"
            className={`wq-btn wq-btn-icon wq-btn-subtle ${showSpellcheck ? "active" : ""}`}
            aria-pressed={showSpellcheck}
            onClick={() => setShowSpellcheck((v) => !v)}
            title={t.spellPanelTitle}
            aria-label={t.spellPanelTitle}
          >
            <IconSpellcheck size={16} />
          </button>
        </div>

        {isPro && (
          <div className="wq-studio-capsule" role="group" aria-label="Studios Wathiqa">
            <button
              type="button"
              className="wq-btn"
              onClick={() => {
                if (onOpenImagePicker) {
                  onOpenImagePicker();
                } else {
                  setDroppedImages([]);
                  setShowImageTool(true);
                }
              }}
              title={t.btnImage}
            >
              <IconImage size={16} />
              <span className="wq-btn-label-lg">{t.btnImage}</span>
            </button>

            <button
              type="button"
              className="wq-btn"
              onClick={() => setShowTableEditor(true)}
              title={t.btnTable}
            >
              <IconTable size={16} />
              <span className="wq-btn-label-lg">{t.btnTable}</span>
            </button>

            <button
              type="button"
              className={`wq-btn ${showCoverPageStudio ? "active" : ""}`}
              aria-pressed={showCoverPageStudio}
              onClick={() => setShowCoverPageStudio(true)}
              title={t.btnCoverPage}
            >
              <IconCoverPage size={16} />
              <span className="wq-btn-label-lg">{t.btnCoverPage}</span>
            </button>

            <button
              type="button"
              className={`wq-btn ${showTikzStudio ? "active" : ""}`}
              aria-pressed={showTikzStudio}
              onClick={() =>
                openTikzStudio({ headingLevel: null, editTarget: null })
              }
              title={t.btnTikz}
            >
              <IconTikz size={16} />
              <span className="wq-btn-label-lg">{t.btnTikz}</span>
            </button>
          </div>
        )}

        <div className="wq-topbar-group">
          <button
            type="button"
            className={`wq-btn ${!sidebarCollapsed && sidebarTab === "theme" ? "active" : ""}`}
            aria-pressed={!sidebarCollapsed && sidebarTab === "theme"}
            onClick={toggleStylePanel}
            title={t.btnDocumentStyle}
          >
            <IconPalette size={16} />
            <span className="wq-btn-label">{t.btnDocumentStyle}</span>
          </button>

          <button
            type="button"
            className="wq-btn wq-cmd-trigger"
            onClick={() => setShowCommandPalette(true)}
            title={`${t.btnCommandPalette} (Ctrl+K)`}
            aria-label={t.btnCommandPalette}
          >
            <IconSearch size={16} />
            <span className="wq-btn-label">{t.btnCommandPalette}</span>
            <kbd className="wq-kbd">Ctrl+K</kbd>
          </button>
        </div>
      </div>

      {/* Zone 3 : Mode Simple/Pro, Langue, Code & Aperçu PDF */}
      <div className="wq-actions">
        <div
          className={`wq-ui-mode-switch ${isPro ? "is-pro" : "is-simple"}`}
          role="group"
          aria-label={t.uiModeSwitchTitle}
          title={t.uiModeSwitchTitle}
        >
          <button
            type="button"
            className={`wq-mode-btn ${uiMode === "simple" ? "active" : ""}`}
            aria-pressed={uiMode === "simple"}
            onClick={() => setUiMode("simple")}
          >
            {t.uiModeSimple}
          </button>
          <button
            type="button"
            className={`wq-mode-btn is-pro-pill ${uiMode === "pro" ? "active" : ""}`}
            aria-pressed={uiMode === "pro"}
            onClick={() => setUiMode("pro")}
          >
            {t.uiModePro}
          </button>
        </div>

        <div
          className="wq-ui-lang-switch"
          role="group"
          aria-label="Langue interface FR / EN / AR"
        >
          <button
            type="button"
            className={`wq-mode-btn ${uiLang === "fr" ? "active" : ""}`}
            aria-pressed={uiLang === "fr"}
            onClick={() => setUiLang("fr")}
          >
            FR
          </button>
          <button
            type="button"
            className={`wq-mode-btn ${uiLang === "en" ? "active" : ""}`}
            aria-pressed={uiLang === "en"}
            onClick={() => setUiLang("en")}
          >
            EN
          </button>
          <button
            type="button"
            className={`wq-mode-btn ${uiLang === "ar" ? "active" : ""}`}
            aria-pressed={uiLang === "ar"}
            onClick={() => setUiLang("ar")}
          >
            عربي
          </button>
        </div>

        <span className="wq-topbar-divider" aria-hidden="true" />

        {isPro && (
          <>
            <div
              className="wq-view-switch"
              role="group"
              aria-label={t.viewSwitchAriaLabel}
            >
              <button
                type="button"
                className={`wq-mode-btn ${workspaceView === "visual-word" ? "active" : ""}`}
                aria-pressed={workspaceView === "visual-word"}
                onClick={() => {
                  setShowWelcomeScreen(false);
                  onSwitchWorkspaceView("visual-word");
                }}
              >
                {t.viewWordFull}
              </button>
              <button
                type="button"
                className={`wq-mode-btn ${workspaceView === "code-split" ? "active" : ""}`}
                aria-pressed={workspaceView === "code-split"}
                onClick={() => {
                  setShowWelcomeScreen(false);
                  onSwitchWorkspaceView("code-split");
                }}
              >
                {t.viewCodePdf}
              </button>
              <button
                type="button"
                className={`wq-mode-btn ${workspaceView === "pdf-full" ? "active" : ""}`}
                aria-pressed={workspaceView === "pdf-full"}
                onClick={() => {
                  setShowWelcomeScreen(false);
                  onSwitchWorkspaceView("pdf-full");
                }}
              >
                {t.viewPdfFull}
              </button>
            </div>
            <div className="wq-topbar-popover-wrap" ref={toolsMenuRef}>
              <button
                type="button"
                className={`wq-btn wq-btn-subtle ${toolsMenuOpen ? "active" : ""}`}
                aria-expanded={toolsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setToolsMenuOpen((v) => !v)}
                title={t.toolsMenuBtn}
              >
                <IconMoreHorizontal size={16} />
                <span className="wq-btn-label">{t.toolsMenuBtn}</span>
                <IconChevronDown size={14} />
              </button>
              {toolsMenuOpen && (
                <div className="wq-topbar-popover-menu" role="menu">
                  <div className="wq-topbar-popover-engine">
                    <span>{t.engineSelectorTitle}</span>
                    <select
                      className="wq-select wq-engine-select"
                      value={engineChoice}
                      aria-label={t.engineSelectorTitle}
                      onChange={(e) => setEngineChoice(e.target.value as EngineChoice)}
                    >
                      <option value="auto">Auto</option>
                      <option value="pdflatex">pdfLaTeX</option>
                      <option value="lualatex">LuaLaTeX</option>
                      <option value="xelatex">XeLaTeX</option>
                    </select>
                  </div>
                  <div className="wq-topbar-popover-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      void onCleanAux();
                    }}
                    title={t.cleanAuxModalTitle}
                  >
                    <span>{t.cleanAuxBtn}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowHistoryModal(true);
                    }}
                    title={t.historyModalTitle}
                  >
                    <span>{t.historyBtn}</span>
                    <kbd className="wq-kbd" dir="ltr">Ctrl+Shift+H</kbd>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowCommentsPanel((v) => !v);
                    }}
                    title={t.commentsPanelTitle}
                  >
                    <span>{t.commentsBtn}</span>
                    <kbd className="wq-kbd" dir="ltr">Ctrl+Shift+C</kbd>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowGlossaryModal(true);
                    }}
                    title={t.glossaryModalTitle}
                  >
                    <span>{t.glossaryBtn}</span>
                    <kbd className="wq-kbd" dir="ltr">Ctrl+Shift+G</kbd>
                  </button>
                  <div className="wq-topbar-popover-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowExportBundleModal(true);
                    }}
                    title={t.exportZipModalTitle}
                  >
                    <span>{t.exportZipBtn}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onExportDocx();
                    }}
                    title={t.exportDocxTitle}
                  >
                    <span>{t.exportDocxBtn}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        <button
          type="button"
          className={`wq-btn wq-btn-subtle ${showCodeWindow ? "active" : ""}`}
          aria-pressed={showCodeWindow}
          onClick={() => {
            setShowWelcomeScreen(false);
            setShowCodeWindow((v) => !v);
          }}
          title="</> Code LaTeX Expert (Ctrl+Shift+E)"
        >
          <IconCode size={16} />
          <span className="wq-btn-label">Code</span>
        </button>

        <button
          type="button"
          className={`wq-btn wq-btn-compile ${showPdfViewer || (isPro && workspaceView !== "visual-word") ? "active" : ""}`}
          onClick={() => {
            setShowWelcomeScreen(false);
            if (isPro && workspaceView !== "visual-word") {
              void onCompileFull();
              return;
            }
            const next = !showPdfViewer;
            setShowPdfViewer(next);
            if (next) {
              void onCompileFull();
            }
          }}
          title={`${t.compileAndViewF5} (F5 / F7)`}
        >
          <IconPdf size={16} />
          <span>{isCompiling ? t.compilingHeading : t.btnPreviewPdf}</span>
          <kbd className="wq-kbd">F5</kbd>
        </button>

        {isPro && (
          <button
            type="button"
            className={`wq-btn wq-btn-icon ${!isReadonlyCorpus && allowShellEscape ? "wq-btn-shell-warn" : ""}`}
            onClick={() => setShowTexEnvModal(true)}
            title={t.texEnvBtnTitle}
            aria-label={t.texEnvBtnTitle}
          >
            <IconSettings size={16} />
            {!isReadonlyCorpus && allowShellEscape ? " -shell-escape" : ""}
          </button>
        )}

        {isCompiling && (
          <button
            type="button"
            className="wq-btn wq-btn-danger"
            onClick={() => void onCancelCompile()}
          >
            {t.btnStop}
          </button>
        )}
      </div>
    </header>
  );
});
