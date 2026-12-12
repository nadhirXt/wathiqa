import {
  forwardRef,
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
import { VisualEditorContext } from "./VisualNodeViews.tsx";
import { type DocumentLayoutUpdate, WordRibbon } from "./WordRibbon.tsx";

export interface WordVisualEditorHandle {
  jumpToLine: (lineNumber: number) => void;
  insertLatexBlockAtCursor: (latexBlock: string) => void;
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
    case "bibliography":
      return "\\bibliographystyle{plain}\n\\bibliography{references}";
  }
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

export const WordVisualEditor = forwardRef<
  WordVisualEditorHandle,
  WordVisualEditorProps
>(function WordVisualEditor(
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
    customTikzHeadings,
    onOpenTikzHeadingStudio,
    onEditTikzBlock,
    onOpenImageTool,
    onOpenAdvancedTableTool,
    showMathSymbols,
    onToggleMathSymbols,
    onDropImageFiles,
  },
  ref,
) {
  const t = UI_TRANSLATIONS[uiLang];
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const [pageGridEnabled, setPageGridEnabled] = useState<boolean>(false);
  const [pageGridStepCm, setPageGridStepCm] = useState<0.5 | 1>(0.5);
  const [activeHeading, setActiveHeading] = useState<{
    level: TikzHeadingLevel;
    text: string;
    starred: boolean;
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

  const initialParsed = useMemo(
    () => latexToTiptapDoc(value, { nameToHex: themeColorRegistry?.nameToHex }),
    [docSessionId],
  );
  const envelopeRef = useRef<LatexDocumentEnvelope>(initialParsed.envelope);
  const [envelopeMeta, setEnvelopeMeta] = useState<LatexDocumentEnvelope>(
    initialParsed.envelope,
  );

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
    () => /\\input\s*\{\s*\.wathiqa\/wathiqa-page-cover\.tex\s*\}/.test(value),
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

  useEffect(() => {
    if (!editor) return;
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

  const insertSmartBlockNode = useCallback(
    (kind: SmartBlockKind) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .insertContent({
          type: "smartBlock",
          attrs: { kind, rawLatex: defaultRawLatexForSmartBlock(kind) },
        })
        .run();
    },
    [editor],
  );

  const insertCalloutBox = useCallback(() => {
    editor
      ?.chain()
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

  const insertTheoremBox = useCallback(() => {
    editor
      ?.chain()
      .focus()
      .insertContent({
        type: "rawLatexBlock",
        attrs: {
          envName: "theorem",
          rawLatex:
            "\\begin{theorem}\n  Énoncé du théorème ici.\n\\end{theorem}",
        },
      })
      .run();
    onEnsurePackages?.(["amsthm"]);
  }, [editor, onEnsurePackages]);

  const insertArabicBlock = useCallback(() => {
    editor
      ?.chain()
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
    editor
      ?.chain()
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
    editor
      ?.chain()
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
    editor
      ?.chain()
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
      insertSmartBlockNode,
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
        if (!editor) return;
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
      insertMathSymbol({ latex, cursorOffset, isStructure, pkg }) {
        if (pkg) {
          onEnsurePackages?.([pkg]);
        }
        if (insertIntoActiveMathInput(latex, cursorOffset)) {
          return;
        }
        if (!editor) return;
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
        editor
          ?.chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      },
      focus() {
        editor?.commands.focus();
      },
    }),
    [editor, onEnsurePackages],
  );

  const openMenuAtCursor = useCallback(
    (kind: "slash" | "backslash") => {
      if (!editor) return;
      editor.chain().focus().insertContent(kind === "slash" ? "/" : "\\").run();
    },
    [editor],
  );

  const visualCtxValue = useMemo(
    () => ({
      projectTexPath,
      uiLang,
      hasChapters,
      outline,
      titlePreview: envelopeMeta.titlePreview,
      bibEntriesCount: bibEntries.length,
      themePalette,
      activeDocFont,
      pageGridEnabled,
      pageGridStepCm,
      pageContainerRef,
      onTogglePageGrid: () => setPageGridEnabled((v) => !v),
      onUpdateTitleMeta,
      onJumpToLine,
      onOpenCoverPageStudio,
      onOpenCodeWindow: onSwitchToCodeMode,
      onEditTikzBlock,
      onEnsurePackages,
    }),
    [
      activeDocFont,
      bibEntries.length,
      envelopeMeta.titlePreview,
      hasChapters,
      onEditTikzBlock,
      onEnsurePackages,
      onJumpToLine,
      onOpenCoverPageStudio,
      onSwitchToCodeMode,
      onUpdateTitleMeta,
      outline,
      pageGridEnabled,
      pageGridStepCm,
      projectTexPath,
      themePalette,
      uiLang,
    ],
  );

  // Track active heading (part..subparagraph) for Word-style contextual heading bar + live TikZ preview
  useEffect(() => {
    if (!editor) return;
    const syncHeading = () => {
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
  const mTopPx = Math.round((activeMargins4Cm?.top ?? activeMarginsCm ?? 2.5) * PX_PER_CM);
  const mBottomPx = Math.round((activeMargins4Cm?.bottom ?? activeMarginsCm ?? 2.5) * PX_PER_CM);
  const mLeftPx = Math.round((activeMargins4Cm?.left ?? activeMarginsCm ?? 2.5) * PX_PER_CM);
  const mRightPx = Math.round((activeMargins4Cm?.right ?? activeMarginsCm ?? 2.5) * PX_PER_CM);
  const pageWidthPx = activePaperSize === "letterpaper" ? 816 : 794;
  const pageMinHeightPx = activePaperSize === "letterpaper" ? 1056 : 1123;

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
        onInsertCalloutBox={insertCalloutBox}
        onInsertTheoremBox={insertTheoremBox}
        onInsertArabicBlock={insertArabicBlock}
        onInsertCodeBlock={insertCodeBlock}
        onInsertRawBlock={insertRawBlock}
        onInsertFootnote={insertFootnote}
      />

      {/* Word-style Contextual Heading Bar (part..subparagraph) + Live TikZ SVG Preview */}
      {activeHeading && editor && (
        <div
          style={{
            background: "var(--bg-panel)",
            borderBottom: "1px solid var(--border-subtle)",
            padding: "6px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            color: "var(--text-light)",
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                color: "#a9c1f2",
                background: "rgba(59, 111, 217, 0.16)",
                padding: "2px 7px",
                borderRadius: 4,
              }}
            >
              \{activeHeading.level}
              {activeHeading.starred ? "*" : ""}
            </span>

            <select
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
              style={{
                background: "var(--bg-surface)",
                color: "var(--text-light)",
                border: "1px solid var(--border-solid)",
                borderRadius: 5,
                padding: "3px 6px",
                fontSize: 11.5,
              }}
              title="Changer le niveau hiérarchique de ce titre"
            >
              <option value="part">Partie (\part)</option>
              {hasChapters && <option value="chapter">Chapitre (\chapter)</option>}
              <option value="section">Section (\section)</option>
              <option value="subsection">Sous-section (\subsection)</option>
              <option value="subsubsection">Sous-sous-section</option>
              <option value="paragraph">Paragraphe (\paragraph)</option>
              <option value="subparagraph">Sous-paragraphe (\subparagraph)</option>
            </select>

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
                {t.styleEditHeadingsCta}
              </button>
            ) : (
              <>
                <select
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
                  style={{
                    background: "var(--bg-surface)",
                    color: "var(--text-light)",
                    border: "1px solid var(--border-solid)",
                    borderRadius: 5,
                    padding: "3px 6px",
                    fontSize: 11.5,
                    maxWidth: 185,
                  }}
                  title="Appliquer une police système réelle à ce titre"
                >
                  <option value="">Police de ce titre…</option>
                  <option value="serif">Serif (classique)</option>
                  <option value="sans">Sans-serif</option>
                  <option value="mono">Monospace</option>
                  {availableFonts.slice(0, 80).map((f) => (
                    <option key={f} value={f} style={{ fontFamily: `"${f}", sans-serif` }}>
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
                    {liveTikzHeadingPreviewSpec
                      ? "Modifier le design TikZ"
                      : "Décorer ce niveau en TikZ"}
                  </button>
                )}
              </>
            )}
          </div>

          {liveTikzHeadingPreviewSpec && (
            <div
              style={{
                background: "#ffffff",
                borderRadius: 6,
                padding: "6px 10px",
                border: "1px solid var(--border-solid)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                overflowX: "auto",
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  color: "#64748b",
                  fontFamily: "var(--font-mono)",
                  whiteSpace: "nowrap",
                }}
              >
                Aperçu TikZ :
              </span>
              <div style={{ flex: 1, minWidth: 180 }}>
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
            minHeight: `${pageMinHeightPx}px`,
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

          {pageGridEnabled && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                zIndex: 1,
                overflow: "hidden",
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
                style={{
                  position: "absolute",
                  top: mTopPx,
                  right: mRightPx,
                  bottom: mBottomPx,
                  left: mLeftPx,
                  border: "1px dashed rgba(37, 99, 235, 0.45)",
                }}
              />
              {/* Top cm ruler ticks */}
              {Array.from({ length: 20 }, (_, i) => i + 1).map((cm) => (
                <span
                  key={`rx-${cm}`}
                  style={{
                    position: "absolute",
                    top: 2,
                    left: Math.round(cm * PX_PER_CM) + 2,
                    fontSize: 9,
                    color: "rgba(37, 99, 235, 0.72)",
                    fontFamily: "ui-monospace, monospace",
                    lineHeight: 1,
                  }}
                >
                  {cm}
                </span>
              ))}
              {/* Left cm ruler ticks */}
              {Array.from({ length: 28 }, (_, i) => i + 1).map((cm) => (
                <span
                  key={`ry-${cm}`}
                  style={{
                    position: "absolute",
                    left: 3,
                    top: Math.round(cm * PX_PER_CM) + 2,
                    fontSize: 9,
                    color: "rgba(37, 99, 235, 0.72)",
                    fontFamily: "ui-monospace, monospace",
                    lineHeight: 1,
                  }}
                >
                  {cm}
                </span>
              ))}
            </div>
          )}

          {envelopeMeta.hasDocumentEnv &&
            !hasMaketitleBlock &&
            !hasVisualCoverInput &&
            (envelopeMeta.titlePreview.title || envelopeMeta.titlePreview.author) && (
              <div className="wq-word-doc-header" dir="auto" style={{ marginBottom: 22 }}>
                {envelopeMeta.titlePreview.title && (
                  <div className="wq-word-doc-title">
                    {envelopeMeta.titlePreview.title}
                  </div>
                )}
                {(envelopeMeta.titlePreview.author ||
                  envelopeMeta.titlePreview.date) && (
                  <div className="wq-word-doc-meta">
                    {[
                      envelopeMeta.titlePreview.author,
                      envelopeMeta.titlePreview.date,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
              </div>
            )}

          <VisualEditorContext.Provider value={visualCtxValue}>
            <div style={{ position: "relative", zIndex: 2 }}>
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
});
