import type React from "react";
import { useState } from "react";
import {
  copyHeadingDecorationsToToc,
  defaultTocHeaderDecoration,
  defaultTocLevelDecoration,
  isActiveTocHeaderDecoration,
  isActiveTocLevelDecoration,
  normalizeHexColor,
  TOC_HEADER_STARTERS,
  TOC_LEVEL_STARTERS,
  tocHeaderDecorationToTikzFigure,
  tocLevelDecorationToTikzFigure,
  type HeadingAlign,
  type HeadingBoxStyle,
  type HeadingLevelId,
  type HeadingLineStyle,
  type TocBadgeShape,
  type TocFontSizeToken,
  type TocHeaderDecorationSpec,
  type TocLeaderStyle,
  type TocLevelDecorationSpec,
  type TocTargetId,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconCopy,
  IconRefresh,
  IconTikz,
} from "../components/UiIcons.tsx";
import type { UiLang } from "../i18n/index.ts";

export interface TocDecorationBuilderProps {
  config: WathiqaThemeConfig;
  uiLang: UiLang;
  supportsChapters: boolean;
  onUpdateConfig: (
    updater: (prev: WathiqaThemeConfig) => WathiqaThemeConfig,
  ) => void;
  onEnableChapters?: () => void;
  onOpenTikzForToc?: (
    target: TocTargetId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
}

const TOC_TABS: ReadonlyArray<{
  id: TocTargetId;
  fr: string;
  en: string;
  ar: string;
  sampleNum: string;
  sampleTitleFr: string;
  sampleTitleEn: string;
  sampleTitleAr: string;
  samplePage: string;
}> = [
  {
    id: "header",
    fr: "En-tête",
    en: "Header",
    ar: "العنوان",
    sampleNum: "",
    sampleTitleFr: "Table des matières",
    sampleTitleEn: "Contents",
    sampleTitleAr: "فهرس المحتويات",
    samplePage: "",
  },
  {
    id: "part",
    fr: "Partie",
    en: "Part",
    ar: "الجزء",
    sampleNum: "I",
    sampleTitleFr: "Cadre théorique",
    sampleTitleEn: "Theoretical Framework",
    sampleTitleAr: "الإطار النظري",
    samplePage: "3",
  },
  {
    id: "chapter",
    fr: "Chapitre",
    en: "Chapter",
    ar: "الفصل",
    sampleNum: "1",
    sampleTitleFr: "Analyse du marché",
    sampleTitleEn: "Market Analysis",
    sampleTitleAr: "تحليل السوق",
    samplePage: "7",
  },
  {
    id: "section",
    fr: "Section",
    en: "Section",
    ar: "قسم",
    sampleNum: "1.1",
    sampleTitleFr: "Méthodologie retenue",
    sampleTitleEn: "Selected Methodology",
    sampleTitleAr: "المنهجية المعتمدة",
    samplePage: "12",
  },
  {
    id: "subsection",
    fr: "Sous-sec.",
    en: "Subsec.",
    ar: "فرع",
    sampleNum: "1.1.2",
    sampleTitleFr: "Hypothèses de travail",
    sampleTitleEn: "Working Hypotheses",
    sampleTitleAr: "فرضيات البحث",
    samplePage: "15",
  },
  {
    id: "subsubsection",
    fr: "Sous-sous.",
    en: "Sub-sub.",
    ar: "فرع ٢",
    sampleNum: "1.1.2.1",
    sampleTitleFr: "Protocole de test",
    sampleTitleEn: "Test Protocol",
    sampleTitleAr: "بروتوكول الاختبار",
    samplePage: "18",
  },
  {
    id: "paragraph",
    fr: "Paragr.",
    en: "Paragr.",
    ar: "فقرة",
    sampleNum: "1.1.2.1.1",
    sampleTitleFr: "Point de détail",
    sampleTitleEn: "Detail Point",
    sampleTitleAr: "نقطة تفصيلية",
    samplePage: "19",
  },
  {
    id: "subparagraph",
    fr: "Sous-par.",
    en: "Subpar.",
    ar: "فقرة ٢",
    sampleNum: "1.1.2.1.1.1",
    sampleTitleFr: "Remarque finale",
    sampleTitleEn: "Closing Remark",
    sampleTitleAr: "ملاحظة ختامية",
    samplePage: "20",
  },
];

const HEADER_BOX_STYLES: ReadonlyArray<{
  id: HeadingBoxStyle;
  fr: string;
  en: string;
  ar: string;
}> = [
  { id: "none", fr: "Aucun", en: "None", ar: "بدون" },
  { id: "soft-band", fr: "Bandeau", en: "Soft Band", ar: "شريط ناعم" },
  { id: "solid-banner", fr: "Bannière", en: "Banner", ar: "لافتة" },
  { id: "gradient", fr: "Dégradé", en: "Gradient", ar: "متدرج" },
  { id: "framed", fr: "Encadré", en: "Framed", ar: "إطار" },
  { id: "tab", fr: "Onglet", en: "Tab", ar: "بطاقة" },
];

const HEADER_LINE_STYLES: ReadonlyArray<{
  id: HeadingLineStyle;
  fr: string;
  en: string;
  ar: string;
}> = [
  { id: "none", fr: "Aucune", en: "None", ar: "بدون" },
  { id: "underline", fr: "Filet", en: "Rule", ar: "خط سفلي" },
  { id: "double-rule", fr: "Double", en: "Double", ar: "خط مزدوج" },
  { id: "left-bar", fr: "Barre G.", en: "Left Bar", ar: "شريط جانبي" },
  { id: "accent-line", fr: "Accent", en: "Accent", ar: "خط بارز" },
];

const BADGE_SHAPES: ReadonlyArray<{
  id: TocBadgeShape;
  fr: string;
  en: string;
  ar: string;
}> = [
  { id: "none", fr: "Aucun", en: "None", ar: "بدون" },
  { id: "circle", fr: "Cercle", en: "Circle", ar: "دائرة" },
  { id: "square", fr: "Carré", en: "Square", ar: "مربع" },
  { id: "rounded", fr: "Arrondi", en: "Rounded", ar: "دائري" },
  { id: "pill", fr: "Pilule", en: "Pill", ar: "كبسولة" },
  { id: "hexagon", fr: "Hexagone", en: "Hexagon", ar: "سداسي" },
  { id: "ribbon", fr: "Ruban", en: "Ribbon", ar: "شريط" },
];

const LEADER_STYLES: ReadonlyArray<{
  id: TocLeaderStyle;
  fr: string;
  en: string;
  ar: string;
}> = [
  { id: "dots", fr: "Points ···", en: "Dots ···", ar: "نقاط ···" },
  { id: "line", fr: "Ligne ───", en: "Line ───", ar: "خط ───" },
  { id: "dashed", fr: "Tirets - -", en: "Dashed - -", ar: "متقطع - -" },
  { id: "none", fr: "Aucun", en: "None", ar: "بدون" },
];

const FONT_FAMILY_OPTIONS: ReadonlyArray<{
  id: string;
  fr: string;
  en: string;
  ar: string;
}> = [
  {
    id: "latex-original",
    fr: "Police LaTeX d'origine",
    en: "Original LaTeX font",
    ar: "خط LaTeX الأصلي",
  },
  { id: "serif", fr: "Serif (Roman)", en: "Serif (Roman)", ar: "سيريف" },
  { id: "sans", fr: "Sans-serif", en: "Sans-serif", ar: "سان سيريف" },
  { id: "mono", fr: "Monospace", en: "Monospace", ar: "أحادي العرض" },
];

const FONT_SIZE_OPTIONS: ReadonlyArray<{
  id: TocFontSizeToken;
  label: string;
}> = [
  { id: "large", label: "Grand (\\large)" },
  { id: "normalsize", label: "Normal (\\normalsize)" },
  { id: "small", label: "Petit (\\small)" },
  { id: "footnotesize", label: "Note (\\footnotesize)" },
  { id: "scriptsize", label: "Très petit (\\scriptsize)" },
];

function pickLang(uiLang: UiLang, fr: string, en: string, ar: string): string {
  return uiLang === "ar" ? ar : uiLang === "en" ? en : fr;
}

function hexOrFallback(raw: string | undefined, fb: string): string {
  return `#${normalizeHexColor(raw ?? fb, fb)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex, "1E3A8A");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const TocDecorationBuilder: React.FC<TocDecorationBuilderProps> = ({
  config,
  uiLang,
  supportsChapters,
  onUpdateConfig,
  onEnableChapters,
  onOpenTikzForToc,
}) => {
  const [activeTarget, setActiveTarget] = useState<TocTargetId>("header");
  const [syncFeedback, setSyncFeedback] = useState(false);

  const toc = config.toc ?? {};
  const primaryHex = hexOrFallback(toc.primaryColor ?? config.palette.primary, "1E3A8A");
  const accentPaletteHex = hexOrFallback(toc.accentColor ?? config.palette.accent, "2563EB");

  const isHeaderTab = activeTarget === "header";
  const activeLevel: HeadingLevelId = isHeaderTab ? "section" : activeTarget;

  const existingHeaderSpec = toc.headerDecoration;
  const fallbackHeaderSpec = defaultTocHeaderDecoration(config.palette);
  const effectiveHeaderSpec: TocHeaderDecorationSpec =
    existingHeaderSpec ?? fallbackHeaderSpec;
  const isHeaderCustomActive = isActiveTocHeaderDecoration(existingHeaderSpec);
  const hasCustomTikzHeader = Boolean(toc.customTikzHeader?.nodes.length);

  const existingLevelSpec = !isHeaderTab ? toc.levels?.[activeLevel] : undefined;
  const fallbackLevelSpec = defaultTocLevelDecoration(
    activeLevel,
    config.palette,
    config.documentKind,
  );
  const effectiveLevelSpec: TocLevelDecorationSpec =
    existingLevelSpec ?? fallbackLevelSpec;
  const isLevelCustomActive = isActiveTocLevelDecoration(existingLevelSpec);
  const hasCustomTikzLevel = Boolean(
    !isHeaderTab && toc.customTikzLevels?.[activeLevel]?.nodes.length,
  );

  const activeCustomTikz = isHeaderTab
    ? hasCustomTikzHeader
    : hasCustomTikzLevel;

  const commitHeaderSpec = (nextSpec: TocHeaderDecorationSpec | null) => {
    onUpdateConfig((prev) => {
      const nextToc = { ...(prev.toc ?? {}), enabled: true };
      if (!nextSpec || !nextSpec.enabled) {
        delete nextToc.headerDecoration;
      } else {
        nextToc.headerDecoration = nextSpec;
      }
      return { ...prev, toc: nextToc };
    });
  };

  const patchHeaderSpec = (patch: Partial<TocHeaderDecorationSpec>) => {
    const wasDark =
      effectiveHeaderSpec.boxStyle === "solid-banner" ||
      effectiveHeaderSpec.boxStyle === "gradient";
    const merged: TocHeaderDecorationSpec = {
      ...effectiveHeaderSpec,
      ...patch,
      enabled: patch.enabled !== undefined ? patch.enabled : true,
    };
    const nextIsDark =
      merged.boxStyle === "solid-banner" || merged.boxStyle === "gradient";
    if (patch.boxStyle !== undefined && nextIsDark !== wasDark) {
      if (
        !effectiveHeaderSpec.textColor ||
        effectiveHeaderSpec.textColor.toUpperCase() === "#FFFFFF" ||
        effectiveHeaderSpec.textColor.toUpperCase() === primaryHex.toUpperCase()
      ) {
        merged.textColor = nextIsDark ? "#FFFFFF" : primaryHex;
      }
    }
    commitHeaderSpec(merged.enabled ? merged : null);
  };

  const commitLevelSpec = (
    level: HeadingLevelId,
    nextSpec: TocLevelDecorationSpec | null,
  ) => {
    onUpdateConfig((prev) => {
      const nextToc = { ...(prev.toc ?? {}), enabled: true };
      const nextLevels = { ...(nextToc.levels ?? {}) };
      if (!nextSpec || !nextSpec.enabled) {
        delete nextLevels[level];
      } else {
        nextLevels[level] = nextSpec;
      }
      if (Object.keys(nextLevels).length > 0) {
        nextToc.levels = nextLevels;
      } else {
        delete nextToc.levels;
      }
      return { ...prev, toc: nextToc };
    });
  };

  const patchLevelSpec = (patch: Partial<TocLevelDecorationSpec>) => {
    const merged: TocLevelDecorationSpec = {
      ...effectiveLevelSpec,
      ...patch,
      enabled: patch.enabled !== undefined ? patch.enabled : true,
    };
    commitLevelSpec(activeLevel, merged.enabled ? merged : null);
  };

  const handleClearCustomTikz = () => {
    onUpdateConfig((prev) => {
      const nextToc = { ...(prev.toc ?? {}) };
      if (isHeaderTab) {
        delete nextToc.customTikzHeader;
      } else if (nextToc.customTikzLevels?.[activeLevel]) {
        const nextMap = { ...nextToc.customTikzLevels };
        delete nextMap[activeLevel];
        if (Object.keys(nextMap).length > 0) {
          nextToc.customTikzLevels = nextMap;
        } else {
          delete nextToc.customTikzLevels;
        }
      }
      return { ...prev, toc: nextToc };
    });
  };

  const handleCopyFromHeadings = () => {
    onUpdateConfig((prev) => ({
      ...prev,
      toc: copyHeadingDecorationsToToc(prev),
    }));
    setSyncFeedback(true);
    window.setTimeout(() => setSyncFeedback(false), 2200);
  };

  const tabMeta =
    TOC_TABS.find((tab) => tab.id === activeTarget) ?? TOC_TABS[0]!;

  // --- Aperçu live ---
  const renderLivePreview = () => {
    if (isHeaderTab) {
      const hAccent = hexOrFallback(effectiveHeaderSpec.accentColor, primaryHex);
      const hSec = hexOrFallback(effectiveHeaderSpec.secondaryColor, accentPaletteHex);
      const isDark =
        effectiveHeaderSpec.boxStyle === "solid-banner" ||
        effectiveHeaderSpec.boxStyle === "gradient";
      const hText = hexOrFallback(
        effectiveHeaderSpec.textColor,
        isDark ? "#FFFFFF" : hAccent,
      );
      const radiusPx = Math.round((effectiveHeaderSpec.cornerRadiusMm ?? 2.5) * 3);
      const titleText =
        toc.title?.trim() ||
        pickLang(
          uiLang,
          tabMeta.sampleTitleFr,
          tabMeta.sampleTitleEn,
          tabMeta.sampleTitleAr,
        );

      const boxStyleCss: React.CSSProperties = {
        textAlign: effectiveHeaderSpec.align ?? "left",
        borderRadius: `${radiusPx}px`,
        padding: effectiveHeaderSpec.boxStyle === "none" ? "4px 2px" : "7px 10px",
        position: "relative",
        color: hText,
        fontWeight: 700,
        fontSize: "13px",
        fontFamily:
          effectiveHeaderSpec.fontFamily === "sans"
            ? "var(--font-ui)"
            : effectiveHeaderSpec.fontFamily === "mono"
              ? "var(--font-mono)"
              : "Georgia, 'Times New Roman', serif",
      };

      if (isHeaderCustomActive) {
        if (effectiveHeaderSpec.boxStyle === "solid-banner") {
          boxStyleCss.background = hAccent;
        } else if (effectiveHeaderSpec.boxStyle === "gradient") {
          boxStyleCss.background = `linear-gradient(90deg, ${hAccent}, ${hSec})`;
        } else if (effectiveHeaderSpec.boxStyle === "soft-band") {
          boxStyleCss.background = hexToRgba(hAccent, 0.1);
          boxStyleCss.border = `1px solid ${hexToRgba(hAccent, 0.28)}`;
        } else if (effectiveHeaderSpec.boxStyle === "framed") {
          boxStyleCss.background = hexToRgba(hAccent, 0.04);
          boxStyleCss.border = `1.5px solid ${hAccent}`;
        } else if (effectiveHeaderSpec.boxStyle === "tab") {
          boxStyleCss.background = hexToRgba(hAccent, 0.07);
          boxStyleCss.border = `1px solid ${hexToRgba(hAccent, 0.32)}`;
          boxStyleCss.borderTop = `3px solid ${hAccent}`;
        }
        if (effectiveHeaderSpec.dropShadow && effectiveHeaderSpec.boxStyle !== "none") {
          boxStyleCss.boxShadow = "0 3px 8px rgba(15, 23, 42, 0.18)";
        }
        if (effectiveHeaderSpec.lineStyle === "underline") {
          boxStyleCss.borderBottom = `2px solid ${hSec}`;
        } else if (effectiveHeaderSpec.lineStyle === "double-rule") {
          boxStyleCss.borderBottom = `3px double ${hSec}`;
        } else if (effectiveHeaderSpec.lineStyle === "left-bar") {
          boxStyleCss.borderInlineStart = `3.5px solid ${hSec}`;
          boxStyleCss.paddingInlineStart = "10px";
        } else if (effectiveHeaderSpec.lineStyle === "accent-line") {
          boxStyleCss.borderBottom = `1px solid ${hexToRgba(hSec, 0.35)}`;
        }
      }

      return (
        <div className="wq-toc-builder-preview">
          <div style={boxStyleCss}>
            <span>{titleText}</span>
            {isHeaderCustomActive &&
              effectiveHeaderSpec.lineStyle === "accent-line" && (
                <span
                  className="wq-hdeco-pv-accent-line"
                  style={{ background: hAccent }}
                />
              )}
          </div>
        </div>
      );
    }

    const lAccent = hexOrFallback(effectiveLevelSpec.accentColor, primaryHex);
    const lSec = hexOrFallback(effectiveLevelSpec.secondaryColor, accentPaletteHex);
    const lText = hexOrFallback(effectiveLevelSpec.textColor, config.palette.text);
    const lNumFg = hexOrFallback(effectiveLevelSpec.numTextColor, "#FFFFFF");

    const badgeCss = (shape: TocBadgeShape): React.CSSProperties => {
      if (shape === "none") {
        return {
          color: lAccent,
          fontWeight: effectiveLevelSpec.bold ? 700 : 600,
        };
      }
      const base: React.CSSProperties = {
        background: lAccent,
        color: lNumFg,
        padding: shape === "pill" ? "1px 7px" : "1px 5px",
        minWidth: "18px",
        height: "18px",
        borderRadius:
          shape === "circle"
            ? "999px"
            : shape === "pill"
              ? "999px"
              : shape === "square"
                ? "0px"
                : "3px",
      };
      if (shape === "hexagon") {
        base.clipPath =
          "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)";
        base.padding = "1px 7px";
      } else if (shape === "ribbon") {
        base.clipPath =
          "polygon(0% 0%, 84% 0%, 100% 50%, 84% 100%, 0% 100%)";
        base.padding = "1px 9px 1px 5px";
      }
      return base;
    };

    const leaderBorder =
      effectiveLevelSpec.leaderStyle === "line"
        ? `1px solid ${hexToRgba(lSec, 0.55)}`
        : effectiveLevelSpec.leaderStyle === "dashed"
          ? `1px dashed ${hexToRgba(lSec, 0.65)}`
          : effectiveLevelSpec.leaderStyle === "dots"
            ? `1.5px dotted ${hexToRgba(lSec, 0.65)}`
            : "none";

    const rowIndentPx = Math.min(48, Math.round((effectiveLevelSpec.indentEm ?? 0) * 4));

    return (
      <div className="wq-toc-builder-preview">
        <div
          className="wq-toc-mini-pv-row"
          style={{
            paddingInlineStart: `${rowIndentPx}px`,
            fontFamily:
              effectiveLevelSpec.fontFamily === "sans"
                ? "var(--font-ui)"
                : effectiveLevelSpec.fontFamily === "mono"
                  ? "var(--font-mono)"
                  : "Georgia, 'Times New Roman', serif",
            fontWeight: effectiveLevelSpec.bold ? 700 : 400,
            fontStyle: effectiveLevelSpec.italic ? "italic" : "normal",
            color: lText,
          }}
        >
          <span
            className="wq-toc-mini-pv-badge"
            style={badgeCss(effectiveLevelSpec.badgeShape)}
          >
            {tabMeta.sampleNum}
          </span>
          <span className="wq-toc-mini-pv-label">
            {pickLang(
              uiLang,
              tabMeta.sampleTitleFr,
              tabMeta.sampleTitleEn,
              tabMeta.sampleTitleAr,
            )}
          </span>
          <span
            className="wq-toc-mini-pv-leader"
            style={{ borderBottom: leaderBorder }}
          />
          <span
            className="wq-toc-mini-pv-page"
            style={badgeCss(effectiveLevelSpec.pageBadgeShape)}
          >
            {tabMeta.samplePage}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="wq-hdeco-builder wq-toc-builder">
      {/* Barre d'actions globales : Synchroniser titres + Listes dérivées */}
      <div className="wq-toc-builder-toolbar">
        <button
          type="button"
          className="wq-btn-inline wq-toc-copy-headings-btn"
          onClick={handleCopyFromHeadings}
          title={pickLang(
            uiLang,
            "Copier les couleurs, badges et polices des titres (part → subparagraph) vers la Table des matières",
            "Copy heading colors, badges and fonts (part → subparagraph) to the Table of Contents",
            "نسخ ألوان وشارات وخطوط العناوين إلى فهرس المحتويات",
          )}
        >
          <IconCopy size={12} />
          <span>
            {syncFeedback
              ? pickLang(
                  uiLang,
                  "Style des titres copié !",
                  "Heading styles copied!",
                  "تم نسخ نمط العناوين!",
                )
              : pickLang(
                  uiLang,
                  "Copier le style des titres",
                  "Copy heading styles",
                  "نسخ نمط العناوين",
                )}
          </span>
        </button>

        <div className="wq-toc-derived-checks">
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={Boolean(toc.applyToListOfFigures)}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  toc: {
                    ...(prev.toc ?? {}),
                    enabled: true,
                    applyToListOfFigures: e.target.checked,
                  },
                }))
              }
            />
            <span>
              {pickLang(
                uiLang,
                "Liste des figures",
                "List of Figures",
                "قائمة الأشكال",
              )}
            </span>
          </label>
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={Boolean(toc.applyToListOfTables)}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  toc: {
                    ...(prev.toc ?? {}),
                    enabled: true,
                    applyToListOfTables: e.target.checked,
                  },
                }))
              }
            />
            <span>
              {pickLang(
                uiLang,
                "Liste des tableaux",
                "List of Tables",
                "قائمة الجداول",
              )}
            </span>
          </label>
        </div>
      </div>

      {/* 1. Onglets En-tête + 7 niveaux (part -> subparagraph) */}
      <div
        className="wq-hdeco-levels wq-toc-levels-tabs"
        role="tablist"
        aria-label={pickLang(
          uiLang,
          "Élément de la Table des matières à personnaliser",
          "Table of Contents item to customize",
          "عنصر فهرس المحتويات للتخصيص",
        )}
      >
        {TOC_TABS.map((tab) => {
          const active = activeTarget === tab.id;
          const hasDeco =
            tab.id === "header"
              ? isActiveTocHeaderDecoration(toc.headerDecoration) ||
                Boolean(toc.customTikzHeader?.nodes.length)
              : isActiveTocLevelDecoration(toc.levels?.[tab.id]) ||
                Boolean(toc.customTikzLevels?.[tab.id]?.nodes.length);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`wq-hdeco-level-tab ${active ? "active" : ""}`}
              onClick={() => setActiveTarget(tab.id)}
            >
              <span>{pickLang(uiLang, tab.fr, tab.en, tab.ar)}</span>
              {hasDeco && <span className="wq-hdeco-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {/* 2. Alerte Chapitres si document = article */}
      {activeTarget === "chapter" && !supportsChapters && (
        <div className="wq-hdeco-chapter-banner">
          <span>
            {pickLang(
              uiLang,
              "Ce document est un Article (sans \\chapter).",
              "Current document is an Article (no \\chapter).",
              "المستند الحالي مقال (لا يدعم الفصول).",
            )}
          </span>
          {onEnableChapters && (
            <button
              type="button"
              className="wq-btn wq-btn-primary wq-hdeco-chapter-btn"
              onClick={onEnableChapters}
            >
              {pickLang(
                uiLang,
                "Activer les chapitres (Rapport)",
                "Enable chapters (Report)",
                "تفعيل الفصول (تقرير)",
              )}
            </button>
          )}
        </div>
      )}

      {/* 3. Bannière si un dessin TikZ libre surcharge cet élément */}
      {activeCustomTikz && (
        <div className="wq-hdeco-tikz-override">
          <span>
            {pickLang(
              uiLang,
              "Un dessin TikZ libre est actif sur cet élément TDM.",
              "A custom freehand TikZ design is active on this TOC item.",
              "يوجد تصميم TikZ حر نشط لهذا العنصر في الفهرس.",
            )}
          </span>
          <div className="wq-hdeco-tikz-override-actions">
            {onOpenTikzForToc && (
              <button
                type="button"
                className="wq-btn-inline"
                onClick={() => {
                  const fig = isHeaderTab
                    ? toc.customTikzHeader!
                    : toc.customTikzLevels![activeLevel]!;
                  onOpenTikzForToc(activeTarget, fig);
                }}
              >
                {pickLang(uiLang, "Modifier en TikZ", "Edit in TikZ", "تعديل")}
              </button>
            )}
            <button
              type="button"
              className="wq-btn-inline"
              onClick={handleClearCustomTikz}
            >
              {pickLang(uiLang, "Retirer", "Remove", "إزالة")}
            </button>
          </div>
        </div>
      )}

      {/* 4. Aperçu live de l'onglet actif */}
      {renderLivePreview()}

      {/* 5. Panneau de personnalisation : En-tête vs Niveau (part -> subparagraph) */}
      {isHeaderTab ? (
        <>
          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "Départs rapides en-tête",
                "Quick header starters",
                "قوالب سريعة للعنوان",
              )}
            </span>
            <div className="wq-hdeco-starters-grid">
              {TOC_HEADER_STARTERS.map((st) => {
                const isMatch =
                  isHeaderCustomActive &&
                  effectiveHeaderSpec.boxStyle === st.spec.boxStyle &&
                  effectiveHeaderSpec.lineStyle === st.spec.lineStyle;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`wq-hdeco-chip ${isMatch ? "active" : ""}`}
                    onClick={() => {
                      const isDark =
                        st.spec.boxStyle === "solid-banner" ||
                        st.spec.boxStyle === "gradient";
                      commitHeaderSpec({
                        ...st.spec,
                        enabled: true,
                        accentColor: existingHeaderSpec?.accentColor ?? primaryHex,
                        secondaryColor:
                          existingHeaderSpec?.secondaryColor ?? accentPaletteHex,
                        textColor: isDark ? "#FFFFFF" : primaryHex,
                      });
                    }}
                  >
                    {pickLang(uiLang, st.labelFr, st.labelEn, st.labelAr)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "1. Conteneur de l'en-tête",
                "1. Header container",
                "١. حاوية العنوان",
              )}
            </span>
            <div className="wq-hdeco-bricks-grid">
              {HEADER_BOX_STYLES.map((item) => {
                const active = isHeaderCustomActive
                  ? effectiveHeaderSpec.boxStyle === item.id
                  : item.id === "none";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wq-hdeco-brick ${active ? "active" : ""}`}
                    onClick={() => patchHeaderSpec({ boxStyle: item.id })}
                  >
                    {pickLang(uiLang, item.fr, item.en, item.ar)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "2. Filet & ligne d'accent",
                "2. Rule & accent line",
                "٢. الخط والفاصل",
              )}
            </span>
            <div className="wq-hdeco-bricks-grid">
              {HEADER_LINE_STYLES.map((item) => {
                const active = isHeaderCustomActive
                  ? effectiveHeaderSpec.lineStyle === item.id
                  : item.id === "none";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wq-hdeco-brick ${active ? "active" : ""}`}
                    onClick={() => patchHeaderSpec({ lineStyle: item.id })}
                  >
                    {pickLang(uiLang, item.fr, item.en, item.ar)}
                  </button>
                );
              })}
            </div>
          </div>

          {isHeaderCustomActive && (
            <div className="wq-hdeco-options-panel">
              <div className="wq-hdeco-colors-row">
                <label className="wq-hdeco-color-field">
                  <span>{pickLang(uiLang, "Principale", "Primary", "رئيسي")}</span>
                  <input
                    type="color"
                    value={hexOrFallback(effectiveHeaderSpec.accentColor, primaryHex)}
                    onChange={(e) => patchHeaderSpec({ accentColor: e.target.value })}
                  />
                </label>
                <label className="wq-hdeco-color-field">
                  <span>{pickLang(uiLang, "Secondaire", "Secondary", "ثانوي")}</span>
                  <input
                    type="color"
                    value={hexOrFallback(
                      effectiveHeaderSpec.secondaryColor,
                      accentPaletteHex,
                    )}
                    onChange={(e) =>
                      patchHeaderSpec({ secondaryColor: e.target.value })
                    }
                  />
                </label>
                <label className="wq-hdeco-color-field">
                  <span>{pickLang(uiLang, "Texte", "Text", "النص")}</span>
                  <input
                    type="color"
                    value={hexOrFallback(
                      effectiveHeaderSpec.textColor,
                      effectiveHeaderSpec.boxStyle === "solid-banner" ||
                        effectiveHeaderSpec.boxStyle === "gradient"
                        ? "#FFFFFF"
                        : primaryHex,
                    )}
                    onChange={(e) => patchHeaderSpec({ textColor: e.target.value })}
                  />
                </label>
              </div>

              <div className="wq-hdeco-fine-row">
                <div className="wq-hdeco-align-group">
                  {(["left", "center", "right"] as HeadingAlign[]).map((al) => (
                    <button
                      key={al}
                      type="button"
                      aria-pressed={(effectiveHeaderSpec.align ?? "left") === al}
                      aria-label={al}
                      className={`wq-hdeco-mini-pill ${(effectiveHeaderSpec.align ?? "left") === al ? "active" : ""}`}
                      onClick={() => patchHeaderSpec({ align: al })}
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
                </div>

                <label className="wq-hdeco-range-field">
                  <span>
                    {pickLang(uiLang, "Arrondi", "Radius", "استدارة")}{" "}
                    {effectiveHeaderSpec.cornerRadiusMm ?? 2.5}mm
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={6}
                    step={0.5}
                    value={effectiveHeaderSpec.cornerRadiusMm ?? 2.5}
                    onChange={(e) =>
                      patchHeaderSpec({ cornerRadiusMm: Number(e.target.value) })
                    }
                  />
                </label>
              </div>

              <div className="wq-hdeco-fine-row">
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(effectiveHeaderSpec.dropShadow)}
                    onChange={(e) =>
                      patchHeaderSpec({ dropShadow: e.target.checked })
                    }
                  />
                  <span>{pickLang(uiLang, "Ombre", "Shadow", "ظل")}</span>
                </label>

                <select
                  className="wq-ribbon-select"
                  value={effectiveHeaderSpec.fontFamily ?? "latex-original"}
                  onChange={(e) =>
                    patchHeaderSpec({ fontFamily: e.target.value })
                  }
                  aria-label={pickLang(uiLang, "Police", "Font", "الخط")}
                >
                  {FONT_FAMILY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {pickLang(uiLang, opt.fr, opt.en, opt.ar)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "Départs rapides pour ce niveau",
                "Quick level starters",
                "قوالب سريعة للمستوى",
              )}
            </span>
            <div className="wq-hdeco-starters-grid">
              {TOC_LEVEL_STARTERS.map((st) => {
                const isMatch =
                  isLevelCustomActive &&
                  effectiveLevelSpec.badgeShape === st.spec.badgeShape &&
                  effectiveLevelSpec.pageBadgeShape === st.spec.pageBadgeShape &&
                  effectiveLevelSpec.leaderStyle === st.spec.leaderStyle;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`wq-hdeco-chip ${isMatch ? "active" : ""}`}
                    onClick={() =>
                      patchLevelSpec({
                        ...st.spec,
                        enabled: true,
                      })
                    }
                  >
                    {pickLang(uiLang, st.labelFr, st.labelEn, st.labelAr)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "1. Badge de numéro ({NUM})",
                "1. Number badge ({NUM})",
                "١. شارة الرقم ({NUM})",
              )}
            </span>
            <div className="wq-hdeco-bricks-grid">
              {BADGE_SHAPES.map((item) => {
                const active = isLevelCustomActive
                  ? effectiveLevelSpec.badgeShape === item.id
                  : item.id === "none";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wq-hdeco-brick ${active ? "active" : ""}`}
                    onClick={() => patchLevelSpec({ badgeShape: item.id })}
                  >
                    {pickLang(uiLang, item.fr, item.en, item.ar)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "2. Badge de page ({PAGE})",
                "2. Page badge ({PAGE})",
                "٢. شارة الصفحة ({PAGE})",
              )}
            </span>
            <div className="wq-hdeco-bricks-grid">
              {BADGE_SHAPES.map((item) => {
                const active = isLevelCustomActive
                  ? effectiveLevelSpec.pageBadgeShape === item.id
                  : item.id === "none";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wq-hdeco-brick ${active ? "active" : ""}`}
                    onClick={() => patchLevelSpec({ pageBadgeShape: item.id })}
                  >
                    {pickLang(uiLang, item.fr, item.en, item.ar)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-section">
            <span className="wq-hdeco-label">
              {pickLang(
                uiLang,
                "3. Points de conduite",
                "3. Leader filler",
                "٣. خط الربط",
              )}
            </span>
            <div className="wq-hdeco-bricks-grid">
              {LEADER_STYLES.map((item) => {
                const active = isLevelCustomActive
                  ? effectiveLevelSpec.leaderStyle === item.id
                  : item.id === "dots";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wq-hdeco-brick ${active ? "active" : ""}`}
                    onClick={() => patchLevelSpec({ leaderStyle: item.id })}
                  >
                    {pickLang(uiLang, item.fr, item.en, item.ar)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wq-hdeco-options-panel">
            <div className="wq-hdeco-colors-row">
              <label className="wq-hdeco-color-field">
                <span>{pickLang(uiLang, "Badge", "Badge", "الشارة")}</span>
                <input
                  type="color"
                  value={hexOrFallback(effectiveLevelSpec.accentColor, primaryHex)}
                  onChange={(e) => patchLevelSpec({ accentColor: e.target.value })}
                />
              </label>
              <label className="wq-hdeco-color-field">
                <span>{pickLang(uiLang, "Points", "Leader", "الخط")}</span>
                <input
                  type="color"
                  value={hexOrFallback(
                    effectiveLevelSpec.secondaryColor,
                    accentPaletteHex,
                  )}
                  onChange={(e) =>
                    patchLevelSpec({ secondaryColor: e.target.value })
                  }
                />
              </label>
              <label className="wq-hdeco-color-field">
                <span>{pickLang(uiLang, "Texte", "Text", "النص")}</span>
                <input
                  type="color"
                  value={hexOrFallback(
                    effectiveLevelSpec.textColor,
                    config.palette.text,
                  )}
                  onChange={(e) => patchLevelSpec({ textColor: e.target.value })}
                />
              </label>
            </div>

            <div className="wq-hdeco-fine-row">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(effectiveLevelSpec.bold)}
                  onChange={(e) => patchLevelSpec({ bold: e.target.checked })}
                />
                <span>{pickLang(uiLang, "Gras", "Bold", "عريض")}</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(effectiveLevelSpec.italic)}
                  onChange={(e) => patchLevelSpec({ italic: e.target.checked })}
                />
                <span>{pickLang(uiLang, "Italique", "Italic", "مائل")}</span>
              </label>
              <select
                className="wq-ribbon-select"
                value={effectiveLevelSpec.fontSize ?? "normalsize"}
                onChange={(e) =>
                  patchLevelSpec({
                    fontSize: e.target.value as TocFontSizeToken,
                  })
                }
                aria-label={pickLang(uiLang, "Taille", "Size", "الحجم")}
              >
                {FONT_SIZE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="wq-hdeco-fine-row">
              <select
                className="wq-ribbon-select"
                value={effectiveLevelSpec.fontFamily ?? "latex-original"}
                onChange={(e) => patchLevelSpec({ fontFamily: e.target.value })}
                aria-label={pickLang(uiLang, "Police", "Font", "الخط")}
              >
                {FONT_FAMILY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {pickLang(uiLang, opt.fr, opt.en, opt.ar)}
                  </option>
                ))}
              </select>
            </div>

            <div className="wq-hdeco-fine-row">
              <label className="wq-hdeco-range-field">
                <span>
                  {pickLang(uiLang, "Retrait", "Indent", "مسافة بادئة")}{" "}
                  {(effectiveLevelSpec.indentEm ?? 0).toFixed(1)}em
                </span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={0.2}
                  value={effectiveLevelSpec.indentEm ?? 0}
                  onChange={(e) =>
                    patchLevelSpec({ indentEm: Number(e.target.value) })
                  }
                />
              </label>
              <label className="wq-hdeco-range-field">
                <span>
                  {pickLang(uiLang, "Espace", "Spacing", "تباعد")}{" "}
                  {(effectiveLevelSpec.spaceBeforeEm ?? 0.25).toFixed(2)}em
                </span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={effectiveLevelSpec.spaceBeforeEm ?? 0.25}
                  onChange={(e) =>
                    patchLevelSpec({ spaceBeforeEm: Number(e.target.value) })
                  }
                />
              </label>
            </div>
          </div>
        </>
      )}

      {/* 6. Actions hybrides : Éditer en TikZ ({NUM}, {TITRE}, {PAGE}) + Réinitialiser */}
      <div className="wq-hdeco-footer">
        {onOpenTikzForToc && (
          <button
            type="button"
            className="wq-btn wq-hdeco-tikz-btn"
            onClick={() => {
              const seed = isHeaderTab
                ? toc.customTikzHeader ??
                  tocHeaderDecorationToTikzFigure(
                    { ...effectiveHeaderSpec, enabled: true },
                    config.palette,
                  )
                : toc.customTikzLevels?.[activeLevel] ??
                  tocLevelDecorationToTikzFigure(
                    activeLevel,
                    { ...effectiveLevelSpec, enabled: true },
                    config.palette,
                  );
              onOpenTikzForToc(activeTarget, seed);
            }}
          >
            <IconTikz size={14} />
            <span>
              {pickLang(
                uiLang,
                "Éditer librement en TikZ",
                "Edit freely in TikZ",
                "تعديل حر في TikZ",
              )}
            </span>
          </button>
        )}
        {(isHeaderTab ? isHeaderCustomActive : isLevelCustomActive) && (
          <button
            type="button"
            className="wq-btn-inline wq-hdeco-reset-btn"
            onClick={() => {
              if (isHeaderTab) {
                commitHeaderSpec(null);
              } else {
                commitLevelSpec(activeLevel, null);
              }
            }}
          >
            <IconRefresh size={12} />
            <span>{pickLang(uiLang, "Réinitialiser", "Reset", "إعادة ضبط")}</span>
          </button>
        )}
      </div>
    </div>
  );
};
