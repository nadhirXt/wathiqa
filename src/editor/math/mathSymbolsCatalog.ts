import type { UiLang } from "../../i18n/types.ts";

export type MathSymbolCategoryId =
  | "frequent"
  | "structures"
  | "greek"
  | "operators"
  | "relations"
  | "sets-logic"
  | "arrows"
  | "accents";

export interface MathSymbolCategoryMeta {
  id: MathSymbolCategoryId;
  icon: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
}

export interface MathSymbolEntry {
  id: string;
  latex: string;
  /** Expression KaTeX rendue sur le bouton (avec gabarits visuels a, b, n pour les structures). */
  preview: string;
  category: Exclude<MathSymbolCategoryId, "frequent">;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  keywords: string;
  /** Position explicite du curseur après insertion ; sinon calculée sur le premier `{}`. */
  cursorOffset?: number;
  /** Paquet LaTeX requis si non standard (`amsmath` ou `amssymb`). */
  pkg?: "amsmath" | "amssymb";
  /** Affiche aussi le symbole dans l'onglet Fréquents. */
  frequent?: boolean;
}

export const MATH_SYMBOL_CATEGORIES: readonly MathSymbolCategoryMeta[] = [
  { id: "frequent", icon: "★", labelFr: "Fréquents", labelEn: "Frequent", labelAr: "الشائعة" },
  { id: "structures", icon: "∑", labelFr: "Structures", labelEn: "Structures", labelAr: "البنى" },
  { id: "greek", icon: "α", labelFr: "Grec", labelEn: "Greek", labelAr: "اليونانية" },
  { id: "operators", icon: "±", labelFr: "Opérateurs", labelEn: "Operators", labelAr: "العمليات" },
  { id: "relations", icon: "≤", labelFr: "Relations", labelEn: "Relations", labelAr: "العلاقات" },
  { id: "sets-logic", icon: "ℝ", labelFr: "Ensembles", labelEn: "Sets & Logic", labelAr: "المجموعات" },
  { id: "arrows", icon: "⇒", labelFr: "Flèches", labelEn: "Arrows", labelAr: "الأسهم" },
  { id: "accents", icon: "x̂", labelFr: "Accents", labelEn: "Accents", labelAr: "التشكيل" },
];

const RECENT_MATH_STORAGE_KEY = "wathiqa.recentMathSymbols";
export const MAX_RECENT_MATH_SYMBOLS = 12;

type SymTuple = [
  id: string,
  latex: string,
  preview: string,
  category: Exclude<MathSymbolCategoryId, "frequent">,
  labelFr: string,
  labelEn: string,
  labelAr: string,
  keywords: string,
  opts?: { pkg?: "amsmath" | "amssymb"; frequent?: boolean; cursorOffset?: number },
];

function s(
  id: string,
  latex: string,
  preview: string,
  category: Exclude<MathSymbolCategoryId, "frequent">,
  labelFr: string,
  labelEn: string,
  labelAr: string,
  keywords: string,
  opts?: { pkg?: "amsmath" | "amssymb"; frequent?: boolean; cursorOffset?: number },
): SymTuple {
  return [id, latex, preview, category, labelFr, labelEn, labelAr, keywords, opts];
}

const RAW_SYMBOLS: readonly SymTuple[] = [
  // ==================== 1. STRUCTURES (30) ====================
  s("frac", "\\frac{}{}", "\\frac{a}{b}", "structures", "Fraction", "Fraction", "كسر", "fraction div quotient كسر", { frequent: true }),
  s("dfrac", "\\dfrac{}{}", "\\dfrac{a}{b}", "structures", "Grande fraction", "Display fraction", "كسر كبير", "dfrac fraction grande كسر", { pkg: "amsmath" }),
  s("tfrac", "\\tfrac{}{}", "\\tfrac{a}{b}", "structures", "Petite fraction", "Text fraction", "كسر صغير", "tfrac fraction petite كسر", { pkg: "amsmath" }),
  s("sqrt", "\\sqrt{}", "\\sqrt{x}", "structures", "Racine carrée", "Square root", "جذر تربيعي", "sqrt racine root جذر", { frequent: true }),
  s("sqrtn", "\\sqrt[]{}", "\\sqrt[n]{x}", "structures", "Racine n-ième", "n-th root", "جذر نوني", "sqrt root racine nieme جذر", { cursorOffset: 6 }),
  s("pow", "^{}", "x^{n}", "structures", "Exposant / Puissance", "Superscript / Power", "أس / قوة", "power puissance exposant sup أس قوة", { frequent: true }),
  s("sub", "_{}", "x_{i}", "structures", "Indice", "Subscript", "دليل سفلي", "subscript indice sub دليل", { frequent: true }),
  s("subsup", "_{}^{}", "x_{i}^{n}", "structures", "Indice et exposant", "Subscript & superscript", "دليل وأس", "indice exposant sub sup"),
  s("sum", "\\sum_{i=1}^{n} ", "\\sum_{i=1}^{n}", "structures", "Somme", "Summation", "مجموع", "sum somme sigma مجموع", { frequent: true, cursorOffset: 6 }),
  s("sum-empty", "\\sum_{}^{}", "\\sum_{k}^{}", "structures", "Somme vide", "Empty summation", "مجموع فارغ", "sum somme sigma مجموع"),
  s("prod", "\\prod_{i=1}^{n} ", "\\prod_{i=1}^{n}", "structures", "Produit", "Product", "جداء", "prod produit pi جداء", { frequent: true, cursorOffset: 7 }),
  s("coprod", "\\coprod_{i=1}^{n} ", "\\coprod_{i=1}^{n}", "structures", "Coproduit", "Coproduct", "جداء مرافق", "coprod coproduit", { cursorOffset: 9 }),
  s("int", "\\int_{a}^{b} ", "\\int_{a}^{b}", "structures", "Intégrale définie", "Definite integral", "تكامل محدد", "int integrale integral تكامل", { frequent: true, cursorOffset: 6 }),
  s("int-indef", "\\int ", "\\int f(x)\\,dx", "structures", "Intégrale indéfinie", "Indefinite integral", "تكامل غير محدد", "int integrale integral تكامل"),
  s("iint", "\\iint_{} ", "\\iint_{D}", "structures", "Intégrale double", "Double integral", "تكامل ثنائي", "iint double integral تكامل", { pkg: "amsmath" }),
  s("iiint", "\\iiint_{} ", "\\iiint_{V}", "structures", "Intégrale triple", "Triple integral", "تكامل ثلاثي", "iiint triple integral تكامل", { pkg: "amsmath" }),
  s("oint", "\\oint_{} ", "\\oint_{C}", "structures", "Intégrale curviligne", "Contour integral", "تكامل مغلق", "oint contour curviligne تكامل"),
  s("lim", "\\lim_{x \\to \\infty} ", "\\lim_{x \\to \\infty}", "structures", "Limite", "Limit", "نهاية", "lim limite limit نهاية", { frequent: true, cursorOffset: 6 }),
  s("limsup", "\\limsup_{n \\to \\infty} ", "\\limsup_{n \\to \\infty}", "structures", "Limite supérieure", "Limit superior", "نهاية عليا", "limsup limite superieure", { cursorOffset: 9 }),
  s("liminf", "\\liminf_{n \\to \\infty} ", "\\liminf_{n \\to \\infty}", "structures", "Limite inférieure", "Limit inferior", "نهاية دنيا", "liminf limite inferieure", { cursorOffset: 9 }),
  s("binom", "\\binom{}{}", "\\binom{n}{k}", "structures", "Coefficient binomial", "Binomial coefficient", "معامل ثنائي الحد", "binom combinaison binomial توافيق", { pkg: "amsmath", frequent: true }),
  s("deriv", "\\frac{d}{dx}", "\\frac{d}{dx}", "structures", "Dérivée d/dx", "Derivative d/dx", "مشتقة", "derivee derivative diff مشتقة", { cursorOffset: 7 }),
  s("pderiv", "\\frac{\\partial }{\\partial x}", "\\frac{\\partial f}{\\partial x}", "structures", "Dérivée partielle", "Partial derivative", "مشتقة جزئية", "partial derivee partielle مشتقة جزئية", { cursorOffset: 15 }),
  s("parens", "\\left(  \\right)", "\\left( x \\right)", "structures", "Parenthèses adaptatives", "Auto-sized parentheses", "أقواس متكيفة", "left right parentheses اقواس", { cursorOffset: 7 }),
  s("brackets", "\\left[  \\right]", "\\left[ x \\right]", "structures", "Crochets adaptatifs", "Auto-sized brackets", "معقوفات متكيفة", "left right crochets brackets", { cursorOffset: 7 }),
  s("braces", "\\left\\{  \\right\\}", "\\left\\{ x \\right\\}", "structures", "Accolades adaptatives", "Auto-sized braces", "حاضنات متكيفة", "left right accolades braces ensemble", { cursorOffset: 8 }),
  s("pmatrix", "\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "structures", "Matrice (parenthèses)", "Parenthesized matrix", "مصفوفة بأقواس", "matrix matrice pmatrix مصفوفة", { pkg: "amsmath", frequent: true, cursorOffset: 16 }),
  s("bmatrix", "\\begin{bmatrix}  &  \\\\  &  \\end{bmatrix}", "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}", "structures", "Matrice [crochets]", "Bracketed matrix", "مصفوفة بمعقوفات", "matrix matrice bmatrix مصفوفة", { pkg: "amsmath", cursorOffset: 16 }),
  s("vmatrix", "\\begin{vmatrix}  &  \\\\  &  \\end{vmatrix}", "\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}", "structures", "Déterminant |matrice|", "Determinant matrix", "محدد مصفوفة", "det determinant vmatrix محدد", { pkg: "amsmath", cursorOffset: 16 }),
  s("cases", "\\begin{cases}  & \\text{si }  \\\\  & \\text{sinon} \\end{cases}", "\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}", "structures", "Système par cas", "Piecewise cases", "تعريف بحالات", "cases systeme morceaux حالات", { pkg: "amsmath", frequent: true, cursorOffset: 14 }),

  // ==================== 2. GREC (42) ====================
  s("alpha", "\\alpha", "\\alpha", "greek", "Alpha", "Alpha", "ألفا", "alpha grec greek ألفا", { frequent: true }),
  s("beta", "\\beta", "\\beta", "greek", "Bêta", "Beta", "بيتا", "beta grec greek بيتا", { frequent: true }),
  s("gamma", "\\gamma", "\\gamma", "greek", "Gamma", "Gamma", "غاما", "gamma grec greek غاما"),
  s("delta", "\\delta", "\\delta", "greek", "Delta", "Delta", "دلتا", "delta grec greek دلتا", { frequent: true }),
  s("epsilon", "\\epsilon", "\\epsilon", "greek", "Epsilon", "Epsilon", "إبسيلون", "epsilon grec greek"),
  s("varepsilon", "\\varepsilon", "\\varepsilon", "greek", "Epsilon courbe", "Curly epsilon", "إبسيلون منحنٍ", "varepsilon epsilon grec", { frequent: true }),
  s("zeta", "\\zeta", "\\zeta", "greek", "Zêta", "Zeta", "زيتا", "zeta grec greek"),
  s("eta", "\\eta", "\\eta", "greek", "Êta", "Eta", "إيتا", "eta grec greek"),
  s("theta", "\\theta", "\\theta", "greek", "Thêta", "Theta", "ثيتا", "theta angle grec ثيتا", { frequent: true }),
  s("vartheta", "\\vartheta", "\\vartheta", "greek", "Thêta variante", "Variant theta", "ثيتا بديلة", "vartheta theta grec"),
  s("iota", "\\iota", "\\iota", "greek", "Iota", "Iota", "يوتا", "iota grec greek"),
  s("kappa", "\\kappa", "\\kappa", "greek", "Kappa", "Kappa", "كابا", "kappa grec greek"),
  s("lambda", "\\lambda", "\\lambda", "greek", "Lambda", "Lambda", "لامدا", "lambda valeur propre eigenvalue لامدا", { frequent: true }),
  s("mu", "\\mu", "\\mu", "greek", "Mu", "Mu", "ميو", "mu moyenne mean grec ميو", { frequent: true }),
  s("nu", "\\nu", "\\nu", "greek", "Nu", "Nu", "نيو", "nu grec greek"),
  s("xi", "\\xi", "\\xi", "greek", "Xi", "Xi", "كساي", "xi grec greek"),
  s("pi", "\\pi", "\\pi", "greek", "Pi", "Pi", "باي", "pi cercle circle باي", { frequent: true }),
  s("varpi", "\\varpi", "\\varpi", "greek", "Pi variante", "Variant pi", "باي بديلة", "varpi pi grec"),
  s("rho", "\\rho", "\\rho", "greek", "Rhô", "Rho", "رو", "rho correlation densite grec"),
  s("varrho", "\\varrho", "\\varrho", "greek", "Rhô variante", "Variant rho", "رو بديلة", "varrho rho grec"),
  s("sigma", "\\sigma", "\\sigma", "greek", "Sigma", "Sigma", "سيغما", "sigma ecart-type std grec سيغما", { frequent: true }),
  s("varsigma", "\\varsigma", "\\varsigma", "greek", "Sigma final", "Final sigma", "سيغما نهائية", "varsigma sigma grec"),
  s("tau", "\\tau", "\\tau", "greek", "Tau", "Tau", "تاو", "tau grec greek"),
  s("upsilon", "\\upsilon", "\\upsilon", "greek", "Upsilon", "Upsilon", "أبسيلون", "upsilon grec greek"),
  s("phi", "\\phi", "\\phi", "greek", "Phi", "Phi", "فاي", "phi grec greek"),
  s("varphi", "\\varphi", "\\varphi", "greek", "Phi courbe", "Curly phi", "فاي منحنٍ", "varphi phi grec", { frequent: true }),
  s("chi", "\\chi", "\\chi", "greek", "Khi", "Chi", "كاي", "chi khi statistique grec"),
  s("psi", "\\psi", "\\psi", "greek", "Psi", "Psi", "بساي", "psi onde grec"),
  s("omega", "\\omega", "\\omega", "greek", "Oméga", "Omega", "أوميغا", "omega frequence grec أوميغا", { frequent: true }),
  s("Gamma", "\\Gamma", "\\Gamma", "greek", "Gamma majuscule", "Capital Gamma", "غاما كبيرة", "Gamma majuscule grec"),
  s("Delta", "\\Delta", "\\Delta", "greek", "Delta majuscule", "Capital Delta", "دلتا كبيرة", "Delta discriminant variation دلتا", { frequent: true }),
  s("Theta", "\\Theta", "\\Theta", "greek", "Thêta majuscule", "Capital Theta", "ثيتا كبيرة", "Theta majuscule grec"),
  s("Lambda", "\\Lambda", "\\Lambda", "greek", "Lambda majuscule", "Capital Lambda", "لامدا كبيرة", "Lambda majuscule grec"),
  s("Xi", "\\Xi", "\\Xi", "greek", "Xi majuscule", "Capital Xi", "كساي كبيرة", "Xi majuscule grec"),
  s("Pi", "\\Pi", "\\Pi", "greek", "Pi majuscule", "Capital Pi", "باي كبيرة", "Pi majuscule grec"),
  s("Sigma", "\\Sigma", "\\Sigma", "greek", "Sigma majuscule", "Capital Sigma", "سيغما كبيرة", "Sigma somme covariance majuscule"),
  s("Upsilon", "\\Upsilon", "\\Upsilon", "greek", "Upsilon majuscule", "Capital Upsilon", "أبسيلون كبيرة", "Upsilon majuscule grec"),
  s("Phi", "\\Phi", "\\Phi", "greek", "Phi majuscule", "Capital Phi", "فاي كبيرة", "Phi majuscule grec"),
  s("Psi", "\\Psi", "\\Psi", "greek", "Psi majuscule", "Capital Psi", "بساي كبيرة", "Psi majuscule grec"),
  s("Omega", "\\Omega", "\\Omega", "greek", "Oméga majuscule", "Capital Omega", "أوميغا كبيرة", "Omega univers ohm majuscule", { frequent: true }),
  s("ell", "\\ell", "\\ell", "greek", "l cursif", "Script small l", "لام مائلة", "ell l cursif"),
  s("hbar", "\\hbar", "\\hbar", "greek", "h barre (Planck)", "Reduced Planck h-bar", "ثابت بلانك المخفض", "hbar planck physique"),

  // ==================== 3. OPÉRATEURS (52) ====================
  s("pm", "\\pm", "\\pm", "operators", "Plus ou moins", "Plus-minus", "زائد أو ناقص", "pm plus moins plusminus زائد ناقص", { frequent: true }),
  s("mp", "\\mp", "\\mp", "operators", "Moins ou plus", "Minus-plus", "ناقص أو زائد", "mp moins plus"),
  s("times", "\\times", "\\times", "operators", "Multiplication ×", "Times", "ضرب", "times fois produit multiplication ضرب", { frequent: true }),
  s("div", "\\div", "\\div", "operators", "Division ÷", "Division", "قسمة", "div division divise قسمة"),
  s("cdot", "\\cdot", "\\cdot", "operators", "Point multiplicatif", "Center dot", "نقطة ضرب", "cdot point dot scalaire ضرب", { frequent: true }),
  s("ast", "\\ast", "\\ast", "operators", "Astérisque / Convolution", "Asterisk / Convolution", "نجمة / التفاف", "ast star convolution"),
  s("star", "\\star", "\\star", "operators", "Étoile", "Star", "نجمة", "star etoile"),
  s("circ", "\\circ", "\\circ", "operators", "Composition ○", "Composition", "تركيب دوال", "circ rond composition تركيب"),
  s("bullet", "\\bullet", "\\bullet", "operators", "Puce pleine", "Bullet", "نقطة ممتلئة", "bullet puce"),
  s("oplus", "\\oplus", "\\oplus", "operators", "Somme directe ⊕", "Direct sum", "جمع مباشر", "oplus somme directe xor"),
  s("ominus", "\\ominus", "\\ominus", "operators", "Moins cerclé ⊖", "Circled minus", "طرح دائري", "ominus"),
  s("otimes", "\\otimes", "\\otimes", "operators", "Produit tensoriel ⊗", "Tensor product", "جداء موتر", "otimes tenseur tensor produit"),
  s("oslash", "\\oslash", "\\oslash", "operators", "Division cerclée ⊘", "Circled slash", "قسمة دائرية", "oslash"),
  s("odot", "\\odot", "\\odot", "operators", "Produit Hadamard ⊙", "Circled dot", "جداء هادامار", "odot hadamard"),
  s("cup", "\\cup", "\\cup", "operators", "Union ∪", "Union", "اتحاد", "cup union reunion اتحاد", { frequent: true }),
  s("cap", "\\cap", "\\cap", "operators", "Intersection ∩", "Intersection", "تقاطع", "cap intersection تقاطع", { frequent: true }),
  s("setminus", "\\setminus", "\\setminus", "operators", "Différence d'ensembles", "Set difference", "فرق مجموعتين", "setminus difference prive"),
  s("uplus", "\\uplus", "\\uplus", "operators", "Union disjointe ⊎", "Disjoint union", "اتحاد منفصل", "uplus union disjointe"),
  s("sqcap", "\\sqcap", "\\sqcap", "operators", "Infimum carré", "Square cap", "تقاطع مربع", "sqcap"),
  s("sqcup", "\\sqcup", "\\sqcup", "operators", "Union disjointe carrée", "Square cup", "اتحاد مربع", "sqcup"),
  s("bigcup", "\\bigcup_{i=1}^{n} ", "\\bigcup_{i=1}^{n}", "operators", "Grande union", "Big union", "اتحاد كبير", "bigcup grande union", { cursorOffset: 9 }),
  s("bigcap", "\\bigcap_{i=1}^{n} ", "\\bigcap_{i=1}^{n}", "operators", "Grande intersection", "Big intersection", "تقاطع كبير", "bigcap grande intersection", { cursorOffset: 9 }),
  s("bigoplus", "\\bigoplus_{i=1}^{n} ", "\\bigoplus_{i=1}^{n}", "operators", "Grande somme directe", "Big direct sum", "جمع مباشر كبير", "bigoplus", { cursorOffset: 11 }),
  s("bigotimes", "\\bigotimes_{i=1}^{n} ", "\\bigotimes_{i=1}^{n}", "operators", "Grand produit tensoriel", "Big tensor product", "جداء موتر كبير", "bigotimes", { cursorOffset: 12 }),
  s("wedge", "\\wedge", "\\wedge", "operators", "Produit extérieur ∧", "Wedge / Exterior", "جداء خارجي", "wedge exterieur et"),
  s("vee", "\\vee", "\\vee", "operators", "Disjonction / Sup ∨", "Vee / Join", "أو / حد أعلى", "vee ou join"),
  s("dagger", "\\dagger", "\\dagger", "operators", "Adjoint †", "Dagger / Adjoint", "مرافق هرميتي", "dagger adjoint"),
  s("ddagger", "\\ddagger", "\\ddagger", "operators", "Double croix ‡", "Double dagger", "صليب مزدوج", "ddagger"),
  s("partial", "\\partial", "\\partial", "operators", "Dérivée partielle ∂", "Partial symbol", "تفاضل جزئي", "partial derivee partielle ∂", { frequent: true }),
  s("nabla", "\\nabla", "\\nabla", "operators", "Gradient / Nabla ∇", "Nabla / Gradient", "نابلا / تدرج", "nabla gradient divergence laplacien"),
  s("infty", "\\infty", "\\infty", "operators", "Infini ∞", "Infinity", "لانهاية", "infty infini infinity لانهاية", { frequent: true }),
  s("prime", "\\prime", "f^{\\prime}", "operators", "Prime ′", "Prime", "شرطة مشتقة", "prime derivee"),
  s("angle", "\\angle", "\\angle", "operators", "Angle ∠", "Angle", "زاوية", "angle geometrie زاوية"),
  s("triangle", "\\triangle", "\\triangle", "operators", "Triangle △", "Triangle", "مثلث", "triangle geometrie مثلث"),
  s("Re", "\\Re", "\\Re", "operators", "Partie réelle", "Real part", "الجزء الحقيقي", "Re reel real complexe"),
  s("Im", "\\Im", "\\Im", "operators", "Partie imaginaire", "Imaginary part", "الجزء التخيلي", "Im imaginaire imaginary complexe"),
  s("aleph", "\\aleph", "\\aleph", "operators", "Aleph ℵ", "Aleph", "ألف عبرية", "aleph cardinal"),
  s("wp", "\\wp", "\\wp", "operators", "p de Weierstrass ℘", "Weierstrass p", "دالة فايرشتراس", "wp weierstrass parties"),
  s("sin", "\\sin", "\\sin", "operators", "Sinus", "Sine", "جيب", "sin sinus sine جا"),
  s("cos", "\\cos", "\\cos", "operators", "Cosinus", "Cosine", "جيب التمام", "cos cosinus cosine جتا"),
  s("tan", "\\tan", "\\tan", "operators", "Tangente", "Tangent", "ظل", "tan tangente tangent ظا"),
  s("arcsin", "\\arcsin", "\\arcsin", "operators", "Arc sinus", "Arcsine", "جيب عكسي", "arcsin"),
  s("arccos", "\\arccos", "\\arccos", "operators", "Arc cosinus", "Arccosine", "جيب تمام عكسي", "arccos"),
  s("arctan", "\\arctan", "\\arctan", "operators", "Arc tangente", "Arctangent", "ظل عكسي", "arctan"),
  s("ln", "\\ln", "\\ln", "operators", "Logarithme népérien", "Natural log", "لوغاريتم طبيعي", "ln logarithme log لوغاريتم"),
  s("log", "\\log", "\\log", "operators", "Logarithme", "Logarithm", "لوغاريتم", "log logarithme لوغاريتم"),
  s("exp", "\\exp", "\\exp", "operators", "Exponentielle", "Exponential", "دالة أسية", "exp exponentielle أسية"),
  s("det", "\\det", "\\det", "operators", "Déterminant", "Determinant", "محدد", "det determinant محدد"),
  s("max", "\\max", "\\max", "operators", "Maximum", "Maximum", "قيمة عظمى", "max maximum عظمى"),
  s("min", "\\min", "\\min", "operators", "Minimum", "Minimum", "قيمة صغرى", "min minimum صغرى"),
  s("sup", "\\sup", "\\sup", "operators", "Borne supérieure", "Supremum", "حد أعلى أصغر", "sup supremum borne"),
  s("inf", "\\inf", "\\inf", "operators", "Borne inférieure", "Infimum", "حد أدنى أكبر", "inf infimum borne"),

  // ==================== 4. RELATIONS (42) ====================
  s("neq", "\\neq", "\\neq", "relations", "Différent de ≠", "Not equal", "لا يساوي", "neq different inegal لا يساوي", { frequent: true }),
  s("leq", "\\leq", "\\leq", "relations", "Inférieur ou égal ≤", "Less than or equal", "أصغر أو يساوي", "leq inferieur egal le أصغر أو يساوي", { frequent: true }),
  s("geq", "\\geq", "\\geq", "relations", "Supérieur ou égal ≥", "Greater than or equal", "أكبر أو يساوي", "geq superieur egal ge أكبر أو يساوي", { frequent: true }),
  s("leqslant", "\\leqslant", "\\leqslant", "relations", "Inférieur ou égal (incliné)", "Slanted less-equal", "أصغر أو يساوي مائل", "leqslant inferieur", { pkg: "amssymb" }),
  s("geqslant", "\\geqslant", "\\geqslant", "relations", "Supérieur ou égal (incliné)", "Slanted greater-equal", "أكبر أو يساوي مائل", "geqslant superieur", { pkg: "amssymb" }),
  s("ll", "\\ll", "\\ll", "relations", "Très inférieur ≪", "Much less than", "أصغر بكثير", "ll tres inferieur"),
  s("gg", "\\gg", "\\gg", "relations", "Très supérieur ≫", "Much greater than", "أكبر بكثير", "gg tres superieur"),
  s("approx", "\\approx", "\\approx", "relations", "Approximativement égal ≈", "Approximately equal", "يساوي تقريباً", "approx environ approx تقريبا", { frequent: true }),
  s("equiv", "\\equiv", "\\equiv", "relations", "Équivalent / Congru ≡", "Equivalent / Congruent", "يكافئ / يطابق", "equiv congruent modulo يكافئ", { frequent: true }),
  s("sim", "\\sim", "\\sim", "relations", "Similaire / Suit la loi ∼", "Similar / Distributed as", "يشابه / يتبع التوزيع", "sim similaire loi distribution"),
  s("simeq", "\\simeq", "\\simeq", "relations", "Asymptotiquement égal ≃", "Asymptotically equal", "متكافئ مقاربياً", "simeq"),
  s("cong", "\\cong", "\\cong", "relations", "Isomorphe / Congru ≅", "Congruent / Isomorphic", "متطابق / متشاكل", "cong isomorphe congruent"),
  s("propto", "\\propto", "\\propto", "relations", "Proportionnel à ∝", "Proportional to", "يتناسب مع", "propto proportionnel تناسب"),
  s("doteq", "\\doteq", "\\doteq", "relations", "Égal par limite ≐", "Approaches limit", "يساوي بالحد", "doteq"),
  s("triangleq", "\\triangleq", "\\triangleq", "relations", "Défini comme ≜", "Defined as", "معرّف كـ", "triangleq definition", { pkg: "amssymb" }),
  s("in", "\\in", "\\in", "relations", "Appartient à ∈", "Element of", "ينتمي إلى", "in appartient element ينتمي", { frequent: true }),
  s("notin", "\\notin", "\\notin", "relations", "N'appartient pas ∉", "Not an element of", "لا ينتمي إلى", "notin appartient pas لا ينتمي", { frequent: true }),
  s("ni", "\\ni", "\\ni", "relations", "Contient l'élément ∋", "Contains as member", "يحتوي على العنصر", "ni contient"),
  s("subset", "\\subset", "\\subset", "relations", "Inclus strictement ⊂", "Proper subset", "مجموعة جزئية فعلية", "subset inclus sous-ensemble محتوى"),
  s("supset", "\\supset", "\\supset", "relations", "Contient strictement ⊃", "Proper superset", "يحوي فعلياً", "supset contient"),
  s("subseteq", "\\subseteq", "\\subseteq", "relations", "Inclus ou égal ⊆", "Subset or equal", "مجموعة جزئية", "subseteq inclus sous-ensemble محتوى", { frequent: true }),
  s("supseteq", "\\supseteq", "\\supseteq", "relations", "Contient ou égal ⊇", "Superset or equal", "يحوي", "supseteq contient"),
  s("nsubseteq", "\\nsubseteq", "\\nsubseteq", "relations", "Non inclus ⊈", "Not a subset", "ليست مجموعة جزئية", "nsubseteq non inclus", { pkg: "amssymb" }),
  s("sqsubset", "\\sqsubset", "\\sqsubset", "relations", "Sous-objet carré ⊏", "Square subset", "احتواء مربع", "sqsubset", { pkg: "amssymb" }),
  s("sqsubseteq", "\\sqsubseteq", "\\sqsubseteq", "relations", "Ordre carré ⊑", "Square subset-equal", "ترتيب مربع", "sqsubseteq"),
  s("prec", "\\prec", "\\prec", "relations", "Précède ≺", "Precedes", "يسبق", "prec precede ordre"),
  s("succ", "\\succ", "\\succ", "relations", "Succède ≻", "Succeeds", "يلي", "succ succede ordre"),
  s("preceq", "\\preceq", "\\preceq", "relations", "Précède ou égal ⪯", "Precedes or equal", "يسبق أو يساوي", "preceq preference"),
  s("succeq", "\\succeq", "\\succeq", "relations", "Succède ou égal ⪰", "Succeeds or equal", "يلي أو يساوي", "succeq preference"),
  s("parallel", "\\parallel", "\\parallel", "relations", "Parallèle ∥", "Parallel", "يوازي", "parallel parallele يوازي"),
  s("perp", "\\perp", "\\perp", "relations", "Perpendiculaire / Orthogonal ⊥", "Perpendicular / Orthogonal", "عمودي / متعامد", "perp orthogonal perpendiculaire عمودي"),
  s("mid", "\\mid", "\\mid", "relations", "Divise / Tel que |", "Divides / Given", "يقسم / بحيث", "mid divise conditionnel sachant"),
  s("nmid", "\\nmid", "\\nmid", "relations", "Ne divise pas ∤", "Does not divide", "لا يقسم", "nmid divise pas", { pkg: "amssymb" }),
  s("vdash", "\\vdash", "\\vdash", "relations", "Prouve / Démontre ⊢", "Proves / Turnstile", "يثبت", "vdash prouve logique"),
  s("dashv", "\\dashv", "\\dashv", "relations", "Adjoint gauche ⊣", "Left turnstile", "مرافق يساري", "dashv"),
  s("models", "\\models", "\\models", "relations", "Satisfait / Modèle ⊨", "Models / Satisfies", "يحقق النموذج", "models satisfait semantique"),
  s("asymp", "\\asymp", "\\asymp", "relations", "Asymptotique ≍", "Asymptotic", "مقاربي", "asymp"),
  s("bowtie", "\\bowtie", "\\bowtie", "relations", "Jointure naturelle ⋈", "Natural join", "ربط طبيعي", "bowtie join sql"),
  s("smile", "\\smile", "\\smile", "relations", "Arc souriant ⌣", "Smile", "قوس سفلي", "smile"),
  s("frown", "\\frown", "\\frown", "relations", "Arc inversé ⌢", "Frown", "قوس علوي", "frown"),
  s("propto-eq", "\\coloneqq", "x \\coloneqq y", "relations", "Défini par ≔", "Defined by", "يعرّف بـ", "coloneqq affectation definition", { pkg: "amsmath" }),
  s("not-equiv", "\\not\\equiv", "\\not\\equiv", "relations", "Non équivalent ≢", "Not equivalent", "غير مكافئ", "not equiv non equivalent"),

  // ==================== 5. ENSEMBLES & LOGIQUE (32) ====================
  s("bbN", "\\mathbb{N}", "\\mathbb{N}", "sets-logic", "Entiers naturels ℕ", "Natural numbers ℕ", "الأعداد الطبيعية", "N naturels entiers ensemble طبيعية", { pkg: "amssymb", frequent: true }),
  s("bbZ", "\\mathbb{Z}", "\\mathbb{Z}", "sets-logic", "Entiers relatifs ℤ", "Integers ℤ", "الأعداد الصحيحة", "Z relatifs entiers ensemble صحيحة", { pkg: "amssymb", frequent: true }),
  s("bbQ", "\\mathbb{Q}", "\\mathbb{Q}", "sets-logic", "Rationnels ℚ", "Rational numbers ℚ", "الأعداد الناطقة", "Q rationnels ensemble ناطقة", { pkg: "amssymb" }),
  s("bbR", "\\mathbb{R}", "\\mathbb{R}", "sets-logic", "Réels ℝ", "Real numbers ℝ", "الأعداد الحقيقية", "R reels real ensemble حقيقية", { pkg: "amssymb", frequent: true }),
  s("bbC", "\\mathbb{C}", "\\mathbb{C}", "sets-logic", "Complexes ℂ", "Complex numbers ℂ", "الأعداد المركبة", "C complexes complex ensemble مركبة", { pkg: "amssymb", frequent: true }),
  s("bbK", "\\mathbb{K}", "\\mathbb{K}", "sets-logic", "Corps 𝕂", "Field 𝕂", "حقل K", "K corps field", { pkg: "amssymb" }),
  s("bbP", "\\mathbb{P}", "\\mathbb{P}", "sets-logic", "Probabilité ℙ", "Probability ℙ", "احتمال P", "P probabilite probability احتمال", { pkg: "amssymb", frequent: true }),
  s("bbE", "\\mathbb{E}", "\\mathbb{E}", "sets-logic", "Espérance 𝔼", "Expectation 𝔼", "أمل رياضي E", "E esperance expectation moyenne أمل", { pkg: "amssymb", frequent: true }),
  s("bbV", "\\mathbb{V}", "\\mathbb{V}", "sets-logic", "Variance 𝕍", "Variance 𝕍", "تباين V", "V variance تباين", { pkg: "amssymb" }),
  s("bbF", "\\mathbb{F}", "\\mathbb{F}", "sets-logic", "Corps fini / Tribu 𝔽", "Finite field 𝔽", "حقل منتهٍ F", "F corps fini tribu", { pkg: "amssymb" }),
  s("emptyset", "\\emptyset", "\\emptyset", "sets-logic", "Ensemble vide ∅", "Empty set", "مجموعة خالية", "emptyset vide empty خالية", { frequent: true }),
  s("varnothing", "\\varnothing", "\\varnothing", "sets-logic", "Ensemble vide rond ∅", "Round empty set", "مجموعة خالية دائرية", "varnothing vide empty", { pkg: "amssymb" }),
  s("forall", "\\forall", "\\forall", "sets-logic", "Pour tout ∀", "For all", "لكل", "forall pour tout quantificateur لكل", { frequent: true }),
  s("exists", "\\exists", "\\exists", "sets-logic", "Il existe ∃", "There exists", "يوجد", "exists existe quantificateur يوجد", { frequent: true }),
  s("nexists", "\\nexists", "\\nexists", "sets-logic", "Il n'existe pas ∄", "Does not exist", "لا يوجد", "nexists existe pas لا يوجد", { pkg: "amssymb" }),
  s("neg", "\\neg", "\\neg", "sets-logic", "Négation ¬", "Logical NOT", "نفي منطقي", "neg non not negation نفي"),
  s("land", "\\land", "\\land", "sets-logic", "ET logique ∧", "Logical AND", "و منطقية", "land and et logique و"),
  s("lor", "\\lor", "\\lor", "sets-logic", "OU logique ∨", "Logical OR", "أو منطقية", "lor or ou logique أو"),
  s("implies", "\\implies", "\\implies", "sets-logic", "Implique ⟹", "Implies", "يستلزم", "implies implique donc يستلزم", { pkg: "amsmath", frequent: true }),
  s("iff", "\\iff", "\\iff", "sets-logic", "Si et seulement si ⟺", "If and only if", "إذا وفقط إذا", "iff equivalent ssi تكافؤ", { pkg: "amsmath", frequent: true }),
  s("top", "\\top", "\\top", "sets-logic", "Vrai / Transposé ⊤", "Top / True / Transpose", "صحيح / منقول", "top vrai transpose"),
  s("bot", "\\bot", "\\bot", "sets-logic", "Faux / Bottom ⊥", "Bottom / False", "خطأ منطقي", "bot faux contradiction"),
  s("therefore", "\\therefore", "\\therefore", "sets-logic", "Donc ∴", "Therefore", "إذن", "therefore donc alors إذن", { pkg: "amssymb" }),
  s("because", "\\because", "\\because", "sets-logic", "Car / Parce que ∵", "Because", "لأن", "because car parce que لأن", { pkg: "amssymb" }),
  s("square", "\\square", "\\square", "sets-logic", "CQFD (carré vide) □", "QED square", "نهاية البرهان", "square qed cqfd برهان", { pkg: "amssymb" }),
  s("blacksquare", "\\blacksquare", "\\blacksquare", "sets-logic", "CQFD (carré plein) ■", "Solid QED square", "نهاية البرهان ممتلئ", "blacksquare qed cqfd", { pkg: "amssymb" }),
  s("calA", "\\mathcal{A}", "\\mathcal{A}", "sets-logic", "Calligraphique 𝒜", "Calligraphic A", "خط مزخرف A", "mathcal A tribu algebre"),
  s("calB", "\\mathcal{B}", "\\mathcal{B}", "sets-logic", "Calligraphique ℬ", "Calligraphic B", "خط مزخرف B", "mathcal B borelien base"),
  s("calF", "\\mathcal{F}", "\\mathcal{F}", "sets-logic", "Calligraphique ℱ (Tribu/Fourier)", "Calligraphic F", "خط مزخرف F", "mathcal F fourier filtration tribu"),
  s("calL", "\\mathcal{L}", "\\mathcal{L}", "sets-logic", "Calligraphique ℒ (Lagrangien)", "Calligraphic L", "خط مزخرف L", "mathcal L lagrangien laplace"),
  s("calN", "\\mathcal{N}", "\\mathcal{N}", "sets-logic", "Loi normale 𝒩", "Normal distribution 𝒩", "توزيع طبيعي N", "mathcal N normale gaussienne"),
  s("calO", "\\mathcal{O}", "\\mathcal{O}", "sets-logic", "Grand O (Complexité) 𝒪", "Big-O notation 𝒪", "تعقيد O", "mathcal O grand o complexite"),

  // ==================== 6. FLÈCHES (30) ====================
  s("to", "\\to", "\\to", "arrows", "Flèche droite →", "Right arrow", "سهم يمين", "to rightarrow fleche tend vers سهم", { frequent: true }),
  s("leftarrow", "\\leftarrow", "\\leftarrow", "arrows", "Flèche gauche ←", "Left arrow", "سهم يسار", "leftarrow fleche gauche"),
  s("leftrightarrow", "\\leftrightarrow", "\\leftrightarrow", "arrows", "Double sens ↔", "Left-right arrow", "سهم مزدوج", "leftrightarrow double fleche"),
  s("Rightarrow", "\\Rightarrow", "\\Rightarrow", "arrows", "Implication ⇒", "Double right arrow", "سهم استلزام", "Rightarrow implique fleche double", { frequent: true }),
  s("Leftarrow", "\\Leftarrow", "\\Leftarrow", "arrows", "Implication inverse ⇐", "Double left arrow", "استلزام عكسي", "Leftarrow fleche double"),
  s("Leftrightarrow", "\\Leftrightarrow", "\\Leftrightarrow", "arrows", "Équivalence ⇔", "Double left-right arrow", "سهم تكافؤ", "Leftrightarrow equivalent fleche", { frequent: true }),
  s("mapsto", "\\mapsto", "\\mapsto", "arrows", "Associe à ↦", "Maps to", "يرفق بـ", "mapsto fonction associe application", { frequent: true }),
  s("longmapsto", "\\longmapsto", "\\longmapsto", "arrows", "Associe long ⟼", "Long maps to", "يرفق طويل", "longmapsto fonction"),
  s("longrightarrow", "\\longrightarrow", "\\longrightarrow", "arrows", "Flèche longue droite ⟶", "Long right arrow", "سهم يمين طويل", "longrightarrow"),
  s("longleftarrow", "\\longleftarrow", "\\longleftarrow", "arrows", "Flèche longue gauche ⟵", "Long left arrow", "سهم يسار طويل", "longleftarrow"),
  s("longleftrightarrow", "\\longleftrightarrow", "\\longleftrightarrow", "arrows", "Flèche longue double ⟷", "Long left-right arrow", "سهم مزدوج طويل", "longleftrightarrow"),
  s("Longrightarrow", "\\Longrightarrow", "\\Longrightarrow", "arrows", "Implication longue ⟹", "Long double right arrow", "استلزام طويل", "Longrightarrow"),
  s("Longleftarrow", "\\Longleftarrow", "\\Longleftarrow", "arrows", "Implication longue gauche ⟸", "Long double left arrow", "استلزام عكسي طويل", "Longleftarrow"),
  s("Longleftrightarrow", "\\Longleftrightarrow", "\\Longleftrightarrow", "arrows", "Équivalence longue ⟺", "Long equivalence arrow", "تكافؤ طويل", "Longleftrightarrow"),
  s("uparrow", "\\uparrow", "\\uparrow", "arrows", "Flèche haut ↑", "Up arrow", "سهم أعلى", "uparrow haut croissante"),
  s("downarrow", "\\downarrow", "\\downarrow", "arrows", "Flèche bas ↓", "Down arrow", "سهم أسفل", "downarrow bas decroissante"),
  s("updownarrow", "\\updownarrow", "\\updownarrow", "arrows", "Flèche haut-bas ↕", "Up-down arrow", "سهم أعلى أسفل", "updownarrow"),
  s("Uparrow", "\\Uparrow", "\\Uparrow", "arrows", "Double flèche haut ⇑", "Double up arrow", "سهم مزدوج أعلى", "Uparrow"),
  s("Downarrow", "\\Downarrow", "\\Downarrow", "arrows", "Double flèche bas ⇓", "Double down arrow", "سهم مزدوج أسفل", "Downarrow"),
  s("nearrow", "\\nearrow", "\\nearrow", "arrows", "Flèche croissante ↗", "Northeast arrow", "سهم صاعد", "nearrow croissante haut droite"),
  s("searrow", "\\searrow", "\\searrow", "arrows", "Flèche décroissante ↘", "Southeast arrow", "سهم هابط", "searrow decroissante bas droite"),
  s("swarrow", "\\swarrow", "\\swarrow", "arrows", "Flèche sud-ouest ↙", "Southwest arrow", "سهم جنوب غرب", "swarrow"),
  s("nwarrow", "\\nwarrow", "\\nwarrow", "arrows", "Flèche nord-ouest ↖", "Northwest arrow", "سهم شمال غرب", "nwarrow"),
  s("hookrightarrow", "\\hookrightarrow", "\\hookrightarrow", "arrows", "Injection ↪", "Hook right arrow (injection)", "تطبيق متباين", "hookrightarrow injection plongement"),
  s("hookleftarrow", "\\hookleftarrow", "\\hookleftarrow", "arrows", "Injection gauche ↩", "Hook left arrow", "سهم بخطاف يسار", "hookleftarrow"),
  s("twoheadrightarrow", "\\twoheadrightarrow", "\\twoheadrightarrow", "arrows", "Surjection ↠", "Two-head right arrow", "تطبيق غامر", "twoheadrightarrow surjection", { pkg: "amssymb" }),
  s("rightharpoonup", "\\rightharpoonup", "\\rightharpoonup", "arrows", "Harpon droite haut ⇀", "Right harpoon up", "خطاف يمين", "rightharpoonup faible convergence"),
  s("rightleftharpoons", "\\rightleftharpoons", "\\rightleftharpoons", "arrows", "Équilibre chimique ⇌", "Equilibrium harpoons", "توازن كيميائي", "rightleftharpoons equilibre chimie"),
  s("xrightarrow", "\\xrightarrow{}", "\\xrightarrow{f}", "arrows", "Flèche annotée droite", "Labeled right arrow", "سهم يمين بعنوان", "xrightarrow fleche texte", { pkg: "amsmath" }),
  s("xleftarrow", "\\xleftarrow{}", "\\xleftarrow{g}", "arrows", "Flèche annotée gauche", "Labeled left arrow", "سهم يسار بعنوان", "xleftarrow fleche texte", { pkg: "amsmath" }),

  // ==================== 7. ACCENTS, DÉLIMITEURS & POINTS (32) ====================
  s("hat", "\\hat{}", "\\hat{x}", "accents", "Chapeau (estimateur)", "Hat (estimator)", "قبعة (مقدّر)", "hat chapeau estimateur قبعة", { frequent: true }),
  s("widehat", "\\widehat{}", "\\widehat{AB}", "accents", "Grand chapeau", "Wide hat", "قبعة عريضة", "widehat angle grand chapeau"),
  s("bar", "\\bar{}", "\\bar{x}", "accents", "Barre (moyenne)", "Bar (mean)", "خط علوي (متوسط)", "bar barre moyenne conjugué متوسط", { frequent: true }),
  s("overline", "\\overline{}", "\\overline{AB}", "accents", "Surlignement / Conjugué", "Overline / Conjugate", "خط علوي ممتد", "overline conjugue barre"),
  s("underline", "\\underline{}", "\\underline{x}", "accents", "Soulignement", "Underline", "تسطير", "underline souligner"),
  s("tilde", "\\tilde{}", "\\tilde{x}", "accents", "Tilde", "Tilde", "مدة", "tilde vague"),
  s("widetilde", "\\widetilde{}", "\\widetilde{AB}", "accents", "Grand tilde", "Wide tilde", "مدة عريضة", "widetilde"),
  s("vec", "\\vec{}", "\\vec{u}", "accents", "Vecteur", "Vector arrow", "شعاع / متجه", "vec vecteur vector شعاع متجه", { frequent: true }),
  s("overrightarrow", "\\overrightarrow{}", "\\overrightarrow{AB}", "accents", "Vecteur long AB", "Long vector arrow", "شعاع طويل", "overrightarrow vecteur ab شعاع"),
  s("dot", "\\dot{}", "\\dot{x}", "accents", "Point dérivée temporelle", "Dot (time derivative)", "نقطة مشتقة زمنية", "dot point derivee temps"),
  s("ddot", "\\ddot{}", "\\ddot{x}", "accents", "Double point (accélération)", "Double dot", "نقطتان (تسارع)", "ddot double point acceleration"),
  s("acute", "\\acute{}", "\\acute{x}", "accents", "Accent aigu", "Acute accent", "نبرة حادة", "acute accent"),
  s("grave", "\\grave{}", "\\grave{x}", "accents", "Accent grave", "Grave accent", "نبرة خفيفة", "grave accent"),
  s("breve", "\\breve{}", "\\breve{x}", "accents", "Brève", "Breve", "قوس علوي", "breve accent"),
  s("check", "\\check{}", "\\check{x}", "accents", "Caron / Check", "Check accent", "علامة عكسية", "check accent"),
  s("overbrace", "\\overbrace{}^{}", "\\overbrace{a+b}^{n}", "accents", "Accolade supérieure", "Overbrace", "حاضنة علوية", "overbrace accolade dessus"),
  s("underbrace", "\\underbrace{}_{}", "\\underbrace{a+b}_{n}", "accents", "Accolade inférieure", "Underbrace", "حاضنة سفلية", "underbrace accolade dessous"),
  s("abs", "\\left|  \\right|", "\\left| x \\right|", "accents", "Valeur absolue |x|", "Absolute value", "قيمة مطلقة", "abs valeur absolue module قيمة مطلقة", { cursorOffset: 7 }),
  s("norm", "\\left\\|  \\right\\|", "\\left\\| x \\right\\|", "accents", "Norme ‖x‖", "Norm", "معيار / نظيم", "norm norme double barre معيار", { frequent: true, cursorOffset: 8 }),
  s("floor", "\\lfloor  \\rfloor", "\\lfloor x \\rfloor", "accents", "Partie entière ⌊x⌋", "Floor", "الجزء الصحيح", "floor partie entiere", { cursorOffset: 8 }),
  s("ceil", "\\lceil  \\rceil", "\\lceil x \\rceil", "accents", "Plafond ⌈x⌉", "Ceiling", "السقف الصحيح", "ceil plafond ceiling", { cursorOffset: 7 }),
  s("langle", "\\langle , \\rangle", "\\langle u, v \\rangle", "accents", "Produit scalaire ⟨u,v⟩", "Inner product ⟨u,v⟩", "جداء سلمي", "langle rangle produit scalaire inner", { cursorOffset: 8 }),
  s("ldots", "\\ldots", "\\ldots", "accents", "Points bas …", "Lower ellipsis", "نقاط سفلية", "ldots points suspension"),
  s("cdots", "\\cdots", "\\cdots", "accents", "Points centrés ⋯", "Centered ellipsis", "نقاط وسطى", "cdots points milieu", { frequent: true }),
  s("vdots", "\\vdots", "\\vdots", "accents", "Points verticaux ⋮", "Vertical ellipsis", "نقاط عمودية", "vdots points matrice"),
  s("ddots", "\\ddots", "\\ddots", "accents", "Points diagonaux ⋱", "Diagonal ellipsis", "نقاط قطرية", "ddots points diagonale matrice"),
  s("text", "\\text{}", "\\text{si }", "accents", "Texte dans équation", "Text in math", "نص داخل معادلة", "text texte mot si نص", { pkg: "amsmath", frequent: true }),
  s("mathrm", "\\mathrm{}", "\\mathrm{d}x", "accents", "Romain droit (d, e)", "Upright roman", "حرف مستقيم", "mathrm droit roman"),
  s("mathbf", "\\mathbf{}", "\\mathbf{X}", "accents", "Gras math (vecteur/matrice)", "Bold math", "عريض رياضي", "mathbf gras vecteur matrice"),
  s("mathcal", "\\mathcal{}", "\\mathcal{E}", "accents", "Calligraphique", "Calligraphic", "خط مزخرف", "mathcal calligraphique"),
  s("mathbb", "\\mathbb{}", "\\mathbb{E}", "accents", "Double barre (Blackboard)", "Blackboard bold", "خط مزدوج", "mathbb ensemble double barre", { pkg: "amssymb" }),
  s("quad", "\\quad ", "a \\quad b", "accents", "Espace cadratin", "Quad space", "مسافة واسعة", "quad espace space"),
];

export const MATH_SYMBOLS_CATALOG: readonly MathSymbolEntry[] = RAW_SYMBOLS.map(
  ([id, latex, preview, category, labelFr, labelEn, labelAr, keywords, opts]) => ({
    id,
    latex,
    preview,
    category,
    labelFr,
    labelEn,
    labelAr,
    keywords,
    ...(opts?.pkg ? { pkg: opts.pkg } : {}),
    ...(opts?.frequent ? { frequent: true } : {}),
    ...(opts?.cursorOffset !== undefined ? { cursorOffset: opts.cursorOffset } : {}),
  }),
);

const SYMBOL_BY_ID = new Map<string, MathSymbolEntry>(
  MATH_SYMBOLS_CATALOG.map((item) => [item.id, item]),
);

export function getMathSymbolById(id: string): MathSymbolEntry | undefined {
  return SYMBOL_BY_ID.get(id);
}

export function getMathSymbolLabel(
  entry: MathSymbolEntry,
  uiLang: UiLang,
): string {
  if (uiLang === "ar") return entry.labelAr;
  return uiLang === "en" ? entry.labelEn : entry.labelFr;
}

export function getMathCategoryLabel(
  cat: MathSymbolCategoryMeta,
  uiLang: UiLang,
): string {
  if (uiLang === "ar") return cat.labelAr;
  return uiLang === "en" ? cat.labelEn : cat.labelFr;
}

/**
 * Calcule la position idéale du curseur après insertion d'un symbole LaTeX :
 * - si `cursorOffset` est explicitement fourni, l'utilise ;
 * - sinon place le curseur au cœur du premier emplacement vide `{}` (ex. `\frac{|}{}`) ;
 * - sinon à la fin du symbole.
 */
export function resolveMathCursorOffset(
  latex: string,
  explicitOffset?: number,
): number {
  if (
    typeof explicitOffset === "number" &&
    Number.isFinite(explicitOffset) &&
    explicitOffset >= 0 &&
    explicitOffset <= latex.length
  ) {
    return explicitOffset;
  }
  const emptyBraces = latex.indexOf("{}");
  if (emptyBraces !== -1) {
    return emptyBraces + 1;
  }
  const emptyBrackets = latex.indexOf("[]");
  if (emptyBrackets !== -1) {
    return emptyBrackets + 1;
  }
  return latex.length;
}

/**
 * Indique si le symbole est une structure à remplir (contient un emplacement vide
 * ou un curseur intermédiaire) afin d'ouvrir automatiquement l'édition inline.
 */
export function isMathStructureTemplate(entry: MathSymbolEntry): boolean {
  const offset = resolveMathCursorOffset(entry.latex, entry.cursorOffset);
  return offset < entry.latex.length;
}

function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Filtre le catalogue par recherche multilingue FR / EN / AR + commande LaTeX,
 * ou par catégorie active quand la recherche est vide.
 */
export function filterMathSymbols(
  query: string,
  category: MathSymbolCategoryId,
): MathSymbolEntry[] {
  const cleanQuery = normalizeSearchText(query);
  if (cleanQuery.length > 0) {
    const tokens = cleanQuery.split(/\s+/).filter(Boolean);
    return MATH_SYMBOLS_CATALOG.filter((entry) => {
      const haystack = normalizeSearchText(
        `${entry.latex} ${entry.id} ${entry.labelFr} ${entry.labelEn} ${entry.labelAr} ${entry.keywords}`,
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }
  if (category === "frequent") {
    return MATH_SYMBOLS_CATALOG.filter((entry) => entry.frequent === true);
  }
  return MATH_SYMBOLS_CATALOG.filter((entry) => entry.category === category);
}

export function loadRecentMathSymbolIds(): string[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(RECENT_MATH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === "string" && SYMBOL_BY_ID.has(id))
      .slice(0, MAX_RECENT_MATH_SYMBOLS);
  } catch {
    return [];
  }
}

export function recordRecentMathSymbolId(
  prevIds: readonly string[],
  symbolId: string,
): string[] {
  if (!SYMBOL_BY_ID.has(symbolId)) {
    return [...prevIds].slice(0, MAX_RECENT_MATH_SYMBOLS);
  }
  const next = [symbolId, ...prevIds.filter((id) => id !== symbolId)].slice(
    0,
    MAX_RECENT_MATH_SYMBOLS,
  );
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(RECENT_MATH_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Stockage local indisponible
  }
  return next;
}