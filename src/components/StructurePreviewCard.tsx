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

    const wrapStyle: React.CSSProperties = {
      cursor: onSelectLevel ? "pointer" : "default",
      padding: "4px 6px",
      borderRadius: 4,
      outline: isSelected ? "1.5px solid #2563eb" : "1px solid transparent",
      marginBottom: 8,
    };

    if (vStyle === "giant-number") {
      return (
        <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {numStr && (
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  lineHeight: 1,
                  color: numColor,
                  fontFamily: resolveHeadingFont(style, config),
                }}
              >
                {numStr}
              </span>
            )}
            <div style={{ borderLeft: `2px solid ${ruleColor}`, paddingLeft: 8, ...baseTextStyle }}>
              {sampleTitle}
            </div>
          </div>
        </div>
      );
    }

    if (vStyle === "color-banner") {
      return (
        <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
          {labelStr && (
            <div style={{ marginBottom: 4, textAlign: style.align }}>
              <span
                style={{
                  display: "inline-block",
                  background: numColor,
                  color: "#ffffff",
                  fontSize: 9.5,
                  fontWeight: 700,
                  padding: "2px 7px",
                  borderRadius: 2,
                }}
              >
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
        <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
          {labelStr && (
            <div
              style={{
                textAlign: "center",
                fontSize: 10,
                fontVariant: "small-caps",
                letterSpacing: "0.06em",
                color: numColor,
                marginBottom: 3,
              }}
            >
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
        <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
          <div
            style={{
              border: `1.2px solid ${numColor}`,
              padding: "5px 8px",
              position: "relative",
              marginTop: 4,
            }}
          >
            {labelStr && (
              <span
                style={{
                  position: "absolute",
                  top: -7,
                  left: 8,
                  background: pageBg,
                  padding: "0 4px",
                  fontSize: 9,
                  fontVariant: "small-caps",
                  color: numColor,
                }}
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
        <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
          <div
            style={{
              borderLeft: `4px solid ${numColor}`,
              paddingLeft: 8,
              ...baseTextStyle,
            }}
          >
            {labelStr && (
              <span style={{ color: numColor, marginRight: 6 }}>{labelStr}</span>
            )}
            <span>{sampleTitle}</span>
          </div>
        </div>
      );
    }

    // classic
    return (
      <div style={wrapStyle} onClick={() => onSelectLevel?.(lvl)}>
        <div
          style={{
            ...baseTextStyle,
            borderBottom: style.rule === "bottom" || style.rule === "top-bottom" ? `1px solid ${ruleColor}` : "none",
            borderTop: style.rule === "top-bottom" ? `1px solid ${ruleColor}` : "none",
            padding: style.rule === "none" ? 0 : "2px 0",
          }}
        >
          {labelStr && (
            <span style={{ color: numColor, marginRight: 6 }}>{labelStr}</span>
          )}
          <span>{sampleTitle}</span>
        </div>
      </div>
    );
  };

  const pMode = paraHeadStyle.paragraphHeadingMode ?? "runin";

  return (
    <div
      style={{
        background: pageBg,
        color: bodyColor,
        border: "1px solid #334155",
        borderRadius: 8,
        padding: "12px 14px",
        fontFamily: fontCss(config.fonts.main),
        boxShadow: "0 6px 18px rgba(0, 0, 0, 0.25)",
      }}
    >
      <div
        style={{
          fontSize: 9.5,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "#64748b",
          marginBottom: 8,
          display: "flex",
          justifyContent: "space-between",
        }}
      >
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
        style={{
          cursor: onSelectLevel ? "pointer" : "default",
          padding: "3px 6px",
          borderRadius: 4,
          outline: activeLevel === "section" ? "1.5px solid #2563eb" : "1px solid transparent",
          marginBottom: 6,
        }}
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
            borderBottom: secStyle.rule === "bottom" || secStyle.rule === "top-bottom" ? `1px solid ${ruleColor}` : "none",
            borderLeft: secStyle.rule === "left-bar" ? `3px solid ${ruleColor}` : "none",
            paddingLeft: secStyle.rule === "left-bar" ? 6 : 0,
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
        style={{
          cursor: onSelectLevel ? "pointer" : "default",
          padding: "4px 6px",
          borderRadius: 4,
          outline: activeLevel === "paragraph" ? "1.5px solid #2563eb" : "1px solid transparent",
          fontSize: 10.5,
          lineHeight,
          textAlign,
        }}
      >
        <p
          style={{
            margin: 0,
            marginBottom: parSkipPx,
            textIndent: indentFirst ? `${parIndentEm}em` : "0em",
          }}
        >
          Premier paragraphe juste après le titre : vérifie l&apos;option d&apos;alinéa initial
          (indentfirst), l&apos;interligne et la justification académique LaTeX.
        </p>
        <p
          style={{
            margin: 0,
            marginBottom: parSkipPx,
            textIndent: `${parIndentEm}em`,
          }}
        >
          Second paragraphe illustrant le retrait de première ligne ({parIndentEm}em) et
          l&apos;espacement vertical ({typo.parSkipPt ?? (isParskip ? 6 : 0)}pt).
        </p>

        {/* \paragraph{} preview */}
        <div style={{ marginTop: 4 }}>
          {pMode === "hang" ? (
            <>
              <div
                style={{
                  fontFamily: resolveHeadingFont(paraHeadStyle, config),
                  fontWeight: paraHeadStyle.bold ? 700 : 400,
                  fontStyle: paraHeadStyle.italic ? "italic" : "normal",
                  color: paraHeadColor,
                  marginBottom: 2,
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
                style={{
                  fontFamily: resolveHeadingFont(paraHeadStyle, config),
                  fontWeight: paraHeadStyle.bold ? 700 : 400,
                  fontStyle: paraHeadStyle.italic ? "italic" : "normal",
                  color: paraHeadColor,
                  borderLeft: pMode === "accent" ? `2.5px solid ${paraHeadNumColor}` : "none",
                  paddingLeft: pMode === "accent" ? 5 : 0,
                  marginRight: 5,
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
