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
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";
import type { BibEntrySummary } from "../../texEnvClient.ts";
import { extractDocumentLatexContext } from "../intellisense/documentContext.ts";
import {
  getVisualBackslashSuggestions,
  getVisualSlashSuggestions,
  type VisualBackslashSuggestion,
} from "../intellisense/latexCatalog.ts";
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
  activeLineSpacing?: "single" | "onehalf" | "double";
  bibEntries: readonly BibEntrySummary[];
  fullPageMode: boolean;
  onChange: (nextLatex: string) => void;
  onCursorLineChange?: (line: number) => void;
  onEnsurePackages?: (packages: readonly string[]) => void;
  onChangeDocumentFont: (fontName: string) => void;
  onChangeArabicFont: (fontName: string) => void;
  onChangeBilingualSettings: (patch: {
    mode?: BilingualDocMode;
    digits?: ArabicDigitsMode;
  }) => void;
  onChangeDocumentLayout: (patch: DocumentLayoutUpdate) => void;
  onUpdateTitleMeta: (meta: { title?: string; author?: string; date?: string }) => void;
  onOpenThemeTab?: () => void;
  onJumpToLine?: (line: number) => void;
  onSwitchToCodeMode?: () => void;
  onOpenImageTool: () => void;
  onOpenAdvancedTableTool: () => void;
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
    activeLineSpacing,
    bibEntries,
    fullPageMode,
    onChange,
    onCursorLineChange,
    onEnsurePackages,
    onChangeDocumentFont,
    onChangeArabicFont,
    onChangeBilingualSettings,
    onChangeDocumentLayout,
    onUpdateTitleMeta,
    onOpenThemeTab,
    onJumpToLine,
    onSwitchToCodeMode,
    onOpenImageTool,
    onOpenAdvancedTableTool,
  },
  ref,
) {
  const t = UI_TRANSLATIONS[uiLang];
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedLatexRef = useRef<string>(value);
  const onChangeRef = useRef(onChange);
  const onCursorLineChangeRef = useRef(onCursorLineChange);
  const effectiveMainLangRef = useRef<BilingualLanguageCode>(effectiveMainLang);
  onChangeRef.current = onChange;
  onCursorLineChangeRef.current = onCursorLineChange;
  effectiveMainLangRef.current = effectiveMainLang;

  const initialParsed = useMemo(() => latexToTiptapDoc(value), [docSessionId]);
  const envelopeRef = useRef<LatexDocumentEnvelope>(initialParsed.envelope);
  const [envelopeMeta, setEnvelopeMeta] = useState<LatexDocumentEnvelope>(
    initialParsed.envelope,
  );
  const [showPreamblePreview, setShowPreamblePreview] = useState(false);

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
    const parsed = latexToTiptapDoc(value);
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
    [editor],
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
      onUpdateTitleMeta,
      onJumpToLine,
    }),
    [
      bibEntries.length,
      envelopeMeta.titlePreview,
      hasChapters,
      onJumpToLine,
      onUpdateTitleMeta,
      outline,
      projectTexPath,
      uiLang,
    ],
  );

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
        labels={docLatexCtx.labels}
        bibEntries={bibEntries}
        bibitems={docLatexCtx.bibitems}
        onChangeDocumentFont={onChangeDocumentFont}
        onChangeArabicFont={onChangeArabicFont}
        onChangeBilingualSettings={onChangeBilingualSettings}
        onChangeDocumentLayout={onChangeDocumentLayout}
        onEnsurePackages={onEnsurePackages}
        onOpenImageTool={onOpenImageTool}
        onOpenAdvancedTableTool={onOpenAdvancedTableTool}
        onOpenThemeTab={onOpenThemeTab}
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
        onInsertCalloutBox={insertCalloutBox}
        onInsertTheoremBox={insertTheoremBox}
        onInsertArabicBlock={insertArabicBlock}
        onInsertCodeBlock={insertCodeBlock}
        onInsertRawBlock={insertRawBlock}
        onInsertFootnote={insertFootnote}
      />

      <div className="wq-word-scroll" ref={scrollContainerRef}>
        <div className={`wq-word-page ${hasChapters ? "has-chapters" : ""}`}>
          {envelopeMeta.hasDocumentEnv && (
            <div className="wq-word-preamble-banner" dir="ltr">
              <div className="wq-word-preamble-bar">
                <button
                  type="button"
                  className="wq-word-preamble-toggle"
                  onClick={() => setShowPreamblePreview((v) => !v)}
                >
                  <span className="wq-word-preamble-dot" />
                  <span>{t.preambleBannerTitle}</span>
                  <span className="wq-word-preamble-meta">
                    {envelopeMeta.preambleLineCount} lignes
                  </span>
                </button>
                {onSwitchToCodeMode && (
                  <button
                    type="button"
                    className="wq-vis-mini-btn"
                    onClick={onSwitchToCodeMode}
                  >
                    {t.preambleEditInCodeBtn}
                  </button>
                )}
              </div>
              {showPreamblePreview && (
                <pre className="wq-word-preamble-pre">
                  {envelopeMeta.preamblePrefix}
                </pre>
              )}
              {!hasMaketitleBlock &&
                (envelopeMeta.titlePreview.title ||
                  envelopeMeta.titlePreview.author) && (
                  <div className="wq-word-doc-header" dir="auto">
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
            </div>
          )}

          <VisualEditorContext.Provider value={visualCtxValue}>
            <EditorContent editor={editor} className="wq-word-content" />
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
