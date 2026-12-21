import { invoke } from "@tauri-apps/api/core";
import type { LatexDiagnostic } from "./diagnosticsClient.ts";

export type TexEngine = "pdflatex" | "lualatex" | "xelatex";
export type EngineChoice = "auto" | TexEngine;
export type EngineSource =
  | "user_override"
  | "magic_comment"
  | "auto_fontspec"
  | "default";
export type CompileMode = "full" | "live";
export type AccelerationUsed =
  | "full_latexmk"
  | "native_multipass"
  | "precompiled_fmt"
  | "active_section"
  | "single_pass";
export type CompileStatus = "success" | "partial" | "error" | "cancelled";

export interface CompileRequest {
  path: string | null;
  content: string;
  engineChoice: EngineChoice;
  mode?: CompileMode;
  cursorLine?: number;
  ephemeralThemeTex?: string | null;
  ephemeralFiles?: Record<string, string> | null;
  allowShellEscape?: boolean;
  customTexBinDir?: string | null;
}

export interface CompileResult {
  jobId: number;
  status: CompileStatus;
  engine: TexEngine;
  engineSource: EngineSource;
  mode: CompileMode;
  acceleration: AccelerationUsed;
  activeSectionTitle: string | null;
  durationMs: number;
  pdfPath: string | null;
  pdfSizeBytes: number | null;
  synctexPath: string | null;
  logPath: string | null;
  exitCode: number | null;
  logExcerpt: string;
  diagnostics: LatexDiagnostic[];
}

export const LIVE_DEBOUNCE_MS = 450;
export const LIVE_DEBOUNCE_UNICODE_MS = 850;

export function getLiveDebounceMs(engine: TexEngine): number {
  return engine === "pdflatex" ? LIVE_DEBOUNCE_MS : LIVE_DEBOUNCE_UNICODE_MS;
}

export function formatAccelerationLabel(res: Pick<CompileResult, "acceleration" | "activeSectionTitle">): string {
  switch (res.acceleration) {
    case "precompiled_fmt":
      return "Direct (.fmt)";
    case "active_section":
      return res.activeSectionTitle
        ? `Section : ${res.activeSectionTitle}`
        : "Section active";
    case "single_pass":
      return "Direct";
    case "full_latexmk":
      return "Complet";
    case "native_multipass":
      return "Complet (natif)";
  }
}

export function previewDetectedEngine(source: string): TexEngine {
  const lines = source.split(/\r?\n/);
  const headLimit = Math.min(lines.length, 25);
  for (let i = 0; i < headLimit; i++) {
    const trimmed = lines[i]!.trimStart();
    if (!trimmed.startsWith("%")) {
      continue;
    }
    const match = /^%\s*!tex\s+(?:ts-)?program\s*=\s*([a-z]+)/i.exec(trimmed);
    if (match?.[1]) {
      const val = match[1].toLowerCase();
      if (val === "lualatex" || val === "luatex") {
        return "lualatex";
      }
      if (val === "xelatex" || val === "xetex") {
        return "xelatex";
      }
      if (val === "pdflatex" || val === "pdf") {
        return "pdflatex";
      }
    }
  }

  let conditionalDepth = 0;
  const bodyLimit = Math.min(lines.length, 150);
  for (let i = 0; i < bodyLimit; i++) {
    const clean = lines[i]!.replace(/(?<!\\)%.*$/, "").trim();
    if (clean.includes("\\begin{document}")) {
      break;
    }
    if (/^\\if(?:XeTeX|LuaTeX|PDFTeX|xetex|luatex)/.test(clean)) {
      conditionalDepth++;
      continue;
    }
    if (clean.startsWith("\\fi")) {
      conditionalDepth = Math.max(0, conditionalDepth - 1);
      continue;
    }
    if (
      conditionalDepth === 0 &&
      (clean.includes("\\usepackage{fontspec}") ||
        clean.includes("\\usepackage{unicode-math}") ||
        clean.includes("\\usepackage{polyglossia}") ||
        clean.includes("\\babelprovide") ||
        clean.includes("\\fontspec{") ||
        clean.includes("\\input{wathiqa-theme") ||
        clean.includes("\\input{./wathiqa-theme"))
    ) {
      return "lualatex";
    }
  }

  for (const rawLine of lines) {
    const code = rawLine.replace(/(?<!\\)%.*$/, "");
    if (
      code.includes("\\fontspec{") ||
      code.includes("\\usepackage{unicode-math}") ||
      /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(code)
    ) {
      return "lualatex";
    }
  }

  return "pdflatex";
}

export async function compileTexDocument(
  request: CompileRequest,
): Promise<CompileResult> {
  return invoke<CompileResult>("compile_tex_document", { request });
}

export async function cancelTexCompilation(): Promise<boolean> {
  return invoke<boolean>("cancel_tex_compilation");
}

export interface TikzStandaloneResult {
  success: boolean;
  durationMs: number;
  pdfPath: string | null;
  logText: string;
  errorSummary: string | null;
}

export async function compileTikzStandalone(
  standaloneTex: string,
): Promise<TikzStandaloneResult> {
  return invoke<TikzStandaloneResult>("compile_tikz_standalone", {
    standaloneTex,
  });
}


export interface PdfAExportRequest {
  texSource: string;
  xmpdataContent: string;
  engine: TexEngine;
  projectDir?: string | null;
  fallbackPdfPath?: string | null;
  customBinDir?: string | null;
}

export interface PdfAExportResult {
  success: boolean;
  method: string;
  pdfPath: string | null;
  durationMs: number;
  errorSummary: string | null;
}

export async function exportPdfADocument(
  request: PdfAExportRequest,
): Promise<PdfAExportResult> {
  return invoke<PdfAExportResult>("export_pdfa_document", { request });
}

export interface CleanAuxItem {
  path: string;
  displayName: string;
  sizeBytes: number;
}

export interface CleanAuxResult {
  dryRun: boolean;
  files: CleanAuxItem[];
  totalBytes: number;
  deletedCount: number;
}

export async function cleanAuxFiles(params: {
  projectDir: string;
  masterStem?: string | null;
  dryRun?: boolean;
}): Promise<CleanAuxResult> {
  return invoke<CleanAuxResult>("clean_aux_files", {
    projectDir: params.projectDir,
    masterStem: params.masterStem ?? null,
    dryRun: params.dryRun ?? false,
  });
}

export async function readCompileLog(logPath: string): Promise<string> {
  return invoke<string>("read_compile_log", { logPath });
}
