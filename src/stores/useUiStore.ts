import { create } from "zustand";
import type {
  TikzEmbeddedPayload,
  TikzHeadingLevel,
} from "../../packages/transpilers/index.ts";
import {
  loadSavedUiLang,
  saveUiLang,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/index.ts";
import type { CodeWindowLayoutMode } from "../panels/LatexCodeWindow.tsx";

export type WorkspaceViewMode = "visual-word" | "pdf-full" | "code-split";
export type UiExperienceMode = "simple" | "pro";
export type SidebarTabId = "files" | "outline" | "theme";

export interface TikzEditTarget {
  payload: TikzEmbeddedPayload;
  commitLatex: (nextLatex: string) => void;
}

const UI_MODE_STORAGE_KEY = "wathiqa.uiMode";

export function loadSavedUiMode(): UiExperienceMode {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(UI_MODE_STORAGE_KEY);
      if (raw === "simple" || raw === "pro") {
        return raw;
      }
    }
  } catch {
    // Stockage local indisponible
  }
  return "simple";
}

export function saveUiMode(mode: UiExperienceMode): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // Stockage local indisponible
  }
}

export interface UiStoreState {
  workspaceView: WorkspaceViewMode;
  uiLang: UiLang;
  uiMode: UiExperienceMode;
  sidebarTab: SidebarTabId;
  sidebarCollapsed: boolean;
  showSaveAs: boolean;
  showImageTool: boolean;
  showTableEditor: boolean;
  showTexEnvModal: boolean;
  showCoverPageStudio: boolean;
  showTikzStudio: boolean;
  showNewDocWizard: boolean;
  showCodeWindow: boolean;
  codeWindowMode: CodeWindowLayoutMode;
  showPdfViewer: boolean;
  pdfViewerFullscreen: boolean;
  tikzInitialHeadingLevel: TikzHeadingLevel | null;
  tikzEditTarget: TikzEditTarget | null;
  isDraggingFiles: boolean;
  statusMsg: string;
  errorMsg: string | null;

  setWorkspaceView: (view: WorkspaceViewMode) => void;
  setUiLang: (lang: UiLang) => void;
  setUiMode: (mode: UiExperienceMode) => void;
  setSidebarTab: (tab: SidebarTabId) => void;
  setSidebarCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;
  setShowSaveAs: (show: boolean) => void;
  setShowImageTool: (show: boolean) => void;
  setShowTableEditor: (show: boolean) => void;
  setShowTexEnvModal: (show: boolean) => void;
  setShowCoverPageStudio: (show: boolean) => void;
  setShowNewDocWizard: (show: boolean) => void;
  setShowCodeWindow: (show: boolean | ((prev: boolean) => boolean)) => void;
  setCodeWindowMode: (mode: CodeWindowLayoutMode) => void;
  setShowPdfViewer: (show: boolean | ((prev: boolean) => boolean)) => void;
  setPdfViewerFullscreen: (full: boolean | ((prev: boolean) => boolean)) => void;
  openTikzStudio: (opts?: {
    headingLevel?: TikzHeadingLevel | null;
    editTarget?: TikzEditTarget | null;
  }) => void;
  closeTikzStudio: () => void;
  setIsDraggingFiles: (dragging: boolean) => void;
  setStatusMsg: (msg: string) => void;
  setErrorMsg: (msg: string | null) => void;
}

const INITIAL_LANG = loadSavedUiLang();

export const useUiStore = create<UiStoreState>((set) => ({
  workspaceView: "visual-word",
  uiLang: INITIAL_LANG,
  uiMode: loadSavedUiMode(),
  sidebarTab: "files",
  sidebarCollapsed: false,
  showSaveAs: false,
  showImageTool: false,
  showTableEditor: false,
  showTexEnvModal: false,
  showCoverPageStudio: false,
  showTikzStudio: false,
  showNewDocWizard: false,
  showCodeWindow: false,
  codeWindowMode: "drawer",
  showPdfViewer: false,
  pdfViewerFullscreen: false,
  tikzInitialHeadingLevel: null,
  tikzEditTarget: null,
  isDraggingFiles: false,
  statusMsg: UI_TRANSLATIONS[INITIAL_LANG].readyStatus,
  errorMsg: null,

  setWorkspaceView: (workspaceView) => set({ workspaceView }),
  setUiLang: (uiLang) => {
    saveUiLang(uiLang);
    set({ uiLang });
  },
  setUiMode: (uiMode) => {
    saveUiMode(uiMode);
    set({ uiMode });
  },
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setSidebarCollapsed: (collapsed) =>
    set((state) => ({
      sidebarCollapsed:
        typeof collapsed === "function"
          ? collapsed(state.sidebarCollapsed)
          : collapsed,
    })),
  setShowSaveAs: (showSaveAs) => set({ showSaveAs }),
  setShowImageTool: (showImageTool) => set({ showImageTool }),
  setShowTableEditor: (showTableEditor) => set({ showTableEditor }),
  setShowTexEnvModal: (showTexEnvModal) => set({ showTexEnvModal }),
  setShowCoverPageStudio: (showCoverPageStudio) => set({ showCoverPageStudio }),
  setShowNewDocWizard: (showNewDocWizard) => set({ showNewDocWizard }),
  setShowCodeWindow: (show) =>
    set((state) => ({
      showCodeWindow:
        typeof show === "function" ? show(state.showCodeWindow) : show,
    })),
  setCodeWindowMode: (codeWindowMode) => set({ codeWindowMode }),
  setShowPdfViewer: (show) =>
    set((state) => ({
      showPdfViewer:
        typeof show === "function" ? show(state.showPdfViewer) : show,
    })),
  setPdfViewerFullscreen: (full) =>
    set((state) => ({
      pdfViewerFullscreen:
        typeof full === "function" ? full(state.pdfViewerFullscreen) : full,
    })),
  openTikzStudio: (opts) =>
    set({
      tikzInitialHeadingLevel: opts?.headingLevel ?? null,
      tikzEditTarget: opts?.editTarget ?? null,
      showTikzStudio: true,
    }),
  closeTikzStudio: () =>
    set({
      showTikzStudio: false,
      tikzEditTarget: null,
    }),
  setIsDraggingFiles: (isDraggingFiles) => set({ isDraggingFiles }),
  setStatusMsg: (statusMsg) => set({ statusMsg }),
  setErrorMsg: (errorMsg) => set({ errorMsg }),
}));
