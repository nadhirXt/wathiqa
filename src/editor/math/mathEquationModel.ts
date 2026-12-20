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

export type MathStructureGroupId =
  | "structures"
  | "calculus"
  | "greek"
  | "relations"
  | "arrows"
  | "accents"
  | "sets"
  | "functions"
  | "matrices";

export interface MathStructureTemplate {
  id: string;
  group: MathStructureGroupId;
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
    group: "matrices",
    labelFr: "Parenthèses auto",
    labelEn: "Auto parentheses",
    labelAr: "أقواس تلقائية",
    previewLatex: "\\left( x \\right)",
    mathliveSnippet: "\\left( #0 \\right)",
    rawLatexSnippet: "\\left(  \\right)",
  },
  {
    id: "brackets",
    group: "matrices",
    labelFr: "Crochets auto",
    labelEn: "Auto brackets",
    labelAr: "معقوفات تلقائية",
    previewLatex: "\\left[ x \\right]",
    mathliveSnippet: "\\left[ #0 \\right]",
    rawLatexSnippet: "\\left[  \\right]",
  },
  {
    id: "abs",
    group: "matrices",
    labelFr: "Valeur absolue",
    labelEn: "Absolute value",
    labelAr: "قيمة مطلقة",
    previewLatex: "\\left| x \\right|",
    mathliveSnippet: "\\left| #0 \\right|",
    rawLatexSnippet: "\\left|  \\right|",
  },
  {
    id: "vec",
    group: "accents",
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
    group: "greek",
    labelFr: "Alpha",
    labelEn: "Alpha",
    labelAr: "ألفا",
    previewLatex: "\\alpha",
    mathliveSnippet: "\\alpha",
    rawLatexSnippet: "\\alpha",
  },
  {
    id: "sym-beta",
    group: "greek",
    labelFr: "Bêta",
    labelEn: "Beta",
    labelAr: "بيتا",
    previewLatex: "\\beta",
    mathliveSnippet: "\\beta",
    rawLatexSnippet: "\\beta",
  },
  {
    id: "sym-pi",
    group: "greek",
    labelFr: "Pi",
    labelEn: "Pi",
    labelAr: "باي",
    previewLatex: "\\pi",
    mathliveSnippet: "\\pi",
    rawLatexSnippet: "\\pi",
  },
  {
    id: "sym-theta",
    group: "greek",
    labelFr: "Thêta",
    labelEn: "Theta",
    labelAr: "ثيتا",
    previewLatex: "\\theta",
    mathliveSnippet: "\\theta",
    rawLatexSnippet: "\\theta",
  },
  {
    id: "sym-infty",
    group: "relations",
    labelFr: "Infini",
    labelEn: "Infinity",
    labelAr: "لانهاية",
    previewLatex: "\\infty",
    mathliveSnippet: "\\infty",
    rawLatexSnippet: "\\infty",
  },
  {
    id: "sym-pm",
    group: "relations",
    labelFr: "Plus ou moins",
    labelEn: "Plus-minus",
    labelAr: "زائد أو ناقص",
    previewLatex: "\\pm",
    mathliveSnippet: "\\pm",
    rawLatexSnippet: "\\pm",
  },
  {
    id: "sym-leq",
    group: "relations",
    labelFr: "Inférieur ou égal",
    labelEn: "Less or equal",
    labelAr: "أصغر أو يساوي",
    previewLatex: "\\leq",
    mathliveSnippet: "\\leq",
    rawLatexSnippet: "\\leq",
  },
  {
    id: "sym-geq",
    group: "relations",
    labelFr: "Supérieur ou égal",
    labelEn: "Greater or equal",
    labelAr: "أكبر أو يساوي",
    previewLatex: "\\geq",
    mathliveSnippet: "\\geq",
    rawLatexSnippet: "\\geq",
  },
  {
    id: "sym-neq",
    group: "relations",
    labelFr: "Différent",
    labelEn: "Not equal",
    labelAr: "لا يساوي",
    previewLatex: "\\neq",
    mathliveSnippet: "\\neq",
    rawLatexSnippet: "\\neq",
  },
  {
    id: "sym-in",
    group: "relations",
    labelFr: "Appartient à",
    labelEn: "Element of",
    labelAr: "ينتمي إلى",
    previewLatex: "\\in",
    mathliveSnippet: "\\in",
    rawLatexSnippet: "\\in",
  },
  {
    id: "sym-real",
    group: "sets",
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
    group: "arrows",
    labelFr: "Implique",
    labelEn: "Implies",
    labelAr: "يستلزم",
    previewLatex: "\\Rightarrow",
    mathliveSnippet: "\\Rightarrow",
    rawLatexSnippet: "\\Rightarrow",
  },
  // Extra structures
  { id: "dfrac", group: "structures", labelFr: "Grande fraction", labelEn: "Display fraction", labelAr: "كسر كبير", previewLatex: "\\dfrac{a}{b}", mathliveSnippet: "\\dfrac{#0}{#?}", rawLatexSnippet: "\\dfrac{}{}", pkg: "amsmath" },
  { id: "overset", group: "structures", labelFr: "Empilement haut", labelEn: "Overset", labelAr: "فوق", previewLatex: "\\overset{?}{=}", mathliveSnippet: "\\overset{#0}{#?}", rawLatexSnippet: "\\overset{}{}", pkg: "amsmath" },
  { id: "underset", group: "structures", labelFr: "Empilement bas", labelEn: "Underset", labelAr: "تحت", previewLatex: "\\underset{n}{=}", mathliveSnippet: "\\underset{#0}{#?}", rawLatexSnippet: "\\underset{}{}", pkg: "amsmath" },
  // Extra calculus
  { id: "iint", group: "calculus", labelFr: "Intégrale double", labelEn: "Double integral", labelAr: "تكامل ثنائي", previewLatex: "\\iint_{D}", mathliveSnippet: "\\iint_{#0}", rawLatexSnippet: "\\iint_{}", pkg: "amsmath" },
  { id: "iiint", group: "calculus", labelFr: "Intégrale triple", labelEn: "Triple integral", labelAr: "تكامل ثلاثي", previewLatex: "\\iiint_{V}", mathliveSnippet: "\\iiint_{#0}", rawLatexSnippet: "\\iiint_{}", pkg: "amsmath" },
  { id: "oint", group: "calculus", labelFr: "Intégrale contour", labelEn: "Contour integral", labelAr: "تكامل مغلق", previewLatex: "\\oint_{\\gamma}", mathliveSnippet: "\\oint_{#0}", rawLatexSnippet: "\\oint_{}" },
  { id: "deriv", group: "calculus", labelFr: "Dérivée", labelEn: "Derivative", labelAr: "مشتقة", previewLatex: "\\frac{df}{dx}", mathliveSnippet: "\\frac{\\mathrm{d}#0}{\\mathrm{d}x}", rawLatexSnippet: "\\frac{\\mathrm{d}}{\\mathrm{d}x}" },
  { id: "partial", group: "calculus", labelFr: "Dérivée partielle", labelEn: "Partial", labelAr: "مشتقة جزئية", previewLatex: "\\frac{\\partial f}{\\partial x}", mathliveSnippet: "\\frac{\\partial #0}{\\partial x}", rawLatexSnippet: "\\frac{\\partial}{\\partial x}" },
  { id: "nabla", group: "calculus", labelFr: "Gradient Nabla", labelEn: "Nabla", labelAr: "نابلا", previewLatex: "\\nabla", mathliveSnippet: "\\nabla", rawLatexSnippet: "\\nabla" },
  { id: "bigcup", group: "calculus", labelFr: "Union indexée", labelEn: "Big union", labelAr: "اتحاد", previewLatex: "\\bigcup_{i=1}^{n}", mathliveSnippet: "\\bigcup_{#0}^{#?}", rawLatexSnippet: "\\bigcup_{}^{}" },
  { id: "bigcap", group: "calculus", labelFr: "Intersection indexée", labelEn: "Big intersection", labelAr: "تقاطع", previewLatex: "\\bigcap_{i=1}^{n}", mathliveSnippet: "\\bigcap_{#0}^{#?}", rawLatexSnippet: "\\bigcap_{}^{}" },
  // Greek letters (complete set)
  { id: "g-alpha", group: "greek", labelFr: "Alpha", labelEn: "Alpha", labelAr: "ألفا", previewLatex: "\\alpha", mathliveSnippet: "\\alpha", rawLatexSnippet: "\\alpha" },
  { id: "g-beta", group: "greek", labelFr: "Bêta", labelEn: "Beta", labelAr: "بيتا", previewLatex: "\\beta", mathliveSnippet: "\\beta", rawLatexSnippet: "\\beta" },
  { id: "g-gamma", group: "greek", labelFr: "Gamma", labelEn: "Gamma", labelAr: "غاما", previewLatex: "\\gamma", mathliveSnippet: "\\gamma", rawLatexSnippet: "\\gamma" },
  { id: "g-delta", group: "greek", labelFr: "Delta", labelEn: "Delta", labelAr: "دلتا", previewLatex: "\\delta", mathliveSnippet: "\\delta", rawLatexSnippet: "\\delta" },
  { id: "g-eps", group: "greek", labelFr: "Epsilon", labelEn: "Epsilon", labelAr: "إبسيلون", previewLatex: "\\varepsilon", mathliveSnippet: "\\varepsilon", rawLatexSnippet: "\\varepsilon" },
  { id: "g-zeta", group: "greek", labelFr: "Zêta", labelEn: "Zeta", labelAr: "زيتا", previewLatex: "\\zeta", mathliveSnippet: "\\zeta", rawLatexSnippet: "\\zeta" },
  { id: "g-eta", group: "greek", labelFr: "Êta", labelEn: "Eta", labelAr: "إيتا", previewLatex: "\\eta", mathliveSnippet: "\\eta", rawLatexSnippet: "\\eta" },
  { id: "g-theta", group: "greek", labelFr: "Thêta", labelEn: "Theta", labelAr: "ثيتا", previewLatex: "\\theta", mathliveSnippet: "\\theta", rawLatexSnippet: "\\theta" },
  { id: "g-lambda", group: "greek", labelFr: "Lambda", labelEn: "Lambda", labelAr: "لامدا", previewLatex: "\\lambda", mathliveSnippet: "\\lambda", rawLatexSnippet: "\\lambda" },
  { id: "g-mu", group: "greek", labelFr: "Mu", labelEn: "Mu", labelAr: "مو", previewLatex: "\\mu", mathliveSnippet: "\\mu", rawLatexSnippet: "\\mu" },
  { id: "g-pi", group: "greek", labelFr: "Pi", labelEn: "Pi", labelAr: "باي", previewLatex: "\\pi", mathliveSnippet: "\\pi", rawLatexSnippet: "\\pi" },
  { id: "g-rho", group: "greek", labelFr: "Rhô", labelEn: "Rho", labelAr: "رو", previewLatex: "\\rho", mathliveSnippet: "\\rho", rawLatexSnippet: "\\rho" },
  { id: "g-sigma", group: "greek", labelFr: "Sigma", labelEn: "Sigma", labelAr: "سيغما", previewLatex: "\\sigma", mathliveSnippet: "\\sigma", rawLatexSnippet: "\\sigma" },
  { id: "g-tau", group: "greek", labelFr: "Tau", labelEn: "Tau", labelAr: "تاو", previewLatex: "\\tau", mathliveSnippet: "\\tau", rawLatexSnippet: "\\tau" },
  { id: "g-varphi", group: "greek", labelFr: "Phi", labelEn: "Phi", labelAr: "فاي", previewLatex: "\\varphi", mathliveSnippet: "\\varphi", rawLatexSnippet: "\\varphi" },
  { id: "g-psi", group: "greek", labelFr: "Psi", labelEn: "Psi", labelAr: "بساي", previewLatex: "\\psi", mathliveSnippet: "\\psi", rawLatexSnippet: "\\psi" },
  { id: "g-omega", group: "greek", labelFr: "Oméga", labelEn: "Omega", labelAr: "أوميغا", previewLatex: "\\omega", mathliveSnippet: "\\omega", rawLatexSnippet: "\\omega" },
  { id: "g-Gamma", group: "greek", labelFr: "Gamma maj.", labelEn: "Gamma cap.", labelAr: "غاما كبير", previewLatex: "\\Gamma", mathliveSnippet: "\\Gamma", rawLatexSnippet: "\\Gamma" },
  { id: "g-Delta", group: "greek", labelFr: "Delta maj.", labelEn: "Delta cap.", labelAr: "دلتا كبير", previewLatex: "\\Delta", mathliveSnippet: "\\Delta", rawLatexSnippet: "\\Delta" },
  { id: "g-Theta", group: "greek", labelFr: "Thêta maj.", labelEn: "Theta cap.", labelAr: "ثيتا كبير", previewLatex: "\\Theta", mathliveSnippet: "\\Theta", rawLatexSnippet: "\\Theta" },
  { id: "g-Lambda", group: "greek", labelFr: "Lambda maj.", labelEn: "Lambda cap.", labelAr: "لامدا كبير", previewLatex: "\\Lambda", mathliveSnippet: "\\Lambda", rawLatexSnippet: "\\Lambda" },
  { id: "g-Sigma", group: "greek", labelFr: "Sigma maj.", labelEn: "Sigma cap.", labelAr: "سيغما كبير", previewLatex: "\\Sigma", mathliveSnippet: "\\Sigma", rawLatexSnippet: "\\Sigma" },
  { id: "g-Phi", group: "greek", labelFr: "Phi maj.", labelEn: "Phi cap.", labelAr: "فاي كبير", previewLatex: "\\Phi", mathliveSnippet: "\\Phi", rawLatexSnippet: "\\Phi" },
  { id: "g-Omega", group: "greek", labelFr: "Oméga maj.", labelEn: "Omega cap.", labelAr: "أوميغا كبير", previewLatex: "\\Omega", mathliveSnippet: "\\Omega", rawLatexSnippet: "\\Omega" },
  // Relations & logic
  { id: "r-approx", group: "relations", labelFr: "Environ égal", labelEn: "Approx", labelAr: "تقريباً", previewLatex: "\\approx", mathliveSnippet: "\\approx", rawLatexSnippet: "\\approx" },
  { id: "r-equiv", group: "relations", labelFr: "Équivalent", labelEn: "Equivalent", labelAr: "مكافئ", previewLatex: "\\equiv", mathliveSnippet: "\\equiv", rawLatexSnippet: "\\equiv" },
  { id: "r-sim", group: "relations", labelFr: "Similaire", labelEn: "Similar", labelAr: "مشابه", previewLatex: "\\sim", mathliveSnippet: "\\sim", rawLatexSnippet: "\\sim" },
  { id: "r-propto", group: "relations", labelFr: "Proportionnel", labelEn: "Proportional", labelAr: "متناسب", previewLatex: "\\propto", mathliveSnippet: "\\propto", rawLatexSnippet: "\\propto" },
  { id: "r-times", group: "relations", labelFr: "Produit ×", labelEn: "Times", labelAr: "ضرب", previewLatex: "\\times", mathliveSnippet: "\\times", rawLatexSnippet: "\\times" },
  { id: "r-cdot", group: "relations", labelFr: "Point ·", labelEn: "Dot", labelAr: "نقطة ضرب", previewLatex: "\\cdot", mathliveSnippet: "\\cdot", rawLatexSnippet: "\\cdot" },
  { id: "r-circ", group: "relations", labelFr: "Composition", labelEn: "Compose", labelAr: "تركيب", previewLatex: "\\circ", mathliveSnippet: "\\circ", rawLatexSnippet: "\\circ" },
  { id: "r-otimes", group: "relations", labelFr: "Tensoriel", labelEn: "Tensor", labelAr: "تنسور", previewLatex: "\\otimes", mathliveSnippet: "\\otimes", rawLatexSnippet: "\\otimes" },
  { id: "r-forall", group: "relations", labelFr: "Pour tout", labelEn: "For all", labelAr: "لكل", previewLatex: "\\forall", mathliveSnippet: "\\forall", rawLatexSnippet: "\\forall" },
  { id: "r-exists", group: "relations", labelFr: "Il existe", labelEn: "Exists", labelAr: "يوجد", previewLatex: "\\exists", mathliveSnippet: "\\exists", rawLatexSnippet: "\\exists" },
  { id: "r-nexists", group: "relations", labelFr: "N'existe pas", labelEn: "Not exists", labelAr: "لا يوجد", previewLatex: "\\nexists", mathliveSnippet: "\\nexists", rawLatexSnippet: "\\nexists", pkg: "amssymb" },
  { id: "r-notin", group: "relations", labelFr: "N'appartient pas", labelEn: "Not in", labelAr: "لا ينتمي", previewLatex: "\\notin", mathliveSnippet: "\\notin", rawLatexSnippet: "\\notin" },
  { id: "r-subset", group: "relations", labelFr: "Inclus", labelEn: "Subset", labelAr: "مجموعة جزئية", previewLatex: "\\subset", mathliveSnippet: "\\subset", rawLatexSnippet: "\\subset" },
  { id: "r-subseteq", group: "relations", labelFr: "Inclus ou égal", labelEn: "Subset eq", labelAr: "جزئية أو تساوي", previewLatex: "\\subseteq", mathliveSnippet: "\\subseteq", rawLatexSnippet: "\\subseteq" },
  { id: "r-cup", group: "relations", labelFr: "Union", labelEn: "Union", labelAr: "اتحاد", previewLatex: "\\cup", mathliveSnippet: "\\cup", rawLatexSnippet: "\\cup" },
  { id: "r-cap", group: "relations", labelFr: "Intersection", labelEn: "Intersection", labelAr: "تقاطع", previewLatex: "\\cap", mathliveSnippet: "\\cap", rawLatexSnippet: "\\cap" },
  { id: "r-emptyset", group: "relations", labelFr: "Ensemble vide", labelEn: "Empty set", labelAr: "مجموعة خالية", previewLatex: "\\varnothing", mathliveSnippet: "\\varnothing", rawLatexSnippet: "\\varnothing", pkg: "amssymb" },
  { id: "r-land", group: "relations", labelFr: "Et logique", labelEn: "Logical AND", labelAr: "و منطقي", previewLatex: "\\land", mathliveSnippet: "\\land", rawLatexSnippet: "\\land" },
  { id: "r-lor", group: "relations", labelFr: "Ou logique", labelEn: "Logical OR", labelAr: "أو منطقي", previewLatex: "\\lor", mathliveSnippet: "\\lor", rawLatexSnippet: "\\lor" },
  { id: "r-neg", group: "relations", labelFr: "Négation", labelEn: "Negation", labelAr: "نفي", previewLatex: "\\neg", mathliveSnippet: "\\neg", rawLatexSnippet: "\\neg" },
  { id: "r-therefore", group: "relations", labelFr: "Donc", labelEn: "Therefore", labelAr: "إذن", previewLatex: "\\therefore", mathliveSnippet: "\\therefore", rawLatexSnippet: "\\therefore", pkg: "amssymb" },
  { id: "r-because", group: "relations", labelFr: "Car", labelEn: "Because", labelAr: "لأن", previewLatex: "\\because", mathliveSnippet: "\\because", rawLatexSnippet: "\\because", pkg: "amssymb" },
  // Arrows
  { id: "a-to", group: "arrows", labelFr: "Tend vers / vers", labelEn: "To", labelAr: "إلى", previewLatex: "\\to", mathliveSnippet: "\\to", rawLatexSnippet: "\\to" },
  { id: "a-left", group: "arrows", labelFr: "Flèche gauche", labelEn: "Left arrow", labelAr: "سهم يسار", previewLatex: "\\leftarrow", mathliveSnippet: "\\leftarrow", rawLatexSnippet: "\\leftarrow" },
  { id: "a-lr", group: "arrows", labelFr: "Double flèche", labelEn: "Left-right", labelAr: "سهم مزدوج", previewLatex: "\\leftrightarrow", mathliveSnippet: "\\leftrightarrow", rawLatexSnippet: "\\leftrightarrow" },
  { id: "a-Left", group: "arrows", labelFr: "Impliqué par", labelEn: "Implied by", labelAr: "يستلزم عكسيا", previewLatex: "\\Leftarrow", mathliveSnippet: "\\Leftarrow", rawLatexSnippet: "\\Leftarrow" },
  { id: "a-iff", group: "arrows", labelFr: "Équivalence", labelEn: "If and only if", labelAr: "إذا وفقط إذا", previewLatex: "\\Leftrightarrow", mathliveSnippet: "\\Leftrightarrow", rawLatexSnippet: "\\Leftrightarrow" },
  { id: "a-mapsto", group: "arrows", labelFr: "Associe", labelEn: "Maps to", labelAr: "يقابل", previewLatex: "\\mapsto", mathliveSnippet: "\\mapsto", rawLatexSnippet: "\\mapsto" },
  { id: "a-hook", group: "arrows", labelFr: "Injection", labelEn: "Hook arrow", labelAr: "سهم غمر", previewLatex: "\\hookrightarrow", mathliveSnippet: "\\hookrightarrow", rawLatexSnippet: "\\hookrightarrow" },
  { id: "a-xrightarrow", group: "arrows", labelFr: "Flèche annotée", labelEn: "Labeled arrow", labelAr: "سهم بعنوان", previewLatex: "\\xrightarrow{f}", mathliveSnippet: "\\xrightarrow{#0}", rawLatexSnippet: "\\xrightarrow{}", pkg: "amsmath" },
  { id: "a-up", group: "arrows", labelFr: "Flèche haut", labelEn: "Up arrow", labelAr: "سهم أعلى", previewLatex: "\\uparrow", mathliveSnippet: "\\uparrow", rawLatexSnippet: "\\uparrow" },
  { id: "a-down", group: "arrows", labelFr: "Flèche bas", labelEn: "Down arrow", labelAr: "سهم أسفل", previewLatex: "\\downarrow", mathliveSnippet: "\\downarrow", rawLatexSnippet: "\\downarrow" },
  // Accents & Vectors
  { id: "ac-overrightarrow", group: "accents", labelFr: "Vecteur AB", labelEn: "Over vector", labelAr: "متجه AB", previewLatex: "\\overrightarrow{AB}", mathliveSnippet: "\\overrightarrow{#0}", rawLatexSnippet: "\\overrightarrow{}" },
  { id: "ac-hat", group: "accents", labelFr: "Chapeau", labelEn: "Hat", labelAr: "قبعة", previewLatex: "\\hat{x}", mathliveSnippet: "\\hat{#0}", rawLatexSnippet: "\\hat{}" },
  { id: "ac-bar", group: "accents", labelFr: "Barre", labelEn: "Bar", labelAr: "شرطة علوية", previewLatex: "\\bar{x}", mathliveSnippet: "\\bar{#0}", rawLatexSnippet: "\\bar{}" },
  { id: "ac-overline", group: "accents", labelFr: "Surligné", labelEn: "Overline", labelAr: "خط علوي", previewLatex: "\\overline{AB}", mathliveSnippet: "\\overline{#0}", rawLatexSnippet: "\\overline{}" },
  { id: "ac-underline", group: "accents", labelFr: "Souligné", labelEn: "Underline", labelAr: "خط سفلي", previewLatex: "\\underline{x}", mathliveSnippet: "\\underline{#0}", rawLatexSnippet: "\\underline{}" },
  { id: "ac-tilde", group: "accents", labelFr: "Tilde", labelEn: "Tilde", labelAr: "مدة", previewLatex: "\\tilde{x}", mathliveSnippet: "\\tilde{#0}", rawLatexSnippet: "\\tilde{}" },
  { id: "ac-dot", group: "accents", labelFr: "Dérivée point", labelEn: "Dot", labelAr: "نقطة", previewLatex: "\\dot{x}", mathliveSnippet: "\\dot{#0}", rawLatexSnippet: "\\dot{}" },
  { id: "ac-ddot", group: "accents", labelFr: "Dérivée 2 points", labelEn: "Double dot", labelAr: "نقطتان", previewLatex: "\\ddot{x}", mathliveSnippet: "\\ddot{#0}", rawLatexSnippet: "\\ddot{}" },
  { id: "ac-overbrace", group: "accents", labelFr: "Accolade haut", labelEn: "Overbrace", labelAr: "قوس علوي", previewLatex: "\\overbrace{a+b}^{n}", mathliveSnippet: "\\overbrace{#0}^{#?}", rawLatexSnippet: "\\overbrace{}^{}" },
  { id: "ac-underbrace", group: "accents", labelFr: "Accolade bas", labelEn: "Underbrace", labelAr: "قوس سفلي", previewLatex: "\\underbrace{a+b}_{n}", mathliveSnippet: "\\underbrace{#0}_{#?}", rawLatexSnippet: "\\underbrace{}_{}" },
  // Sets & Fonts
  { id: "set-N", group: "sets", labelFr: "Naturels ℕ", labelEn: "Naturals", labelAr: "الطبيعية", previewLatex: "\\mathbb{N}", mathliveSnippet: "\\mathbb{N}", rawLatexSnippet: "\\mathbb{N}", pkg: "amssymb" },
  { id: "set-Z", group: "sets", labelFr: "Entiers ℤ", labelEn: "Integers", labelAr: "الصحيحة", previewLatex: "\\mathbb{Z}", mathliveSnippet: "\\mathbb{Z}", rawLatexSnippet: "\\mathbb{Z}", pkg: "amssymb" },
  { id: "set-Q", group: "sets", labelFr: "Rationnels ℚ", labelEn: "Rationals", labelAr: "الكسرية", previewLatex: "\\mathbb{Q}", mathliveSnippet: "\\mathbb{Q}", rawLatexSnippet: "\\mathbb{Q}", pkg: "amssymb" },
  { id: "set-C", group: "sets", labelFr: "Complexes ℂ", labelEn: "Complex", labelAr: "العقدية", previewLatex: "\\mathbb{C}", mathliveSnippet: "\\mathbb{C}", rawLatexSnippet: "\\mathbb{C}", pkg: "amssymb" },
  { id: "set-E", group: "sets", labelFr: "Espérance 𝔼", labelEn: "Expectation", labelAr: "التوقع", previewLatex: "\\mathbb{E}", mathliveSnippet: "\\mathbb{E}", rawLatexSnippet: "\\mathbb{E}", pkg: "amssymb" },
  { id: "set-P", group: "sets", labelFr: "Probabilité ℙ", labelEn: "Probability", labelAr: "الاحتمال", previewLatex: "\\mathbb{P}", mathliveSnippet: "\\mathbb{P}", rawLatexSnippet: "\\mathbb{P}", pkg: "amssymb" },
  { id: "set-calL", group: "sets", labelFr: "Calligraphique L", labelEn: "Calligraphic L", labelAr: "خط L", previewLatex: "\\mathcal{L}", mathliveSnippet: "\\mathcal{L}", rawLatexSnippet: "\\mathcal{L}" },
  { id: "set-calF", group: "sets", labelFr: "Calligraphique F", labelEn: "Calligraphic F", labelAr: "خط F", previewLatex: "\\mathcal{F}", mathliveSnippet: "\\mathcal{F}", rawLatexSnippet: "\\mathcal{F}" },
  { id: "set-calO", group: "sets", labelFr: "Grand O", labelEn: "Big O", labelAr: "O الكبير", previewLatex: "\\mathcal{O}", mathliveSnippet: "\\mathcal{O}(#0)", rawLatexSnippet: "\\mathcal{O}()" },
  { id: "set-frak", group: "sets", labelFr: "Gothique", labelEn: "Fraktur", labelAr: "خط قوطي", previewLatex: "\\mathfrak{g}", mathliveSnippet: "\\mathfrak{#0}", rawLatexSnippet: "\\mathfrak{}", pkg: "amssymb" },
  { id: "set-bf", group: "sets", labelFr: "Gras math", labelEn: "Math bold", labelAr: "عريض رياضي", previewLatex: "\\mathbf{x}", mathliveSnippet: "\\mathbf{#0}", rawLatexSnippet: "\\mathbf{}" },
  { id: "set-text", group: "sets", labelFr: "Texte dans équation", labelEn: "Text", labelAr: "نص", previewLatex: "\\text{si}", mathliveSnippet: "\\text{#0}", rawLatexSnippet: "\\text{}", pkg: "amsmath" },
  { id: "set-rm", group: "sets", labelFr: "Romain (d, e)", labelEn: "Roman", labelAr: "لاتيني", previewLatex: "\\mathrm{d}", mathliveSnippet: "\\mathrm{#0}", rawLatexSnippet: "\\mathrm{}" },
  // Functions
  { id: "f-sin", group: "functions", labelFr: "Sinus", labelEn: "Sine", labelAr: "جيب", previewLatex: "\\sin(x)", mathliveSnippet: "\\sin(#0)", rawLatexSnippet: "\\sin()" },
  { id: "f-cos", group: "functions", labelFr: "Cosinus", labelEn: "Cosine", labelAr: "جيب التمام", previewLatex: "\\cos(x)", mathliveSnippet: "\\cos(#0)", rawLatexSnippet: "\\cos()" },
  { id: "f-tan", group: "functions", labelFr: "Tangente", labelEn: "Tangent", labelAr: "ظل", previewLatex: "\\tan(x)", mathliveSnippet: "\\tan(#0)", rawLatexSnippet: "\\tan()" },
  { id: "f-arcsin", group: "functions", labelFr: "Arcsin", labelEn: "Arcsin", labelAr: "جيب عكسي", previewLatex: "\\arcsin(x)", mathliveSnippet: "\\arcsin(#0)", rawLatexSnippet: "\\arcsin()" },
  { id: "f-ln", group: "functions", labelFr: "Log naturel", labelEn: "Natural log", labelAr: "لوغاريتم طبيعي", previewLatex: "\\ln(x)", mathliveSnippet: "\\ln(#0)", rawLatexSnippet: "\\ln()" },
  { id: "f-log", group: "functions", labelFr: "Log base b", labelEn: "Log base b", labelAr: "لوغاريتم", previewLatex: "\\log_{2}(x)", mathliveSnippet: "\\log_{#0}(#?)", rawLatexSnippet: "\\log_{}()" },
  { id: "f-exp", group: "functions", labelFr: "Exponentielle", labelEn: "Exp", labelAr: "أسي", previewLatex: "\\exp(x)", mathliveSnippet: "\\exp(#0)", rawLatexSnippet: "\\exp()" },
  { id: "f-det", group: "functions", labelFr: "Déterminant", labelEn: "Determinant", labelAr: "محدد", previewLatex: "\\det(A)", mathliveSnippet: "\\det(#0)", rawLatexSnippet: "\\det()" },
  { id: "f-ker", group: "functions", labelFr: "Noyau", labelEn: "Kernel", labelAr: "نواة", previewLatex: "\\ker(f)", mathliveSnippet: "\\ker(#0)", rawLatexSnippet: "\\ker()" },
  { id: "f-dim", group: "functions", labelFr: "Dimension", labelEn: "Dimension", labelAr: "بعد", previewLatex: "\\dim(E)", mathliveSnippet: "\\dim(#0)", rawLatexSnippet: "\\dim()" },
  { id: "f-max", group: "functions", labelFr: "Maximum", labelEn: "Max", labelAr: "أقصى", previewLatex: "\\max_{x}", mathliveSnippet: "\\max_{#0}", rawLatexSnippet: "\\max_{}" },
  { id: "f-min", group: "functions", labelFr: "Minimum", labelEn: "Min", labelAr: "أدنى", previewLatex: "\\min_{x}", mathliveSnippet: "\\min_{#0}", rawLatexSnippet: "\\min_{}" },
  { id: "f-sup", group: "functions", labelFr: "Borne sup.", labelEn: "Supremum", labelAr: "حد أعلى", previewLatex: "\\sup", mathliveSnippet: "\\sup_{#0}", rawLatexSnippet: "\\sup_{}" },
  { id: "f-inf", group: "functions", labelFr: "Borne inf.", labelEn: "Infimum", labelAr: "حد أدنى", previewLatex: "\\inf", mathliveSnippet: "\\inf_{#0}", rawLatexSnippet: "\\inf_{}" },
  { id: "f-argmin", group: "functions", labelFr: "Argmin", labelEn: "Argmin", labelAr: "وسيط الأدنى", previewLatex: "\\arg\\min_{x}", mathliveSnippet: "\\arg\\min_{#0}", rawLatexSnippet: "\\arg\\min_{}" },
  { id: "f-argmax", group: "functions", labelFr: "Argmax", labelEn: "Argmax", labelAr: "وسيط الأقصى", previewLatex: "\\arg\\max_{x}", mathliveSnippet: "\\arg\\max_{#0}", rawLatexSnippet: "\\arg\\max_{}" },
  // Extra delimiters inside matrices/systems
  { id: "m-norm", group: "matrices", labelFr: "Norme", labelEn: "Norm", labelAr: "معيار", previewLatex: "\\|x\\|", mathliveSnippet: "\\left\\| #0 \\right\\|", rawLatexSnippet: "\\left\\|  \\right\\|" },
  { id: "m-inner", group: "matrices", labelFr: "Produit scalaire", labelEn: "Inner product", labelAr: "جداء سلمي", previewLatex: "\\langle x, y \\rangle", mathliveSnippet: "\\left\\langle #0, #? \\right\\rangle", rawLatexSnippet: "\\left\\langle , \\right\\rangle" },
  { id: "m-floor", group: "matrices", labelFr: "Partie entière", labelEn: "Floor", labelAr: "الجزء الصحيح", previewLatex: "\\lfloor x \\rfloor", mathliveSnippet: "\\left\\lfloor #0 \\right\\rfloor", rawLatexSnippet: "\\left\\lfloor  \\right\\rfloor" },
  { id: "m-ceil", group: "matrices", labelFr: "Plafond", labelEn: "Ceiling", labelAr: "السقف", previewLatex: "\\lceil x \\rceil", mathliveSnippet: "\\left\\lceil #0 \\right\\rceil", rawLatexSnippet: "\\left\\lceil  \\right\\rceil" },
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

export function isNumberedEquationKind(kind: MathEquationKind): boolean {
  return kind === "equation" || kind === "align" || kind === "gather";
}

export function toggleNumberedEquationKind(
  kind: MathEquationKind,
  numbered: boolean,
): MathEquationKind {
  if (numbered) {
    if (kind === "equation*") return "equation";
    if (kind === "align*") return "align";
    if (kind === "gather*") return "gather";
    if (kind === "$$" || kind === "\\[" || kind === "$" || kind === "\\(") {
      return "equation";
    }
    return kind;
  }
  if (kind === "equation") return "equation*";
  if (kind === "align") return "align*";
  if (kind === "gather") return "gather*";
  return kind;
}

export function extractEquationLabel(latex: string): string {
  const m = /\\label\s*\{([^}]+)\}/.exec(latex);
  return m?.[1]?.trim() ?? "";
}

export function stripEquationLabelForPreview(latex: string): string {
  return latex
    .replace(/\\label\s*\{[^}]*\}/g, "")
    .replace(/\\(?:nonumber|notag)\b/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function upsertEquationLabel(inner: string, label: string): string {
  const withoutOld = inner
    .replace(/\\label\s*\{[^}]*\}/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  const cleanLabel = label
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9:_-]/g, "");
  if (!cleanLabel) return withoutOld;
  if (!withoutOld) return `\\label{${cleanLabel}}`;
  return `${withoutOld}\n  \\label{${cleanLabel}}`;
}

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
