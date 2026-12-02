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
import { safeRenderMathIntoElement } from "./safeKatex.ts";

export interface VisualEditorContextValue {
  projectTexPath: string | null;
  uiLang: UiLang;
  hasChapters: boolean;
}

export const VisualEditorContext = createContext<VisualEditorContextValue>({
  projectTexPath: null,
  uiLang: "fr",
  hasChapters: false,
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
  const refMatch = /^\\((?:eq|page|auto)?ref|cite[pt]?|autocite)\s*\{([^}]+)\}$/.exec(
    raw.trim(),
  );
  if (refMatch) {
    return { label: `[${refMatch[2]}]`, isRtlText: false };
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
