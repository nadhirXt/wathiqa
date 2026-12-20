/**
 * Utilitaires purs pour la numérotation des pages LaTeX (`\pagenumbering`, `\setcounter{page}{N}`)
 * et le calcul en direct des étiquettes de pied de page dans Word Visuel.
 */

export type PageNumberingStyle = "arabic" | "roman" | "Roman" | "gobble";

export interface PageNumberingSpec {
  style: PageNumberingStyle;
  startPage?: number;
}

export interface PageNumberingSwitch {
  /** Index de page 1-indexé à partir duquel ce style s'applique. */
  pageIndex: number;
  spec: PageNumberingSpec;
}

const ROMAN_PAIRS: ReadonlyArray<[number, string]> = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

export function toRomanNumeral(num: number, uppercase = false): string {
  const n = Math.floor(num);
  if (!Number.isFinite(n) || n <= 0) return "";
  let rem = n;
  let out = "";
  for (const [val, sym] of ROMAN_PAIRS) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return uppercase ? out.toUpperCase() : out;
}

export function formatPageNumber(num: number, style: PageNumberingStyle): string {
  if (style === "gobble") return "";
  if (style === "roman") return toRomanNumeral(num, false);
  if (style === "Roman") return toRomanNumeral(num, true);
  return String(Math.max(1, Math.floor(num)));
}

export function isPageNumberingDirectiveLine(line: string): boolean {
  return /^\\pagenumbering\s*\{\s*(?:arabic|roman|Roman|gobble)\s*\}$/.test(line.trim());
}

export function isSetCounterPageLine(line: string): boolean {
  return /^\\setcounter\s*\{\s*page\s*\}\s*\{\s*\d+\s*\}$/.test(line.trim());
}

export function parsePageNumberingLatex(raw: string): PageNumberingSpec | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0 || lines.length > 2) return null;

  const pnMatch = /^\\pagenumbering\s*\{\s*(arabic|roman|Roman|gobble)\s*\}$/.exec(
    lines[0]!,
  );
  if (!pnMatch) return null;

  const style = pnMatch[1] as PageNumberingStyle;
  if (lines.length === 1) {
    return { style };
  }

  const scMatch = /^\\setcounter\s*\{\s*page\s*\}\s*\{\s*(\d+)\s*\}$/.exec(lines[1]!);
  if (!scMatch) return null;
  const startPage = Math.max(1, Number.parseInt(scMatch[1]!, 10));
  return { style, startPage };
}

export function formatPageNumberingLatex(spec: PageNumberingSpec): string {
  const base = `\\pagenumbering{${spec.style}}`;
  if (
    typeof spec.startPage === "number" &&
    Number.isFinite(spec.startPage) &&
    Math.floor(spec.startPage) > 1
  ) {
    return `${base}\n\\setcounter{page}{${Math.floor(spec.startPage)}}`;
  }
  return base;
}

export function computeVisualPageLabels(
  totalPages: number,
  switches: readonly PageNumberingSwitch[],
): string[] {
  const count = Math.max(1, Math.floor(totalPages));
  const sorted = [...switches]
    .filter((s) => Number.isFinite(s.pageIndex) && s.pageIndex >= 1)
    .sort((a, b) => a.pageIndex - b.pageIndex);

  const switchByPage = new Map<number, PageNumberingSpec>();
  for (const s of sorted) {
    switchByPage.set(Math.floor(s.pageIndex), s.spec);
  }

  let currentStyle: PageNumberingStyle = "arabic";
  let currentNum = 1;
  const labels: string[] = [];

  for (let p = 1; p <= count; p++) {
    const sw = switchByPage.get(p);
    if (sw) {
      currentStyle = sw.style;
      currentNum =
        typeof sw.startPage === "number" && Number.isFinite(sw.startPage) && sw.startPage >= 1
          ? Math.floor(sw.startPage)
          : 1;
    }
    labels.push(formatPageNumber(currentNum, currentStyle));
    currentNum++;
  }

  return labels;
}

export function formatPageNumberingBadgeLabel(spec: PageNumberingSpec, uiLang: "fr" | "en" | "ar"): string {
  const startSuffix =
    spec.startPage && spec.startPage > 1
      ? uiLang === "ar"
        ? ` (بدء: ${spec.startPage})`
        : uiLang === "en"
          ? ` (start: ${spec.startPage})`
          : ` (départ : ${spec.startPage})`
      : "";
  switch (spec.style) {
    case "roman":
      return `i, ii, iii…${startSuffix}`;
    case "Roman":
      return `I, II, III…${startSuffix}`;
    case "gobble":
      return uiLang === "ar" ? "مخفي" : uiLang === "en" ? "Hidden" : "Masquée";
    case "arabic":
    default:
      return `1, 2, 3…${startSuffix}`;
  }
}
