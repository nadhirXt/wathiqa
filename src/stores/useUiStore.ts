import { create } from "zustand";
import type {
  TikzEmbeddedPayload,
  TikzHeadingLevel,
  TocTargetId,
  WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import type { MathEquationKind } from "../editor/math/mathEquationModel.ts";
import {
  loadSavedUiLang,
  saveUiLang,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/index.ts";
import type {
  CodeWindowActiveTab,
  CodeWindowLayoutMode,
} from "../panels/LatexCodeWindow.tsx";

export type WorkspaceViewMode = "visual-word" | "pdf-full" | "code-split";
export type UiExperienceMode = "simple" | "pro";
export type SidebarTabId = "files" | "outline" | "theme";
export type ThemeStyleCardId = "global" | "cover" | "headings" | "toc" | "frames";

export interface RecentDocumentEntry {
  path: string;
  fileName: string;
  openedAt: number;
}

export interface CoverPageDropPayload {
  paths: string[];
  position?: { x: number; y: number };
  nonce: number;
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
const PRO_WORKSPACE_VIEW_STORAGE_KEY = "wathiqa.proWorkspaceView";
const CODE_SPLIT_RATIO_STORAGE_KEY = "wathiqa.codeSplitRatio";
const UI_SCALE_STORAGE_KEY = "wathiqa.uiScale";
const PAGE_ZOOM_STORAGE_KEY = "wathiqa.pageZoom";
const SIDEBAR_WIDTH_STORAGE_KEY = "wathiqa.sidebarWidth";
const PDF_DRAWER_WIDTH_STORAGE_KEY = "wathiqa.pdfDrawerWidth";
const AUTOSAVE_STORAGE_KEY = "wathiqa.autosaveEnabled";

export function clampUiScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.round(Math.min(1.2, Math.max(0.85, scale)) * 100) / 100;
}

export function clampPageZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.round(Math.min(1.4, Math.max(0.75, zoom)) * 100) / 100;
}

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return 256;
  return Math.round(Math.min(420, Math.max(210, width)));
}

export function clampPdfDrawerWidth(width: number): number {
  if (!Number.isFinite(width)) return 480;
  return Math.round(Math.min(760, Math.max(320, width)));
}

function loadSavedNumber(
  key: string,
  fallback: number,
  clampFn: (v: number) => number,
): number {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        return clampFn(Number.parseFloat(raw));
      }
    }
  } catch {
    // Stockage local indisponible
  }
  return fallback;
}

function saveNumber(key: string, value: number): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, String(value));
    }
  } catch {
    // Stockage local indisponible
  }
}
const RECENT_DOCS_STORAGE_KEY = "wathiqa.recentDocs";

export function loadSavedAutosaveEnabled(): boolean {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (raw === "false") return false;
      if (raw === "true") return true;
    }
  } catch {
    // Stockage local indisponible
  }
  return true;
}

export function saveAutosaveEnabled(enabled: boolean): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Stockage local indisponible
  }
}
const MAX_RECENT_DOCS = 5;

export function clampCodeSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) {
    return 0.5;
  }
  return Math.min(0.75, Math.max(0.25, ratio));
}

export function loadSavedWorkspaceView(
  mode: UiExperienceMode,
): WorkspaceViewMode {
  if (mode !== "pro") {
    return "visual-word";
  }
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(PRO_WORKSPACE_VIEW_STORAGE_KEY);
      if (raw === "visual-word" || raw === "code-split" || raw === "pdf-full") {
        return raw;
      }
    }
  } catch {
    // Stockage local indisponible
  }
  return "visual-word";
}

export function saveWorkspaceView(view: WorkspaceViewMode): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(PRO_WORKSPACE_VIEW_STORAGE_KEY, view);
    }
  } catch {
    // Stockage local indisponible
  }
}

export function loadSavedCodeSplitRatio(): number {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CODE_SPLIT_RATIO_STORAGE_KEY);
      if (raw !== null) {
        return clampCodeSplitRatio(Number.parseFloat(raw));
      }
    }
  } catch {
    // Stockage local indisponible
  }
  return 0.5;
}

export function saveCodeSplitRatio(ratio: number): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        CODE_SPLIT_RATIO_STORAGE_KEY,
        String(clampCodeSplitRatio(ratio)),
      );
    }
  } catch {
    // Stockage local indisponible
  }
}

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

export type AutoSaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "draft"
  | "paused-conflict";

export interface UiStoreState {
  workspaceView: WorkspaceViewMode;
  codeSplitRatio: number;
  uiScale: number;
  pageZoom: number;
  sidebarWidth: number;
  pdfDrawerWidth: number;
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
  showProjectSearch: boolean;
  showHistoryModal: boolean;
  showCommentsPanel: boolean;
  showExportBundleModal: boolean;
  showGlossaryModal: boolean;
  showAlgorithmModal: boolean;
  autosaveEnabled: boolean;
  autoSaveState: AutoSaveStatus;
  showMathEquationModal: boolean;
  mathEquationEditTarget: MathEquationEditTarget | null;
  showCodeWindow: boolean;
  codeWindowMode: CodeWindowLayoutMode;
  codeWindowActiveTab: CodeWindowActiveTab;
  showPdfViewer: boolean;
  pdfViewerFullscreen: boolean;
  tikzInitialHeadingLevel: TikzHeadingLevel | null;
  tikzInitialHeadingFigure: WathiqaFigureSpec | null;
  tikzInitialTocTarget: TocTargetId | null;
  tikzInitialTocFigure: WathiqaFigureSpec | null;
  tikzEditTarget: TikzEditTarget | null;
  isDraggingFiles: boolean;
  coverPageDropPayload: CoverPageDropPayload | null;
  statusMsg: string;
  errorMsg: string | null;

  setWorkspaceView: (view: WorkspaceViewMode) => void;
  setCodeSplitRatio: (ratio: number) => void;
  setUiScale: (scale: number) => void;
  stepUiScale: (delta: number) => void;
  resetUiScale: () => void;
  setPageZoom: (zoom: number) => void;
  stepPageZoom: (delta: number) => void;
  resetPageZoom: () => void;
  setSidebarWidth: (width: number) => void;
  setPdfDrawerWidth: (width: number) => void;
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
  setShowProjectSearch: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowHistoryModal: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowCommentsPanel: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowExportBundleModal: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowGlossaryModal: (show: boolean | ((prev: boolean) => boolean)) => void;
  setShowAlgorithmModal: (show: boolean | ((prev: boolean) => boolean)) => void;
  setAutosaveEnabled: (enabled: boolean) => void;
  setAutoSaveState: (state: AutoSaveStatus) => void;
  openMathEquationModal: (target?: MathEquationEditTarget | null) => void;
  closeMathEquationModal: () => void;
  setShowCodeWindow: (show: boolean | ((prev: boolean) => boolean)) => void;
  setCodeWindowMode: (mode: CodeWindowLayoutMode) => void;
  setCodeWindowActiveTab: (tab: CodeWindowActiveTab) => void;
  setShowPdfViewer: (show: boolean | ((prev: boolean) => boolean)) => void;
  setPdfViewerFullscreen: (full: boolean | ((prev: boolean) => boolean)) => void;
  reconcileLayoutForViewport: (
    viewportWidth: number,
    isVisualWord?: boolean,
  ) => void;
  openTikzStudio: (opts?: {
    headingLevel?: TikzHeadingLevel | null;
    headingFigure?: WathiqaFigureSpec | null;
    tocTarget?: TocTargetId | null;
    tocFigure?: WathiqaFigureSpec | null;
    editTarget?: TikzEditTarget | null;
  }) => void;
  closeTikzStudio: () => void;
  setIsDraggingFiles: (dragging: boolean) => void;
  setCoverPageDropPayload: (payload: CoverPageDropPayload | null) => void;
  setStatusMsg: (msg: string) => void;
  setErrorMsg: (msg: string | null) => void;
}

const INITIAL_LANG = loadSavedUiLang();
const INITIAL_UI_MODE = loadSavedUiMode();

export const useUiStore = create<UiStoreState>((set) => ({
  workspaceView: loadSavedWorkspaceView(INITIAL_UI_MODE),
  codeSplitRatio: loadSavedCodeSplitRatio(),
  uiScale: loadSavedNumber(UI_SCALE_STORAGE_KEY, 1, clampUiScale),
  pageZoom: loadSavedNumber(PAGE_ZOOM_STORAGE_KEY, 1, clampPageZoom),
  sidebarWidth: loadSavedNumber(SIDEBAR_WIDTH_STORAGE_KEY, 256, clampSidebarWidth),
  pdfDrawerWidth: loadSavedNumber(PDF_DRAWER_WIDTH_STORAGE_KEY, 480, clampPdfDrawerWidth),
  uiLang: INITIAL_LANG,
  uiMode: INITIAL_UI_MODE,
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
  showProjectSearch: false,
  showHistoryModal: false,
  showCommentsPanel: false,
  showExportBundleModal: false,
  showGlossaryModal: false,
  showAlgorithmModal: false,
  autosaveEnabled: loadSavedAutosaveEnabled(),
  autoSaveState: "idle",
  showMathEquationModal: false,
  mathEquationEditTarget: null,
  showCodeWindow: false,
  codeWindowMode: "drawer",
  codeWindowActiveTab: "document",
  showPdfViewer: false,
  pdfViewerFullscreen: false,
  tikzInitialHeadingLevel: null,
  tikzInitialHeadingFigure: null,
  tikzInitialTocTarget: null,
  tikzInitialTocFigure: null,
  tikzEditTarget: null,
  isDraggingFiles: false,
  coverPageDropPayload: null,
  statusMsg: UI_TRANSLATIONS[INITIAL_LANG].readyStatus,
  errorMsg: null,

  setWorkspaceView: (workspaceView) =>
    set((state) => {
      if (state.uiMode === "pro") {
        saveWorkspaceView(workspaceView);
      }
      return { workspaceView };
    }),
  setCodeSplitRatio: (ratio) => {
    const clamped = clampCodeSplitRatio(ratio);
    saveCodeSplitRatio(clamped);
    set({ codeSplitRatio: clamped });
  },
  setUiScale: (scale) => {
    const clamped = clampUiScale(scale);
    saveNumber(UI_SCALE_STORAGE_KEY, clamped);
    set({ uiScale: clamped });
  },
  stepUiScale: (delta) =>
    set((state) => {
      const clamped = clampUiScale(state.uiScale + delta);
      saveNumber(UI_SCALE_STORAGE_KEY, clamped);
      return { uiScale: clamped };
    }),
  resetUiScale: () => {
    saveNumber(UI_SCALE_STORAGE_KEY, 1);
    set({ uiScale: 1 });
  },
  setPageZoom: (zoom) => {
    const clamped = clampPageZoom(zoom);
    saveNumber(PAGE_ZOOM_STORAGE_KEY, clamped);
    set({ pageZoom: clamped });
  },
  stepPageZoom: (delta) =>
    set((state) => {
      const clamped = clampPageZoom(state.pageZoom + delta);
      saveNumber(PAGE_ZOOM_STORAGE_KEY, clamped);
      return { pageZoom: clamped };
    }),
  resetPageZoom: () => {
    saveNumber(PAGE_ZOOM_STORAGE_KEY, 1);
    set({ pageZoom: 1 });
  },
  setSidebarWidth: (width) => {
    const clamped = clampSidebarWidth(width);
    saveNumber(SIDEBAR_WIDTH_STORAGE_KEY, clamped);
    set({ sidebarWidth: clamped });
  },
  setPdfDrawerWidth: (width) => {
    const clamped = clampPdfDrawerWidth(width);
    saveNumber(PDF_DRAWER_WIDTH_STORAGE_KEY, clamped);
    set({ pdfDrawerWidth: clamped });
  },
  setUiLang: (uiLang) => {
    saveUiLang(uiLang);
    set({ uiLang });
  },
  setUiMode: (uiMode) => {
    saveUiMode(uiMode);
    set({
      uiMode,
      workspaceView:
        uiMode === "pro" ? loadSavedWorkspaceView("pro") : "visual-word",
    });
  },
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setSidebarCollapsed: (collapsed) =>
    set((state) => {
      const nextCollapsed =
        typeof collapsed === "function"
          ? collapsed(state.sidebarCollapsed)
          : collapsed;
      if (nextCollapsed) {
        return { sidebarCollapsed: true };
      }
      const vw = typeof window !== "undefined" ? window.innerWidth : 1920;
      if (vw < 1040) {
        return {
          sidebarCollapsed: false,
          showCodeWindow: false,
          showPdfViewer: false,
        };
      }
      if (vw < 1580 && state.showCodeWindow && state.showPdfViewer) {
        return {
          sidebarCollapsed: false,
          showCodeWindow: false,
        };
      }
      return { sidebarCollapsed: false };
    }),
  setThemeCardFocus: (themeCardFocus) => set({ themeCardFocus }),
  openDocumentStyleCard: (card) =>
    set((state) => {
      const vw = typeof window !== "undefined" ? window.innerWidth : 1920;
      const patch: Partial<UiStoreState> = {
        sidebarCollapsed: false,
        sidebarTab: "theme",
        themeCardFocus: card,
        showWelcomeScreen: false,
      };
      if (vw < 1040) {
        patch.showCodeWindow = false;
        patch.showPdfViewer = false;
      } else if (vw < 1580 && state.showCodeWindow && state.showPdfViewer) {
        patch.showCodeWindow = false;
      }
      return patch;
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
  setShowProjectSearch: (show) =>
    set((state) => ({
      showProjectSearch:
        typeof show === "function" ? show(state.showProjectSearch) : show,
    })),
  setShowHistoryModal: (show) =>
    set((state) => ({
      showHistoryModal:
        typeof show === "function" ? show(state.showHistoryModal) : show,
    })),
  setShowCommentsPanel: (show) =>
    set((state) => ({
      showCommentsPanel:
        typeof show === "function" ? show(state.showCommentsPanel) : show,
    })),
  setShowExportBundleModal: (show) =>
    set((state) => ({
      showExportBundleModal:
        typeof show === "function" ? show(state.showExportBundleModal) : show,
    })),
  setShowGlossaryModal: (show) =>
    set((state) => ({
      showGlossaryModal:
        typeof show === "function" ? show(state.showGlossaryModal) : show,
    })),
  setShowAlgorithmModal: (show) =>
    set((state) => ({
      showAlgorithmModal:
        typeof show === "function" ? show(state.showAlgorithmModal) : show,
    })),
  setAutosaveEnabled: (autosaveEnabled) => {
    saveAutosaveEnabled(autosaveEnabled);
    set({ autosaveEnabled, ...(autosaveEnabled ? {} : { autoSaveState: "idle" }) });
  },
  setAutoSaveState: (autoSaveState) => set({ autoSaveState }),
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
    set((state) => {
      const next = typeof show === "function" ? show(state.showCodeWindow) : show;
      if (!next) {
        return { showCodeWindow: false };
      }
      const vw = typeof window !== "undefined" ? window.innerWidth : 1920;
      if (vw < 1260) {
        return {
          showCodeWindow: true,
          showPdfViewer: false,
          sidebarCollapsed: true,
        };
      }
      if (vw < 1580 && state.showPdfViewer) {
        return {
          showCodeWindow: true,
          sidebarCollapsed: true,
        };
      }
      return { showCodeWindow: true };
    }),
  setCodeWindowMode: (codeWindowMode) => set({ codeWindowMode }),
  setCodeWindowActiveTab: (codeWindowActiveTab) => set({ codeWindowActiveTab }),
  setShowPdfViewer: (show) =>
    set((state) => {
      const next = typeof show === "function" ? show(state.showPdfViewer) : show;
      if (!next) {
        return { showPdfViewer: false };
      }
      const vw = typeof window !== "undefined" ? window.innerWidth : 1920;
      if (vw < 1260) {
        return {
          showPdfViewer: true,
          showCodeWindow: false,
          sidebarCollapsed: true,
        };
      }
      if (vw < 1580 && state.showCodeWindow) {
        return {
          showPdfViewer: true,
          sidebarCollapsed: true,
        };
      }
      return { showPdfViewer: true };
    }),
  setPdfViewerFullscreen: (full) =>
    set((state) => ({
      pdfViewerFullscreen:
        typeof full === "function" ? full(state.pdfViewerFullscreen) : full,
    })),
  reconcileLayoutForViewport: (viewportWidth, isVisualWord = true) =>
    set((state) => {
      let sidebarCollapsed = state.sidebarCollapsed;
      let showCodeWindow = state.showCodeWindow;
      const showPdfViewer = state.showPdfViewer;

      if (viewportWidth < 980 && !sidebarCollapsed) {
        sidebarCollapsed = true;
      }
      if (isVisualWord) {
        if (viewportWidth < 1260 && showCodeWindow && showPdfViewer) {
          showCodeWindow = false;
        }
        if (viewportWidth < 1040 && (showCodeWindow || showPdfViewer) && !sidebarCollapsed) {
          sidebarCollapsed = true;
        } else if (
          viewportWidth < 1580 &&
          showCodeWindow &&
          showPdfViewer &&
          !sidebarCollapsed
        ) {
          sidebarCollapsed = true;
        }
      }

      if (
        sidebarCollapsed === state.sidebarCollapsed &&
        showCodeWindow === state.showCodeWindow
      ) {
        return state;
      }
      return { sidebarCollapsed, showCodeWindow };
    }),
  openTikzStudio: (opts) =>
    set({
      tikzInitialHeadingLevel: opts?.headingLevel ?? null,
      tikzInitialHeadingFigure: opts?.headingFigure ?? null,
      tikzInitialTocTarget: opts?.tocTarget ?? null,
      tikzInitialTocFigure: opts?.tocFigure ?? null,
      tikzEditTarget: opts?.editTarget ?? null,
      showTikzStudio: true,
    }),
  closeTikzStudio: () =>
    set({
      showTikzStudio: false,
      tikzInitialHeadingLevel: null,
      tikzInitialHeadingFigure: null,
      tikzInitialTocTarget: null,
      tikzInitialTocFigure: null,
      tikzEditTarget: null,
    }),
  setIsDraggingFiles: (isDraggingFiles) => set({ isDraggingFiles }),
  setCoverPageDropPayload: (coverPageDropPayload) => set({ coverPageDropPayload }),
  setStatusMsg: (statusMsg) => set({ statusMsg }),
  setErrorMsg: (errorMsg) => set({ errorMsg }),
}));
