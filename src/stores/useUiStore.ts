import { create } from "zustand";
import type {
  TikzEmbeddedPayload,
  TikzHeadingLevel,
  WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import type { MathEquationKind } from "../editor/math/mathEquationModel.ts";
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
export type ThemeStyleCardId = "global" | "cover" | "headings" | "toc" | "frames";

export interface RecentDocumentEntry {
  path: string;
  fileName: string;
  openedAt: number;
}

export interface TikzEditTarget {
  payload: TikzEmbeddedPayload;
  commitLatex: (nextLatex: string) => void;
}

export interface MathEquationEditTarget {
  initialRawLatex?: string;
  initialKind?: MathEquationKind;
  commitLatex?: (nextRawLatex: string, kind: MathEquationKind) => void;
}

const UI_MODE_STORAGE_KEY = "wathiqa.uiMode";
const RECENT_DOCS_STORAGE_KEY = "wathiqa.recentDocs";
const MAX_RECENT_DOCS = 5;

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

export function loadRecentDocuments(): RecentDocumentEntry[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(RECENT_DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentDocumentEntry =>
          typeof item === "object" &&
          item !== null &&
          typeof item.path === "string" &&
          item.path.trim().length > 0 &&
          typeof item.fileName === "string",
      )
      .slice(0, MAX_RECENT_DOCS);
  } catch {
    return [];
  }
}

export function saveRecentDocuments(list: RecentDocumentEntry[]): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        RECENT_DOCS_STORAGE_KEY,
        JSON.stringify(list.slice(0, MAX_RECENT_DOCS)),
      );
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
  themeCardFocus: ThemeStyleCardId | null;
  showWelcomeScreen: boolean;
  showCommandPalette: boolean;
  recentDocuments: RecentDocumentEntry[];
  texBannerDismissed: boolean;
  showSaveAs: boolean;
  showImageTool: boolean;
  showTableEditor: boolean;
  showTexEnvModal: boolean;
  showBibManager: boolean;
  showCoverPageStudio: boolean;
  showTikzStudio: boolean;
  showNewDocWizard: boolean;
  showMathSymbols: boolean;
  showSpellcheck: boolean;
  showMathEquationModal: boolean;
  mathEquationEditTarget: MathEquationEditTarget | null;
  showCodeWindow: boolean;
  codeWindowMode: CodeWindowLayoutMode;
  showPdfViewer: boolean;
  pdfViewerFullscreen: boolean;
  tikzInitialHeadingLevel: TikzHeadingLevel | null;
  tikzInitialHeadingFigure: WathiqaFigureSpec | null;
  tikzEditTarget: TikzEditTarget | null;
  isDraggingFiles: boolean;
  statusMsg: string;
  errorMsg: string | null;

  setWorkspaceView: (view: WorkspaceViewMode) => void;
  setUiLang: (lang: UiLang) => void;
  setUiMode: (mode: UiExperienceMode) => void;
  setSidebarTab: (tab: SidebarTabId) => void;
  setSidebarCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;
  setThemeCardFocus: (card: ThemeStyleCardId | null) => void;
  openDocumentStyleCard: (card: ThemeStyleCardId) => void;
  setShowWelcomeScreen: (show: boolean) => void;
  setShowCommandPalette: (show: boolean | ((prev: boolean) => boolean)) => void;
  addRecentDocument: (path: string, fileName: string) => void;
  dismissTexBanner: () => void;
  setShowSaveAs: (show: boolean) => void;
  setShowImageTool: (show: boolean) => void;
  setShowTableEditor: (show: boolean) => void;
  setShowTexEnvModal: (show: boolean) => void;
  setShowBibManager: (show: boolean) => void;
  setShowCoverPageStudio: (show: boolean) => void;
  setShowNewDocWizard: (show: boolean) => void;
  setShowMathSymbols: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowSpellcheck: (show: boolean | ((prev: boolean) => boolean)) => void;
  openMathEquationModal: (target?: MathEquationEditTarget | null) => void;
  closeMathEquationModal: () => void;
  setShowCodeWindow: (show: boolean | ((prev: boolean) => boolean)) => void;
  setCodeWindowMode: (mode: CodeWindowLayoutMode) => void;
  setShowPdfViewer: (show: boolean | ((prev: boolean) => boolean)) => void;
  setPdfViewerFullscreen: (full: boolean | ((prev: boolean) => boolean)) => void;
  openTikzStudio: (opts?: {
    headingLevel?: TikzHeadingLevel | null;
    headingFigure?: WathiqaFigureSpec | null;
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
  themeCardFocus: null,
  showWelcomeScreen: true,
  showCommandPalette: false,
  recentDocuments: loadRecentDocuments(),
  texBannerDismissed: false,
  showSaveAs: false,
  showImageTool: false,
  showTableEditor: false,
  showTexEnvModal: false,
  showBibManager: false,
  showCoverPageStudio: false,
  showTikzStudio: false,
  showNewDocWizard: false,
  showMathSymbols: false,
  showSpellcheck: false,
  showMathEquationModal: false,
  mathEquationEditTarget: null,
  showCodeWindow: false,
  codeWindowMode: "drawer",
  showPdfViewer: false,
  pdfViewerFullscreen: false,
  tikzInitialHeadingLevel: null,
  tikzInitialHeadingFigure: null,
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
  setThemeCardFocus: (themeCardFocus) => set({ themeCardFocus }),
  openDocumentStyleCard: (card) =>
    set({
      sidebarCollapsed: false,
      sidebarTab: "theme",
      themeCardFocus: card,
      showWelcomeScreen: false,
    }),
  setShowWelcomeScreen: (showWelcomeScreen) => set({ showWelcomeScreen }),
  setShowCommandPalette: (show) =>
    set((state) => ({
      showCommandPalette:
        typeof show === "function" ? show(state.showCommandPalette) : show,
    })),
  addRecentDocument: (path, fileName) =>
    set((state) => {
      if (!path.trim()) return state;
      const next: RecentDocumentEntry[] = [
        { path, fileName, openedAt: Date.now() },
        ...state.recentDocuments.filter((item) => item.path !== path),
      ].slice(0, MAX_RECENT_DOCS);
      saveRecentDocuments(next);
      return { recentDocuments: next };
    }),
  dismissTexBanner: () => set({ texBannerDismissed: true }),
  setShowSaveAs: (showSaveAs) => set({ showSaveAs }),
  setShowImageTool: (showImageTool) => set({ showImageTool }),
  setShowTableEditor: (showTableEditor) => set({ showTableEditor }),
  setShowTexEnvModal: (showTexEnvModal) => set({ showTexEnvModal }),
  setShowBibManager: (showBibManager) => set({ showBibManager }),
  setShowCoverPageStudio: (showCoverPageStudio) => set({ showCoverPageStudio }),
  setShowNewDocWizard: (showNewDocWizard) => set({ showNewDocWizard }),
  setShowMathSymbols: (show) =>
    set((state) => ({
      showMathSymbols:
        typeof show === "function" ? show(state.showMathSymbols) : show,
    })),
  setShowSpellcheck: (show) =>
    set((state) => ({
      showSpellcheck:
        typeof show === "function" ? show(state.showSpellcheck) : show,
    })),
  openMathEquationModal: (target) =>
    set({
      mathEquationEditTarget: target ?? null,
      showMathEquationModal: true,
    }),
  closeMathEquationModal: () =>
    set({
      showMathEquationModal: false,
      mathEquationEditTarget: null,
    }),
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
      tikzInitialHeadingFigure: opts?.headingFigure ?? null,
      tikzEditTarget: opts?.editTarget ?? null,
      showTikzStudio: true,
    }),
  closeTikzStudio: () =>
    set({
      showTikzStudio: false,
      tikzInitialHeadingLevel: null,
      tikzInitialHeadingFigure: null,
      tikzEditTarget: null,
    }),
  setIsDraggingFiles: (isDraggingFiles) => set({ isDraggingFiles }),
  setStatusMsg: (statusMsg) => set({ statusMsg }),
  setErrorMsg: (errorMsg) => set({ errorMsg }),
}));
