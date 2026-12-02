import type { Editor } from "@tiptap/react";
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";

export interface WordRibbonProps {
  editor: Editor | null;
  uiLang: UiLang;
  onOpenImageTool: () => void;
  onOpenAdvancedTableTool: () => void;
  onTriggerSlashMenu: () => void;
  onTriggerBackslashMenu: () => void;
  onInsertInlineMath: () => void;
  onInsertDisplayMath: () => void;
}

function getCurrentHeadingSelectValue(editor: Editor | null): string {
  if (!editor) return "p";
  for (const level of [1, 2, 3, 4] as const) {
    if (editor.isActive("heading", { level })) {
      return `h${level}`;
    }
  }
  return "p";
}

export function WordRibbon({
  editor,
  uiLang,
  onOpenImageTool,
  onOpenAdvancedTableTool,
  onTriggerSlashMenu,
  onTriggerBackslashMenu,
  onInsertInlineMath,
  onInsertDisplayMath,
}: WordRibbonProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const headingVal = getCurrentHeadingSelectValue(editor);
  const inTable = Boolean(editor?.isActive("table"));

  const applyHeadingChange = (val: string) => {
    if (!editor) return;
    if (val === "p") {
      editor.chain().focus().setParagraph().run();
      return;
    }
    const level = Number.parseInt(val.slice(1), 10) as 1 | 2 | 3 | 4;
    if (level >= 1 && level <= 4) {
      editor.chain().focus().setHeading({ level }).run();
    }
  };

  const applyBlockDir = (dir: "ltr" | "rtl") => {
    if (!editor) return;
    const typeName = editor.isActive("heading")
      ? "heading"
      : editor.isActive("blockquote")
        ? "blockquote"
        : "paragraph";
    editor.chain().focus().updateAttributes(typeName, { dir }).run();
  };

  return (
    <div className="wq-word-ribbon" role="toolbar" aria-label="Ruban Word LaTeX">
      <div className="wq-ribbon-row">
        {/* Historique */}
        <div className="wq-ribbon-group">
          <button
            type="button"
            className="wq-ribbon-btn"
            disabled={!editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
            title={t.ribbonUndo}
          >
            ↶
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            disabled={!editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
            title={t.ribbonRedo}
          >
            ↷
          </button>
        </div>

        {/* Style paragraphe / titres */}
        <div className="wq-ribbon-group">
          <select
            className="wq-ribbon-select"
            aria-label="Style"
            value={headingVal}
            onChange={(e) => applyHeadingChange(e.target.value)}
            disabled={!editor}
          >
            <option value="p">{t.ribbonStyleParagraph}</option>
            <option value="h1">{t.ribbonStyleH1}</option>
            <option value="h2">{t.ribbonStyleH2}</option>
            <option value="h3">{t.ribbonStyleH3}</option>
            <option value="h4">{t.ribbonStyleH4}</option>
          </select>
        </div>

        {/* Mise en forme texte */}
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
            className={`wq-ribbon-btn ${editor?.isActive("code") ? "active" : ""}`}
            onClick={() => editor?.chain().focus().toggleCode().run()}
            title={t.ribbonCode}
          >
            {"{ }"}
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive("strike") ? "active" : ""}`}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
            title={t.ribbonStrike}
          >
            <s>ab</s>
          </button>
        </div>

        {/* Alignement & Direction LTR/RTL */}
        <div className="wq-ribbon-group">
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ textAlign: "left" }) ? "active" : ""}`}
            onClick={() => editor?.chain().focus().setTextAlign("left").run()}
            title={t.ribbonAlignLeft}
          >
            ⫷
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ textAlign: "center" }) ? "active" : ""}`}
            onClick={() => editor?.chain().focus().setTextAlign("center").run()}
            title={t.ribbonAlignCenter}
          >
            ≡
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ textAlign: "right" }) ? "active" : ""}`}
            onClick={() => editor?.chain().focus().setTextAlign("right").run()}
            title={t.ribbonAlignRight}
          >
            ⫸
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ textAlign: "justify" }) ? "active" : ""}`}
            onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
            title={t.ribbonAlignJustify}
          >
            ≣
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ dir: "ltr" }) ? "active" : ""}`}
            onClick={() => applyBlockDir("ltr")}
            title={t.ribbonDirLtr}
          >
            LTR
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive({ dir: "rtl" }) ? "active" : ""}`}
            onClick={() => applyBlockDir("rtl")}
            title={t.ribbonDirRtl}
          >
            RTL
          </button>
        </div>

        {/* Listes & Citation */}
        <div className="wq-ribbon-group">
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive("bulletList") ? "active" : ""}`}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            title={t.ribbonBulletList}
          >
            • Liste
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive("orderedList") ? "active" : ""}`}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            title={t.ribbonOrderedList}
          >
            1. Liste
          </button>
          <button
            type="button"
            className={`wq-ribbon-btn ${editor?.isActive("blockquote") ? "active" : ""}`}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            title={t.ribbonQuote}
          >
            ❝
          </button>
        </div>

        {/* Insertions LaTeX & Word */}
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
            title={t.ribbonInsertTable}
          >
            {t.ribbonInsertTable}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={onOpenImageTool}
            title={t.ribbonInsertImage}
          >
            {t.ribbonInsertImage}
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={onInsertInlineMath}
            title={t.ribbonInsertInlineMath}
          >
            $x$
          </button>
          <button
            type="button"
            className="wq-ribbon-btn"
            onClick={onInsertDisplayMath}
            title={t.ribbonInsertDisplayMath}
          >
            ∑ Bloc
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
