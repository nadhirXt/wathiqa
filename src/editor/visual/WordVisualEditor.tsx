import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type {
  CustomTikzHeadingsMap,
  ThemePaletteConfig,
  TikzEmbeddedPayload,
  TikzHeadingLevel,
  WathiqaFigureSpec,
} from "../../../packages/transpilers/index.ts";
import { TikzSvgInlinePreview } from "../../canvas/TikzSvgInlinePreview.tsx";
import { ColorPalettePicker } from "../../components/ColorPalettePicker.tsx";
import { IconPalette, IconTikz } from "../../components/UiIcons.tsx";
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";
import type { BibEntrySummary } from "../../texEnvClient.ts";
import { extractDocumentLatexContext } from "../intellisense/documentContext.ts";
import {
  getVisualBackslashSuggestions,
  getVisualSlashSuggestions,
  type VisualBackslashSuggestion,
} from "../intellisense/latexCatalog.ts";
import {
  insertIntoActiveMathInput,
  setPendingInlineMathAutoEdit,
} from "../math/activeMathInput.ts";
import {
  isInlineEquationKind,
  isNumberedEquationKind,
  parseLatexEquation,
  type MathEquationKind,
} from "../math/mathEquationModel.ts";
import {
  buildAbstractNodes,
  type AbstractPresetMode,
} from "./latexAbstract.ts";
import {
  computeVisualPageLabels,
  parsePageNumberingLatex,
  type PageNumberingSwitch,
} from "./latexPageNumbering.ts";
import type { LatexOutline } from "../outline/latexOutline.ts";
import type { DocumentClassInfo } from "./latexDocumentActions.ts";
import {
  latexToTiptapDoc,
  tiptapDocToLatex,
  type LatexDocumentEnvelope,
  type SmartBlockKind,
  type TiptapJsonNode,
} from "./latexTiptapCodec.ts";
import { createWathiqaTiptapExtensions } from "./tiptapExtensions.ts";
import {
  type WordPageGeometry,
  VisualEditorContext,
} from "./VisualNodeViews.tsx";
import { type DocumentLayoutUpdate, WordRibbon } from "./WordRibbon.tsx";
import { useUiStore } from "../../stores/useUiStore.ts";

export interface WordVisualEditorHandle {
  jumpToLine: (lineNumber: number) => void;
  insertLatexBlockAtCursor: (latexBlock: string) => void;
  insertEquation: (rawLatex: string, kind: MathEquationKind) => void;
  insertMathSymbol: (payload: {
    latex: string;
    cursorOffset: number;
    isStructure: boolean;
    pkg?: "amsmath" | "amssymb";
  }) => void;
  insertNativeTable: () => void;
  focus: () => void;
}

import type {
  ArabicDigitsMode,
  BilingualDocMode,
  BilingualLanguageCode,
} from "./latexBilingual.ts";

function extractDocBodySlice(source: string): string | null {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let offset = 0;
  for (const line of lines) {
    let commentStart = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "%") {
        let bs = 0;
        let j = i - 1;
        while (j >= 0 && line[j] === "\\") {
          bs++;
          j--;
        }
        if (bs % 2 === 0) {
          commentStart = i;
          break;
        }
      }
    }
    const idx = line.slice(0, commentStart).indexOf("\\begin{document}");
    if (idx !== -1) {
      return normalized.slice(offset + idx);
    }
    offset += line.length + 1;
  }
  return null;
}

export interface WordVisualEditorProps {
  docSessionId: number;
  value: string;
  projectTexPath: string | null;
  uiLang: UiLang;
  hasChapters: boolean;
  docClassInfo: DocumentClassInfo;
  chapterCount: number;
  outline: LatexOutline;
  availableFonts: readonly string[];
  activeDocFont: string;
  availableArabicFonts: readonly string[];
  activeArabicFont: string;
  bilingualMode: BilingualDocMode;
  effectiveMainLang: BilingualLanguageCode;
  arabicDigits: ArabicDigitsMode;
  activeMarginsCm?: number;
  activeMargins4Cm?: { top: number; bottom: number; left: number; right: number };
  activePaperSize?: "a4paper" | "letterpaper";
  activeLineSpacing?: "single" | "onehalf" | "double";
  themePalette?: ThemePaletteConfig;
  themeColorRegistry?: {
    nameToHex: Record<string, string>;
    hexToName: Record<string, string>;
  };
  bibEntries: readonly BibEntrySummary[];
  fullPageMode: boolean;
  onChange: (nextLatex: string) => void;
  onCursorLineChange?: (line: number) => void;
  onEnsurePackages?: (packages: readonly string[]) => void;
  onInjectEssentialPackages?: () => void;
  onChangeDocumentFont: (fontName: string) => void;
  onHoverPreviewFont?: (fontName: string | null) => void;
  onChangeArabicFont: (fontName: string) => void;
  onChangeBilingualSettings: (patch: {
    mode?: BilingualDocMode;
    digits?: ArabicDigitsMode;
  }) => void;
  onChangeDocumentLayout: (patch: DocumentLayoutUpdate) => void;
  onUpdateTitleMeta: (meta: { title?: string; author?: string; date?: string }) => void;
  onOpenThemeTab?: () => void;
  uiMode?: "simple" | "pro";
  onOpenHeadingsStyleCard?: () => void;
  onOpenTikzStudio?: () => void;
  onOpenPdfPreview?: () => void;
  onJumpToLine?: (line: number) => void;
  onSwitchToCodeMode?: () => void;
  onOpenCoverPageStudio?: () => void;
  onEditCoverCode?: () => void;
  customTikzHeadings?: CustomTikzHeadingsMap;
  onOpenTikzHeadingStudio?: (level: TikzHeadingLevel) => void;
  onEditTikzBlock?: (
    payload: TikzEmbeddedPayload,
    commitLatex: (nextLatex: string) => void,
  ) => void;
  onOpenImageTool: () => void;
  onOpenAdvancedTableTool: () => void;
  showMathSymbols?: boolean;
  onToggleMathSymbols?: () => void;
  onOpenMathEquationModal?: (opts?: {
    initialRawLatex?: string;
    initialKind?: MathEquationKind;
    commitLatex?: (nextRawLatex: string, kind: MathEquationKind) => void;
  }) => void;
  onDropImageFiles?: (files: FileList) => void;
}

interface FloatingTriggerMenuState {
  kind: "slash" | "backslash";
  query: string;
  from: number;
  to: number;
  top: number;
  left: number;
}

type TriggerMenuItem =
  | {
      kind: "slash";
      id: string;
      title: string;
      hint: string;
    }
  | {
      kind: "backslash";
      suggestion: VisualBackslashSuggestion;
    };

function stripSnippetPlaceholders(snippet: string): string {
  let out = snippet.replace(/\$\{(\d+):([^}]*)\}/g, "$2");
  out = out.replace(/\$\{(\d+)\}/g, "");
  return out;
}

function defaultRawLatexForSmartBlock(kind: SmartBlockKind): string {
  switch (kind) {
    case "maketitle":
      return "\\maketitle";
    case "toc":
      return "\\tableofcontents";
    case "lof":
      return "\\listoffigures";
    case "lot":
      return "\\listoftables";
    case "pagebreak":
      return "\\newpage";
    case "appendix":
      return "\\appendix";
    case "vspace":
      return "\\vspace{1cm}";
    case "pagenumbering":
      return "\\pagenumbering{arabic}";
    case "bibliography":
      return "\\bibliographystyle{apalike}\n\\bibliography{references}";
  }
}

function getAppendixLabel(indexZeroBased: number, uiLang: UiLang): string {
  const letter = String.fromCharCode(65 + (indexZeroBased % 26));
  if (uiLang === "ar") return `الملحق ${letter}`;
  if (uiLang === "en") return `Appendix ${letter}`;
  return `Annexe ${letter}`;
}

function getAppendixBodyPlaceholder(uiLang: UiLang): string {
  if (uiLang === "ar") return "أضف محتوى الملحق هنا.";
  if (uiLang === "en") return "Add appendix content here.";
  return "Contenu de l'annexe…";
}

function resolveLineFromSelection(
  editor: ReturnType<typeof useEditor>,
  fallbackLine: number,
): number {
  if (!editor) return fallbackLine;
  const { $from } = editor.state.selection;
  const topNode = $from.depth >= 1 ? $from.node(1) : null;
  const srcLine = topNode?.attrs?.sourceLine;
  return typeof srcLine === "number" && srcLine >= 1 ? srcLine : fallbackLine;
}

export const WordVisualEditor = memo(
  forwardRef<WordVisualEditorHandle, WordVisualEditorProps>(
    function WordVisualEditor(
  {
    docSessionId,
    value,
    projectTexPath,
    uiLang,
    hasChapters,
    docClassInfo,
    chapterCount,
    outline,
    availableFonts,
    activeDocFont,
    availableArabicFonts,
    activeArabicFont,
    bilingualMode,
    effectiveMainLang,
    arabicDigits,
    activeMarginsCm,
    activeMargins4Cm,
    activePaperSize,
    activeLineSpacing,
    themePalette,
    themeColorRegistry,
    bibEntries,
    fullPageMode,
    onChange,
    onCursorLineChange,
    onEnsurePackages,
    onInjectEssentialPackages,
    onChangeDocumentFont,
    onHoverPreviewFont,
    onChangeArabicFont,
    onChangeBilingualSettings,
    onChangeDocumentLayout,
    onUpdateTitleMeta,
    onOpenThemeTab,
    uiMode = "pro",
    onOpenHeadingsStyleCard,
    onOpenTikzStudio,
    onOpenPdfPreview,
    onJumpToLine,
    onSwitchToCodeMode,
    onOpenCoverPageStudio,
    onEditCoverCode,
    customTikzHeadings,
    onOpenTikzHeadingStudio,
    onEditTikzBlock,
    onOpenImageTool,
    onOpenAdvancedTableTool,
    showMathSymbols,
    onToggleMathSymbols,
    onOpenMathEquationModal,
    onDropImageFiles,
  },
  ref,
) {
  const t = UI_TRANSLATIONS[uiLang];
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const [pageGridEnabled, setPageGridEnabled] = useState<boolean>(false);
  const [pageGridStepCm, setPageGridStepCm] = useState<0.5 | 1>(0.5);
  const [observedPageHeightPx, setObservedPageHeightPx] = useState<number>(1123);
  const [pageNumSwitches, setPageNumSwitches] = useState<PageNumberingSwitch[]>([]);
  const [numberedEqPositions, setNumberedEqPositions] = useState<number[]>([]);
  const [activeHeading, setActiveHeading] = useState<{
    level: TikzHeadingLevel;
    text: string;
    starred: boolean;
    addToToc: boolean;
  } | null>(null);
  const lastEmittedLatexRef = useRef<string>(value);
  const onChangeRef = useRef(onChange);
  const onCursorLineChangeRef = useRef(onCursorLineChange);
  const effectiveMainLangRef = useRef<BilingualLanguageCode>(effectiveMainLang);
  const themeColorRegistryRef = useRef(themeColorRegistry);
  onChangeRef.current = onChange;
  onCursorLineChangeRef.current = onCursorLineChange;
  effectiveMainLangRef.current = effectiveMainLang;
  themeColorRegistryRef.current = themeColorRegistry;

  const initialParsedValueRef = useRef<string>(value);
  const initialParsed = useMemo(() => {
    initialParsedValueRef.current = value;
    return latexToTiptapDoc(value, { nameToHex: themeColorRegistry?.nameToHex });
  }, [docSessionId]);
  const initialParsedRef = useRef(initialParsed);
  initialParsedRef.current = initialParsed;
  const envelopeRef = useRef<LatexDocumentEnvelope>(initialParsed.envelope);
  const [envelopeMeta, setEnvelopeMeta] = useState<LatexDocumentEnvelope>(
    initialParsed.envelope,
  );
  const [headerTitle, setHeaderTitle] = useState(initialParsed.envelope.titlePreview.title);
  const [headerAuthor, setHeaderAuthor] = useState(initialParsed.envelope.titlePreview.author);
  const [headerDate, setHeaderDate] = useState(initialParsed.envelope.titlePreview.date);
  const headerTitleRef = useRef<HTMLInputElement | null>(null);
  const headerAuthorRef = useRef<HTMLInputElement | null>(null);
  const headerDateRef = useRef<HTMLInputElement | null>(null);

  const [triggerMenu, setTriggerMenu] = useState<FloatingTriggerMenuState | null>(
    null,
  );
  const [selectedMenuIdx, setSelectedMenuIdx] = useState(0);
  const triggerMenuRef = useRef<FloatingTriggerMenuState | null>(null);
  const selectedMenuIdxRef = useRef(0);
  const menuItemsRef = useRef<TriggerMenuItem[]>([]);
  const executeMenuItemRef = useRef<(item: TriggerMenuItem) => void>(() => {});

  const docLatexCtx = useMemo(() => extractDocumentLatexContext(value), [value]);
  const hasMaketitleBlock = useMemo(
    () => /^[^%\n]*\\maketitle\b/m.test(value),
    [value],
  );
  const hasVisualCoverInput = useMemo(
    () =>
      /\\input\s*\{\s*(?:\.wathiqa\/wathiqa-page-cover\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-cover\.tex)\s*\}/.test(
        value,
      ),
    [value],
  );

  const menuItems: TriggerMenuItem[] = useMemo(() => {
    if (!triggerMenu) return [];
    if (triggerMenu.kind === "slash") {
      return getVisualSlashSuggestions(triggerMenu.query, uiLang).map((s) => ({
        kind: "slash",
        id: s.id,
        title: s.title,
        hint: s.hint,
      }));
    }
    return getVisualBackslashSuggestions(
      triggerMenu.query,
      uiLang,
      docLatexCtx.customCommands,
      25,
    ).map((suggestion) => ({
      kind: "backslash",
      suggestion,
    }));
  }, [docLatexCtx.customCommands, triggerMenu, uiLang]);

  useEffect(() => {
    triggerMenuRef.current = triggerMenu;
    menuItemsRef.current = menuItems;
    setSelectedMenuIdx(0);
    selectedMenuIdxRef.current = 0;
  }, [triggerMenu, menuItems]);

  useEffect(() => {
    selectedMenuIdxRef.current = selectedMenuIdx;
  }, [selectedMenuIdx]);

  const extensions = useMemo(() => createWathiqaTiptapExtensions(), []);

  const editor = useEditor(
    {
      extensions,
      content: initialParsed.doc,
      immediatelyRender: false,
      editorProps: {
        attributes: {
          class: "wq-tiptap-prosemirror",
          spellcheck: "true",
        },
        handleKeyDown(_view, event) {
          const activeMenu = triggerMenuRef.current;
          const items = menuItemsRef.current;
          if (!activeMenu || items.length === 0) {
            return false;
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSelectedMenuIdx((selectedMenuIdxRef.current + 1) % items.length);
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSelectedMenuIdx(
              (selectedMenuIdxRef.current - 1 + items.length) % items.length,
            );
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const picked = items[selectedMenuIdxRef.current] ?? items[0];
            if (picked) {
              executeMenuItemRef.current(picked);
            }
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setTriggerMenu(null);
            return true;
          }
          return false;
        },
      },
      onUpdate({ editor: ed }) {
        const json = ed.getJSON() as TiptapJsonNode;
        const nextLatex = tiptapDocToLatex(json, envelopeRef.current, {
          mainDocumentLang: effectiveMainLangRef.current,
          hexToNamedColor: themeColorRegistryRef.current?.hexToName,
        });
        lastEmittedLatexRef.current = nextLatex;
        onChangeRef.current(nextLatex);
      },
      onSelectionUpdate({ editor: ed }) {
        if (onCursorLineChangeRef.current) {
          const line = resolveLineFromSelection(
            ed,
            Math.max(1, envelopeRef.current.preambleLineCount + 1),
          );
          onCursorLineChangeRef.current(line);
        }

        const { from, empty } = ed.state.selection;
        if (!empty) {
          setTriggerMenu(null);
          return;
        }
        const $from = ed.state.selection.$from;
        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          "\n",
          "\ufffc",
        );

        const bsMatch = /(?:^|[\s(])(\\([A-Za-z@*]*))$/.exec(textBefore);
        const slMatch = !bsMatch
          ? /(?:^|\s)(\/([A-Za-zÀ-ÿ0-9\u0600-\u06FF_-]*))$/.exec(textBefore)
          : null;

        if (!bsMatch && !slMatch) {
          setTriggerMenu(null);
          return;
        }

        const coords = ed.view.coordsAtPos(from);
        const containerRect = scrollContainerRef.current?.getBoundingClientRect();
        const top = containerRect
          ? Math.max(
              16,
              coords.bottom -
                containerRect.top +
                (scrollContainerRef.current?.scrollTop ?? 0) +
                6,
            )
          : coords.bottom + 6;
        const left = containerRect
          ? Math.max(
              16,
              Math.min(containerRect.width - 330, coords.left - containerRect.left),
            )
          : coords.left;

        if (bsMatch) {
          const token = bsMatch[1]!;
          setTriggerMenu({
            kind: "backslash",
            query: bsMatch[2] ?? "",
            from: from - token.length,
            to: from,
            top,
            left,
          });
        } else if (slMatch) {
          const token = slMatch[1]!;
          setTriggerMenu({
            kind: "slash",
            query: slMatch[2] ?? "",
            from: from - token.length,
            to: from,
            top,
            left,
          });
        }
      },
    },
    [docSessionId],
  );

  const syncedEditorRef = useRef<typeof editor>(null);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (syncedEditorRef.current !== editor) {
      syncedEditorRef.current = editor;
      if (value === initialParsedValueRef.current) {
        envelopeRef.current = initialParsedRef.current.envelope;
        setEnvelopeMeta(initialParsedRef.current.envelope);
        lastEmittedLatexRef.current = value;
        return;
      }
    }
    if (value === lastEmittedLatexRef.current) {
      return;
    }
    const nextBodySlice = extractDocBodySlice(value);
    const prevBodySlice = extractDocBodySlice(lastEmittedLatexRef.current);
    const parsed = latexToTiptapDoc(value, {
      nameToHex: themeColorRegistryRef.current?.nameToHex,
    });
    if (nextBodySlice !== null && nextBodySlice === prevBodySlice) {
      envelopeRef.current = {
        ...envelopeRef.current,
        hasBom: parsed.envelope.hasBom,
        lineEnding: parsed.envelope.lineEnding,
        preamblePrefix: parsed.envelope.preamblePrefix,
        preambleLineCount: parsed.envelope.preambleLineCount,
        titlePreview: parsed.envelope.titlePreview,
        detectedMainLang: parsed.envelope.detectedMainLang,
        supportsBabelBidi: parsed.envelope.supportsBabelBidi,
      };
      setEnvelopeMeta(envelopeRef.current);
      lastEmittedLatexRef.current = value;
      return;
    }
    envelopeRef.current = parsed.envelope;
    setEnvelopeMeta(parsed.envelope);
    lastEmittedLatexRef.current = value;
    editor.commands.setContent(parsed.doc, { emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    if (document.activeElement !== headerTitleRef.current) {
      setHeaderTitle(envelopeMeta.titlePreview.title);
    }
  }, [envelopeMeta.titlePreview.title]);

  useEffect(() => {
    if (document.activeElement !== headerAuthorRef.current) {
      setHeaderAuthor(envelopeMeta.titlePreview.author);
    }
  }, [envelopeMeta.titlePreview.author]);

  useEffect(() => {
    if (document.activeElement !== headerDateRef.current) {
      setHeaderDate(envelopeMeta.titlePreview.date);
    }
  }, [envelopeMeta.titlePreview.date]);

  const addNextAppendixHeading = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    const doc = editor.state.doc;
    let appendixPos = -1;
    let insertPos = doc.content.size;
    let headingCountAfter = 0;

    doc.forEach((child, offset) => {
      if (child.type.name === "smartBlock" && child.attrs.kind === "appendix") {
        appendixPos = offset;
      } else if (appendixPos !== -1) {
        if (child.type.name === "smartBlock" && child.attrs.kind === "bibliography") {
          insertPos = Math.min(insertPos, offset);
        } else if (
          child.type.name === "heading" &&
          (child.attrs.level === 1 || child.attrs.command === "chapter" || child.attrs.command === "section")
        ) {
          headingCountAfter++;
        }
      }
    });

    const cmd = docClassInfo.supportsChapters ? "chapter" : "section";
    const titleText = getAppendixLabel(headingCountAfter, uiLang);
    const bodyText = getAppendixBodyPlaceholder(uiLang);

    editor
      .chain()
      .focus()
      .insertContentAt(insertPos, [
        {
          type: "heading",
          attrs: { level: 1, command: cmd, starred: false },
          content: [{ type: "text", text: titleText }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: bodyText }],
        },
      ])
      .setTextSelection(insertPos + 1 + titleText.length)
      .run();
  }, [docClassInfo.supportsChapters, editor, uiLang]);

  const insertAppendixSmart = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    let hasAppendix = false;
    editor.state.doc.forEach((child) => {
      if (child.type.name === "smartBlock" && child.attrs.kind === "appendix") {
        hasAppendix = true;
      }
    });
    if (hasAppendix) {
      addNextAppendixHeading();
      return;
    }

    const cmd = docClassInfo.supportsChapters ? "chapter" : "section";
    const titleText = getAppendixLabel(0, uiLang);
    const bodyText = getAppendixBodyPlaceholder(uiLang);
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: "smartBlock",
          attrs: { kind: "pagebreak", rawLatex: "\\clearpage" },
        },
        {
          type: "smartBlock",
          attrs: { kind: "appendix", rawLatex: "\\appendix" },
        },
        {
          type: "heading",
          attrs: { level: 1, command: cmd, starred: false },
          content: [{ type: "text", text: titleText }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: bodyText }],
        },
      ])
      .run();
  }, [addNextAppendixHeading, docClassInfo.supportsChapters, editor, uiLang]);

  const insertVerticalSpace = useCallback(
    (rawLatex: string) => {
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .insertContent({
          type: "smartBlock",
          attrs: { kind: "vspace", rawLatex },
        })
        .run();
    },
    [editor],
  );

  const insertHorizontalSpace = useCallback(
    (rawLatex: string) => {
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .insertContent({
          type: "inlineLatexRaw",
          attrs: { rawLatex },
        })
        .run();
    },
    [editor],
  );

  const insertPageNumbering = useCallback(
    (rawLatex: string) => {
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .insertContent({
          type: "smartBlock",
          attrs: { kind: "pagenumbering", rawLatex },
        })
        .run();
    },
    [editor],
  );

  const applyFrontMatterBodyNumbering = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    let hasRomanAtTop = false;
    const firstChild = editor.state.doc.firstChild;
    if (
      firstChild &&
      firstChild.type.name === "smartBlock" &&
      firstChild.attrs.kind === "pagenumbering"
    ) {
      hasRomanAtTop = true;
    }
    const chain = editor.chain().focus();
    if (!hasRomanAtTop) {
      chain.insertContentAt(0, {
        type: "smartBlock",
        attrs: { kind: "pagenumbering", rawLatex: "\\pagenumbering{roman}" },
      });
    }
    chain
      .insertContent([
        {
          type: "smartBlock",
          attrs: { kind: "pagebreak", rawLatex: "\\clearpage" },
        },
        {
          type: "smartBlock",
          attrs: { kind: "pagenumbering", rawLatex: "\\pagenumbering{arabic}" },
        },
      ])
      .run();
  }, [editor]);

  const insertAbstractPreset = useCallback(
    (mode: AbstractPresetMode, includeKeywords: boolean) => {
      if (!editor || editor.isDestroyed) return;
      const isBookClass = docClassInfo.docClass === "book";
      const nodes = buildAbstractNodes(mode, { includeKeywords, isBookClass });
      editor.chain().focus().insertContent(nodes).run();
    },
    [docClassInfo.docClass, editor],
  );

  const insertEqRef = useCallback(
    (label: string) => {
      if (!editor || editor.isDestroyed || !label.trim()) return;
      onEnsurePackages?.(["amsmath"]);
      editor
        .chain()
        .focus()
        .insertContent({
          type: "inlineLatexRaw",
          attrs: { rawLatex: `\\eqref{${label.trim()}}` },
        })
        .run();
    },
    [editor, onEnsurePackages],
  );

  const insertSmartBlockNode = useCallback(
    (kind: SmartBlockKind) => {
      if (!editor || editor.isDestroyed) return;
      if (kind === "appendix") {
        insertAppendixSmart();
        return;
      }
      if (kind === "bibliography") {
        let hasBib = false;
        editor.state.doc.forEach((child) => {
          if (child.type.name === "smartBlock" && child.attrs.kind === "bibliography") {
            hasBib = true;
          }
        });
        if (hasBib) {
          useUiStore.getState().setShowBibManager(true);
          return;
        }
      }
      editor
        .chain()
        .focus()
        .insertContent({
          type: "smartBlock",
          attrs: { kind, rawLatex: defaultRawLatexForSmartBlock(kind) },
        })
        .run();
    },
    [editor, insertAppendixSmart],
  );

  const insertCalloutBox = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "tcolorbox",
          rawLatex:
            "\\begin{tcolorbox}[title=Remarque]\n  Votre texte ici.\n\\end{tcolorbox}",
        },
      })
      .run();
    onEnsurePackages?.(["tcolorbox"]);
  }, [editor, onEnsurePackages]);

  const insertAcademicTheorem = useCallback(
    (
      kind:
        | "theorem"
        | "definition"
        | "lemma"
        | "proposition"
        | "corollary"
        | "example"
        | "remark"
        | "proof",
    ) => {
      if (!editor || editor.isDestroyed) return;
      const bodyPlaceholder =
        kind === "proof"
          ? uiLang === "ar"
            ? "اكتب البرهان هنا."
            : uiLang === "en"
              ? "Write the proof here."
              : "Rédigez la démonstration ici."
          : uiLang === "ar"
            ? "اكتب النص هنا."
            : uiLang === "en"
              ? "Write the statement here."
              : "Énoncez le contenu ici.";
      editor
        .chain()
        .focus()
        .insertContent({
          type: "rawLatexBlock",
          attrs: {
            envName: kind,
            rawLatex: `\\begin{${kind}}\n  ${bodyPlaceholder}\n\\end{${kind}}`,
          },
        })
        .run();
      onEnsurePackages?.(["amsthm"]);
    },
    [editor, onEnsurePackages, uiLang],
  );

  const insertLink = useCallback(
    (url: string, text: string) => {
      if (!editor || editor.isDestroyed || !url.trim()) return;
      onEnsurePackages?.(["hyperref"]);
      const safeUrl = url.trim();
      const rawLatex = text.trim()
        ? `\\href{${safeUrl}}{${text.trim()}}`
        : `\\url{${safeUrl}}`;
      editor
        .chain()
        .focus()
        .insertContent({
          type: "inlineLatexRaw",
          attrs: { rawLatex },
        })
        .run();
    },
    [editor, onEnsurePackages],
  );

  const insertTwoColumns = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "minipage",
          rawLatex: [
            "\\noindent\\begin{minipage}[t]{0.48\\textwidth}",
            "  Colonne gauche.",
            "\\end{minipage}\\hfill",
            "\\begin{minipage}[t]{0.48\\textwidth}",
            "  Colonne droite.",
            "\\end{minipage}",
          ].join("\n"),
        },
      })
      .run();
  }, [editor]);

  const insertHorizontalRule = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "directive",
          rawLatex: "\\noindent\\rule{\\linewidth}{0.4pt}",
        },
      })
      .run();
  }, [editor]);

  const insertTheoremBox = useCallback(() => {
    insertAcademicTheorem("theorem");
  }, [insertAcademicTheorem]);

  const insertArabicBlock = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "otherlanguage",
          rawLatex:
            "\\begin{otherlanguage}{arabic}\n  اكتب فقرة عربية هنا.\n\\end{otherlanguage}",
        },
      })
      .run();
  }, [editor]);

  const insertCodeBlock = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "lstlisting",
          rawLatex: "\\begin{lstlisting}\n% Code\n\\end{lstlisting}",
        },
      })
      .run();
    onEnsurePackages?.(["listings"]);
  }, [editor, onEnsurePackages]);

  const insertRawBlock = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "",
          rawLatex: "% Code LaTeX libre\n",
        },
      })
      .run();
  }, [editor]);

  const insertFootnote = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "inlineLatexRaw",
        attrs: { rawLatex: "\\footnote{Texte de la note.}" },
      })
      .run();
  }, [editor]);

  const executeMenuItem = useCallback(
    (item: TriggerMenuItem) => {
      if (!editor || !triggerMenu) return;
      const range = { from: triggerMenu.from, to: triggerMenu.to };
      setTriggerMenu(null);

      if (item.kind === "slash") {
        editor.chain().focus().deleteRange(range).run();
        switch (item.id) {
          case "part":
            editor
              .chain()
              .focus()
              .setHeading({ level: 1 })
              .updateAttributes("heading", { level: 1, command: "part" })
              .run();
            break;
          case "chapter":
            editor
              .chain()
              .focus()
              .setHeading({ level: 1 })
              .updateAttributes("heading", { level: 1, command: "chapter" })
              .run();
            if (!docClassInfo.supportsChapters) {
              onChangeDocumentLayout({ docClass: "report" });
            }
            break;
          case "heading1":
            editor
              .chain()
              .focus()
              .setHeading({ level: docClassInfo.supportsChapters ? 2 : 1 })
              .updateAttributes("heading", {
                level: docClassInfo.supportsChapters ? 2 : 1,
                command: "section",
              })
              .run();
            break;
          case "heading2":
            editor
              .chain()
              .focus()
              .setHeading({ level: docClassInfo.supportsChapters ? 3 : 2 })
              .updateAttributes("heading", {
                level: docClassInfo.supportsChapters ? 3 : 2,
                command: "subsection",
              })
              .run();
            break;
          case "heading3":
            editor
              .chain()
              .focus()
              .setHeading({ level: docClassInfo.supportsChapters ? 4 : 3 })
              .updateAttributes("heading", {
                level: docClassInfo.supportsChapters ? 4 : 3,
                command: "subsubsection",
              })
              .run();
            break;
          case "paragraph":
            editor
              .chain()
              .focus()
              .setHeading({ level: 4 })
              .updateAttributes("heading", { level: 4, command: "paragraph" })
              .run();
            break;
          case "subparagraph":
            editor
              .chain()
              .focus()
              .setHeading({ level: 4 })
              .updateAttributes("heading", { level: 4, command: "subparagraph" })
              .run();
            break;
          case "bulletList":
            editor.chain().focus().toggleBulletList().run();
            break;
          case "orderedList":
            editor.chain().focus().toggleOrderedList().run();
            break;
          case "descriptionList":
            editor
              .chain()
              .focus()
              .insertContent({
                type: "descriptionList",
                content: [
                  {
                    type: "descriptionItem",
                    content: [
                      { type: "descriptionTerm", content: [{ type: "text", text: "Terme" }] },
                      {
                        type: "descriptionDetails",
                        content: [{ type: "text", text: "Définition du terme." }],
                      },
                    ],
                  },
                ],
              })
              .run();
            break;
          case "table":
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run();
            onEnsurePackages?.(["booktabs"]);
            break;
          case "image":
            onOpenImageTool();
            break;
          case "equation":
            editor
              .chain()
              .focus()
              .insertContent({
                type: "mathBlock",
                attrs: {
                  rawLatex: "\\begin{equation}\n  E = mc^2\n\\end{equation}",
                  envName: "equation",
                },
              })
              .run();
            break;
          case "quote":
            editor.chain().focus().toggleBlockquote().run();
            break;
          case "toc":
            insertSmartBlockNode("toc");
            break;
          case "lof":
            insertSmartBlockNode("lof");
            break;
          case "lot":
            insertSmartBlockNode("lot");
            break;
          case "pagebreak":
            insertSmartBlockNode("pagebreak");
            break;
          case "appendix":
            insertSmartBlockNode("appendix");
            break;
          case "vspace":
            insertVerticalSpace("\\vspace{1cm}");
            break;
          case "vfill":
            insertVerticalSpace("\\vfill");
            break;
          case "hspace":
            insertHorizontalSpace("\\hspace{1cm}");
            break;
          case "hfill":
            insertHorizontalSpace("\\hfill");
            break;
          case "bibliography":
            insertSmartBlockNode("bibliography");
            break;
          case "pagenumbering":
            insertPageNumbering("\\pagenumbering{roman}");
            break;
          case "abstract":
            insertAbstractPreset("fr-en", true);
            break;
          case "algorithm":
            useUiStore.getState().setShowAlgorithmModal(true);
            break;
          case "theorem":
            insertAcademicTheorem("theorem");
            break;
          case "definition":
            insertAcademicTheorem("definition");
            break;
          case "lemma":
            insertAcademicTheorem("lemma");
            break;
          case "proof":
            insertAcademicTheorem("proof");
            break;
          case "footnote":
            insertFootnote();
            break;
          case "callout":
            insertCalloutBox();
            break;
          case "arabicBlock":
            insertArabicBlock();
            break;
          case "codeBlock":
            insertCodeBlock();
            break;
          case "rawLatex":
            insertRawBlock();
            break;
          default:
            break;
        }
        return;
      }

      // Commande backslash `\`
      const sug = item.suggestion;
      const clean = stripSnippetPlaceholders(sug.snippet);
      editor.chain().focus().deleteRange(range).run();

      if (sug.pkg) {
        onEnsurePackages?.([sug.pkg]);
      }

      if (sug.name === "chapter" || sug.name === "part") {
        editor
          .chain()
          .focus()
          .setHeading({ level: 1 })
          .updateAttributes("heading", { level: 1, command: sug.name })
          .run();
        return;
      }
      if (sug.name === "section") {
        const lvl = docClassInfo.supportsChapters ? 2 : 1;
        editor
          .chain()
          .focus()
          .setHeading({ level: lvl })
          .updateAttributes("heading", { level: lvl, command: "section" })
          .run();
        return;
      }
      if (sug.name === "subsection") {
        const lvl = docClassInfo.supportsChapters ? 3 : 2;
        editor
          .chain()
          .focus()
          .setHeading({ level: lvl })
          .updateAttributes("heading", { level: lvl, command: "subsection" })
          .run();
        return;
      }
      if (sug.name === "subsubsection") {
        const lvl = docClassInfo.supportsChapters ? 4 : 3;
        editor
          .chain()
          .focus()
          .setHeading({ level: lvl })
          .updateAttributes("heading", { level: lvl, command: "subsubsection" })
          .run();
        return;
      }
      if (sug.name === "paragraph" || sug.name === "subparagraph") {
        editor
          .chain()
          .focus()
          .setHeading({ level: 4 })
          .updateAttributes("heading", { level: 4, command: sug.name })
          .run();
        return;
      }

      if (clean.startsWith("\\begin{")) {
        const isMath = /^\\begin\{(equation|align|gather|multline)/.test(clean);
        editor
          .chain()
          .focus()
          .insertContent({
            type: isMath ? "mathBlock" : "rawLatexBlock",
            attrs: { rawLatex: clean, envName: sug.name },
          })
          .run();
        return;
      }

      if (
        /\\(frac|dfrac|tfrac|sqrt|sum|prod|int|iint|lim|binom|mathbb|mathcal|text|alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|omega|leq|geq|neq|approx|infty|in|forall|exists|partial|nabla|times|cdot)/.test(
          clean,
        )
      ) {
        editor
          .chain()
          .focus()
          .insertContent({
            type: "inlineMath",
            attrs: { rawLatex: `$${clean}$` },
          })
          .run();
        return;
      }

      editor
        .chain()
        .focus()
        .insertContent({
          type: "inlineLatexRaw",
          attrs: { rawLatex: clean },
        })
        .run();
    },
    [
      docClassInfo.supportsChapters,
      editor,
      insertArabicBlock,
      insertCalloutBox,
      insertCodeBlock,
      insertFootnote,
      insertRawBlock,
      insertAbstractPreset,
      insertAcademicTheorem,
      insertHorizontalSpace,
      insertPageNumbering,
      insertSmartBlockNode,
      insertVerticalSpace,
      onChangeDocumentLayout,
      onEnsurePackages,
      onOpenImageTool,
      triggerMenu,
    ],
  );

  useEffect(() => {
    executeMenuItemRef.current = executeMenuItem;
  }, [executeMenuItem]);

  useImperativeHandle(
    ref,
    () => ({
      jumpToLine(lineNumber: number) {
        const container = scrollContainerRef.current;
        if (!container) return;
        const els = Array.from(
          container.querySelectorAll<HTMLElement>("[data-source-line]"),
        );
        let bestEl: HTMLElement | null = null;
        let bestLine = -1;
        for (const el of els) {
          const ln = Number.parseInt(el.dataset.sourceLine ?? "", 10);
          if (Number.isFinite(ln) && ln <= lineNumber && ln >= bestLine) {
            bestLine = ln;
            bestEl = el;
          }
        }
        const targetEl = bestEl ?? els[0] ?? null;
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
          targetEl.classList.add("wq-vis-jump-flash");
          window.setTimeout(() => {
            targetEl.classList.remove("wq-vis-jump-flash");
          }, 1200);
        }
      },
      insertLatexBlockAtCursor(latexBlock: string) {
        if (!editor || editor.isDestroyed) return;
        const parsed = latexToTiptapDoc(latexBlock.trim());
        const nodes = (parsed.doc.content ?? []).map((node) => ({
          ...node,
          attrs: node.attrs
            ? {
                ...node.attrs,
                origRaw: null,
                leadingSep: null,
                origFingerprint: null,
                sourceLine: null,
              }
            : undefined,
        }));
        if (nodes.length > 0) {
          editor.chain().focus().insertContent(nodes).run();
        }
      },
      insertEquation(rawLatex: string, kind: MathEquationKind) {
        if (!editor || editor.isDestroyed) return;
        if (isInlineEquationKind(kind)) {
          editor
            .chain()
            .focus()
            .insertContent({ type: "inlineMath", attrs: { rawLatex } })
            .run();
        } else {
          editor
            .chain()
            .focus()
            .insertContent({
              type: "mathBlock",
              attrs: { rawLatex, envName: kind },
            })
            .run();
        }
      },
      insertMathSymbol({ latex, cursorOffset, isStructure, pkg }) {
        if (pkg) {
          onEnsurePackages?.([pkg]);
        }
        if (insertIntoActiveMathInput(latex, cursorOffset)) {
          return;
        }
        if (!editor || editor.isDestroyed) return;
        const rawLatex = `$${latex}$`;
        if (isStructure) {
          // +1 pour le délimiteur ouvrant `$`
          setPendingInlineMathAutoEdit(rawLatex, cursorOffset + 1);
        }
        editor
          .chain()
          .focus()
          .insertContent({
            type: "inlineMath",
            attrs: { rawLatex },
          })
          .run();
      },
      insertNativeTable() {
        if (!editor || editor.isDestroyed) return;
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      },
      focus() {
        if (!editor || editor.isDestroyed) return;
        editor.commands.focus();
      },
    }),
    [editor, onEnsurePackages],
  );

  const openMenuAtCursor = useCallback(
    (kind: "slash" | "backslash") => {
      if (!editor || editor.isDestroyed) return;
      editor.chain().focus().insertContent(kind === "slash" ? "/" : "\\").run();
    },
    [editor],
  );

  const pageGeometry = useMemo<WordPageGeometry>(() => {
    const widthCm = activePaperSize === "letterpaper" ? 21.59 : 21.0;
    const heightCm = activePaperSize === "letterpaper" ? 27.94 : 29.7;
    const marginTopCm = activeMargins4Cm?.top ?? activeMarginsCm ?? 2.5;
    const marginBottomCm = activeMargins4Cm?.bottom ?? activeMarginsCm ?? 2.5;
    const marginLeftCm = activeMargins4Cm?.left ?? activeMarginsCm ?? 2.5;
    const marginRightCm = activeMargins4Cm?.right ?? activeMarginsCm ?? 2.5;
    const textWidthCm = Math.max(8, widthCm - marginLeftCm - marginRightCm);
    return {
      widthCm,
      heightCm,
      marginTopCm,
      marginBottomCm,
      marginLeftCm,
      marginRightCm,
      textWidthCm,
    };
  }, [activeMargins4Cm, activeMarginsCm, activePaperSize]);

  useEffect(() => {
    const el = pageContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateHeight = () => {
      setObservedPageHeightPx(el.clientHeight);
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [docSessionId]);

  const visualCtxValue = useMemo(
    () => ({
      projectTexPath,
      uiLang,
      hasChapters,
      outline,
      titlePreview: envelopeMeta.titlePreview,
      bibEntriesCount: bibEntries.length,
      bibEntries,
      themePalette,
      activeDocFont,
      pageGridEnabled,
      pageGridStepCm,
      pageGeometry,
      pageContainerRef,
      onTogglePageGrid: () => setPageGridEnabled((v) => !v),
      onUpdateTitleMeta,
      onJumpToLine,
      onOpenCoverPageStudio,
      onEditCoverCode,
      onOpenCodeWindow: onSwitchToCodeMode,
      onOpenBibManager: () => useUiStore.getState().setShowBibManager(true),
      onAddAppendixItem: addNextAppendixHeading,
      getEquationNumber: (pos: number) => {
        const idx = numberedEqPositions.indexOf(pos);
        return idx === -1 ? null : idx + 1;
      },
      onInsertEqRef: insertEqRef,
      onEditTikzBlock,
      onOpenMathEquationModal,
      onEnsurePackages,
    }),
    [
      activeDocFont,
      addNextAppendixHeading,
      bibEntries,
      envelopeMeta.titlePreview,
      hasChapters,
      insertEqRef,
      numberedEqPositions,
      onEditTikzBlock,
      onEnsurePackages,
      onJumpToLine,
      onOpenCoverPageStudio,
      onEditCoverCode,
      onOpenMathEquationModal,
      onSwitchToCodeMode,
      onUpdateTitleMeta,
      outline,
      pageGeometry,
      pageGridEnabled,
      pageGridStepCm,
      projectTexPath,
      themePalette,
      uiLang,
    ],
  );

  // Track active heading (part..subparagraph) for Word-style contextual heading bar + live TikZ preview
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const syncHeading = () => {
      if (!editor || editor.isDestroyed) return;
      if (!editor.isActive("heading")) {
        setActiveHeading(null);
        return;
      }
      const { $from } = editor.state.selection;
      const node = $from.parent;
      if (node.type.name !== "heading") {
        setActiveHeading(null);
        return;
      }
      const rawCmd = String(node.attrs.command ?? "");
      const valid: TikzHeadingLevel[] = [
        "part",
        "chapter",
        "section",
        "subsection",
        "subsubsection",
        "paragraph",
        "subparagraph",
      ];
      const fallbackCmd: TikzHeadingLevel = hasChapters
        ? node.attrs.level === 1
          ? "chapter"
          : node.attrs.level === 2
            ? "section"
            : node.attrs.level === 3
              ? "subsection"
              : "subsubsection"
        : node.attrs.level === 1
          ? "section"
          : node.attrs.level === 2
            ? "subsection"
            : node.attrs.level === 3
              ? "subsubsection"
              : "paragraph";
      const level: TikzHeadingLevel = valid.includes(rawCmd as TikzHeadingLevel)
        ? (rawCmd as TikzHeadingLevel)
        : fallbackCmd;
      setActiveHeading({
        level,
        text: node.textContent.trim() || "Titre",
        starred: Boolean(node.attrs.starred),
        addToToc: Boolean(node.attrs.starred && node.attrs.addToToc),
      });
    };
    syncHeading();
    editor.on("selectionUpdate", syncHeading);
    editor.on("update", syncHeading);
    return () => {
      editor.off("selectionUpdate", syncHeading);
      editor.off("update", syncHeading);
    };
  }, [editor, hasChapters]);

  const liveTikzHeadingPreviewSpec = useMemo<WathiqaFigureSpec | null>(() => {
    if (!activeHeading || !customTikzHeadings) return null;
    const baseSpec = customTikzHeadings[activeHeading.level];
    if (!baseSpec || baseSpec.nodes.length === 0) return null;
    const sampleNum = activeHeading.starred
      ? ""
      : activeHeading.level === "part"
        ? "I"
        : activeHeading.level === "chapter" || activeHeading.level === "section"
          ? "1"
          : activeHeading.level === "subsection"
            ? "1.1"
            : "1.1.1";
    return {
      ...baseSpec,
      nodes: baseSpec.nodes.map((n) => ({
        ...n,
        label: n.label
          .replace(/\{NUM\}/g, sampleNum)
          .replace(/\{TITRE\}/g, activeHeading.text),
      })),
    };
  }, [activeHeading, customTikzHeadings]);

  // Exact Word-style A4 (210mm -> ~794px) / Letter (216mm -> ~816px) page geometry & visible margins
  const PX_PER_CM = 37.795;
  const mTopPx = Math.round(pageGeometry.marginTopCm * PX_PER_CM);
  const mBottomPx = Math.round(pageGeometry.marginBottomCm * PX_PER_CM);
  const mLeftPx = Math.round(pageGeometry.marginLeftCm * PX_PER_CM);
  const mRightPx = Math.round(pageGeometry.marginRightCm * PX_PER_CM);
  const pageWidthPx = Math.round(pageGeometry.widthCm * PX_PER_CM);
  const pageMinHeightPx = Math.round(pageGeometry.heightCm * PX_PER_CM);
  const totalVisualPages = Math.max(
    1,
    Math.min(60, Math.ceil(Math.max(observedPageHeightPx, pageMinHeightPx) / pageMinHeightPx)),
  );

  // Recalculate numbered equations (1, 2, 3...) and page-numbering switches
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const syncEqAndPages = () => {
      if (!editor || editor.isDestroyed) return;
      const eqPositions: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "mathBlock") {
          const parsed = parseLatexEquation(
            String(node.attrs.rawLatex ?? ""),
            String(node.attrs.envName ?? "equation") as MathEquationKind,
          );
          if (isNumberedEquationKind(parsed.kind)) {
            eqPositions.push(pos);
          }
        }
      });
      setNumberedEqPositions((prev) =>
        prev.length === eqPositions.length && prev.every((v, i) => v === eqPositions[i])
          ? prev
          : eqPositions,
      );

      const pageEl = pageContainerRef.current;
      if (pageEl) {
        const pageRect = pageEl.getBoundingClientRect();
        const found: PageNumberingSwitch[] = [];
        pageEl.querySelectorAll<HTMLElement>("[data-pagenum-raw]").forEach((el) => {
          const raw = el.getAttribute("data-pagenum-raw") ?? "";
          const spec = parsePageNumberingLatex(raw);
          if (!spec) return;
          const relTop = Math.max(0, el.getBoundingClientRect().top - pageRect.top);
          const pageIndex = Math.max(1, Math.floor(relTop / pageMinHeightPx) + 1);
          found.push({ pageIndex, spec });
        });
        setPageNumSwitches(found);
      }
    };
    syncEqAndPages();
    editor.on("update", syncEqAndPages);
    return () => {
      editor.off("update", syncEqAndPages);
    };
  }, [editor, pageMinHeightPx, observedPageHeightPx]);

  const visualPageLabels = useMemo(
    () => computeVisualPageLabels(totalVisualPages, pageNumSwitches),
    [totalVisualPages, pageNumSwitches],
  );

  const pageBreakOffsets = useMemo(() => {
    if (totalVisualPages <= 1) return [];
    const breaks: Array<{ pageNum: number; prevLabel: string; nextLabel: string; topPx: number }> = [];
    for (let p = 2; p <= totalVisualPages; p++) {
      breaks.push({
        pageNum: p,
        prevLabel: visualPageLabels[p - 2] ?? String(p - 1),
        nextLabel: visualPageLabels[p - 1] ?? String(p),
        topPx: (p - 1) * pageMinHeightPx,
      });
    }
    return breaks;
  }, [totalVisualPages, visualPageLabels, pageMinHeightPx]);

  return (
    <div className={`wq-word-shell ${fullPageMode ? "is-full-page" : ""}`}>
      <WordRibbon
        editor={editor}
        uiLang={uiLang}
        docClassInfo={docClassInfo}
        chapterCount={chapterCount}
        availableFonts={availableFonts}
        activeDocFont={activeDocFont}
        availableArabicFonts={availableArabicFonts}
        activeArabicFont={activeArabicFont}
        bilingualMode={bilingualMode}
        effectiveMainLang={effectiveMainLang}
        arabicDigits={arabicDigits}
        activeMarginsCm={activeMarginsCm}
        activeLineSpacing={activeLineSpacing}
        themePalette={themePalette}
        labels={docLatexCtx.labels}
        bibEntries={bibEntries}
        bibitems={docLatexCtx.bibitems}
        onChangeDocumentFont={onChangeDocumentFont}
        onHoverPreviewFont={onHoverPreviewFont}
        onChangeArabicFont={onChangeArabicFont}
        onChangeBilingualSettings={onChangeBilingualSettings}
        onChangeDocumentLayout={onChangeDocumentLayout}
        onEnsurePackages={onEnsurePackages}
        onInjectEssentialPackages={onInjectEssentialPackages}
        onOpenImageTool={onOpenImageTool}
        onOpenAdvancedTableTool={onOpenAdvancedTableTool}
        onOpenThemeTab={onOpenThemeTab}
        uiMode={uiMode}
        onOpenTikzStudio={onOpenTikzStudio}
        onOpenPdfPreview={onOpenPdfPreview}
        pageGridEnabled={pageGridEnabled}
        pageGridStepCm={pageGridStepCm}
        onTogglePageGrid={() => setPageGridEnabled((v) => !v)}
        onChangePageGridStep={setPageGridStepCm}
        onTriggerSlashMenu={() => openMenuAtCursor("slash")}
        onTriggerBackslashMenu={() => openMenuAtCursor("backslash")}
        onInsertSmartBlock={insertSmartBlockNode}
        onInsertVerticalSpace={insertVerticalSpace}
        onInsertHorizontalSpace={insertHorizontalSpace}
        onInsertPageNumbering={insertPageNumbering}
        onApplyFrontMatterBody={applyFrontMatterBodyNumbering}
        onInsertAbstract={insertAbstractPreset}
        onOpenNumberedEquation={
          onOpenMathEquationModal
            ? () => onOpenMathEquationModal({ initialKind: "equation" })
            : undefined
        }
        onOpenAlgorithmModal={() => useUiStore.getState().setShowAlgorithmModal(true)}
        onInsertTheorem={insertAcademicTheorem}
        onInsertLink={insertLink}
        onInsertTwoColumns={insertTwoColumns}
        onInsertHorizontalRule={insertHorizontalRule}
        onInsertInlineMath={() =>
          editor
            ?.chain()
            .focus()
            .insertContent({ type: "inlineMath", attrs: { rawLatex: "$x^2$" } })
            .run()
        }
        onInsertDisplayMath={() =>
          editor
            ?.chain()
            .focus()
            .insertContent({
              type: "mathBlock",
              attrs: {
                rawLatex: "\\begin{equation}\n  E = mc^2\n\\end{equation}",
                envName: "equation",
              },
            })
            .run()
        }
        showMathSymbols={showMathSymbols}
        onToggleMathSymbols={onToggleMathSymbols}
        onOpenMathEquationModal={
          onOpenMathEquationModal ? () => onOpenMathEquationModal() : undefined
        }
        onInsertCalloutBox={insertCalloutBox}
        onInsertTheoremBox={insertTheoremBox}
        onInsertArabicBlock={insertArabicBlock}
        onInsertCodeBlock={insertCodeBlock}
        onInsertRawBlock={insertRawBlock}
        onInsertFootnote={insertFootnote}
      />

      {/* Word-style Contextual Heading Bar (part..subparagraph) + Live TikZ SVG Preview */}
      {activeHeading && editor && (
        <div className="wq-word-heading-bar">
          <div className="wq-word-heading-bar-row">
            <select
              aria-label="Niveau hiérarchique du titre"
              value={activeHeading.level}
              onChange={(e) => {
                const nextLvl = e.target.value as TikzHeadingLevel;
                const tiptapLvl = hasChapters
                  ? nextLvl === "part" || nextLvl === "chapter"
                    ? 1
                    : nextLvl === "section"
                      ? 2
                      : nextLvl === "subsection"
                        ? 3
                        : 4
                  : nextLvl === "part" || nextLvl === "chapter" || nextLvl === "section"
                    ? 1
                    : nextLvl === "subsection"
                      ? 2
                      : nextLvl === "subsubsection"
                        ? 3
                        : 4;
                editor
                  .chain()
                  .focus()
                  .updateAttributes("heading", { level: tiptapLvl, command: nextLvl })
                  .run();
              }}
              className="wq-word-heading-select"
              title="Changer le niveau hiérarchique de ce titre"
            >
              <option value="part">Partie</option>
              {hasChapters && <option value="chapter">Chapitre</option>}
              <option value="section">Section</option>
              <option value="subsection">Sous-section</option>
              <option value="subsubsection">Sous-sous-section</option>
              <option value="paragraph">Paragraphe</option>
              <option value="subparagraph">Sous-paragraphe</option>
            </select>

            <button
              type="button"
              className={`wq-vis-mini-btn ${activeHeading.starred ? "is-primary" : ""}`}
              aria-pressed={activeHeading.starred}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes("heading", {
                    starred: !activeHeading.starred,
                    ...(activeHeading.starred ? { addToToc: false } : {}),
                  })
                  .run()
              }
              title={t.ribbonHeadingStarred}
            >
              *
            </button>

            {activeHeading.starred && (
              <label
                className={`wq-vis-mini-btn ${activeHeading.addToToc ? "is-primary" : ""}`}
                style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                title={t.ribbonHeadingAddToTocTitle}
              >
                <input
                  type="checkbox"
                  checked={Boolean(activeHeading.addToToc)}
                  onChange={(e) =>
                    editor
                      .chain()
                      .focus()
                      .updateAttributes("heading", { addToToc: e.target.checked })
                      .run()
                  }
                />
                <span>{t.ribbonAddToTocCheckbox}</span>
              </label>
            )}

            {uiMode === "simple" ? (
              <button
                type="button"
                className="wq-vis-mini-btn is-primary"
                onClick={() =>
                  onOpenHeadingsStyleCard
                    ? onOpenHeadingsStyleCard()
                    : onOpenThemeTab?.()
                }
              >
                <IconPalette size={13} />
                <span>{t.styleEditHeadingsCta}</span>
              </button>
            ) : (
              <>
                <select
                  aria-label="Police de ce titre"
                  value=""
                  onChange={(e) => {
                    const font = e.target.value;
                    if (!font) return;
                    const { $from } = editor.state.selection;
                    const start = $from.start();
                    const end = $from.end();
                    editor
                      .chain()
                      .focus()
                      .setTextSelection({ from: start, to: end })
                      .setMark("latexTextStyle", { fontFamily: font })
                      .setTextSelection(end)
                      .run();
                  }}
                  className="wq-word-heading-select is-font"
                  title="Appliquer une police système réelle à ce titre"
                >
                  <option value="">Police de ce titre…</option>
                  <option value="serif">Serif (classique)</option>
                  <option value="sans">Sans-serif</option>
                  <option value="mono">Monospace</option>
                  {availableFonts.slice(0, 80).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <ColorPalettePicker
                  value={themePalette?.primary ?? "#1E3A8A"}
                  fallbackColor="#1E3A8A"
                  compact
                  onChange={(hex) => {
                    const { $from } = editor.state.selection;
                    const start = $from.start();
                    const end = $from.end();
                    editor
                      .chain()
                      .focus()
                      .setTextSelection({ from: start, to: end })
                      .setMark("latexTextStyle", { color: hex })
                      .setTextSelection(end)
                      .run();
                  }}
                />

                {onOpenTikzHeadingStudio && (
                  <button
                    type="button"
                    className="wq-vis-mini-btn is-primary"
                    onClick={() => onOpenTikzHeadingStudio(activeHeading.level)}
                    title="Ouvrir l'Atelier TikZ Pro pour personnaliser visuellement tous les titres de ce niveau"
                  >
                    <IconTikz size={13} />
                    <span>
                      {liveTikzHeadingPreviewSpec
                        ? "Modifier le design TikZ"
                        : "Décorer ce niveau en TikZ"}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>

          {liveTikzHeadingPreviewSpec && (
            <div className="wq-word-heading-tikz-pv">
              <span className="wq-word-heading-tikz-lbl">Aperçu TikZ :</span>
              <div className="wq-word-heading-tikz-slot">
                <TikzSvgInlinePreview
                  spec={liveTikzHeadingPreviewSpec}
                  themePalette={themePalette}
                  themeFontFamily={activeDocFont}
                  fitToLineWidth={false}
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="wq-word-scroll" ref={scrollContainerRef}>
        <div
          ref={pageContainerRef}
          className={`wq-word-page ${hasChapters ? "has-chapters" : ""}`}
          style={{
            width: `${pageWidthPx}px`,
            maxWidth: "96%",
            minHeight: `${totalVisualPages * pageMinHeightPx}px`,
            padding: `${mTopPx}px ${mRightPx}px ${mBottomPx}px ${mLeftPx}px`,
          }}
          onDragOver={(e) => {
            if (e.dataTransfer?.types.includes("Files")) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            if (e.dataTransfer?.files && e.dataTransfer.files.length > 0 && onDropImageFiles) {
              const hasImg = Array.from(e.dataTransfer.files).some((f) =>
                f.type.startsWith("image/") || /\.(png|jpe?g|pdf|eps)$/i.test(f.name),
              );
              if (hasImg) {
                e.preventDefault();
                onDropImageFiles(e.dataTransfer.files);
              }
            }
          }}
        >
          {/* Visible Word A4/Letter corner margin crop marks */}
          <span
            className="wq-word-crop-mark"
            style={{
              top: mTopPx - 14,
              left: mLeftPx - 14,
              borderWidth: "0 1px 1px 0",
            }}
          />
          <span
            className="wq-word-crop-mark"
            style={{
              top: mTopPx - 14,
              right: mRightPx - 14,
              borderWidth: "0 0 1px 1px",
            }}
          />
          <span
            className="wq-word-crop-mark"
            style={{
              bottom: mBottomPx - 14,
              left: mLeftPx - 14,
              borderWidth: "1px 1px 0 0",
            }}
          />
          <span
            className="wq-word-crop-mark"
            style={{
              bottom: mBottomPx - 14,
              right: mRightPx - 14,
              borderWidth: "1px 0 0 1px",
            }}
          />

          {pageBreakOffsets.map((brk) => (
            <div
              key={brk.pageNum}
              aria-hidden="true"
              className="wq-word-sheet-gap"
              style={{ top: brk.topPx - 12 }}
            >
              {brk.prevLabel && (
                <span className="wq-word-sheet-footer-num">{brk.prevLabel}</span>
              )}
              <span className="wq-word-sheet-page-tag">
                Page {brk.nextLabel || brk.pageNum} / {totalVisualPages}
              </span>
            </div>
          ))}
          {visualPageLabels[totalVisualPages - 1] && (
            <div aria-hidden="true" className="wq-word-sheet-last-footer">
              <span>{visualPageLabels[totalVisualPages - 1]}</span>
              <span className="wq-word-sheet-total-badge">
                {totalVisualPages} {totalVisualPages > 1 ? "pages" : "page"}
              </span>
            </div>
          )}

          {pageGridEnabled && (
            <div
              aria-hidden="true"
              className="wq-word-grid-overlay"
              style={{
                backgroundImage:
                  pageGridStepCm === 0.5
                    ? `linear-gradient(to right, rgba(37, 99, 235, 0.22) 1px, transparent 1px),
                       linear-gradient(to bottom, rgba(37, 99, 235, 0.22) 1px, transparent 1px),
                       linear-gradient(to right, rgba(37, 99, 235, 0.1) 1px, transparent 1px),
                       linear-gradient(to bottom, rgba(37, 99, 235, 0.1) 1px, transparent 1px)`
                    : `linear-gradient(to right, rgba(37, 99, 235, 0.24) 1px, transparent 1px),
                       linear-gradient(to bottom, rgba(37, 99, 235, 0.24) 1px, transparent 1px)`,
                backgroundSize:
                  pageGridStepCm === 0.5
                    ? `${PX_PER_CM}px ${PX_PER_CM}px, ${PX_PER_CM}px ${PX_PER_CM}px, ${PX_PER_CM / 2}px ${PX_PER_CM / 2}px, ${PX_PER_CM / 2}px ${PX_PER_CM / 2}px`
                    : `${PX_PER_CM}px ${PX_PER_CM}px, ${PX_PER_CM}px ${PX_PER_CM}px`,
              }}
            >
              {/* Margin guide box */}
              <div
                className="wq-word-grid-margin"
                style={{
                  top: mTopPx,
                  right: mRightPx,
                  bottom: mBottomPx,
                  left: mLeftPx,
                }}
              />
              {/* Top cm ruler ticks */}
              {Array.from({ length: 20 }, (_, i) => i + 1).map((cm) => (
                <span
                  key={`rx-${cm}`}
                  className="wq-word-grid-tick is-x"
                  style={{ left: Math.round(cm * PX_PER_CM) + 2 }}
                >
                  {cm}
                </span>
              ))}
              {/* Left cm ruler ticks */}
              {Array.from({ length: 28 }, (_, i) => i + 1).map((cm) => (
                <span
                  key={`ry-${cm}`}
                  className="wq-word-grid-tick is-y"
                  style={{ top: Math.round(cm * PX_PER_CM) + 2 }}
                >
                  {cm}
                </span>
              ))}
            </div>
          )}

          {envelopeMeta.hasDocumentEnv &&
            !hasMaketitleBlock &&
            !hasVisualCoverInput &&
            (envelopeMeta.titlePreview.title ||
              envelopeMeta.titlePreview.author ||
              envelopeMeta.titlePreview.date) && (
              <div className="wq-word-doc-header" dir="auto">
                <input
                  ref={headerTitleRef}
                  type="text"
                  className="wq-word-doc-title-input"
                  value={headerTitle}
                  placeholder={
                    uiLang === "ar"
                      ? "عنوان المستند…"
                      : uiLang === "en"
                        ? "Document title…"
                        : "Titre du document…"
                  }
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setHeaderTitle(nextVal);
                    onUpdateTitleMeta({ title: nextVal });
                  }}
                />
                <div className="wq-word-doc-meta-row">
                  <input
                    ref={headerAuthorRef}
                    type="text"
                    className="wq-word-doc-meta-input"
                    value={headerAuthor}
                    placeholder={
                      uiLang === "ar" ? "المؤلف…" : uiLang === "en" ? "Author…" : "Auteur(s)…"
                    }
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setHeaderAuthor(nextVal);
                      onUpdateTitleMeta({ author: nextVal });
                    }}
                  />
                  <span className="wq-word-doc-meta-sep" aria-hidden="true">·</span>
                  <input
                    ref={headerDateRef}
                    type="text"
                    className="wq-word-doc-meta-input"
                    value={
                      headerDate.trim() === "\\today"
                        ? uiLang === "ar"
                          ? "اليوم"
                          : uiLang === "en"
                            ? "Today"
                            : "Aujourd'hui"
                        : headerDate
                    }
                    placeholder={
                      uiLang === "ar"
                        ? "اليوم"
                        : uiLang === "en"
                          ? "Today"
                          : "Aujourd'hui"
                    }
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      const persisted = nextVal.trim() === "" ? "\\today" : nextVal;
                      setHeaderDate(nextVal);
                      onUpdateTitleMeta({ date: persisted });
                    }}
                    onBlur={() => {
                      if (headerDate.trim() === "") {
                        setHeaderDate("\\today");
                        onUpdateTitleMeta({ date: "\\today" });
                      }
                    }}
                  />
                </div>
              </div>
            )}

          <VisualEditorContext.Provider value={visualCtxValue}>
            <div className="wq-word-content-layer">
              <EditorContent editor={editor} className="wq-word-content" />
            </div>
          </VisualEditorContext.Provider>
        </div>

        {triggerMenu && menuItems.length > 0 && (
          <div
            className="wq-word-slash-menu"
            style={{ top: triggerMenu.top, left: triggerMenu.left }}
            role="listbox"
            aria-label={
              triggerMenu.kind === "slash"
                ? "Commandes bloc /"
                : "Commandes LaTeX \\"
            }
          >
            {menuItems.map((item, idx) => {
              const active = idx === selectedMenuIdx;
              const key =
                item.kind === "slash" ? item.id : item.suggestion.label;
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`wq-word-slash-item ${active ? "active" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    executeMenuItem(item);
                  }}
                >
                  <span className="wq-word-slash-title">
                    {item.kind === "slash" ? item.title : item.suggestion.label}
                  </span>
                  <span className="wq-word-slash-hint">
                    {item.kind === "slash"
                      ? item.hint
                      : item.suggestion.pkg
                        ? `${item.suggestion.pkg} · ${item.suggestion.description}`
                        : item.suggestion.description}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}));
