import { useMemo, useState } from "react";
import { IconClose, IconOutline } from "../components/UiIcons.tsx";
import {
  findActiveOutlineId,
  type LatexOutline,
} from "../editor/outline/latexOutline.ts";
import { UI_TRANSLATIONS, type UiLang } from "../i18n/translations.ts";

export interface LatexOutlinePanelProps {
  outline: LatexOutline;
  activeLine: number;
  uiLang: UiLang;
  onJumpToLine: (line: number) => void;
}

export function LatexOutlinePanel({
  outline,
  activeLine,
  uiLang,
  onJumpToLine,
}: LatexOutlinePanelProps) {
  const [filterText, setFilterText] = useState("");
  const t = UI_TRANSLATIONS[uiLang];
  const query = filterText.trim().toLowerCase();

  const activeHeadingId = useMemo(
    () => findActiveOutlineId(outline, activeLine),
    [outline, activeLine],
  );

  const filteredHeadings = useMemo(() => {
    if (!query) {
      return outline.headings;
    }
    return outline.headings.filter(
      (h) =>
        h.title.toLowerCase().includes(query) ||
        h.numberLabel.toLowerCase().includes(query),
    );
  }, [outline.headings, query]);

  const filteredFigures = useMemo(() => {
    if (!query) {
      return outline.figures;
    }
    return outline.figures.filter(
      (f) =>
        f.title.toLowerCase().includes(query) ||
        `${f.number}`.includes(query),
    );
  }, [outline.figures, query]);

  const filteredTables = useMemo(() => {
    if (!query) {
      return outline.tables;
    }
    return outline.tables.filter(
      (tbl) =>
        tbl.title.toLowerCase().includes(query) ||
        `${tbl.number}`.includes(query),
    );
  }, [outline.tables, query]);

  return (
    <div className="wq-outline-panel">
      <div className="wq-sidebar-header">
        <span className="wq-sidebar-title wq-theme-title-row">
          <IconOutline size={14} />
          <span>{t.outlineTitle}</span>
        </span>
        <span className="wq-outline-count">{outline.headings.length}</span>
      </div>

      <div className="wq-outline-search-wrap">
        <input
          type="search"
          className="wq-outline-search"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={t.outlineSearchPlaceholder}
          aria-label={t.outlineSearchPlaceholder}
        />
        {filterText && (
          <button
            type="button"
            className="wq-outline-search-clear"
            onClick={() => setFilterText("")}
            aria-label={t.close}
          >
            <IconClose size={12} />
          </button>
        )}
      </div>

      <div className="wq-outline-scroll">
        {filteredHeadings.length === 0 ? (
          <div className="wq-outline-empty">
            {query ? `« ${filterText.trim()} » — 0` : t.outlineEmpty}
          </div>
        ) : (
          <ul className="wq-outline-list" role="tree" aria-label={t.outlineTitle}>
            {filteredHeadings.map((item) => {
              const isActive = item.id === activeHeadingId;
              const indentLevel = Math.min(4, Math.max(0, item.level - 1));
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={isActive ? "location" : undefined}
                    className={`wq-outline-item is-level-${item.level} ${isActive ? "active" : ""} ${item.starred ? "is-starred" : ""}`}
                    style={{ paddingInlineStart: `${10 + indentLevel * 14}px` }}
                    onClick={() => onJumpToLine(item.line)}
                    title={`L${item.line} — \\${item.command}${item.starred ? "*" : ""}`}
                  >
                    {item.numberLabel && (
                      <span
                        className={`wq-outline-num ${item.isAppendix ? "is-appendix" : ""}`}
                      >
                        {item.numberLabel}
                      </span>
                    )}
                    <span className="wq-outline-text" dir="auto">
                      {item.title}
                    </span>
                    <span className="wq-outline-line" dir="ltr">
                      L{item.line}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {filteredFigures.length > 0 && (
          <div className="wq-outline-section">
            <div className="wq-outline-section-title">
              <span>{t.outlineFigures}</span>
              <span className="wq-outline-count">{filteredFigures.length}</span>
            </div>
            <ul className="wq-outline-list">
              {filteredFigures.map((fig) => (
                <li key={fig.id}>
                  <button
                    type="button"
                    className="wq-outline-item wq-outline-float"
                    onClick={() => onJumpToLine(fig.line)}
                    title={`L${fig.line}`}
                  >
                    <span className="wq-outline-num">
                      {t.outlineFigurePrefix} {fig.number}
                    </span>
                    <span className="wq-outline-text" dir="auto">
                      {fig.title}
                    </span>
                    <span className="wq-outline-line">L{fig.line}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {filteredTables.length > 0 && (
          <div className="wq-outline-section">
            <div className="wq-outline-section-title">
              <span>{t.outlineTables}</span>
              <span className="wq-outline-count">{filteredTables.length}</span>
            </div>
            <ul className="wq-outline-list">
              {filteredTables.map((tbl) => (
                <li key={tbl.id}>
                  <button
                    type="button"
                    className="wq-outline-item wq-outline-float"
                    onClick={() => onJumpToLine(tbl.line)}
                    title={`L${tbl.line}`}
                  >
                    <span className="wq-outline-num">
                      {t.outlineTablePrefix} {tbl.number}
                    </span>
                    <span className="wq-outline-text" dir="auto">
                      {tbl.title}
                    </span>
                    <span className="wq-outline-line">L{tbl.line}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
