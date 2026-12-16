import React from "react";
import {
  defaultHeadingLevelStyle,
  LATEX_ORIGINAL_MAIN_FONT,
  normalizeHexColor,
  type AcademicChapterVisualStyle,
  type HeadingLevelId,
  type HeadingLevelStyle,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";

export interface StructurePreviewCardProps {
  config: WathiqaThemeConfig;
  activeLevel: HeadingLevelId;
  onSelectLevel?: (lvl: HeadingLevelId) => void;
}

function cssHex(raw: string | undefined, fallback: string): string {
  return `#${normalizeHexColor(raw ?? fallback, fallback)}`;
}

function fontCss(font: string | undefined): string {
  if (!font || font === LATEX_ORIGINAL_MAIN_FONT) {
    return '"Latin Modern Roman", "CMU Serif", Georgia, "Times New Roman", serif';
  }
  return `"${font}", Georgia, serif`;
}

function resolveHeadingFont(
  style: HeadingLevelStyle,
  config: WathiqaThemeConfig,
): string {
  if (style.fontRole === "custom" && style.customFont) {
    return fontCss(style.customFont);
  }
  if (style.fontRole === "sans") {
    return fontCss(config.fonts.sans || "Latin Modern Sans");
  }
  if (style.fontRole === "serif") {
    return fontCss(config.fonts.main);
  }
  return fontCss(config.fonts.headings || config.fonts.main);
}

function formatNumber(style: HeadingLevelStyle, n: number): string {
  if (style.numbering === "none") return "";
  if (style.numbering === "roman") return n === 1 ? "I" : "II";
  if (style.numbering === "Alpha") return n === 1 ? "A" : "B";
  return String(n);
}

export const StructurePreviewCard: React.FC<StructurePreviewCardProps> = ({
  config,
  activeLevel,
  onSelectLevel,
}) => {
  const levels = config.headingsGranular?.levels ?? {};
  const partStyle = levels.part ?? defaultHeadingLevelStyle("part");
  const chapStyle = levels.chapter ?? defaultHeadingLevelStyle("chapter");
  const secStyle = levels.section ?? defaultHeadingLevelStyle("section");
  const paraHeadStyle = levels.paragraph ?? defaultHeadingLevelStyle("paragraph");

  const pageBg = cssHex(config.colorOverrides?.pageBackground, "FFFFFF");
  const bodyColor = cssHex(config.colorOverrides?.bodyText, config.palette.text);
  const ruleColor = cssHex(config.colorOverrides?.headingRule, config.palette.border);

  const partColor = cssHex(config.colorOverrides?.partHeading, config.palette.primary);
  const partNumColor = cssHex(partStyle.numberColor, partColor);
  const chapColor = cssHex(config.colorOverrides?.chapterHeading, config.palette.primary);
  const chapNumColor = cssHex(chapStyle.numberColor, chapColor);
  const secColor = cssHex(config.colorOverrides?.sectionHeading, config.palette.primary);
  const paraHeadColor = cssHex(config.colorOverrides?.paragraphHeading, config.palette.primary);
  const paraHeadNumColor = cssHex(paraHeadStyle.numberColor, config.palette.accent);

  const typo = config.typography ?? { paragraphMode: "indent" as const };
  const isParskip = typo.paragraphMode === "parskip";
  const parIndentEm = isParskip ? (typo.parIndentEm ?? 0) : (typo.parIndentEm ?? 1.5);
  const parSkipPx = isParskip
    ? Math.max(4, Math.round((typo.parSkipPt ?? 7) * 1.15))
    : Math.round((typo.parSkipPt ?? 0) * 1.15);
  const lineHeight = Math.max(1.05, Math.min(2.1, (typo.customLineStretch ?? 1.15) * 1.2));
  const textAlign = typo.paragraphAlign === "left" ? "left" : "justify";
  const indentFirst = Boolean(typo.indentFirst);

  const renderMacroHeading = (
    lvl: "part" | "chapter",
    style: HeadingLevelStyle,
    titleColor: string,
    numColor: string,
    defaultPrefix: string,
    sampleNum: number,
    sampleTitle: string,
  ) => {
    const vStyle: AcademicChapterVisualStyle = style.visualStyle ?? "classic";
    const numStr = formatNumber(style, sampleNum);
    const prefix = style.prefixLabel !== undefined ? style.prefixLabel.trim() : defaultPrefix;
    const labelStr = [prefix, numStr].filter(Boolean).join(" ");
    const isSelected = activeLevel === lvl;

    const baseTextStyle: React.CSSProperties = {
      fontFamily: resolveHeadingFont(style, config),
      fontWeight: style.bold ? 700 : 400,
      fontStyle: style.italic ? "italic" : "normal",
      fontVariant: style.smallCaps ? "small-caps" : "normal",
      textAlign: style.align,
      color: titleColor,
      fontSize: lvl === "part" ? 13 : 14,
      lineHeight: 1.25,
    };

    const slotClass = `wq-struct-pv-slot${onSelectLevel ? " is-clickable" : ""}${isSelected ? " is-selected" : ""}`;

    if (vStyle === "giant-number") {
      return (
        <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
          <div className="wq-struct-pv-giant-row">
            {numStr && (
              <span
                className="wq-struct-pv-giant-num"
                style={{
                  color: numColor,
                  fontFamily: resolveHeadingFont(style, config),
                }}
              >
                {numStr}
              </span>
            )}
            <div
              className="wq-struct-pv-giant-title"
              style={{ borderInlineStart: `2px solid ${ruleColor}`, ...baseTextStyle }}
            >
              {sampleTitle}
            </div>
          </div>
        </div>
      );
    }

    if (vStyle === "color-banner") {
      return (
        <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
          {labelStr && (
            <div className="wq-struct-pv-banner-wrap" style={{ textAlign: style.align }}>
              <span className="wq-struct-pv-banner-pill" style={{ background: numColor }}>
                {labelStr}
              </span>
            </div>
          )}
          <div
            style={{
              ...baseTextStyle,
              borderBottom: `1.5px solid ${numColor}`,
              paddingBottom: 3,
            }}
          >
            {sampleTitle}
          </div>
        </div>
      );
    }

    if (vStyle === "double-rule") {
      return (
        <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
          {labelStr && (
            <div className="wq-struct-pv-double-lbl" style={{ color: numColor }}>
              {labelStr}
            </div>
          )}
          <div
            style={{
              ...baseTextStyle,
              textAlign: "center",
              borderTop: `1px solid ${ruleColor}`,
              borderBottom: `3px double ${ruleColor}`,
              padding: "4px 0",
            }}
          >
            {sampleTitle}
          </div>
        </div>
      );
    }

    if (vStyle === "academic-frame") {
      return (
        <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
          <div
            className="wq-struct-pv-frame"
            style={{ border: `1.2px solid ${numColor}` }}
          >
            {labelStr && (
              <span
                className="wq-struct-pv-frame-lbl"
                style={{ background: pageBg, color: numColor }}
              >
                {labelStr}
              </span>
            )}
            <div style={baseTextStyle}>{sampleTitle}</div>
          </div>
        </div>
      );
    }

    if (vStyle === "left-bar") {
      return (
        <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
          <div
            className="wq-struct-pv-leftbar"
            style={{
              borderInlineStart: `4px solid ${numColor}`,
              ...baseTextStyle,
            }}
          >
            {labelStr && (
              <span className="wq-struct-pv-prefix" style={{ color: numColor }}>
                {labelStr}
              </span>
            )}
            <span>{sampleTitle}</span>
          </div>
        </div>
      );
    }

    // classic
    return (
      <div className={slotClass} onClick={() => onSelectLevel?.(lvl)}>
        <div
          style={{
            ...baseTextStyle,
            borderBottom:
              style.rule === "bottom" || style.rule === "top-bottom"
                ? `1px solid ${ruleColor}`
                : "none",
            borderTop: style.rule === "top-bottom" ? `1px solid ${ruleColor}` : "none",
            padding: style.rule === "none" ? 0 : "2px 0",
          }}
        >
          {labelStr && (
            <span className="wq-struct-pv-prefix" style={{ color: numColor }}>
              {labelStr}
            </span>
          )}
          <span>{sampleTitle}</span>
        </div>
      </div>
    );
  };

  const pMode = paraHeadStyle.paragraphHeadingMode ?? "runin";

  return (
    <div
      className="wq-struct-pv-card"
      style={{
        background: pageBg,
        color: bodyColor,
        fontFamily: fontCss(config.fonts.main),
      }}
    >
      <div className="wq-struct-pv-head">
        <span>Aperçu live — Structure &amp; Paragraphes</span>
        <span>Cliquez un niveau</span>
      </div>

      {/* PART */}
      {renderMacroHeading("part", partStyle, partColor, partNumColor, "Partie", 1, "Fondements Théoriques")}

      {/* CHAPTER */}
      {renderMacroHeading("chapter", chapStyle, chapColor, chapNumColor, "Chapitre", 1, "Méthodologie & Analyse")}

      {/* SECTION */}
      <div
        onClick={() => onSelectLevel?.("section")}
        className={`wq-struct-pv-slot${onSelectLevel ? " is-clickable" : ""}${activeLevel === "section" ? " is-selected" : ""}`}
      >
        <div
          style={{
            fontFamily: resolveHeadingFont(secStyle, config),
            fontSize: 12,
            fontWeight: secStyle.bold ? 700 : 400,
            fontStyle: secStyle.italic ? "italic" : "normal",
            fontVariant: secStyle.smallCaps ? "small-caps" : "normal",
            textAlign: secStyle.align,
            color: secColor,
            borderBottom:
              secStyle.rule === "bottom" || secStyle.rule === "top-bottom"
                ? `1px solid ${ruleColor}`
                : "none",
            borderInlineStart: secStyle.rule === "left-bar" ? `3px solid ${ruleColor}` : "none",
            paddingInlineStart: secStyle.rule === "left-bar" ? 6 : 0,
            paddingBottom: secStyle.rule === "bottom" ? 2 : 0,
          }}
        >
          {secStyle.numbering !== "none" ? `1.${formatNumber(secStyle, 1)} ` : ""}
          Cadre expérimental
        </div>
      </div>

      {/* BODY PARAGRAPHS + \paragraph{} */}
      <div
        onClick={() => onSelectLevel?.("paragraph")}
        className={`wq-struct-pv-slot wq-struct-pv-body-slot${onSelectLevel ? " is-clickable" : ""}${activeLevel === "paragraph" ? " is-selected" : ""}`}
        style={{ lineHeight, textAlign }}
      >
        <p
          style={{
            marginBottom: parSkipPx,
            textIndent: indentFirst ? `${parIndentEm}em` : "0em",
          }}
        >
          Premier paragraphe juste après le titre : vérifie l&apos;option d&apos;alinéa initial
          (indentfirst), l&apos;interligne et la justification académique LaTeX.
        </p>
        <p
          style={{
            marginBottom: parSkipPx,
            textIndent: `${parIndentEm}em`,
          }}
        >
          Second paragraphe illustrant le retrait de première ligne ({parIndentEm}em) et
          l&apos;espacement vertical ({typo.parSkipPt ?? (isParskip ? 6 : 0)}pt).
        </p>

        {/* \paragraph{} preview */}
        <div className="wq-struct-pv-para-preview">
          {pMode === "hang" ? (
            <>
              <div
                className="wq-struct-pv-para-hang"
                style={{
                  fontFamily: resolveHeadingFont(paraHeadStyle, config),
                  fontWeight: paraHeadStyle.bold ? 700 : 400,
                  fontStyle: paraHeadStyle.italic ? "italic" : "normal",
                  color: paraHeadColor,
                }}
              >
                Remarque importante
              </div>
              <div style={{ textIndent: `${parIndentEm}em` }}>
                Texte du paragraphe affiché sous son titre dédié.
              </div>
            </>
          ) : (
            <div>
              <span
                className="wq-struct-pv-para-runin"
                style={{
                  fontFamily: resolveHeadingFont(paraHeadStyle, config),
                  fontWeight: paraHeadStyle.bold ? 700 : 400,
                  fontStyle: paraHeadStyle.italic ? "italic" : "normal",
                  color: paraHeadColor,
                  borderInlineStart: pMode === "accent" ? `2.5px solid ${paraHeadNumColor}` : "none",
                  paddingInlineStart: pMode === "accent" ? 5 : 0,
                }}
              >
                Remarque importante.
              </span>
              <span>Texte en ligne immédiatement après le titre de paragraphe.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
