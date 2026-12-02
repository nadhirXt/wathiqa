import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { readProjectImageBlobUrl } from "../../fsClient.ts";
import type { UiLang } from "../../i18n/translations.ts";
import type { LatexOutline } from "../outline/latexOutline.ts";
import type { SmartBlockKind } from "./latexTiptapCodec.ts";
import { safeRenderMathIntoElement } from "./safeKatex.ts";

export interface VisualEditorContextValue {
  projectTexPath: string | null;
  uiLang: UiLang;
  hasChapters: boolean;
  outline: LatexOutline;
  titlePreview: {
    title: string;
    author: string;
    date: string;
  };
  bibEntriesCount: number;
  onUpdateTitleMeta?: (meta: { title?: string; author?: string; date?: string }) => void;
  onJumpToLine?: (line: number) => void;
}

export const VisualEditorContext = createContext<VisualEditorContextValue>({
  projectTexPath: null,
  uiLang: "fr",
  hasChapters: false,
  outline: { headings: [], figures: [], tables: [], hasChapters: false },
  titlePreview: { title: "", author: "", date: "" },
  bibEntriesCount: 0,
});

function extractMathInnerAndKind(
  rawLatex: string,
  fallbackKind: string,
): { kind: string; inner: string } {
  const trimmed = rawLatex.trim();
  if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length >= 4) {
    return { kind: "$$", inner: trimmed.slice(2, -2).trim() };
  }
  if (trimmed.startsWith("\\[") && trimmed.endsWith("\\]") && trimmed.length >= 4) {
    return { kind: "\\[", inner: trimmed.slice(2, -2).trim() };
  }
  const m = /^\\begin\{([^}\s]+)\}([\s\S]*)\\end\{\1\}$/.exec(trimmed);
  if (m) {
    return { kind: m[1]!, inner: (m[2] ?? "").trim() };
  }
  return { kind: fallbackKind || "equation", inner: trimmed };
}

function wrapMathInnerWithKind(kind: string, inner: string): string {
  const clean = inner.trim();
  if (kind === "$$") {
    return `$$\n${clean}\n$$`;
  }
  if (kind === "\\[") {
    return `\\[\n${clean}\n\\]`;
  }
  return `\\begin{${kind}}\n  ${clean}\n\\end{${kind}}`;
}

export function MathBlockView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const { uiLang } = useContext(VisualEditorContext);
  const rawLatex = String(node.attrs.rawLatex ?? "$$\nE = mc^2\n$$");
  const envName = String(node.attrs.envName ?? "equation");
  const [editing, setEditing] = useState(false);
  const parsed = useMemo(
    () => extractMathInnerAndKind(rawLatex, envName),
    [rawLatex, envName],
  );
  const [draftInner, setDraftInner] = useState(parsed.inner);
  const [draftKind, setDraftKind] = useState(parsed.kind);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const editPreviewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftInner(parsed.inner);
    setDraftKind(parsed.kind);
  }, [parsed.inner, parsed.kind]);

  const activeRaw = editing ? wrapMathInnerWithKind(draftKind, draftInner) : rawLatex;

  useEffect(() => {
    const target = editing ? editPreviewRef.current : previewRef.current;
    if (target) {
      safeRenderMathIntoElement(target, activeRaw, true);
    }
  }, [activeRaw, editing]);

  const commitEdit = () => {
    const nextRaw = wrapMathInnerWithKind(draftKind, draftInner);
    updateAttributes({ rawLatex: nextRaw, envName: draftKind });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-math-block ${selected ? "is-selected" : ""}`}
      data-drag-handle
    >
      {!editing ? (
        <div
          className="wq-vis-math-surface"
          dir="ltr"
          role="button"
          tabIndex={0}
          onClick={() => setEditing(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setEditing(true);
            }
          }}
          title={
            uiLang === "ar"
              ? "انقر لتحرير المعادلة"
              : uiLang === "en"
                ? "Click to edit equation"
                : "Cliquer pour éditer l'équation"
          }
        >
          <span className="wq-vis-badge-mini" contentEditable={false}>
            {parsed.kind}
          </span>
          <div ref={previewRef} className="wq-vis-katex-box" />
        </div>
      ) : (
        <div className="wq-vis-card-editor" dir="ltr" contentEditable={false}>
          <div className="wq-vis-card-editor-bar">
            <select
              value={draftKind}
              onChange={(e) => setDraftKind(e.target.value)}
              className="wq-vis-mini-select"
            >
              <option value="equation">equation</option>
              <option value="equation*">equation*</option>
              <option value="align">align</option>
              <option value="align*">align*</option>
              <option value="$$">$$ ... $$</option>
              <option value="\[">\[ ... \]</option>
            </select>
            <div className="wq-vis-card-editor-actions">
              <button
                type="button"
                className="wq-vis-mini-btn is-primary"
                onClick={commitEdit}
              >
                OK
              </button>
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={() => {
                  setDraftInner(parsed.inner);
                  setDraftKind(parsed.kind);
                  setEditing(false);
                }}
              >
                ×
              </button>
            </div>
          </div>
          <textarea
            className="wq-vis-code-textarea"
            rows={3}
            value={draftInner}
            onChange={(e) => setDraftInner(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                commitEdit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
            autoFocus
          />
          <div ref={editPreviewRef} className="wq-vis-katex-live-preview" />
        </div>
      )}
    </NodeViewWrapper>
  );
}

export function InlineMathView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const rawLatex = String(node.attrs.rawLatex ?? "$x$");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setDraft(rawLatex);
  }, [rawLatex]);

  useEffect(() => {
    if (!editing && spanRef.current) {
      safeRenderMathIntoElement(spanRef.current, rawLatex, false);
    }
  }, [editing, rawLatex]);

  const commit = () => {
    const trimmed = draft.trim() || "$x$";
    const normalized =
      trimmed.startsWith("$") || trimmed.startsWith("\\(")
        ? trimmed
        : `$${trimmed}$`;
    updateAttributes({ rawLatex: normalized });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      as="span"
      className={`wq-vis-inline-math ${selected ? "is-selected" : ""}`}
      dir="ltr"
    >
      {!editing ? (
        <span
          ref={spanRef}
          className="wq-vis-inline-math-render"
          role="button"
          tabIndex={0}
          onClick={() => setEditing(true)}
          title={rawLatex}
        />
      ) : (
        <span className="wq-vis-inline-edit-wrap" contentEditable={false}>
          <input
            type="text"
            className="wq-vis-inline-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraft(rawLatex);
                setEditing(false);
              }
            }}
            onBlur={commit}
            autoFocus
          />
        </span>
      )}
    </NodeViewWrapper>
  );
}

function summarizeInlineMacro(raw: string): { label: string; isRtlText: boolean } {
  const arMatch = /^\\(?:ar|textarabic|foreignlanguage\{arabic\})\s*\{([\s\S]*)\}$/.exec(
    raw.trim(),
  );
  if (arMatch?.[1]) {
    return { label: arMatch[1], isRtlText: true };
  }
  const frMatch = /^\\(?:fr|foreignlanguage\{french\})\s*\{([\s\S]*)\}$/.exec(
    raw.trim(),
  );
  if (frMatch?.[1]) {
    return { label: frMatch[1], isRtlText: false };
  }
  const refMatch = /^\\((?:eq|page|auto|name)?ref|cite[pt]?|autocite)\s*\{([^}]+)\}$/.exec(
    raw.trim(),
  );
  if (refMatch) {
    return { label: `[${refMatch[2]}]`, isRtlText: false };
  }
  const footnoteMatch = /^\\footnote\s*\{([\s\S]*)\}$/.exec(raw.trim());
  if (footnoteMatch) {
    const inner = footnoteMatch[1]!.replace(/\s+/g, " ").trim();
    const preview = inner.length > 26 ? `${inner.slice(0, 23)}…` : inner;
    return { label: `¹ ${preview || "Note"}`, isRtlText: false };
  }
  const labelMatch = /^\\label\s*\{([^}]+)\}$/.exec(raw.trim());
  if (labelMatch) {
    return { label: `🏷 ${labelMatch[1]!.trim()}`, isRtlText: false };
  }
  const compact = raw.replace(/\s+/g, " ").trim();
  return {
    label: compact.length > 34 ? `${compact.slice(0, 31)}…` : compact,
    isRtlText: false,
  };
}

export function InlineLatexRawView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);
  const summary = useMemo(() => summarizeInlineMacro(rawLatex), [rawLatex]);

  useEffect(() => {
    setDraft(rawLatex);
  }, [rawLatex]);

  const commit = () => {
    updateAttributes({ rawLatex: draft });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      as="span"
      className={`wq-vis-inline-raw ${summary.isRtlText ? "is-rtl-macro" : ""} ${selected ? "is-selected" : ""}`}
      dir={summary.isRtlText ? "rtl" : "ltr"}
    >
      {!editing ? (
        <span
          className="wq-vis-inline-raw-pill"
          role="button"
          tabIndex={0}
          onClick={() => setEditing(true)}
          title={rawLatex}
        >
          {summary.label}
        </span>
      ) : (
        <span className="wq-vis-inline-edit-wrap" dir="ltr" contentEditable={false}>
          <input
            type="text"
            className="wq-vis-inline-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraft(rawLatex);
                setEditing(false);
              }
            }}
            onBlur={commit}
            autoFocus
          />
        </span>
      )}
    </NodeViewWrapper>
  );
}

export function FigureBlockView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const { projectTexPath, uiLang } = useContext(VisualEditorContext);
  const imagePath = String(node.attrs.imagePath ?? "example-image-a");
  const widthFraction =
    typeof node.attrs.widthFraction === "number" ? node.attrs.widthFraction : 0.75;
  const caption = String(node.attrs.caption ?? "");
  const label = String(node.attrs.label ?? "");

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [showMeta, setShowMeta] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setBlobUrl(null);

    void readProjectImageBlobUrl(projectTexPath, imagePath).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      createdUrl = url;
      setBlobUrl(url);
    });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [projectTexPath, imagePath]);

  const widthPct = Math.round(Math.min(1, Math.max(0.2, widthFraction)) * 100);

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-figure-card ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <div className="wq-vis-figure-stage">
        {blobUrl ? (
          <img
            src={blobUrl}
            alt={caption || imagePath}
            className="wq-vis-figure-img"
            style={{ width: `${widthPct}%` }}
          />
        ) : (
          <div
            className="wq-vis-figure-placeholder"
            style={{ width: `${widthPct}%` }}
          >
            <span className="wq-vis-figure-icon">🖼</span>
            <span className="wq-vis-figure-path" dir="ltr">
              {imagePath}
            </span>
          </div>
        )}
      </div>

      <div className="wq-vis-figure-caption-row">
        <input
          type="text"
          className="wq-vis-figure-caption-input"
          value={caption}
          placeholder={
            uiLang === "ar"
              ? "أضف تسمية توضيحية للشكل…"
              : uiLang === "en"
                ? "Figure caption…"
                : "Légende de la figure…"
          }
          onChange={(e) => updateAttributes({ caption: e.target.value })}
        />
      </div>

      <div className="wq-vis-figure-controls" dir="ltr">
        <label className="wq-vis-slider-lbl">
          <span>{widthPct}% \textwidth</span>
          <input
            type="range"
            min={25}
            max={100}
            step={5}
            value={widthPct}
            onChange={(e) =>
              updateAttributes({ widthFraction: Number(e.target.value) / 100 })
            }
          />
        </label>
        <button
          type="button"
          className="wq-vis-mini-btn"
          onClick={() => setShowMeta((v) => !v)}
        >
          {showMeta ? "Masquer" : "Chemin / Label"}
        </button>
      </div>

      {showMeta && (
        <div className="wq-vis-figure-meta-grid" dir="ltr">
          <input
            type="text"
            className="wq-vis-inline-input"
            value={imagePath}
            onChange={(e) => updateAttributes({ imagePath: e.target.value })}
            placeholder="images/figure.png"
          />
          <input
            type="text"
            className="wq-vis-inline-input"
            value={label}
            onChange={(e) => updateAttributes({ label: e.target.value })}
            placeholder="fig:mon-schema"
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

function classifyRawBadge(envName: string, rawLatex: string): { badge: string; isRtl: boolean } {
  const lower = envName.toLowerCase();
  if (lower.includes("tikz") || lower === "pgfpicture") {
    return { badge: "TikZ / Graphique", isRtl: false };
  }
  if (lower.includes("tcolorbox") || lower === "encadreperso") {
    return { badge: `Encadré · ${envName}`, isRtl: false };
  }
  if (lower.includes("table") || lower.includes("tabular")) {
    return { badge: `Tableau avancé · ${envName}`, isRtl: false };
  }
  if (lower === "otherlanguage") {
    const isAr = /\\begin\{otherlanguage\}\{arabic\}/.test(rawLatex);
    return { badge: isAr ? "Bloc arabe (RTL)" : `Langue · ${envName}`, isRtl: isAr };
  }
  if (lower === "frame") {
    return { badge: "Diapositive Beamer", isRtl: false };
  }
  if (lower === "comment") {
    return { badge: "Commentaire %", isRtl: false };
  }
  if (lower === "directive") {
    return { badge: "Commande LaTeX", isRtl: false };
  }
  return { badge: envName ? `LaTeX · ${envName}` : "Code brut LaTeX", isRtl: false };
}

export function RawLatexBlockView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const { uiLang } = useContext(VisualEditorContext);
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const envName = String(node.attrs.envName ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);

  useEffect(() => {
    setDraft(rawLatex);
  }, [rawLatex]);

  const lines = useMemo(() => rawLatex.split("\n"), [rawLatex]);
  const preview = useMemo(() => {
    const shown = lines.slice(0, 5).join("\n");
    return lines.length > 5 ? `${shown}\n…` : shown;
  }, [lines]);
  const { badge, isRtl } = useMemo(
    () => classifyRawBadge(envName, rawLatex),
    [envName, rawLatex],
  );

  const commit = () => {
    updateAttributes({ rawLatex: draft });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-raw-card ${isRtl ? "is-rtl-card" : ""} ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <div className="wq-vis-raw-card-header" dir="ltr">
        <span className="wq-vis-raw-badge">{badge}</span>
        <span className="wq-vis-raw-meta">
          {lines.length} ligne{lines.length > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          className="wq-vis-mini-btn"
          onClick={() => setEditing((v) => !v)}
        >
          {editing
            ? "Aperçu"
            : uiLang === "ar"
              ? "تحرير الكود"
              : uiLang === "en"
                ? "Edit LaTeX"
                : "Éditer le code"}
        </button>
      </div>

      {!editing ? (
        <pre
          className="wq-vis-raw-card-pre"
          dir={isRtl ? "rtl" : "ltr"}
          onClick={() => setEditing(true)}
        >
          {preview}
        </pre>
      ) : (
        <div className="wq-vis-card-editor" dir="ltr">
          <textarea
            className="wq-vis-code-textarea"
            rows={Math.min(14, Math.max(3, lines.length + 1))}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraft(rawLatex);
                setEditing(false);
              }
            }}
            autoFocus
          />
          <div className="wq-vis-card-editor-actions">
            <button
              type="button"
              className="wq-vis-mini-btn is-primary"
              onClick={commit}
            >
              Appliquer
            </button>
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => {
                setDraft(rawLatex);
                setEditing(false);
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export function SmartBlockView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const { uiLang, outline, titlePreview, bibEntriesCount, onUpdateTitleMeta, onJumpToLine } =
    useContext(VisualEditorContext);
  const kind = String(node.attrs.kind ?? "toc") as SmartBlockKind;
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const [editingRaw, setEditingRaw] = useState(false);
  const [draftRaw, setDraftRaw] = useState(rawLatex);

  useEffect(() => {
    setDraftRaw(rawLatex);
  }, [rawLatex]);

  if (kind === "pagebreak") {
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-pagebreak ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-pagebreak-line">
          <span>
            {uiLang === "ar"
              ? "فاصل صفحة (\\newpage)"
              : uiLang === "en"
                ? "Page break (\\newpage)"
                : "Saut de page (\\newpage)"}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            title="×"
          >
            ×
          </button>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "appendix") {
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-appendix ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-appendix-bar">
          <span>
            {uiLang === "ar"
              ? "بداية الملاحق (\\appendix · A, B, C…)"
              : uiLang === "en"
                ? "Appendices start here (\\appendix · A, B, C…)"
                : "Début des annexes (\\appendix · numérotation A, B, C…)"}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            title="×"
          >
            ×
          </button>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "maketitle") {
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-card wq-smart-titlecard ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-card-header" dir="ltr">
          <span className="wq-smart-badge">
            {uiLang === "ar"
              ? "صفحة الغلاف \\maketitle"
              : uiLang === "en"
                ? "Title Block \\maketitle"
                : "Bloc Titre / Page de garde · \\maketitle"}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            title="×"
          >
            ×
          </button>
        </div>
        <div className="wq-smart-title-fields">
          <input
            type="text"
            className="wq-smart-title-input"
            value={titlePreview.title}
            placeholder={
              uiLang === "ar"
                ? "عنوان المستند…"
                : uiLang === "en"
                  ? "Document title…"
                  : "Titre du document…"
            }
            onChange={(e) => onUpdateTitleMeta?.({ title: e.target.value })}
          />
          <div className="wq-smart-title-subrow">
            <input
              type="text"
              className="wq-smart-meta-input"
              value={titlePreview.author}
              placeholder={
                uiLang === "ar" ? "المؤلف…" : uiLang === "en" ? "Author…" : "Auteur(s)…"
              }
              onChange={(e) => onUpdateTitleMeta?.({ author: e.target.value })}
            />
            <input
              type="text"
              className="wq-smart-meta-input"
              value={titlePreview.date}
              placeholder="\\today"
              onChange={(e) => onUpdateTitleMeta?.({ date: e.target.value })}
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "toc" || kind === "lof" || kind === "lot") {
    const title =
      kind === "toc"
        ? uiLang === "ar"
          ? "فهرس المحتويات (\\tableofcontents)"
          : uiLang === "en"
            ? "Table of Contents (\\tableofcontents)"
            : "Table des matières automatique (\\tableofcontents)"
        : kind === "lof"
          ? uiLang === "ar"
            ? "قائمة الأشكال (\\listoffigures)"
            : uiLang === "en"
              ? "List of Figures (\\listoffigures)"
              : "Liste des figures (\\listoffigures)"
          : uiLang === "ar"
            ? "قائمة الجداول (\\listoftables)"
            : uiLang === "en"
              ? "List of Tables (\\listoftables)"
              : "Liste des tableaux (\\listoftables)";

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-card ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-card-header" dir="ltr">
          <span className="wq-smart-badge">{title}</span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            title="×"
          >
            ×
          </button>
        </div>

        <div className="wq-smart-toc-list">
          {kind === "toc" &&
            (outline.headings.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد عناوين بعد."
                  : uiLang === "en"
                    ? "No headings yet."
                    : "Ajoutez des chapitres ou sections pour peupler la table des matières."}
              </div>
            ) : (
              outline.headings.slice(0, 14).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="wq-smart-toc-row"
                  style={{ paddingInlineStart: `${8 + (h.level - 1) * 14}px` }}
                  onClick={() => onJumpToLine?.(h.line)}
                >
                  <span className="wq-smart-toc-num">{h.numberLabel}</span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {h.title}
                  </span>
                  <span className="wq-smart-toc-line">L{h.line}</span>
                </button>
              ))
            ))}

          {kind === "lof" &&
            (outline.figures.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد أشكال مرقّمة بعد."
                  : uiLang === "en"
                    ? "No figures yet."
                    : "Aucune figure détectée."}
              </div>
            ) : (
              outline.figures.map((fig) => (
                <button
                  key={fig.id}
                  type="button"
                  className="wq-smart-toc-row"
                  onClick={() => onJumpToLine?.(fig.line)}
                >
                  <span className="wq-smart-toc-num">Fig. {fig.number}</span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {fig.title}
                  </span>
                  <span className="wq-smart-toc-line">L{fig.line}</span>
                </button>
              ))
            ))}

          {kind === "lot" &&
            (outline.tables.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد جداول مرقّمة بعد."
                  : uiLang === "en"
                    ? "No tables yet."
                    : "Aucun tableau détecté."}
              </div>
            ) : (
              outline.tables.map((tbl) => (
                <button
                  key={tbl.id}
                  type="button"
                  className="wq-smart-toc-row"
                  onClick={() => onJumpToLine?.(tbl.line)}
                >
                  <span className="wq-smart-toc-num">Tab. {tbl.number}</span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {tbl.title}
                  </span>
                  <span className="wq-smart-toc-line">L{tbl.line}</span>
                </button>
              ))
            ))}
        </div>
      </NodeViewWrapper>
    );
  }

  // Bibliographie
  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-smart-card ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <div className="wq-smart-card-header" dir="ltr">
        <span className="wq-smart-badge">
          {uiLang === "ar"
            ? `المراجع الببليوغرافية (${bibEntriesCount})`
            : uiLang === "en"
              ? `Bibliography (${bibEntriesCount} .bib entries)`
              : `Bibliographie (${bibEntriesCount} entrées .bib)`}
        </span>
        <div className="wq-vis-card-editor-actions">
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => setEditingRaw((v) => !v)}
          >
            {editingRaw ? "OK" : "LaTeX"}
          </button>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
          >
            ×
          </button>
        </div>
      </div>
      {!editingRaw ? (
        <pre className="wq-vis-raw-card-pre" dir="ltr">
          {rawLatex || "\\printbibliography"}
        </pre>
      ) : (
        <div className="wq-vis-card-editor" dir="ltr">
          <input
            type="text"
            className="wq-vis-inline-input"
            value={draftRaw}
            onChange={(e) => setDraftRaw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                updateAttributes({ rawLatex: draftRaw });
                setEditingRaw(false);
              }
            }}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}
