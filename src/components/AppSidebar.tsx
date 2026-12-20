import type React from "react";
import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { parentDirectoryOf } from "../fsClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { LatexOutlinePanel } from "../panels/LatexOutlinePanel.tsx";
import {
  type AppliedThemePayload,
  ThemeStudioPanel,
} from "../panels/ThemeStudioPanel.tsx";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  IconFileText,
  IconFolder,
  IconImage,
  IconOutline,
  IconPalette,
} from "./UiIcons.tsx";

export interface AppSidebarProps {
  onRefreshDir: (targetDir?: string) => Promise<void>;
  onOpenFile: (filePath: string) => Promise<void>;
  onJumpToLine: (lineNumber: number, flashHighlight?: boolean) => void;
  onAppliedTheme: (payload: AppliedThemePayload) => void;
  onInsertLocalComponent: (latexBlock: string, requiredPackages: string[]) => void;
  onEnableChapters?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = memo(({
  onRefreshDir,
  onOpenFile,
  onJumpToLine,
  onAppliedTheme,
  onInsertLocalComponent,
  onEnableChapters,
}) => {
  const {
    sidebarCollapsed,
    sidebarTab,
    uiLang,
    uiMode,
    themeCardFocus,
    setSidebarTab,
    setShowImageTool,
    setShowCoverPageStudio,
    openTikzStudio,
  } = useUiStore(
    useShallow((s) => ({
      sidebarCollapsed: s.sidebarCollapsed,
      sidebarTab: s.sidebarTab,
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      themeCardFocus: s.themeCardFocus,
      setSidebarTab: s.setSidebarTab,
      setShowImageTool: s.setShowImageTool,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      openTikzStudio: s.openTikzStudio,
    })),
  );

  const isOutlineVisible = !sidebarCollapsed && sidebarTab === "outline";
  const isThemeVisible = !sidebarCollapsed && sidebarTab === "theme";

  const {
    docPath,
    isReadonlyCorpus,
    docContentForTheme,
    docSessionId,
    outline,
    cursorLine,
    currentDir,
    entries,
    setDroppedImages,
  } = useDocumentStore(
    useShallow((s) => ({
      docPath: s.doc.path,
      isReadonlyCorpus: s.doc.isReadonlyCorpus,
      docContentForTheme: isThemeVisible ? s.doc.content : "",
      docSessionId: s.docSessionId,
      outline: s.outline,
      cursorLine: isOutlineVisible ? s.cursor.line : 1,
      currentDir: s.currentDir,
      entries: s.entries,
      setDroppedImages: s.setDroppedImages,
    })),
  );

  const {
    activeThemeConfig,
    setActiveThemeConfig,
    setHoverPreviewFont,
    setEphemeralTheme,
  } = useThemeStore(
    useShallow((s) => ({
      activeThemeConfig: s.activeThemeConfig,
      setActiveThemeConfig: s.setActiveThemeConfig,
      setHoverPreviewFont: s.setHoverPreviewFont,
      setEphemeralTheme: s.setEphemeralTheme,
    })),
  );

  if (sidebarCollapsed) {
    return null;
  }

  const t = UI_TRANSLATIONS[uiLang];

  return (
    <aside className="wq-sidebar" aria-label={t.sidebarTitle}>
      <div className="wq-sidebar-tabs" role="tablist" aria-label={t.sidebarTitle}>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "files"}
          className={`wq-sidebar-tab ${sidebarTab === "files" ? "active" : ""}`}
          onClick={() => setSidebarTab("files")}
        >
          <IconFolder size={16} />
          <span className="wq-sidebar-tab-label">{t.sidebarTabFiles}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "outline"}
          className={`wq-sidebar-tab ${sidebarTab === "outline" ? "active" : ""}`}
          onClick={() => setSidebarTab("outline")}
        >
          <IconOutline size={16} />
          <span className="wq-sidebar-tab-label">{t.sidebarTabOutline}</span>
          {outline.headings.length > 0 && (
            <span className="wq-tab-count">{outline.headings.length}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "theme"}
          className={`wq-sidebar-tab ${sidebarTab === "theme" ? "active" : ""}`}
          onClick={() => setSidebarTab("theme")}
        >
          <IconPalette size={16} />
          <span className="wq-sidebar-tab-label">
            {uiMode === "simple" ? t.sidebarTabStyleShort : t.sidebarTabTheme}
          </span>
          {activeThemeConfig && (
            <span className="wq-theme-dot" aria-hidden="true" />
          )}
        </button>
      </div>

      {sidebarTab === "files" ? (
        <div className="wq-sidebar-files-pane">
          <div className="wq-sidebar-header">
            <span className="wq-sidebar-title">{t.sidebarTitle}</span>
            {currentDir && (
              <button
                type="button"
                className="wq-btn-inline"
                onClick={() => void onRefreshDir(parentDirectoryOf(currentDir))}
              >
                {t.parentDir}
              </button>
            )}
          </div>
          <div className="wq-current-dir" dir="ltr" title={currentDir}>
            {currentDir || t.browserFallbackDir}
          </div>
          <ul className="wq-file-list">
            {entries.map((item) => (
              <li key={item.path}>
                <button
                  type="button"
                  className={`wq-file-item ${docPath === item.path ? "active" : ""}`}
                  onClick={() => {
                    if (item.isDir) {
                      void onRefreshDir(item.path);
                    } else if (item.isImage) {
                      setDroppedImages([item.path]);
                      setShowImageTool(true);
                    } else {
                      void onOpenFile(item.path);
                    }
                  }}
                >
                  <span
                    className={`wq-item-icon ${item.isDir ? "is-dir" : item.isImage ? "is-img" : "is-tex"}`}
                    aria-hidden="true"
                  >
                    {item.isDir ? (
                      <IconFolder size={15} />
                    ) : item.isImage ? (
                      <IconImage size={15} />
                    ) : (
                      <IconFileText size={15} />
                    )}
                  </span>
                  <span className="wq-item-name" dir="ltr">
                    {item.name}
                  </span>
                  <span className="wq-item-kind">
                    {item.isDir ? t.dirTag : item.isImage ? t.imgTag : ".tex"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : sidebarTab === "outline" ? (
        <LatexOutlinePanel
          outline={outline}
          activeLine={cursorLine}
          uiLang={uiLang}
          onJumpToLine={(ln) => onJumpToLine(ln, true)}
        />
      ) : (
        <ThemeStudioPanel
          layout="docked"
          projectTexPath={docPath || null}
          docSessionId={docSessionId}
          isReadonlyCorpus={isReadonlyCorpus}
          docContent={docContentForTheme}
          uiLang={uiLang}
          uiMode={uiMode}
          focusedCard={themeCardFocus}
          onOpenCoverPageStudio={() => setShowCoverPageStudio(true)}
          onEnableChapters={onEnableChapters}
          onOpenTikzForLevel={(level, seedFigure) =>
            openTikzStudio({
              headingLevel: level,
              headingFigure: seedFigure,
              editTarget: null,
            })
          }
          onOpenTikzForToc={(target, seedFigure) =>
            openTikzStudio({
              tocTarget: target,
              tocFigure: seedFigure,
              editTarget: null,
            })
          }
          initialConfig={activeThemeConfig}
          onPreviewConfigChange={setActiveThemeConfig}
          onHoverPreviewFont={setHoverPreviewFont}
          onAppliedTheme={onAppliedTheme}
          onResetThemePreview={(restoredConfig) => {
            setEphemeralTheme(null);
            setActiveThemeConfig(restoredConfig);
          }}
          onOpenRawThemeFile={(themeTexPath) => {
            setSidebarTab("files");
            void onOpenFile(themeTexPath);
          }}
          onInsertLocalComponent={onInsertLocalComponent}
        />
      )}
    </aside>
  );
});
