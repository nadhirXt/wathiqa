import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconClose } from "../components/UiIcons.tsx";
import {
  filterMathSymbols,
  getMathCategoryLabel,
  getMathSymbolById,
  getMathSymbolLabel,
  isMathStructureTemplate,
  loadRecentMathSymbolIds,
  MATH_SYMBOL_CATEGORIES,
  recordRecentMathSymbolId,
  resolveMathCursorOffset,
  type MathSymbolCategoryId,
  type MathSymbolEntry,
} from "../editor/math/mathSymbolsCatalog.ts";
import { safeRenderMathIntoElement } from "../editor/visual/safeKatex.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface MathSymbolsPanelProps {
  uiLang: UiLang;
  onInsertSymbol: (payload: {
    latex: string;
    cursorOffset: number;
    isStructure: boolean;
    pkg?: "amsmath" | "amssymb";
  }) => void;
  onClose: () => void;
}

const KatexSymbolGlyph: React.FC<{ preview: string }> = ({ preview }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      safeRenderMathIntoElement(ref.current, preview, false);
    }
  }, [preview]);
  return <span ref={ref} className="wq-math-glyph" dir="ltr" />;
};

export const MathSymbolsPanel: React.FC<MathSymbolsPanelProps> = ({
  uiLang,
  onInsertSymbol,
  onClose,
}) => {
  const t = UI_TRANSLATIONS[uiLang];
  const uiDir = getUiDirection(uiLang);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] =
    useState<MathSymbolCategoryId>("frequent");
  const [docked, setDocked] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    loadRecentMathSymbolIds(),
  );
  const [hovered, setHovered] = useState<MathSymbolEntry | null>(null);

  const recentEntries = useMemo(
    () =>
      recentIds
        .map((id) => getMathSymbolById(id))
        .filter((e): e is MathSymbolEntry => Boolean(e)),
    [recentIds],
  );

  const visibleSymbols = useMemo(
    () => filterMathSymbols(query, activeCategory),
    [query, activeCategory],
  );

  const handlePick = (entry: MathSymbolEntry) => {
    setRecentIds((prev) => recordRecentMathSymbolId(prev, entry.id));
    onInsertSymbol({
      latex: entry.latex,
      cursorOffset: resolveMathCursorOffset(entry.latex, entry.cursorOffset),
      isStructure: isMathStructureTemplate(entry),
      ...(entry.pkg ? { pkg: entry.pkg } : {}),
    });
  };

  return (
    <aside
      className={`wq-math-panel ${docked ? "is-docked" : "is-floating"}`}
      aria-label={t.mathPanelTitle}
      dir={uiDir}
    >
      <div className="wq-math-panel-header">
        <div className="wq-math-panel-title">
          <span className="wq-math-panel-icon" aria-hidden="true">
            ∑
          </span>
          <strong>{t.mathPanelTitle}</strong>
        </div>
        <div className="wq-math-panel-header-actions">
          <button
            type="button"
            aria-pressed={docked}
            className="wq-btn-inline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setDocked((v) => !v)}
            title={docked ? t.mathPanelFloatBtn : t.mathPanelDockBtn}
          >
            {docked ? t.mathPanelFloatBtn : t.mathPanelDockBtn}
          </button>
          <button
            type="button"
            className="wq-modal-close-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            title={t.close}
            aria-label={t.close}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      <div className="wq-math-panel-search">
        <input
          type="search"
          className="wq-math-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.mathPanelSearchPlaceholder}
          aria-label={t.mathPanelSearchPlaceholder}
        />
        {query && (
          <button
            type="button"
            className="wq-modal-close-btn"
            onClick={() => setQuery("")}
            aria-label="Effacer"
          >
            <IconClose size={13} />
          </button>
        )}
      </div>

      {!query && recentEntries.length > 0 && (
        <div className="wq-math-recent-section">
          <div className="wq-math-section-label">{t.mathPanelRecentLabel}</div>
          <div className="wq-math-recent-strip">
            {recentEntries.map((entry) => (
              <button
                key={`recent-${entry.id}`}
                type="button"
                className="wq-math-tile is-compact"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handlePick(entry)}
                onMouseEnter={() => setHovered(entry)}
                title={`${getMathSymbolLabel(entry, uiLang)} · ${entry.latex}`}
              >
                <KatexSymbolGlyph preview={entry.preview} />
              </button>
            ))}
          </div>
        </div>
      )}

      {!query && (
        <div className="wq-math-tabs" role="tablist">
          {MATH_SYMBOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.id}
              className={`wq-math-tab ${activeCategory === cat.id ? "active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActiveCategory(cat.id)}
              title={getMathCategoryLabel(cat, uiLang)}
            >
              <span className="wq-math-tab-icon" aria-hidden="true">
                {cat.icon}
              </span>
              <span>{getMathCategoryLabel(cat, uiLang)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="wq-math-grid-scroll">
        {visibleSymbols.length === 0 ? (
          <div className="wq-math-empty">{t.mathPanelEmpty}</div>
        ) : (
          <div className="wq-math-grid">
            {visibleSymbols.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`wq-math-tile ${entry.category === "structures" ? "is-wide" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handlePick(entry)}
                onMouseEnter={() => setHovered(entry)}
                title={`${getMathSymbolLabel(entry, uiLang)} · ${entry.latex}`}
              >
                <KatexSymbolGlyph preview={entry.preview} />
              </button>
            ))}
          </div>
        )}
      </div>

      <footer className="wq-math-panel-footer">
        {hovered ? (
          <>
            <span className="wq-math-footer-name">
              {getMathSymbolLabel(hovered, uiLang)}
            </span>
            <code className="wq-math-footer-tex" dir="ltr">
              {hovered.latex.trim()}
            </code>
            {hovered.pkg && (
              <span className="wq-badge wq-badge-info">{hovered.pkg}</span>
            )}
          </>
        ) : (
          <span className="wq-math-footer-hint">{t.mathPanelHint}</span>
        )}
      </footer>
    </aside>
  );
};