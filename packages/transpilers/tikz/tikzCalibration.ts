import { estimateTikzWidthCm } from "./tikzDecorations.ts";
import { transpileTikzToLatex, type WathiqaFigureSpec } from "./transpileTikz.ts";

export const PT_PER_CM = 28.452756;
export const DEFAULT_TEXTWIDTH_CM = 16.0;

export interface OverfullLogAnalysis {
  hasOverfull: boolean;
  maxOverfullPt: number;
  maxOverfullCm: number;
  measuredWidthPt: number | null;
  measuredWidthCm: number | null;
  measuredHeightPt: number | null;
  measuredHeightCm: number | null;
  warnings: string[];
}

export interface TikzCalibrationReport {
  status: "ok" | "overfull";
  source: "measured" | "estimated";
  widthCm: number;
  targetTextWidthCm: number;
  overflowCm: number;
  recommendedScale: number;
  logWarnings: string[];
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Parses TeX `.log` output for `Overfull \hbox (...pt too wide)` warnings and
 * Wathiqa's standalone box measurement lines (`WATHIQA_TIKZ_WIDTH_PT=...`).
 */
export function parseOverfullHboxFromLog(logText: string): OverfullLogAnalysis {
  const warnings: string[] = [];
  let maxOverfullPt = 0;

  const overfullRe = /Overfull \\hbox\s*\(([0-9]+(?:\.[0-9]+)?)pt\s*too wide\)[^\n]*/g;
  let m: RegExpExecArray | null;
  while ((m = overfullRe.exec(logText)) !== null) {
    const pt = parseFloat(m[1]!);
    if (Number.isFinite(pt) && pt > maxOverfullPt) {
      maxOverfullPt = pt;
    }
    warnings.push(m[0].trim());
  }

  const widthMatch = /WATHIQA_TIKZ_WIDTH_PT=([0-9]+(?:\.[0-9]+)?)pt/.exec(logText);
  const heightMatch = /WATHIQA_TIKZ_HEIGHT_PT=([0-9]+(?:\.[0-9]+)?)pt/.exec(logText);
  const measuredWidthPt = widthMatch ? parseFloat(widthMatch[1]!) : null;
  const measuredHeightPt = heightMatch ? parseFloat(heightMatch[1]!) : null;

  return {
    hasOverfull: maxOverfullPt > 0.5,
    maxOverfullPt: round2(maxOverfullPt),
    maxOverfullCm: round2(maxOverfullPt / PT_PER_CM),
    measuredWidthPt: measuredWidthPt !== null ? round2(measuredWidthPt) : null,
    measuredWidthCm:
      measuredWidthPt !== null ? round2(measuredWidthPt / PT_PER_CM) : null,
    measuredHeightPt: measuredHeightPt !== null ? round2(measuredHeightPt) : null,
    measuredHeightCm:
      measuredHeightPt !== null ? round2(measuredHeightPt / PT_PER_CM) : null,
    warnings,
  };
}

/**
 * Generates an isolated `standalone` LaTeX document that compiles in < 1 s,
 * produces a cropped PDF preview, and prints exact TeX box dimensions plus
 * `Overfull \hbox` diagnostics if the TikZ figure exceeds `targetTextWidthCm`.
 */
export function transpileTikzCalibrationProbe(
  spec: WathiqaFigureSpec,
  targetTextWidthCm: number = DEFAULT_TEXTWIDTH_CM,
): string {
  const { texBody, dependencies } = transpileTikzToLatex(spec);
  const cleanTargetCm = Math.max(4, Math.min(25, round2(targetTextWidthCm)));
  const lines: string[] = [
    "\\documentclass[border=4pt]{standalone}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage{tikz}",
  ];
  for (const pkg of dependencies.packages) {
    if (pkg === "tikz") continue;
    lines.push(`\\usepackage{${pkg}}`);
  }
  if (dependencies.tikzLibraries.length > 0) {
    lines.push(`\\usetikzlibrary{${dependencies.tikzLibraries.join(",")}}`);
  }
  lines.push("\\newsavebox{\\wathiqaTikzBox}");
  lines.push("\\begin{document}");
  lines.push("\\sbox{\\wathiqaTikzBox}{%");
  lines.push(texBody.trimEnd());
  lines.push("}%");
  lines.push("\\typeout{WATHIQA_TIKZ_WIDTH_PT=\\the\\wd\\wathiqaTikzBox}");
  lines.push("\\typeout{WATHIQA_TIKZ_HEIGHT_PT=\\the\\ht\\wathiqaTikzBox}");
  lines.push(`\\ifdim\\wd\\wathiqaTikzBox>${cleanTargetCm}cm`);
  lines.push(
    `  \\typeout{Overfull \\string\\hbox (\\the\\dimexpr\\wd\\wathiqaTikzBox-${cleanTargetCm}cm\\relax\\space too wide) in TikZ figure}`,
  );
  lines.push("\\fi");
  lines.push("\\usebox{\\wathiqaTikzBox}");
  lines.push("\\end{document}");
  return `${lines.join("\n")}\n`;
}

/**
 * Computes live or TeX-measured Anti-Overfull calibration for a TikZ figure,
 * proposing an exact `recommendedScale` so it fits comfortably inside `\textwidth`.
 */
export function computeAntiOverfullCalibration(
  spec: WathiqaFigureSpec,
  targetTextWidthCm: number = DEFAULT_TEXTWIDTH_CM,
  logText?: string,
): TikzCalibrationReport {
  const cleanTarget = Math.max(4, Math.min(25, round2(targetTextWidthCm)));
  const currentScale = Math.max(0.2, Math.min(3, spec.scale || 1));

  const parsedLog = logText ? parseOverfullHboxFromLog(logText) : null;
  const hasMeasured = Boolean(parsedLog && parsedLog.measuredWidthCm !== null);

  const widthCm = hasMeasured
    ? parsedLog!.measuredWidthCm!
    : estimateTikzWidthCm(spec);

  const overflowFromWidth = Math.max(0, round2(widthCm - cleanTarget));
  const overflowCm = Math.max(
    overflowFromWidth,
    parsedLog ? parsedLog.maxOverfullCm : 0,
  );

  const isOverfull = overflowCm > 0.05 || Boolean(parsedLog?.hasOverfull);

  let recommendedScale = currentScale;
  if (isOverfull && widthCm > 0.1) {
    // Keep 0.35 cm margin inside \textwidth so pdflatex has 0 Overfull \hbox
    const safeTarget = Math.max(3, cleanTarget - 0.35);
    const ratio = safeTarget / widthCm;
    const rawNext = currentScale * ratio;
    recommendedScale = Math.max(0.3, Math.min(1.0, Math.floor(rawNext * 20) / 20));
  }

  return {
    status: isOverfull ? "overfull" : "ok",
    source: hasMeasured ? "measured" : "estimated",
    widthCm: round2(widthCm),
    targetTextWidthCm: cleanTarget,
    overflowCm: round2(overflowCm),
    recommendedScale: round2(recommendedScale),
    logWarnings: parsedLog?.warnings ?? [],
  };
}
