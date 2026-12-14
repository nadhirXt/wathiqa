import type React from "react";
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

export interface AppSidebarProps {
  onRefreshDir: (targetDir?: string) => Promise<void>;
  onOpenFile: (filePath: string) => Promise<void>;
  onJumpToLine: (lineNumber: number, flashHighlight?: boolean) => void;
  onAppliedTheme: (payload: AppliedThemePayload) => void;
  onInsertLocalComponent: (latexBlock: string, requiredPackages: string[]) => void;
  onEnableChapters?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  onRefreshDir,
  onOpenFile,
  onJumpToLine,
  onAppliedTheme,
  onInsertLocalComponent,
  onEnableChapters,
}) => {
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const sidebarTab = useUiStore((s) => s.sidebarTab);
  const uiLang = useUiStore((s) => s.uiLang);
  const uiMode = useUiStore((s) => s.uiMode);
  const themeCardFocus = useUiStore((s) => s.themeCardFocus);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const setShowImageTool = useUiStore((s) => s.setShowImageTool);
  const setShowCoverPageStudio = useUiStore((s) => s.setShowCoverPageStudio);
  const openTikzStudio = useUiStore((s) => s.openTikzStudio);

  const doc = useDocumentStore((s) => s.doc);
  const docSessionId = useDocumentStore((s) => s.docSessionId);
  const outline = useDocumentStore((s) => s.outline);
  const cursorLine = useDocumentStore((s) => s.cursor.line);
  const currentDir = useDocumentStore((s) => s.currentDir);
  const entries = useDocumentStore((s) => s.entries);
  const setDroppedImages = useDocumentStore((s) => s.setDroppedImages);

  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const setActiveThemeConfig = useThemeStore((s) => s.setActiveThemeConfig);
  const setHoverPreviewFont = useThemeStore((s) => s.setHoverPreviewFont);
  const setEphemeralTheme = useThemeStore((s) => s.setEphemeralTheme);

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
          {t.sidebarTabFiles}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "outline"}
          className={`wq-sidebar-tab ${sidebarTab === "outline" ? "active" : ""}`}
          onClick={() => setSidebarTab("outline")}
        >
          <span>{t.sidebarTabOutline}</span>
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
          <span>{uiMode === "simple" ? t.btnDocumentStyle : t.sidebarTabTheme}</span>
          {activeThemeConfig && (
            <span className="wq-theme-dot" aria-hidden="true" />
          )}
        </button>
      </div>

      {sidebarTab === "files" ? (
        <>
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
                  className={`wq-file-item ${doc.path === item.path ? "active" : ""}`}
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
                  <span className="wq-item-kind">
                    {item.isDir ? t.dirTag : item.isImage ? t.imgTag : ".tex"}
                  </span>
                  <span className="wq-item-name" dir="ltr">
                    {item.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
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
          projectTexPath={doc.path || null}
          docSessionId={docSessionId}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          docContent={doc.content}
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
};
