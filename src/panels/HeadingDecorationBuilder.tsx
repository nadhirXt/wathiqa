import type React from "react";
import { useState } from "react";
import {
  defaultHeadingDecoration,
  HEADING_DECORATION_STARTERS,
  headingDecorationToTikzFigure,
  isActiveHeadingDecoration,
  normalizeHexColor,
  type HeadingAlign,
  type HeadingBoxStyle,
  type HeadingDecorationSpec,
  type HeadingLevelId,
  type HeadingLineStyle,
  type HeadingNumShape,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import type { UiLang } from "../i18n/index.ts";

export interface HeadingDecorationBuilderProps {
  config: WathiqaThemeConfig;
  uiLang: UiLang;
  supportsChapters: boolean;
  onUpdateConfig: (
    updater: (prev: WathiqaThemeConfig) => WathiqaThemeConfig,
  ) => void;
  onEnableChapters?: () => void;
  onOpenTikzForLevel?: (
    level: HeadingLevelId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
}

const BUILDER_LEVELS: ReadonlyArray<{
  id: HeadingLevelId;
  fr: string;
  en: string;
  ar: string;
  sampleNum: string;
  sampleTitleFr: string;
  sampleTitleEn: string;
  sampleTitleAr: string;
}> = [
  {
    id: "part",
    fr: "Partie",
    en: "Part",
    ar: "الجزء",
    sampleNum: "I",
    sampleTitleFr: "Cadre théorique",
    sampleTitleEn: "Theoretical Framework",
    sampleTitleAr: "الإطار النظري",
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
  },
];

const NUM_SHAPES: ReadonlyArray<{
  id: HeadingNumShape;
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
  { id: "giant", fr: "Géant", en: "Giant", ar: "كبير" },
];

const BOX_STYLES: ReadonlyArray<{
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

const LINE_STYLES: ReadonlyArray<{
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

function pickLang(
  uiLang: UiLang,
  fr: string,
  en: string,
  ar: string,
): string {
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

export const HeadingDecorationBuilder: React.FC<
  HeadingDecorationBuilderProps
> = ({
  config,
  uiLang,
  supportsChapters,
  onUpdateConfig,
  onEnableChapters,
  onOpenTikzForLevel,
}) => {
  const [activeLevel, setActiveLevel] = useState<HeadingLevelId>(
    supportsChapters ? "chapter" : "section",
  );
  const [previewStarred, setPreviewStarred] = useState(false);

  const levelMeta =
    BUILDER_LEVELS.find((item) => item.id === activeLevel) ?? BUILDER_LEVELS[2]!;
  const existingSpec = config.headingDecorations?.[activeLevel];
  const fallbackSpec = defaultHeadingDecoration(activeLevel, config.palette);
  const effectiveSpec: HeadingDecorationSpec = existingSpec ?? fallbackSpec;
  const isEnabled = isActiveHeadingDecoration(existingSpec);
  const hasCustomTikz = Boolean(
    config.customTikzHeadings?.[activeLevel]?.nodes.length,
  );

  const primaryHex = hexOrFallback(config.palette.primary, "1E3A8A");
  const accentPaletteHex = hexOrFallback(config.palette.accent, "2563EB");

  const accentColor = hexOrFallback(effectiveSpec.accentColor, primaryHex);
  const secondaryColor = hexOrFallback(
    effectiveSpec.secondaryColor,
    accentPaletteHex,
  );
  const isDarkBox =
    effectiveSpec.boxStyle === "solid-banner" ||
    effectiveSpec.boxStyle === "gradient";
  const textColor = hexOrFallback(
    effectiveSpec.textColor,
    isDarkBox ? "#FFFFFF" : primaryHex,
  );
  const numTextColor = hexOrFallback(effectiveSpec.numTextColor, "#FFFFFF");
  const radiusPx = Math.round((effectiveSpec.cornerRadiusMm ?? 2) * 3);

  const commitLevelSpec = (nextSpec: HeadingDecorationSpec | null) => {
    onUpdateConfig((prev) => {
      const nextMap = { ...(prev.headingDecorations ?? {}) };
      if (!nextSpec || !isActiveHeadingDecoration(nextSpec)) {
        delete nextMap[activeLevel];
      } else {
        nextMap[activeLevel] = nextSpec;
      }
      const hasAny = Object.keys(nextMap).length > 0;
      return {
        ...prev,
        headingDecorations: hasAny ? nextMap : undefined,
      };
    });
  };

  const patchSpec = (patch: Partial<HeadingDecorationSpec>) => {
    const merged: HeadingDecorationSpec = {
      ...effectiveSpec,
      ...patch,
    };
    const nextIsDark =
      merged.boxStyle === "solid-banner" || merged.boxStyle === "gradient";
    const wasDark = isDarkBox;
    // Adapte automatiquement la couleur du texte au basculement fond clair <-> fond sombre
    if (patch.boxStyle !== undefined && nextIsDark !== wasDark) {
      if (
        !effectiveSpec.textColor ||
        effectiveSpec.textColor.toUpperCase() === "#FFFFFF" ||
        effectiveSpec.textColor.toUpperCase() === primaryHex.toUpperCase()
      ) {
        merged.textColor = nextIsDark ? "#FFFFFF" : primaryHex;
      }
    }
    const anyVisual =
      merged.numShape !== "none" ||
      merged.boxStyle !== "none" ||
      merged.lineStyle !== "none";
    merged.enabled = patch.enabled !== undefined ? patch.enabled : anyVisual;
    commitLevelSpec(merged.enabled && anyVisual ? merged : null);
  };

  const handleApplyStarter = (
    starterSpec: (typeof HEADING_DECORATION_STARTERS)[number]["spec"],
  ) => {
    const isDark =
      starterSpec.boxStyle === "solid-banner" ||
      starterSpec.boxStyle === "gradient";
    const defaultPrefix =
      activeLevel === "chapter"
        ? uiLang === "ar"
          ? "الفصل"
          : uiLang === "en"
            ? "Chapter"
            : "Chapitre"
        : activeLevel === "part"
          ? uiLang === "ar"
            ? "الجزء"
            : uiLang === "en"
              ? "Part"
              : "Partie"
          : undefined;
    commitLevelSpec({
      ...starterSpec,
      enabled: true,
      accentColor: existingSpec?.accentColor ?? primaryHex,
      secondaryColor: existingSpec?.secondaryColor ?? accentPaletteHex,
      textColor: isDark ? "#FFFFFF" : primaryHex,
      numTextColor: "#FFFFFF",
      prefixLabel: existingSpec?.prefixLabel ?? defaultPrefix,
    });
  };

  const handleClearCustomTikz = () => {
    onUpdateConfig((prev) => {
      if (!prev.customTikzHeadings?.[activeLevel]) return prev;
      const nextCustom = { ...prev.customTikzHeadings };
      delete nextCustom[activeLevel];
      return {
        ...prev,
        customTikzHeadings:
          Object.keys(nextCustom).length > 0 ? nextCustom : undefined,
      };
    });
  };

  // --- Rendu de l'aperçu live dans la carte ---
  const showBadge =
    isEnabled && !previewStarred && effectiveSpec.numShape !== "none";
  const compactBadge =
    effectiveSpec.numShape === "circle" ||
    effectiveSpec.numShape === "hexagon" ||
    effectiveSpec.numShape === "giant";
  const cleanPrefix = effectiveSpec.prefixLabel?.trim() ?? "";
  const badgeText =
    cleanPrefix && !compactBadge
      ? `${cleanPrefix} ${levelMeta.sampleNum}`
      : levelMeta.sampleNum;
  const sampleTitle = pickLang(
    uiLang,
    levelMeta.sampleTitleFr,
    levelMeta.sampleTitleEn,
    levelMeta.sampleTitleAr,
  );

  const previewBoxStyle: React.CSSProperties = {
    position: "relative",
    display: "flex",
    flexDirection: effectiveSpec.align === "center" ? "column" : "row",
    alignItems: "center",
    justifyContent:
      effectiveSpec.align === "center"
        ? "center"
        : effectiveSpec.align === "right"
          ? "flex-end"
          : "flex-start",
    gap: 8,
    padding:
      isEnabled && effectiveSpec.boxStyle !== "none"
        ? "8px 11px"
        : isEnabled && effectiveSpec.lineStyle === "left-bar"
          ? "4px 6px 4px 11px"
          : "4px 2px",
    borderRadius: isEnabled ? `${radiusPx}px` : 0,
    boxShadow:
      isEnabled && effectiveSpec.dropShadow && effectiveSpec.boxStyle !== "none"
        ? "0 3px 10px rgba(15, 23, 42, 0.16)"
        : "none",
    textAlign: effectiveSpec.align ?? "left",
    background: !isEnabled
      ? "transparent"
      : effectiveSpec.boxStyle === "soft-band"
        ? hexToRgba(accentColor, 0.1)
        : effectiveSpec.boxStyle === "solid-banner"
          ? accentColor
          : effectiveSpec.boxStyle === "gradient"
            ? `linear-gradient(90deg, ${accentColor}, ${secondaryColor})`
            : effectiveSpec.boxStyle === "framed"
              ? hexToRgba(accentColor, 0.05)
              : effectiveSpec.boxStyle === "tab"
                ? hexToRgba(accentColor, 0.08)
                : "transparent",
    border: !isEnabled
      ? "none"
      : effectiveSpec.boxStyle === "framed"
        ? `1.5px solid ${accentColor}`
        : effectiveSpec.boxStyle === "tab"
          ? `1px solid ${hexToRgba(accentColor, 0.32)}`
          : "none",
    borderInlineStart:
      isEnabled && effectiveSpec.boxStyle === "tab"
        ? `4px solid ${accentColor}`
        : isEnabled && effectiveSpec.lineStyle === "left-bar"
          ? `3.5px solid ${secondaryColor}`
          : undefined,
    borderBottom:
      isEnabled && effectiveSpec.lineStyle === "underline"
        ? `2px solid ${secondaryColor}`
        : isEnabled && effectiveSpec.lineStyle === "double-rule"
          ? `3px double ${secondaryColor}`
          : isEnabled && effectiveSpec.lineStyle === "accent-line"
            ? `1px solid ${hexToRgba(secondaryColor, 0.35)}`
            : undefined,
  };

  const renderPreviewBadge = () => {
    if (!showBadge) return null;
    if (effectiveSpec.numShape === "giant") {
      return (
        <span
          style={{
            fontSize: 22,
            fontWeight: 800,
            lineHeight: 1,
            color: isDarkBox ? numTextColor : accentColor,
            paddingInlineEnd: 8,
            borderInlineEnd: `2px solid ${isDarkBox ? "rgba(255,255,255,0.55)" : secondaryColor}`,
            flexShrink: 0,
          }}
        >
          {levelMeta.sampleNum}
        </span>
      );
    }
    const bg = isDarkBox ? "rgba(255,255,255,0.22)" : accentColor;
    const isCircle = effectiveSpec.numShape === "circle";
    const isHex = effectiveSpec.numShape === "hexagon";
    const isRibbon = effectiveSpec.numShape === "ribbon";
    const isPill = effectiveSpec.numShape === "pill";
    const isSquare = effectiveSpec.numShape === "square";
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          background: bg,
          color: numTextColor,
          fontWeight: 700,
          fontSize: 11,
          lineHeight: 1,
          minWidth: isCircle || isHex ? 24 : 22,
          height: isCircle || isHex ? 24 : 22,
          padding: isCircle || isHex ? "0 4px" : isRibbon ? "0 11px 0 7px" : "0 7px",
          borderRadius: isCircle
            ? "999px"
            : isPill
              ? "999px"
              : isSquare || isHex || isRibbon
                ? "0px"
                : `${Math.max(2, Math.min(8, radiusPx))}px`,
          border: isDarkBox ? "1px solid rgba(255,255,255,0.45)" : "none",
          clipPath: isHex
            ? "polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0% 50%)"
            : isRibbon
              ? "polygon(0 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 0 100%)"
              : undefined,
          boxShadow:
            effectiveSpec.dropShadow && effectiveSpec.boxStyle === "none"
              ? "0 2px 5px rgba(15, 23, 42, 0.22)"
              : undefined,
        }}
      >
        {badgeText}
      </span>
    );
  };

  return (
    <div className="wq-hdeco-builder">
      {/* 1. Onglets par niveau de titre */}
      <div
        className="wq-hdeco-levels"
        role="tablist"
        aria-label={pickLang(
          uiLang,
          "Niveau de titre à décorer",
          "Heading level to decorate",
          "مستوى العنوان للتزيين",
        )}
      >
        {BUILDER_LEVELS.map((lvl) => {
          const active = activeLevel === lvl.id;
          const hasDeco =
            isActiveHeadingDecoration(config.headingDecorations?.[lvl.id]) ||
            Boolean(config.customTikzHeadings?.[lvl.id]?.nodes.length);
          return (
            <button
              key={lvl.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`wq-hdeco-level-tab ${active ? "active" : ""}`}
              onClick={() => setActiveLevel(lvl.id)}
            >
              <span>{pickLang(uiLang, lvl.fr, lvl.en, lvl.ar)}</span>
              {hasDeco && <span className="wq-hdeco-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {/* 2. Alerte Chapitres si document = article */}
      {activeLevel === "chapter" && !supportsChapters && (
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
                "Activer les chapitres (passer en Rapport)",
                "Enable chapters (switch to Report)",
                "تفعيل الفصول (التحويل إلى تقرير)",
              )}
            </button>
          )}
        </div>
      )}

      {/* 3. Bannière si un design TikZ libre surcharge ce niveau */}
      {hasCustomTikz && (
        <div className="wq-hdeco-tikz-override">
          <span>
            {pickLang(
              uiLang,
              "Un dessin TikZ libre est actif sur ce niveau.",
              "A custom freehand TikZ design is active on this level.",
              "يوجد تصميم TikZ حر نشط لهذا المستوى.",
            )}
          </span>
          <div className="wq-hdeco-tikz-override-actions">
            {onOpenTikzForLevel && (
              <button
                type="button"
                className="wq-btn-inline"
                onClick={() =>
                  onOpenTikzForLevel(
                    activeLevel,
                    config.customTikzHeadings![activeLevel]!,
                  )
                }
              >
                {pickLang(uiLang, "Modifier en TikZ", "Edit in TikZ", "تعديل")}
              </button>
            )}
            <button
              type="button"
              className="wq-btn-inline"
              onClick={handleClearCustomTikz}
            >
              {pickLang(
                uiLang,
                "Revenir aux briques",
                "Use brick builder",
                "العودة للبنات",
              )}
            </button>
          </div>
        </div>
      )}

      {/* 4. Aperçu Live sur fond papier */}
      <div className="wq-hdeco-preview-box">
        <div className="wq-hdeco-preview-head">
          <span>
            {pickLang(uiLang, "Aperçu live", "Live preview", "معاينة مباشرة")} ·{" "}
            <code>\{activeLevel}{previewStarred ? "*" : ""}</code>
          </span>
          <button
            type="button"
            className={`wq-hdeco-star-toggle ${previewStarred ? "active" : ""}`}
            onClick={() => setPreviewStarred((v) => !v)}
            title={pickLang(
              uiLang,
              "Tester le rendu d'un titre sans numéro (ex. \\section*)",
              "Preview unnumbered starred heading (e.g. \\section*)",
              "معاينة عنوان بدون رقم",
            )}
          >
            {previewStarred
              ? pickLang(uiLang, "Sans n° (*)", "Starred (*)", "بدون رقم (*)")
              : pickLang(uiLang, "Avec n°", "Numbered", "مرقّم")}
          </button>
        </div>

        <div className="wq-hdeco-preview-paper">
          <div style={previewBoxStyle}>
            {renderPreviewBadge()}
            <div style={{ flex: 1, minWidth: 0 }}>
              {isEnabled && !previewStarred && cleanPrefix && compactBadge && (
                <div
                  style={{
                    fontSize: 9.5,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    fontWeight: 600,
                    color: isDarkBox ? "rgba(255,255,255,0.82)" : secondaryColor,
                    marginBottom: 1,
                  }}
                >
                  {cleanPrefix}
                </div>
              )}
              <div
                style={{
                  fontWeight: 700,
                  fontSize:
                    activeLevel === "part" || activeLevel === "chapter"
                      ? 14.5
                      : activeLevel === "section"
                        ? 13.5
                        : 12.5,
                  color: isEnabled ? textColor : primaryHex,
                  lineHeight: 1.25,
                }}
              >
                {!isEnabled && !previewStarred && (
                  <span style={{ color: accentPaletteHex, marginInlineEnd: 5 }}>
                    {levelMeta.sampleNum}.
                  </span>
                )}
                {sampleTitle}
              </div>
            </div>
            {isEnabled && effectiveSpec.lineStyle === "accent-line" && (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  insetInlineStart: 0,
                  bottom: -1,
                  width: 44,
                  height: 2.5,
                  background: accentColor,
                  borderRadius: 2,
                }}
              />
            )}
          </div>
          {!isEnabled && (
            <div className="wq-hdeco-preview-hint">
              {pickLang(
                uiLang,
                "Choisissez un modèle ou assemblez vos briques ci-dessous.",
                "Pick a starter or combine bricks below.",
                "اختر قالباً أو ركّب العناصر أدناه.",
              )}
            </div>
          )}
        </div>
      </div>

      {/* 5. Modèles de départ en 1 clic */}
      <div className="wq-hdeco-section">
        <span className="wq-hdeco-label">
          {pickLang(
            uiLang,
            "Départs rapides (1 clic)",
            "Quick starters (1 click)",
            "قوالب سريعة",
          )}
        </span>
        <div className="wq-hdeco-starters-grid">
          {HEADING_DECORATION_STARTERS.map((st) => {
            const isMatch =
              isEnabled &&
              effectiveSpec.numShape === st.spec.numShape &&
              effectiveSpec.boxStyle === st.spec.boxStyle &&
              effectiveSpec.lineStyle === st.spec.lineStyle;
            return (
              <button
                key={st.id}
                type="button"
                className={`wq-hdeco-chip ${isMatch ? "active" : ""}`}
                onClick={() => handleApplyStarter(st.spec)}
              >
                {pickLang(uiLang, st.labelFr, st.labelEn, st.labelAr)}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. Brique 1 : Forme du numéro */}
      <div className="wq-hdeco-section">
        <span className="wq-hdeco-label">
          {pickLang(uiLang, "1. Forme du numéro", "1. Number badge", "١. شكل الرقم")}
        </span>
        <div className="wq-hdeco-bricks-grid">
          {NUM_SHAPES.map((item) => {
            const active = isEnabled
              ? effectiveSpec.numShape === item.id
              : item.id === "none";
            return (
              <button
                key={item.id}
                type="button"
                className={`wq-hdeco-brick ${active ? "active" : ""}`}
                onClick={() => patchSpec({ numShape: item.id })}
              >
                {pickLang(uiLang, item.fr, item.en, item.ar)}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7. Brique 2 : Conteneur du titre */}
      <div className="wq-hdeco-section">
        <span className="wq-hdeco-label">
          {pickLang(
            uiLang,
            "2. Conteneur du titre",
            "2. Title container",
            "٢. حاوية العنوان",
          )}
        </span>
        <div className="wq-hdeco-bricks-grid">
          {BOX_STYLES.map((item) => {
            const active = isEnabled
              ? effectiveSpec.boxStyle === item.id
              : item.id === "none";
            return (
              <button
                key={item.id}
                type="button"
                className={`wq-hdeco-brick ${active ? "active" : ""}`}
                onClick={() => patchSpec({ boxStyle: item.id })}
              >
                {pickLang(uiLang, item.fr, item.en, item.ar)}
              </button>
            );
          })}
        </div>
      </div>

      {/* 8. Brique 3 : Ligne / Connecteur */}
      <div className="wq-hdeco-section">
        <span className="wq-hdeco-label">
          {pickLang(
            uiLang,
            "3. Ligne & connecteur",
            "3. Rule & accent line",
            "٣. الخط والفاصل",
          )}
        </span>
        <div className="wq-hdeco-bricks-grid">
          {LINE_STYLES.map((item) => {
            const active = isEnabled
              ? effectiveSpec.lineStyle === item.id
              : item.id === "none";
            return (
              <button
                key={item.id}
                type="button"
                className={`wq-hdeco-brick ${active ? "active" : ""}`}
                onClick={() => patchSpec({ lineStyle: item.id })}
              >
                {pickLang(uiLang, item.fr, item.en, item.ar)}
              </button>
            );
          })}
        </div>
      </div>

      {/* 9. Couleurs, alignement, arrondi, ombre & préfixe */}
      {isEnabled && (
        <div className="wq-hdeco-options-panel">
          <div className="wq-hdeco-colors-row">
            <label className="wq-hdeco-color-field">
              <span>{pickLang(uiLang, "Principale", "Primary", "رئيسي")}</span>
              <input
                type="color"
                value={accentColor}
                onChange={(e) => patchSpec({ accentColor: e.target.value })}
              />
            </label>
            <label className="wq-hdeco-color-field">
              <span>{pickLang(uiLang, "Secondaire", "Secondary", "ثانوي")}</span>
              <input
                type="color"
                value={secondaryColor}
                onChange={(e) => patchSpec({ secondaryColor: e.target.value })}
              />
            </label>
            <label className="wq-hdeco-color-field">
              <span>{pickLang(uiLang, "Texte", "Text", "النص")}</span>
              <input
                type="color"
                value={textColor}
                onChange={(e) => patchSpec({ textColor: e.target.value })}
              />
            </label>
          </div>

          <div className="wq-hdeco-fine-row">
            <div className="wq-hdeco-align-group">
              {(["left", "center", "right"] as HeadingAlign[]).map((al) => (
                <button
                  key={al}
                  type="button"
                  className={`wq-hdeco-mini-pill ${(effectiveSpec.align ?? "left") === al ? "active" : ""}`}
                  onClick={() => patchSpec({ align: al })}
                  title={al}
                >
                  {al === "left" ? "G" : al === "center" ? "C" : "D"}
                </button>
              ))}
            </div>

            <label className="wq-hdeco-range-field">
              <span>
                {pickLang(uiLang, "Arrondi", "Radius", "استدارة")}{" "}
                {effectiveSpec.cornerRadiusMm ?? 2}mm
              </span>
              <input
                type="range"
                min={0}
                max={6}
                step={0.5}
                value={effectiveSpec.cornerRadiusMm ?? 2}
                onChange={(e) =>
                  patchSpec({ cornerRadiusMm: Number(e.target.value) })
                }
              />
            </label>
          </div>

          <div className="wq-hdeco-fine-row">
            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={Boolean(effectiveSpec.dropShadow)}
                onChange={(e) => patchSpec({ dropShadow: e.target.checked })}
              />
              <span>{pickLang(uiLang, "Ombre", "Shadow", "ظل")}</span>
            </label>

            <input
              type="text"
              className="wq-hdeco-prefix-input"
              placeholder={pickLang(
                uiLang,
                "Préfixe (ex. Chapitre)",
                "Prefix (e.g. Chapter)",
                "بادئة (مثلاً الفصل)",
              )}
              value={effectiveSpec.prefixLabel ?? ""}
              onChange={(e) => patchSpec({ prefixLabel: e.target.value })}
              maxLength={28}
            />
          </div>
        </div>
      )}

      {/* 10. Actions hybrides : Éditer en TikZ + Réinitialiser */}
      <div className="wq-hdeco-footer">
        {onOpenTikzForLevel && (
          <button
            type="button"
            className="wq-btn wq-hdeco-tikz-btn"
            onClick={() => {
              const seed =
                config.customTikzHeadings?.[activeLevel] ??
                headingDecorationToTikzFigure(
                  activeLevel,
                  { ...effectiveSpec, enabled: true },
                  config.palette,
                );
              onOpenTikzForLevel(activeLevel, seed);
            }}
          >
            {pickLang(
              uiLang,
              "Éditer librement en TikZ",
              "Edit freely in TikZ",
              "تعديل حر في TikZ",
            )}
          </button>
        )}
        {isEnabled && (
          <button
            type="button"
            className="wq-btn-inline wq-hdeco-reset-btn"
            onClick={() => commitLevelSpec(null)}
          >
            {pickLang(uiLang, "Réinitialiser", "Reset", "إعادة ضبط")}
          </button>
        )}
      </div>
    </div>
  );
};
