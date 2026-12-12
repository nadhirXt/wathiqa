import { create } from "zustand";
import type { VisualPageSpec } from "../../packages/transpilers/index.ts";
import type { CursorStatus } from "../editor/CodeMirrorPane.tsx";
import {
  extractLatexOutline,
  type LatexOutline,
} from "../editor/outline/latexOutline.ts";
import type {
  ArabicDigitsMode,
  BilingualDocMode,
} from "../editor/visual/latexBilingual.ts";
import type { DirEntryItem, LineEnding, TexDocument } from "../fsClient.ts";
import type { ProjectCompletionAssets } from "../texEnvClient.ts";

export const DEFAULT_DOCUMENT_TEMPLATE = `% !TEX program = lualatex
\\documentclass[12pt,a4paper]{article}

\\usepackage{amsmath}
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

export interface DocumentStoreState {
  docSessionId: number;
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

  setDoc: (next: TexDocument | ((prev: TexDocument) => TexDocument)) => void;
  setSavedContent: (content: string) => void;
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
  toggleLineEnding: () => LineEnding;
}

const INITIAL_DOC = createInitialTexDocument();

export const useDocumentStore = create<DocumentStoreState>((set, get) => ({
  docSessionId: 1,
  doc: INITIAL_DOC,
  savedContent: DEFAULT_DOCUMENT_TEMPLATE,
  isDirty: true,
  outline: extractLatexOutline(DEFAULT_DOCUMENT_TEMPLATE),
  cursor: {
    line: 1,
    column: 1,
    direction: "ltr",
  },
  currentDir: "",
  entries: [],
  projectAssets: {
    bibEntries: [],
    images: [],
    texFiles: [],
  },
  bilingualMode: "auto",
  arabicDigits: "western",
  droppedImages: [],
  saveAsPath: "",
  ephemeralVisualPages: {},
  ephemeralVisualSpecs: {},

  setDoc: (next) =>
    set((state) => {
      const nextDoc = typeof next === "function" ? next(state.doc) : next;
      if (nextDoc === state.doc) {
        return state;
      }
      const contentChanged = nextDoc.content !== state.doc.content;
      return {
        doc: nextDoc,
        isDirty: computeDirty(nextDoc, state.savedContent),
        ...(contentChanged
          ? { outline: extractLatexOutline(nextDoc.content) }
          : {}),
      };
    }),

  setSavedContent: (savedContent) =>
    set((state) => ({
      savedContent,
      isDirty: computeDirty(state.doc, savedContent),
    })),

  bumpDocSession: () =>
    set((state) => ({ docSessionId: state.docSessionId + 1 })),

  setCursor: (next) =>
    set((state) => ({
      cursor: typeof next === "function" ? next(state.cursor) : next,
    })),

  setDirectoryListing: (currentDir, entries) => set({ currentDir, entries }),

  setProjectAssets: (projectAssets) => set({ projectAssets }),

  setBilingualMode: (bilingualMode) => set({ bilingualMode }),

  setArabicDigits: (arabicDigits) => set({ arabicDigits }),

  setDroppedImages: (droppedImages) => set({ droppedImages }),

  setSaveAsPath: (saveAsPath) => set({ saveAsPath }),

  setEphemeralVisualPage: (relPath, generatedLatex, spec) =>
    set((state) => ({
      ephemeralVisualPages: {
        ...state.ephemeralVisualPages,
        [relPath]: generatedLatex,
      },
      ...(spec
        ? {
            ephemeralVisualSpecs: {
              ...state.ephemeralVisualSpecs,
              [spec.id]: spec,
            },
          }
        : {}),
    })),

  replaceEphemeralVisualPages: (ephemeralVisualPages, ephemeralVisualSpecs) =>
    set({ ephemeralVisualPages, ephemeralVisualSpecs }),

  clearEphemeralVisualSpecs: () => set({ ephemeralVisualSpecs: {} }),

  toggleLineEnding: () => {
    const prev = get().doc;
    const nextEnding: LineEnding = prev.lineEnding === "LF" ? "CRLF" : "LF";
    set((state) => ({
      doc: { ...state.doc, lineEnding: nextEnding },
    }));
    return nextEnding;
  },
}));
