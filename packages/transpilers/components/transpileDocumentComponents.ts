import { buildEssentialAcademicPackagesBlock } from "../packages/autoPackageResolver.ts";
import { escapeLatexText } from "../pages/transpileVisualPage.ts";
import type { WathiqaThemeConfig } from "../theme/transpileTheme.ts";

export interface ThemeTocComponentConfig {
  enabled: boolean;
  tocDepth: number;
  secNumDepth: number;
  dottedLeaders: boolean;
  customTocTitle?: string;
}

export interface ThemeTablesComponentConfig {
  enabled: boolean;
  rowStretch: number;
  colSepPt: number;
  topBottomRulePt: number;
  midRulePt: number;
  ruleColor?: string;
}

export type CodeFrameStyle = "single" | "leftline" | "top-bottom" | "none";
export type CodeFontSize = "scriptsize" | "footnotesize" | "small";

export interface ThemeCodeBlocksComponentConfig {
  enabled: boolean;
  backgroundColor: string;
  borderColor: string;
  frameStyle: CodeFrameStyle;
  showLineNumbers: boolean;
  fontSize: CodeFontSize;
  keywordColor: string;
  commentColor: string;
  stringColor: string;
}

export type QuoteVisualStyle = "classic-indent" | "left-bar" | "shaded-box";
export type AbstractVisualStyle = "classic" | "framed" | "centered-rules";

export interface ThemeQuotesFootnotesComponentConfig {
  enabled: boolean;
  quoteStyle: QuoteVisualStyle;
  quoteAccentColor?: string;
  quoteItalic: boolean;
  footnoteRuleWidthFraction: number;
  footnoteRuleColor?: string;
  abstractStyle: AbstractVisualStyle;
}

export type EquationNumberingMode = "continuous" | "by-section" | "by-chapter";
export type BibtexAcademicStyle = "plain" | "unsrt" | "alpha" | "abbrv";

export interface ThemeEquationsBibComponentConfig {
  enabled: boolean;
  equationNumbering: EquationNumberingMode;
  displayMathSkipPt: number;
  boxedKeyEquationColor?: string;
  bibStyle: BibtexAcademicStyle;
}

export interface ThemeDocumentComponentsConfig {
  toc?: ThemeTocComponentConfig;
  tables?: ThemeTablesComponentConfig;
  codeBlocks?: ThemeCodeBlocksComponentConfig;
  quotesAndFootnotes?: ThemeQuotesFootnotesComponentConfig;
  equationsAndBib?: ThemeEquationsBibComponentConfig;
}

export interface AcademicTypographyAdvice {
  id: string;
  component: "colors" | "margins" | "paragraphs" | "tables" | "code";
  severity: "info" | "tip";
  message: string;
}

export type LocalComponentKind =
  | "code"
  | "quote"
  | "callout"
  | "boxed-equation"
  | "abstract";

export interface LocalComponentInsertSpec {
  kind: LocalComponentKind;
  title?: string;
  language?: string;
  accentColor?: string;
  backgroundColor?: string;
  content?: string;
}

export interface ProStarterDocumentSpec {
  docClass: "article" | "report" | "book";
  baseFontSizePt: 10 | 11 | 12;
  sidedness: "oneside" | "twoside";
  columns: "onecolumn" | "twocolumn";
  paper: "a4paper" | "letterpaper" | "b5paper";
  lang: "fr" | "en" | "ar";
  title: string;
  subtitle: string;
  author: string;
  institution: string;
  includeVisualCover: boolean;
  includeAbstract: boolean;
  includeToc: boolean;
  includeLofLot: boolean;
  includeSampleStructure: boolean;
  includeSampleComponents: boolean;
  includeBibliography: boolean;
  includeAppendices: boolean;
  bibStyle?: BibtexAcademicStyle;
}

function cleanHex6(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split("")
      .map((c) => `${c}${c}`)
      .join("")
      .toUpperCase();
  }
  return fallback.replace(/^#/, "").toUpperCase();
}

function clampNum(v: unknown, min: number, max: number, fb: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fb;
  return Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
}

function fmtNum(v: number): string {
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? `${r}` : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function sanitizeSafeLabel(raw: string | undefined, maxLen = 48): string {
  if (!raw) return "";
  return raw.replace(/[{}\\%#$^_~\r\n]/g, "").trim().slice(0, maxLen);
}

export function defaultTocComponent(): ThemeTocComponentConfig {
  return {
    enabled: false,
    tocDepth: 3,
    secNumDepth: 3,
    dottedLeaders: true,
  };
}

export function defaultTablesComponent(): ThemeTablesComponentConfig {
  return {
    enabled: false,
    rowStretch: 1.25,
    colSepPt: 6,
    topBottomRulePt: 0.9,
    midRulePt: 0.5,
  };
}

export function defaultCodeBlocksComponent(): ThemeCodeBlocksComponentConfig {
  return {
    enabled: false,
    backgroundColor: "#F8FAFC",
    borderColor: "#CBD5E1",
    frameStyle: "single",
    showLineNumbers: true,
    fontSize: "footnotesize",
    keywordColor: "#1E3A5F",
    commentColor: "#64748B",
    stringColor: "#0F766E",
  };
}

export function defaultQuotesFootnotesComponent(): ThemeQuotesFootnotesComponentConfig {
  return {
    enabled: false,
    quoteStyle: "left-bar",
    quoteItalic: true,
    footnoteRuleWidthFraction: 0.4,
    abstractStyle: "classic",
  };
}

export function defaultEquationsBibComponent(): ThemeEquationsBibComponentConfig {
  return {
    enabled: false,
    equationNumbering: "by-section",
    displayMathSkipPt: 10,
    bibStyle: "plain",
  };
}

export function parseDocumentComponentsConfig(
  raw: unknown,
  fallback?: ThemeDocumentComponentsConfig,
): ThemeDocumentComponentsConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fallback;
  }
  const r = raw as Record<string, unknown>;
  const out: ThemeDocumentComponentsConfig = {};

  if (r.toc && typeof r.toc === "object") {
    const t = r.toc as Record<string, unknown>;
    const fb = fallback?.toc ?? defaultTocComponent();
    const title = sanitizeSafeLabel(
      typeof t.customTocTitle === "string" ? t.customTocTitle : fb.customTocTitle,
    );
    out.toc = {
      enabled: typeof t.enabled === "boolean" ? t.enabled : fb.enabled,
      tocDepth: Math.round(clampNum(t.tocDepth, 0, 5, fb.tocDepth)),
      secNumDepth: Math.round(clampNum(t.secNumDepth, 0, 5, fb.secNumDepth)),
      dottedLeaders: typeof t.dottedLeaders === "boolean" ? t.dottedLeaders : fb.dottedLeaders,
      ...(title ? { customTocTitle: title } : {}),
    };
  } else if (fallback?.toc) {
    out.toc = fallback.toc;
  }

  if (r.tables && typeof r.tables === "object") {
    const tb = r.tables as Record<string, unknown>;
    const fb = fallback?.tables ?? defaultTablesComponent();
    const ruleColor =
      typeof tb.ruleColor === "string" && tb.ruleColor.trim()
        ? `#${cleanHex6(tb.ruleColor, "1E3A5F")}`
        : undefined;
    out.tables = {
      enabled: typeof tb.enabled === "boolean" ? tb.enabled : fb.enabled,
      rowStretch: clampNum(tb.rowStretch, 0.8, 2.5, fb.rowStretch),
      colSepPt: clampNum(tb.colSepPt, 2, 20, fb.colSepPt),
      topBottomRulePt: clampNum(tb.topBottomRulePt, 0.2, 4, fb.topBottomRulePt),
      midRulePt: clampNum(tb.midRulePt, 0.2, 3, fb.midRulePt),
      ...(ruleColor ? { ruleColor } : {}),
    };
  } else if (fallback?.tables) {
    out.tables = fallback.tables;
  }

  if (r.codeBlocks && typeof r.codeBlocks === "object") {
    const cb = r.codeBlocks as Record<string, unknown>;
    const fb = fallback?.codeBlocks ?? defaultCodeBlocksComponent();
    const frameStyle: CodeFrameStyle =
      cb.frameStyle === "single" ||
      cb.frameStyle === "leftline" ||
      cb.frameStyle === "top-bottom" ||
      cb.frameStyle === "none"
        ? cb.frameStyle
        : fb.frameStyle;
    const fontSize: CodeFontSize =
      cb.fontSize === "scriptsize" || cb.fontSize === "footnotesize" || cb.fontSize === "small"
        ? cb.fontSize
        : fb.fontSize;
    out.codeBlocks = {
      enabled: typeof cb.enabled === "boolean" ? cb.enabled : fb.enabled,
      backgroundColor: `#${cleanHex6(cb.backgroundColor as string | undefined, fb.backgroundColor)}`,
      borderColor: `#${cleanHex6(cb.borderColor as string | undefined, fb.borderColor)}`,
      frameStyle,
      showLineNumbers:
        typeof cb.showLineNumbers === "boolean" ? cb.showLineNumbers : fb.showLineNumbers,
      fontSize,
      keywordColor: `#${cleanHex6(cb.keywordColor as string | undefined, fb.keywordColor)}`,
      commentColor: `#${cleanHex6(cb.commentColor as string | undefined, fb.commentColor)}`,
      stringColor: `#${cleanHex6(cb.stringColor as string | undefined, fb.stringColor)}`,
    };
  } else if (fallback?.codeBlocks) {
    out.codeBlocks = fallback.codeBlocks;
  }

  if (r.quotesAndFootnotes && typeof r.quotesAndFootnotes === "object") {
    const qf = r.quotesAndFootnotes as Record<string, unknown>;
    const fb = fallback?.quotesAndFootnotes ?? defaultQuotesFootnotesComponent();
    const quoteStyle: QuoteVisualStyle =
      qf.quoteStyle === "classic-indent" ||
      qf.quoteStyle === "left-bar" ||
      qf.quoteStyle === "shaded-box"
        ? qf.quoteStyle
        : fb.quoteStyle;
    const abstractStyle: AbstractVisualStyle =
      qf.abstractStyle === "classic" ||
      qf.abstractStyle === "framed" ||
      qf.abstractStyle === "centered-rules"
        ? qf.abstractStyle
        : fb.abstractStyle;
    const quoteAccentColor =
      typeof qf.quoteAccentColor === "string" && qf.quoteAccentColor.trim()
        ? `#${cleanHex6(qf.quoteAccentColor, "1E3A5F")}`
        : undefined;
    const footnoteRuleColor =
      typeof qf.footnoteRuleColor === "string" && qf.footnoteRuleColor.trim()
        ? `#${cleanHex6(qf.footnoteRuleColor, "64748B")}`
        : undefined;
    out.quotesAndFootnotes = {
      enabled: typeof qf.enabled === "boolean" ? qf.enabled : fb.enabled,
      quoteStyle,
      ...(quoteAccentColor ? { quoteAccentColor } : {}),
      quoteItalic: typeof qf.quoteItalic === "boolean" ? qf.quoteItalic : fb.quoteItalic,
      footnoteRuleWidthFraction: clampNum(
        qf.footnoteRuleWidthFraction,
        0.1,
        1,
        fb.footnoteRuleWidthFraction,
      ),
      ...(footnoteRuleColor ? { footnoteRuleColor } : {}),
      abstractStyle,
    };
  } else if (fallback?.quotesAndFootnotes) {
    out.quotesAndFootnotes = fallback.quotesAndFootnotes;
  }

  if (r.equationsAndBib && typeof r.equationsAndBib === "object") {
    const eb = r.equationsAndBib as Record<string, unknown>;
    const fb = fallback?.equationsAndBib ?? defaultEquationsBibComponent();
    const equationNumbering: EquationNumberingMode =
      eb.equationNumbering === "continuous" ||
      eb.equationNumbering === "by-section" ||
      eb.equationNumbering === "by-chapter"
        ? eb.equationNumbering
        : fb.equationNumbering;
    const bibStyle: BibtexAcademicStyle =
      eb.bibStyle === "plain" ||
      eb.bibStyle === "unsrt" ||
      eb.bibStyle === "alpha" ||
      eb.bibStyle === "abbrv"
        ? eb.bibStyle
        : fb.bibStyle;
    const boxedKeyEquationColor =
      typeof eb.boxedKeyEquationColor === "string" && eb.boxedKeyEquationColor.trim()
        ? `#${cleanHex6(eb.boxedKeyEquationColor, "1E3A5F")}`
        : undefined;
    out.equationsAndBib = {
      enabled: typeof eb.enabled === "boolean" ? eb.enabled : fb.enabled,
      equationNumbering,
      displayMathSkipPt: clampNum(eb.displayMathSkipPt, 2, 28, fb.displayMathSkipPt),
      ...(boxedKeyEquationColor ? { boxedKeyEquationColor } : {}),
      bibStyle,
    };
  } else if (fallback?.equationsAndBib) {
    out.equationsAndBib = fallback.equationsAndBib;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Emits clean, TeX-Live-standard LaTeX lines for all enabled document components.
 */
export function emitDocumentComponentsLatex(
  components: ThemeDocumentComponentsConfig | undefined,
  supportsChapters: boolean,
  packagesUsed: Set<string>,
): string[] {
  if (!components) return [];
  const lines: string[] = [];

  // 1. Sommaire / TOC / LOF / LOT
  if (components.toc?.enabled) {
    const toc = components.toc;
    lines.push("% --- Composant : Sommaire & Profondeur de numérotation ---");
    lines.push(`\\setcounter{tocdepth}{${toc.tocDepth}}`);
    lines.push(`\\setcounter{secnumdepth}{${toc.secNumDepth}}`);
    if (!toc.dottedLeaders) {
      lines.push("\\makeatletter\\renewcommand{\\@dotsep}{10000}\\makeatother");
    }
    if (toc.customTocTitle) {
      lines.push(
        `\\AtBeginDocument{\\renewcommand{\\contentsname}{${toc.customTocTitle}}}`,
      );
    }
    lines.push("");
  }

  // 2. Tableaux globaux (`booktabs` / `colortbl`)
  if (components.tables?.enabled) {
    const tb = components.tables;
    packagesUsed.add("booktabs");
    lines.push("% --- Composant : Tableaux académiques (booktabs) ---");
    lines.push("\\usepackage{booktabs}");
    lines.push(`\\renewcommand{\\arraystretch}{${fmtNum(tb.rowStretch)}}`);
    lines.push(`\\setlength{\\tabcolsep}{${fmtNum(tb.colSepPt)}pt}`);
    lines.push(`\\setlength{\\heavyrulewidth}{${fmtNum(tb.topBottomRulePt)}pt}`);
    lines.push(`\\setlength{\\lightrulewidth}{${fmtNum(tb.midRulePt)}pt}`);
    if (tb.ruleColor) {
      packagesUsed.add("colortbl");
      const hex6 = cleanHex6(tb.ruleColor, "1E3A5F");
      lines.push("\\usepackage{colortbl}");
      lines.push(`\\definecolor{WathiqaTableRule}{HTML}{${hex6}}`);
      lines.push("\\arrayrulecolor{WathiqaTableRule}");
    }
    lines.push("");
  }

  // 3. Blocs de code (`listings`)
  if (components.codeBlocks?.enabled) {
    const cb = components.codeBlocks;
    packagesUsed.add("listings");
    lines.push("% --- Composant : Blocs de code (listings) ---");
    lines.push("\\usepackage{listings}");
    lines.push(`\\definecolor{WathiqaCodeBg}{HTML}{${cleanHex6(cb.backgroundColor, "F8FAFC")}}`);
    lines.push(`\\definecolor{WathiqaCodeBorder}{HTML}{${cleanHex6(cb.borderColor, "CBD5E1")}}`);
    lines.push(`\\definecolor{WathiqaCodeKw}{HTML}{${cleanHex6(cb.keywordColor, "1E3A5F")}}`);
    lines.push(`\\definecolor{WathiqaCodeCom}{HTML}{${cleanHex6(cb.commentColor, "64748B")}}`);
    lines.push(`\\definecolor{WathiqaCodeStr}{HTML}{${cleanHex6(cb.stringColor, "0F766E")}}`);
    const frameExpr =
      cb.frameStyle === "top-bottom"
        ? "tb"
        : cb.frameStyle === "leftline"
          ? "l"
          : cb.frameStyle;
    const numsExpr = cb.showLineNumbers ? "numbers=left, numberstyle=\\tiny\\color{WathiqaCodeCom}, " : "numbers=none, ";
    lines.push(
      `\\lstset{backgroundcolor=\\color{WathiqaCodeBg}, rulecolor=\\color{WathiqaCodeBorder}, frame=${frameExpr}, ${numsExpr}basicstyle=\\ttfamily\\${cb.fontSize}, keywordstyle=\\bfseries\\color{WathiqaCodeKw}, commentstyle=\\itshape\\color{WathiqaCodeCom}, stringstyle=\\color{WathiqaCodeStr}, breaklines=true, tabsize=2, showstringspaces=false}`,
    );
    lines.push("");
  }

  // 4. Citations (`quote`), Notes de bas de page & `Abstract`
  if (components.quotesAndFootnotes?.enabled) {
    const qf = components.quotesAndFootnotes;
    lines.push("% --- Composant : Citations, Notes de bas de page & Abstract ---");
    const qColorHex = cleanHex6(qf.quoteAccentColor, "1E3A5F");
    lines.push(`\\definecolor{WathiqaQuoteAccent}{HTML}{${qColorHex}}`);
    const qIt = qf.quoteItalic ? "\\itshape" : "";
    if (qf.quoteStyle === "left-bar") {
      packagesUsed.add("tcolorbox");
      lines.push("\\usepackage{tcolorbox}");
      lines.push(
        `\\renewenvironment{quote}{\\begin{tcolorbox}[colback=white, colframe=WathiqaQuoteAccent, leftrule=2.5pt, rightrule=0pt, toprule=0pt, bottomrule=0pt, arc=0mm, outer arc=0mm, left=8pt, right=4pt, top=2pt, bottom=2pt]${qIt}}{\\end{tcolorbox}}`,
      );
    } else if (qf.quoteStyle === "shaded-box") {
      packagesUsed.add("tcolorbox");
      lines.push("\\usepackage{tcolorbox}");
      lines.push(
        `\\renewenvironment{quote}{\\begin{tcolorbox}[colback=WathiqaQuoteAccent!6!white, colframe=WathiqaQuoteAccent!45!white, boxrule=0.5pt, arc=1.5mm, left=8pt, right=8pt, top=5pt, bottom=5pt]${qIt}}{\\end{tcolorbox}}`,
      );
    } else if (qf.quoteItalic) {
      lines.push("\\let\\wathiqaOrigQuote\\quote\\let\\endwathiqaOrigQuote\\endquote");
      lines.push("\\renewenvironment{quote}{\\wathiqaOrigQuote\\itshape}{\\endwathiqaOrigQuote}");
    }

    const fnColorHex = cleanHex6(qf.footnoteRuleColor, "64748B");
    lines.push(`\\definecolor{WathiqaFootnoteRule}{HTML}{${fnColorHex}}`);
    lines.push(
      `\\renewcommand{\\footnoterule}{\\kern-3pt{\\color{WathiqaFootnoteRule}\\hrule width ${fmtNum(qf.footnoteRuleWidthFraction)}\\columnwidth height 0.4pt}\\kern 2.6pt}`,
    );

    if (qf.abstractStyle === "framed") {
      packagesUsed.add("tcolorbox");
      if (qf.quoteStyle === "classic-indent") {
        lines.push("\\usepackage{tcolorbox}");
      }
      lines.push(
        "\\AtBeginDocument{\\ifdefined\\abstract\\renewenvironment{abstract}{\\begin{tcolorbox}[colback=WathiqaQuoteAccent!4!white, colframe=WathiqaQuoteAccent, boxrule=0.6pt, arc=1mm, title={\\bfseries\\abstractname}, coltitle=white, colbacktitle=WathiqaQuoteAccent]}{\\end{tcolorbox}}\\fi}",
      );
    } else if (qf.abstractStyle === "centered-rules") {
      lines.push(
        "\\AtBeginDocument{\\ifdefined\\abstract\\renewenvironment{abstract}{\\par\\vspace{1ex}\\noindent{\\color{WathiqaQuoteAccent}\\hrule height 0.7pt}\\vspace{0.6ex}\\begin{center}\\bfseries\\abstractname\\end{center}\\small\\quotation}{\\endquotation\\noindent{\\color{WathiqaQuoteAccent}\\hrule height 0.7pt}\\vspace{1ex}\\par}\\fi}",
      );
    }
    lines.push("");
  }

  // 5. Équations (`amsmath`) & Bibliographie
  if (components.equationsAndBib?.enabled) {
    const eb = components.equationsAndBib;
    packagesUsed.add("amsmath");
    lines.push("% --- Composant : Équations (amsmath) & Bibliographie ---");
    lines.push("\\usepackage{amsmath}");
    if (eb.equationNumbering === "by-chapter" && supportsChapters) {
      lines.push("\\numberwithin{equation}{chapter}");
    } else if (eb.equationNumbering === "by-section") {
      lines.push("\\numberwithin{equation}{section}");
    }
    const sk = fmtNum(eb.displayMathSkipPt);
    lines.push(
      `\\AtBeginDocument{\\setlength{\\abovedisplayskip}{${sk}pt}\\setlength{\\belowdisplayskip}{${sk}pt}}`,
    );
    const eqHex = cleanHex6(eb.boxedKeyEquationColor, "1E3A5F");
    lines.push(`\\definecolor{WathiqaEqBox}{HTML}{${eqHex}}`);
    lines.push(
      "\\newcommand{\\wathiqaboxeq}[1]{\\setlength{\\fboxsep}{5pt}\\fcolorbox{WathiqaEqBox}{WathiqaEqBox!5!white}{$\\displaystyle #1$}}",
    );
    lines.push(`\\newcommand{\\wathiqabibstyle}{${eb.bibStyle}}`);
    lines.push("");
  }

  return lines;
}

function relativeLuminance(hex6: string): number {
  const c = cleanHex6(hex6, "000000");
  const rgb = [
    parseInt(c.slice(0, 2), 16) / 255,
    parseInt(c.slice(2, 4), 16) / 255,
    parseInt(c.slice(4, 6), 16) / 255,
  ].map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Non-blocking typographic advisor ensuring professional LaTeX legibility
 * while preserving 100% user freedom.
 */
export function evaluateAcademicTypographyAdvice(
  config: WathiqaThemeConfig,
  components?: ThemeDocumentComponentsConfig,
): AcademicTypographyAdvice[] {
  const tips: AcademicTypographyAdvice[] = [];

  const bg = config.colorOverrides?.pageBackground ?? "#FFFFFF";
  const fg = config.colorOverrides?.bodyText ?? config.palette.text;
  const bodyContrast = contrastRatio(bg, fg);
  if (bodyContrast < 4.5) {
    tips.push({
      id: "low-body-contrast",
      component: "colors",
      severity: "tip",
      message: `Contraste texte/fond faible (${bodyContrast.toFixed(1)}:1 < 4.5:1 recommandé pour l'impression académique).`,
    });
  }

  if (config.customMarginsEnabled) {
    const m = config.marginsCm;
    if (m.left < 1.5 || m.right < 1.5 || m.top < 1.5 || m.bottom < 1.5) {
      tips.push({
        id: "narrow-margins",
        component: "margins",
        severity: "tip",
        message: "Marges < 1.5 cm : risque de coupure à l'impression ou à la reliure universitaire.",
      });
    }
  }

  const stretch = config.typography?.customLineStretch;
  if (stretch !== undefined && (stretch < 1.0 || stretch > 2.1)) {
    tips.push({
      id: "extreme-line-stretch",
      component: "paragraphs",
      severity: "info",
      message: "En typographie académique LaTeX, un interligne entre 1.05 et 1.5 offre la meilleure lecture.",
    });
  }

  if (components?.tables?.enabled && components.tables.rowStretch < 1.08) {
    tips.push({
      id: "tight-tables",
      component: "tables",
      severity: "info",
      message: "Un espacement de lignes ≥ 1.15 aère les tableaux booktabs professionnels.",
    });
  }

  if (components?.codeBlocks?.enabled) {
    const codeRatio = contrastRatio(
      components.codeBlocks.backgroundColor,
      components.codeBlocks.keywordColor,
    );
    if (codeRatio < 3.5) {
      tips.push({
        id: "low-code-contrast",
        component: "code",
        severity: "tip",
        message: `Contraste mots-clés/fond du code un peu faible (${codeRatio.toFixed(1)}:1).`,
      });
    }
  }

  return tips;
}

/**
 * Generates a locally customized LaTeX snippet for a single component instance
 * (Double-level customization: Global theme + Local override!).
 */
export function transpileLocalComponentSnippet(spec: LocalComponentInsertSpec): {
  latex: string;
  requiredPackages: string[];
} {
  const accentHex = cleanHex6(spec.accentColor, "1E3A5F");
  const bgHex = cleanHex6(spec.backgroundColor, "F8FAFC");

  if (spec.kind === "code") {
    const lang = sanitizeSafeLabel(spec.language, 20) || "Python";
    const body = spec.content ?? "def calculer(x):\n    return x * 2";
    return {
      requiredPackages: ["listings", "xcolor"],
      latex: [
        "\\begingroup",
        `\\definecolor{WathiqaLocCodeBg}{HTML}{${bgHex}}`,
        `\\definecolor{WathiqaLocCodeAcc}{HTML}{${accentHex}}`,
        `\\begin{lstlisting}[language=${lang}, backgroundcolor=\\color{WathiqaLocCodeBg}, rulecolor=\\color{WathiqaLocCodeAcc}, frame=single, keywordstyle=\\bfseries\\color{WathiqaLocCodeAcc}]`,
        body,
        "\\end{lstlisting}",
        "\\endgroup",
      ].join("\n"),
    };
  }

  if (spec.kind === "quote") {
    const body =
      spec.content ??
      "« La clarté typographique est la politesse de l'écriture scientifique. »";
    return {
      requiredPackages: ["tcolorbox", "xcolor"],
      latex: [
        "\\begingroup",
        `\\definecolor{WathiqaLocQuote}{HTML}{${accentHex}}`,
        "\\begin{tcolorbox}[colback=white, colframe=WathiqaLocQuote, leftrule=2.6pt, rightrule=0pt, toprule=0pt, bottomrule=0pt, arc=0mm, outer arc=0mm, left=8pt, right=4pt, top=2pt, bottom=2pt]",
        `\\itshape ${body}`,
        "\\end{tcolorbox}",
        "\\endgroup",
      ].join("\n"),
    };
  }

  if (spec.kind === "boxed-equation") {
    const eq = spec.content ?? "\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}";
    return {
      requiredPackages: ["amsmath", "xcolor"],
      latex: [
        "\\begin{equation}",
        `  \\definecolor{WathiqaLocEq}{HTML}{${accentHex}}\\definecolor{WathiqaLocEqBg}{HTML}{${bgHex}}\\setlength{\\fboxsep}{6pt}\\fcolorbox{WathiqaLocEq}{WathiqaLocEqBg}{$\\displaystyle ${eq}$}`,
        "\\end{equation}",
      ].join("\n"),
    };
  }

  if (spec.kind === "abstract") {
    const title = sanitizeSafeLabel(spec.title, 40) || "Résumé";
    const body = spec.content ?? "Synthèse claire de la problématique, de la méthode et des résultats.";
    return {
      requiredPackages: ["tcolorbox", "xcolor"],
      latex: [
        "\\begingroup",
        `\\definecolor{WathiqaLocAbs}{HTML}{${accentHex}}`,
        `\\definecolor{WathiqaLocAbsBg}{HTML}{${bgHex}}`,
        `\\begin{tcolorbox}[colback=WathiqaLocAbsBg, colframe=WathiqaLocAbs, boxrule=0.6pt, arc=1mm, title={\\bfseries ${title}}, coltitle=white, colbacktitle=WathiqaLocAbs]`,
        body,
        "\\end{tcolorbox}",
        "\\endgroup",
      ].join("\n"),
    };
  }

  // callout
  const title = sanitizeSafeLabel(spec.title, 48) || "Remarque importante";
  const body = spec.content ?? "Contenu de l'encadré personnalisé localement.";
  return {
    requiredPackages: ["tcolorbox", "xcolor"],
    latex: [
      "\\begingroup",
      `\\definecolor{WathiqaLocBox}{HTML}{${accentHex}}`,
      `\\definecolor{WathiqaLocBoxBg}{HTML}{${bgHex}}`,
      `\\begin{tcolorbox}[colback=WathiqaLocBoxBg, colframe=WathiqaLocBox, boxrule=0.7pt, arc=1.5mm, title={\\bfseries ${title}}]`,
      body,
      "\\end{tcolorbox}",
      "\\endgroup",
    ].join("\n"),
  };
}

/**
 * Builds a complete, professional, ready-to-compile LaTeX starter document
 * configured from second 0 ("Nouveau Document Pro").
 */
export function generateProLatexStarterDocument(spec: ProStarterDocumentSpec): string {
  const opts: string[] = [
    `${spec.baseFontSizePt}pt`,
    spec.paper,
    spec.sidedness,
  ];
  if (spec.columns === "twocolumn") {
    opts.push("twocolumn");
  }

  const hasChapters = spec.docClass === "report" || spec.docClass === "book";
  const lines: string[] = [
    `\\documentclass[${opts.join(",")}]{${spec.docClass}}`,
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    ...buildEssentialAcademicPackagesBlock({ includeHyperref: false }),
    "\\input{wathiqa-theme.tex}",
    "\\makeatletter",
    "\\@ifpackageloaded{hyperref}{}{\\usepackage{hyperref}}",
    "\\makeatother",
    "",
  ];

  const safeTitle = escapeLatexText(spec.title.trim() || "Titre du Document Académique");
  const safeSub = escapeLatexText(spec.subtitle.trim());
  const fullTitle = safeSub
    ? `${safeTitle} \\\\[0.4em] {\\large ${safeSub}}`
    : safeTitle;
  const safeAuthor = escapeLatexText(spec.author.trim() || "Prénom NOM");
  const safeInst = escapeLatexText(spec.institution.trim());
  lines.push(`\\title{${fullTitle}}`);
  lines.push(
    `\\author{${safeAuthor}${
      safeInst ? ` \\\\ \\small ${safeInst}` : ""
    }}`,
  );
  lines.push("\\date{\\today}");
  lines.push("");
  lines.push("\\begin{document}");
  lines.push("");

  if (spec.includeVisualCover) {
    lines.push("\\input{.wathiqa/wathiqa-page-cover.tex}");
    lines.push("");
  } else {
    lines.push("\\maketitle");
    lines.push("");
  }

  if (spec.includeAbstract) {
    if (spec.docClass === "book") {
      lines.push("\\chapter*{Résumé}");
      lines.push("Présentez ici le contexte, la méthodologie et les contributions majeures de votre ouvrage.");
    } else {
      lines.push("\\begin{abstract}");
      lines.push("Présentez ici le contexte, la méthodologie et les contributions majeures de votre étude.");
      lines.push("\\end{abstract}");
    }
    lines.push("");
  }

  if (spec.includeToc) {
    lines.push("\\tableofcontents");
    if (hasChapters) lines.push("\\clearpage");
    lines.push("");
  }

  if (spec.includeLofLot) {
    lines.push("\\listoffigures");
    lines.push("\\listoftables");
    if (hasChapters) lines.push("\\clearpage");
    lines.push("");
  }

  if (spec.includeSampleStructure) {
    if (hasChapters) {
      lines.push("\\part{Cadre Théorique \\& État de l'Art}");
      lines.push("");
      lines.push("\\chapter{Introduction Générale}");
    }
    lines.push("\\section{Contexte et Problématique}");
    lines.push(
      "Ce document académique est structuré dès sa création selon les règles typographiques professionnelles de LaTeX tout en restant intégralement personnalisable.",
    );
    lines.push("");
    lines.push("\\subsection{Objectifs Scientifiques}");
    lines.push(
      "Chaque composant (titres, paragraphes, tableaux, code, citations, équations) peut être ajusté globalement ou localement.",
    );
    lines.push("");
  }

  if (spec.includeSampleComponents) {
    lines.push("\\section{Exemples de Composants Académiques}");
    lines.push("");
    lines.push("\\begin{quote}");
    lines.push("« La rigueur de la mise en page soutient la clarté de la démonstration. »");
    lines.push("\\end{quote}");
    lines.push("");
    lines.push("\\begin{table}[htbp]");
    lines.push("  \\centering");
    lines.push("  \\caption{Synthèse comparative des performances}");
    lines.push("  \\begin{tabular}{lcc}");
    lines.push("    \\toprule");
    lines.push("    Méthode & Précision (\\%) & Temps (ms) \\\\");
    lines.push("    \\midrule");
    lines.push("    Référence classique & 91.4 & 18.2 \\\\");
    lines.push("    Approche proposée & \\textbf{96.8} & \\textbf{11.5} \\\\");
    lines.push("    \\bottomrule");
    lines.push("  \\end{tabular}");
    lines.push("\\end{table}");
    lines.push("");
    lines.push("\\begin{equation}");
    lines.push("  \\mathcal{L}(\\theta) = \\sum_{i=1}^{N} \\ell\\bigl(f_\\theta(x_i), y_i\\bigr) + \\lambda \\|\\theta\\|_2^2");
    lines.push("\\end{equation}");
    lines.push("");
  }

  if (spec.includeAppendices) {
    lines.push("\\appendix");
    if (hasChapters) {
      lines.push("\\chapter{Données \\& Protocoles Complémentaires}");
    } else {
      lines.push("\\section{Données \\& Protocoles Complémentaires}");
    }
    lines.push("Détails expérimentaux supplémentaires placés en annexe.");
    lines.push("");
  }

  if (spec.includeBibliography) {
    lines.push("\\begin{thebibliography}{9}");
    lines.push("\\bibitem{knuth1984}");
    lines.push("  Donald E. Knuth, \\emph{The \\TeX{}book}, Addison-Wesley, 1984.");
    lines.push("\\bibitem{lamport1994}");
    lines.push("  Leslie Lamport, \\emph{\\LaTeX: A Document Preparation System}, 2nd ed., 1994.");
    lines.push("\\end{thebibliography}");
    lines.push("");
  }

  lines.push("\\end{document}");
  return `${lines.join("\n")}\n`;
}
