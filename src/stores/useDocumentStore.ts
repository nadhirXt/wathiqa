import { create } from "zustand";
import {
  buildEssentialAcademicPackagesBlock,
  type VisualPageSpec,
} from "../../packages/transpilers/index.ts";
import type { CursorStatus } from "../editor/CodeMirrorPane.tsx";
import {
  extractLatexOutline,
  type LatexOutline,
} from "../editor/outline/latexOutline.ts";
import { normalizeFsPath, sameFsPath } from "../editor/project/texRootResolver.ts";
import type {
  ArabicDigitsMode,
  BilingualDocMode,
} from "../editor/visual/latexBilingual.ts";
import type { DirEntryItem, LineEnding, TexDocument } from "../fsClient.ts";
import type { ProjectCompletionAssets } from "../texEnvClient.ts";

export const DEFAULT_DOCUMENT_TEMPLATE = `% !TEX program = lualatex
\\documentclass[12pt,a4paper]{article}

${buildEssentialAcademicPackagesBlock().join("\n")}
% Marges, polices et charte pilotables directement depuis l'onglet Thème

\\title{Nouveau document Wathiqa}
\\author{}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Écrivez votre contenu ici.

\\end{document}
`;

export function createInitialTexDocument(
  fileName = "sans-titre.tex",
  content = DEFAULT_DOCUMENT_TEMPLATE,
): TexDocument {
  return {
    path: "",
    fileName,
    content,
    lineEnding: "LF",
    hasBom: false,
    sha256: "",
    hasWathiqaDir: false,
    wathiqaDir: null,
    isReadonlyCorpus: false,
  };
}

function computeDirty(doc: TexDocument, savedContent: string): boolean {
  return doc.path === "" || doc.content !== savedContent;
}

const DEFAULT_CURSOR: CursorStatus = {
  line: 1,
  column: 1,
  direction: "ltr",
};

let nextTabCounter = 1;
function createTabId(): string {
  return `tab-${nextTabCounter++}`;
}

export interface OpenTabState {
  id: string;
  doc: TexDocument;
  savedContent: string;
  isDirty: boolean;
  outline: LatexOutline;
  cursor: CursorStatus;
  bilingualMode: BilingualDocMode;
  arabicDigits: ArabicDigitsMode;
  ephemeralVisualPages: Record<string, string>;
  ephemeralVisualSpecs: Record<string, VisualPageSpec>;
  ephemeralBibTex: string | null;
}

function createOpenTab(
  doc: TexDocument,
  opts?: {
    id?: string;
    savedContent?: string;
    bilingualMode?: BilingualDocMode;
    arabicDigits?: ArabicDigitsMode;
    ephemeralVisualPages?: Record<string, string>;
    ephemeralVisualSpecs?: Record<string, VisualPageSpec>;
    ephemeralBibTex?: string | null;
  },
): OpenTabState {
  const savedContent =
    opts?.savedContent !== undefined ? opts.savedContent : doc.content;
  return {
    id: opts?.id ?? createTabId(),
    doc,
    savedContent,
    isDirty: computeDirty(doc, savedContent),
    outline: extractLatexOutline(doc.content),
    cursor: { ...DEFAULT_CURSOR },
    bilingualMode: opts?.bilingualMode ?? "auto",
    arabicDigits: opts?.arabicDigits ?? "western",
    ephemeralVisualPages: opts?.ephemeralVisualPages ?? {},
    ephemeralVisualSpecs: opts?.ephemeralVisualSpecs ?? {},
    ephemeralBibTex: opts?.ephemeralBibTex ?? null,
  };
}

function isCleanInitialTab(tab: OpenTabState): boolean {
  return (
    tab.doc.path === "" &&
    tab.doc.content === DEFAULT_DOCUMENT_TEMPLATE &&
    tab.savedContent === DEFAULT_DOCUMENT_TEMPLATE
  );
}

function projectActiveTabFields(tab: OpenTabState) {
  return {
    activeTabId: tab.id,
    doc: tab.doc,
    savedContent: tab.savedContent,
    isDirty: tab.isDirty,
    outline: tab.outline,
    cursor: tab.cursor,
    bilingualMode: tab.bilingualMode,
    arabicDigits: tab.arabicDigits,
    ephemeralVisualPages: tab.ephemeralVisualPages,
    ephemeralVisualSpecs: tab.ephemeralVisualSpecs,
    ephemeralBibTex: tab.ephemeralBibTex,
  };
}

function updateActiveTabInList(
  openTabs: OpenTabState[],
  activeTabId: string,
  updater: (tab: OpenTabState) => OpenTabState,
): { openTabs: OpenTabState[]; activeTab: OpenTabState } {
  let updatedActive: OpenTabState | null = null;
  const nextTabs = openTabs.map((tab) => {
    if (tab.id !== activeTabId) return tab;
    const next = updater(tab);
    updatedActive = next;
    return next;
  });
  if (!updatedActive) {
    const fallback = openTabs[0] ?? createOpenTab(createInitialTexDocument());
    return {
      openTabs: openTabs.length > 0 ? openTabs : [fallback],
      activeTab: fallback,
    };
  }
  return { openTabs: nextTabs, activeTab: updatedActive };
}

export interface OpenOrFocusTabOptions {
  savedContent?: string;
  bilingualMode?: BilingualDocMode;
  arabicDigits?: ArabicDigitsMode;
  ephemeralVisualPages?: Record<string, string>;
  ephemeralVisualSpecs?: Record<string, VisualPageSpec>;
  replaceCleanInitial?: boolean;
}

export interface ExternalDiskConflict {
  diskSha256: string;
  detectedAt: number;
}

export interface DocumentStoreState {
  docSessionId: number;
  openTabs: OpenTabState[];
  activeTabId: string;
  pinnedRootPath: string | null;
  externalConflicts: Record<string, ExternalDiskConflict>;

  // Champs synchronisés avec l'onglet actif (rétrocompatibilité stricte)
  doc: TexDocument;
  savedContent: string;
  isDirty: boolean;
  outline: LatexOutline;
  cursor: CursorStatus;
  currentDir: string;
  entries: DirEntryItem[];
  projectAssets: ProjectCompletionAssets;
  bilingualMode: BilingualDocMode;
  arabicDigits: ArabicDigitsMode;
  droppedImages: string[];
  saveAsPath: string;
  ephemeralVisualPages: Record<string, string>;
  ephemeralVisualSpecs: Record<string, VisualPageSpec>;
  ephemeralBibTex: string | null;

  // Actions multi-onglets & document maître
  openOrFocusTab: (
    doc: TexDocument,
    opts?: OpenOrFocusTabOptions,
  ) => { tabId: string; alreadyOpen: boolean };
  switchTab: (tabId: string) => boolean;
  closeTab: (tabId: string) => { closed: boolean; nextActiveTabId: string };
  updateTabAfterSave: (
    tabId: string,
    patch: {
      path: string;
      fileName: string;
      sha256: string;
      savedContent: string;
      isReadonlyCorpus?: boolean;
      hasWathiqaDir?: boolean;
      wathiqaDir?: string | null;
    },
  ) => void;
  setPinnedRootPath: (path: string | null) => void;
  setExternalConflict: (filePath: string, diskSha256: string) => void;
  clearExternalConflict: (filePath: string) => void;

  // Actions existantes (synchronisées avec l'onglet actif)
  setDoc: (next: TexDocument | ((prev: TexDocument) => TexDocument)) => void;
  setSavedContent: (content: string) => void;
  markActiveTabSynced: (savedContent: string, sha256: string) => void;
  bumpDocSession: () => void;
  setCursor: (next: CursorStatus | ((prev: CursorStatus) => CursorStatus)) => void;
  setDirectoryListing: (currentDir: string, entries: DirEntryItem[]) => void;
  setProjectAssets: (assets: ProjectCompletionAssets) => void;
  setBilingualMode: (mode: BilingualDocMode) => void;
  setArabicDigits: (digits: ArabicDigitsMode) => void;
  setDroppedImages: (paths: string[]) => void;
  setSaveAsPath: (path: string) => void;
  setEphemeralVisualPage: (
    relPath: string,
    generatedLatex: string,
    spec?: VisualPageSpec,
  ) => void;
  replaceEphemeralVisualPages: (
    pages: Record<string, string>,
    specs: Record<string, VisualPageSpec>,
  ) => void;
  clearEphemeralVisualSpecs: () => void;
  setEphemeralBibTex: (content: string | null) => void;
  toggleLineEnding: () => LineEnding;
}

const INITIAL_DOC = createInitialTexDocument();
const INITIAL_TAB = createOpenTab(INITIAL_DOC, {
  id: "tab-initial",
  savedContent: DEFAULT_DOCUMENT_TEMPLATE,
});

export const useDocumentStore = create<DocumentStoreState>((set, get) => ({
  docSessionId: 1,
  openTabs: [INITIAL_TAB],
  activeTabId: INITIAL_TAB.id,
  pinnedRootPath: null,
  externalConflicts: {},

  doc: INITIAL_TAB.doc,
  savedContent: INITIAL_TAB.savedContent,
  isDirty: INITIAL_TAB.isDirty,
  outline: INITIAL_TAB.outline,
  cursor: INITIAL_TAB.cursor,
  currentDir: "",
  entries: [],
  projectAssets: {
    bibEntries: [],
    images: [],
    texFiles: [],
  },
  bilingualMode: INITIAL_TAB.bilingualMode,
  arabicDigits: INITIAL_TAB.arabicDigits,
  droppedImages: [],
  saveAsPath: "",
  ephemeralVisualPages: INITIAL_TAB.ephemeralVisualPages,
  ephemeralVisualSpecs: INITIAL_TAB.ephemeralVisualSpecs,
  ephemeralBibTex: INITIAL_TAB.ephemeralBibTex,

  openOrFocusTab: (doc, opts) => {
    let result = { tabId: "", alreadyOpen: false };
    set((state) => {
      if (doc.path) {
        const existingIdx = state.openTabs.findIndex((t) =>
          sameFsPath(t.doc.path, doc.path),
        );
        if (existingIdx !== -1) {
          const existing = state.openTabs[existingIdx]!;
          const switching = existing.id !== state.activeTabId;
          let updatedTab = existing;
          if (!existing.isDirty) {
            const nextSaved =
              opts?.savedContent !== undefined
                ? opts.savedContent
                : doc.content;
            updatedTab = {
              ...existing,
              doc,
              savedContent: nextSaved,
              isDirty: computeDirty(doc, nextSaved),
              outline:
                doc.content !== existing.doc.content
                  ? extractLatexOutline(doc.content)
                  : existing.outline,
              ...(opts?.bilingualMode !== undefined
                ? { bilingualMode: opts.bilingualMode }
                : {}),
              ...(opts?.arabicDigits !== undefined
                ? { arabicDigits: opts.arabicDigits }
                : {}),
            };
          }
          const nextTabs = state.openTabs.map((t, i) =>
            i === existingIdx ? updatedTab : t,
          );
          result = { tabId: updatedTab.id, alreadyOpen: true };
          return {
            openTabs: nextTabs,
            ...projectActiveTabFields(updatedTab),
            ...(switching ? { docSessionId: state.docSessionId + 1 } : {}),
          };
        }
      }

      const newTab = createOpenTab(doc, {
        savedContent: opts?.savedContent,
        bilingualMode: opts?.bilingualMode,
        arabicDigits: opts?.arabicDigits,
        ephemeralVisualPages: opts?.ephemeralVisualPages,
        ephemeralVisualSpecs: opts?.ephemeralVisualSpecs,
      });

      const shouldReplaceInitial =
        opts?.replaceCleanInitial !== false &&
        state.openTabs.length === 1 &&
        isCleanInitialTab(state.openTabs[0]!);

      const nextTabs = shouldReplaceInitial
        ? [newTab]
        : [...state.openTabs, newTab];

      result = { tabId: newTab.id, alreadyOpen: false };
      return {
        openTabs: nextTabs,
        ...projectActiveTabFields(newTab),
        docSessionId: state.docSessionId + 1,
      };
    });
    return result;
  },

  switchTab: (tabId) => {
    const state = get();
    const target = state.openTabs.find((t) => t.id === tabId);
    if (!target) return false;
    if (target.id === state.activeTabId) return true;
    set({
      ...projectActiveTabFields(target),
      docSessionId: state.docSessionId + 1,
    });
    return true;
  },

  closeTab: (tabId) => {
    let result = { closed: false, nextActiveTabId: get().activeTabId };
    set((state) => {
      const idx = state.openTabs.findIndex((t) => t.id === tabId);
      if (idx === -1) {
        result = { closed: false, nextActiveTabId: state.activeTabId };
        return state;
      }

      const closedTab = state.openTabs[idx]!;
      const nextConflicts = { ...state.externalConflicts };
      if (closedTab.doc.path) {
        delete nextConflicts[normalizeFsPath(closedTab.doc.path)];
      }
      const remaining = state.openTabs.filter((t) => t.id !== tabId);
      if (remaining.length === 0) {
        const fresh = createOpenTab(createInitialTexDocument(), {
          savedContent: DEFAULT_DOCUMENT_TEMPLATE,
        });
        result = { closed: true, nextActiveTabId: fresh.id };
        return {
          openTabs: [fresh],
          externalConflicts: nextConflicts,
          ...projectActiveTabFields(fresh),
          docSessionId: state.docSessionId + 1,
        };
      }

      if (tabId !== state.activeTabId) {
        result = { closed: true, nextActiveTabId: state.activeTabId };
        return { openTabs: remaining, externalConflicts: nextConflicts };
      }

      const nextActive = remaining[Math.min(idx, remaining.length - 1)]!;
      result = { closed: true, nextActiveTabId: nextActive.id };
      return {
        openTabs: remaining,
        externalConflicts: nextConflicts,
        ...projectActiveTabFields(nextActive),
        docSessionId: state.docSessionId + 1,
      };
    });
    return result;
  },

  updateTabAfterSave: (tabId, patch) =>
    set((state) => {
      let updatedActive: OpenTabState | null = null;
      const nextTabs = state.openTabs.map((tab) => {
        if (tab.id !== tabId) return tab;
        const nextDoc: TexDocument = {
          ...tab.doc,
          path: patch.path,
          fileName: patch.fileName,
          sha256: patch.sha256,
          ...(patch.isReadonlyCorpus !== undefined
            ? { isReadonlyCorpus: patch.isReadonlyCorpus }
            : {}),
          ...(patch.hasWathiqaDir !== undefined
            ? { hasWathiqaDir: patch.hasWathiqaDir }
            : {}),
          ...(patch.wathiqaDir !== undefined
            ? { wathiqaDir: patch.wathiqaDir }
            : {}),
        };
        const updated: OpenTabState = {
          ...tab,
          doc: nextDoc,
          savedContent: patch.savedContent,
          isDirty: computeDirty(nextDoc, patch.savedContent),
        };
        if (tab.id === state.activeTabId) {
          updatedActive = updated;
        }
        return updated;
      });
      const nextConflicts = { ...state.externalConflicts };
      if (patch.path) {
        delete nextConflicts[normalizeFsPath(patch.path)];
      }
      if (updatedActive) {
        return {
          openTabs: nextTabs,
          externalConflicts: nextConflicts,
          ...projectActiveTabFields(updatedActive),
        };
      }
      return { openTabs: nextTabs, externalConflicts: nextConflicts };
    }),

  setPinnedRootPath: (pinnedRootPath) => set({ pinnedRootPath }),

  setExternalConflict: (filePath, diskSha256) =>
    set((state) => {
      const key = normalizeFsPath(filePath);
      if (!key) return state;
      return {
        externalConflicts: {
          ...state.externalConflicts,
          [key]: { diskSha256, detectedAt: Date.now() },
        },
      };
    }),

  clearExternalConflict: (filePath) =>
    set((state) => {
      const key = normalizeFsPath(filePath);
      if (!key || !(key in state.externalConflicts)) return state;
      const next = { ...state.externalConflicts };
      delete next[key];
      return { externalConflicts: next };
    }),

  setDoc: (next) =>
    set((state) => {
      const nextDoc = typeof next === "function" ? next(state.doc) : next;
      if (nextDoc === state.doc) {
        return state;
      }
      const contentChanged = nextDoc.content !== state.doc.content;
      const nextOutline = contentChanged
        ? extractLatexOutline(nextDoc.content)
        : state.outline;
      const nextDirty = computeDirty(nextDoc, state.savedContent);
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          doc: nextDoc,
          isDirty: nextDirty,
          outline: nextOutline,
        }),
      );
      return {
        openTabs,
        doc: nextDoc,
        isDirty: nextDirty,
        ...(contentChanged ? { outline: nextOutline } : {}),
      };
    }),

  setSavedContent: (savedContent) =>
    set((state) => {
      const nextDirty = computeDirty(state.doc, savedContent);
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          savedContent,
          isDirty: nextDirty,
        }),
      );
      return {
        openTabs,
        savedContent,
        isDirty: nextDirty,
      };
    }),
  markActiveTabSynced: (savedContent, sha256) =>
    set((state) => {
      const nextDoc =
        sha256 && sha256 !== state.doc.sha256
          ? { ...state.doc, sha256 }
          : state.doc;
      const nextDirty = computeDirty(nextDoc, savedContent);
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          doc: nextDoc,
          savedContent,
          isDirty: nextDirty,
        }),
      );
      return {
        openTabs,
        doc: nextDoc,
        savedContent,
        isDirty: nextDirty,
      };
    }),

  bumpDocSession: () =>
    set((state) => ({ docSessionId: state.docSessionId + 1 })),

  setCursor: (next) =>
    set((state) => {
      const nextCursor = typeof next === "function" ? next(state.cursor) : next;
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          cursor: nextCursor,
        }),
      );
      return {
        openTabs,
        cursor: nextCursor,
      };
    }),

  setDirectoryListing: (currentDir, entries) => set({ currentDir, entries }),

  setProjectAssets: (projectAssets) => set({ projectAssets }),

  setBilingualMode: (bilingualMode) =>
    set((state) => {
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({ ...tab, bilingualMode }),
      );
      return { openTabs, bilingualMode };
    }),

  setArabicDigits: (arabicDigits) =>
    set((state) => {
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({ ...tab, arabicDigits }),
      );
      return { openTabs, arabicDigits };
    }),

  setDroppedImages: (droppedImages) => set({ droppedImages }),

  setSaveAsPath: (saveAsPath) => set({ saveAsPath }),

  setEphemeralVisualPage: (relPath, generatedLatex, spec) =>
    set((state) => {
      const nextPages = {
        ...state.ephemeralVisualPages,
        [relPath]: generatedLatex,
      };
      const nextSpecs = spec
        ? {
            ...state.ephemeralVisualSpecs,
            [spec.id]: spec,
          }
        : state.ephemeralVisualSpecs;
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          ephemeralVisualPages: nextPages,
          ephemeralVisualSpecs: nextSpecs,
        }),
      );
      return {
        openTabs,
        ephemeralVisualPages: nextPages,
        ...(spec ? { ephemeralVisualSpecs: nextSpecs } : {}),
      };
    }),

  replaceEphemeralVisualPages: (ephemeralVisualPages, ephemeralVisualSpecs) =>
    set((state) => {
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          ephemeralVisualPages,
          ephemeralVisualSpecs,
        }),
      );
      return { openTabs, ephemeralVisualPages, ephemeralVisualSpecs };
    }),

  clearEphemeralVisualSpecs: () =>
    set((state) => {
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          ephemeralVisualSpecs: {},
        }),
      );
      return { openTabs, ephemeralVisualSpecs: {} };
    }),

  setEphemeralBibTex: (ephemeralBibTex) =>
    set((state) => {
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({
          ...tab,
          ephemeralBibTex,
        }),
      );
      return { openTabs, ephemeralBibTex };
    }),

  toggleLineEnding: () => {
    const prev = get().doc;
    const nextEnding: LineEnding = prev.lineEnding === "LF" ? "CRLF" : "LF";
    set((state) => {
      const nextDoc = { ...state.doc, lineEnding: nextEnding };
      const { openTabs } = updateActiveTabInList(
        state.openTabs,
        state.activeTabId,
        (tab) => ({ ...tab, doc: nextDoc }),
      );
      return {
        openTabs,
        doc: nextDoc,
      };
    });
    return nextEnding;
  },
}));
