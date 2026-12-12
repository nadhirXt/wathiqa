import type React from "react";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

export interface AppTopBarProps {
  onSave: () => Promise<void>;
  onCancelCompile: () => Promise<void>;
  onCompileFull: () => Promise<void>;
}

export const AppTopBar: React.FC<AppTopBarProps> = ({
  onSave,
  onCancelCompile,
  onCompileFull,
}) => {
  const fileName = useDocumentStore((s) => s.doc.fileName);
  const docPath = useDocumentStore((s) => s.doc.path);
  const isReadonlyCorpus = useDocumentStore((s) => s.doc.isReadonlyCorpus);
  const hasWathiqaDir = useDocumentStore((s) => s.doc.hasWathiqaDir);
  const isDirty = useDocumentStore((s) => s.isDirty);
  const setDroppedImages = useDocumentStore((s) => s.setDroppedImages);

  const isCompiling = useCompilerStore((s) => s.isCompiling);
  const allowShellEscape = useCompilerStore((s) => s.allowShellEscape);

  const uiLang = useUiStore((s) => s.uiLang);
  const uiMode = useUiStore((s) => s.uiMode);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const sidebarTab = useUiStore((s) => s.sidebarTab);
  const showCoverPageStudio = useUiStore((s) => s.showCoverPageStudio);
  const showTikzStudio = useUiStore((s) => s.showTikzStudio);
  const showCodeWindow = useUiStore((s) => s.showCodeWindow);
  const showPdfViewer = useUiStore((s) => s.showPdfViewer);

  const setUiMode = useUiStore((s) => s.setUiMode);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const setShowWelcomeScreen = useUiStore((s) => s.setShowWelcomeScreen);
  const setShowCommandPalette = useUiStore((s) => s.setShowCommandPalette);
  const setShowNewDocWizard = useUiStore((s) => s.setShowNewDocWizard);
  const setShowImageTool = useUiStore((s) => s.setShowImageTool);
  const setShowTableEditor = useUiStore((s) => s.setShowTableEditor);
  const setShowCoverPageStudio = useUiStore((s) => s.setShowCoverPageStudio);
  const openTikzStudio = useUiStore((s) => s.openTikzStudio);
  const setUiLang = useUiStore((s) => s.setUiLang);
  const setShowCodeWindow = useUiStore((s) => s.setShowCodeWindow);
  const setShowPdfViewer = useUiStore((s) => s.setShowPdfViewer);
  const setShowTexEnvModal = useUiStore((s) => s.setShowTexEnvModal);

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
    <header className="wq-topbar">
      <div className="wq-brand">
        <button
          type="button"
          className={`wq-btn ${!sidebarCollapsed ? "active" : ""}`}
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
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>
        <span className="wq-brand-mark" aria-hidden="true" />
        <strong>{t.brandName}</strong>
        <span className="wq-file-pill" dir="ltr">
          {fileName}
          {isDirty ? " •" : ""}
        </span>
        {isReadonlyCorpus && (
          <span className="wq-badge wq-badge-warn">{t.readonlyCorpusBadge}</span>
        )}
        {isPro && hasWathiqaDir && (
          <span className="wq-badge wq-badge-info">{t.wathiqaActiveBadge}</span>
        )}
      </div>

      <div className="wq-actions">
        <button
          type="button"
          className="wq-btn"
          onClick={() =>
            isPro ? setShowNewDocWizard(true) : setShowWelcomeScreen(true)
          }
        >
          {t.btnNew}
        </button>
        <button
          type="button"
          className="wq-btn wq-btn-subtle"
          onClick={() => void onSave()}
        >
          {isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave}
        </button>

        <span className="wq-topbar-divider" aria-hidden="true" />

        {isPro && (
          <>
            <button
              type="button"
              className="wq-btn"
              onClick={() => {
                setDroppedImages([]);
                setShowImageTool(true);
              }}
              title={t.btnImage}
            >
              {t.btnImage}
            </button>

            <button
              type="button"
              className="wq-btn"
              onClick={() => setShowTableEditor(true)}
              title={t.btnTable}
            >
              {t.btnTable}
            </button>

            <button
              type="button"
              className={`wq-btn ${showCoverPageStudio ? "active" : ""}`}
              onClick={() => setShowCoverPageStudio(true)}
              title={t.btnCoverPage}
            >
              {t.btnCoverPage}
            </button>

            <button
              type="button"
              className={`wq-btn ${showTikzStudio ? "active" : ""}`}
              onClick={() =>
                openTikzStudio({ headingLevel: null, editTarget: null })
              }
              title={t.btnTikz}
            >
              {t.btnTikz}
            </button>
          </>
        )}

        <button
          type="button"
          className={`wq-btn ${!sidebarCollapsed && sidebarTab === "theme" ? "active" : ""}`}
          aria-pressed={!sidebarCollapsed && sidebarTab === "theme"}
          onClick={toggleStylePanel}
          title={t.btnDocumentStyle}
        >
          {t.btnDocumentStyle}
        </button>

        <button
          type="button"
          className="wq-btn wq-cmd-trigger"
          onClick={() => setShowCommandPalette(true)}
          title={`${t.btnCommandPalette} (Ctrl+K)`}
          aria-label={t.btnCommandPalette}
        >
          <span>{t.btnCommandPalette}</span>
          <kbd className="wq-kbd">Ctrl+K</kbd>
        </button>

        <span className="wq-topbar-divider" aria-hidden="true" />

        <div
          className="wq-ui-mode-switch"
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
            className={`wq-mode-btn ${uiMode === "pro" ? "active" : ""}`}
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
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
          Code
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
          <span>{isCompiling ? t.compilingHeading : t.btnPreviewPdf}</span>
          <kbd className="wq-kbd">F7</kbd>
        </button>

        {isPro && (
          <button
            type="button"
            className={`wq-btn ${!isReadonlyCorpus && allowShellEscape ? "wq-btn-shell-warn" : ""}`}
            onClick={() => setShowTexEnvModal(true)}
            title={t.texEnvBtnTitle}
            aria-label="Paramètres TeX"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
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
};
