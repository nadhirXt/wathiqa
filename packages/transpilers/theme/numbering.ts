import {
  transpileTikzNumberingLatex,
  type TikzBadgeShape,
  type TikzNumberBadgeSpec,
  type TikzNumberingDecorationConfig,
} from "../tikz/tikzDecorations.ts";
import { normalizeHexColor } from "./typography.ts";
import type {
  HeadingLevelId,
  HeadingNumberingStyle,
  ThemeTranspileContext,
} from "./types.ts";

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Parse et assainit la configuration des badges TikZ de numérotation
 * (listes `enumerate`, numéros de page, exercices).
 */
export function parseTikzNumberingConfig(
  raw: unknown,
  defaultPrimaryHex: string,
  fallback: TikzNumberingDecorationConfig | undefined,
): TikzNumberingDecorationConfig | undefined {
  if (!isPlainRecord(raw)) {
    return fallback;
  }

  const parseBadge = (candidate: unknown): TikzNumberBadgeSpec | undefined => {
    if (!isPlainRecord(candidate)) return undefined;
    const shape: TikzBadgeShape =
      candidate.shape === "circle" ||
      candidate.shape === "square" ||
      candidate.shape === "rounded" ||
      candidate.shape === "diamond" ||
      candidate.shape === "pill"
        ? candidate.shape
        : "circle";
    return {
      enabled: Boolean(candidate.enabled),
      shape,
      fillColor: `#${normalizeHexColor(typeof candidate.fillColor === "string" ? candidate.fillColor : defaultPrimaryHex, "1E3A8A")}`,
      strokeColor: `#${normalizeHexColor(typeof candidate.strokeColor === "string" ? candidate.strokeColor : defaultPrimaryHex, "1E3A8A")}`,
      textColor: `#${normalizeHexColor(typeof candidate.textColor === "string" ? candidate.textColor : "#FFFFFF", "FFFFFF")}`,
      ...(typeof candidate.dropShadow === "boolean"
        ? { dropShadow: candidate.dropShadow }
        : {}),
    };
  };

  const enumB = parseBadge(raw.enumerateBadge);
  const itemB = parseBadge(raw.itemizeBadge);
  const descB = parseBadge(raw.descriptionBadge);
  const pageB = parseBadge(raw.pageNumberBadge);
  const exoB = parseBadge(raw.exerciseBadge);
  if (enumB || itemB || descB || pageB || exoB) {
    return {
      ...(enumB ? { enumerateBadge: enumB } : {}),
      ...(itemB ? { itemizeBadge: itemB } : {}),
      ...(descB ? { descriptionBadge: descB } : {}),
      ...(pageB ? { pageNumberBadge: pageB } : {}),
      ...(exoB ? { exerciseBadge: exoB } : {}),
    };
  }
  return fallback;
}

/**
 * Émet les surcharges LaTeX de numérotation (`\Roman`, `\Alph`) pour un niveau de titre.
 */
export function emitHeadingNumberingOverride(
  lvl: HeadingLevelId,
  numbering: HeadingNumberingStyle,
  supportsChapters: boolean,
  lines: string[],
): void {
  if (numbering === "roman") {
    if (lvl === "part") {
      lines.push("\\renewcommand{\\thepart}{\\Roman{part}}");
    } else if (lvl === "chapter") {
      lines.push("\\renewcommand{\\thechapter}{\\Roman{chapter}}");
    } else if (lvl === "section") {
      lines.push(
        supportsChapters
          ? "\\renewcommand{\\thesection}{\\thechapter.\\Roman{section}}"
          : "\\renewcommand{\\thesection}{\\Roman{section}}",
      );
    } else if (lvl === "subsection") {
      lines.push(
        "\\renewcommand{\\thesubsection}{\\thesection.\\Roman{subsection}}",
      );
    } else if (lvl === "subsubsection") {
      lines.push(
        "\\renewcommand{\\thesubsubsection}{\\thesubsection.\\Roman{subsubsection}}",
      );
    } else if (lvl === "paragraph") {
      lines.push(
        "\\renewcommand{\\theparagraph}{\\thesubsubsection.\\Roman{paragraph}}",
      );
    } else if (lvl === "subparagraph") {
      lines.push(
        "\\renewcommand{\\thesubparagraph}{\\theparagraph.\\Roman{subparagraph}}",
      );
    }
  } else if (numbering === "Alpha") {
    if (lvl === "part") {
      lines.push("\\renewcommand{\\thepart}{\\Alph{part}}");
    } else if (lvl === "chapter") {
      lines.push("\\renewcommand{\\thechapter}{\\Alph{chapter}}");
    } else if (lvl === "section") {
      lines.push(
        supportsChapters
          ? "\\renewcommand{\\thesection}{\\thechapter.\\Alph{section}}"
          : "\\renewcommand{\\thesection}{\\Alph{section}}",
      );
    } else if (lvl === "subsection") {
      lines.push(
        "\\renewcommand{\\thesubsection}{\\thesection.\\Alph{subsection}}",
      );
    } else if (lvl === "subsubsection") {
      lines.push(
        "\\renewcommand{\\thesubsubsection}{\\thesubsection.\\Alph{subsubsection}}",
      );
    } else if (lvl === "paragraph") {
      lines.push(
        "\\renewcommand{\\theparagraph}{\\thesubsubsection.\\Alph{paragraph}}",
      );
    } else if (lvl === "subparagraph") {
      lines.push(
        "\\renewcommand{\\thesubparagraph}{\\theparagraph.\\Alph{subparagraph}}",
      );
    }
  }
}

/**
 * Émet les décorations TikZ de numérotation (listes `enumerate`, badges de page, exercices).
 */
export function emitTikzNumberingSection(
  ctx: ThemeTranspileContext,
  lines: string[],
): void {
  if (ctx.isBeamer) {
    return;
  }
  const tikzNumRes = transpileTikzNumberingLatex(ctx.config.tikzNumbering);
  if (tikzNumRes.latexLines.length === 0) {
    return;
  }
  for (const p of tikzNumRes.packages) {
    if (!ctx.packages.has(p)) {
      ctx.packages.add(p);
      lines.push(`\\usepackage{${p}}`);
    }
  }
  if (tikzNumRes.tikzLibraries.length > 0) {
    lines.push(`\\usetikzlibrary{${tikzNumRes.tikzLibraries.join(",")}}`);
  }
  lines.push(...tikzNumRes.latexLines);
  lines.push("");
}
