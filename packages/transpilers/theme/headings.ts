import { transpileCustomTikzHeadingsLatex } from "../tikz/tikzDecorations.ts";
import { emitHeadingDecorationsLatex } from "./headingDecorations.ts";
import { emitHeadingNumberingOverride } from "./numbering.ts";
import { defaultHeadingLevelStyle } from "./presets.ts";
import {
  formatNum,
  levelFontMacro,
  normalizeHexColor,
} from "./typography.ts";
import type { HeadingLevelId, ThemeTranspileContext } from "./types.ts";

/**
 * Émet la section 5 : hiérarchie des 7 niveaux de titres (`titlesec`) en mode
 * granulaire ou préréglé, suivie des titres personnalisés dessinés en TikZ.
 */
export function emitHeadingsSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  const { config, isBeamer, supportsChapters, overrides, colors, fonts, flags, packages } =
    ctx;
  if (isBeamer) {
    return;
  }

  const depthLines: string[] = [];
  if (typeof config.secnumdepth === "number" && Number.isFinite(config.secnumdepth)) {
    const clamped = Math.round(Math.min(5, Math.max(-1, config.secnumdepth)));
    depthLines.push(`\\setcounter{secnumdepth}{${clamped}}`);
  }
  if (typeof config.tocdepth === "number" && Number.isFinite(config.tocdepth)) {
    const clamped = Math.round(Math.min(5, Math.max(-1, config.tocdepth)));
    depthLines.push(`\\setcounter{tocdepth}{${clamped}}`);
  }

  if (!flags.willEmitTitlesec) {
    if (depthLines.length > 0) {
      lines.push("% --- 5. Profondeur de numérotation et Table des matières ---");
      lines.push(...depthLines);
      lines.push("");
    }
    return;
  }

  packages.add("titlesec");
  lines.push("% --- 5. Hiérarchie des titres (titlesec) ---");
  lines.push("\\usepackage{titlesec}");
  if (depthLines.length > 0) {
    lines.push(...depthLines);
  }

  const defineHeadingColorIfAny = (
    texName: string,
    rawHex: string | undefined,
    fallbackColorExpr: string,
  ): string => {
    if (!rawHex) {
      return fallbackColorExpr;
    }
    const hex = normalizeHexColor(rawHex, colors.primaryHex);
    lines.push(`\\definecolor{${texName}}{HTML}{${hex}}`);
    return texName;
  };

  const ruleColorRef = defineHeadingColorIfAny(
    "WathiqaHeadingRule",
    overrides?.headingRule,
    config.headingStyle === "accent-bar" ? "WathiqaAccent" : "WathiqaBorder",
  );
  const headFontCmd = fonts.headings ? "\\wathiqaHeadingFont" : "\\normalfont";

  if (flags.headingsMode === "granular") {
    const orderedLevels: HeadingLevelId[] = [];
    if (config.headingsGranular?.levels.part || overrides?.partHeading) {
      orderedLevels.push("part");
    }
    if (supportsChapters) {
      orderedLevels.push("chapter");
    }
    orderedLevels.push("section", "subsection", "subsubsection");
    if (
      config.headingsGranular?.levels.paragraph ||
      overrides?.paragraphHeading
    ) {
      orderedLevels.push("paragraph");
    }
    if (
      config.headingsGranular?.levels.subparagraph ||
      overrides?.subparagraphHeading
    ) {
      orderedLevels.push("subparagraph");
    }

    for (const lvl of orderedLevels) {
      const style =
        config.headingsGranular?.levels[lvl] ?? defaultHeadingLevelStyle(lvl);
      const colorOverrideMap: Record<HeadingLevelId, string | undefined> = {
        part: overrides?.partHeading,
        chapter: overrides?.chapterHeading,
        section: overrides?.sectionHeading,
        subsection: overrides?.subsectionHeading,
        subsubsection: overrides?.subsubsectionHeading,
        paragraph: overrides?.paragraphHeading,
        subparagraph: overrides?.subparagraphHeading,
      };
      const colorRef = defineHeadingColorIfAny(
        `WathiqaHead${lvl[0]!.toUpperCase()}${lvl.slice(1)}`,
        colorOverrideMap[lvl],
        lvl === "subsection" ? "WathiqaAccent" : "WathiqaPrimary",
      );
      const numColorRef = style.numberColor
        ? defineHeadingColorIfAny(
            `WathiqaHeadNum${lvl[0]!.toUpperCase()}${lvl.slice(1)}`,
            style.numberColor,
            colorRef,
          )
        : colorRef;

      emitHeadingNumberingOverride(lvl, style.numbering, supportsChapters, lines);

      let fontSpecCmd = headFontCmd;
      if (style.fontRole === "serif") {
        fontSpecCmd = "\\rmfamily";
      } else if (style.fontRole === "sans") {
        fontSpecCmd = "\\sffamily";
      } else if (style.fontRole === "custom" && fonts.customLevelFonts[lvl]) {
        fontSpecCmd = levelFontMacro(lvl);
      }

      const fmtParts: string[] = [fontSpecCmd, `\\${style.size}`];
      if (style.bold) fmtParts.push("\\bfseries");
      if (style.italic) fmtParts.push("\\itshape");
      if (style.smallCaps) fmtParts.push("\\scshape");
      if (style.align === "center") fmtParts.push("\\filcenter");
      else if (style.align === "right") fmtParts.push("\\filleft");
      else fmtParts.push("\\raggedright");
      fmtParts.push(`\\color{${colorRef}}`);

      const cleanPrefix = style.prefixLabel?.trim() ?? "";
      const rawLabelText =
        style.numbering === "none"
          ? cleanPrefix
          : cleanPrefix
            ? `${cleanPrefix}\\ \\the${lvl}`
            : `\\the${lvl}`;

      const w = formatNum(style.ruleWidthPt);
      const isMacroSection = lvl === "part" || lvl === "chapter";
      const vStyle = isMacroSection ? (style.visualStyle ?? "classic") : undefined;

      if (isMacroSection && vStyle && vStyle !== "classic") {
        if (vStyle === "giant-number") {
          const giantLabel =
            style.numbering === "none"
              ? ""
              : `{\\color{${numColorRef}}\\fontsize{42}{46}\\selectfont\\bfseries\\the${lvl}}`;
          const barPrefix =
            style.numbering === "none"
              ? ""
              : `{\\color{${ruleColorRef}}\\vrule width 1.5pt}\\hspace{0.7em}`;
          lines.push(
            `\\titleformat{\\${lvl}}[hang]{${fmtParts.join("")}}{${giantLabel}}{0.8em}{${barPrefix}}`,
          );
        } else if (vStyle === "color-banner") {
          const badgeLabel = rawLabelText
            ? `\\colorbox{${numColorRef}}{\\color{white}\\normalsize\\bfseries\\strut\\hspace{0.55em}${rawLabelText}\\hspace{0.55em}}`
            : "";
          lines.push(
            `\\titleformat{\\${lvl}}[display]{${fmtParts.join("")}}{${badgeLabel}}{0.7ex}{}[{\\color{${numColorRef}}\\titlerule[1.2pt]}]`,
          );
        } else if (vStyle === "double-rule") {
          const centeredFmt = fmtParts
            .filter((p) => p !== "\\raggedright" && p !== "\\filleft")
            .concat(fmtParts.includes("\\filcenter") ? [] : ["\\filcenter"])
            .join("");
          const topLabel = rawLabelText
            ? `{\\color{${numColorRef}}\\scshape\\large ${rawLabelText}}`
            : "";
          lines.push(
            `\\titleformat{\\${lvl}}[display]{${centeredFmt}}{${topLabel}}{0.8ex}{{\\color{${ruleColorRef}}\\titlerule[0.5pt]}\\vspace{0.6ex}}[{\\vspace{0.4ex}\\color{${ruleColorRef}}\\titlerule[1.2pt]\\vspace{1.5pt}\\titlerule[0.4pt]}]`,
          );
        } else if (vStyle === "academic-frame") {
          const frameLabel = rawLabelText
            ? `{\\color{${numColorRef}}\\footnotesize\\scshape\\enspace ${rawLabelText}\\enspace}`
            : "";
          lines.push(
            `\\titleformat{\\${lvl}}[frame]{${fmtParts.join("")}}{${frameLabel}}{8pt}{}`,
          );
        } else if (vStyle === "left-bar") {
          const barW = formatNum(Math.max(3, style.ruleWidthPt * 3));
          const numPart = rawLabelText
            ? `{\\color{${numColorRef}}${rawLabelText}}`
            : "";
          lines.push(
            `\\titleformat{\\${lvl}}[hang]{${fmtParts.join("")}}{{\\color{${numColorRef}}\\vrule width ${barW}pt}\\hspace{0.65em}${numPart}}{0.6em}{}`,
          );
        }
        lines.push(
          `\\titlespacing*{\\${lvl}}{0pt}{${formatNum(style.spaceBeforeEx)}ex}{${formatNum(style.spaceAfterEx)}ex}`,
        );
        continue;
      }

      if (lvl === "paragraph" || lvl === "subparagraph") {
        const pMode = style.paragraphHeadingMode ?? "runin";
        const pShape = pMode === "hang" ? "[hang]" : "[runin]";
        const pBefore =
          pMode === "accent"
            ? `{\\color{${numColorRef}}\\vrule width 2.2pt}\\hspace{0.45em}`
            : "";
        const pAfter = pMode === "hang" ? "" : "[.]";
        const pLabel = rawLabelText
          ? style.numberColor
            ? `{\\color{${numColorRef}}${rawLabelText}}`
            : rawLabelText
          : "";
        const pSep = rawLabelText ? "0.5em" : "0pt";
        lines.push(
          `\\titleformat{\\${lvl}}${pShape}{${fmtParts.join("")}}{${pLabel}}{${pSep}}{${pBefore}}${pAfter}`,
        );
        lines.push(
          `\\titlespacing*{\\${lvl}}{0pt}{${formatNum(style.spaceBeforeEx)}ex}{${pMode === "hang" ? `${formatNum(style.spaceAfterEx)}ex` : "0.8em"}}`,
        );
        continue;
      }

      const shapeOpt =
        style.rule === "framed"
          ? "[frame]"
          : lvl === "chapter" && config.headingsGranular?.chapterStyle
            ? `[${config.headingsGranular.chapterStyle}]`
            : lvl === "chapter"
              ? "[hang]"
              : lvl === "part"
                ? "[display]"
                : "";

      const labelExpr = rawLabelText
        ? style.numberColor
          ? `{\\color{${numColorRef}}${rawLabelText}}`
          : rawLabelText
        : "";
      const sepExpr = !rawLabelText
        ? "0pt"
        : style.rule === "framed"
          ? "6pt"
          : "0.6em";

      let beforeCode = "";
      let afterCodeOpt = "";
      if (style.rule === "bottom") {
        afterCodeOpt = `[{\\color{${ruleColorRef}}\\titlerule[${w}pt]}]`;
      } else if (style.rule === "top-bottom") {
        beforeCode = `{\\color{${ruleColorRef}}\\titlerule[${w}pt]}\\vspace{0.35ex}`;
        afterCodeOpt = `[{\\color{${ruleColorRef}}\\titlerule[${w}pt]}]`;
      } else if (style.rule === "left-bar") {
        const barW = formatNum(Math.max(2, style.ruleWidthPt * 2.5));
        beforeCode = `{\\color{${ruleColorRef}}\\vrule width ${barW}pt}\\hspace{0.55em}`;
      }

      lines.push(
        `\\titleformat{\\${lvl}}${shapeOpt}{${fmtParts.join("")}}{${labelExpr}}{${sepExpr}}{${beforeCode}}${afterCodeOpt}`,
      );
      lines.push(
        `\\titlespacing*{\\${lvl}}{0pt}{${formatNum(style.spaceBeforeEx)}ex}{${formatNum(style.spaceAfterEx)}ex}`,
      );
    }
  } else {
    const secColorRef = defineHeadingColorIfAny(
      "WathiqaSecHeading",
      overrides?.sectionHeading,
      "WathiqaPrimary",
    );
    const subsecColorRef = defineHeadingColorIfAny(
      "WathiqaSubsecHeading",
      overrides?.subsectionHeading,
      config.headingStyle === "accent-bar"
        ? "WathiqaPrimary!85!black"
        : config.headingStyle === "minimal"
          ? "WathiqaText"
          : "WathiqaAccent",
    );

    if (supportsChapters && overrides?.chapterHeading) {
      const chapColorRef = defineHeadingColorIfAny(
        "WathiqaChapHeading",
        overrides.chapterHeading,
        "WathiqaPrimary",
      );
      lines.push(
        `\\titleformat{\\chapter}[display]{${headFontCmd}\\huge\\bfseries\\color{${chapColorRef}}}{\\chaptertitlename\\ \\thechapter}{14pt}{\\Huge}`,
      );
    }

    if (config.headingStyle === "accent-bar" && flags.headingsMode !== "latex-default") {
      lines.push(
        `\\titleformat{\\section}{${headFontCmd}\\Large\\bfseries\\color{${secColorRef}}}{\\thesection}{0.6em}{}[{\\color{${ruleColorRef}}\\titlerule[1pt]}]`,
      );
      lines.push(
        `\\titleformat{\\subsection}{${headFontCmd}\\large\\bfseries\\color{${subsecColorRef}}}{\\thesubsection}{0.5em}{}`,
      );
    } else if (config.headingStyle === "minimal" || flags.headingsMode === "latex-default") {
      lines.push(
        `\\titleformat{\\section}{${headFontCmd}\\Large\\bfseries\\color{${secColorRef}}}{\\thesection}{0.6em}{}`,
      );
      lines.push(
        `\\titleformat{\\subsection}{${headFontCmd}\\large\\bfseries\\color{${subsecColorRef}}}{\\thesubsection}{0.5em}{}`,
      );
    } else {
      lines.push(
        `\\titleformat{\\section}{${headFontCmd}\\Large\\bfseries\\color{${secColorRef}}}{\\thesection}{0.6em}{}[{\\color{${ruleColorRef}}\\titlerule[0.5pt]}]`,
      );
      lines.push(
        `\\titleformat{\\subsection}{${headFontCmd}\\large\\bfseries\\color{${subsecColorRef}}}{\\thesubsection}{0.5em}{}`,
      );
    }

    if (overrides?.subsubsectionHeading) {
      const subsubRef = defineHeadingColorIfAny(
        "WathiqaSubsubHeading",
        overrides.subsubsectionHeading,
        "WathiqaMuted",
      );
      lines.push(
        `\\titleformat{\\subsubsection}{${headFontCmd}\\normalsize\\bfseries\\color{${subsubRef}}}{\\thesubsubsection}{0.5em}{}`,
      );
    }
  }

  if (flags.hasHeadingDecorations) {
    emitHeadingDecorationsLatex(ctx, lines);
  }

  if (flags.hasCustomTikzHeadings) {
    const tikzRes = transpileCustomTikzHeadingsLatex(
      config.customTikzHeadings,
      supportsChapters,
      config.secnumdepth,
    );
    if (tikzRes.latexLines.length > 0) {
      for (const p of tikzRes.packages) {
        packages.add(p);
      }
      lines.push("");
      lines.push("\\usepackage{tikz}");
      if (tikzRes.packages.includes("graphicx")) {
        lines.push("\\usepackage{graphicx}");
      }
      if (tikzRes.tikzLibraries.length > 0) {
        lines.push(`\\usetikzlibrary{${tikzRes.tikzLibraries.join(",")}}`);
      }
      lines.push(...tikzRes.latexLines);
    }
  }
  lines.push("");
}
