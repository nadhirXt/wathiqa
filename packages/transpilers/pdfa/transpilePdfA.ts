/**
 * T3.12 — Préparateur non destructif d'export PDF/A (PDF/A-2b par défaut)
 * conforme au dépôt académique (thèses, mémoires, HAL, archives institutionnelles).
 *
 * - Génère le fichier `.xmpdata` (métadonnées XMP normalisées) à partir du `.tex`.
 * - Prépare une copie compilable avec `\usepackage[a-2b]{pdfx}` sans jamais
 *   modifier le fichier `.tex` source de l'utilisateur ni `corpus/`.
 */

export type PdfAConformance = "a-2b" | "a-1b" | "a-3b";

export interface PdfAMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string[];
  language: string;
  conformance: PdfAConformance;
}

export interface PreparedPdfABundle {
  texSource: string;
  xmpDataContent: string;
  metadata: PdfAMetadata;
}

function stripLatexFormatting(raw: string): string {
  return raw
    .replace(/\\(?:textbf|textit|emph|textsc|textsf|texttt|underline)\{([^}]*)\}/g, "$1")
    .replace(/\\\\/g, " ")
    .replace(/\\and\b/g, ", ")
    .replace(/[~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCommandArg(source: string, cmd: string): string {
  const regex = new RegExp(`\\\\${cmd}\\s*\\{`);
  const match = regex.exec(source);
  if (!match) return "";
  const openIdx = match.index + match[0].length - 1;
  let depth = 1;
  let i = openIdx + 1;
  while (i < source.length && depth > 0) {
    const ch = source[i]!;
    if (ch === "\\" && i + 1 < source.length) {
      i += 2;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    i += 1;
  }
  if (depth !== 0) return "";
  return stripLatexFormatting(source.slice(openIdx + 1, i - 1));
}

function sanitizeXmpValue(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\\/g, "")
    .trim();
}

/**
 * Extrait les métadonnées académiques par défaut depuis le `.tex`.
 */
export function extractPdfAMetadataFromTex(
  source: string,
  fallbackTitle = "Document Wathiqa",
): PdfAMetadata {
  const title = extractCommandArg(source, "title") || fallbackTitle;
  const author = extractCommandArg(source, "author") || "Auteur";
  const hasArabic = /[\u0600-\u06FF]/.test(source);
  const hasFrench = /\bfrench\b|babel.*french/i.test(source);
  const language = hasArabic ? "ar" : hasFrench ? "fr" : "en";

  return {
    title,
    author,
    subject: title,
    keywords: ["LaTeX", "Wathiqa", "PDF/A"],
    language,
    conformance: "a-2b",
  };
}

/**
 * Génère le contenu du fichier `<jobname>.xmpdata` consommé par `pdfx`.
 */
export function generatePdfAXmpData(metadata: PdfAMetadata): string {
  const lines: string[] = [
    `\\Title{${sanitizeXmpValue(metadata.title || "Document")}}`,
    `\\Author{${sanitizeXmpValue(metadata.author || "Author")}}`,
    `\\Language{${sanitizeXmpValue(metadata.language || "fr")}}`,
  ];

  if (metadata.subject.trim()) {
    lines.push(`\\Subject{${sanitizeXmpValue(metadata.subject)}}`);
  }

  const cleanKeywords = metadata.keywords
    .map((k) => sanitizeXmpValue(k))
    .filter(Boolean);
  if (cleanKeywords.length > 0) {
    lines.push(`\\Keywords{${cleanKeywords.join("\\sep ")}}`);
  }

  lines.push("\\Publisher{Wathiqa Studio}");
  return `${lines.join("\n")}\n`;
}

/**
 * Prépare un source `.tex` éphémère prêt pour compilation PDF/A via `pdfx`
 * (idempotent, sans toucher au fichier source original).
 */
export function preparePdfABundle(
  source: string,
  overrides?: Partial<PdfAMetadata>,
): PreparedPdfABundle {
  const baseMeta = extractPdfAMetadataFromTex(source);
  const metadata: PdfAMetadata = {
    ...baseMeta,
    ...overrides,
    keywords: overrides?.keywords ?? baseMeta.keywords,
    conformance: overrides?.conformance ?? baseMeta.conformance,
  };

  const xmpDataContent = generatePdfAXmpData(metadata);

  // Si pdfx est déjà présent dans le document, ne pas l'injecter en double
  if (/\\usepackage(?:\[[^\]]*\])?\{pdfx\}/.test(source)) {
    return { texSource: source, xmpDataContent, metadata };
  }

  const pdfxLine = `\\usepackage[${metadata.conformance}]{pdfx}`;
  const docClassRegex = /(\\documentclass(?:\[[^\]]*\])?\{[^}]+\})/;

  let texSource = source;

  // pdfx charge déjà hyperref : neutraliser les options en conflit éventuelles sur hyperref nu
  texSource = texSource.replace(
    /^[ \t]*\\usepackage(?:\[[^\]]*\])?\{hyperref\}[ \t]*$/gm,
    "% [Wathiqa PDF/A] hyperref chargé automatiquement par pdfx",
  );

  if (docClassRegex.test(texSource)) {
    texSource = texSource.replace(docClassRegex, `$1\n${pdfxLine}`);
  } else {
    texSource = `${pdfxLine}\n${texSource}`;
  }

  return {
    texSource,
    xmpDataContent,
    metadata,
  };
}
