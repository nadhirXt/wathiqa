import type React from "react";
import { memo, useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  basenameOf,
  resolveTexRoot,
  sameFsPath,
} from "../editor/project/texRootResolver.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import {
  DEFAULT_DOCUMENT_TEMPLATE,
  type OpenTabState,
  useDocumentStore,
} from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import { IconClose, IconPin, IconPlus } from "./UiIcons.tsx";

export interface AppTabsBarProps {
  onSwitchTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onSaveAndCloseTab: (tabId: string) => Promise<void>;
  onNewTab: () => void;
  onOpenFile: (filePath: string) => Promise<void>;
  onTogglePinMaster: (tabPath: string | null) => void;
}

function isUntouchedBlankTab(tab: OpenTabState): boolean {
  return (
    tab.doc.path === "" &&
    tab.doc.content === DEFAULT_DOCUMENT_TEMPLATE &&
    tab.savedContent === DEFAULT_DOCUMENT_TEMPLATE
  );
}

interface ContextMenuState {
  tabId: string;
  x: number;
  y: number;
}

export const AppTabsBar: React.FC<AppTabsBarProps> = memo(
  ({
    onSwitchTab,
    onCloseTab,
    onSaveAndCloseTab,
    onNewTab,
    onOpenFile,
    onTogglePinMaster,
  }) => {
    const { openTabs, activeTabId, pinnedRootPath } = useDocumentStore(
      useShallow((s) => ({
        openTabs: s.openTabs,
        activeTabId: s.activeTabId,
        pinnedRootPath: s.pinnedRootPath,
      })),
    );
    const uiLang = useUiStore((s) => s.uiLang);
    const t = UI_TRANSLATIONS[uiLang];

    const [confirmCloseTabId, setConfirmCloseTabId] = useState<string | null>(
      null,
    );
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(
      null,
    );

    const activeTab =
      openTabs.find((tab) => tab.id === activeTabId) ?? openTabs[0];

    const resolvedMaster = useMemo(() => {
      if (!activeTab) {
        return {
          path: "",
          source: "current_file" as const,
          hasDocumentClass: false,
          missingDocumentClassWarning: false,
        };
      }
      return resolveTexRoot({
        activePath: activeTab.doc.path,
        activeContent: activeTab.doc.content,
        pinnedRootPath,
        openTabs: openTabs
          .filter((tab) => Boolean(tab.doc.path))
          .map((tab) => ({ path: tab.doc.path, content: tab.doc.content })),
      });
    }, [activeTab, openTabs, pinnedRootPath]);

    const externalMasterPath =
      resolvedMaster.path &&
      !openTabs.some((tab) => sameFsPath(tab.doc.path, resolvedMaster.path))
        ? resolvedMaster.path
        : null;

    useEffect(() => {
      if (!contextMenu) return;
      const closeMenu = () => setContextMenu(null);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setContextMenu(null);
        }
      };
      window.addEventListener("click", closeMenu);
      window.addEventListener("keydown", onKey);
      return () => {
        window.removeEventListener("click", closeMenu);
        window.removeEventListener("keydown", onKey);
      };
    }, [contextMenu]);

    const requestCloseTab = (tab: OpenTabState) => {
      if (tab.isDirty && !isUntouchedBlankTab(tab)) {
        setConfirmCloseTabId(tab.id);
        return;
      }
      if (confirmCloseTabId === tab.id) {
        setConfirmCloseTabId(null);
      }
      onCloseTab(tab.id);
    };

    const handleCloseOthers = (keepTabId: string) => {
      setContextMenu(null);
      for (const tab of openTabs) {
        if (tab.id === keepTabId) continue;
        if (tab.isDirty && !isUntouchedBlankTab(tab)) {
          setConfirmCloseTabId(tab.id);
          return;
        }
        onCloseTab(tab.id);
      }
    };

    const pendingTab = confirmCloseTabId
      ? openTabs.find((tab) => tab.id === confirmCloseTabId) ?? null
      : null;

    const menuTab = contextMenu
      ? openTabs.find((tab) => tab.id === contextMenu.tabId) ?? null
      : null;

    return (
      <div className="wq-tabs-container">
        <div
          className="wq-tabs-bar"
          role="tablist"
          aria-label="Fichiers ouverts"
        >
          <div className="wq-tabs-scroll">
            {openTabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              const isPinned =
                Boolean(tab.doc.path) &&
                sameFsPath(tab.doc.path, pinnedRootPath);
              const isResolvedMaster =
                Boolean(tab.doc.path) &&
                Boolean(resolvedMaster.path) &&
                sameFsPath(tab.doc.path, resolvedMaster.path) &&
                (openTabs.length > 1 ||
                  isPinned ||
                  resolvedMaster.source === "magic_comment");
              const showPinBtn =
                Boolean(tab.doc.path) && (isActive || isPinned);

              return (
                <div
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  className={`wq-tab-item ${isActive ? "active" : ""}`}
                  title={tab.doc.path || tab.doc.fileName}
                  onClick={() => onSwitchTab(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSwitchTab(tab.id);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      tabId: tab.id,
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 140),
                    });
                  }}
                >
                  {tab.isDirty && (
                    <span
                      className="wq-tab-dirty-dot"
                      aria-label="Modifié"
                      title="Modifié"
                    />
                  )}
                  <span className="wq-tab-name" dir="ltr">
                    {tab.doc.fileName}
                  </span>
                  {isResolvedMaster && (
                    <span
                      className={`wq-tab-master-badge ${isPinned ? "is-pinned" : ""}`}
                      title={
                        isPinned ? t.tabUnpinMaster : t.tabMasterBadge
                      }
                    >
                      {t.tabMasterBadge}
                    </span>
                  )}
                  {showPinBtn && (
                    <button
                      type="button"
                      className={`wq-tab-pin-btn ${isPinned ? "is-pinned" : ""}`}
                      title={isPinned ? t.tabUnpinMaster : t.tabPinMaster}
                      aria-label={isPinned ? t.tabUnpinMaster : t.tabPinMaster}
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinMaster(tab.doc.path);
                      }}
                    >
                      <IconPin size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="wq-tab-close-btn"
                    title={t.tabClose}
                    aria-label={`${t.tabClose} : ${tab.doc.fileName}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      requestCloseTab(tab);
                    }}
                  >
                    <IconClose size={14} />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              className="wq-tab-add-btn"
              title={t.tabNew}
              aria-label={t.tabNew}
              onClick={onNewTab}
            >
              <IconPlus size={14} />
            </button>
          </div>

          {externalMasterPath && (
            <button
              type="button"
              className="wq-tab-external-master"
              title={`${t.tabOpenResolvedMaster} : ${externalMasterPath}`}
              onClick={() => void onOpenFile(externalMasterPath)}
            >
              <span>{t.tabMasterBadge} :</span>
              <strong dir="ltr">{basenameOf(externalMasterPath)}</strong>
            </button>
          )}
        </div>

        {pendingTab && (
          <div className="wq-tab-confirm-bar" role="alertdialog" aria-live="polite">
            <span className="wq-tab-confirm-text">
              {t.tabCloseUnsavedPrompt}{" "}
              <strong dir="ltr">{pendingTab.doc.fileName}</strong>
            </span>
            <div className="wq-tab-confirm-actions">
              <button
                type="button"
                className="wq-btn wq-btn-primary"
                onClick={() => {
                  const id = pendingTab.id;
                  setConfirmCloseTabId(null);
                  void onSaveAndCloseTab(id);
                }}
              >
                {t.tabSaveAndClose}
              </button>
              <button
                type="button"
                className="wq-btn wq-btn-danger"
                onClick={() => {
                  const id = pendingTab.id;
                  setConfirmCloseTabId(null);
                  onCloseTab(id);
                }}
              >
                {t.tabDiscardAndClose}
              </button>
              <button
                type="button"
                className="wq-btn"
                onClick={() => setConfirmCloseTabId(null)}
              >
                {t.tabCancel}
              </button>
            </div>
          </div>
        )}

        {contextMenu && menuTab && (
          <div
            className="wq-tab-context-menu"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            role="menu"
            onClick={(e) => e.stopPropagation()}
          >
            {menuTab.doc.path && (
              <button
                type="button"
                role="menuitem"
                className="wq-tab-context-item"
                onClick={() => {
                  setContextMenu(null);
                  onTogglePinMaster(menuTab.doc.path);
                }}
              >
                {sameFsPath(menuTab.doc.path, pinnedRootPath)
                  ? t.tabUnpinMaster
                  : t.tabPinMaster}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="wq-tab-context-item"
              onClick={() => {
                setContextMenu(null);
                requestCloseTab(menuTab);
              }}
            >
              {t.tabClose}
            </button>
            {openTabs.length > 1 && (
              <button
                type="button"
                role="menuitem"
                className="wq-tab-context-item"
                onClick={() => handleCloseOthers(menuTab.id)}
              >
                {t.tabCloseOthers}
              </button>
            )}
          </div>
        )}
      </div>
    );
  },
);
