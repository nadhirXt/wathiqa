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
  parseTikzEmbeddedMarker,
  suggestLabelFromImagePath,
  transpileTikzDecorationBlock,
  type FigureAlignment,
  type ThemePaletteConfig,
  type TikzEmbeddedPayload,
  type WordGridImageSlot,
  type WordImageLayoutMode,
} from "../../../packages/transpilers/index.ts";
import { TikzSvgInlinePreview } from "../../canvas/TikzSvgInlinePreview.tsx";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconClose,
  IconCode,
  IconGrid,
  IconTikz,
  IconTrash,
} from "../../components/UiIcons.tsx";
import { readProjectImageBlobUrl } from "../../fsClient.ts";
import { UI_TRANSLATIONS, type UiLang } from "../../i18n/translations.ts";
import {
  consumePendingInlineMathAutoEdit,
  registerActiveMathInput,
  unregisterActiveMathInput,
  type ActiveMathInputHandle,
} from "../math/activeMathInput.ts";
import {
  detectRequiredMathPackages,
  formatLatexEquation,
  parseLatexEquation,
  type MathEquationKind,
} from "../math/mathEquationModel.ts";
import { MathLiveField } from "../math/MathLiveField.tsx";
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
  themePalette?: ThemePaletteConfig;
  activeDocFont?: string;
  pageGridEnabled?: boolean;
  pageGridStepCm?: 0.5 | 1;
  pageContainerRef?: RefObject<HTMLDivElement | null>;
  onTogglePageGrid?: () => void;
  onUpdateTitleMeta?: (meta: { title?: string; author?: string; date?: string }) => void;
  onJumpToLine?: (line: number) => void;
  onOpenCoverPageStudio?: () => void;
  onOpenCodeWindow?: () => void;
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

export function MathBlockView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const { uiLang, onEnsurePackages, onOpenMathEquationModal } = useContext(VisualEditorContext);
  const t = UI_TRANSLATIONS[uiLang];
  const rawLatex = String(node.attrs.rawLatex ?? "$$\nE = mc^2\n$$");
  const envName = String(node.attrs.envName ?? "equation") as MathEquationKind;
  const [editing, setEditing] = useState(false);
  const [editMode, setEditMode] = useState<"visual" | "latex">("visual");
  const parsed = useMemo(
    () => parseLatexEquation(rawLatex, envName),
    [rawLatex, envName],
  );
  const [draftInner, setDraftInner] = useState(parsed.inner);
  const [draftKind, setDraftKind] = useState<MathEquationKind>(parsed.kind);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const editPreviewRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftInnerRef = useRef(draftInner);
  draftInnerRef.current = draftInner;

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
    setDraftInner(parsed.inner);
    setDraftKind(parsed.kind);
  }, [parsed.inner, parsed.kind]);

  const activeRaw = editing
    ? formatLatexEquation(draftKind, draftInner, parsed)
    : rawLatex;

  useEffect(() => {
    const target =
      editing && editMode === "latex"
        ? editPreviewRef.current
        : !editing
          ? previewRef.current
          : null;
    if (target) {
      safeRenderMathIntoElement(target, activeRaw, true);
    }
  }, [activeRaw, editing, editMode]);

  const commitEdit = () => {
    const nextRaw = formatLatexEquation(draftKind, draftInner, parsed);
    const pkgs = detectRequiredMathPackages(nextRaw);
    if (pkgs.length > 0) {
      onEnsurePackages?.(pkgs);
    }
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
              onChange={(e) => setDraftKind(e.target.value as MathEquationKind)}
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
    return { label: `# ${labelMatch[1]!.trim()}`, isRtlText: false };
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
  const {
    projectTexPath,
    uiLang,
    onEnsurePackages,
    pageGridEnabled = false,
    pageGridStepCm = 0.5,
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
  const [livePos, setLivePos] = useState<{ xCm: number; yCm: number }>({
    xCm: freeXCm,
    yCm: freeYCm,
  });

  useEffect(() => {
    setLivePos({ xCm: freeXCm, yCm: freeYCm });
  }, [freeXCm, freeYCm]);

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

  useEffect(() => {
    let active = true;
    const created: string[] = [];

    for (const p of allPaths) {
      if (!p.trim()) continue;
      void readProjectImageBlobUrl(projectTexPath, p).then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          created.push(url);
          setBlobUrls((prev) => ({ ...prev, [p]: url }));
        }
      });
    }

    return () => {
      active = false;
      for (const u of created) {
        URL.revokeObjectURL(u);
      }
    };
  }, [projectTexPath, allPaths]);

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
        ? 16 * WORD_PX_PER_CM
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

  const startFreeMove = (e: React.PointerEvent) => {
    if (layoutMode !== "free" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("input,button,[data-resize-handle='1']")) return;
    e.preventDefault();
    e.stopPropagation();
    setLocalActive(true);
    setIsDragging(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = livePos.xCm;
    const origY = livePos.yCm;
    let latestX = origX;
    let latestY = origY;

    const onMove = (ev: PointerEvent) => {
      latestX = snapFreeCm(origX + (ev.clientX - startX) / WORD_PX_PER_CM, 20, ev.altKey);
      latestY = snapFreeCm(origY + (ev.clientY - startY) / WORD_PX_PER_CM, 28, ev.altKey);
      setLivePos({ xCm: latestX, yCm: latestY });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsDragging(false);
      updateAttributes({
        freeXCm: latestX,
        freeYCm: latestY,
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const widthPct = Math.round(Math.min(1, Math.max(0.15, widthFraction)) * 100);
  const widthCm = (widthFraction * 16).toFixed(1);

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
    const freeWidthPx = Math.max(72, Math.round(widthFraction * 16 * WORD_PX_PER_CM));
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
          top: Math.round(livePos.yCm * WORD_PX_PER_CM),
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
      {/* Floating Word-Style Contextual Positioning Bar */}
      {selected && (
        <div dir="ltr" className="wq-vis-ctx-bar is-above">
          <div className="wq-vis-ctx-group">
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

const WORD_PX_PER_CM = 37.795;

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

  useEffect(() => {
    setLivePos({ xCm: payload.freeXCm ?? 2, yCm: payload.freeYCm ?? 2 });
  }, [payload.freeXCm, payload.freeYCm]);

  useEffect(() => {
    setLiveScale(payload.figure.scale || 1);
  }, [payload.figure.scale]);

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

  const snapCm = (v: number, bypass: boolean): number => {
    const clamped = Math.max(0, Math.min(28, v));
    if (!pageGridEnabled || bypass) {
      return Math.round(clamped * 20) / 20;
    }
    return Math.round(clamped / pageGridStepCm) * pageGridStepCm;
  };

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFree || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, [data-resize-handle='1']")) return;
    e.preventDefault();
    e.stopPropagation();
    setLocalActive(true);
    setDragging(true);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startXCm = livePos.xCm;
    const startYCm = livePos.yCm;
    let latestX = startXCm;
    let latestY = startYCm;

    const onMove = (ev: PointerEvent) => {
      const dxCm = (ev.clientX - startClientX) / WORD_PX_PER_CM;
      const dyCm = (ev.clientY - startClientY) / WORD_PX_PER_CM;
      latestX = Math.max(0, Math.min(20, snapCm(startXCm + dxCm, ev.altKey)));
      latestY = Math.max(0, Math.min(28, snapCm(startYCm + dyCm, ev.altKey)));
      setLivePos({ xCm: latestX, yCm: latestY });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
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
          top: Math.round(livePos.yCm * WORD_PX_PER_CM),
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
      <div className="wq-vis-stage-flex" style={{ justifyContent: justify }}>
        <div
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

export function RawLatexBlockView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const { uiLang, onOpenCoverPageStudio, onOpenCodeWindow } =
    useContext(VisualEditorContext);
  const rawLatex = String(node.attrs.rawLatex ?? "");
  const envName = String(node.attrs.envName ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawLatex);

  useEffect(() => {
    setDraft(rawLatex);
  }, [rawLatex]);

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

  // 1. Silent internal directives (theme input, empty page style) — 100% invisible on Word page
  if (
    /^\\input\s*\{\s*(?:\.wathiqa\/)?wathiqa-theme\.tex\s*\}$/.test(trimmedRaw) ||
    /^\\thispagestyle\s*\{[^}]+\}$/.test(trimmedRaw)
  ) {
    return (
      <NodeViewWrapper
        className="wq-vis-hidden-directive"
        contentEditable={false}
      />
    );
  }

  // 2. Visual Page / Cover Page input -> zero LaTeX code, clean clickable Word banner!
  const visualPageMatch = /^\\input\s*\{\s*\.wathiqa\/wathiqa-page-([a-z0-9_-]+)\.tex\s*\}$/i.exec(
    trimmedRaw,
  );
  if (visualPageMatch) {
    const slug = visualPageMatch[1] ?? "cover";
    const isCover = slug === "cover";
    return (
      <NodeViewWrapper
        className={`wq-vis-node wq-vis-cover-pill ${selected ? "is-selected" : ""}`}
        contentEditable={false}
      >
        <span>
          <strong>
            {isCover
              ? uiLang === "ar"
                ? "صفحة الغلاف المرئية مفعّلة"
                : uiLang === "en"
                  ? "Visual Cover Page active"
                  : "Page de garde visuelle active"
              : `□ Page visuelle (${slug})`}
          </strong>
        </span>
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
      </NodeViewWrapper>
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
      <div className="wq-vis-raw-card-header" dir="ltr">
        <span className="wq-vis-raw-badge">{badge}</span>
        <div className="wq-vis-raw-actions">
          {onOpenCodeWindow && (
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={onOpenCodeWindow}
            >
              <IconCode size={12} />
              <span>Code LaTeX</span>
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
            aria-label="Supprimer le saut de page"
            title="Supprimer"
          >
            <IconClose size={12} />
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
            aria-label="Supprimer le saut de page"
            title="Supprimer"
          >
            <IconClose size={12} />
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
            aria-label="Supprimer le saut de page"
            title="Supprimer"
          >
            <IconClose size={12} />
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
