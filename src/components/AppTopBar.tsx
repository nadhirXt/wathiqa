import type React from "react";
import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  IconCode,
  IconCoverPage,
  IconImage,
  IconPalette,
  IconPdf,
  IconPlus,
  IconSave,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconTable,
  IconTikz,
} from "./UiIcons.tsx";

export interface AppTopBarProps {
  onSave: () => Promise<void>;
  onCancelCompile: () => Promise<void>;
  onCompileFull: () => Promise<void>;
}

export const AppTopBar: React.FC<AppTopBarProps> = memo(({
  onSave,
  onCancelCompile,
  onCompileFull,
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

  const { isCompiling, allowShellEscape } = useCompilerStore(
    useShallow((s) => ({
      isCompiling: s.isCompiling,
      allowShellEscape: s.allowShellEscape,
    })),
  );

  const {
    uiLang,
    uiMode,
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
    setShowTexEnvModal,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      uiMode: s.uiMode,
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
      setShowTexEnvModal: s.setShowTexEnvModal,
    })),
  );

  const t = UI_TRANSLATIONS[uiLang];
  const isPro = uiMode === "pro";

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
          <span className="wq-brand-mark" aria-hidden="true" />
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
            <IconPlus size={15} />
            <span className="wq-btn-label">{t.btnNew}</span>
          </button>
          <button
            type="button"
            className={`wq-btn wq-btn-subtle ${isDirty ? "is-dirty" : ""}`}
            onClick={() => void onSave()}
            title={`${isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave} (Ctrl+S)`}
          >
            <IconSave size={15} />
            <span className="wq-btn-label">
              {isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave}
            </span>
          </button>
          <button
            type="button"
            className={`wq-btn wq-btn-subtle ${showSpellcheck ? "active" : ""}`}
            aria-pressed={showSpellcheck}
            onClick={() => setShowSpellcheck((v) => !v)}
            title={t.spellPanelTitle}
          >
            <span aria-hidden="true">ABC✓</span>
          </button>
        </div>

        {isPro && (
          <div className="wq-studio-capsule" role="group" aria-label="Studios Wathiqa">
            <button
              type="button"
              className="wq-btn"
              onClick={() => {
                setDroppedImages([]);
                setShowImageTool(true);
              }}
              title={t.btnImage}
            >
              <IconImage size={15} />
              <span className="wq-btn-label-lg">{t.btnImage}</span>
            </button>

            <button
              type="button"
              className="wq-btn"
              onClick={() => setShowTableEditor(true)}
              title={t.btnTable}
            >
              <IconTable size={15} />
              <span className="wq-btn-label-lg">{t.btnTable}</span>
            </button>

            <button
              type="button"
              className={`wq-btn ${showCoverPageStudio ? "active" : ""}`}
              aria-pressed={showCoverPageStudio}
              onClick={() => setShowCoverPageStudio(true)}
              title={t.btnCoverPage}
            >
              <IconCoverPage size={15} />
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
              <IconTikz size={15} />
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
            <IconPalette size={15} />
            <span className="wq-btn-label">{t.btnDocumentStyle}</span>
          </button>

          <button
            type="button"
            className="wq-btn wq-cmd-trigger"
            onClick={() => setShowCommandPalette(true)}
            title={`${t.btnCommandPalette} (Ctrl+K)`}
            aria-label={t.btnCommandPalette}
          >
            <IconSearch size={14} />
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
          <IconCode size={15} />
          <span className="wq-btn-label">Code</span>
        </button>

        <button
          type="button"
          className={`wq-btn wq-btn-compile ${showPdfViewer ? "active" : ""}`}
          onClick={() => {
            setShowWelcomeScreen(false);
            const next = !showPdfViewer;
            setShowPdfViewer(next);
            if (next) {
              void onCompileFull();
            }
          }}
          title={`${t.btnPreviewPdf} (F7)`}
        >
          <IconPdf size={15} />
          <span>{isCompiling ? t.compilingHeading : t.btnPreviewPdf}</span>
          <kbd className="wq-kbd">F7</kbd>
        </button>

        {isPro && (
          <button
            type="button"
            className={`wq-btn wq-btn-icon ${!isReadonlyCorpus && allowShellEscape ? "wq-btn-shell-warn" : ""}`}
            onClick={() => setShowTexEnvModal(true)}
            title={t.texEnvBtnTitle}
            aria-label="Paramètres TeX"
          >
            <IconSettings size={15} />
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
