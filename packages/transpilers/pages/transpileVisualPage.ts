import {
  verifyGeneratedLatex,
  wrapGeneratedLatex,
  type GeneratedHeaderCheck,
} from "../hash/guard.ts";
import {
  LATEX_ORIGINAL_MAIN_FONT,
  normalizeHexColor,
} from "../theme/transpileTheme.ts";

export type VisualPageRole = "cover" | "free";
export type VisualPagePaperFormat = "a4" | "letter";
export type VisualTextAlign = "left" | "center" | "right";
export type VisualTextDirection = "ltr" | "rtl";
export type VisualLineOrientation = "horizontal" | "vertical";
export type VisualStrokeStyle = "solid" | "dashed" | "dotted" | "double";
export type VisualPageTemplateId =
  | "pfe-dual-logo"
  | "thesis-classic"
  | "internship-report"
  | "blank";

export interface VisualPageElementBase {
  id: string;
  label?: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  locked?: boolean;
}

export type VisualImageShape = "rect" | "circle";

export interface VisualImageElement extends VisualPageElementBase {
  type: "image";
  src: string;
  keepAspectRatio: boolean;
  opacity: number;
  rotationDeg?: number;
  shape?: VisualImageShape;
  naturalAspectRatio?: number;
  borderColor?: string | null;
  borderWidthPt?: number;
  cornerRadiusMm?: number;
}

export interface VisualTextElement extends VisualPageElementBase {
  type: "text";
  content: string;
  fontFamily: string;
  fontSizePt: number;
  lineHeightFactor: number;
  bold: boolean;
  italic: boolean;
  uppercase?: boolean;
  color: string;
  align: VisualTextAlign;
  direction: VisualTextDirection;
  backgroundColor?: string | null;
  borderColor?: string | null;
  borderWidthPt?: number;
  paddingMm?: number;
}

export interface VisualLineElement extends VisualPageElementBase {
  type: "line";
  orientation: VisualLineOrientation;
  color: string;
  thicknessPt: number;
  style: VisualStrokeStyle;
}

export interface VisualBoxElement extends VisualPageElementBase {
  type: "box";
  fillColor: string | null;
  fillOpacity: number;
  borderColor: string | null;
  borderWidthPt: number;
  cornerRadiusMm: number;
  borderStyle: VisualStrokeStyle;
}

export interface VisualRawLatexElement extends VisualPageElementBase {
  type: "rawLatex";
  latex: string;
  align: VisualTextAlign;
  color: string;
  fontSizePt: number;
}

export type VisualPageElement =
  | VisualImageElement
  | VisualTextElement
  | VisualLineElement
  | VisualBoxElement
  | VisualRawLatexElement;

export interface VisualPageSpec {
  schemaVersion: 1;
  id: string;
  name: string;
  role: VisualPageRole;
  paperFormat: VisualPagePaperFormat;
  backgroundColor: string;
  gridStepMm: number;
  elements: VisualPageElement[];
}

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
}

export interface VisualPageProtectionReport {
  status: "missing" | "untouched" | "modified_manually" | "unmanaged_file";
  check: GeneratedHeaderCheck | null;
  canOverwriteSilently: boolean;
}

export interface SmartGuideLine {
  axis: "x" | "y";
  positionMm: number;
  kind: "page-center" | "element-edge" | "element-center" | "between-pair";
  label?: string;
  spanStartMm?: number;
  spanEndMm?: number;
}

export interface SmartSnapResult {
  xMm: number;
  yMm: number;
  guides: SmartGuideLine[];
  snappedX: boolean;
  snappedY: boolean;
}

export interface SmartSnapOptions {
  snapToGrid: boolean;
  gridStepMm: number;
  snapToGuides: boolean;
  toleranceMm?: number;
}

export function getPaperDimensionsMm(format: VisualPagePaperFormat): PaperDimensionsMm {
  if (format === "letter") {
    return { widthMm: 215.9, heightMm: 279.4 };
  }
  return { widthMm: 210, heightMm: 297 };
}

export function sanitizeVisualPageId(raw: string, fallback = "cover"): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
  return cleaned || fallback;
}

export function sanitizeDocStem(docPathOrName?: string | null, fallback = "document"): string {
  if (!docPathOrName || !docPathOrName.trim()) return fallback;
  const base = docPathOrName.replace(/\\/g, "/").split("/").pop() ?? "";
  const withoutExt = base.replace(/\.tex$/i, "");
  const cleaned = withoutExt
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
  return cleaned || fallback;
}

export function getThemeTexRelPath(docPathOrName?: string | null): string {
  if (!docPathOrName || !docPathOrName.trim()) return "wathiqa-theme.tex";
  const stem = sanitizeDocStem(docPathOrName);
  return `${stem}/${stem}-theme.tex`;
}

export function getThemeJsonRelPath(docPathOrName?: string | null): string {
  if (!docPathOrName || !docPathOrName.trim()) return ".wathiqa/theme.json";
  const stem = sanitizeDocStem(docPathOrName);
  return `${stem}/theme.json`;
}

export function getVisualPageTexRelPath(
  pageId: string,
  docPathOrName?: string | null,
): string {
  const safe = sanitizeVisualPageId(pageId);
  if (docPathOrName && docPathOrName.trim()) {
    const stem = sanitizeDocStem(docPathOrName);
    return safe === "cover"
      ? `${stem}/${stem}-cover.tex`
      : `${stem}/${stem}-page-${safe}.tex`;
  }
  return `.wathiqa/wathiqa-page-${safe}.tex`;
}

export function getVisualPageJsonRelPath(
  pageId: string,
  docPathOrName?: string | null,
): string {
  const safe = sanitizeVisualPageId(pageId);
  if (docPathOrName && docPathOrName.trim()) {
    const stem = sanitizeDocStem(docPathOrName);
    return `${stem}/pages/${safe}.json`;
  }
  return `.wathiqa/pages/${safe}.json`;
}

/**
 * Rewrites cover, visual page, theme, and images `\input` / `\includegraphics`
 * paths inside a `.tex` document to the folder named after `nextDocPathOrName`.
 * Supports migrating both legacy `.wathiqa/` / `wathiqa-theme.tex` and previous `<old>/` folders.
 */
export function rewriteDocumentSupportPaths(
  texSource: string,
  nextDocPathOrName: string,
): string {
  const nextStem = sanitizeDocStem(nextDocPathOrName);
  let next = texSource;
  // Cover input (legacy or previous <old>/<old>-cover.tex)
  next = next.replace(
    /\\input\s*\{\s*(?:\.wathiqa\/wathiqa-page-cover\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-cover\.tex)\s*\}/g,
    `\\input{${nextStem}/${nextStem}-cover.tex}`,
  );
  // Additional visual page inputs
  next = next.replace(
    /\\input\s*\{\s*(?:\.wathiqa\/wathiqa-page-([a-z0-9_-]+)\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-page-([a-z0-9_-]+)\.tex)\s*\}/gi,
    (_m, legacyId?: string, newId?: string) => {
      const id = sanitizeVisualPageId(legacyId ?? newId ?? "page");
      return id === "cover"
        ? `\\input{${nextStem}/${nextStem}-cover.tex}`
        : `\\input{${nextStem}/${nextStem}-page-${id}.tex}`;
    },
  );
  // Theme input (legacy or previous <old>/<old>-theme.tex)
  next = next.replace(
    /\\input\s*\{\s*(?:(?:\.wathiqa\/)?wathiqa-theme\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-theme\.tex)\s*\}/g,
    `\\input{${nextStem}/${nextStem}-theme.tex}`,
  );
  // Image paths inside <old>/images/ or images/
  next = next.replace(
    /(\\(?:includegraphics|node)(?:\[[^\]]*\])?\{)(?:[a-zA-Z0-9_-]+\/)?images\/([^}]+)\}/g,
    (_m, prefix: string, file: string) => `${prefix}${nextStem}/images/${file}}`,
  );
  return next;
}

function roundMm(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function fmtMm(value: number): string {
  const rounded = roundMm(value);
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function fmtPt(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0.1, Math.min(200, value)) : 10;
  const rounded = Math.round(safe * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeRotationDeg(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  let deg = ((value + 180) % 360 + 360) % 360 - 180;
  if (Object.is(deg, -0) || Math.abs(deg) < 0.05) return 0;
  if (Math.abs(deg + 180) < 0.05) deg = 180;
  return Math.round(deg * 10) / 10;
}

function fmtDeg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded) < 0.05) return "0";
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1).replace(/\.0$/, "");
}

/**
 * Calcule la largeur/hauteur (mm) conservant le ratio exact d'une image
 * dans une boîte cible (maxWidthMm × maxHeightMm).
 */
export function fitSizeToAspectRatio(
  naturalWidth: number,
  naturalHeight: number,
  maxWidthMm: number,
  maxHeightMm: number,
): { widthMm: number; heightMm: number; aspectRatio: number } {
  const safeMaxW = Math.max(4, Number.isFinite(maxWidthMm) ? maxWidthMm : 36);
  const safeMaxH = Math.max(4, Number.isFinite(maxHeightMm) ? maxHeightMm : 36);
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return {
      widthMm: roundMm(safeMaxW),
      heightMm: roundMm(safeMaxH),
      aspectRatio: safeMaxW / safeMaxH,
    };
  }
  const aspectRatio = naturalWidth / naturalHeight;
  const boxRatio = safeMaxW / safeMaxH;
  let widthMm: number;
  let heightMm: number;
  if (aspectRatio >= boxRatio) {
    widthMm = safeMaxW;
    heightMm = safeMaxW / aspectRatio;
  } else {
    heightMm = safeMaxH;
    widthMm = safeMaxH * aspectRatio;
  }
  return {
    widthMm: roundMm(Math.max(4, widthMm)),
    heightMm: roundMm(Math.max(4, heightMm)),
    aspectRatio,
  };
}

export function escapeLatexText(raw: string): string {
  return raw
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([#$%&_{}])/g, "\\$1")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/~/g, "\\textasciitilde{}");
}

function sanitizeLatexFontName(fontName: string): string {
  return fontName.replace(/[{}\\%#$^_~]/g, "").trim();
}

function sanitizeGraphicPath(src: string): string {
  return src.replace(/\\/g, "/").replace(/[{}\r\n]/g, "").trim();
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

function strokeStyleToTikz(style: VisualStrokeStyle): string {
  switch (style) {
    case "dashed":
      return "dashed";
    case "dotted":
      return "dotted";
    case "double":
      return "double";
    default:
      return "solid";
  }
}

export function checkVisualPageFileProtection(
  existingTexContent: string | null
): VisualPageProtectionReport {
  if (existingTexContent === null) {
    return { status: "missing", check: null, canOverwriteSilently: true };
  }
  const check = verifyGeneratedLatex(existingTexContent);
  if (!check.hasHeader) {
    return { status: "unmanaged_file", check, canOverwriteSilently: false };
  }
  if (check.isUntouched) {
    return { status: "untouched", check, canOverwriteSilently: true };
  }
  return { status: "modified_manually", check, canOverwriteSilently: false };
}

/**
 * Transpiles a VisualPageSpec into 1:1 millimeter-accurate TikZ overlay LaTeX
 * wrapped with the Wathiqa SHA-256 hash protection header.
 */
export function transpileVisualPageToLatex(spec: VisualPageSpec): string {
  const safeId = sanitizeVisualPageId(spec.id);
  const paper = getPaperDimensionsMm(spec.paperFormat);
  const colorMap = new Map<string, string>();
  const colorDefs: string[] = [];

  const registerColor = (hex: string | null | undefined, fallback = "111827"): string => {
    const hex6 = normalizeHexColor(hex ?? fallback, fallback).replace(/^#/, "").toUpperCase();
    const existing = colorMap.get(hex6);
    if (existing) return existing;
    const name = `wathiqapgC${colorMap.size + 1}`;
    colorMap.set(hex6, name);
    colorDefs.push(`\\definecolor{${name}}{HTML}{${hex6}}`);
    return name;
  };

  const bgHex6 = normalizeHexColor(spec.backgroundColor, "FFFFFF").replace(/^#/, "").toUpperCase();
  const drawLines: string[] = [];

  if (bgHex6 !== "FFFFFF") {
    const bgName = registerColor(bgHex6, "FFFFFF");
    drawLines.push(
      `  \\fill[${bgName}] (current page.south west) rectangle (current page.north east);`
    );
  }

  for (const el of spec.elements) {
    const x = clamp(el.xMm, -20, paper.widthMm + 20);
    const y = clamp(el.yMm, -20, paper.heightMm + 20);
    const w = clamp(el.widthMm, 1, paper.widthMm + 40);
    const h = clamp(el.heightMm, 1, paper.heightMm + 40);

    if (el.type === "box") {
      const opts: string[] = [];
      if (el.fillColor) {
        const fillName = registerColor(el.fillColor, "#F8FAFC");
        opts.push(`fill=${fillName}`);
        const op = clamp(el.fillOpacity ?? 1, 0, 1);
        if (op < 0.999) {
          opts.push(`fill opacity=${op.toFixed(2)}`);
        }
      }
      if (el.borderColor && (el.borderWidthPt ?? 0) > 0) {
        const borderName = registerColor(el.borderColor, "#1E3A5F");
        opts.push(`draw=${borderName}`);
        opts.push(`line width=${fmtPt(el.borderWidthPt)}pt`);
        const styleOpt = strokeStyleToTikz(el.borderStyle ?? "solid");
        if (styleOpt !== "solid") opts.push(styleOpt);
      } else {
        opts.push("draw=none");
      }
      if ((el.cornerRadiusMm ?? 0) > 0) {
        opts.push(`rounded corners=${fmtMm(clamp(el.cornerRadiusMm, 0, 30))}mm`);
      }
      drawLines.push(
        `  \\path[${opts.join(", ")}] ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(y)}mm]current page.north west) rectangle ++(${fmtMm(w)}mm, -${fmtMm(h)}mm);`
      );
      continue;
    }

    if (el.type === "line") {
      const lineColor = registerColor(el.color, "#1E3A5F");
      const opts = [
        `draw=${lineColor}`,
        `line width=${fmtPt(el.thicknessPt ?? 1)}pt`,
      ];
      const styleOpt = strokeStyleToTikz(el.style ?? "solid");
      if (styleOpt !== "solid") opts.push(styleOpt);
      if (el.orientation === "vertical") {
        const cx = x + w / 2;
        drawLines.push(
          `  \\draw[${opts.join(", ")}] ([xshift=${fmtMm(cx)}mm, yshift=-${fmtMm(y)}mm]current page.north west) -- ++(0mm, -${fmtMm(h)}mm);`
        );
      } else {
        const cy = y + h / 2;
        drawLines.push(
          `  \\draw[${opts.join(", ")}] ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(cy)}mm]current page.north west) -- ++(${fmtMm(w)}mm, 0mm);`
        );
      }
      continue;
    }

    if (el.type === "image") {
      const cleanSrc = sanitizeGraphicPath(el.src);
      const isPendingSrc = /^(wathiqa-pending:|blob:|data:)/i.test(cleanSrc);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const hw = w / 2;
      const hh = h / 2;
      const op = clamp(el.opacity ?? 1, 0.05, 1);
      const rawRot = normalizeRotationDeg(el.rotationDeg);
      const hasRot = Math.abs(rawRot) >= 0.05;
      const tikzRot = fmtDeg(-rawRot);
      const isCircle = el.shape === "circle";
      const radiusMm = isCircle ? 0 : clamp(el.cornerRadiusMm ?? 0, 0, Math.min(hw, hh, 40));
      const needsClip = isCircle || radiusMm > 0.05;
      const hasBorder = Boolean(el.borderColor && (el.borderWidthPt ?? 0) > 0);
      const nodeOpts = ["anchor=center", "inner sep=0pt", "outer sep=0pt"];
      if (op < 0.999) {
        nodeOpts.push(`opacity=${op.toFixed(2)}`);
      }
      if (hasRot) {
        nodeOpts.push(`rotate=${tikzRot}`);
      }

      if (!cleanSrc || isPendingSrc) {
        const phColor = registerColor("#94A3B8", "#94A3B8");
        const phText = isPendingSrc ? "Logo (enregistrer le .tex)" : "Logo / Image";
        if (hasRot || isCircle) {
          const scopeOpts = hasRot
            ? `[shift={(wathiqaImgC)}, rotate=${tikzRot}]`
            : `[shift={(wathiqaImgC)}]`;
          drawLines.push(
            `  \\path ([xshift=${fmtMm(cx)}mm, yshift=-${fmtMm(cy)}mm]current page.north west) coordinate (wathiqaImgC);`
          );
          drawLines.push(`  \\begin{scope}${scopeOpts}`);
          if (isCircle) {
            drawLines.push(
              `    \\draw[draw=${phColor}, dashed, line width=0.6pt] (0,0) ellipse (${fmtMm(hw)}mm and ${fmtMm(hh)}mm);`
            );
          } else {
            drawLines.push(
              `    \\draw[draw=${phColor}, dashed, line width=0.6pt] (-${fmtMm(hw)}mm, -${fmtMm(hh)}mm) rectangle (${fmtMm(hw)}mm, ${fmtMm(hh)}mm);`
            );
          }
          const phNodeOpts = hasRot
            ? `anchor=center, text=${phColor}, font=\\footnotesize, rotate=${tikzRot}`
            : `anchor=center, text=${phColor}, font=\\footnotesize`;
          drawLines.push(`    \\node[${phNodeOpts}] at (0,0) {${phText}};`);
          drawLines.push(`  \\end{scope}`);
        } else {
          drawLines.push(
            `  \\draw[draw=${phColor}, dashed, line width=0.6pt] ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(y)}mm]current page.north west) rectangle ++(${fmtMm(w)}mm, -${fmtMm(h)}mm);`
          );
          drawLines.push(
            `  \\node[anchor=center, text=${phColor}, font=\\footnotesize] at ([xshift=${fmtMm(cx)}mm, yshift=-${fmtMm(cy)}mm]current page.north west) {${phText}};`
          );
        }
      } else if (!needsClip && !hasRot) {
        const gfxOpts = el.keepAspectRatio
          ? `width=${fmtMm(w)}mm, height=${fmtMm(h)}mm, keepaspectratio`
          : `width=${fmtMm(w)}mm, height=${fmtMm(h)}mm`;
        drawLines.push(
          `  \\node[${nodeOpts.join(", ")}] at ([xshift=${fmtMm(cx)}mm, yshift=-${fmtMm(cy)}mm]current page.north west) {\\includegraphics[${gfxOpts}]{${cleanSrc}}};`
        );
        if (hasBorder) {
          const bName = registerColor(el.borderColor, "#1E3A5F");
          drawLines.push(
            `  \\draw[draw=${bName}, line width=${fmtPt(el.borderWidthPt ?? 0.8)}pt] ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(y)}mm]current page.north west) rectangle ++(${fmtMm(w)}mm, -${fmtMm(h)}mm);`
          );
        }
      } else {
        const gfxOpts = el.keepAspectRatio
          ? `width=${fmtMm(w)}mm, height=${fmtMm(h)}mm, keepaspectratio`
          : `width=${fmtMm(w)}mm, height=${fmtMm(h)}mm`;
        const scopeOpts = hasRot
          ? `[shift={(wathiqaImgC)}, rotate=${tikzRot}]`
          : `[shift={(wathiqaImgC)}]`;
        drawLines.push(
          `  \\path ([xshift=${fmtMm(cx)}mm, yshift=-${fmtMm(cy)}mm]current page.north west) coordinate (wathiqaImgC);`
        );
        drawLines.push(`  \\begin{scope}${scopeOpts}`);
        if (needsClip) {
          drawLines.push(`    \\begin{scope}`);
          if (isCircle) {
            drawLines.push(
              `      \\clip (0,0) ellipse (${fmtMm(hw)}mm and ${fmtMm(hh)}mm);`
            );
          } else {
            drawLines.push(
              `      \\clip[rounded corners=${fmtMm(radiusMm)}mm] (-${fmtMm(hw)}mm, -${fmtMm(hh)}mm) rectangle (${fmtMm(hw)}mm, ${fmtMm(hh)}mm);`
            );
          }
          drawLines.push(
            `      \\node[${nodeOpts.join(", ")}] at (0,0) {\\includegraphics[${gfxOpts}]{${cleanSrc}}};`
          );
          drawLines.push(`    \\end{scope}`);
        } else {
          drawLines.push(
            `    \\node[${nodeOpts.join(", ")}] at (0,0) {\\includegraphics[${gfxOpts}]{${cleanSrc}}};`
          );
        }
        if (hasBorder) {
          const bName = registerColor(el.borderColor, "#1E3A5F");
          if (isCircle) {
            drawLines.push(
              `    \\draw[draw=${bName}, line width=${fmtPt(el.borderWidthPt ?? 0.8)}pt] (0,0) ellipse (${fmtMm(hw)}mm and ${fmtMm(hh)}mm);`
            );
          } else {
            const rOpt = radiusMm > 0.05 ? `, rounded corners=${fmtMm(radiusMm)}mm` : "";
            drawLines.push(
              `    \\draw[draw=${bName}, line width=${fmtPt(el.borderWidthPt ?? 0.8)}pt${rOpt}] (-${fmtMm(hw)}mm, -${fmtMm(hh)}mm) rectangle (${fmtMm(hw)}mm, ${fmtMm(hh)}mm);`
            );
          }
        }
        drawLines.push(`  \\end{scope}`);
      }
      continue;
    }

    if (el.type === "text") {
      const pad = clamp(el.paddingMm ?? 1.5, 0, 15);
      const innerW = Math.max(4, w - pad * 2);
      const textColor = registerColor(el.color, "#111827");
      const nodeOpts = [
        "anchor=north west",
        `inner sep=${fmtMm(pad)}mm`,
        "outer sep=0pt",
        `text width=${fmtMm(innerW)}mm`,
        `align=${el.align}`,
        `text=${textColor}`,
      ];
      if (el.backgroundColor) {
        const fillName = registerColor(el.backgroundColor, "#F8FAFC");
        nodeOpts.push(`fill=${fillName}`);
      }
      if (el.borderColor && (el.borderWidthPt ?? 0) > 0) {
        const borderName = registerColor(el.borderColor, "#1E3A5F");
        nodeOpts.push(`draw=${borderName}`);
        nodeOpts.push(`line width=${fmtPt(el.borderWidthPt ?? 0.8)}pt`);
      }

      const rawText = el.uppercase ? el.content.toUpperCase() : el.content;
      const escapedLines = rawText
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => (line.length === 0 ? "\\strut" : escapeLatexText(line)));
      let bodyText = escapedLines.join(" \\\\\n    ");

      const isRtl = el.direction === "rtl" || hasArabicChars(rawText);
      if (isRtl) {
        bodyText = `\\ifdefined\\textarabic\\textarabic{${bodyText}}\\else ${bodyText}\\fi`;
      }

      const fontSize = clamp(el.fontSizePt ?? 12, 6, 96);
      const baseline = Math.round(fontSize * clamp(el.lineHeightFactor ?? 1.25, 0.9, 2.5) * 10) / 10;
      const styleCmds: string[] = [`\\fontsize{${fmtPt(fontSize)}}{${fmtPt(baseline)}}\\selectfont`];
      if (el.bold) styleCmds.push("\\bfseries");
      if (el.italic) styleCmds.push("\\itshape");

      const cleanFont = sanitizeLatexFontName(el.fontFamily ?? "");
      const useCustomFont =
        cleanFont.length > 0 && cleanFont !== LATEX_ORIGINAL_MAIN_FONT;

      const innerContent = useCustomFont
        ? `\\ifdefined\\fontspec{\\fontspec{${cleanFont}}${styleCmds.join("")} ${bodyText}}\\else{${styleCmds.join("")} ${bodyText}}\\fi`
        : `{${styleCmds.join("")} ${bodyText}}`;

      drawLines.push(
        `  \\node[${nodeOpts.join(", ")}] at ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(y)}mm]current page.north west) {${innerContent}};`
      );
      continue;
    }

    if (el.type === "rawLatex") {
      const textColor = registerColor(el.color, "#111827");
      const fontSize = clamp(el.fontSizePt ?? 11, 6, 72);
      const baseline = Math.round(fontSize * 1.25 * 10) / 10;
      const nodeOpts = [
        "anchor=north west",
        "inner sep=1mm",
        "outer sep=0pt",
        `text width=${fmtMm(Math.max(4, w - 2))}mm`,
        `align=${el.align}`,
        `text=${textColor}`,
      ];
      drawLines.push(
        `  \\node[${nodeOpts.join(", ")}] at ([xshift=${fmtMm(x)}mm, yshift=-${fmtMm(y)}mm]current page.north west) {{\\fontsize{${fmtPt(fontSize)}}{${fmtPt(baseline)}}\\selectfont ${el.latex.trim()}}};`
      );
    }
  }

  const lines: string[] = [
    `% Wathiqa Visual Page: ${spec.name.replace(/[\r\n]/g, " ")} (${safeId}, ${spec.paperFormat.toUpperCase()})`,
  ];

  if (spec.role === "cover") {
    lines.push("\\begin{titlepage}");
    lines.push("\\thispagestyle{empty}");
  } else {
    lines.push("\\clearpage");
    lines.push("\\thispagestyle{empty}");
  }

  lines.push("\\begingroup");
  for (const def of colorDefs) {
    lines.push(def);
  }
  lines.push("\\null");
  lines.push("\\begin{tikzpicture}[remember picture, overlay]");
  lines.push(...drawLines);
  lines.push("\\end{tikzpicture}");
  lines.push("\\endgroup");

  if (spec.role === "cover") {
    lines.push("\\end{titlepage}");
  } else {
    lines.push("\\clearpage");
  }

  const body = `${lines.join("\n")}\n`;
  return wrapGeneratedLatex(getVisualPageJsonRelPath(safeId), body);
}

/**
 * Ensures required packages (`tikz`, `graphicx`, `xcolor`) are loaded in the preamble
 * and inserts `\input{<stem>/<stem>-cover.tex}` (or legacy `.wathiqa/wathiqa-page-<id>.tex` when no docStem).
 * When `docStem` is provided and an older matching `\input` exists, rewrites it to the new path.
 */
export function ensureVisualPageInputInDocument(
  texSource: string,
  pageId: string,
  role: VisualPageRole,
  docPathOrName?: string | null,
): { tex: string; insertedInput: boolean; addedPackages: string[] } {
  const safeId = sanitizeVisualPageId(pageId);
  const relPath = getVisualPageTexRelPath(safeId, docPathOrName);
  const inputStmt = `\\input{${relPath}}`;

  let next = texSource;
  if (docPathOrName && docPathOrName.trim()) {
    const existingRe =
      safeId === "cover"
        ? /\\input\s*\{\s*(?:\.wathiqa\/wathiqa-page-cover\.tex|[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+-cover\.tex)\s*\}/g
        : new RegExp(
            `\\\\input\\s*\\{\\s*(?:\\.wathiqa\\/wathiqa-page-${safeId}\\.tex|[a-zA-Z0-9_-]+\\/[a-zA-Z0-9_-]+-page-${safeId}\\.tex)\\s*\\}`,
            "gi",
          );
    if (existingRe.test(next)) {
      next = next.replace(existingRe, inputStmt);
    }
  }
  const addedPackages: string[] = [];

  const beginDocMatch = /(^|\r?\n)([ \t]*\\begin\{document\})/.exec(next);
  if (beginDocMatch && beginDocMatch.index !== undefined) {
    const preamble = next.slice(0, beginDocMatch.index);
    const needed: Array<{ pkg: string; regex: RegExp }> = [
      { pkg: "graphicx", regex: /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bgraphicx\b[^}]*\}/ },
      { pkg: "xcolor", regex: /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bxcolor\b[^}]*\}/ },
      { pkg: "tikz", regex: /\\usepackage(?:\[[^\]]*\])?\{[^}]*\btikz\b[^}]*\}/ },
    ];
    const missingLines: string[] = [];
    for (const item of needed) {
      if (!item.regex.test(preamble)) {
        missingLines.push(`\\usepackage{${item.pkg}}`);
        addedPackages.push(item.pkg);
      }
    }
    if (missingLines.length > 0) {
      const insertAt = beginDocMatch.index;
      const prefix = next.slice(0, insertAt);
      const suffix = next.slice(insertAt);
      const sep = prefix.endsWith("\n") ? "" : "\n";
      next = `${prefix}${sep}${missingLines.join("\n")}\n${suffix}`;
    }
  }

  let insertedInput = false;
  if (!next.includes(inputStmt)) {
    if (role === "cover") {
      const reBegin = /\\begin\{document\}[ \t]*\r?\n?/.exec(next);
      if (reBegin && reBegin.index !== undefined) {
        const pos = reBegin.index + reBegin[0].length;
        next = `${next.slice(0, pos)}${inputStmt}\n\n${next.slice(pos)}`;
        insertedInput = true;
      } else {
        next = `${inputStmt}\n\n${next}`;
        insertedInput = true;
      }
    } else {
      const reEnd = /\\end\{document\}/.exec(next);
      if (reEnd && reEnd.index !== undefined) {
        const pos = reEnd.index;
        const prefix = next.slice(0, pos);
        const sep = prefix.endsWith("\n") ? "" : "\n";
        next = `${prefix}${sep}\n${inputStmt}\n\n${next.slice(pos)}`;
        insertedInput = true;
      } else {
        next = `${next}\n\n${inputStmt}\n`;
        insertedInput = true;
      }
    }
  }

  return { tex: next, insertedInput, addedPackages };
}

/**
 * Computes smart grid + alignment guides (page center, element edges/centers,
 * AND exact centering between two flanking elements such as two institution logos).
 */
export function computeSmartSnap(
  moving: Pick<VisualPageElementBase, "id" | "xMm" | "yMm" | "widthMm" | "heightMm">,
  others: ReadonlyArray<Pick<VisualPageElementBase, "id" | "xMm" | "yMm" | "widthMm" | "heightMm">>,
  paper: PaperDimensionsMm,
  options: SmartSnapOptions
): SmartSnapResult {
  const tol = options.toleranceMm ?? 2.2;
  let x = moving.xMm;
  let y = moving.yMm;
  let snappedX = false;
  let snappedY = false;
  const guides: SmartGuideLine[] = [];

  if (options.snapToGuides) {
    let bestDx = tol + 1;
    let bestX = x;
    let bestGuideX: SmartGuideLine | null = null;

    let bestDy = tol + 1;
    let bestY = y;
    let bestGuideY: SmartGuideLine | null = null;

    const trySnapX = (candidateX: number, guide: SmartGuideLine) => {
      const diff = Math.abs(candidateX - x);
      if (diff <= tol && diff < bestDx) {
        bestDx = diff;
        bestX = candidateX;
        bestGuideX = guide;
      }
    };

    const trySnapY = (candidateY: number, guide: SmartGuideLine) => {
      const diff = Math.abs(candidateY - y);
      if (diff <= tol && diff < bestDy) {
        bestDy = diff;
        bestY = candidateY;
        bestGuideY = guide;
      }
    };

    // 1. Page horizontal & vertical center
    const pageCx = paper.widthMm / 2;
    const pageCy = paper.heightMm / 2;
    trySnapX(pageCx - moving.widthMm / 2, {
      axis: "x",
      positionMm: pageCx,
      kind: "page-center",
      label: "Centre page",
    });
    trySnapY(pageCy - moving.heightMm / 2, {
      axis: "y",
      positionMm: pageCy,
      kind: "page-center",
      label: "Milieu page",
    });

    // 2. Pairwise "exact center between two flanking elements" (e.g. text between 2 logos!)
    const movingTop = y;
    const movingBottom = y + moving.heightMm;
    const sameRowOthers = others.filter((o) => {
      if (o.id === moving.id) return false;
      const oTop = o.yMm;
      const oBottom = o.yMm + o.heightMm;
      return Math.min(movingBottom, oBottom) - Math.max(movingTop, oTop) > -10;
    });

    for (let i = 0; i < sameRowOthers.length; i++) {
      for (let j = i + 1; j < sameRowOthers.length; j++) {
        const a = sameRowOthers[i]!;
        const b = sameRowOthers[j]!;
        const leftEl = a.xMm <= b.xMm ? a : b;
        const rightEl = a.xMm <= b.xMm ? b : a;
        const gapStart = leftEl.xMm + leftEl.widthMm;
        const gapEnd = rightEl.xMm;
        if (gapEnd - gapStart >= 6) {
          const midX = (gapStart + gapEnd) / 2;
          trySnapX(midX - moving.widthMm / 2, {
            axis: "x",
            positionMm: midX,
            kind: "between-pair",
            label: "Centré entre 2 éléments",
            spanStartMm: gapStart,
            spanEndMm: gapEnd,
          });
        }
      }
    }

    // 3. Individual element edges and centers
    for (const o of others) {
      if (o.id === moving.id) continue;
      const oLeft = o.xMm;
      const oRight = o.xMm + o.widthMm;
      const oCx = o.xMm + o.widthMm / 2;
      const oTop = o.yMm;
      const oBottom = o.yMm + o.heightMm;
      const oCy = o.yMm + o.heightMm / 2;

      trySnapX(oLeft, { axis: "x", positionMm: oLeft, kind: "element-edge" });
      trySnapX(oRight - moving.widthMm, { axis: "x", positionMm: oRight, kind: "element-edge" });
      trySnapX(oRight, { axis: "x", positionMm: oRight, kind: "element-edge" });
      trySnapX(oLeft - moving.widthMm, { axis: "x", positionMm: oLeft, kind: "element-edge" });
      trySnapX(oCx - moving.widthMm / 2, { axis: "x", positionMm: oCx, kind: "element-center" });

      trySnapY(oTop, { axis: "y", positionMm: oTop, kind: "element-edge" });
      trySnapY(oBottom - moving.heightMm, { axis: "y", positionMm: oBottom, kind: "element-edge" });
      trySnapY(oCy - moving.heightMm / 2, { axis: "y", positionMm: oCy, kind: "element-center" });
    }

    if (bestGuideX) {
      x = bestX;
      snappedX = true;
      guides.push(bestGuideX);
    }
    if (bestGuideY) {
      y = bestY;
      snappedY = true;
      guides.push(bestGuideY);
    }
  }

  if (options.snapToGrid && options.gridStepMm > 0) {
    const step = options.gridStepMm;
    if (!snappedX) {
      x = Math.round(x / step) * step;
      snappedX = true;
    }
    if (!snappedY) {
      y = Math.round(y / step) * step;
      snappedY = true;
    }
  }

  return {
    xMm: roundMm(x),
    yMm: roundMm(y),
    guides,
    snappedX,
    snappedY,
  };
}

/**
 * 1-click helper: centers a target element horizontally (and optionally vertically)
 * exactly between two flanking elements (for instance, text between two institution logos).
 */
export function centerElementBetweenTwo(
  target: VisualPageElement,
  first: VisualPageElement,
  second: VisualPageElement,
  alignVerticalCenter = true
): VisualPageElement {
  const leftEl = first.xMm <= second.xMm ? first : second;
  const rightEl = first.xMm <= second.xMm ? second : first;
  const gapStart = leftEl.xMm + leftEl.widthMm;
  const gapEnd = rightEl.xMm;
  const gapWidth = Math.max(10, gapEnd - gapStart);
  const nextWidth = Math.min(target.widthMm, Math.max(10, gapWidth - 4));
  const nextX = roundMm(gapStart + (gapWidth - nextWidth) / 2);
  let nextY = target.yMm;
  if (alignVerticalCenter) {
    const avgCy =
      (leftEl.yMm + leftEl.heightMm / 2 + rightEl.yMm + rightEl.heightMm / 2) / 2;
    nextY = roundMm(avgCy - target.heightMm / 2);
  }
  return {
    ...target,
    xMm: nextX,
    yMm: nextY,
    widthMm: roundMm(nextWidth),
  };
}

export function createVisualPageTemplate(
  templateId: VisualPageTemplateId,
  options?: { id?: string; name?: string; role?: VisualPageRole; paperFormat?: VisualPagePaperFormat }
): VisualPageSpec {
  const paperFormat = options?.paperFormat ?? "a4";
  const paper = getPaperDimensionsMm(paperFormat);
  const w = paper.widthMm;
  const h = paper.heightMm;

  if (templateId === "blank") {
    return {
      schemaVersion: 1,
      id: sanitizeVisualPageId(options?.id ?? "free-page"),
      name: options?.name ?? "Page libre",
      role: options?.role ?? "free",
      paperFormat,
      backgroundColor: "#FFFFFF",
      gridStepMm: 5,
      elements: [],
    };
  }

  if (templateId === "thesis-classic") {
    return {
      schemaVersion: 1,
      id: sanitizeVisualPageId(options?.id ?? "cover"),
      name: options?.name ?? "Page de garde — Thèse",
      role: options?.role ?? "cover",
      paperFormat,
      backgroundColor: "#FFFFFF",
      gridStepMm: 5,
      elements: [
        {
          id: "frame-outer",
          type: "box",
          label: "Cadre académique",
          xMm: 14,
          yMm: 14,
          widthMm: roundMm(w - 28),
          heightMm: roundMm(h - 28),
          fillColor: null,
          fillOpacity: 1,
          borderColor: "#1E3A5F",
          borderWidthPt: 1.4,
          cornerRadiusMm: 0,
          borderStyle: "double",
        },
        {
          id: "logo-center",
          type: "image",
          label: "Logo Université",
          xMm: roundMm(w / 2 - 16),
          yMm: 24,
          widthMm: 32,
          heightMm: 32,
          src: "",
          keepAspectRatio: true,
          opacity: 1,
        },
        {
          id: "header-univ",
          type: "text",
          label: "Établissement & École Doctorale",
          xMm: 25,
          yMm: 62,
          widthMm: roundMm(w - 50),
          heightMm: 24,
          content: "UNIVERSITÉ — FACULTÉ DES SCIENCES\nÉcole Doctorale de Mathématiques & Informatique",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 12,
          lineHeightFactor: 1.35,
          bold: true,
          italic: false,
          color: "#1E3A5F",
          align: "center",
          direction: "ltr",
        },
        {
          id: "rule-top",
          type: "line",
          label: "Séparateur supérieur",
          xMm: 45,
          yMm: 92,
          widthMm: roundMm(w - 90),
          heightMm: 2,
          orientation: "horizontal",
          color: "#1E3A5F",
          thicknessPt: 1.2,
          style: "solid",
        },
        {
          id: "thesis-type",
          type: "text",
          label: "Mention diplôme",
          xMm: 25,
          yMm: 100,
          widthMm: roundMm(w - 50),
          heightMm: 18,
          content: "THÈSE DE DOCTORAT\nSpécialité : Informatique & Systèmes Intelligents",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 13,
          lineHeightFactor: 1.4,
          bold: false,
          italic: true,
          color: "#334155",
          align: "center",
          direction: "ltr",
        },
        {
          id: "title-box",
          type: "text",
          label: "Titre de la thèse",
          xMm: 24,
          yMm: 126,
          widthMm: roundMm(w - 48),
          heightMm: 36,
          content: "Titre Principal de la Thèse de Doctorat\nSous-titre scientifique explicatif",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 20,
          lineHeightFactor: 1.3,
          bold: true,
          italic: false,
          color: "#0F172A",
          align: "center",
          direction: "ltr",
          backgroundColor: "#F8FAFC",
          borderColor: "#1E3A5F",
          borderWidthPt: 1,
          paddingMm: 5,
        },
        {
          id: "author-block",
          type: "text",
          label: "Auteur & Direction",
          xMm: 25,
          yMm: 180,
          widthMm: roundMm(w - 50),
          heightMm: 34,
          content: "Présentée par :\nPrénom NOM\n\nSous la direction de : Prof. Nom du Directeur",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 12,
          lineHeightFactor: 1.4,
          bold: false,
          italic: false,
          color: "#111827",
          align: "center",
          direction: "ltr",
        },
        {
          id: "date-footer",
          type: "text",
          label: "Année universitaire",
          xMm: 35,
          yMm: roundMm(h - 36),
          widthMm: roundMm(w - 70),
          heightMm: 14,
          content: "Année universitaire 2025 – 2026",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 11,
          lineHeightFactor: 1.2,
          bold: true,
          italic: false,
          color: "#1E3A5F",
          align: "center",
          direction: "ltr",
        },
      ],
    };
  }

  if (templateId === "internship-report") {
    return {
      schemaVersion: 1,
      id: sanitizeVisualPageId(options?.id ?? "cover"),
      name: options?.name ?? "Page de garde — Rapport",
      role: options?.role ?? "cover",
      paperFormat,
      backgroundColor: "#FFFFFF",
      gridStepMm: 5,
      elements: [
        {
          id: "accent-bar",
          type: "box",
          label: "Bande latérale",
          xMm: 0,
          yMm: 0,
          widthMm: 14,
          heightMm: h,
          fillColor: "#1E3A5F",
          fillOpacity: 1,
          borderColor: null,
          borderWidthPt: 0,
          cornerRadiusMm: 0,
          borderStyle: "solid",
        },
        {
          id: "logo-school",
          type: "image",
          label: "Logo École",
          xMm: 24,
          yMm: 18,
          widthMm: 28,
          heightMm: 28,
          src: "",
          keepAspectRatio: true,
          opacity: 1,
        },
        {
          id: "logo-company",
          type: "image",
          label: "Logo Entreprise",
          xMm: roundMm(w - 46),
          yMm: 18,
          widthMm: 28,
          heightMm: 28,
          src: "",
          keepAspectRatio: true,
          opacity: 1,
        },
        {
          id: "header-mid",
          type: "text",
          label: "En-tête entre logos",
          xMm: 56,
          yMm: 21,
          widthMm: roundMm(w - 106),
          heightMm: 22,
          content: "ÉCOLE SUPÉRIEURE D'INGÉNIEURS\nDépartement Génie Informatique",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 11,
          lineHeightFactor: 1.35,
          bold: true,
          italic: false,
          color: "#1E3A5F",
          align: "center",
          direction: "ltr",
        },
        {
          id: "report-badge",
          type: "text",
          label: "Catégorie",
          xMm: 26,
          yMm: 86,
          widthMm: roundMm(w - 46),
          heightMm: 14,
          content: "RAPPORT DE STAGE DE FIN D'ÉTUDES",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 12,
          lineHeightFactor: 1.2,
          bold: true,
          italic: false,
          color: "#0F766E",
          align: "left",
          direction: "ltr",
        },
        {
          id: "report-title",
          type: "text",
          label: "Titre du rapport",
          xMm: 26,
          yMm: 104,
          widthMm: roundMm(w - 46),
          heightMm: 38,
          content: "Conception et Réalisation d'une Plateforme\nd'Analyse Scientifique Automatisée",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 22,
          lineHeightFactor: 1.3,
          bold: true,
          italic: false,
          color: "#0F172A",
          align: "left",
          direction: "ltr",
        },
        {
          id: "rule-accent",
          type: "line",
          label: "Ligne d'accent",
          xMm: 26,
          yMm: 148,
          widthMm: 60,
          heightMm: 2,
          orientation: "horizontal",
          color: "#0F766E",
          thicknessPt: 2.2,
          style: "solid",
        },
        {
          id: "meta-block",
          type: "text",
          label: "Étudiant & Encadrants",
          xMm: 26,
          yMm: 184,
          widthMm: roundMm(w - 46),
          heightMm: 46,
          content: "Réalisé par : Prénom NOM\nEncadrant académique : Dr. Nom Prénom\nTuteur entreprise : M. Nom Prénom",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 12,
          lineHeightFactor: 1.5,
          bold: false,
          italic: false,
          color: "#1F2937",
          align: "left",
          direction: "ltr",
        },
        {
          id: "year-footer",
          type: "text",
          label: "Année",
          xMm: 26,
          yMm: roundMm(h - 30),
          widthMm: roundMm(w - 46),
          heightMm: 12,
          content: "Année universitaire 2025 – 2026",
          fontFamily: LATEX_ORIGINAL_MAIN_FONT,
          fontSizePt: 11,
          lineHeightFactor: 1.2,
          bold: true,
          italic: false,
          color: "#475569",
          align: "left",
          direction: "ltr",
        },
      ],
    };
  }

  // Default: "pfe-dual-logo" — 2 institution logos + centered header text strictly between them
  return {
    schemaVersion: 1,
    id: sanitizeVisualPageId(options?.id ?? "cover"),
    name: options?.name ?? "Page de garde — PFE (2 logos)",
    role: options?.role ?? "cover",
    paperFormat,
    backgroundColor: "#FFFFFF",
    gridStepMm: 5,
    elements: [
      {
        id: "logo-left",
        type: "image",
        label: "Logo Institution 1 (Gauche)",
        xMm: 16,
        yMm: 16,
        widthMm: 28,
        heightMm: 28,
        src: "",
        keepAspectRatio: true,
        opacity: 1,
      },
      {
        id: "logo-right",
        type: "image",
        label: "Logo Institution 2 (Droite)",
        xMm: roundMm(w - 44),
        yMm: 16,
        widthMm: 28,
        heightMm: 28,
        src: "",
        keepAspectRatio: true,
        opacity: 1,
      },
      {
        id: "header-between-logos",
        type: "text",
        label: "Texte centré entre les 2 logos",
        xMm: 48,
        yMm: 16,
        widthMm: roundMm(w - 96),
        heightMm: 28,
        content:
          "Ministère de l'Enseignement Supérieur\nUniversité — Faculté des Sciences\nDépartement d'Informatique",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 11,
        lineHeightFactor: 1.35,
        bold: true,
        italic: false,
        color: "#1E3A5F",
        align: "center",
        direction: "ltr",
      },
      {
        id: "header-rule",
        type: "line",
        label: "Ligne d'en-tête",
        xMm: 16,
        yMm: 50,
        widthMm: roundMm(w - 32),
        heightMm: 2,
        orientation: "horizontal",
        color: "#1E3A5F",
        thicknessPt: 1.2,
        style: "solid",
      },
      {
        id: "diploma-label",
        type: "text",
        label: "Intitulé du mémoire",
        xMm: 20,
        yMm: 68,
        widthMm: roundMm(w - 40),
        heightMm: 22,
        content:
          "MÉMOIRE DE FIN D'ÉTUDES\nEn vue de l'obtention du diplôme de Master Académique",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 13,
        lineHeightFactor: 1.4,
        bold: true,
        italic: false,
        color: "#334155",
        align: "center",
        direction: "ltr",
      },
      {
        id: "main-title",
        type: "text",
        label: "Titre du projet",
        xMm: 20,
        yMm: 108,
        widthMm: roundMm(w - 40),
        heightMm: 40,
        content: "Titre du Mémoire ou du Projet de Fin d'Études\nSous-titre académique",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 19,
        lineHeightFactor: 1.35,
        bold: true,
        italic: false,
        color: "#0F172A",
        align: "center",
        direction: "ltr",
        backgroundColor: "#F8FAFC",
        borderColor: "#1E3A5F",
        borderWidthPt: 1.2,
        paddingMm: 5,
      },
      {
        id: "students-block",
        type: "text",
        label: "Réalisé par",
        xMm: 20,
        yMm: 175,
        widthMm: roundMm((w - 48) / 2),
        heightMm: 36,
        content: "Réalisé par :\n• Prénom NOM 1\n• Prénom NOM 2",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 12,
        lineHeightFactor: 1.45,
        bold: false,
        italic: false,
        color: "#111827",
        align: "left",
        direction: "ltr",
      },
      {
        id: "supervisor-block",
        type: "text",
        label: "Encadré par",
        xMm: roundMm(w / 2 + 4),
        yMm: 175,
        widthMm: roundMm((w - 48) / 2),
        heightMm: 36,
        content: "Encadré par :\n• Dr. Nom Prénom",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 12,
        lineHeightFactor: 1.45,
        bold: false,
        italic: false,
        color: "#111827",
        align: "right",
        direction: "ltr",
      },
      {
        id: "footer-rule",
        type: "line",
        label: "Ligne de pied",
        xMm: 45,
        yMm: roundMm(h - 38),
        widthMm: roundMm(w - 90),
        heightMm: 2,
        orientation: "horizontal",
        color: "#94A3B8",
        thicknessPt: 0.8,
        style: "solid",
      },
      {
        id: "footer-year",
        type: "text",
        label: "Année universitaire",
        xMm: 30,
        yMm: roundMm(h - 32),
        widthMm: roundMm(w - 60),
        heightMm: 14,
        content: "Année universitaire 2025 – 2026",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 11,
        lineHeightFactor: 1.2,
        bold: true,
        italic: false,
        color: "#1E3A5F",
        align: "center",
        direction: "ltr",
      },
    ],
  };
}

export function parseVisualPageSpec(jsonText: string): VisualPageSpec {
  const raw = JSON.parse(jsonText) as Partial<VisualPageSpec>;
  if (!raw || typeof raw !== "object") {
    throw new Error("Format de page visuelle invalide.");
  }
  const role: VisualPageRole = raw.role === "free" ? "free" : "cover";
  const paperFormat: VisualPagePaperFormat = raw.paperFormat === "letter" ? "letter" : "a4";
  const id = sanitizeVisualPageId(typeof raw.id === "string" ? raw.id : role === "cover" ? "cover" : "page");
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : "Page visuelle";
  const backgroundColor = `#${normalizeHexColor(raw.backgroundColor ?? "#FFFFFF", "FFFFFF").replace(/^#/, "")}`;
  const gridStepMm =
    typeof raw.gridStepMm === "number" && [2, 5, 10].includes(raw.gridStepMm)
      ? raw.gridStepMm
      : 5;
  const elements = Array.isArray(raw.elements) ? (raw.elements as VisualPageElement[]) : [];

  return {
    schemaVersion: 1,
    id,
    name,
    role,
    paperFormat,
    backgroundColor,
    gridStepMm,
    elements,
  };
}
