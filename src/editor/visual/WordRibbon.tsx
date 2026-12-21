import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  LATEX_ORIGINAL_MAIN_FONT,
  type ThemePaletteConfig,
} from "../../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "../../components/ColorPalettePicker.tsx";
import {
  FontPickerDropdown,
  type FontScopeMode,
} from "../../components/FontPickerDropdown.tsx";
import {
  IconAlignCenter,
  IconAlignJustify,
  IconAlignLeft,
  IconAlignRight,
  IconChevronDown,
  IconDefinitionList,
  IconGrid,
  IconImage,
  IconListBullet,
  IconListOrdered,
  IconQuote,
  IconRedo,
  IconTable,
  IconTikz,
  IconUndo,
} from "../../components/UiIcons.tsx";
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";
import {
  formatHorizontalSpacingLatex,
  formatVerticalSpacingLatex,
  type SpacingUnit,
} from "./latexSpacing.ts";
import type { AbstractPresetMode } from "./latexAbstract.ts";
import { useUiStore } from "../../stores/useUiStore.ts";
import type { BibEntrySummary } from "../../texEnvClient.ts";
import type { BibItemDefinition, LabelDefinition } from "../intellisense/documentContext.ts";
import type {
  ArabicDigitsMode,
  BilingualDocMode,
  BilingualLanguageCode,
} from "./latexBilingual.ts";
import { detectTextScriptDirection } from "./latexBilingual.ts";
import type {
  DocumentClassInfo,
  LatexFontSizeOption,
  LatexPaperSizeOption,
} from "./latexDocumentActions.ts";

export type RibbonTabId = "home" | "insert" | "layout" | "references";

export interface DocumentLayoutUpdate {
  docClass?: string;
  fontSizePt?: LatexFontSizeOption;
  paperSize?: LatexPaperSizeOption;
  twocolumn?: boolean;
  convertChaptersToSections?: boolean;
  marginsCm?: number;
  lineSpacing?: "single" | "onehalf" | "double";
}

export interface WordRibbonProps {
  editor: Editor | null;
  uiLang: UiLang;
  docClassInfo: DocumentClassInfo;
  chapterCount: number;
  availableFonts: readonly string[];
  activeDocFont: string;
  availableArabicFonts: readonly string[];
  activeArabicFont: string;
  bilingualMode: BilingualDocMode;
  effectiveMainLang: BilingualLanguageCode;
  arabicDigits: ArabicDigitsMode;
  activeMarginsCm?: number;
  activeLineSpacing?: "single" | "onehalf" | "double";
  themePalette?: ThemePaletteConfig;
  labels: readonly LabelDefinition[];
  bibEntries: readonly BibEntrySummary[];
  bibitems: readonly BibItemDefinition[];
  onChangeDocumentFont: (fontName: string) => void;
  onHoverPreviewFont?: (fontName: string | null) => void;
  onChangeArabicFont: (fontName: string) => void;
  onChangeBilingualSettings: (patch: {
    mode?: BilingualDocMode;
    digits?: ArabicDigitsMode;
  }) => void;
  onChangeDocumentLayout: (patch: DocumentLayoutUpdate) => void;
  onEnsurePackages?: (packages: readonly string[]) => void;
  onInjectEssentialPackages?: () => void;
  onOpenImageTool: () => void;
  onOpenAdvancedTableTool: () => void;
  onOpenThemeTab?: () => void;
  uiMode?: "simple" | "pro";
  onOpenTikzStudio?: () => void;
  onOpenPdfPreview?: () => void;
  pageGridEnabled?: boolean;
  pageGridStepCm?: 0.5 | 1;
  onTogglePageGrid?: () => void;
  onChangePageGridStep?: (stepCm: 0.5 | 1) => void;
  onTriggerSlashMenu: () => void;
  onTriggerBackslashMenu: () => void;
  onInsertSmartBlock: (kind: "maketitle" | "toc" | "lof" | "lot" | "pagebreak" | "appendix" | "bibliography" | "pagenumbering") => void;
  onInsertVerticalSpace?: (rawLatex: string) => void;
  onInsertHorizontalSpace?: (rawLatex: string) => void;
  onInsertPageNumbering?: (rawLatex: string) => void;
  onApplyFrontMatterBody?: () => void;
  onInsertAbstract?: (mode: AbstractPresetMode, includeKeywords: boolean) => void;
  onOpenNumberedEquation?: () => void;
  onOpenAlgorithmModal?: () => void;
  onInsertTheorem?: (kind: "theorem" | "definition" | "lemma" | "proposition" | "corollary" | "example" | "remark" | "proof") => void;
  onInsertLink?: (url: string, text: string) => void;
  onInsertTwoColumns?: () => void;
  onInsertHorizontalRule?: () => void;
  onInsertInlineMath: () => void;
  onInsertDisplayMath: () => void;
  showMathSymbols?: boolean;
  onToggleMathSymbols?: () => void;
  onOpenMathEquationModal?: () => void;
  onInsertCalloutBox: () => void;
  onInsertTheoremBox: () => void;
  onInsertArabicBlock: () => void;
  onInsertCodeBlock: () => void;
  onInsertRawBlock: () => void;
  onInsertFootnote: () => void;
}

function getStyleSelectValue(editor: Editor | null, supportsChapters: boolean): string {
  if (!editor || !editor.isActive("heading")) return "p";
  const attrs = editor.getAttributes("heading");
  const suffix = attrs.starred === true ? "*" : "";
  const cmd = typeof attrs.command === "string" ? attrs.command : "";
  if (
    cmd === "part" ||
    cmd === "chapter" ||
    cmd === "section" ||
    cmd === "subsection" ||
    cmd === "subsubsection" ||
    cmd === "paragraph" ||
    cmd === "subparagraph"
  ) {
    return `${cmd}${suffix}`;
  }
  const lvl = Number(attrs.level ?? 1);
  if (supportsChapters) {
    if (lvl === 1) return `chapter${suffix}`;
    if (lvl === 2) return `section${suffix}`;
    if (lvl === 3) return `subsection${suffix}`;
    return `subsubsection${suffix}`;
  }
  if (lvl === 1) return `section${suffix}`;
  if (lvl === 2) return `subsection${suffix}`;
  if (lvl === 3) return `subsubsection${suffix}`;
  return `paragraph${suffix}`;
}

function applyLatexTextStylePatch(
  editor: Editor | null,
  patch: Record<string, string | null>,
): void {
  if (!editor) return;
  const cur = editor.getAttributes("latexTextStyle") as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...cur, ...patch };
  const hasAny = Boolean(
    merged.fontFamily || merged.fontSize || merged.color || merged.highlight,
  );
  if (!hasAny) {
    editor.chain().focus().unsetMark("latexTextStyle").run();
  } else {
    editor.chain().focus().setMark("latexTextStyle", merged).run();
  }
}

export function WordRibbon({
  editor,
  uiLang,
  docClassInfo,
  chapterCount,
  availableFonts,
  activeDocFont,
  availableArabicFonts,
  activeArabicFont,
  bilingualMode,
  effectiveMainLang,
  arabicDigits,
  activeMarginsCm = 2.5,
  activeLineSpacing = "onehalf",
  themePalette,
  labels,
  bibEntries,
  bibitems,
  onChangeDocumentFont,
  onHoverPreviewFont,
  onChangeArabicFont,
  onChangeBilingualSettings,
  onChangeDocumentLayout,
  onEnsurePackages,
  onInjectEssentialPackages,
  onOpenImageTool,
  onOpenAdvancedTableTool,
  onOpenThemeTab,
  uiMode = "pro",
  onOpenTikzStudio,
  onOpenPdfPreview,
  pageGridEnabled = false,
  pageGridStepCm = 0.5,
  onTogglePageGrid,
  onChangePageGridStep,
  onTriggerSlashMenu,
  onTriggerBackslashMenu,
  onInsertSmartBlock,
  onInsertVerticalSpace,
  onInsertHorizontalSpace,
  onInsertPageNumbering,
  onApplyFrontMatterBody,
  onInsertAbstract,
  onOpenNumberedEquation,
  onOpenAlgorithmModal,
  onInsertTheorem,
  onInsertLink,
  onInsertTwoColumns,
  onInsertHorizontalRule,
  onInsertInlineMath,
  onInsertDisplayMath,
  showMathSymbols = false,
  onToggleMathSymbols,
  onOpenMathEquationModal,
  onInsertCalloutBox,
  onInsertTheoremBox,
  onInsertArabicBlock,
  onInsertCodeBlock,
  onInsertRawBlock,
  onInsertFootnote,
}: WordRibbonProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const [activeTab, setActiveTab] = useState<RibbonTabId>("home");
  const [showSimpleInsertMenu, setShowSimpleInsertMenu] = useState(false);
  const [showSpacingMenu, setShowSpacingMenu] = useState(false);
  const [simpleInsertSub, setSimpleInsertSub] = useState<"none" | "abstract" | "pagenum" | "theorem" | "link" | "starredHeading">("none");
  const [abstractKeywords, setAbstractKeywords] = useState(true);
  const [linkUrlDraft, setLinkUrlDraft] = useState("https://");
  const [linkTextDraft, setLinkTextDraft] = useState("");
  const [spaceAmount, setSpaceAmount] = useState("1");
  const [spaceUnit, setSpaceUnit] = useState<SpacingUnit>("cm");
  const [spaceStarred, setSpaceStarred] = useState(false);
  const simpleInsertRef = useRef<HTMLDivElement | null>(null);
  const spacingMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showSimpleInsertMenu && !showSpacingMenu) return;
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (showSimpleInsertMenu && simpleInsertRef.current && !simpleInsertRef.current.contains(target)) {
        setShowSimpleInsertMenu(false);
      }
      if (showSpacingMenu && spacingMenuRef.current && !spacingMenuRef.current.contains(target)) {
        setShowSpacingMenu(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setShowSimpleInsertMenu(false);
        setShowSpacingMenu(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showSimpleInsertMenu, showSpacingMenu]);

  const renderSpacingPopover = () => {
    const parsedAmt = Number.parseFloat(spaceAmount);
    const validAmt = Number.isFinite(parsedAmt) && parsedAmt >= 0 ? parsedAmt : 1;
    const insertV = (latex: string) => {
      onInsertVerticalSpace?.(latex);
      setShowSpacingMenu(false);
    };
    const insertH = (latex: string) => {
      onInsertHorizontalSpace?.(latex);
      setShowSpacingMenu(false);
    };
    return (
      <div
        className="wq-spacing-popover"
        role="dialog"
        aria-label={t.spacingMenuLabel}
      >
        <div className="wq-spacing-section">
          <div className="wq-spacing-section-title">↕ {t.spacingVerticalTitle}</div>
          <div className="wq-spacing-preset-row">
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertV("\\vspace{0.5cm}")}>0,5 cm</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertV("\\vspace{1cm}")}>1 cm</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertV("\\vspace{2cm}")}>2 cm</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertV("\\vfill")}>\vfill</button>
          </div>
          <div className="wq-spacing-custom-row">
            <input
              type="number"
              className="wq-spacing-num-input"
              min={0}
              max={20}
              step={0.1}
              value={spaceAmount}
              aria-label={t.spacingVerticalTitle}
              onChange={(e) => setSpaceAmount(e.target.value)}
            />
            <select
              className="wq-spacing-unit-select"
              value={spaceUnit}
              aria-label="Unit"
              onChange={(e) => setSpaceUnit(e.target.value as SpacingUnit)}
            >
              <option value="cm">cm</option>
              <option value="mm">mm</option>
              <option value="pt">pt</option>
              <option value="em">em</option>
            </select>
            <label className="wq-spacing-star-label" title="\vspace* / \hspace*">
              <input
                type="checkbox"
                checked={spaceStarred}
                onChange={(e) => setSpaceStarred(e.target.checked)}
              />
              <span>*</span>
            </label>
            <button
              type="button"
              className="wq-vis-mini-btn is-accent"
              onClick={() =>
                insertV(
                  formatVerticalSpacingLatex({
                    kind: "vspace",
                    amount: validAmt,
                    unit: spaceUnit,
                    starred: spaceStarred,
                  }),
                )
              }
            >
              {t.spacingInsertBtn}
            </button>
          </div>
        </div>
        <div className="wq-spacing-section">
          <div className="wq-spacing-section-title">↔ {t.spacingHorizontalTitle}</div>
          <div className="wq-spacing-preset-row">
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\quad")}>\quad</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\qquad")}>\qquad</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\hfill")}>\hfill</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\hspace{0.5cm}")}>0,5 cm</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\hspace{1cm}")}>1 cm</button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertH("\\hspace{2cm}")}>2 cm</button>
          </div>
          <div className="wq-spacing-custom-row">
            <span className="wq-spacing-custom-hint">{validAmt} {spaceUnit}{spaceStarred ? "*" : ""}</span>
            <button
              type="button"
              className="wq-vis-mini-btn is-accent"
              onClick={() =>
                insertH(
                  formatHorizontalSpacingLatex({
                    kind: "hspace",
                    amount: validAmt,
                    unit: spaceUnit,
                    starred: spaceStarred,
                  }),
                )
              }
            >
              ↔ {t.spacingInsertBtn}
            </button>
          </div>
        </div>
      </div>
    );
  };
  const [fontScope, setFontScope] = useState<FontScopeMode>("selection");
  const [pendingArticleConvert, setPendingArticleConvert] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [textColor, setTextColor] = useState("#0F52BA");
  const [highlightColor, setHighlightColor] = useState("#FEF08A");

  const inTable = Boolean(editor?.isActive("table"));
  const hasTextSelection = Boolean(editor && !editor.state.selection.empty);
  const effectiveFontScope: FontScopeMode = hasTextSelection ? fontScope : "document";
  const headingStyleVal = getStyleSelectValue(editor, docClassInfo.supportsChapters);
  const isStarredHeading = Boolean(
    editor?.isActive("heading") && editor.getAttributes("heading").starred,
  );
  const isAddToToc = Boolean(
    editor?.isActive("heading") && editor.getAttributes("heading").addToToc,
  );
  const activeStyleAttrs = (editor?.getAttributes("latexTextStyle") ?? {}) as {
    fontFamily?: string | null;
    fontSize?: string | null;
    color?: string | null;
    highlight?: string | null;
  };
  const activeCustomSelectionFont =
    activeStyleAttrs.fontFamily &&
    activeStyleAttrs.fontFamily !== "serif" &&
    activeStyleAttrs.fontFamily !== "sans" &&
    activeStyleAttrs.fontFamily !== "mono" &&
    activeStyleAttrs.fontFamily !== "smallcaps"
      ? activeStyleAttrs.fontFamily
      : null;
  const displayedRibbonFont =
    effectiveFontScope === "selection" && activeCustomSelectionFont
      ? activeCustomSelectionFont
      : activeDocFont;

  const handleRibbonFontPick = (chosenFont: string) => {
    if (effectiveFontScope === "selection" && hasTextSelection && editor) {
      if (chosenFont === activeDocFont) {
        applyLatexTextStylePatch(editor, { fontFamily: null });
      } else {
        onEnsurePackages?.(["fontspec"]);
        applyLatexTextStylePatch(editor, { fontFamily: chosenFont });
      }
      return;
    }
    onChangeDocumentFont(chosenFont);
  };

  const computeHeadingLevel = (baseCmd: string): 1 | 2 | 3 | 4 =>
    docClassInfo.supportsChapters
      ? baseCmd === "part" || baseCmd === "chapter"
        ? 1
        : baseCmd === "section"
          ? 2
          : baseCmd === "subsection"
            ? 3
            : 4
      : baseCmd === "section" || baseCmd === "chapter" || baseCmd === "part"
        ? 1
        : baseCmd === "subsection"
          ? 2
          : baseCmd === "subsubsection"
            ? 3
            : 4;

  const applyHeadingCommand = (cmd: string) => {
    if (!editor) return;
    if (cmd === "p") {
      editor.chain().focus().setParagraph().run();
      return;
    }
    const isStarred = cmd.endsWith("*");
    const baseCmd = isStarred ? cmd.slice(0, -1) : cmd;
    const level = computeHeadingLevel(baseCmd);
    const currentAttrs = editor.isActive("heading") ? editor.getAttributes("heading") : null;
    const keepAddToToc =
      isStarred && Boolean(currentAttrs?.starred) && Boolean(currentAttrs?.addToToc);
    editor
      .chain()
      .focus()
      .setHeading({ level })
      .updateAttributes("heading", {
        level,
        command: baseCmd,
        starred: isStarred,
        addToToc: isStarred ? keepAddToToc : false,
      })
      .run();
  };

  const starredHeadingOptions: ReadonlyArray<{ cmd: string; label: string }> = [
    { cmd: "part", label: t.ribbonStylePart.replace("\\part", "\\part*") },
    ...(docClassInfo.supportsChapters
      ? [{ cmd: "chapter", label: t.ribbonStyleChapter.replace("\\chapter", "\\chapter*") }]
      : []),
    { cmd: "section", label: t.ribbonStyleH1.replace("\\section", "\\section*") },
    { cmd: "subsection", label: t.ribbonStyleH2.replace("\\subsection", "\\subsection*") },
    { cmd: "subsubsection", label: t.ribbonStyleH3.replace("\\subsubsection", "\\subsubsection*") },
    { cmd: "paragraph", label: t.ribbonStyleH4.replace("\\paragraph", "\\paragraph*") },
    { cmd: "subparagraph", label: t.ribbonStyleSubparagraph.replace("\\subparagraph", "\\subparagraph*") },
  ];

  const insertStarredHeading = (baseCmd: string) => {
    if (!editor) return;
    const level = computeHeadingLevel(baseCmd);
    const defaultText =
      uiLang === "ar"
        ? "عنوان بدون ترقيم"
        : uiLang === "en"
          ? "Unnumbered heading"
          : "Titre sans numéro";
    const { $from } = editor.state.selection;
    if ($from.parent.type.name === "paragraph" && $from.parent.textContent.trim() === "") {
      editor
        .chain()
        .focus()
        .setHeading({ level })
        .updateAttributes("heading", {
          level,
          command: baseCmd,
          starred: true,
          addToToc: false,
        })
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({
        type: "heading",
        attrs: {
          level,
          command: baseCmd,
          starred: true,
          addToToc: false,
        },
        content: [{ type: "text", text: defaultText }],
      })
      .run();
  };

  const applyBlockDirMode = (nextMode: "auto" | "ltr" | "rtl") => {
    if (!editor) return;
    const typeName = editor.isActive("heading")
      ? "heading"
      : editor.isActive("blockquote")
        ? "blockquote"
        : "paragraph";
    if (nextMode === "auto") {
      const { $from } = editor.state.selection;
      const text = $from.parent.textContent.trim();
      const detected = text.length > 0 ? detectTextScriptDirection(text) : null;
      editor
        .chain()
        .focus()
        .updateAttributes(typeName, { dirMode: "auto", dir: detected })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .updateAttributes(typeName, { dirMode: "manual", dir: nextMode })
        .run();
    }
  };

  const activeDirAttrs = editor?.isActive("heading")
    ? editor.getAttributes("heading")
    : editor?.isActive("blockquote")
      ? editor.getAttributes("blockquote")
      : editor?.getAttributes("paragraph");
  const isManualDir = activeDirAttrs?.dirMode === "manual";
  const currentBlockDir = (activeDirAttrs?.dir as "ltr" | "rtl" | null) ?? null;

  const handleClassSelect = (nextClass: string) => {
    if (nextClass === "article" && chapterCount > 0) {
      setPendingArticleConvert(true);
      return;
    }
    setPendingArticleConvert(false);
    onChangeDocumentLayout({ docClass: nextClass });
  };

  const allCiteKeys = [
    ...bibEntries.map((b) => ({
      key: b.key,
      hint: [b.author, b.year].filter(Boolean).join(" · "),
    })),
    ...bibitems
      .filter((bi) => !bibEntries.some((b) => b.key === bi.key))
      .map((bi) => ({ key: bi.key, hint: `L${bi.line}` })),
  ];

  if (uiMode === "simple") {
    return (
      <div
        className="wq-word-ribbon is-simple"
        role="toolbar"
        aria-label={t.uiModeSimple}
      >
        <div className="wq-ribbon-row wq-ribbon-simple-row">
          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-icon-btn"
              disabled={!editor?.can().undo()}
              onClick={() => editor?.chain().focus().undo().run()}
              title={`${t.ribbonUndo} (Ctrl+Z)`}
              aria-label={t.ribbonUndo}
            >
              <IconUndo size={15} />
            </button>
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-icon-btn"
              disabled={!editor?.can().redo()}
              onClick={() => editor?.chain().focus().redo().run()}
              title={`${t.ribbonRedo} (Ctrl+Y)`}
              aria-label={t.ribbonRedo}
            >
              <IconRedo size={15} />
            </button>
          </div>

          <div className="wq-ribbon-group">
            <select
              className="wq-ribbon-select"
              value={headingStyleVal}
              onChange={(e) => applyHeadingCommand(e.target.value)}
              aria-label={t.ribbonStyleH1}
            >
              <option value="p">{t.ribbonStyleParagraph}</option>
              <optgroup label={t.ribbonStyleGroupNumbered}>
                <option value="part">{t.ribbonStylePart}</option>
                {docClassInfo.supportsChapters && (
                  <option value="chapter">{t.ribbonStyleChapter}</option>
                )}
                <option value="section">{t.ribbonStyleH1}</option>
                <option value="subsection">{t.ribbonStyleH2}</option>
                <option value="subsubsection">{t.ribbonStyleH3}</option>
                <option value="paragraph">{t.ribbonStyleH4}</option>
                <option value="subparagraph">{t.ribbonStyleSubparagraph}</option>
              </optgroup>
              <optgroup label={t.ribbonStyleGroupStarred}>
                {starredHeadingOptions.map((opt) => (
                  <option key={opt.cmd} value={`${opt.cmd}*`}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            </select>
            {editor?.isActive("heading") && (
              <>
                <button
                  type="button"
                  className={`wq-ribbon-btn ${isStarredHeading ? "active" : ""}`}
                  aria-pressed={isStarredHeading}
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .updateAttributes("heading", {
                        starred: !isStarredHeading,
                        addToToc: false,
                      })
                      .run()
                  }
                  title={t.ribbonHeadingStarred}
                >
                  *
                </button>
                {isStarredHeading && (
                  <label
                    className="wq-ribbon-btn"
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                    title={t.ribbonHeadingAddToTocTitle}
                  >
                    <input
                      type="checkbox"
                      checked={isAddToToc}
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
              </>
            )}
          </div>

          <div className="wq-ribbon-group">
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("bold") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("bold"))}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title={`${t.ribbonBold} (Ctrl+B)`}
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("italic") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("italic"))}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title={`${t.ribbonItalic} (Ctrl+I)`}
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("bulletList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("bulletList"))}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title={t.ribbonBulletList}
              aria-label={t.ribbonBulletList}
            >
              <IconListBullet size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("orderedList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("orderedList"))}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              title={t.ribbonOrderedList}
              aria-label={t.ribbonOrderedList}
            >
              <IconListOrdered size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("descriptionList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("descriptionList"))}
              onClick={() =>
                editor
                  ?.chain()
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
                            content: [{ type: "text", text: "Définition." }],
                          },
                        ],
                      },
                    ],
                  })
                  .run()
              }
              title={t.ribbonDescriptionList}
              aria-label={t.ribbonDescriptionList}
            >
              <IconDefinitionList size={16} />
            </button>
          </div>

          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={onOpenImageTool}
              title={t.ribbonInsertImage}
            >
              <IconImage size={16} />
              <span>{t.ribbonInsertImage}</span>
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={onOpenAdvancedTableTool}
              title={t.ribbonInsertTable}
            >
              <IconTable size={16} />
              <span>{t.ribbonInsertTable}</span>
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={onOpenMathEquationModal ?? onInsertDisplayMath}
              title={t.mathEqModalTitle}
            >
              <span className="wq-ribbon-math-glyph" aria-hidden="true">∑</span>
              <span>{t.ribbonInsertDisplayMath}</span>
            </button>
            {onToggleMathSymbols && (
              <button
                type="button"
                className={`wq-ribbon-btn ${showMathSymbols ? "active" : ""}`}
                aria-pressed={showMathSymbols}
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleMathSymbols}
                title={`${t.ribbonMathSymbols} (Ctrl+Shift+M)`}
              >
                <span className="wq-ribbon-math-glyph" aria-hidden="true">π</span>
                <span>{t.ribbonMathSymbols}</span>
              </button>
            )}
            {onOpenTikzStudio && (
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={onOpenTikzStudio}
                title={t.btnTikz}
              >
                <IconTikz size={16} />
                <span>{t.btnTikz}</span>
              </button>
            )}
            {(onInsertVerticalSpace || onInsertHorizontalSpace) && (
              <div className="wq-simple-insert-wrap" ref={spacingMenuRef}>
                <button
                  type="button"
                  className={`wq-ribbon-btn ${showSpacingMenu ? "active" : ""}`}
                  aria-expanded={showSpacingMenu}
                  onClick={() => {
                    setShowSimpleInsertMenu(false);
                    setShowSpacingMenu((v) => !v);
                  }}
                  title={t.spacingMenuLabel}
                >
                  <span aria-hidden="true">↕↔</span>
                  <span>{t.spacingMenuLabel}</span>
                  <IconChevronDown size={14} />
                </button>
                {showSpacingMenu && renderSpacingPopover()}
              </div>
            )}
            <div className="wq-simple-insert-wrap" ref={simpleInsertRef}>
              <button
                type="button"
                className={`wq-ribbon-btn ${showSimpleInsertMenu ? "active" : ""}`}
                aria-expanded={showSimpleInsertMenu}
                onClick={() => {
                  setShowSpacingMenu(false);
                  setShowSimpleInsertMenu((v) => !v);
                }}
              >
                <span>
                  {uiLang === "ar"
                    ? "+ المزيد"
                    : uiLang === "en"
                      ? "+ More"
                      : "+ Insérer"}
                </span>
                <IconChevronDown size={14} />
              </button>
              {showSimpleInsertMenu && (
                <div
                  className="wq-simple-insert-menu"
                  role="menu"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setShowSimpleInsertMenu(false);
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      useUiStore.getState().setShowCoverPageStudio(true);
                    }}
                  >
                    <span>{t.btnCoverPage}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      useUiStore.getState().setShowBibManager(true);
                    }}
                  >
                    <span>
                      {uiLang === "ar"
                        ? "المراجع والاقتباسات"
                        : uiLang === "en"
                          ? "Bibliography & Citation"
                          : "Bibliographie & Citation"}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      setSimpleInsertSub("none");
                      if (onOpenNumberedEquation) onOpenNumberedEquation();
                      else onOpenMathEquationModal?.();
                    }}
                  >
                    <span>∑ {t.mathEqNumberedInsertItem}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      setSimpleInsertSub("none");
                      if (onOpenAlgorithmModal) onOpenAlgorithmModal();
                      else useUiStore.getState().setShowAlgorithmModal(true);
                    }}
                  >
                    <span>{t.algoInsertMenuItem}</span>
                  </button>
                  {onInsertAbstract && (
                    <div className="wq-simple-sub-wrap">
                      <button
                        type="button"
                        role="menuitem"
                        className={`wq-simple-insert-item ${simpleInsertSub === "abstract" ? "is-active" : ""}`}
                        onClick={() =>
                          setSimpleInsertSub((prev) => (prev === "abstract" ? "none" : "abstract"))
                        }
                      >
                        <span>{t.abstractMenuLabel} ▸</span>
                      </button>
                      {simpleInsertSub === "abstract" && (
                        <div className="wq-simple-sub-panel">
                          <label className="wq-smart-bib-nocite">
                            <input
                              type="checkbox"
                              checked={abstractKeywords}
                              onChange={(e) => setAbstractKeywords(e.target.checked)}
                            />
                            <span>{t.abstractIncludeKeywords}</span>
                          </label>
                          <div className="wq-spacing-preset-row">
                            {([
                              ["fr-en", "FR + EN"],
                              ["ar-en", "AR + EN"],
                              ["fr", "FR"],
                              ["en", "EN"],
                              ["ar", "AR"],
                              ["fr-en-ar", "FR+EN+AR"],
                            ] as const).map(([modeId, lbl]) => (
                              <button
                                key={modeId}
                                type="button"
                                className="wq-vis-mini-btn"
                                onClick={() => {
                                  onInsertAbstract(modeId, abstractKeywords);
                                  setSimpleInsertSub("none");
                                  setShowSimpleInsertMenu(false);
                                }}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {(onInsertPageNumbering || onApplyFrontMatterBody) && (
                    <div className="wq-simple-sub-wrap">
                      <button
                        type="button"
                        role="menuitem"
                        className={`wq-simple-insert-item ${simpleInsertSub === "pagenum" ? "is-active" : ""}`}
                        onClick={() =>
                          setSimpleInsertSub((prev) => (prev === "pagenum" ? "none" : "pagenum"))
                        }
                      >
                        <span>{t.pageNumMenuLabel} ▸</span>
                      </button>
                      {simpleInsertSub === "pagenum" && (
                        <div className="wq-simple-sub-panel">
                          {onApplyFrontMatterBody && (
                            <button
                              type="button"
                              className="wq-vis-mini-btn is-accent"
                              onClick={() => {
                                onApplyFrontMatterBody();
                                setSimpleInsertSub("none");
                                setShowSimpleInsertMenu(false);
                              }}
                            >
                              {t.pageNumPresetFrontBody}
                            </button>
                          )}
                          <div className="wq-spacing-preset-row">
                            {([
                              ["roman", "i, ii…"],
                              ["Roman", "I, II…"],
                              ["arabic", "1, 2…"],
                              ["gobble", t.pageNumHidden],
                            ] as const).map(([styleId, lbl]) => (
                              <button
                                key={styleId}
                                type="button"
                                className="wq-vis-mini-btn"
                                onClick={() => {
                                  onInsertPageNumbering?.(`\\pagenumbering{${styleId}}`);
                                  setSimpleInsertSub("none");
                                  setShowSimpleInsertMenu(false);
                                }}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {onInsertTheorem && (
                    <div className="wq-simple-sub-wrap">
                      <button
                        type="button"
                        role="menuitem"
                        className={`wq-simple-insert-item ${simpleInsertSub === "theorem" ? "is-active" : ""}`}
                        onClick={() =>
                          setSimpleInsertSub((prev) => (prev === "theorem" ? "none" : "theorem"))
                        }
                      >
                        <span>{t.theoremMenuLabel} ▸</span>
                      </button>
                      {simpleInsertSub === "theorem" && (
                        <div className="wq-simple-sub-panel">
                          <div className="wq-spacing-preset-row">
                            {([
                              ["theorem", t.thmTheorem],
                              ["definition", t.thmDefinition],
                              ["lemma", t.thmLemma],
                              ["proposition", t.thmProposition],
                              ["corollary", t.thmCorollary],
                              ["example", t.thmExample],
                              ["remark", t.thmRemark],
                              ["proof", t.thmProof],
                            ] as const).map(([kindId, lbl]) => (
                              <button
                                key={kindId}
                                type="button"
                                className="wq-vis-mini-btn"
                                onClick={() => {
                                  onInsertTheorem(kindId);
                                  setSimpleInsertSub("none");
                                  setShowSimpleInsertMenu(false);
                                }}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {onInsertLink && (
                    <div className="wq-simple-sub-wrap">
                      <button
                        type="button"
                        role="menuitem"
                        className={`wq-simple-insert-item ${simpleInsertSub === "link" ? "is-active" : ""}`}
                        onClick={() =>
                          setSimpleInsertSub((prev) => (prev === "link" ? "none" : "link"))
                        }
                      >
                        <span>{t.insertLinkLabel} ▸</span>
                      </button>
                      {simpleInsertSub === "link" && (
                        <div className="wq-simple-sub-panel">
                          <input
                            type="url"
                            className="wq-modal-input"
                            dir="ltr"
                            value={linkUrlDraft}
                            placeholder="https://..."
                            onChange={(e) => setLinkUrlDraft(e.target.value)}
                          />
                          <input
                            type="text"
                            className="wq-modal-input"
                            value={linkTextDraft}
                            placeholder={t.insertLinkTextPlaceholder}
                            onChange={(e) => setLinkTextDraft(e.target.value)}
                          />
                          <button
                            type="button"
                            className="wq-vis-mini-btn is-accent"
                            onClick={() => {
                              if (!linkUrlDraft.trim()) return;
                              onInsertLink(linkUrlDraft.trim(), linkTextDraft.trim());
                              setLinkTextDraft("");
                              setSimpleInsertSub("none");
                              setShowSimpleInsertMenu(false);
                            }}
                          >
                            {t.spacingInsertBtn}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {onInsertTwoColumns && (
                    <button
                      type="button"
                      role="menuitem"
                      className="wq-simple-insert-item"
                      onClick={() => {
                        setShowSimpleInsertMenu(false);
                        onInsertTwoColumns();
                      }}
                    >
                      <span>{t.insertTwoColsLabel}</span>
                    </button>
                  )}
                  {onInsertHorizontalRule && (
                    <button
                      type="button"
                      role="menuitem"
                      className="wq-simple-insert-item"
                      onClick={() => {
                        setShowSimpleInsertMenu(false);
                        onInsertHorizontalRule();
                      }}
                    >
                      <span>{t.insertHruleLabel}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("lof");
                    }}
                  >
                    <span>{t.ribbonInsertLof}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("lot");
                    }}
                  >
                    <span>{t.ribbonInsertLot}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("bibliography");
                    }}
                  >
                    <span>{t.ribbonInsertBibliography}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("appendix");
                    }}
                  >
                    <span>{t.ribbonInsertAppendix}</span>
                  </button>
                  <div className="wq-simple-insert-sub">
                    <button
                      type="button"
                      role="menuitem"
                      className={`wq-simple-insert-item ${simpleInsertSub === "starredHeading" ? "is-active" : ""}`}
                      onClick={() =>
                        setSimpleInsertSub((prev) =>
                          prev === "starredHeading" ? "none" : "starredHeading",
                        )
                      }
                    >
                      <span>{t.ribbonInsertStarredHeadings} ▸</span>
                    </button>
                    {simpleInsertSub === "starredHeading" && (
                      <div className="wq-simple-sub-panel">
                        {starredHeadingOptions.map((opt) => (
                          <button
                            key={opt.cmd}
                            type="button"
                            className="wq-simple-insert-item"
                            onClick={() => {
                              insertStarredHeading(opt.cmd);
                              setSimpleInsertSub("none");
                              setShowSimpleInsertMenu(false);
                            }}
                          >
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("toc");
                    }}
                  >
                    <span>{t.ribbonInsertToc}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertCalloutBox();
                    }}
                  >
                    <span>{t.ribbonInsertCallout}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertFootnote();
                    }}
                  >
                    <span>{t.ribbonInsertFootnote}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      onInsertSmartBlock("pagebreak");
                    }}
                  >
                    <span>{t.ribbonInsertPageBreak}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wq-simple-insert-item"
                    onClick={() => {
                      setShowSimpleInsertMenu(false);
                      useUiStore.getState().setShowSpellcheck((v) => !v);
                    }}
                  >
                    <span>
                      {uiLang === "ar"
                        ? "المدقق الإملائي"
                        : uiLang === "en"
                          ? "Spellcheck"
                          : "Correcteur orthographique"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wq-word-ribbon" role="toolbar" aria-label="Ruban Microsoft Word LaTeX">
      <div className="wq-ribbon-tabs" role="tablist">
        {(
          [
            ["home", t.ribbonTabHome],
            ["insert", t.ribbonTabInsert],
            ["layout", t.ribbonTabLayout],
            ["references", t.ribbonTabReferences],
          ] as const
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={activeTab === tabId}
            className={`wq-ribbon-tab ${activeTab === tabId ? "active" : ""}`}
            onClick={() => setActiveTab(tabId)}
          >
            {label}
          </button>
        ))}
        {onTogglePageGrid && (
          <div className="wq-ribbon-grid-ctrl">
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-grid-btn ${pageGridEnabled ? "is-active" : ""}`}
              aria-pressed={pageGridEnabled}
              onClick={onTogglePageGrid}
              title="Afficher la grille en cm sur la feuille pour placer les décorations librement"
            >
              <IconGrid size={16} />
              <span>{t.ribbonGridLabel} {pageGridEnabled ? "ON" : "OFF"}</span>
            </button>
            {pageGridEnabled && onChangePageGridStep && (
              <select
                className="wq-ribbon-select wq-ribbon-select-xs"
                aria-label="Pas de grille"
                value={pageGridStepCm}
                onChange={(e) =>
                  onChangePageGridStep(Number(e.target.value) === 1 ? 1 : 0.5)
                }
              >
                <option value={0.5}>0.5 cm</option>
                <option value={1}>1 cm</option>
              </select>
            )}
          </div>
        )}
        <div
          className="wq-ribbon-class-pill"
          dir="auto"
          title={`\\documentclass{${docClassInfo.docClass}}`}
        >
          {(() => {
            const cls = docClassInfo.docClass.toLowerCase();
            if (cls === "report") {
              return uiLang === "ar" ? "تقرير" : uiLang === "en" ? "Report" : "Rapport";
            }
            if (cls === "book") {
              return uiLang === "ar" ? "كتاب" : uiLang === "en" ? "Book" : "Livre";
            }
            if (cls === "beamer") {
              return uiLang === "ar" ? "شرائح" : uiLang === "en" ? "Slides" : "Diapositives";
            }
            if (cls === "letter") {
              return uiLang === "ar" ? "رسالة" : uiLang === "en" ? "Letter" : "Lettre";
            }
            if (cls === "article") {
              return uiLang === "ar" ? "مقال" : "Article";
            }
            return cls.charAt(0).toUpperCase() + cls.slice(1);
          })()}
        </div>
      </div>

      {activeTab === "home" && (
        <div className="wq-ribbon-row">
          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-icon-btn"
              disabled={!editor?.can().undo()}
              onClick={() => editor?.chain().focus().undo().run()}
              title={`${t.ribbonUndo} (Ctrl+Z)`}
              aria-label={t.ribbonUndo}
            >
              <IconUndo size={15} />
            </button>
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-icon-btn"
              disabled={!editor?.can().redo()}
              onClick={() => editor?.chain().focus().redo().run()}
              title={`${t.ribbonRedo} (Ctrl+Y)`}
              aria-label={t.ribbonRedo}
            >
              <IconRedo size={15} />
            </button>
          </div>

          {/* Style / Chapitres dynamiques */}
          <div className="wq-ribbon-group">
            <select
              className="wq-ribbon-select"
              aria-label="Style de bloc"
              value={headingStyleVal}
              onChange={(e) => applyHeadingCommand(e.target.value)}
              disabled={!editor}
            >
              <option value="p">{t.ribbonStyleParagraph}</option>
              <optgroup label={t.ribbonStyleGroupNumbered}>
                <option value="part">{t.ribbonStylePart}</option>
                {docClassInfo.supportsChapters && (
                  <option value="chapter">{t.ribbonStyleChapter}</option>
                )}
                <option value="section">{t.ribbonStyleH1}</option>
                <option value="subsection">{t.ribbonStyleH2}</option>
                <option value="subsubsection">{t.ribbonStyleH3}</option>
                <option value="paragraph">{t.ribbonStyleH4}</option>
                <option value="subparagraph">{t.ribbonStyleSubparagraph}</option>
              </optgroup>
              <optgroup label={t.ribbonStyleGroupStarred}>
                {starredHeadingOptions.map((opt) => (
                  <option key={opt.cmd} value={`${opt.cmd}*`}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            </select>
            {editor?.isActive("heading") && (
              <>
                <button
                  type="button"
                  className={`wq-ribbon-btn ${isStarredHeading ? "active" : ""}`}
                  aria-pressed={isStarredHeading}
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .updateAttributes("heading", {
                        starred: !isStarredHeading,
                        addToToc: false,
                      })
                      .run()
                  }
                  title={t.ribbonHeadingStarred}
                >
                  *
                </button>
                {isStarredHeading && (
                  <label
                    className="wq-ribbon-btn"
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                    title={t.ribbonHeadingAddToTocTitle}
                  >
                    <input
                      type="checkbox"
                      checked={isAddToToc}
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
              </>
            )}
          </div>

          {/* Police globale du document OU sélection locale + famille & taille sur sélection */}
          <div className="wq-ribbon-group">
            <FontPickerDropdown
              compact
              value={displayedRibbonFont || LATEX_ORIGINAL_MAIN_FONT}
              installedFonts={availableFonts}
              arabicFonts={availableArabicFonts}
              role="all"
              ariaLabel={t.ribbonDocFontLabel}
              title={
                effectiveFontScope === "selection"
                  ? "Police sur la sélection (\\fontspec) — cliquez pour changer"
                  : t.ribbonDocFontLabel
              }
              scopeSelector={{
                hasSelection: hasTextSelection,
                scope: effectiveFontScope,
                onScopeChange: setFontScope,
              }}
              onChange={handleRibbonFontPick}
              onHoverPreview={(f) => {
                if (effectiveFontScope === "document") {
                  onHoverPreviewFont?.(f);
                }
              }}
            />

            <FontPickerDropdown
              compact
              value={activeArabicFont}
              installedFonts={availableFonts}
              arabicFonts={availableArabicFonts}
              role="arabic"
              ariaLabel={t.ribbonArabicFontLabel}
              title={t.ribbonArabicFontLabel}
              onChange={onChangeArabicFont}
            />

            <select
              className="wq-ribbon-select"
              aria-label={t.ribbonInlineFamilyLabel}
              title={t.ribbonInlineFamilyLabel}
              value={activeStyleAttrs.fontFamily ?? ""}
              onChange={(e) =>
                applyLatexTextStylePatch(editor, {
                  fontFamily: e.target.value || null,
                })
              }
              disabled={!editor}
            >
              <option value="">Aa</option>
              <option value="serif">Serif (\textrm)</option>
              <option value="sans">Sans (\textsf)</option>
              <option value="mono">Mono (\texttt)</option>
              <option value="smallcaps">Petites maj. (\textsc)</option>
            </select>

            <select
              className="wq-ribbon-select"
              aria-label={t.ribbonInlineSizeLabel}
              title={t.ribbonInlineSizeLabel}
              value={activeStyleAttrs.fontSize ?? ""}
              onChange={(e) =>
                applyLatexTextStylePatch(editor, {
                  fontSize: e.target.value || null,
                })
              }
              disabled={!editor}
            >
              <option value="">{t.ribbonSizeNormal}</option>
              <option value="tiny">tiny (7pt)</option>
              <option value="scriptsize">scriptsize (8pt)</option>
              <option value="footnotesize">footnotesize (9pt)</option>
              <option value="small">small (10pt)</option>
              <option value="large">large (12pt)</option>
              <option value="Large">Large (14pt)</option>
              <option value="LARGE">LARGE (17pt)</option>
              <option value="huge">huge (20pt)</option>
              <option value="Huge">Huge (24pt)</option>
            </select>
          </div>

          {/* Formatage inline + couleurs LaTeX */}
          <div className="wq-ribbon-group">
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("bold") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title={`${t.ribbonBold} (Ctrl+B)`}
            >
              <strong>G</strong>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("italic") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title={`${t.ribbonItalic} (Ctrl+I)`}
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("underline") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              title={`${t.ribbonUnderline} (Ctrl+U)`}
            >
              <u>S</u>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("strike") ? "active" : ""}`}
              onClick={() => {
                onEnsurePackages?.(["ulem"]);
                editor?.chain().focus().toggleStrike().run();
              }}
              title={t.ribbonStrike}
            >
              <s>ab</s>
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("superscript") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleMark("superscript").run()}
              title={t.ribbonSuperscript}
            >
              x²
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("subscript") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleMark("subscript").run()}
              title={t.ribbonSubscript}
            >
              x₂
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("code") ? "active" : ""}`}
              onClick={() => editor?.chain().focus().toggleCode().run()}
              title={t.ribbonCode}
            >
              {"{ }"}
            </button>

            <ColorPalettePicker
              compact
              allowReset
              resetLabel="Couleur automatique"
              buttonText="A"
              title={t.ribbonTextColor}
              value={activeStyleAttrs.color ?? undefined}
              fallbackColor={textColor}
              themePalette={themePalette}
              onChange={(hex) => {
                if (hex) {
                  setTextColor(hex);
                  onEnsurePackages?.(["xcolor"]);
                }
                applyLatexTextStylePatch(editor, { color: hex ?? null });
              }}
            />

            <ColorPalettePicker
              compact
              allowReset
              resetLabel="Sans surlignage"
              buttonText="ab"
              title={t.ribbonHighlightColor}
              value={activeStyleAttrs.highlight ?? undefined}
              fallbackColor={highlightColor}
              themePalette={themePalette}
              onChange={(hex) => {
                if (hex) {
                  setHighlightColor(hex);
                  onEnsurePackages?.(["xcolor"]);
                }
                applyLatexTextStylePatch(editor, { highlight: hex ?? null });
              }}
            />
          </div>

          {/* Alignement + Direction + Listes */}
          <div className="wq-ribbon-group">
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive({ textAlign: "left" }) ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive({ textAlign: "left" }))}
              onClick={() => editor?.chain().focus().setTextAlign("left").run()}
              title={t.ribbonAlignLeft}
              aria-label={t.ribbonAlignLeft}
            >
              <IconAlignLeft size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive({ textAlign: "center" }) ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive({ textAlign: "center" }))}
              onClick={() => editor?.chain().focus().setTextAlign("center").run()}
              title={t.ribbonAlignCenter}
              aria-label={t.ribbonAlignCenter}
            >
              <IconAlignCenter size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive({ textAlign: "right" }) ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive({ textAlign: "right" }))}
              onClick={() => editor?.chain().focus().setTextAlign("right").run()}
              title={t.ribbonAlignRight}
              aria-label={t.ribbonAlignRight}
            >
              <IconAlignRight size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive({ textAlign: "justify" }) ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive({ textAlign: "justify" }))}
              onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
              title={t.ribbonAlignJustify}
              aria-label={t.ribbonAlignJustify}
            >
              <IconAlignJustify size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${!isManualDir ? "active" : ""}`}
              aria-pressed={!isManualDir}
              onClick={() => applyBlockDirMode("auto")}
              title={t.ribbonDirAuto}
            >
              Auto{currentBlockDir ? ` (${currentBlockDir.toUpperCase()})` : ""}
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${isManualDir && currentBlockDir === "ltr" ? "active" : ""}`}
              aria-pressed={isManualDir && currentBlockDir === "ltr"}
              onClick={() => applyBlockDirMode("ltr")}
              title={t.ribbonDirLtr}
            >
              LTR
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${isManualDir && currentBlockDir === "rtl" ? "active" : ""}`}
              aria-pressed={isManualDir && currentBlockDir === "rtl"}
              onClick={() => applyBlockDirMode("rtl")}
              title={t.ribbonDirRtl}
            >
              RTL
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("bulletList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("bulletList"))}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title={t.ribbonBulletList}
              aria-label={t.ribbonBulletList}
            >
              <IconListBullet size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("orderedList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("orderedList"))}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              title={t.ribbonOrderedList}
              aria-label={t.ribbonOrderedList}
            >
              <IconListOrdered size={15} />
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn ${editor?.isActive("descriptionList") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("descriptionList"))}
              onClick={() =>
                editor
                  ?.chain()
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
                            content: [{ type: "text", text: "Définition." }],
                          },
                        ],
                      },
                    ],
                  })
                  .run()
              }
              title={t.ribbonDescriptionList}
            >
              Dt:
            </button>
            <button
              type="button"
              className={`wq-ribbon-btn wq-ribbon-icon-btn ${editor?.isActive("blockquote") ? "active" : ""}`}
              aria-pressed={Boolean(editor?.isActive("blockquote"))}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              title={t.ribbonQuote}
              aria-label={t.ribbonQuote}
            >
              <IconQuote size={15} />
            </button>
          </div>
        </div>
      )}

      {activeTab === "insert" && (
        <div className="wq-ribbon-row">
          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("maketitle")}
            >
              {t.ribbonInsertTitlePage}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("toc")}
            >
              {t.ribbonInsertToc}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("lof")}
            >
              {t.ribbonInsertLof}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("lot")}
            >
              {t.ribbonInsertLot}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("pagebreak")}
            >
              {t.ribbonInsertPageBreak}
            </button>
            {onInsertPageNumbering && (
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={() => onInsertPageNumbering("\\pagenumbering{roman}")}
                title={t.pageNumMenuLabel}
              >
                {t.pageNumProBtn}
              </button>
            )}
            {onInsertAbstract && (
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={() => onInsertAbstract("fr-en", true)}
                title={t.abstractMenuLabel}
              >
                Abstract
              </button>
            )}
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => {
                if (onOpenAlgorithmModal) onOpenAlgorithmModal();
                else useUiStore.getState().setShowAlgorithmModal(true);
              }}
              title={t.algoInsertMenuItem}
            >
              {t.algoProBtn}
            </button>
          </div>

          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() =>
                editor
                  ?.chain()
                  .focus()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run()
              }
            >
              {t.ribbonInsertTable}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={onOpenAdvancedTableTool}
            >
              {t.ribbonTableAdvanced}
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onOpenImageTool}>
              {t.ribbonInsertImage}
            </button>
          </div>

          <div className="wq-ribbon-group">
            <select
              className="wq-ribbon-select"
              aria-label={t.ribbonInsertStarredHeadings}
              title={t.ribbonInsertStarredHeadings}
              value=""
              disabled={!editor}
              onChange={(e) => {
                if (!e.target.value) return;
                insertStarredHeading(e.target.value);
              }}
            >
              <option value="">{t.ribbonInsertStarredHeadings}…</option>
              {starredHeadingOptions.map((opt) => (
                <option key={opt.cmd} value={opt.cmd}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="wq-ribbon-group">
            <button type="button" className="wq-ribbon-btn" onClick={onInsertInlineMath}>
              $x$
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onInsertDisplayMath}>
              ∑ {t.ribbonInsertDisplayMath}
            </button>
            {onOpenMathEquationModal && (
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={onOpenMathEquationModal}
                title={t.mathEqModalTitle}
              >
                ∫ {t.mathEqOpenBuilderBtn}
              </button>
            )}
            {onToggleMathSymbols && (
              <button
                type="button"
                className={`wq-ribbon-btn ${showMathSymbols ? "active" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleMathSymbols}
                title={`${t.ribbonMathSymbols} (Ctrl+Shift+M)`}
              >
                π {t.ribbonMathSymbols}
              </button>
            )}
            <button type="button" className="wq-ribbon-btn" onClick={onInsertCalloutBox}>
              {t.ribbonInsertCallout}
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onInsertTheoremBox}>
              {t.ribbonInsertTheorem}
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onInsertArabicBlock}>
              {t.ribbonInsertArabic}
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onInsertCodeBlock}>
              {t.ribbonInsertCode}
            </button>
            <button type="button" className="wq-ribbon-btn" onClick={onInsertRawBlock}>
              {t.ribbonInsertRaw}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-btn-accent"
              onClick={onTriggerSlashMenu}
              title={t.ribbonSlashMenu}
            >
              /
            </button>
            <button
              type="button"
              className="wq-ribbon-btn wq-ribbon-btn-accent"
              onClick={onTriggerBackslashMenu}
              title={t.ribbonBackslashMenu}
            >
              \
            </button>
          </div>
        </div>
      )}

      {activeTab === "layout" && (
        <div className="wq-ribbon-row">
          <div className="wq-ribbon-group">
            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutClassLabel}</span>
              <select
                className="wq-ribbon-select"
                value={docClassInfo.docClass}
                onChange={(e) => handleClassSelect(e.target.value)}
              >
                <option value="article">article</option>
                <option value="report">report (\chapter)</option>
                <option value="book">book (\chapter)</option>
                <option value="beamer">beamer (slides)</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutFontSizeLabel}</span>
              <select
                className="wq-ribbon-select"
                value={docClassInfo.fontSizePt}
                onChange={(e) =>
                  onChangeDocumentLayout({
                    fontSizePt: e.target.value as LatexFontSizeOption,
                  })
                }
              >
                <option value="10pt">10pt</option>
                <option value="11pt">11pt</option>
                <option value="12pt">12pt</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutPaperLabel}</span>
              <select
                className="wq-ribbon-select"
                value={docClassInfo.paperSize}
                onChange={(e) =>
                  onChangeDocumentLayout({
                    paperSize: e.target.value as LatexPaperSizeOption,
                  })
                }
              >
                <option value="a4paper">A4</option>
                <option value="letterpaper">US Letter</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutColumnsLabel}</span>
              <select
                className="wq-ribbon-select"
                value={docClassInfo.twocolumn ? "2" : "1"}
                onChange={(e) =>
                  onChangeDocumentLayout({ twocolumn: e.target.value === "2" })
                }
              >
                <option value="1">1 col</option>
                <option value="2">2 col</option>
              </select>
            </label>
          </div>

          <div className="wq-ribbon-group">
            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutMarginsLabel}</span>
              <select
                className="wq-ribbon-select"
                value={String(activeMarginsCm)}
                onChange={(e) =>
                  onChangeDocumentLayout({
                    marginsCm: Number.parseFloat(e.target.value),
                  })
                }
              >
                <option value="1.5">1.5 cm</option>
                <option value="2.5">2.5 cm</option>
                <option value="3.2">3.2 cm</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutSpacingLabel}</span>
              <select
                className="wq-ribbon-select"
                value={activeLineSpacing}
                onChange={(e) =>
                  onChangeDocumentLayout({
                    lineSpacing: e.target.value as "single" | "onehalf" | "double",
                  })
                }
              >
                <option value="single">1.0</option>
                <option value="onehalf">1.5</option>
                <option value="double">2.0</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutLangLabel}</span>
              <select
                className="wq-ribbon-select"
                value={bilingualMode}
                onChange={(e) =>
                  onChangeBilingualSettings({
                    mode: e.target.value as BilingualDocMode,
                  })
                }
              >
                <option value="auto">
                  {t.ribbonLangAuto} ({effectiveMainLang === "arabic" ? "AR" : effectiveMainLang === "english" ? "EN" : "FR"})
                </option>
                <option value="french">Français (FR)</option>
                <option value="arabic">العربية (AR)</option>
                <option value="english">English (EN)</option>
              </select>
            </label>

            <label className="wq-ribbon-labeled">
              <span>{t.ribbonLayoutDigitsLabel}</span>
              <select
                className="wq-ribbon-select"
                value={arabicDigits}
                onChange={(e) =>
                  onChangeBilingualSettings({
                    digits: e.target.value as ArabicDigitsMode,
                  })
                }
              >
                <option value="western">{t.ribbonDigitsWestern}</option>
                <option value="eastern">{t.ribbonDigitsEastern}</option>
              </select>
            </label>

            {(onInsertVerticalSpace || onInsertHorizontalSpace) && (
              <div className="wq-simple-insert-wrap" ref={spacingMenuRef}>
                <button
                  type="button"
                  className={`wq-ribbon-btn ${showSpacingMenu ? "active" : ""}`}
                  aria-expanded={showSpacingMenu}
                  onClick={() => setShowSpacingMenu((v) => !v)}
                  title={t.spacingMenuLabel}
                >
                  <span aria-hidden="true">↕↔</span>
                  <span>{t.spacingMenuLabel}</span>
                  <IconChevronDown size={14} />
                </button>
                {showSpacingMenu && renderSpacingPopover()}
              </div>
            )}

            {onOpenThemeTab && (
              <button
                type="button"
                className="wq-ribbon-btn wq-ribbon-btn-accent"
                onClick={onOpenThemeTab}
              >
                {t.ribbonOpenThemeBtn}
              </button>
            )}
            {onInjectEssentialPackages && (
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={onInjectEssentialPackages}
                title={t.ribbonEssentialPackagesTitle}
              >
                {t.ribbonEssentialPackagesBtn}
              </button>
            )}
          </div>
        </div>
      )}

      {pendingArticleConvert && (
        <div className="wq-ribbon-warn-bar" role="alert">
          <span>
            {t.ribbonChapterConvertWarn.replace("{count}", String(chapterCount))}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn is-primary"
            onClick={() => {
              setPendingArticleConvert(false);
              onChangeDocumentLayout({
                docClass: "article",
                convertChaptersToSections: true,
              });
            }}
          >
            {t.ribbonChapterConvertBtn}
          </button>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => setPendingArticleConvert(false)}
          >
            {t.cancel}
          </button>
        </div>
      )}

      {activeTab === "references" && (
        <div className="wq-ribbon-row">
          <div className="wq-ribbon-group">
            <button type="button" className="wq-ribbon-btn" onClick={onInsertFootnote}>
              {t.ribbonInsertFootnote}
            </button>
            <div className="wq-ribbon-inline-form">
              <input
                type="text"
                className="wq-ribbon-mini-input"
                dir="ltr"
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                placeholder="sec:intro"
              />
              <button
                type="button"
                className="wq-ribbon-btn"
                onClick={() => {
                  const clean = labelDraft.trim().replace(/\s+/g, "-");
                  if (!clean || !editor) return;
                  editor
                    .chain()
                    .focus()
                    .insertContent({
                      type: "inlineLatexRaw",
                      attrs: { rawLatex: `\\label{${clean}}` },
                    })
                    .run();
                  setLabelDraft("");
                }}
              >
                + \label
              </button>
            </div>
          </div>

          <div className="wq-ribbon-group">
            <select
              className="wq-ribbon-select"
              value=""
              aria-label={t.ribbonInsertRef}
              onChange={(e) => {
                const target = e.target.value;
                if (!target || !editor) return;
                const cmd = target.startsWith("eq:") ? "\\eqref" : "\\ref";
                if (target.startsWith("eq:")) {
                  onEnsurePackages?.(["amsmath"]);
                }
                editor
                  .chain()
                  .focus()
                  .insertContent({
                    type: "inlineLatexRaw",
                    attrs: { rawLatex: `${cmd}{${target}}` },
                  })
                  .run();
              }}
            >
              <option value="">
                {t.ribbonInsertRef} ({labels.length})
              </option>
              {labels.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name} (L{l.line})
                </option>
              ))}
            </select>

            <select
              className="wq-ribbon-select"
              value=""
              aria-label={t.ribbonInsertCite}
              onChange={(e) => {
                const key = e.target.value;
                if (!key || !editor) return;
                editor
                  .chain()
                  .focus()
                  .insertContent({
                    type: "inlineLatexRaw",
                    attrs: { rawLatex: `\\cite{${key}}` },
                  })
                  .run();
              }}
            >
              <option value="">
                {t.ribbonInsertCite} ({allCiteKeys.length})
              </option>
              {allCiteKeys.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.key}
                  {c.hint ? ` — ${c.hint}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="wq-ribbon-group">
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => useUiStore.getState().setShowBibManager(true)}
            >
              {uiLang === "ar"
                ? "إدارة المراجع (.bib)"
                : uiLang === "en"
                  ? "Manage .bib (DOI/Zotero)"
                  : "Gérer .bib (DOI/Zotero)"}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("bibliography")}
            >
              {t.ribbonInsertBibliography}
            </button>
            <button
              type="button"
              className="wq-ribbon-btn"
              onClick={() => onInsertSmartBlock("appendix")}
            >
              {t.ribbonInsertAppendix}
            </button>
          </div>
        </div>
      )}

      {inTable && editor && (
        <div className="wq-ribbon-table-bar">
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            {t.ribbonTableAddRow}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            {t.ribbonTableDelRow}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            {t.ribbonTableAddCol}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            {t.ribbonTableDelCol}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            {t.ribbonTableDelete}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={onOpenAdvancedTableTool}
          >
            {t.ribbonTableAdvanced}
          </button>
        </div>
      )}
    </div>
  );
}
