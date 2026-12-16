import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  LATEX_ORIGINAL_MAIN_FONT,
  LATEX_ORIGINAL_MONO_FONT,
  LATEX_ORIGINAL_SANS_FONT,
} from "../../packages/transpilers/index.ts";
import {
  type AcademicFontRole,
  type FontOptionEntry,
  partitionFontCatalog,
} from "../themeClient.ts";
import { useViewportPopover } from "./useViewportPopover.ts";

export type FontScopeMode = "selection" | "document";

export interface FontPickerDropdownProps {
  value: string;
  installedFonts: readonly string[];
  arabicFonts?: readonly string[];
  role?: "all" | AcademicFontRole;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  allowInheritOption?: boolean;
  inheritLabel?: string;
  scopeSelector?: {
    hasSelection: boolean;
    scope: FontScopeMode;
    onScopeChange: (next: FontScopeMode) => void;
  };
  onChange: (fontFamily: string) => void;
  onHoverPreview?: (fontFamily: string | null) => void;
}

type CategoryFilter = "all" | "academic" | "serif" | "sans" | "mono" | "arabic";

const INITIAL_SYSTEM_RENDER_LIMIT = 80;
const SYSTEM_RENDER_STEP = 80;

function isLatexOriginalFamily(family: string): boolean {
  return (
    family === LATEX_ORIGINAL_MAIN_FONT ||
    family === LATEX_ORIGINAL_SANS_FONT ||
    family === LATEX_ORIGINAL_MONO_FONT
  );
}

function fontPreviewCss(family: string): string {
  const safe = family.replace(/["\\;{}\r\n]/g, "").trim() || LATEX_ORIGINAL_MAIN_FONT;
  if (safe === LATEX_ORIGINAL_MAIN_FONT) {
    return '"Latin Modern Roman", "LM Roman 10", Georgia, serif';
  }
  if (safe === LATEX_ORIGINAL_SANS_FONT) {
    return '"Latin Modern Sans", "LM Sans 10", system-ui, sans-serif';
  }
  if (safe === LATEX_ORIGINAL_MONO_FONT) {
    return '"Latin Modern Mono", "LM Mono 10", monospace';
  }
  return `"${safe}", Georgia, serif`;
}

export function FontPickerDropdown({
  value,
  installedFonts,
  arabicFonts = [],
  role = "all",
  ariaLabel = "Sélectionner une police",
  title,
  placeholder = "Rechercher une police…",
  disabled = false,
  compact = false,
  allowInheritOption = false,
  inheritLabel = "Hériter de la police du document",
  scopeSelector,
  onChange,
  onHoverPreview,
}: FontPickerDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [systemLimit, setSystemLimit] = useState(INITIAL_SYSTEM_RENDER_LIMIT);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const popoverPos = useViewportPopover(open, triggerRef, {
    width: 340,
    preferredHeight: 380,
  });

  const catalog = useMemo(
    () => partitionFontCatalog(installedFonts, arabicFonts, role),
    [arabicFonts, installedFonts, role],
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    const matchesQueryAndCat = (
      entry: FontOptionEntry,
      section: "pinned" | "academic" | "system",
    ): boolean => {
      if (normalizedQuery) {
        const hay = `${entry.family} ${entry.badge ?? ""} ${entry.description ?? ""}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) {
          return false;
        }
      }
      if (category === "all") return true;
      if (category === "academic") return section !== "system";
      return entry.role === category;
    };

    const pinned = catalog.pinned.filter((e) => matchesQueryAndCat(e, "pinned"));
    const academic = catalog.academic.filter((e) =>
      matchesQueryAndCat(e, "academic"),
    );
    const system = catalog.system.filter((e) => matchesQueryAndCat(e, "system"));
    return { pinned, academic, system };
  }, [catalog, category, normalizedQuery]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSystemLimit(INITIAL_SYSTEM_RENDER_LIMIT);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 10);

    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
        onHoverPreview?.(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        onHoverPreview?.(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleDocClick);
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleDocClick);
      window.removeEventListener("keydown", handleKey, true);
    };
  }, [onHoverPreview, open]);

  const handleSelect = (chosenFamily: string) => {
    onHoverPreview?.(null);
    onChange(chosenFamily);
    setOpen(false);
  };

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      if (systemLimit < filtered.system.length) {
        setSystemLimit((prev) =>
          Math.min(filtered.system.length, prev + SYSTEM_RENDER_STEP),
        );
      }
    }
  };

  const displayValue = value.trim()
    ? value
    : allowInheritOption
      ? inheritLabel
      : LATEX_ORIGINAL_MAIN_FONT;

  const showCategoryTabs = role === "all";
  const visibleSystem = filtered.system.slice(0, systemLimit);

  const renderEntryButton = (entry: FontOptionEntry) => {
    const isActive = value === entry.family;
    return (
      <button
        key={`${entry.role}:${entry.family}`}
        type="button"
        role="option"
        aria-selected={isActive}
        className={`wq-font-item ${isActive ? "active" : ""}`}
        onMouseEnter={() => onHoverPreview?.(entry.family)}
        onMouseLeave={() => onHoverPreview?.(null)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleSelect(entry.family)}
      >
        <div className="wq-font-item-main">
          <span
            className="wq-font-item-name"
            style={{ fontFamily: fontPreviewCss(entry.family) }}
          >
            {entry.family}
          </span>
          <span
            className="wq-font-item-sample"
            style={{ fontFamily: fontPreviewCss(entry.family) }}
            dir={entry.role === "arabic" ? "rtl" : "ltr"}
          >
            {entry.sampleText}
          </span>
        </div>
        {entry.badge && (
          <span
            className={`wq-font-badge ${
              entry.isLatexOriginal ? "is-original" : ""
            }`}
          >
            {entry.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className={`wq-font-picker ${compact ? "is-compact" : ""}`}
      ref={rootRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className="wq-font-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={title ?? displayValue}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className="wq-font-trigger-label"
          style={
            value.trim() ? { fontFamily: fontPreviewCss(value) } : undefined
          }
        >
          {displayValue}
        </span>
        {isLatexOriginalFamily(value) && (
          <span className="wq-font-trigger-tag">LaTeX</span>
        )}
        <span className="wq-font-trigger-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open &&
        popoverPos &&
        createPortal(
          <div
            ref={popoverRef}
            className="wq-font-popover is-portal"
            role="listbox"
            aria-label={ariaLabel}
            dir={popoverPos.dir}
            style={{
              top: popoverPos.top,
              left: popoverPos.left,
              maxHeight: popoverPos.maxHeight,
            }}
          >
          {scopeSelector && (
            <div className="wq-font-scope-bar">
              <span className="wq-font-scope-lbl">Appliquer à :</span>
              <div className="wq-font-scope-pills">
                <button
                  type="button"
                  className={`wq-font-scope-btn ${
                    scopeSelector.scope === "selection" ? "active" : ""
                  }`}
                  disabled={!scopeSelector.hasSelection}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => scopeSelector.onScopeChange("selection")}
                  title={
                    scopeSelector.hasSelection
                      ? "Appliquer uniquement au texte sélectionné (\\fontspec)"
                      : "Sélectionnez du texte dans l'éditeur"
                  }
                >
                  Sélection
                </button>
                <button
                  type="button"
                  className={`wq-font-scope-btn ${
                    scopeSelector.scope === "document" ? "active" : ""
                  }`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => scopeSelector.onScopeChange("document")}
                >
                  Document
                </button>
              </div>
            </div>
          )}

          <div className="wq-font-search-wrap">
            <input
              ref={searchInputRef}
              type="text"
              className="wq-font-search"
              placeholder={placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {showCategoryTabs && (
            <div className="wq-font-filters">
              {(
                [
                  ["all", "Toutes"],
                  ["academic", "Académiques"],
                  ["serif", "Serif"],
                  ["sans", "Sans"],
                  ["mono", "Mono"],
                  ["arabic", "Arabe"],
                ] as const
              ).map(([catId, lbl]) => (
                <button
                  key={catId}
                  type="button"
                  className={`wq-font-filter-btn ${
                    category === catId ? "active" : ""
                  }`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setCategory(catId)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          <div className="wq-font-list" onScroll={handleListScroll}>
            {allowInheritOption && (
              <button
                type="button"
                role="option"
                aria-selected={value === ""}
                className={`wq-font-item ${value === "" ? "active" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect("")}
              >
                <div className="wq-font-item-main">
                  <span className="wq-font-item-name">{inheritLabel}</span>
                </div>
                <span className="wq-font-badge">Défaut</span>
              </button>
            )}

            {filtered.pinned.length > 0 && (
              <div className="wq-font-group">
                <div className="wq-font-group-title">
                  Police originale LaTeX (Principale)
                </div>
                {filtered.pinned.map(renderEntryButton)}
              </div>
            )}

            {filtered.academic.length > 0 && (
              <div className="wq-font-group">
                <div className="wq-font-group-title">
                  Polices Académiques LaTeX
                </div>
                {filtered.academic.map(renderEntryButton)}
              </div>
            )}

            {visibleSystem.length > 0 && (
              <div className="wq-font-group">
                <div className="wq-font-group-title">
                  Polices de l&apos;ordinateur ({filtered.system.length})
                </div>
                {visibleSystem.map(renderEntryButton)}
                {systemLimit < filtered.system.length && (
                  <button
                    type="button"
                    className="wq-font-load-more"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setSystemLimit((prev) =>
                        Math.min(filtered.system.length, prev + SYSTEM_RENDER_STEP),
                      )
                    }
                  >
                    Afficher plus ({filtered.system.length - systemLimit} restantes)…
                  </button>
                )}
              </div>
            )}

            {filtered.pinned.length === 0 &&
              filtered.academic.length === 0 &&
              filtered.system.length === 0 && (
                <div className="wq-font-empty">
                  Aucune police trouvée pour « {query} ».
                </div>
              )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
