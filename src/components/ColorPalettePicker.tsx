import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  normalizeHexColor,
  type ThemePaletteConfig,
} from "../../packages/transpilers/index.ts";
import { IconRefresh } from "./UiIcons.tsx";
import { useViewportPopover } from "./useViewportPopover.ts";

export interface ColorPalettePickerProps {
  value: string | undefined;
  fallbackColor?: string;
  themePalette?: ThemePaletteConfig;
  label?: string;
  buttonText?: string;
  title?: string;
  allowReset?: boolean;
  resetLabel?: string;
  compact?: boolean;
  onChange: (hexWithHash: string | undefined) => void;
}

const RECENT_COLORS_KEY = "wathiqa.recentColors.v1";
const MAX_RECENT_COLORS = 10;

const ACADEMIC_STANDARD_COLORS: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: "#000000", name: "Noir pur (LaTeX)" },
  { hex: "#1E293B", name: "Anthracite" },
  { hex: "#0F172A", name: "Encre nuit" },
  { hex: "#1E3A5F", name: "Bleu Oxford" },
  { hex: "#0F52BA", name: "Bleu Saphir" },
  { hex: "#0369A1", name: "Bleu Céruléen" },
  { hex: "#8B2635", name: "Bordeaux Académique" },
  { hex: "#991B1B", name: "Carmin" },
  { hex: "#B45309", name: "Ocre / Ambre" },
  { hex: "#14532D", name: "Vert Forêt" },
  { hex: "#065F46", name: "Vert Émeraude" },
  { hex: "#5B21B6", name: "Violet Doctoral" },
  { hex: "#475569", name: "Ardoise" },
  { hex: "#64748B", name: "Gris moyen" },
  { hex: "#CBD5E1", name: "Gris filet" },
  { hex: "#F8FAFC", name: "Papier froid" },
  { hex: "#FFFDF7", name: "Ivoire académique" },
  { hex: "#FFFFFF", name: "Blanc pur" },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex, "#000000");
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) =>
    Math.min(255, Math.max(0, Math.round(Number.isFinite(v) ? v : 0)));
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Simule le mélange `xcolor` `<couleur>!<pct>!white` ou `!<pct>!black`.
 */
function mixHex(baseHex: string, targetHex: string, baseWeightPct: number): string {
  const a = hexToRgb(baseHex);
  const b = hexToRgb(targetHex);
  const w = Math.min(1, Math.max(0, baseWeightPct / 100));
  return rgbToHex(
    a.r * w + b.r * (1 - w),
    a.g * w + b.g * (1 - w),
    a.b * w + b.b * (1 - w),
  );
}

function loadRecentColors(): string[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === "string" && /^#[0-9A-F]{6}$/i.test(c))
      : [];
  } catch {
    return [];
  }
}

function pushRecentColor(hex: string): string[] {
  const norm = `#${normalizeHexColor(hex, "#000000")}`;
  const existing = loadRecentColors().filter((c) => c.toUpperCase() !== norm);
  const next = [norm, ...existing].slice(0, MAX_RECENT_COLORS);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignorer
  }
  return next;
}

export function ColorPalettePicker({
  value,
  fallbackColor = "#000000",
  themePalette,
  label,
  buttonText,
  title,
  allowReset = false,
  resetLabel = "Automatique / Défaut",
  compact = false,
  onChange,
}: ColorPalettePickerProps) {
  const [open, setOpen] = useState(false);
  const effectiveHex = `#${normalizeHexColor(value ?? fallbackColor, fallbackColor)}`;
  const [hexDraft, setHexDraft] = useState(effectiveHex);
  const [recentColors, setRecentColors] = useState<string[]>(() => loadRecentColors());
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverPos = useViewportPopover(open, triggerRef, {
    width: 248,
    preferredHeight: 330,
  });

  useEffect(() => {
    setHexDraft(effectiveHex);
  }, [effectiveHex]);

  useEffect(() => {
    if (!open) return;
    setRecentColors(loadRecentColors());
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const themeColumns = useMemo(() => {
    const baseColors = themePalette
      ? [
          { label: "Primaire", hex: themePalette.primary },
          { label: "Accent", hex: themePalette.accent },
          { label: "Texte", hex: themePalette.text },
          { label: "Secondaire", hex: themePalette.muted },
          { label: "Fond", hex: themePalette.surface },
          { label: "Bordure", hex: themePalette.border },
        ]
      : [
          { label: "Noir", hex: "#000000" },
          { label: "Oxford", hex: "#1E3A5F" },
          { label: "Bordeaux", hex: "#8B2635" },
          { label: "Forêt", hex: "#14532D" },
          { label: "Ardoise", hex: "#475569" },
          { label: "Papier", hex: "#F8FAFC" },
        ];

    return baseColors.map((col) => ({
      label: col.label,
      swatches: [
        `#${normalizeHexColor(col.hex, "#000000")}`,
        mixHex(col.hex, "#FFFFFF", 75),
        mixHex(col.hex, "#FFFFFF", 45),
        mixHex(col.hex, "#FFFFFF", 20),
        mixHex(col.hex, "#000000", 70),
      ],
    }));
  }, [themePalette]);

  const rgb = useMemo(() => hexToRgb(effectiveHex), [effectiveHex]);

  const commitColor = (rawHex: string, closePopover = false) => {
    const norm = `#${normalizeHexColor(rawHex, effectiveHex)}`;
    setHexDraft(norm);
    setRecentColors(pushRecentColor(norm));
    onChange(norm);
    if (closePopover) {
      setOpen(false);
    }
  };

  return (
    <div className={`wq-color-picker ${compact ? "is-compact" : ""}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`wq-color-trigger ${!value ? "is-auto" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label ?? title ?? `Couleur ${effectiveHex}`}
        title={title ?? label ?? effectiveHex}
        onClick={() => setOpen((v) => !v)}
      >
        {buttonText ? (
          <span className="wq-color-trigger-glyph">
            <span>{buttonText}</span>
            <span
              className="wq-color-trigger-bar"
              style={{ backgroundColor: value ? effectiveHex : "transparent" }}
            />
          </span>
        ) : (
          <span
            className="wq-color-swatch-chip"
            style={{ backgroundColor: effectiveHex }}
          />
        )}
        {!compact && (
          <span className="wq-color-trigger-code" dir="ltr">
            {value ? effectiveHex : "Auto"}
          </span>
        )}
      </button>

      {open &&
        popoverPos &&
        createPortal(
          <div
            ref={popoverRef}
            className="wq-color-popover is-portal"
            role="dialog"
            aria-label={label ?? "Palette de couleurs"}
            dir={popoverPos.dir}
            style={{
              top: popoverPos.top,
              left: popoverPos.left,
              maxHeight: popoverPos.maxHeight,
            }}
          >
            {allowReset && (
              <button
                type="button"
                className="wq-color-reset-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(undefined);
                  setOpen(false);
                }}
              >
                <IconRefresh size={11} />
                <span>{resetLabel}</span>
              </button>
            )}

          <div className="wq-color-section-title">Couleurs du thème &amp; nuances</div>
          <div className="wq-color-theme-grid">
            {themeColumns.map((col) => (
              <div key={col.label} className="wq-color-theme-col" title={col.label}>
                {col.swatches.map((sw, idx) => (
                  <button
                    key={`${col.label}-${idx}`}
                    type="button"
                    className={`wq-color-cell ${
                      effectiveHex === sw ? "active" : ""
                    }`}
                    style={{ backgroundColor: sw }}
                    title={`${col.label} (${sw})`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => commitColor(sw, true)}
                  />
                ))}
              </div>
            ))}
          </div>

          <div className="wq-color-section-title">Couleurs académiques</div>
          <div className="wq-color-std-grid">
            {ACADEMIC_STANDARD_COLORS.map((item) => (
              <button
                key={item.hex}
                type="button"
                className={`wq-color-cell ${
                  effectiveHex === item.hex ? "active" : ""
                }`}
                style={{ backgroundColor: item.hex }}
                title={`${item.name} (${item.hex})`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commitColor(item.hex, true)}
              />
            ))}
          </div>

          {recentColors.length > 0 && (
            <>
              <div className="wq-color-section-title">Couleurs récentes</div>
              <div className="wq-color-recent-row">
                {recentColors.map((rc) => (
                  <button
                    key={rc}
                    type="button"
                    className={`wq-color-cell ${effectiveHex === rc ? "active" : ""}`}
                    style={{ backgroundColor: rc }}
                    title={rc}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => commitColor(rc, true)}
                  />
                ))}
              </div>
            </>
          )}

          <div className="wq-color-section-title">Personnalisée (HEX / RGB)</div>
          <div className="wq-color-custom-row" dir="ltr">
            <input
              type="color"
              value={effectiveHex}
              onChange={(e) => commitColor(e.target.value, false)}
              aria-label="Sélecteur de couleur"
            />
            <input
              type="text"
              dir="ltr"
              maxLength={7}
              value={hexDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setHexDraft(raw);
                if (/^#?[0-9a-fA-F]{6}$/.test(raw.trim())) {
                  commitColor(raw, false);
                }
              }}
              aria-label="Code HEX"
            />
          </div>

          <div className="wq-color-rgb-row" dir="ltr">
            {(
              [
                ["R", rgb.r, (n: number) => rgbToHex(n, rgb.g, rgb.b)],
                ["G", rgb.g, (n: number) => rgbToHex(rgb.r, n, rgb.b)],
                ["B", rgb.b, (n: number) => rgbToHex(rgb.r, rgb.g, n)],
              ] as const
            ).map(([ch, val, makeHex]) => (
              <label key={ch} className="wq-color-rgb-field">
                <span>{ch}</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={val}
                  onChange={(e) => {
                    const num = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(num)) {
                      commitColor(makeHex(num), false);
                    }
                  }}
                />
              </label>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
