import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  buildBibliographyBlock,
  parseBibliographyBlock,
  parseTikzEmbeddedMarker,
  suggestLabelFromImagePath,
  transpileTikzDecorationBlock,
  type BibStyleId,
  type FigureAlignment,
  type ThemePaletteConfig,
  type TikzEmbeddedPayload,
  type WordGridImageSlot,
  type WordImageLayoutMode,
} from "../../../packages/transpilers/index.ts";
import { TikzSvgInlinePreview } from "../../canvas/TikzSvgInlinePreview.tsx";
import { VisualPageMiniature } from "../../components/VisualPageMiniature.tsx";
import { useDocumentStore } from "../../stores/useDocumentStore.ts";
import { listProjectVisualPages } from "../../visualPageClient.ts";
import type { VisualPageSpec } from "../../../packages/transpilers/index.ts";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconClose,
  IconCode,
  IconGrid,
  IconMove,
  IconTikz,
  IconTrash,
} from "../../components/UiIcons.tsx";
import {
  importProjectImage,
  isTauriRuntime,
  pickImageFiles,
} from "../../fsClient.ts";
import { resolveProjectImagePreview } from "../../imagePreviewHelper.ts";
import {
  getPendingVisualImage,
  isPendingVisualImageSrc,
  registerPendingVisualImage,
} from "../../pendingVisualImages.ts";
import { readLocalGraphicBytes } from "../../fsClient.ts";
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";
import type { BibEntrySummary } from "../../texEnvClient.ts";
import {
  consumePendingInlineMathAutoEdit,
  registerActiveMathInput,
  unregisterActiveMathInput,
  type ActiveMathInputHandle,
} from "../math/activeMathInput.ts";
import {
  detectRequiredMathPackages,
  extractEquationLabel,
  formatLatexEquation,
  isNumberedEquationKind,
  parseLatexEquation,
  stripEquationLabelForPreview,
  toggleNumberedEquationKind,
  upsertEquationLabel,
  type MathEquationKind,
} from "../math/mathEquationModel.ts";
import { MathLiveField } from "../math/MathLiveField.tsx";
import type { LatexOutline } from "../outline/latexOutline.ts";
import {
  formatHorizontalSpacingLabel,
  formatHorizontalSpacingLatex,
  formatVerticalSpacingLabel,
  formatVerticalSpacingLatex,
  horizontalSpacingToPreviewPx,
  parseHorizontalSpacingLatex,
  parseVerticalSpacingLatex,
  verticalSpacingToPreviewPx,
  type SpacingUnit,
  type VerticalSpacingSpec,
} from "./latexSpacing.ts";
import {
  formatPageNumberingBadgeLabel,
  formatPageNumberingLatex,
  parsePageNumberingLatex,
  type PageNumberingStyle,
} from "./latexPageNumbering.ts";
import type { SmartBlockKind } from "./latexTiptapCodec.ts";
import { safeRenderMathIntoElement } from "./safeKatex.ts";

export interface WordPageGeometry {
  widthCm: number;
  heightCm: number;
  marginTopCm: number;
  marginBottomCm: number;
  marginLeftCm: number;
  marginRightCm: number;
  textWidthCm: number;
}

const DEFAULT_PAGE_GEOMETRY: WordPageGeometry = {
  widthCm: 21.0,
  heightCm: 29.7,
  marginTopCm: 2.5,
  marginBottomCm: 2.5,
  marginLeftCm: 2.5,
  marginRightCm: 2.5,
  textWidthCm: 16.0,
};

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
  bibEntries?: readonly BibEntrySummary[];
  themePalette?: ThemePaletteConfig;
  activeDocFont?: string;
  pageGridEnabled?: boolean;
  pageGridStepCm?: 0.5 | 1;
  pageGeometry?: WordPageGeometry;
  pageContainerRef?: RefObject<HTMLDivElement | null>;
  onTogglePageGrid?: () => void;
  onUpdateTitleMeta?: (meta: { title?: string; author?: string; date?: string }) => void;
  onJumpToLine?: (line: number) => void;
  onOpenCoverPageStudio?: () => void;
  onEditCoverCode?: () => void;
  onOpenCodeWindow?: () => void;
  onOpenBibManager?: () => void;
  onAddAppendixItem?: () => void;
  getEquationNumber?: (pos: number) => number | null;
  onInsertEqRef?: (label: string) => void;
  onEditTikzBlock?: (
    payload: TikzEmbeddedPayload,
    commitLatex: (nextLatex: string) => void,
  ) => void;
  onOpenMathEquationModal?: (opts: {
    initialRawLatex: string;
    initialKind: MathEquationKind;
    commitLatex: (nextRawLatex: string, kind: MathEquationKind) => void;
  }) => void;
  onEnsurePackages?: (packages: readonly string[]) => void;
}

export const VisualEditorContext = createContext<VisualEditorContextValue>({
  projectTexPath: null,
  uiLang: "fr",
  hasChapters: false,
  outline: { headings: [], figures: [], tables: [], hasChapters: false },
  titlePreview: { title: "", author: "", date: "" },
  bibEntriesCount: 0,
});

export function MathBlockView({
  node,
  updateAttributes,
  selected,
  getPos,
}: ReactNodeViewProps) {
  const {
    uiLang,
    onEnsurePackages,
    onOpenMathEquationModal,
    getEquationNumber,
    onInsertEqRef,
  } = useContext(VisualEditorContext);
  const t = UI_TRANSLATIONS[uiLang];
  const rawLatex = String(node.attrs.rawLatex ?? "$$\nE = mc^2\n$$");
  const envName = String(node.attrs.envName ?? "equation") as MathEquationKind;
  const [editing, setEditing] = useState(false);
  const [editMode, setEditMode] = useState<"visual" | "latex">("visual");
  const parsed = useMemo(
    () => parseLatexEquation(rawLatex, envName),
    [rawLatex, envName],
  );
  const [draftInner, setDraftInner] = useState(stripEquationLabelForPreview(parsed.inner));
  const [draftKind, setDraftKind] = useState<MathEquationKind>(parsed.kind);
  const [draftLabel, setDraftLabel] = useState(extractEquationLabel(parsed.inner));
  const previewRef = useRef<HTMLDivElement | null>(null);
  const editPreviewRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftInnerRef = useRef(draftInner);
  draftInnerRef.current = draftInner;

  const isNumbered = isNumberedEquationKind(parsed.kind);
  const existingLabel = extractEquationLabel(parsed.inner);
  const nodePos = typeof getPos === "function" ? getPos() : undefined;
  const eqNumber =
    isNumbered && typeof nodePos === "number"
      ? (getEquationNumber?.(nodePos) ?? null)
      : null;

  useEffect(() => {
    if (!editing || editMode !== "latex") return;
    const handle: ActiveMathInputHandle = {
      insertLatex: (latex, cursorOffset) => {
        const el = textareaRef.current;
        const current = draftInnerRef.current;
        const start = el?.selectionStart ?? current.length;
        const end = el?.selectionEnd ?? start;
        const next = `${current.slice(0, start)}${latex}${current.slice(end)}`;
        setDraftInner(next);
        const nextCaret = start + (cursorOffset ?? latex.length);
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.focus();
            textareaRef.current.setSelectionRange(nextCaret, nextCaret);
          }
        });
      },
    };
    registerActiveMathInput(handle);
    return () => unregisterActiveMathInput(handle);
  }, [editing, editMode]);

  useEffect(() => {
    setDraftInner(stripEquationLabelForPreview(parsed.inner));
    setDraftKind(parsed.kind);
    setDraftLabel(extractEquationLabel(parsed.inner));
  }, [parsed.inner, parsed.kind]);

  const activeRaw = editing
    ? formatLatexEquation(
        draftKind,
        isNumberedEquationKind(draftKind)
          ? upsertEquationLabel(draftInner, draftLabel)
          : stripEquationLabelForPreview(draftInner),
        parsed,
      )
    : rawLatex;

  useEffect(() => {
    const target =
      editing && editMode === "latex"
        ? editPreviewRef.current
        : !editing
          ? previewRef.current
          : null;
    if (target) {
      safeRenderMathIntoElement(target, stripEquationLabelForPreview(activeRaw), true);
    }
  }, [activeRaw, editing, editMode]);

  const commitEdit = () => {
    const withLabel = isNumberedEquationKind(draftKind)
      ? upsertEquationLabel(draftInner, draftLabel)
      : stripEquationLabelForPreview(draftInner);
    const nextRaw = formatLatexEquation(draftKind, withLabel, parsed);
    const pkgs = detectRequiredMathPackages(nextRaw);
    if (pkgs.length > 0) {
      onEnsurePackages?.(pkgs);
    }
    updateAttributes({ rawLatex: nextRaw, envName: draftKind });
    setEditing(false);
  };

  const toggleNumberedQuick = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const nextKind = toggleNumberedEquationKind(parsed.kind, !isNumbered);
    const nextRaw = formatLatexEquation(nextKind, parsed.inner);
    const pkgs = detectRequiredMathPackages(nextRaw);
    if (pkgs.length > 0) onEnsurePackages?.(pkgs);
    updateAttributes({ rawLatex: nextRaw, envName: nextKind });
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
          <div className="wq-vis-math-right" contentEditable={false} data-interactive-node="1">
            {existingLabel && (
              <span className="wq-vis-math-label-chip" title={`\\label{${existingLabel}}`}>
                #{existingLabel}
              </span>
            )}
            {eqNumber !== null && (
              <span className="wq-vis-math-eqnum">({eqNumber})</span>
            )}
            <div className="wq-vis-math-quick-actions">
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={toggleNumberedQuick}
                title={isNumbered ? t.mathEqMakeUnnumbered : t.mathEqMakeNumbered}
              >
                {isNumbered ? "*" : "(1)"}
              </button>
              {existingLabel && onInsertEqRef && (
                <button
                  type="button"
                  className="wq-vis-mini-btn is-accent"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onInsertEqRef(existingLabel);
                  }}
                  title={`\\eqref{${existingLabel}}`}
                >
                  \eqref
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="wq-vis-card-editor" dir="ltr" contentEditable={false}>
          <div className="wq-vis-card-editor-bar">
            <select
              value={draftKind}
              onChange={(e) => setDraftKind(e.target.value as MathEquationKind)}
              className="wq-vis-mini-select"
            >
              <option value="equation">equation (1)</option>
              <option value="equation*">equation*</option>
              <option value="align">align (1)</option>
              <option value="align*">align*</option>
              <option value="gather">gather (1)</option>
              <option value="$$">$$ ... $$</option>
              <option value="\[">\[ ... \]</option>
            </select>
            {isNumberedEquationKind(draftKind) && (
              <input
                type="text"
                className="wq-vis-mini-select wq-vis-math-label-input"
                value={draftLabel}
                placeholder="eq:nom"
                aria-label="Equation label"
                onChange={(e) => setDraftLabel(e.target.value)}
              />
            )}
            <div className="wq-vis-card-editor-actions">
              <button
                type="button"
                className={`wq-vis-mini-btn ${editMode === "visual" ? "is-primary" : ""}`}
                onClick={() => setEditMode("visual")}
              >
                {t.mathEqVisualModeBtn}
              </button>
              <button
                type="button"
                className={`wq-vis-mini-btn ${editMode === "latex" ? "is-primary" : ""}`}
                onClick={() => setEditMode("latex")}
              >
                {t.mathEqLatexModeBtn}
              </button>
              {onOpenMathEquationModal && (
                <button
                  type="button"
                  className="wq-vis-mini-btn"
                  onClick={() => {
                    const currentRaw = formatLatexEquation(draftKind, draftInner, parsed);
                    setEditing(false);
                    onOpenMathEquationModal({
                      initialRawLatex: currentRaw,
                      initialKind: draftKind,
                      commitLatex: (nextRaw, nextKind) => {
                        const pkgs = detectRequiredMathPackages(nextRaw);
                        if (pkgs.length > 0) onEnsurePackages?.(pkgs);
                        updateAttributes({ rawLatex: nextRaw, envName: nextKind });
                      },
                    });
                  }}
                >
                  {t.mathEqOpenBuilderBtn}
                </button>
              )}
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
          {editMode === "visual" ? (
            <MathLiveField
              value={draftInner}
              onChange={setDraftInner}
              onSubmit={commitEdit}
              onEscape={() => {
                setDraftInner(parsed.inner);
                setDraftKind(parsed.kind);
                setEditing(false);
              }}
              autoFocus
              ariaLabel={t.mathEqModalTitle}
            />
          ) : (
            <>
              <textarea
                ref={textareaRef}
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
            </>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export function InlineMathView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const { uiLang, onEnsurePackages, onOpenMathEquationModal } = useContext(VisualEditorContext);
  const t = UI_TRANSLATIONS[uiLang];
  const rawLatex = String(node.attrs.rawLatex ?? "$x$");
  const parsed = useMemo(() => parseLatexEquation(rawLatex, "$"), [rawLatex]);
  const [editing, setEditing] = useState(false);
  const [editMode, setEditMode] = useState<"visual" | "latex">("visual");
  const [draftInner, setDraftInner] = useState(parsed.inner);
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const draftInnerRef = useRef(draftInner);
  draftInnerRef.current = draftInner;

  useEffect(() => {
    setDraftInner(parsed.inner);
  }, [parsed.inner]);

  useEffect(() => {
    const offset = consumePendingInlineMathAutoEdit(rawLatex);
    if (offset !== null) {
      pendingCaretRef.current = offset;
      setDraftInner(parsed.inner);
      setEditing(true);
    }
  }, [rawLatex, parsed.inner]);

  useEffect(() => {
    if (!editing || editMode !== "latex") return;
    const handle: ActiveMathInputHandle = {
      insertLatex: (latex, cursorOffset) => {
        const el = inputRef.current;
        const current = draftInnerRef.current;
        const start = el?.selectionStart ?? current.length;
        const end = el?.selectionEnd ?? start;
        const next = `${current.slice(0, start)}${latex}${current.slice(end)}`;
        setDraftInner(next);
        const nextCaret = start + (cursorOffset ?? latex.length);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextCaret, nextCaret);
          }
        });
      },
    };
    registerActiveMathInput(handle);
    if (pendingCaretRef.current !== null) {
      const pos = Math.max(0, pendingCaretRef.current - 1);
      pendingCaretRef.current = null;
      requestAnimationFrame(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.setSelectionRange(pos, pos);
        }
      });
    }
    return () => unregisterActiveMathInput(handle);
  }, [editing, editMode]);

  useEffect(() => {
    if (!editing && spanRef.current) {
      safeRenderMathIntoElement(spanRef.current, rawLatex, false);
    }
  }, [editing, rawLatex]);

  const commit = () => {
    const cleanInner = draftInner.trim() || "x";
    const nextRaw = formatLatexEquation(parsed.kind, cleanInner, parsed);
    const pkgs = detectRequiredMathPackages(nextRaw);
    if (pkgs.length > 0) {
      onEnsurePackages?.(pkgs);
    }
    updateAttributes({ rawLatex: nextRaw });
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
          {editMode === "visual" ? (
            <MathLiveField
              inline
              value={draftInner}
              onChange={setDraftInner}
              onSubmit={commit}
              onEscape={() => {
                setDraftInner(parsed.inner);
                setEditing(false);
              }}
              autoFocus
              ariaLabel={t.mathEqModalTitle}
            />
          ) : (
            <input
              ref={inputRef}
              type="text"
              className="wq-vis-inline-input"
              value={draftInner}
              onChange={(e) => setDraftInner(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setDraftInner(parsed.inner);
                  setEditing(false);
                }
              }}
              autoFocus
            />
          )}
          <button
            type="button"
            className="wq-vis-mini-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setEditMode((m) => (m === "visual" ? "latex" : "visual"))}
            title={editMode === "visual" ? t.mathEqLatexModeBtn : t.mathEqVisualModeBtn}
          >
            {editMode === "visual" ? "TeX" : "Vis"}
          </button>
          {onOpenMathEquationModal && (
            <button
              type="button"
              className="wq-vis-mini-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const currentRaw = formatLatexEquation(parsed.kind, draftInner, parsed);
                setEditing(false);
                onOpenMathEquationModal({
                  initialRawLatex: currentRaw,
                  initialKind: parsed.kind,
                  commitLatex: (nextRaw) => {
                    const pkgs = detectRequiredMathPackages(nextRaw);
                    if (pkgs.length > 0) onEnsurePackages?.(pkgs);
                    updateAttributes({ rawLatex: nextRaw });
                  },
                });
              }}
              title={t.mathEqModalTitle}
            >
              ∞
            </button>
          )}
          <button
            type="button"
            className="wq-vis-mini-btn is-primary"
            onMouseDown={(e) => e.preventDefault()}
            onClick={commit}
          >
            OK
          </button>
        </span>
      )}
    </NodeViewWrapper>
  );
}

function summarizeInlineMacro(raw: string): { label: string; isRtlText: boolean } {
  const trimmed = raw.trim();
  if (/^\\LaTeX(?:\{\})?$/.test(trimmed)) {
    return { label: "LaTeX", isRtlText: false };
  }
  if (/^\\TeX(?:\{\})?$/.test(trimmed)) {
    return { label: "TeX", isRtlText: false };
  }
  if (/^\\LaTeXe(?:\{\})?$/.test(trimmed)) {
    return { label: "LaTeX2ε", isRtlText: false };
  }
  const arMatch = /^\\(?:ar|textarabic|foreignlanguage\{arabic\})\s*\{([\s\S]*)\}$/.exec(
    trimmed,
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
    return { label: `# ${labelMatch[1]!.trim()}`, isRtlText: false };
  }
  const compact = raw.replace(/\s+/g, " ").trim();
  return {
    label: compact.length > 34 ? `${compact.slice(0, 31)}…` : compact,
    isRtlText: false,
  };
}

export function InlineLatexRawView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const { uiLang } = useContext(VisualEditorContext);
  const t = UI_TRANSLATIONS[uiLang];
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const hspaceSpec = useMemo(() => parseHorizontalSpacingLatex(rawLatex), [rawLatex]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);
  const [hAmount, setHAmount] = useState<string>(String(hspaceSpec?.amount ?? 1));
  const [hUnit, setHUnit] = useState<SpacingUnit>(hspaceSpec?.unit ?? "cm");
  const [hStarred, setHStarred] = useState<boolean>(Boolean(hspaceSpec?.starred));
  const popoverWrapRef = useRef<HTMLSpanElement | null>(null);
  const summary = useMemo(() => summarizeInlineMacro(rawLatex), [rawLatex]);

  useEffect(() => {
    setDraft(rawLatex);
    if (hspaceSpec) {
      setHAmount(String(hspaceSpec.amount ?? 1));
      setHUnit(hspaceSpec.unit ?? "cm");
      setHStarred(Boolean(hspaceSpec.starred));
    }
  }, [rawLatex, hspaceSpec]);

  useEffect(() => {
    if (!editing || !hspaceSpec) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (
        popoverWrapRef.current &&
        !popoverWrapRef.current.contains(ev.target as Node)
      ) {
        setEditing(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setEditing(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [editing, hspaceSpec]);

  const commit = () => {
    updateAttributes({ rawLatex: draft });
    setEditing(false);
  };

  if (hspaceSpec) {
    const previewPx = horizontalSpacingToPreviewPx(hspaceSpec);
    const label = formatHorizontalSpacingLabel(hspaceSpec);
    const applyPreset = (nextLatex: string) => {
      updateAttributes({ rawLatex: nextLatex });
      setEditing(false);
    };
    return (
      <NodeViewWrapper
        as="span"
        ref={popoverWrapRef}
        className={`wq-vis-inline-raw wq-vis-hspace-wrap ${selected ? "is-selected" : ""}`}
        dir="ltr"
        contentEditable={false}
      >
        <button
          type="button"
          className={`wq-vis-hspace-pill ${hspaceSpec.kind === "hfill" ? "is-fill" : ""}`}
          style={{ minWidth: `${previewPx}px` }}
          onClick={() => setEditing((v) => !v)}
          title={`${rawLatex} — ${t.spacingHorizontalTitle}`}
          aria-expanded={editing}
          data-interactive-node="1"
        >
          <span aria-hidden="true">↔</span>
          <span>{label}</span>
        </button>
        {editing && (
          <span
            className="wq-vis-hspace-popover"
            role="dialog"
            aria-label={t.spacingHorizontalTitle}
            data-interactive-node="1"
          >
            <span className="wq-spacing-preset-row">
              {([
                ["\\quad", "\\quad"],
                ["\\qquad", "\\qquad"],
                ["\\hfill", "\\hfill"],
                ["0.5 cm", "\\hspace{0.5cm}"],
                ["1 cm", "\\hspace{1cm}"],
                ["2 cm", "\\hspace{2cm}"],
              ] as const).map(([lbl, latex]) => (
                <button
                  key={latex}
                  type="button"
                  className="wq-vis-mini-btn"
                  onClick={() => applyPreset(latex)}
                >
                  {lbl}
                </button>
              ))}
            </span>
            <span className="wq-spacing-custom-row">
              <input
                type="number"
                className="wq-spacing-num-input"
                min={0}
                max={20}
                step={0.1}
                value={hAmount}
                onChange={(e) => setHAmount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const parsed = Number.parseFloat(hAmount);
                    if (Number.isFinite(parsed) && parsed >= 0) {
                      applyPreset(
                        formatHorizontalSpacingLatex({
                          kind: "hspace",
                          amount: parsed,
                          unit: hUnit,
                          starred: hStarred,
                        }),
                      );
                    }
                  }
                }}
              />
              <select
                className="wq-spacing-unit-select"
                value={hUnit}
                onChange={(e) => setHUnit(e.target.value as SpacingUnit)}
              >
                <option value="cm">cm</option>
                <option value="mm">mm</option>
                <option value="pt">pt</option>
                <option value="em">em</option>
              </select>
              <label className="wq-spacing-star-label" title="\hspace*">
                <input
                  type="checkbox"
                  checked={hStarred}
                  onChange={(e) => setHStarred(e.target.checked)}
                />
                <span>*</span>
              </label>
              <button
                type="button"
                className="wq-vis-mini-btn is-accent"
                onClick={() => {
                  const parsed = Number.parseFloat(hAmount);
                  if (!Number.isFinite(parsed) || parsed < 0) return;
                  applyPreset(
                    formatHorizontalSpacingLatex({
                      kind: "hspace",
                      amount: parsed,
                      unit: hUnit,
                      starred: hStarred,
                    }),
                  );
                }}
              >
                OK
              </button>
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={() => deleteNode()}
                title={t.deleteLabel}
                aria-label={t.deleteLabel}
              >
                <IconTrash size={12} />
              </button>
            </span>
          </span>
        )}
      </NodeViewWrapper>
    );
  }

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

const WORD_PX_PER_CM = 37.795;

function computeAnchorPageTopPx(
  anchorEl: HTMLElement | null,
  pageEl: HTMLElement | null,
  pageHeightCm: number,
): number {
  if (!anchorEl || !pageEl) return 0;
  const pageHeightPx = Math.round(pageHeightCm * WORD_PX_PER_CM);
  if (pageHeightPx <= 0) return 0;
  const anchorRect = anchorEl.getBoundingClientRect();
  const pageRect = pageEl.getBoundingClientRect();
  const relTop = Math.max(0, anchorRect.top - pageRect.top);
  const pageIdx = Math.max(0, Math.floor(relTop / pageHeightPx));
  return pageIdx * pageHeightPx;
}

function parseFreeRawTikzWrapper(raw: string): {
  isFree: boolean;
  xCm: number;
  yCm: number;
  layer: "front" | "behind";
  innerLatex: string;
} {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("% wathiqa:free-raw-tikz-begin")) {
    return { isFree: false, xCm: 3, yCm: 4, layer: "front", innerLatex: raw };
  }
  const xM = /x=([0-9.]+)/.exec(trimmed);
  const yM = /y=([0-9.]+)/.exec(trimmed);
  const layerM = /layer=(front|behind)/.exec(trimmed);
  const innerM = /\\raisebox\{-\height\}\{%\s*\n([\s\S]*?)\n\s*\}/.exec(trimmed);
  return {
    isFree: true,
    xCm: xM?.[1] ? parseFloat(xM[1]) : 3,
    yCm: yM?.[1] ? parseFloat(yM[1]) : 4,
    layer: layerM?.[1] === "behind" ? "behind" : "front",
    innerLatex: innerM?.[1]?.trim() ?? raw,
  };
}

function wrapRawTikzFree(
  innerTikz: string,
  xCm: number,
  yCm: number,
  layer: "front" | "behind",
): string {
  const cleanX = Math.round(Math.max(0, Math.min(21.6, xCm)) * 100) / 100;
  const cleanY = Math.round(Math.max(0, Math.min(29.7, yCm)) * 100) / 100;
  const shipoutCmd =
    layer === "behind" ? "\\AddToShipoutPictureBG*" : "\\AddToShipoutPictureFG*";
  return [
    `% wathiqa:free-raw-tikz-begin x=${cleanX} y=${cleanY} layer=${layer}`,
    `${shipoutCmd}{%`,
    "  \\AtPageUpperLeft{%",
    `    \\put(\\LenToUnit{${cleanX}cm},\\LenToUnit{-${cleanY}cm}){%`,
    "      \\raisebox{-\\height}{%",
    innerTikz.trim(),
    "      }%",
    "    }%",
    "  }%",
    "}",
    "% wathiqa:free-raw-tikz-end",
  ].join("\n");
}

export function FigureBlockView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const {
    projectTexPath,
    uiLang,
    onEnsurePackages,
    pageGridEnabled = false,
    pageGridStepCm = 0.5,
    pageGeometry = DEFAULT_PAGE_GEOMETRY,
    pageContainerRef,
    onTogglePageGrid,
  } = useContext(VisualEditorContext);
  const imagePath = String(node.attrs.imagePath ?? "example-image-a");
  const widthFraction =
    typeof node.attrs.widthFraction === "number" ? node.attrs.widthFraction : 0.75;
  const caption = String(node.attrs.caption ?? "");
  const label = String(node.attrs.label ?? "");
  const layoutMode: WordImageLayoutMode =
    node.attrs.layoutMode === "wrap" ||
    node.attrs.layoutMode === "grid" ||
    node.attrs.layoutMode === "free"
      ? node.attrs.layoutMode
      : "fixed";
  const alignment: FigureAlignment =
    node.attrs.alignment === "left" || node.attrs.alignment === "right"
      ? node.attrs.alignment
      : "center";
  const wrapSide: "l" | "r" = node.attrs.wrapSide === "l" ? "l" : "r";
  const freeXCm = typeof node.attrs.freeXCm === "number" ? node.attrs.freeXCm : 3;
  const freeYCm = typeof node.attrs.freeYCm === "number" ? node.attrs.freeYCm : 5;
  const freeLayer: "front" | "behind" =
    node.attrs.freeLayer === "behind" ? "behind" : "front";
  const gridItemsJson = String(node.attrs.gridItemsJson ?? "");

  const [localActive, setLocalActive] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [anchorPageTopPx, setAnchorPageTopPx] = useState(0);
  const [livePos, setLivePos] = useState<{ xCm: number; yCm: number }>({
    xCm: freeXCm,
    yCm: freeYCm,
  });

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLivePos({ xCm: freeXCm, yCm: freeYCm });
    }
  }, [freeXCm, freeYCm]);

  useEffect(() => {
    setAnchorPageTopPx(
      computeAnchorPageTopPx(anchorRef.current, pageContainerRef?.current ?? null, pageGeometry.heightCm),
    );
  }, [layoutMode, pageContainerRef, pageGeometry.heightCm, selected, livePos.yCm]);

  const gridItems: WordGridImageSlot[] = useMemo(() => {
    if (gridItemsJson) {
      try {
        const parsed = JSON.parse(gridItemsJson) as WordGridImageSlot[];
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return parsed.slice(0, 3);
        }
      } catch {
        // Fallback
      }
    }
    return [
      { imagePath, caption: "" },
      { imagePath: "example-image-b", caption: "" },
    ];
  }, [gridItemsJson, imagePath]);

  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [showMeta, setShowMeta] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const allPaths = useMemo(
    () =>
      layoutMode === "grid"
        ? gridItems.map((g) => g.imagePath)
        : [imagePath],
    [gridItems, imagePath, layoutMode],
  );

  const pathsKey = allPaths.join("|");
  useEffect(() => {
    let active = true;
    const revokers: Array<() => void> = [];
    const paths = pathsKey ? pathsKey.split("|") : [];

    for (const rawP of paths) {
      const p = rawP.trim();
      if (!p) continue;
      if (isPendingVisualImageSrc(p)) {
        const rec = getPendingVisualImage(p);
        if (rec?.previewUrl) {
          setBlobUrls((prev) =>
            prev[rawP] === rec.previewUrl ? prev : { ...prev, [rawP]: rec.previewUrl },
          );
        }
        continue;
      }
      void resolveProjectImagePreview(projectTexPath, p.replace(/\\/g, "/")).then(
        (preview) => {
          if (!active) {
            preview?.revoke?.();
            return;
          }
          if (preview?.url) {
            if (preview.revoke) revokers.push(preview.revoke);
            setBlobUrls((prev) =>
              prev[rawP] === preview.url ? prev : { ...prev, [rawP]: preview.url },
            );
          }
        },
      );
    }

    return () => {
      active = false;
      for (const revoke of revokers) {
        revoke();
      }
    };
  }, [projectTexPath, pathsKey]);

  const handleReplaceImageClick = () => {
    if (isTauriRuntime()) {
      void pickImageFiles(null, false).then(async (paths) => {
        const chosen = paths[0];
        if (!chosen) return;
        if (projectTexPath) {
          try {
            const imported = await importProjectImage({
              projectTexPath,
              sourceImagePath: chosen,
              copyToImagesDir: true,
            });
            updateAttributes({
              imagePath: imported.latexPath,
              label: label || suggestLabelFromImagePath(imported.latexPath),
            });
            return;
          } catch {
            // fallback to pending preview
          }
        }
        const bytes = await readLocalGraphicBytes(chosen);
        if (!bytes) return;
        const fileName = chosen.replace(/\\/g, "/").split("/").pop() ?? "image.png";
        const blobUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
        const rec = registerPendingVisualImage({
          fileName,
          bytes,
          previewUrl: blobUrl,
          naturalWidth: 0,
          naturalHeight: 0,
          isPdf: /\.pdf$/i.test(fileName),
        });
        updateAttributes({ imagePath: rec.src });
      });
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const bytes = new Uint8Array(await f.arrayBuffer());
      const blobUrl = URL.createObjectURL(f);
      const rec = registerPendingVisualImage({
        fileName: f.name,
        bytes,
        previewUrl: blobUrl,
        naturalWidth: 0,
        naturalHeight: 0,
        isPdf: /\.pdf$/i.test(f.name),
      });
      updateAttributes({ imagePath: rec.src });
    };
    input.click();
  };

  const switchLayoutMode = (nextMode: WordImageLayoutMode) => {
    if (nextMode === "fixed") {
      onEnsurePackages?.(["graphicx", "float"]);
      updateAttributes({ layoutMode: "fixed", placement: "H" });
    } else if (nextMode === "wrap") {
      onEnsurePackages?.(["graphicx", "wrapfig"]);
      updateAttributes({
        layoutMode: "wrap",
        widthFraction: Math.min(0.55, widthFraction),
      });
    } else if (nextMode === "grid") {
      onEnsurePackages?.(["graphicx", "float", "subcaption"]);
      updateAttributes({
        layoutMode: "grid",
        placement: "H",
        gridItemsJson: JSON.stringify(gridItems),
      });
    } else {
      onEnsurePackages?.(["graphicx", "eso-pic", ...(caption.trim() ? ["caption"] : [])]);
      updateAttributes({ layoutMode: "free", freeLayer });
      setLocalActive(true);
    }
  };

  const startMouseResize = (e: React.PointerEvent, dirSign: 1 | -1) => {
    e.preventDefault();
    e.stopPropagation();
    const containerW =
      layoutMode === "free"
        ? pageGeometry.textWidthCm * WORD_PX_PER_CM
        : stageRef.current?.closest(".wq-word-content")?.clientWidth || 600;
    const startX = e.clientX;
    const startFrac = widthFraction;
    setIsResizing(true);
    setLocalActive(true);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * dirSign;
      const deltaFrac = (dx * (alignment === "center" && layoutMode === "fixed" ? 2 : 1)) / containerW;
      const next = Math.round(Math.min(1, Math.max(0.12, startFrac + deltaFrac)) * 100) / 100;
      updateAttributes({ widthFraction: next });
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const snapFreeCm = (v: number, maxCm: number, bypass: boolean): number => {
    const clamped = Math.max(0, Math.min(maxCm, v));
    if (!pageGridEnabled || bypass) {
      return Math.round(clamped * 20) / 20;
    }
    return Math.round(clamped / pageGridStepCm) * pageGridStepCm;
  };

  const maxFreeXCm = Math.max(1, pageGeometry.widthCm - 0.5);
  const maxFreeYCm = Math.max(1, pageGeometry.heightCm - 0.5);

  const runFreeDragSession = (startClientX: number, startClientY: number, origX: number, origY: number) => {
    setLocalActive(true);
    setIsDragging(true);
    isDraggingRef.current = true;

    let latestX = origX;
    let latestY = origY;

    const onMove = (ev: PointerEvent) => {
      latestX = snapFreeCm(origX + (ev.clientX - startClientX) / WORD_PX_PER_CM, maxFreeXCm, ev.altKey);
      latestY = snapFreeCm(origY + (ev.clientY - startClientY) / WORD_PX_PER_CM, maxFreeYCm, ev.altKey);
      setLivePos({ xCm: latestX, yCm: latestY });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      isDraggingRef.current = false;
      setIsDragging(false);
      updateAttributes({
        layoutMode: "free",
        freeLayer,
        freeXCm: latestX,
        freeYCm: latestY,
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startFreeMove = (e: React.PointerEvent) => {
    if (layoutMode !== "free" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("input,button,[data-resize-handle='1']")) return;
    e.preventDefault();
    e.stopPropagation();
    runFreeDragSession(e.clientX, e.clientY, livePos.xCm, livePos.yCm);
  };

  const startDirectFreeDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pageEl = pageContainerRef?.current;
    const boxEl = stageRef.current;
    let startXCm = livePos.xCm;
    let startYCm = livePos.yCm;
    if (pageEl && boxEl) {
      const pageRect = pageEl.getBoundingClientRect();
      const boxRect = boxEl.getBoundingClientRect();
      const pageHeightPx = Math.round(pageGeometry.heightCm * WORD_PX_PER_CM);
      const relYAbs = Math.max(0, boxRect.top - pageRect.top);
      const pageIdx = pageHeightPx > 0 ? Math.floor(relYAbs / pageHeightPx) : 0;
      startXCm = snapFreeCm((boxRect.left - pageRect.left) / WORD_PX_PER_CM, maxFreeXCm, true);
      startYCm = snapFreeCm((relYAbs - pageIdx * pageHeightPx) / WORD_PX_PER_CM, maxFreeYCm, true);
      setAnchorPageTopPx(pageIdx * pageHeightPx);
    }
    setLivePos({ xCm: startXCm, yCm: startYCm });
    onEnsurePackages?.(["graphicx", "eso-pic", ...(caption.trim() ? ["caption"] : [])]);
    updateAttributes({
      layoutMode: "free",
      freeLayer,
      freeXCm: startXCm,
      freeYCm: startYCm,
    });
    runFreeDragSession(e.clientX, e.clientY, startXCm, startYCm);
  };

  const widthPct = Math.round(Math.min(1, Math.max(0.15, widthFraction)) * 100);
  const widthCm = (widthFraction * pageGeometry.textWidthCm).toFixed(1);

  const wrapperFloatStyle: React.CSSProperties =
    layoutMode === "wrap"
      ? {
          float: wrapSide === "l" ? "left" : "right",
          width: `${Math.max(22, Math.min(72, widthPct))}%`,
          margin: wrapSide === "l" ? "4px 18px 10px 0" : "4px 0 10px 18px",
          clear: "both",
        }
      : layoutMode === "free"
        ? {
            border: "1.5px dashed var(--accent-primary)",
            background: "rgba(37, 99, 235, 0.04)",
            cursor: "grab",
          }
        : {};

  const stageJustify =
    layoutMode === "fixed"
      ? alignment === "left"
        ? "flex-start"
        : alignment === "right"
          ? "flex-end"
          : "center"
      : "center";

  const updateGridSlot = (idx: number, patch: Partial<WordGridImageSlot>) => {
    const next = gridItems.map((slot, i) => (i === idx ? { ...slot, ...patch } : slot));
    updateAttributes({
      gridItemsJson: JSON.stringify(next),
      ...(idx === 0 && patch.imagePath ? { imagePath: patch.imagePath } : {}),
    });
  };

  const setGridCount = (count: 2 | 3) => {
    const next =
      count === 3
        ? gridItems.length >= 3
          ? gridItems.slice(0, 3)
          : [...gridItems, { imagePath: "example-image-c", caption: "" }]
        : gridItems.slice(0, 2);
    updateAttributes({ gridItemsJson: JSON.stringify(next) });
  };

  const isFreeActive = selected || localActive || isDragging || isResizing;

  if (layoutMode === "free" && pageContainerRef?.current) {
    const freeWidthPx = Math.max(
      48,
      Math.round(widthFraction * pageGeometry.textWidthCm * WORD_PX_PER_CM),
    );
    const floatingImgEl = (
      <div
        onPointerDown={startFreeMove}
        onClick={(e) => {
          e.stopPropagation();
          setLocalActive(true);
        }}
        onMouseLeave={() => {
          if (!isDragging && !isResizing && !selected) setLocalActive(false);
        }}
        className={`wq-vis-free-portal ${isDragging ? "is-dragging" : "is-idle"}${isFreeActive ? " is-active" : ""}${freeLayer === "behind" && !isFreeActive ? " is-behind" : ""}`}
        style={{
          left: Math.round(livePos.xCm * WORD_PX_PER_CM),
          top: Math.round(anchorPageTopPx + livePos.yCm * WORD_PX_PER_CM),
          width: freeWidthPx,
          zIndex: isFreeActive ? 25 : freeLayer === "behind" ? 0 : 12,
        }}
      >
        {isFreeActive && (
          <div
            dir="ltr"
            className="wq-vis-ctx-bar is-above is-free"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => switchLayoutMode("fixed")}
              title="Revenir en position fixe dans le texte"
            >
              Fixe
            </button>
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => switchLayoutMode("wrap")}
              title="Habillage texte"
            >
              Habillage
            </button>
            <button
              type="button"
              className="wq-vis-mini-btn is-primary"
              onClick={() =>
                updateAttributes({
                  freeLayer: freeLayer === "behind" ? "front" : "behind",
                })
              }
              title="Basculer devant ou derrière le texte"
            >
              {freeLayer === "behind" ? "Derrière texte" : "Devant texte"}
            </button>
            {onTogglePageGrid && (
              <button
                type="button"
                aria-pressed={pageGridEnabled}
                className={`wq-vis-mini-btn ${pageGridEnabled ? "is-primary" : ""}`}
                onClick={onTogglePageGrid}
                title="Afficher / masquer la grille de la feuille A4"
              >
                <IconGrid size={12} />
                <span>Grille</span>
              </button>
            )}
            <span className="wq-vis-ctx-pill">
              X:{livePos.xCm.toFixed(1)} Y:{livePos.yCm.toFixed(1)}cm · {widthCm}cm
            </span>
          </div>
        )}

        <div className="wq-vis-rel-box">
          {blobUrls[imagePath] ? (
            <img
              src={blobUrls[imagePath]}
              alt={caption || imagePath}
              className="wq-vis-figure-img wq-vis-img-full"
              draggable={false}
            />
          ) : (
            <div className="wq-vis-figure-placeholder wq-vis-rel-box">
              <span className="wq-vis-figure-path" dir="ltr">
                {imagePath}
              </span>
            </div>
          )}

          {isFreeActive && (
            <div
              data-resize-handle="1"
              className="wq-vis-resize-handle is-se"
              onPointerDown={(e) => startMouseResize(e, 1)}
              title="Glisser pour redimensionner (ratio conservé)"
            />
          )}
        </div>

        {(caption.trim() || isFreeActive) && (
          <input
            type="text"
            className={`wq-vis-figure-caption-input wq-vis-free-caption${isFreeActive ? " is-active" : ""}`}
            value={caption}
            placeholder="Légende optionnelle…"
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => updateAttributes({ caption: e.target.value })}
          />
        )}
      </div>
    );

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-vis-figure-free-anchor wq-vis-free-anchor-wrap ${selected ? "is-selected" : "is-collapsed"}`}
        contentEditable={false}
      >
        <span ref={anchorRef} className="wq-vis-anchor-probe" aria-hidden="true" />
        {selected && (
          <div
            className="wq-vis-free-anchor-pill"
            onClick={() => setLocalActive(true)}
          >
            Image libre : {imagePath} ({livePos.xCm.toFixed(1)} cm, {livePos.yCm.toFixed(1)} cm)
          </div>
        )}
        {createPortal(floatingImgEl, pageContainerRef.current)}
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-figure-card ${selected || isResizing ? "is-selected" : ""}`}
      contentEditable={false}
      style={wrapperFloatStyle}
      onPointerDown={startFreeMove}
    >
      <span ref={anchorRef} className="wq-vis-anchor-probe" aria-hidden="true" />
      {/* Floating Word-Style Contextual Positioning Bar */}
      {selected && (
        <div dir="ltr" className="wq-vis-ctx-bar is-above">
          <div className="wq-vis-ctx-group">
            {layoutMode !== "grid" && (
              <button
                type="button"
                className="wq-vis-mini-btn wq-vis-free-drag-handle is-primary"
                onPointerDown={startDirectFreeDrag}
                title="Maintenir et glisser directement sur la page (synchronisé 1:1 avec le PDF)"
              >
                <IconMove size={14} />
                <span>Déplacer librement</span>
              </button>
            )}
            {(
              [
                ["fixed", "Fixe ici"],
                ["wrap", "Habillage"],
                ["grid", "Côte à côte"],
                ["free", "Libre (X,Y)"],
              ] as Array<[WordImageLayoutMode, string]>
            ).map(([mId, mLbl]) => (
              <button
                key={mId}
                type="button"
                aria-pressed={layoutMode === mId}
                className={`wq-vis-mini-btn${layoutMode === mId ? " is-primary" : ""}`}
                onClick={() => switchLayoutMode(mId)}
              >
                {mLbl}
              </button>
            ))}
          </div>

          <div className="wq-vis-ctx-group">
            {layoutMode === "fixed" &&
              (["left", "center", "right"] as FigureAlignment[]).map((al) => (
                <button
                  key={al}
                  type="button"
                  aria-pressed={alignment === al}
                  aria-label={`Aligner ${al}`}
                  className={`wq-vis-mini-btn${alignment === al ? " is-primary" : ""}`}
                  onClick={() =>
                    updateAttributes({ alignment: al, placement: "H" })
                  }
                  title={`Aligner à ${al === "left" ? "gauche" : al === "right" ? "droite" : "centre"}`}
                >
                  {al === "left" ? (
                    <IconAlignLeft size={12} />
                  ) : al === "center" ? (
                    <IconAlignCenter size={12} />
                  ) : (
                    <IconAlignRight size={12} />
                  )}
                </button>
              ))}

            {layoutMode === "wrap" &&
              (["l", "r"] as const).map((sd) => (
                <button
                  key={sd}
                  type="button"
                  aria-pressed={wrapSide === sd}
                  className={`wq-vis-mini-btn${wrapSide === sd ? " is-primary" : ""}`}
                  onClick={() => updateAttributes({ wrapSide: sd })}
                >
                  {sd === "l" ? "Image à gauche" : "Image à droite"}
                </button>
              ))}

            {layoutMode === "grid" && (
              <>
                <button
                  type="button"
                  aria-pressed={gridItems.length === 2}
                  className={`wq-vis-mini-btn${gridItems.length === 2 ? " is-primary" : ""}`}
                  onClick={() => setGridCount(2)}
                >
                  2 col.
                </button>
                <button
                  type="button"
                  aria-pressed={gridItems.length === 3}
                  className={`wq-vis-mini-btn${gridItems.length === 3 ? " is-primary" : ""}`}
                  onClick={() => setGridCount(3)}
                >
                  3 col.
                </button>
              </>
            )}

            {layoutMode === "free" && (
              <div className="wq-vis-ctx-group">
                <span>X:</span>
                <input
                  type="number"
                  step={0.5}
                  className="wq-vis-ctx-input"
                  value={freeXCm}
                  onChange={(e) => updateAttributes({ freeXCm: Number(e.target.value) })}
                />
                <span>Y:</span>
                <input
                  type="number"
                  step={0.5}
                  className="wq-vis-ctx-input"
                  value={freeYCm}
                  onChange={(e) => updateAttributes({ freeYCm: Number(e.target.value) })}
                />
                <span>cm</span>
              </div>
            )}

            <span className="wq-vis-ctx-pill">
              {widthPct}% ({widthCm} cm)
            </span>
          </div>
        </div>
      )}

      {/* Visual Image Stage with Direct Resize Handles */}
      {layoutMode === "grid" ? (
        <div
          ref={stageRef}
          className="wq-vis-grid-stage"
          style={{
            gridTemplateColumns: `repeat(${gridItems.length}, minmax(0, 1fr))`,
          }}
        >
          {gridItems.map((slot, idx) => (
            <div key={idx} className="wq-vis-grid-slot">
              {blobUrls[slot.imagePath] ? (
                <img
                  src={blobUrls[slot.imagePath]}
                  alt={slot.caption || slot.imagePath}
                  className="wq-vis-figure-img wq-vis-img-full"
                />
              ) : (
                <div className="wq-vis-figure-placeholder wq-vis-rel-box">
                  <span className="wq-vis-figure-path" dir="ltr">
                    {slot.imagePath}
                  </span>
                </div>
              )}
              <input
                type="text"
                className="wq-vis-figure-caption-input"
                value={slot.caption ?? ""}
                placeholder={`Sous-légende (${String.fromCharCode(97 + idx)})…`}
                onChange={(e) => updateGridSlot(idx, { caption: e.target.value })}
              />
              {showMeta && (
                <input
                  type="text"
                  className="wq-vis-inline-input"
                  dir="ltr"
                  value={slot.imagePath}
                  placeholder="figures/image.png"
                  onChange={(e) => updateGridSlot(idx, { imagePath: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={stageRef}
          className="wq-vis-figure-stage wq-vis-stage-flex"
          style={{ justifyContent: stageJustify }}
        >
          <div
            className="wq-vis-rel-box"
            style={{
              width: layoutMode === "wrap" ? "100%" : `${widthPct}%`,
              transition: isResizing ? "none" : "width 0.1s ease",
            }}
          >
            {blobUrls[imagePath] ? (
              <img
                src={blobUrls[imagePath]}
                alt={caption || imagePath}
                className="wq-vis-figure-img wq-vis-img-full"
                draggable={false}
              />
            ) : (
              <div className="wq-vis-figure-placeholder wq-vis-rel-box">
                <span className="wq-vis-figure-path" dir="ltr">
                  {imagePath}
                </span>
              </div>
            )}

            {/* Direct Word-style mouse resize handles */}
            {selected && (
              <>
                <span
                  className="wq-vis-resize-handle is-w"
                  onPointerDown={(e) => startMouseResize(e, -1)}
                  title="Glisser pour redimensionner"
                />
                <span
                  className="wq-vis-resize-handle is-e"
                  onPointerDown={(e) => startMouseResize(e, 1)}
                  title="Glisser pour redimensionner"
                />
                <span
                  className="wq-vis-resize-handle is-se"
                  onPointerDown={(e) => startMouseResize(e, 1)}
                  title="Glisser en coin (ratio conservé)"
                />
              </>
            )}
          </div>
        </div>
      )}

      {layoutMode === "free" && (
        <div dir="ltr" className="wq-vis-free-hint">
          Position libre sur la page : X = {freeXCm} cm · Y = {freeYCm} cm (glissez pour déplacer)
        </div>
      )}

      {/* Editable Caption directly below image */}
      <div className="wq-vis-figure-caption-row">
        <input
          type="text"
          className="wq-vis-figure-caption-input"
          value={caption}
          placeholder={
            uiLang === "ar"
              ? "أضف تسمية توضيحية للشكل…"
              : uiLang === "en"
                ? "Add caption (optional)…"
                : "Ajouter une légende sous l'image (optionnel)…"
          }
          onChange={(e) => {
            const nextCap = e.target.value;
            updateAttributes({
              caption: nextCap,
              ...(!label && nextCap.trim()
                ? { label: suggestLabelFromImagePath(imagePath) }
                : {}),
            });
          }}
        />
      </div>

      {selected && (
        <div className="wq-vis-figure-controls" dir="ltr">
          <label className="wq-vis-slider-lbl">
            <span>
              {widthPct}% ({widthCm} cm)
            </span>
            <input
              type="range"
              min={15}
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
            className="wq-vis-mini-btn is-primary"
            onClick={handleReplaceImageClick}
          >
            {uiLang === "ar" ? "تغيير" : uiLang === "en" ? "Change" : "Changer"}
          </button>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => setShowMeta((v) => !v)}
          >
            {showMeta ? "Masquer" : "Fichier / Réf."}
          </button>
        </div>
      )}

      {showMeta && (
        <div className="wq-vis-figure-meta-grid" dir="ltr">
          <input
            type="text"
            className="wq-vis-inline-input"
            value={imagePath}
            onChange={(e) => updateAttributes({ imagePath: e.target.value })}
            placeholder="figures/image.png"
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
  if (/^%\s*wathiqa:algorithm:code/m.test(rawLatex) || lower === "lstlisting") {
    const capM = /caption=\{([^}]+)\}/.exec(rawLatex);
    return { badge: capM?.[1] ? `Code · ${capM[1]}` : "Code source (listings)", isRtl: false };
  }
  if (/^%\s*wathiqa:algorithm/m.test(rawLatex) || lower === "algorithm") {
    const titleM = /(?:title=\{Algorithme\s*:\s*([^}]+)\}|\\caption\{([^}]+)\})/.exec(rawLatex);
    const title = titleM?.[1] ?? titleM?.[2];
    return { badge: title ? `Algorithme · ${title}` : "Algorithme", isRtl: false };
  }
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

function EmbeddedTikzDecorationView({
  payload,
  selected,
  onCommitLatex,
  onDelete,
}: {
  payload: TikzEmbeddedPayload;
  selected: boolean;
  onCommitLatex: (nextLatex: string) => void;
  onDelete: () => void;
}) {
  const {
    themePalette,
    activeDocFont,
    pageGridEnabled = false,
    pageGridStepCm = 0.5,
    pageGeometry = DEFAULT_PAGE_GEOMETRY,
    pageContainerRef,
    onTogglePageGrid,
    onEditTikzBlock,
    onEnsurePackages,
  } = useContext(VisualEditorContext);

  const isFree = payload.placementMode === "free";
  const layer = payload.layer === "behind" ? "behind" : "front";

  const [localActive, setLocalActive] = useState(false);
  const [livePos, setLivePos] = useState<{ xCm: number; yCm: number }>({
    xCm: payload.freeXCm ?? 2,
    yCm: payload.freeYCm ?? 2,
  });
  const [liveScale, setLiveScale] = useState<number>(payload.figure.scale || 1);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const isDraggingRef = useRef(false);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const flowBoxRef = useRef<HTMLDivElement | null>(null);
  const [anchorPageTopPx, setAnchorPageTopPx] = useState(0);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLivePos({ xCm: payload.freeXCm ?? 2, yCm: payload.freeYCm ?? 2 });
    }
  }, [payload.freeXCm, payload.freeYCm]);

  useEffect(() => {
    setLiveScale(payload.figure.scale || 1);
  }, [payload.figure.scale]);

  useEffect(() => {
    setAnchorPageTopPx(
      computeAnchorPageTopPx(anchorRef.current, pageContainerRef?.current ?? null, pageGeometry.heightCm),
    );
  }, [isFree, pageContainerRef, pageGeometry.heightCm, selected, livePos.yCm]);

  const active = selected || localActive || dragging || resizing;

  const commitPatch = (patch: Partial<TikzEmbeddedPayload>) => {
    const nextPayload: TikzEmbeddedPayload = {
      ...payload,
      ...patch,
      figure: patch.figure ?? payload.figure,
    };
    const res = transpileTikzDecorationBlock(nextPayload);
    if (res.dependencies.packages.length > 0) {
      onEnsurePackages?.(res.dependencies.packages);
    }
    onCommitLatex(res.latexBlock);
  };

  const snapCm = (v: number, maxCm: number, bypass: boolean): number => {
    const clamped = Math.max(0, Math.min(maxCm, v));
    if (!pageGridEnabled || bypass) {
      return Math.round(clamped * 20) / 20;
    }
    return Math.round(clamped / pageGridStepCm) * pageGridStepCm;
  };

  const maxFreeXCm = Math.max(1, pageGeometry.widthCm - 0.5);
  const maxFreeYCm = Math.max(1, pageGeometry.heightCm - 0.5);

  const runTikzDragSession = (startClientX: number, startClientY: number, startXCm: number, startYCm: number) => {
    setLocalActive(true);
    setDragging(true);
    isDraggingRef.current = true;

    let latestX = startXCm;
    let latestY = startYCm;

    const onMove = (ev: PointerEvent) => {
      const dxCm = (ev.clientX - startClientX) / WORD_PX_PER_CM;
      const dyCm = (ev.clientY - startClientY) / WORD_PX_PER_CM;
      latestX = snapCm(startXCm + dxCm, maxFreeXCm, ev.altKey);
      latestY = snapCm(startYCm + dyCm, maxFreeYCm, ev.altKey);
      setLivePos({ xCm: latestX, yCm: latestY });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      isDraggingRef.current = false;
      setDragging(false);
      commitPatch({
        placementMode: "free",
        freeXCm: latestX,
        freeYCm: latestY,
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFree || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, [data-resize-handle='1']")) return;
    e.preventDefault();
    e.stopPropagation();
    runTikzDragSession(e.clientX, e.clientY, livePos.xCm, livePos.yCm);
  };

  const handleStartDirectFreeDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pageEl = pageContainerRef?.current;
    const boxEl = flowBoxRef.current;
    let startXCm = livePos.xCm;
    let startYCm = livePos.yCm;
    if (pageEl && boxEl) {
      const pageRect = pageEl.getBoundingClientRect();
      const boxRect = boxEl.getBoundingClientRect();
      const pageHeightPx = Math.round(pageGeometry.heightCm * WORD_PX_PER_CM);
      const relYAbs = Math.max(0, boxRect.top - pageRect.top);
      const pageIdx = pageHeightPx > 0 ? Math.floor(relYAbs / pageHeightPx) : 0;
      startXCm = snapCm((boxRect.left - pageRect.left) / WORD_PX_PER_CM, maxFreeXCm, true);
      startYCm = snapCm((relYAbs - pageIdx * pageHeightPx) / WORD_PX_PER_CM, maxFreeYCm, true);
      setAnchorPageTopPx(pageIdx * pageHeightPx);
    }
    setLivePos({ xCm: startXCm, yCm: startYCm });
    commitPatch({
      placementMode: "free",
      freeXCm: startXCm,
      freeYCm: startYCm,
      layer,
    });
    runTikzDragSession(e.clientX, e.clientY, startXCm, startYCm);
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setLocalActive(true);
    setResizing(true);

    const startX = e.clientX;
    const startScale = liveScale;
    let latestScale = startScale;

    const onMove = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX) / 220;
      latestScale = Math.max(0.35, Math.min(2.2, Math.round((startScale + delta) * 20) / 20));
      setLiveScale(latestScale);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizing(false);
      commitPatch({
        figure: { ...payload.figure, scale: latestScale },
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const displaySpec = useMemo(
    () =>
      liveScale === payload.figure.scale
        ? payload.figure
        : { ...payload.figure, scale: liveScale },
    [payload.figure, liveScale],
  );

  const toolbarEl = active ? (
    <div
      className={`wq-vis-ctx-bar is-free ${isFree ? "is-above" : "is-below"}`}
      dir="ltr"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span className="wq-vis-ctx-title">{payload.name}</span>
      <button
        type="button"
        aria-pressed={!isFree}
        className={`wq-vis-mini-btn ${!isFree ? "is-primary" : ""}`}
        onClick={() => commitPatch({ placementMode: "flow" })}
        title="Placer dans le flux du texte"
      >
        Fixe
      </button>
      {!isFree && (
        <button
          type="button"
          className="wq-vis-mini-btn wq-vis-free-drag-handle is-primary"
          onPointerDown={handleStartDirectFreeDrag}
          title="Maintenir et glisser librement sur la feuille (synchronisé 1:1 avec le PDF)"
        >
          <IconMove size={14} />
          <span>Déplacer librement</span>
        </button>
      )}
      <button
        type="button"
        aria-pressed={isFree}
        className={`wq-vis-mini-btn ${isFree ? "is-primary" : ""}`}
        onClick={() => {
          commitPatch({
            placementMode: "free",
            freeXCm: livePos.xCm,
            freeYCm: livePos.yCm,
            layer,
          });
          setLocalActive(true);
        }}
        title="Déplacer librement n'importe où sur la feuille"
      >
        Libre
      </button>
      {isFree && (
        <>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() =>
              commitPatch({
                placementMode: "free",
                layer: layer === "behind" ? "front" : "behind",
              })
            }
            title="Basculer devant ou derrière le texte"
          >
            {layer === "behind" ? "Derrière texte" : "Devant texte"}
          </button>
          <span className="wq-vis-ctx-pill">
            X:{livePos.xCm.toFixed(1)}cm Y:{livePos.yCm.toFixed(1)}cm · {liveScale.toFixed(2)}×
          </span>
          {onTogglePageGrid && (
            <button
              type="button"
              aria-pressed={pageGridEnabled}
              className={`wq-vis-mini-btn ${pageGridEnabled ? "is-primary" : ""}`}
              onClick={onTogglePageGrid}
            >
              <IconGrid size={12} />
              <span>Grille</span>
            </button>
          )}
        </>
      )}
      {onEditTikzBlock && (
        <button
          type="button"
          className="wq-vis-mini-btn is-primary"
          onClick={() => onEditTikzBlock(payload, onCommitLatex)}
        >
          <IconTikz size={12} />
          <span>Atelier</span>
        </button>
      )}
      <button
        type="button"
        className="wq-vis-mini-btn is-danger"
        onClick={onDelete}
        title="Supprimer cette décoration"
        aria-label="Supprimer cette décoration"
      >
        <IconTrash size={12} />
      </button>
    </div>
  ) : null;

  const resizeHandleEl = active ? (
    <div
      data-resize-handle="1"
      className="wq-vis-resize-handle is-se"
      onPointerDown={handleStartResize}
      title="Glisser pour redimensionner l'échelle"
    />
  ) : null;

  // Free mode: portal directly onto `.wq-word-page` at exact (X cm, Y cm) matching eso-pic 1:1
  if (isFree && pageContainerRef?.current) {
    const floatingEl = (
      <div
        onPointerDown={handleStartDrag}
        onClick={(e) => {
          e.stopPropagation();
          setLocalActive(true);
        }}
        onMouseLeave={() => {
          if (!dragging && !resizing && !selected) setLocalActive(false);
        }}
        className={`wq-vis-free-portal ${dragging ? "is-dragging" : "is-idle"}${active ? " is-active" : ""}${layer === "behind" && !active ? " is-behind" : ""}`}
        style={{
          left: Math.round(livePos.xCm * WORD_PX_PER_CM),
          top: Math.round(anchorPageTopPx + livePos.yCm * WORD_PX_PER_CM),
          zIndex: active ? 25 : layer === "behind" ? 0 : 12,
        }}
      >
        {toolbarEl}
        <div className="wq-vis-rel-inline">
          <TikzSvgInlinePreview
            spec={displaySpec}
            themePalette={themePalette}
            themeFontFamily={activeDocFont}
            fitToLineWidth={false}
          />
          {resizeHandleEl}
        </div>
      </div>
    );

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-vis-tikz-free-anchor wq-vis-free-anchor-wrap ${selected ? "is-selected" : "is-collapsed"}`}
        contentEditable={false}
      >
        <span ref={anchorRef} className="wq-vis-anchor-probe" aria-hidden="true" />
        {selected && (
          <div
            className="wq-vis-free-anchor-pill"
            onClick={() => setLocalActive(true)}
          >
            Ancre libre : {payload.name} ({livePos.xCm.toFixed(1)} cm, {livePos.yCm.toFixed(1)} cm)
          </div>
        )}
        {createPortal(floatingEl, pageContainerRef.current)}
      </NodeViewWrapper>
    );
  }

  // Flow mode: inline block in document flow with alignment + resize + switch to free mode
  const justify =
    payload.alignment === "center"
      ? "center"
      : payload.alignment === "right"
        ? "flex-end"
        : "flex-start";

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-tikz-block wq-vis-tikz-flow ${active ? "is-selected" : ""}`}
      contentEditable={false}
      onClick={() => setLocalActive(true)}
      onMouseLeave={() => {
        if (!resizing && !selected) setLocalActive(false);
      }}
    >
      <span ref={anchorRef} className="wq-vis-anchor-probe" aria-hidden="true" />
      <div className="wq-vis-stage-flex" style={{ justifyContent: justify }}>
        <div
          ref={flowBoxRef}
          className={`wq-vis-rel-inline${payload.fitToLineWidth ? " is-full" : ""}`}
        >
          <TikzSvgInlinePreview
            spec={displaySpec}
            themePalette={themePalette}
            themeFontFamily={activeDocFont}
            fitToLineWidth={payload.fitToLineWidth}
          />
          {resizeHandleEl}
        </div>
      </div>
      {toolbarEl}
    </NodeViewWrapper>
  );
}

const ACADEMIC_THEOREM_ENVS: Record<
  string,
  { fr: string; en: string; ar: string; accent: string }
> = {
  theorem: { fr: "Théorème", en: "Theorem", ar: "مبرهنة", accent: "#1e40af" },
  definition: { fr: "Définition", en: "Definition", ar: "تعريف", accent: "#0f766e" },
  lemma: { fr: "Lemme", en: "Lemma", ar: "تمهيدية", accent: "#4338ca" },
  proposition: { fr: "Proposition", en: "Proposition", ar: "قضية", accent: "#0369a1" },
  corollary: { fr: "Corollaire", en: "Corollary", ar: "نتيجة", accent: "#6d28d9" },
  example: { fr: "Exemple", en: "Example", ar: "مثال", accent: "#b45309" },
  remark: { fr: "Remarque", en: "Remark", ar: "ملاحظة", accent: "#475569" },
  proof: { fr: "Démonstration", en: "Proof", ar: "برهان", accent: "#334155" },
};

function parseAcademicTheoremBlock(
  envName: string,
  rawLatex: string,
): { env: string; title: string; body: string } | null {
  const key = envName.toLowerCase();
  if (!ACADEMIC_THEOREM_ENVS[key]) return null;
  const re = new RegExp(
    `^\\\\begin\\{${key}\\}(?:\\[([^\\]]*)\\])?\\s*([\\s\\S]*)\\\\end\\{${key}\\}$`,
  );
  const m = re.exec(rawLatex.trim());
  if (!m) return null;
  return { env: key, title: (m[1] ?? "").trim(), body: (m[2] ?? "").trim() };
}

function AcademicTheoremCardView({
  env,
  title,
  body,
  uiLang,
  selected,
  onCommit,
  onDelete,
}: {
  env: string;
  title: string;
  body: string;
  uiLang: UiLang;
  selected: boolean;
  onCommit: (nextLatex: string) => void;
  onDelete: () => void;
}) {
  const meta = ACADEMIC_THEOREM_ENVS[env] ?? ACADEMIC_THEOREM_ENVS.theorem!;
  const label = uiLang === "ar" ? meta.ar : uiLang === "en" ? meta.en : meta.fr;
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftBody, setDraftBody] = useState(body);

  useEffect(() => {
    setDraftTitle(title);
    setDraftBody(body);
  }, [title, body]);

  const commit = () => {
    const cleanTitle = draftTitle.trim();
    const opt = cleanTitle ? `[${cleanTitle}]` : "";
    const nextLatex = `\\begin{${env}}${opt}\n  ${draftBody.trim()}\n\\end{${env}}`;
    onCommit(nextLatex);
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-theorem-card ${selected ? "is-selected" : ""}`}
      style={{ ["--wq-thm-accent" as string]: meta.accent }}
      contentEditable={false}
    >
      <div className="wq-vis-theorem-head" data-interactive-node="1">
        <span className="wq-vis-theorem-title">
          <strong>{label}</strong>
          {title ? ` (${title})` : ""}
        </span>
        <div className="wq-vis-theorem-actions">
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => (editing ? commit() : setEditing(true))}
          >
            {editing ? "OK" : uiLang === "ar" ? "تحرير" : uiLang === "en" ? "Edit" : "Éditer"}
          </button>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={onDelete}
            aria-label="Delete"
          >
            <IconClose size={12} />
          </button>
        </div>
      </div>
      {!editing ? (
        <div
          className={`wq-vis-theorem-body ${env === "proof" ? "is-proof" : ""}`}
          onClick={() => setEditing(true)}
          role="button"
          tabIndex={0}
        >
          {body || "…"}
          {env === "proof" && <span className="wq-vis-proof-qed" aria-hidden="true">□</span>}
        </div>
      ) : (
        <div className="wq-vis-theorem-editor" data-interactive-node="1">
          <input
            type="text"
            className="wq-vis-inline-input"
            value={draftTitle}
            placeholder={
              uiLang === "ar"
                ? "عنوان اختياري (مثال: فيثاغورس)"
                : uiLang === "en"
                  ? "Optional title (e.g. Pythagoras)"
                  : "Titre optionnel (ex. Pythagore)"
            }
            onChange={(e) => setDraftTitle(e.target.value)}
          />
          <textarea
            className="wq-vis-inline-input"
            rows={3}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

function VisualPageInlineCard({
  slug,
  selected,
  uiLang,
  projectTexPath,
  onOpenCoverPageStudio,
  onEditCoverCode,
}: {
  slug: string;
  selected: boolean;
  uiLang: UiLang;
  projectTexPath: string | null;
  onOpenCoverPageStudio?: () => void;
  onEditCoverCode?: () => void;
}) {
  const isCover = slug === "cover";
  const ephemeralSpec = useDocumentStore((s) =>
    Object.values(s.ephemeralVisualSpecs).find((p) => p.id === slug) ?? null,
  );
  const [diskSpec, setDiskSpec] = useState<VisualPageSpec | null>(null);

  useEffect(() => {
    if (ephemeralSpec || !projectTexPath) {
      setDiskSpec(null);
      return;
    }
    let cancelled = false;
    void listProjectVisualPages(projectTexPath)
      .then((res) => {
        if (cancelled) return;
        setDiskSpec(res.pages.find((p) => p.id === slug) ?? null);
      })
      .catch(() => {
        if (!cancelled) setDiskSpec(null);
      });
    return () => {
      cancelled = true;
    };
  }, [ephemeralSpec, projectTexPath, slug]);

  const activeSpec = ephemeralSpec ?? diskSpec;

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-cover-pill ${selected ? "is-selected" : ""}`}
      contentEditable={false}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: 10,
      }}
    >
      {activeSpec && (
        <div
          onClick={onOpenCoverPageStudio}
          style={{ cursor: onOpenCoverPageStudio ? "pointer" : "default" }}
          title={
            uiLang === "ar"
              ? "اضغط لتعديل صفحة الغلاف"
              : uiLang === "en"
                ? "Click to edit cover page"
                : "Cliquer pour modifier la page de garde"
          }
        >
          <VisualPageMiniature
            spec={activeSpec}
            projectTexPath={projectTexPath}
            widthPx={116}
          />
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
        <strong>
          {isCover
            ? uiLang === "ar"
              ? "صفحة الغلاف المرئية مفعّلة"
              : uiLang === "en"
                ? "Visual Cover Page active"
                : "Page de garde visuelle active"
            : `Page visuelle (${slug})`}
        </strong>
        {activeSpec && (
          <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            {activeSpec.elements.filter((e) => e.type === "image").length}{" "}
            {uiLang === "en" ? "logo(s)/image(s)" : uiLang === "ar" ? "شعار / صورة" : "logo(s)/image(s)"} ·{" "}
            {activeSpec.elements.length} {uiLang === "en" ? "elements" : uiLang === "ar" ? "عناصر" : "éléments"}
          </span>
        )}
        {(onOpenCoverPageStudio || onEditCoverCode) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {onOpenCoverPageStudio && (
              <button
                type="button"
                className="wq-vis-mini-btn is-primary"
                onClick={onOpenCoverPageStudio}
              >
                {uiLang === "ar"
                  ? "تعديل التصميم"
                  : uiLang === "en"
                    ? "Edit cover design"
                    : "Modifier la page de garde"}
              </button>
            )}
            {onEditCoverCode && isCover && (
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={onEditCoverCode}
                title=".wathiqa/wathiqa-page-cover.tex"
              >
                {uiLang === "ar"
                  ? "كود .tex"
                  : uiLang === "en"
                    ? "Edit .tex"
                    : "Code .tex"}
              </button>
            )}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export function RawLatexBlockView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const {
    projectTexPath,
    uiLang,
    onOpenCoverPageStudio,
    onEditCoverCode,
    onOpenCodeWindow,
    onEnsurePackages,
    pageContainerRef,
    pageGeometry = DEFAULT_PAGE_GEOMETRY,
    pageGridEnabled = false,
    pageGridStepCm = 0.5,
  } = useContext(VisualEditorContext);
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const envName = String(node.attrs.envName ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);
  const [rawDragging, setRawDragging] = useState(false);
  const isRawDraggingRef = useRef(false);
  const rawAnchorRef = useRef<HTMLSpanElement | null>(null);
  const rawCardRef = useRef<HTMLDivElement | null>(null);
  const [rawAnchorTopPx, setRawAnchorTopPx] = useState(0);

  const freeRawTikz = useMemo(() => parseFreeRawTikzWrapper(rawLatex), [rawLatex]);
  const [rawLivePos, setRawLivePos] = useState<{ xCm: number; yCm: number }>({
    xCm: freeRawTikz.xCm,
    yCm: freeRawTikz.yCm,
  });

  useEffect(() => {
    setDraft(rawLatex);
  }, [rawLatex]);

  useEffect(() => {
    if (!isRawDraggingRef.current) {
      setRawLivePos({ xCm: freeRawTikz.xCm, yCm: freeRawTikz.yCm });
    }
  }, [freeRawTikz.xCm, freeRawTikz.yCm]);

  useEffect(() => {
    if (!freeRawTikz.isFree) return;
    setRawAnchorTopPx(
      computeAnchorPageTopPx(
        rawAnchorRef.current,
        pageContainerRef?.current ?? null,
        pageGeometry.heightCm,
      ),
    );
  }, [freeRawTikz.isFree, pageContainerRef, pageGeometry.heightCm, selected, rawLivePos.yCm]);

  const trimmedRaw = rawLatex.trim();
  const lines = useMemo(() => rawLatex.split("\n"), [rawLatex]);
  const { badge, isRtl } = useMemo(
    () => classifyRawBadge(envName, rawLatex),
    [envName, rawLatex],
  );

  // 0. Embedded Wathiqa TikZ Decoration / Diagram -> crisp SVG directly on Word page (zero LaTeX code!)
  const firstLineEnd = trimmedRaw.indexOf("\n");
  const firstLine = firstLineEnd === -1 ? trimmedRaw : trimmedRaw.slice(0, firstLineEnd);
  const embeddedTikz = useMemo(() => parseTikzEmbeddedMarker(firstLine), [firstLine]);
  if (embeddedTikz) {
    return (
      <EmbeddedTikzDecorationView
        payload={embeddedTikz}
        selected={selected}
        onCommitLatex={(nextLatex) => updateAttributes({ rawLatex: nextLatex })}
        onDelete={() => deleteNode()}
      />
    );
  }

  const academicTheorem = useMemo(
    () => parseAcademicTheoremBlock(envName, trimmedRaw),
    [envName, trimmedRaw],
  );
  if (academicTheorem) {
    return (
      <AcademicTheoremCardView
        env={academicTheorem.env}
        title={academicTheorem.title}
        body={academicTheorem.body}
        uiLang={uiLang}
        selected={selected}
        onCommit={(nextLatex) => {
          onEnsurePackages?.(["amsthm"]);
          updateAttributes({ rawLatex: nextLatex });
        }}
        onDelete={() => deleteNode()}
      />
    );
  }

  const isRawTikzBlock =
    envName.toLowerCase().includes("tikz") || envName.toLowerCase() === "pgfpicture";

  const snapRawCm = (v: number, maxCm: number, bypass: boolean): number => {
    const clamped = Math.max(0, Math.min(maxCm, v));
    if (!pageGridEnabled || bypass) return Math.round(clamped * 20) / 20;
    return Math.round(clamped / pageGridStepCm) * pageGridStepCm;
  };

  const startRawFreeDrag = (e: React.PointerEvent, initialX: number, initialY: number) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, textarea")) return;
    e.preventDefault();
    e.stopPropagation();
    setRawDragging(true);
    isRawDraggingRef.current = true;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const maxX = Math.max(1, pageGeometry.widthCm - 0.5);
    const maxY = Math.max(1, pageGeometry.heightCm - 0.5);
    let latestX = initialX;
    let latestY = initialY;

    const onMove = (ev: PointerEvent) => {
      latestX = snapRawCm(initialX + (ev.clientX - startClientX) / WORD_PX_PER_CM, maxX, ev.altKey);
      latestY = snapRawCm(initialY + (ev.clientY - startClientY) / WORD_PX_PER_CM, maxY, ev.altKey);
      setRawLivePos({ xCm: latestX, yCm: latestY });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      isRawDraggingRef.current = false;
      setRawDragging(false);
      onEnsurePackages?.(["eso-pic"]);
      updateAttributes({
        rawLatex: wrapRawTikzFree(freeRawTikz.innerLatex, latestX, latestY, freeRawTikz.layer),
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const switchRawTikzMode = (free: boolean, xCm = rawLivePos.xCm, yCm = rawLivePos.yCm) => {
    if (!free) {
      updateAttributes({ rawLatex: freeRawTikz.innerLatex });
      return;
    }
    onEnsurePackages?.(["eso-pic"]);
    updateAttributes({
      rawLatex: wrapRawTikzFree(freeRawTikz.innerLatex, xCm, yCm, freeRawTikz.layer),
    });
  };

  if (isRawTikzBlock && freeRawTikz.isFree && pageContainerRef?.current) {
    const portalCard = (
      <div
        onPointerDown={(e) => startRawFreeDrag(e, rawLivePos.xCm, rawLivePos.yCm)}
        className={`wq-vis-free-portal wq-vis-raw-free-portal ${rawDragging ? "is-dragging" : "is-idle"}${selected ? " is-active" : ""}${freeRawTikz.layer === "behind" && !selected ? " is-behind" : ""}`}
        style={{
          left: Math.round(rawLivePos.xCm * WORD_PX_PER_CM),
          top: Math.round(rawAnchorTopPx + rawLivePos.yCm * WORD_PX_PER_CM),
          zIndex: selected ? 25 : freeRawTikz.layer === "behind" ? 0 : 12,
        }}
      >
        <div className="wq-vis-ctx-bar is-above is-free" dir="ltr">
          <span className="wq-vis-ctx-title">{badge}</span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => switchRawTikzMode(false)}
          >
            Fixe
          </button>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => {
              onEnsurePackages?.(["eso-pic"]);
              updateAttributes({
                rawLatex: wrapRawTikzFree(
                  freeRawTikz.innerLatex,
                  rawLivePos.xCm,
                  rawLivePos.yCm,
                  freeRawTikz.layer === "behind" ? "front" : "behind",
                ),
              });
            }}
          >
            {freeRawTikz.layer === "behind" ? "Derrière texte" : "Devant texte"}
          </button>
          <span className="wq-vis-ctx-pill">
            X:{rawLivePos.xCm.toFixed(1)} Y:{rawLivePos.yCm.toFixed(1)}cm
          </span>
        </div>
        <div className="wq-vis-raw-card is-free-box">
          <div className="wq-vis-raw-card-header" dir="ltr">
            <span className="wq-vis-raw-badge">TikZ libre ({lines.length} lignes)</span>
            <div className="wq-vis-raw-actions">
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={() => setEditing((v) => !v)}
              >
                {editing ? "Fermer" : "Modifier"}
              </button>
            </div>
          </div>
          {editing && (
            <div className="wq-vis-card-editor" dir="ltr">
              <textarea
                className="wq-vis-code-textarea"
                rows={Math.min(10, Math.max(3, lines.length))}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="wq-vis-card-editor-actions">
                <button
                  type="button"
                  className="wq-vis-mini-btn is-primary"
                  onClick={() => {
                    updateAttributes({ rawLatex: draft });
                    setEditing(false);
                  }}
                >
                  Appliquer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-vis-tikz-free-anchor wq-vis-free-anchor-wrap ${selected ? "is-selected" : "is-collapsed"}`}
        contentEditable={false}
      >
        <span ref={rawAnchorRef} className="wq-vis-anchor-probe" aria-hidden="true" />
        {selected && (
          <div className="wq-vis-free-anchor-pill">
            TikZ libre ({rawLivePos.xCm.toFixed(1)} cm, {rawLivePos.yCm.toFixed(1)} cm)
          </div>
        )}
        {createPortal(portalCard, pageContainerRef.current)}
      </NodeViewWrapper>
    );
  }

  // 1. Silent internal directives (theme input, page style, counters) — 100% invisible on Word page
  if (
    /^\\input\s*\{\s*(?:(?:\.wathiqa\/)?wathiqa-theme\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-theme\.tex)\s*\}$/.test(
      trimmedRaw,
    ) ||
    /^\\(?:this)?pagestyle\s*\{[^}]+\}$/.test(trimmedRaw) ||
    /^\\setcounter\s*\{[^}]+\}\s*\{[^}]+\}$/.test(trimmedRaw) ||
    /^\\setlength\s*\{[^}]+\}\s*\{[^}]+\}$/.test(trimmedRaw)
  ) {
    return (
      <NodeViewWrapper
        className="wq-vis-hidden-directive"
        contentEditable={false}
      />
    );
  }

  // 2. Visual Page / Cover Page input -> zero LaTeX code, live miniature with logo!
  const legacyVisualMatch = /^\\input\s*\{\s*\.wathiqa\/wathiqa-page-([a-z0-9_-]+)\.tex\s*\}$/i.exec(
    trimmedRaw,
  );
  const perDocVisualMatch =
    /^\\input\s*\{\s*[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-(cover|page-[a-z0-9_-]+)\.tex\s*\}$/i.exec(
      trimmedRaw,
    );
  if (legacyVisualMatch || perDocVisualMatch) {
    const rawSlug = legacyVisualMatch?.[1] ?? perDocVisualMatch?.[1] ?? "cover";
    const slug = rawSlug.startsWith("page-") ? rawSlug.slice(5) : rawSlug;
    return (
      <VisualPageInlineCard
        slug={slug}
        selected={selected}
        uiLang={uiLang}
        projectTexPath={projectTexPath}
        onOpenCoverPageStudio={onOpenCoverPageStudio}
        onEditCoverCode={onEditCoverCode}
      />
    );
  }

  const commit = () => {
    updateAttributes({ rawLatex: draft });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-vis-raw-card ${isRtl ? "is-rtl-card" : ""} ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <div ref={rawCardRef} className="wq-vis-raw-card-header" dir="ltr">
        <span className="wq-vis-raw-badge">{badge}</span>
        <div className="wq-vis-raw-actions">
          {isRawTikzBlock && (
            <button
              type="button"
              className="wq-vis-mini-btn wq-vis-free-drag-handle is-primary"
              onPointerDown={(e) => {
                const pageEl = pageContainerRef?.current;
                const cardEl = rawCardRef.current;
                let initX = 3;
                let initY = 4;
                if (pageEl && cardEl) {
                  const pRect = pageEl.getBoundingClientRect();
                  const cRect = cardEl.getBoundingClientRect();
                  const pHeightPx = Math.round(pageGeometry.heightCm * WORD_PX_PER_CM);
                  const relYAbs = Math.max(0, cRect.top - pRect.top);
                  const pIdx = pHeightPx > 0 ? Math.floor(relYAbs / pHeightPx) : 0;
                  initX = Math.max(0, Math.round(((cRect.left - pRect.left) / WORD_PX_PER_CM) * 10) / 10);
                  initY = Math.max(0, Math.round(((relYAbs - pIdx * pHeightPx) / WORD_PX_PER_CM) * 10) / 10);
                  setRawAnchorTopPx(pIdx * pHeightPx);
                }
                setRawLivePos({ xCm: initX, yCm: initY });
                switchRawTikzMode(true, initX, initY);
                startRawFreeDrag(e, initX, initY);
              }}
              title="Maintenir et glisser ce bloc TikZ librement sur la page (1:1 avec le PDF)"
            >
              <IconMove size={14} />
              <span>Libre</span>
            </button>
          )}
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => setEditing((v) => !v)}
          >
            {editing
              ? uiLang === "en"
                ? "Done"
                : "Fermer"
              : uiLang === "ar"
                ? "تعديل"
                : uiLang === "en"
                  ? "Configure"
                  : "Modifier"}
          </button>
        </div>
      </div>

      {editing && (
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

function formatReadableLatexTitle(raw: string): string {
  let out = raw;
  out = out.replace(/\\(?:color|textcolor)\{[^}]*\}/g, "");
  out = out.replace(
    /\\(?:bfseries|itshape|scshape|rmfamily|sffamily|ttfamily|centering|raggedright|raggedleft|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b\s*/g,
    "",
  );
  for (let pass = 0; pass < 4; pass++) {
    const next = out.replace(
      /\\(?:textbf|textit|textrm|textsf|texttt|textsc|emph|underline|textup|textsl|textmd)\{([^{}]*)\}/g,
      "$1",
    );
    if (next === out) break;
    out = next;
  }
  out = out.replace(/^\{([^{}]*)\}$/, "$1");
  out = out.replace(/\\\\/g, " ");
  out = out.replace(/\s+/g, " ").trim();
  return out;
}

export function SmartBlockView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const {
    uiLang,
    outline,
    titlePreview,
    bibEntriesCount,
    bibEntries = [],
    onUpdateTitleMeta,
    onJumpToLine,
    onOpenBibManager,
    onAddAppendixItem,
  } = useContext(VisualEditorContext);
  const t = UI_TRANSLATIONS[uiLang];
  const kind = String(node.attrs.kind ?? "toc") as SmartBlockKind;
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const [editingRaw, setEditingRaw] = useState(false);
  const [draftRaw, setDraftRaw] = useState(rawLatex);
  const [dragVspacePx, setDragVspacePx] = useState<number | null>(null);
  const [dragVspaceCm, setDragVspaceCm] = useState<number | null>(null);

  const vspaceSpec = useMemo<VerticalSpacingSpec | null>(
    () => (kind === "vspace" ? parseVerticalSpacingLatex(rawLatex) ?? { kind: "vspace", amount: 1, unit: "cm" } : null),
    [kind, rawLatex],
  );
  const [vAmount, setVAmount] = useState<string>(String(vspaceSpec?.amount ?? 1));
  const [vUnit, setVUnit] = useState<SpacingUnit>(vspaceSpec?.unit ?? "cm");
  const [vStarred, setVStarred] = useState<boolean>(Boolean(vspaceSpec?.starred));

  useEffect(() => {
    if (vspaceSpec) {
      setVAmount(String(vspaceSpec.amount ?? 1));
      setVUnit(vspaceSpec.unit ?? "cm");
      setVStarred(Boolean(vspaceSpec.starred));
    }
  }, [vspaceSpec]);

  const [localTitle, setLocalTitle] = useState(() =>
    formatReadableLatexTitle(titlePreview.title),
  );
  const [localAuthor, setLocalAuthor] = useState(titlePreview.author);
  const [localDate, setLocalDate] = useState(titlePreview.date);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const authorInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftRaw(rawLatex);
  }, [rawLatex]);

  useEffect(() => {
    if (document.activeElement !== titleInputRef.current) {
      setLocalTitle(formatReadableLatexTitle(titlePreview.title));
    }
  }, [titlePreview.title]);

  useEffect(() => {
    if (document.activeElement !== authorInputRef.current) {
      setLocalAuthor(titlePreview.author);
    }
  }, [titlePreview.author]);

  useEffect(() => {
    if (document.activeElement !== dateInputRef.current) {
      setLocalDate(titlePreview.date);
    }
  }, [titlePreview.date]);

  if (kind === "pagebreak") {
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-pagebreak wq-word-manual-sheet-gap ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-pagebreak-line" data-interactive-node="1">
          <span className="wq-smart-pagebreak-pill">
            {uiLang === "ar"
              ? "فاصل صفحة · صفحة جديدة"
              : uiLang === "en"
                ? "Page break · New sheet"
                : "Saut de page · Nouvelle feuille"}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            aria-label={t.deleteLabel}
            title={t.deleteLabel}
          >
            <IconClose size={12} />
          </button>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "pagenumbering") {
    const spec = parsePageNumberingLatex(rawLatex) ?? { style: "arabic" as PageNumberingStyle };
    const startVal = spec.startPage ?? 1;
    const applyPn = (nextStyle: PageNumberingStyle, nextStart: number) => {
      updateAttributes({
        rawLatex: formatPageNumberingLatex({
          style: nextStyle,
          startPage: nextStart > 1 ? nextStart : undefined,
        }),
      });
    };
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-pagenum ${selected ? "is-selected" : ""}`}
        data-pagenum-raw={rawLatex}
        contentEditable={false}
      >
        <div className="wq-smart-pagenum-bar" data-interactive-node="1">
          <span className="wq-smart-pagenum-badge">
            {t.pageNumBadgePrefix} : {formatPageNumberingBadgeLabel(spec, uiLang)}
          </span>
          <div className="wq-smart-pagenum-controls">
            <select
              className="wq-spacing-unit-select"
              value={spec.style}
              aria-label={t.pageNumMenuLabel}
              onChange={(e) => applyPn(e.target.value as PageNumberingStyle, startVal)}
            >
              <option value="roman">{t.pageNumRomanLower}</option>
              <option value="Roman">{t.pageNumRomanUpper}</option>
              <option value="arabic">{t.pageNumArabic}</option>
              <option value="gobble">{t.pageNumHidden}</option>
            </select>
            {spec.style !== "gobble" && (
              <label className="wq-smart-pagenum-start">
                <span>{t.pageNumStartLabel}</span>
                <input
                  type="number"
                  className="wq-spacing-num-input"
                  min={1}
                  max={999}
                  value={startVal}
                  onChange={(e) => {
                    const n = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                    applyPn(spec.style, n);
                  }}
                />
              </label>
            )}
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => deleteNode()}
              aria-label={t.deleteLabel}
              title={t.deleteLabel}
            >
              <IconClose size={12} />
            </button>
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "vspace" && vspaceSpec) {
    const basePx = verticalSpacingToPreviewPx(vspaceSpec);
    const activePx = dragVspacePx ?? basePx;
    const activeLabel =
      dragVspaceCm !== null
        ? `${dragVspaceCm.toFixed(1).replace(/\.0$/, "")} cm${vspaceSpec.starred ? " *" : ""}`
        : formatVerticalSpacingLabel(vspaceSpec);

    const applyVspace = (nextSpec: VerticalSpacingSpec) => {
      updateAttributes({ rawLatex: formatVerticalSpacingLatex(nextSpec) });
    };

    const startResize = (ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      ev.stopPropagation();
      const startY = ev.clientY;
      const startPx = basePx;
      const starred = Boolean(vspaceSpec.starred);
      let latestCm = Math.max(0.2, Math.min(15, Math.round((startPx / WORD_PX_PER_CM) * 10) / 10));
      setDragVspacePx(startPx);
      setDragVspaceCm(latestCm);

      const onMove = (moveEv: PointerEvent) => {
        const nextPx = Math.max(24, Math.min(220, startPx + (moveEv.clientY - startY)));
        latestCm = Math.max(0.2, Math.min(15, Math.round((nextPx / WORD_PX_PER_CM) * 10) / 10));
        setDragVspacePx(nextPx);
        setDragVspaceCm(latestCm);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setDragVspacePx(null);
        setDragVspaceCm(null);
        applyVspace({ kind: "vspace", amount: latestCm, unit: "cm", starred });
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-vis-vspace-block ${vspaceSpec.kind === "vfill" ? "is-fill" : ""} ${selected ? "is-selected" : ""}`}
        style={{ height: `${activePx}px` }}
        contentEditable={false}
      >
        <div className="wq-vis-vspace-band" data-interactive-node="1">
          <span className="wq-vis-vspace-label" title={rawLatex}>
            <span aria-hidden="true">↕</span>
            <span>{t.spacingVerticalShort} · {activeLabel}</span>
          </span>
          <div className="wq-vis-vspace-controls">
            {[
              ["0.5", { kind: "vspace", amount: 0.5, unit: "cm", starred: vStarred }],
              ["1", { kind: "vspace", amount: 1, unit: "cm", starred: vStarred }],
              ["2", { kind: "vspace", amount: 2, unit: "cm", starred: vStarred }],
            ].map(([lbl, spec]) => (
              <button
                key={lbl as string}
                type="button"
                className="wq-vis-mini-btn"
                onClick={() => applyVspace(spec as VerticalSpacingSpec)}
              >
                {lbl as string} cm
              </button>
            ))}
            <button
              type="button"
              className={`wq-vis-mini-btn ${vspaceSpec.kind === "vfill" ? "is-accent" : ""}`}
              onClick={() => applyVspace({ kind: "vfill" })}
            >
              \vfill
            </button>
            <input
              type="number"
              className="wq-spacing-num-input"
              min={0}
              max={20}
              step={0.1}
              value={vAmount}
              aria-label={t.spacingVerticalTitle}
              onChange={(e) => {
                setVAmount(e.target.value);
                const parsed = Number.parseFloat(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 0) {
                  applyVspace({ kind: "vspace", amount: parsed, unit: vUnit, starred: vStarred });
                }
              }}
            />
            <select
              className="wq-spacing-unit-select"
              value={vUnit}
              aria-label="Unit"
              onChange={(e) => {
                const nextUnit = e.target.value as SpacingUnit;
                setVUnit(nextUnit);
                const parsed = Number.parseFloat(vAmount);
                applyVspace({
                  kind: "vspace",
                  amount: Number.isFinite(parsed) && parsed >= 0 ? parsed : 1,
                  unit: nextUnit,
                  starred: vStarred,
                });
              }}
            >
              <option value="cm">cm</option>
              <option value="mm">mm</option>
              <option value="pt">pt</option>
              <option value="em">em</option>
            </select>
            <label className="wq-spacing-star-label" title="\vspace*">
              <input
                type="checkbox"
                checked={vStarred}
                onChange={(e) => {
                  const nextStar = e.target.checked;
                  setVStarred(nextStar);
                  const parsed = Number.parseFloat(vAmount);
                  applyVspace({
                    kind: "vspace",
                    amount: Number.isFinite(parsed) && parsed >= 0 ? parsed : 1,
                    unit: vUnit,
                    starred: nextStar,
                  });
                }}
              />
              <span>*</span>
            </label>
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => deleteNode()}
              aria-label={t.deleteLabel}
              title={t.deleteLabel}
            >
              <IconClose size={12} />
            </button>
          </div>
        </div>
        <div
          className="wq-vis-vspace-handle"
          role="separator"
          aria-orientation="horizontal"
          title={t.spacingDragResizeTitle}
          onPointerDown={startResize}
          data-interactive-node="1"
        />
      </NodeViewWrapper>
    );
  }

  if (kind === "appendix") {
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-appendix ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-appendix-bar" data-interactive-node="1">
          <span>
            {uiLang === "ar"
              ? "بداية الملاحق (\\appendix · A, B, C…)"
              : uiLang === "en"
                ? "Appendices start here (\\appendix · A, B, C…)"
                : "Début des annexes (\\appendix · numérotation A, B, C…)"}
          </span>
          <div className="wq-smart-appendix-actions">
            {onAddAppendixItem && (
              <button
                type="button"
                className="wq-vis-mini-btn is-accent"
                onClick={() => onAddAppendixItem()}
              >
                {t.appendixAddBtn}
              </button>
            )}
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => deleteNode()}
              aria-label={t.appendixDeleteLabel}
              title={t.appendixDeleteLabel}
            >
              <IconClose size={12} />
            </button>
          </div>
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
        <div className="wq-smart-card-header" data-drag-handle>
          <span className="wq-smart-badge">
            {uiLang === "ar" ? (
              <>
                صفحة الغلاف · <bdi dir="ltr">\maketitle</bdi>
              </>
            ) : uiLang === "en" ? (
              <>
                Title block · <bdi dir="ltr">\maketitle</bdi>
              </>
            ) : (
              <>
                Bloc titre · <bdi dir="ltr">\maketitle</bdi>
              </>
            )}
          </span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            aria-label="Supprimer le bloc titre"
            title="Supprimer"
          >
            <IconClose size={12} />
          </button>
        </div>
        <div
          className="wq-smart-title-fields"
          data-interactive-node="1"
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onDragStart={(e) => e.preventDefault()}
        >
          <input
            ref={titleInputRef}
            type="text"
            dir="auto"
            className="wq-smart-title-input"
            value={localTitle}
            placeholder={
              uiLang === "ar"
                ? "عنوان المستند…"
                : uiLang === "en"
                  ? "Document title…"
                  : "Titre du document…"
            }
            onChange={(e) => {
              const nextVal = e.target.value;
              setLocalTitle(nextVal);
              onUpdateTitleMeta?.({ title: nextVal });
            }}
          />
          <div className="wq-smart-title-subrow">
            <input
              ref={authorInputRef}
              type="text"
              dir="auto"
              className="wq-smart-meta-input"
              value={localAuthor}
              placeholder={
                uiLang === "ar" ? "المؤلف…" : uiLang === "en" ? "Author…" : "Auteur(s)…"
              }
              onChange={(e) => {
                const nextVal = e.target.value;
                setLocalAuthor(nextVal);
                onUpdateTitleMeta?.({ author: nextVal });
              }}
            />
            <input
              ref={dateInputRef}
              type="text"
              dir="auto"
              className="wq-smart-meta-input"
              value={
                localDate.trim() === "\\today"
                  ? uiLang === "ar"
                    ? "اليوم"
                    : uiLang === "en"
                      ? "Today"
                      : "Aujourd'hui"
                  : localDate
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
                setLocalDate(nextVal);
                onUpdateTitleMeta?.({ date: persisted });
              }}
              onBlur={() => {
                if (localDate.trim() === "") {
                  setLocalDate("\\today");
                  onUpdateTitleMeta?.({ date: "\\today" });
                }
              }}
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (kind === "toc" || kind === "lof" || kind === "lot") {
    const unescapeLatexDisplayTitle = (text: string): string =>
      text
        .replace(/\\&/g, "&")
        .replace(/\\%/g, "%")
        .replace(/\\_/g, "_")
        .replace(/\\#/g, "#")
        .replace(/\\\$/g, "$")
        .replace(/\\\\/g, " ");

    const titleNode =
      kind === "toc"
        ? uiLang === "ar"
          ? "فهرس المحتويات"
          : uiLang === "en"
            ? "Table of contents"
            : "Table des matières"
        : kind === "lof"
          ? uiLang === "ar"
            ? "قائمة الأشكال"
            : uiLang === "en"
              ? "List of figures"
              : "Liste des figures"
          : uiLang === "ar"
            ? "قائمة الجداول"
            : uiLang === "en"
              ? "List of tables"
              : "Liste des tableaux";

    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-smart-card ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <div className="wq-smart-card-header">
          <span className="wq-smart-badge">{titleNode}</span>
          <button
            type="button"
            className="wq-vis-mini-btn"
            onClick={() => deleteNode()}
            aria-label="Supprimer le saut de page"
            title="Supprimer"
          >
            <IconClose size={12} />
          </button>
        </div>

        <div className="wq-smart-toc-list">
          {kind === "toc" &&
            (outline.headings.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد عناوين بعد"
                  : uiLang === "en"
                    ? "No headings yet"
                    : "Ajoutez des chapitres ou sections pour peupler la table des matières"}
              </div>
            ) : (
              outline.headings.slice(0, 14).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="wq-smart-toc-row"
                  style={{ paddingInlineStart: `${8 + (h.level - 1) * 16}px` }}
                  onClick={() => onJumpToLine?.(h.line)}
                >
                  <span className="wq-smart-toc-num"><bdi dir="ltr">{h.numberLabel}</bdi></span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {unescapeLatexDisplayTitle(h.title)}
                  </span>
                  <span className="wq-smart-toc-line"><bdi dir="ltr">L{h.line}</bdi></span>
                </button>
              ))
            ))}

          {kind === "lof" &&
            (outline.figures.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد أشكال مرقّمة بعد"
                  : uiLang === "en"
                    ? "No figures yet"
                    : "Aucune figure détectée"}
              </div>
            ) : (
              outline.figures.map((fig) => (
                <button
                  key={fig.id}
                  type="button"
                  className="wq-smart-toc-row"
                  onClick={() => onJumpToLine?.(fig.line)}
                >
                  <span className="wq-smart-toc-num"><bdi dir="ltr">Fig. {fig.number}</bdi></span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {fig.title}
                  </span>
                  <span className="wq-smart-toc-line"><bdi dir="ltr">L{fig.line}</bdi></span>
                </button>
              ))
            ))}

          {kind === "lot" &&
            (outline.tables.length === 0 ? (
              <div className="wq-smart-empty">
                {uiLang === "ar"
                  ? "لا توجد جداول مرقّمة بعد"
                  : uiLang === "en"
                    ? "No tables yet"
                    : "Aucun tableau détecté"}
              </div>
            ) : (
              outline.tables.map((tbl) => (
                <button
                  key={tbl.id}
                  type="button"
                  className="wq-smart-toc-row"
                  onClick={() => onJumpToLine?.(tbl.line)}
                >
                  <span className="wq-smart-toc-num"><bdi dir="ltr">Tab. {tbl.number}</bdi></span>
                  <span className="wq-smart-toc-text" dir="auto">
                    {tbl.title}
                  </span>
                  <span className="wq-smart-toc-line"><bdi dir="ltr">L{tbl.line}</bdi></span>
                </button>
              ))
            ))}
        </div>
      </NodeViewWrapper>
    );
  }

  // Bibliographie
  const bibSpec = parseBibliographyBlock(
    rawLatex || "\\bibliographystyle{apalike}\n\\bibliography{references}",
  );
  const previewEntries = bibEntries.slice(0, 5);
  const commitBibSpec = (next: Partial<typeof bibSpec>) => {
    updateAttributes({
      rawLatex: buildBibliographyBlock({
        style: next.style ?? bibSpec.style,
        bibBaseName: next.bibBaseName ?? bibSpec.bibBaseName,
        includeUncited: next.includeUncited ?? bibSpec.includeUncited,
      }),
    });
  };

  return (
    <NodeViewWrapper
      className={`wq-vis-node wq-smart-card wq-smart-bib-card ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <div className="wq-smart-card-header wq-smart-bib-header" data-interactive-node="1">
        <span className="wq-smart-badge">
          {uiLang === "ar"
            ? `المراجع الببليوغرافية (${bibEntriesCount})`
            : uiLang === "en"
              ? `Bibliography (${bibEntriesCount} .bib)`
              : `Bibliographie (${bibEntriesCount} réf.)`}
        </span>
        <div className="wq-smart-bib-toolbar">
          <select
            className="wq-spacing-unit-select"
            value={bibSpec.style}
            aria-label="Style BibTeX"
            onChange={(e) => commitBibSpec({ style: e.target.value as BibStyleId })}
          >
            <option value="apa">APA</option>
            <option value="ieee">IEEE</option>
            <option value="iso690">ISO 690</option>
            <option value="plain">Plain</option>
          </select>
          <label className="wq-smart-bib-nocite" title="\nocite{*}">
            <input
              type="checkbox"
              checked={bibSpec.includeUncited}
              onChange={(e) => commitBibSpec({ includeUncited: e.target.checked })}
            />
            <span>{t.bibShowAllLabel}</span>
          </label>
          {onOpenBibManager && (
            <button
              type="button"
              className="wq-vis-mini-btn is-accent"
              onClick={() => onOpenBibManager()}
            >
              {t.bibManageBtn}
            </button>
          )}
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
            aria-label={t.deleteLabel}
          >
            <IconClose size={12} />
          </button>
        </div>
      </div>
      {!editingRaw ? (
        <div className="wq-smart-bib-body">
          {previewEntries.length > 0 ? (
            <>
              <ul className="wq-smart-bib-list">
                {previewEntries.map((entry) => (
                  <li key={entry.key} className="wq-smart-bib-item">
                    <span className="wq-smart-bib-meta">
                      <strong>{entry.author || entry.key}</strong>
                      {entry.year ? ` (${entry.year})` : ""}
                      {entry.title ? ` — ${entry.title}` : ""}
                    </span>
                    <code className="wq-smart-bib-key" dir="ltr">
                      \cite&#123;{entry.key}&#125;
                    </code>
                  </li>
                ))}
              </ul>
              {bibEntries.length > 5 && (
                <div className="wq-smart-bib-more">
                  +{bibEntries.length - 5}…
                </div>
              )}
            </>
          ) : (
            <div className="wq-smart-bib-empty">
              <span>{t.bibEmptyCardHint}</span>
              {onOpenBibManager && (
                <button
                  type="button"
                  className="wq-vis-mini-btn is-accent"
                  onClick={() => onOpenBibManager()}
                >
                  {t.bibAddRefsBtn}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="wq-vis-card-editor" dir="ltr">
          <textarea
            className="wq-vis-inline-input"
            rows={3}
            value={draftRaw}
            onChange={(e) => setDraftRaw(e.target.value)}
          />
          <button
            type="button"
            className="wq-vis-mini-btn is-accent"
            onClick={() => {
              updateAttributes({ rawLatex: draftRaw });
              setEditingRaw(false);
            }}
          >
            OK
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}
