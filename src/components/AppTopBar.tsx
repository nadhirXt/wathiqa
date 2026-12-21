import type React from "react";
import { memo, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { EngineChoice } from "../compilerClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore, type WorkspaceViewMode } from "../stores/useUiStore.ts";
import {
  IconCode,
  IconFolder,
  IconMoreHorizontal,
  IconPalette,
  IconPdf,
  IconPlus,
  IconSave,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSpellcheck,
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
    isDirty,
  } = useDocumentStore(
    useShallow((s) => ({
      fileName: s.doc.fileName,
      docPath: s.doc.path,
      isReadonlyCorpus: s.doc.isReadonlyCorpus,
      isDirty: s.isDirty,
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
    showCodeWindow,
    showPdfViewer,
    showSpellcheck,
    setUiMode,
    setSidebarCollapsed,
    setSidebarTab,
    setShowWelcomeScreen,
    setShowCommandPalette,
    setShowNewDocWizard,
    setShowSaveAs,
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
      showCodeWindow: s.showCodeWindow,
      showPdfViewer: s.showPdfViewer,
      showSpellcheck: s.showSpellcheck,
      setUiMode: s.setUiMode,
      setSidebarCollapsed: s.setSidebarCollapsed,
      setSidebarTab: s.setSidebarTab,
      setShowWelcomeScreen: s.setShowWelcomeScreen,
      setShowCommandPalette: s.setShowCommandPalette,
      setShowNewDocWizard: s.setShowNewDocWizard,
      setShowSaveAs: s.setShowSaveAs,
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
  const shellEscapeActive = !isReadonlyCorpus && allowShellEscape;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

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

  const sectionDocument =
    uiLang === "ar" ? "المستند" : uiLang === "en" ? "Document" : "Document";
  const sectionWorkspace =
    uiLang === "ar" ? "مساحة العمل" : uiLang === "en" ? "Workspace" : "Espace";
  const sectionLanguage =
    uiLang === "ar" ? "اللغة" : uiLang === "en" ? "Language" : "Langue";
  const sectionTools =
    uiLang === "ar" ? "أدوات TeX" : uiLang === "en" ? "TeX & Tools" : "TeX & Outils";
  const openLabel =
    uiLang === "ar" ? "فتح…" : uiLang === "en" ? "Open…" : "Ouvrir…";

  return (
    <header className={`wq-topbar ${isPro ? "is-pro" : "is-simple"}`}>
      {/* Left cluster: Sidebar, Brand, File + Save */}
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
          <img
            src="/wathiqa-logo.svg"
            alt=""
            className="wq-brand-logo"
            aria-hidden="true"
          />
          <strong className="wq-brand-name">{t.brandName}</strong>
        </button>

        <span className="wq-file-pill" dir="ltr" title={docPath || fileName}>
          <span className="wq-file-pill-name">{fileName}</span>
          {isDirty && <span className="wq-dirty-dot" aria-label="Modifié" />}
        </span>

        {isReadonlyCorpus && (
          <span className="wq-badge wq-badge-warn">{t.readonlyCorpusBadge}</span>
        )}

        <button
          type="button"
          className={`wq-btn wq-btn-icon wq-btn-subtle ${isDirty ? "is-dirty" : ""}`}
          onClick={() => void onSave()}
          title={`${isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave} (Ctrl+S)`}
          aria-label={isReadonlyCorpus || !docPath ? t.btnSaveAs : t.btnSave}
        >
          <IconSave size={15} />
        </button>
      </div>

      {/* Right cluster: Simple/Pro, Code, PDF, Menu ⋯ */}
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

        <button
          type="button"
          className={`wq-btn wq-btn-subtle ${showCodeWindow ? "active" : ""}`}
          aria-pressed={showCodeWindow}
          onClick={() => {
            setShowWelcomeScreen(false);
            setShowCodeWindow((v) => !v);
          }}
          title="</> Code LaTeX (Ctrl+Shift+E)"
        >
          <IconCode size={15} />
          <span className="wq-topbar-code-label">Code</span>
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
          <IconPdf size={15} />
          <span>{isCompiling ? t.compilingHeading : "PDF"}</span>
        </button>

        {isCompiling && (
          <button
            type="button"
            className="wq-btn wq-btn-danger"
            onClick={() => void onCancelCompile()}
          >
            {t.btnStop}
          </button>
        )}

        <div className="wq-topbar-popover-wrap" ref={menuRef}>
          <button
            type="button"
            className={`wq-btn wq-btn-icon wq-btn-subtle wq-menu-trigger ${menuOpen ? "active" : ""}`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={t.toolsMenuBtn}
            title={
              shellEscapeActive
                ? `${t.toolsMenuBtn} (-shell-escape ON)`
                : t.toolsMenuBtn
            }
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconMoreHorizontal size={16} />
            {shellEscapeActive && (
              <span className="wq-shell-dot" aria-hidden="true" />
            )}
          </button>

          {menuOpen && (
            <div className="wq-topbar-popover-menu" role="menu">
              <div className="wq-topbar-popover-section-title">
                {sectionDocument}
              </div>
              <button
                type="button"
                role="menuitem"
                className="wq-topbar-popover-item"
                onClick={() => {
                  setMenuOpen(false);
                  if (isPro) setShowNewDocWizard(true);
                  else setShowWelcomeScreen(true);
                }}
              >
                <span className="wq-topbar-popover-lbl">
                  <IconPlus size={14} />
                  <span>{t.btnNew}</span>
                </span>
              </button>
              {onOpenBrowse && (
                <button
                  type="button"
                  role="menuitem"
                  className="wq-topbar-popover-item"
                  onClick={() => {
                    setMenuOpen(false);
                    void onOpenBrowse();
                  }}
                >
                  <span className="wq-topbar-popover-lbl">
                    <IconFolder size={14} />
                    <span>{openLabel}</span>
                  </span>
                  <kbd className="wq-kbd" dir="ltr">Ctrl+O</kbd>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="wq-topbar-popover-item"
                onClick={() => {
                  setMenuOpen(false);
                  setShowSaveAs(true);
                }}
              >
                <span className="wq-topbar-popover-lbl">
                  <IconSave size={14} />
                  <span>{t.btnSaveAs}</span>
                </span>
              </button>

              <div className="wq-topbar-popover-sep" role="separator" />
              <div className="wq-topbar-popover-section-title">
                {sectionWorkspace}
              </div>
              <button
                type="button"
                role="menuitem"
                className="wq-topbar-popover-item"
                onClick={() => {
                  setMenuOpen(false);
                  toggleStylePanel();
                }}
              >
                <span className="wq-topbar-popover-lbl">
                  <IconPalette size={14} />
                  <span>{t.btnDocumentStyle}</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wq-topbar-popover-item"
                onClick={() => {
                  setMenuOpen(false);
                  setShowCommandPalette(true);
                }}
              >
                <span className="wq-topbar-popover-lbl">
                  <IconSearch size={14} />
                  <span>{t.btnCommandPalette}</span>
                </span>
                <kbd className="wq-kbd" dir="ltr">Ctrl+K</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wq-topbar-popover-item"
                onClick={() => {
                  setMenuOpen(false);
                  setShowSpellcheck((v) => !v);
                }}
              >
                <span className="wq-topbar-popover-lbl">
                  <IconSpellcheck size={14} />
                  <span>{t.spellPanelTitle}</span>
                </span>
                {showSpellcheck && <span className="wq-menu-check">✓</span>}
              </button>

              {isPro && (
                <div className="wq-topbar-popover-row">
                  <div
                    className="wq-view-switch wq-view-switch-menu"
                    role="group"
                    aria-label={t.viewSwitchAriaLabel}
                  >
                    <button
                      type="button"
                      className={`wq-mode-btn ${workspaceView === "visual-word" ? "active" : ""}`}
                      aria-pressed={workspaceView === "visual-word"}
                      onClick={() => {
                        setMenuOpen(false);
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
                        setMenuOpen(false);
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
                        setMenuOpen(false);
                        setShowWelcomeScreen(false);
                        onSwitchWorkspaceView("pdf-full");
                      }}
                    >
                      {t.viewPdfFull}
                    </button>
                  </div>
                </div>
              )}

              <div className="wq-topbar-popover-sep" role="separator" />
              <div className="wq-topbar-popover-section-title">
                {sectionLanguage}
              </div>
              <div className="wq-topbar-popover-row">
                <div
                  className="wq-ui-lang-switch wq-ui-lang-switch-menu"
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
              </div>

              {isPro && (
                <>
                  <div className="wq-topbar-popover-sep" role="separator" />
                  <div className="wq-topbar-popover-section-title">
                    {sectionTools}
                  </div>
                  <div className="wq-topbar-popover-engine">
                    <span>{t.engineSelectorTitle}</span>
                    <select
                      className="wq-select wq-engine-select"
                      value={engineChoice}
                      aria-label={t.engineSelectorTitle}
                      onChange={(e) =>
                        setEngineChoice(e.target.value as EngineChoice)
                      }
                    >
                      <option value="auto">Auto</option>
                      <option value="pdflatex">pdfLaTeX</option>
                      <option value="lualatex">LuaLaTeX</option>
                      <option value="xelatex">XeLaTeX</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowTexEnvModal(true);
                    }}
                  >
                    <span className="wq-topbar-popover-lbl">
                      <IconSettings size={14} />
                      <span>{t.texEnvBtnTitle}</span>
                    </span>
                    {shellEscapeActive && (
                      <span className="wq-shell-pill">-shell-escape</span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void onCleanAux();
                    }}
                  >
                    <span>{t.cleanAuxBtn}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowHistoryModal(true);
                    }}
                  >
                    <span>{t.historyBtn}</span>
                    <kbd className="wq-kbd" dir="ltr">Ctrl+Shift+H</kbd>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowCommentsPanel((v) => !v);
                    }}
                  >
                    <span>{t.commentsBtn}</span>
                    <kbd className="wq-kbd" dir="ltr">Ctrl+Shift+C</kbd>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowGlossaryModal(true);
                    }}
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
                      setMenuOpen(false);
                      setShowExportBundleModal(true);
                    }}
                  >
                    <span>{t.exportZipBtn}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-topbar-popover-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportDocx();
                    }}
                  >
                    <span>{t.exportDocxBtn}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
});
