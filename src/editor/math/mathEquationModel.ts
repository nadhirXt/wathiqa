/**
 * T3.11 — Modèle pur d'équations LaTeX pour l'éditeur visuel hors ligne (MathLive).
 *
 * Garanties :
 * - Aller-retour .tex strictement intact octet par octet si l'équation n'est pas modifiée.
 * - Normalisation des macros spécifiques MathLive vers du LaTeX standard (amsmath/amssymb).
 * - Détection automatique des paquets requis (amsmath, amssymb).
 * - Générateur pur de matrices m x n (pmatrix, bmatrix, vmatrix, Bmatrix, matrix, cases).
 */

export type MathEquationKind =
  | "$"
  | "\\("
  | "$$"
  | "\\["
  | "equation"
  | "equation*"
  | "align"
  | "align*"
  | "gather"
  | "gather*";

export type MatrixStyle =
  | "pmatrix"
  | "bmatrix"
  | "vmatrix"
  | "Bmatrix"
  | "matrix"
  | "cases";

export interface ParsedLatexEquation {
  kind: MathEquationKind;
  inner: string;
  isInline: boolean;
  originalRaw: string;
}

export interface MathStructureTemplate {
  id: string;
  group: "structures" | "calculus" | "matrices" | "brackets" | "symbols";
  labelFr: string;
  labelEn: string;
  labelAr: string;
  /** Preview rendered by KaTeX in the toolbar button */
  previewLatex: string;
  /** Snippet inserted into MathLive (#0 = initial cursor, #? = next placeholder) */
  mathliveSnippet: string;
  /** Equivalent clean LaTeX snippet when inserted into raw LaTeX mode */
  rawLatexSnippet: string;
  pkg?: "amsmath" | "amssymb";
}

export const MATH_VISUAL_STRUCTURES: readonly MathStructureTemplate[] = [
  // Structures de base
  {
    id: "frac",
    group: "structures",
    labelFr: "Fraction",
    labelEn: "Fraction",
    labelAr: "كسر",
    previewLatex: "\\frac{a}{b}",
    mathliveSnippet: "\\frac{#0}{#?}",
    rawLatexSnippet: "\\frac{}{}",
  },
  {
    id: "sqrt",
    group: "structures",
    labelFr: "Racine carrée",
    labelEn: "Square root",
    labelAr: "جذر تربيعي",
    previewLatex: "\\sqrt{x}",
    mathliveSnippet: "\\sqrt{#0}",
    rawLatexSnippet: "\\sqrt{}",
  },
  {
    id: "nthroot",
    group: "structures",
    labelFr: "Racine n-ième",
    labelEn: "n-th root",
    labelAr: "جذر نوني",
    previewLatex: "\\sqrt[n]{x}",
    mathliveSnippet: "\\sqrt[#0]{#?}",
    rawLatexSnippet: "\\sqrt[]{}",
  },
  {
    id: "power",
    group: "structures",
    labelFr: "Puissance",
    labelEn: "Exponent",
    labelAr: "أس",
    previewLatex: "x^{n}",
    mathliveSnippet: "#@^{#0}",
    rawLatexSnippet: "^{}",
  },
  {
    id: "subscript",
    group: "structures",
    labelFr: "Indice",
    labelEn: "Subscript",
    labelAr: "دليل سفلي",
    previewLatex: "x_{i}",
    mathliveSnippet: "#@_{#0}",
    rawLatexSnippet: "_{}",
  },
  {
    id: "binom",
    group: "structures",
    labelFr: "Binôme",
    labelEn: "Binomial",
    labelAr: "معامل ثنائي",
    previewLatex: "\\binom{n}{k}",
    mathliveSnippet: "\\binom{#0}{#?}",
    rawLatexSnippet: "\\binom{}{}",
    pkg: "amsmath",
  },
  // Analyse / Calcul
  {
    id: "int-def",
    group: "calculus",
    labelFr: "Intégrale définie",
    labelEn: "Definite integral",
    labelAr: "تكامل محدود",
    previewLatex: "\\int_{a}^{b}",
    mathliveSnippet: "\\int_{#0}^{#?} #? \\, \\mathrm{d}x",
    rawLatexSnippet: "\\int_{a}^{b} f(x) \\, \\mathrm{d}x",
  },
  {
    id: "int-indef",
    group: "calculus",
    labelFr: "Intégrale",
    labelEn: "Integral",
    labelAr: "تكامل",
    previewLatex: "\\int f(x)\\,dx",
    mathliveSnippet: "\\int #0 \\, \\mathrm{d}x",
    rawLatexSnippet: "\\int f(x) \\, \\mathrm{d}x",
  },
  {
    id: "sum",
    group: "calculus",
    labelFr: "Somme",
    labelEn: "Summation",
    labelAr: "مجموع",
    previewLatex: "\\sum_{i=1}^{n}",
    mathliveSnippet: "\\sum_{#0}^{#?} #?",
    rawLatexSnippet: "\\sum_{i=1}^{n} ",
  },
  {
    id: "prod",
    group: "calculus",
    labelFr: "Produit",
    labelEn: "Product",
    labelAr: "جداء",
    previewLatex: "\\prod_{i=1}^{n}",
    mathliveSnippet: "\\prod_{#0}^{#?} #?",
    rawLatexSnippet: "\\prod_{i=1}^{n} ",
  },
  {
    id: "lim",
    group: "calculus",
    labelFr: "Limite",
    labelEn: "Limit",
    labelAr: "نهاية",
    previewLatex: "\\lim_{x \\to \\infty}",
    mathliveSnippet: "\\lim_{#0 \\to #?} #?",
    rawLatexSnippet: "\\lim_{x \\to \\infty} ",
  },
  {
    id: "deriv",
    group: "calculus",
    labelFr: "Dérivée",
    labelEn: "Derivative",
    labelAr: "مشتقة",
    previewLatex: "\\frac{\\mathrm{d}f}{\\mathrm{d}x}",
    mathliveSnippet: "\\frac{\\mathrm{d}#0}{\\mathrm{d}#?}",
    rawLatexSnippet: "\\frac{\\mathrm{d}f}{\\mathrm{d}x}",
  },
  {
    id: "pderiv",
    group: "calculus",
    labelFr: "Dérivée partielle",
    labelEn: "Partial derivative",
    labelAr: "مشتقة جزئية",
    previewLatex: "\\frac{\\partial f}{\\partial x}",
    mathliveSnippet: "\\frac{\\partial #0}{\\partial #?}",
    rawLatexSnippet: "\\frac{\\partial f}{\\partial x}",
  },
  // Matrices rapides
  {
    id: "pmatrix-2x2",
    group: "matrices",
    labelFr: "Matrice 2×2 ( )",
    labelEn: "2×2 Matrix ( )",
    labelAr: "مصفوفة 2×2 ( )",
    previewLatex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
    mathliveSnippet: "\\begin{pmatrix} #0 & #? \\\\ #? & #? \\end{pmatrix}",
    rawLatexSnippet: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
    pkg: "amsmath",
  },
  {
    id: "bmatrix-2x2",
    group: "matrices",
    labelFr: "Matrice 2×2 [ ]",
    labelEn: "2×2 Matrix [ ]",
    labelAr: "مصفوفة 2×2 [ ]",
    previewLatex: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}",
    mathliveSnippet: "\\begin{bmatrix} #0 & #? \\\\ #? & #? \\end{bmatrix}",
    rawLatexSnippet: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}",
    pkg: "amsmath",
  },
  {
    id: "vmatrix-2x2",
    group: "matrices",
    labelFr: "Déterminant | |",
    labelEn: "Determinant | |",
    labelAr: "محدد | |",
    previewLatex: "\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}",
    mathliveSnippet: "\\begin{vmatrix} #0 & #? \\\\ #? & #? \\end{vmatrix}",
    rawLatexSnippet: "\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}",
    pkg: "amsmath",
  },
  {
    id: "cases-2",
    group: "matrices",
    labelFr: "Système / Cas",
    labelEn: "Piecewise / Cases",
    labelAr: "حالات / جملة",
    previewLatex: "\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}",
    mathliveSnippet: "\\begin{cases} #0 & #? \\\\ #? & #? \\end{cases}",
    rawLatexSnippet: "\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}",
    pkg: "amsmath",
  },
  // Parenthèses & vecteurs
  {
    id: "parens",
    group: "brackets",
    labelFr: "Parenthèses auto",
    labelEn: "Auto parentheses",
    labelAr: "أقواس تلقائية",
    previewLatex: "\\left( x \\right)",
    mathliveSnippet: "\\left( #0 \\right)",
    rawLatexSnippet: "\\left(  \\right)",
  },
  {
    id: "brackets",
    group: "brackets",
    labelFr: "Crochets auto",
    labelEn: "Auto brackets",
    labelAr: "معقوفات تلقائية",
    previewLatex: "\\left[ x \\right]",
    mathliveSnippet: "\\left[ #0 \\right]",
    rawLatexSnippet: "\\left[  \\right]",
  },
  {
    id: "abs",
    group: "brackets",
    labelFr: "Valeur absolue",
    labelEn: "Absolute value",
    labelAr: "قيمة مطلقة",
    previewLatex: "\\left| x \\right|",
    mathliveSnippet: "\\left| #0 \\right|",
    rawLatexSnippet: "\\left|  \\right|",
  },
  {
    id: "vec",
    group: "brackets",
    labelFr: "Vecteur",
    labelEn: "Vector",
    labelAr: "متجه",
    previewLatex: "\\vec{u}",
    mathliveSnippet: "\\vec{#0}",
    rawLatexSnippet: "\\vec{}",
  },
  // Symboles fréquents
  {
    id: "sym-alpha",
    group: "symbols",
    labelFr: "Alpha",
    labelEn: "Alpha",
    labelAr: "ألفا",
    previewLatex: "\\alpha",
    mathliveSnippet: "\\alpha",
    rawLatexSnippet: "\\alpha",
  },
  {
    id: "sym-beta",
    group: "symbols",
    labelFr: "Bêta",
    labelEn: "Beta",
    labelAr: "بيتا",
    previewLatex: "\\beta",
    mathliveSnippet: "\\beta",
    rawLatexSnippet: "\\beta",
  },
  {
    id: "sym-pi",
    group: "symbols",
    labelFr: "Pi",
    labelEn: "Pi",
    labelAr: "باي",
    previewLatex: "\\pi",
    mathliveSnippet: "\\pi",
    rawLatexSnippet: "\\pi",
  },
  {
    id: "sym-theta",
    group: "symbols",
    labelFr: "Thêta",
    labelEn: "Theta",
    labelAr: "ثيتا",
    previewLatex: "\\theta",
    mathliveSnippet: "\\theta",
    rawLatexSnippet: "\\theta",
  },
  {
    id: "sym-infty",
    group: "symbols",
    labelFr: "Infini",
    labelEn: "Infinity",
    labelAr: "لانهاية",
    previewLatex: "\\infty",
    mathliveSnippet: "\\infty",
    rawLatexSnippet: "\\infty",
  },
  {
    id: "sym-pm",
    group: "symbols",
    labelFr: "Plus ou moins",
    labelEn: "Plus-minus",
    labelAr: "زائد أو ناقص",
    previewLatex: "\\pm",
    mathliveSnippet: "\\pm",
    rawLatexSnippet: "\\pm",
  },
  {
    id: "sym-leq",
    group: "symbols",
    labelFr: "Inférieur ou égal",
    labelEn: "Less or equal",
    labelAr: "أصغر أو يساوي",
    previewLatex: "\\leq",
    mathliveSnippet: "\\leq",
    rawLatexSnippet: "\\leq",
  },
  {
    id: "sym-geq",
    group: "symbols",
    labelFr: "Supérieur ou égal",
    labelEn: "Greater or equal",
    labelAr: "أكبر أو يساوي",
    previewLatex: "\\geq",
    mathliveSnippet: "\\geq",
    rawLatexSnippet: "\\geq",
  },
  {
    id: "sym-neq",
    group: "symbols",
    labelFr: "Différent",
    labelEn: "Not equal",
    labelAr: "لا يساوي",
    previewLatex: "\\neq",
    mathliveSnippet: "\\neq",
    rawLatexSnippet: "\\neq",
  },
  {
    id: "sym-in",
    group: "symbols",
    labelFr: "Appartient à",
    labelEn: "Element of",
    labelAr: "ينتمي إلى",
    previewLatex: "\\in",
    mathliveSnippet: "\\in",
    rawLatexSnippet: "\\in",
  },
  {
    id: "sym-real",
    group: "symbols",
    labelFr: "Réels ℝ",
    labelEn: "Real numbers ℝ",
    labelAr: "الأعداد الحقيقية ℝ",
    previewLatex: "\\mathbb{R}",
    mathliveSnippet: "\\mathbb{R}",
    rawLatexSnippet: "\\mathbb{R}",
    pkg: "amssymb",
  },
  {
    id: "sym-implies",
    group: "symbols",
    labelFr: "Implique",
    labelEn: "Implies",
    labelAr: "يستلزم",
    previewLatex: "\\Rightarrow",
    mathliveSnippet: "\\Rightarrow",
    rawLatexSnippet: "\\Rightarrow",
  },
];

const KNOWN_BLOCK_ENVS = new Set<MathEquationKind>([
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
]);

export function isInlineEquationKind(kind: MathEquationKind): boolean {
  return kind === "$" || kind === "\\(";
}

/**
 * Parse un extrait LaTeX mathématique (inline ou bloc) en préservant
 * exactement son délimiteur d'origine pour un aller-retour sans perte.
 */
export function parseLatexEquation(
  rawLatex: string,
  fallbackKind: MathEquationKind = "equation",
): ParsedLatexEquation {
  const trimmed = rawLatex.trim();

  if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length >= 4) {
    return {
      kind: "$$",
      inner: trimmed.slice(2, -2).trim(),
      isInline: false,
      originalRaw: rawLatex,
    };
  }

  if (trimmed.startsWith("\\[") && trimmed.endsWith("\\]") && trimmed.length >= 4) {
    return {
      kind: "\\[",
      inner: trimmed.slice(2, -2).trim(),
      isInline: false,
      originalRaw: rawLatex,
    };
  }

  if (trimmed.startsWith("\\(") && trimmed.endsWith("\\)") && trimmed.length >= 4) {
    return {
      kind: "\\(",
      inner: trimmed.slice(2, -2).trim(),
      isInline: true,
      originalRaw: rawLatex,
    };
  }

  if (
    trimmed.startsWith("$") &&
    trimmed.endsWith("$") &&
    !trimmed.startsWith("$$") &&
    trimmed.length >= 2
  ) {
    return {
      kind: "$",
      inner: trimmed.slice(1, -1).trim(),
      isInline: true,
      originalRaw: rawLatex,
    };
  }

  const envMatch = /^\\begin\{([^}\s]+)\}([\s\S]*)\\end\{\1\}$/.exec(trimmed);
  if (envMatch) {
    const envName = envMatch[1]!;
    const kind: MathEquationKind = KNOWN_BLOCK_ENVS.has(envName as MathEquationKind)
      ? (envName as MathEquationKind)
      : fallbackKind;
    return {
      kind,
      inner: (envMatch[2] ?? "").trim(),
      isInline: false,
      originalRaw: rawLatex,
    };
  }

  return {
    kind: fallbackKind,
    inner: trimmed,
    isInline: isInlineEquationKind(fallbackKind),
    originalRaw: rawLatex,
  };
}

/**
 * Normalise la sortie LaTeX de MathLive vers du LaTeX standard compatible
 * TeX Live (`pdflatex` / `lualatex` / `xelatex` + `amsmath` + `amssymb`).
 */
export function normalizeMathLiveLatex(latex: string): string {
  let out = latex;

  // Supprimer les placeholders vides résiduels de MathLive (\placeholder{} ou \placeholder[id]{})
  out = out.replace(/\\placeholder(?:\[[^\]]*\])?\{([^}]*)\}/g, "$1");

  // Macros sémantiques propres à MathLive -> LaTeX standard
  out = out.replace(/\\differentialD\b/g, "\\mathrm{d}");
  out = out.replace(/\\exponentialE\b/g, "\\mathrm{e}");
  out = out.replace(/\\imaginaryI\b/g, "\\mathrm{i}");
  out = out.replace(/\\imaginaryJ\b/g, "\\mathrm{j}");
  out = out.replace(/\\doubleStruckCapital([A-Z])\b/g, "\\mathbb{$1}");

  // Délimiteurs verbeux MathLive -> délimiteurs standards lisibles
  out = out.replace(/\\lbrack\b/g, "[");
  out = out.replace(/\\rbrack\b/g, "]");

  // Nettoyer espaces multiples en fin de ligne sans toucher aux sauts de ligne significatifs
  out = out.replace(/[ \t]+\n/g, "\n").trim();

  return out;
}

/**
 * Reformate une équation avec son délimiteur.
 * Si `original` est fourni et que ni `kind` ni `inner` n'ont changé, renvoie
 * `original.originalRaw` strictement intact octet par octet.
 */
export function formatLatexEquation(
  kind: MathEquationKind,
  inner: string,
  original?: ParsedLatexEquation,
): string {
  const normalizedInner = normalizeMathLiveLatex(inner);

  if (
    original &&
    original.kind === kind &&
    normalizeMathLiveLatex(original.inner) === normalizedInner
  ) {
    return original.originalRaw;
  }

  if (kind === "$") {
    return `$${normalizedInner}$`;
  }
  if (kind === "\\(") {
    return `\\(${normalizedInner}\\)`;
  }
  if (kind === "$$") {
    return `$$\n${normalizedInner}\n$$`;
  }
  if (kind === "\\[") {
    return `\\[\n${normalizedInner}\n\\]`;
  }
  return `\\begin{${kind}}\n  ${normalizedInner}\n\\end{${kind}}`;
}

/**
 * Génère une matrice m x n propre en LaTeX (pour MathLive avec placeholders ou LaTeX pur).
 */
export function buildMatrixLatex(
  rows: number,
  cols: number,
  style: MatrixStyle = "pmatrix",
  options?: { forMathLive?: boolean; cells?: string[][] },
): string {
  const safeRows = Math.max(1, Math.min(8, Math.floor(rows)));
  const safeCols = style === "cases" ? 2 : Math.max(1, Math.min(8, Math.floor(cols)));
  const forMathLive = options?.forMathLive ?? false;
  const cells = options?.cells;

  const rowLines: string[] = [];
  for (let r = 0; r < safeRows; r += 1) {
    const rowCells: string[] = [];
    for (let c = 0; c < safeCols; c += 1) {
      const provided = cells?.[r]?.[c];
      if (provided !== undefined) {
        rowCells.push(provided);
      } else if (forMathLive) {
        rowCells.push(r === 0 && c === 0 ? "#0" : "#?");
      } else if (style === "cases") {
        rowCells.push(c === 0 ? `f_{${r + 1}}(x)` : `\\text{cas } ${r + 1}`);
      } else {
        rowCells.push(`a_{${r + 1}${c + 1}}`);
      }
    }
    rowLines.push(rowCells.join(" & "));
  }

  return `\\begin{${style}} ${rowLines.join(" \\\\ ")} \\end{${style}}`;
}

const AMSMATH_PATTERN =
  /\\begin\{(?:pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|matrix|smallmatrix|cases|dcases|align\*?|gather\*?|multline\*?|split|flalign\*?)\}|\\(?:text|dfrac|tfrac|binom|dbinom|tbinom|operatorname|substack|overset|underset|iint|iiint|idotsint)\b/;

const AMSYMB_PATTERN =
  /\\(?:mathbb|mathfrak|leqslant|geqslant|therefore|because|square|blacksquare|varnothing|nexists|subsetneq|supsetneq|lesssim|gtrsim|triangleq|checkmark)\b/;

/**
 * Détecte les paquets LaTeX nécessaires (`amsmath`, `amssymb`) pour compiler
 * sans erreur l'équation donnée.
 */
export function detectRequiredMathPackages(latex: string): ("amsmath" | "amssymb")[] {
  const pkgs: ("amsmath" | "amssymb")[] = [];
  if (AMSMATH_PATTERN.test(latex)) {
    pkgs.push("amsmath");
  }
  if (AMSYMB_PATTERN.test(latex)) {
    pkgs.push("amssymb");
  }
  return pkgs;
}
