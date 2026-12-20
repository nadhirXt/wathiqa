import type { UiLang } from "../../i18n/translations.ts";

export type LatexCommandCategory =
  | "structure"
  | "format"
  | "math"
  | "symbol"
  | "reference"
  | "package"
  | "graphics"
  | "table"
  | "tikz"
  | "bilingual"
  | "beamer";

export interface LatexCommandEntry {
  name: string;
  snippet: string;
  pkg?: string;
  category: LatexCommandCategory;
  descFr: string;
  descEn: string;
  descAr: string;
  mathOnly?: boolean;
}

export interface LatexEnvEntry {
  name: string;
  bodySnippet: string;
  pkg?: string;
  descFr: string;
  descEn: string;
  descAr: string;
}

export interface VisualSlashCommandEntry {
  id: string;
  titleFr: string;
  titleEn: string;
  titleAr: string;
  hintFr: string;
  hintEn: string;
  hintAr: string;
  keywords: string;
}

export interface VisualBackslashSuggestion {
  name: string;
  snippet: string;
  label: string;
  description: string;
  pkg?: string;
  isCustom?: boolean;
}

export function getLocalizedDesc(
  entry: { descFr: string; descEn: string; descAr: string },
  uiLang: UiLang,
): string {
  if (uiLang === "ar") {
    return entry.descAr;
  }
  return uiLang === "en" ? entry.descEn : entry.descFr;
}

const cmd = (
  name: string,
  snippet: string,
  category: LatexCommandCategory,
  descFr: string,
  descEn: string,
  descAr: string,
  opts?: { pkg?: string; mathOnly?: boolean },
): LatexCommandEntry => ({
  name,
  snippet,
  category,
  descFr,
  descEn,
  descAr,
  ...(opts?.pkg ? { pkg: opts.pkg } : {}),
  ...(opts?.mathOnly ? { mathOnly: true } : {}),
});

export const LATEX_COMMANDS: readonly LatexCommandEntry[] = [
  // Structure
  cmd("documentclass", "\\documentclass[${1:12pt,a4paper}]{${2:article}}", "structure", "Classe du document", "Document class", "فئة المستند"),
  cmd("usepackage", "\\usepackage{${1:paquet}}", "package", "Charger un paquet LaTeX", "Load a LaTeX package", "تضمين حزمة LaTeX"),
  cmd("part", "\\part{${1:Titre de partie}}", "structure", "Partie majeure", "Major part heading", "عنوان جزء رئيسي"),
  cmd("chapter", "\\chapter{${1:Titre de chapitre}}", "structure", "Chapitre numéroté", "Numbered chapter", "فصل مرقّم"),
  cmd("section", "\\section{${1:Titre de section}}", "structure", "Section numérotée", "Numbered section", "قسم مرقّم"),
  cmd("section*", "\\section*{${1:Titre sans numéro}}", "structure", "Section non numérotée", "Unnumbered section", "قسم غير مرقّم"),
  cmd("subsection", "\\subsection{${1:Sous-section}}", "structure", "Sous-section numérotée", "Numbered subsection", "قسم فرعي مرقّم"),
  cmd("subsection*", "\\subsection*{${1:Sous-section}}", "structure", "Sous-section sans numéro", "Unnumbered subsection", "قسم فرعي غير مرقّم"),
  cmd("subsubsection", "\\subsubsection{${1:Sous-sous-section}}", "structure", "Sous-sous-section", "Subsubsection heading", "قسم فرعي ثانوي"),
  cmd("paragraph", "\\paragraph{${1:Paragraphe}}", "structure", "Titre de paragraphe", "Paragraph heading", "عنوان فقرة"),
  cmd("subparagraph", "\\subparagraph{${1:Sous-paragraphe}}", "structure", "Titre de sous-paragraphe", "Subparagraph heading", "عنوان فقرة فرعية"),
  cmd("LaTeX", "\\LaTeX{}", "format", "Logo typographique LaTeX", "LaTeX typographic logo", "شعار LaTeX الطباعي"),
  cmd("TeX", "\\TeX{}", "format", "Logo typographique TeX", "TeX typographic logo", "شعار TeX الطباعي"),
  cmd("LaTeXe", "\\LaTeXe{}", "format", "Logo LaTeX2e", "LaTeX2e logo", "شعار LaTeX2e"),
  cmd("XeLaTeX", "\\XeLaTeX{}", "format", "Logo XeLaTeX", "XeLaTeX logo", "شعار XeLaTeX"),
  cmd("LuaLaTeX", "\\LuaLaTeX{}", "format", "Logo LuaLaTeX", "LuaLaTeX logo", "شعار LuaLaTeX"),
  cmd("today", "\\today{}", "format", "Date du jour automatique", "Current date", "تاريخ اليوم التلقائي"),
  cmd("tableofcontents", "\\tableofcontents", "structure", "Table des matières automatique", "Table of contents", "فهرس المحتويات"),
  cmd("listoffigures", "\\listoffigures", "structure", "Liste des figures", "List of figures", "قائمة الأشكال"),
  cmd("listoftables", "\\listoftables", "structure", "Liste des tableaux", "List of tables", "قائمة الجداول"),
  cmd("maketitle", "\\maketitle", "structure", "Générer le bloc titre", "Render document title", "إظهار عنوان المستند"),
  cmd("title", "\\title{${1:Titre du document}}", "structure", "Définir le titre", "Set document title", "تعيين عنوان المستند"),
  cmd("author", "\\author{${1:Auteur}}", "structure", "Définir l'auteur", "Set document author", "تعيين اسم المؤلّف"),
  cmd("date", "\\date{${1:\\today}}", "structure", "Définir la date", "Set document date", "تعيين التاريخ"),
  cmd("appendix", "\\appendix", "structure", "Passer aux annexes", "Start appendices", "بدء الملاحق"),
  cmd("input", "\\input{${1:fichier}}", "structure", "Inclure un fichier .tex inline", "Include .tex file inline", "تضمين ملف .tex مباشرة"),
  cmd("include", "\\include{${1:chapitre}}", "structure", "Inclure un chapitre (.tex)", "Include chapter with page break", "تضمين فصل مع فاصل صفحة"),
  cmd("begin", "\\begin{${1:itemize}}\n\t${2}\n\\end{${1:itemize}}", "structure", "Ouvrir un environnement", "Begin environment", "فتح بيئة LaTeX"),
  cmd("end", "\\end{${1:itemize}}", "structure", "Fermer un environnement", "End environment", "إغلاق بيئة LaTeX"),
  cmd("item", "\\item ${1:Élément}", "structure", "Élément de liste", "List item", "عنصر في قائمة"),
  cmd("caption", "\\caption{${1:Légende}}", "structure", "Légende de figure ou tableau", "Figure or table caption", "وصف شكل أو جدول"),

  // Mise en forme & texte
  cmd("textbf", "\\textbf{${1:texte}}", "format", "Texte en gras", "Bold text", "نص عريض"),
  cmd("textit", "\\textit{${1:texte}}", "format", "Texte en italique", "Italic text", "نص مائل"),
  cmd("emph", "\\emph{${1:texte}}", "format", "Emphase sémantique", "Emphasized text", "تأكيد النص"),
  cmd("underline", "\\underline{${1:texte}}", "format", "Texte souligné", "Underlined text", "نص مسطّر"),
  cmd("texttt", "\\texttt{${1:code}}", "format", "Police à chasse fixe (code)", "Monospace code text", "خط أحادي العرض"),
  cmd("textsc", "\\textsc{${1:texte}}", "format", "Petites capitales", "Small caps", "أحرف كبيرة مصغّرة"),
  cmd("textsf", "\\textsf{${1:texte}}", "format", "Police sans empattement", "Sans-serif text", "خط بدون زوائد"),
  cmd("textrm", "\\textrm{${1:texte}}", "format", "Police avec empattement (serif)", "Roman serif text", "خط بنمط سيريف"),
  cmd("textsuperscript", "\\textsuperscript{${1:exp}}", "format", "Exposant texte", "Text superscript", "نص مرتفع"),
  cmd("textsubscript", "\\textsubscript{${1:ind}}", "format", "Indice texte", "Text subscript", "نص منخفض"),
  cmd("footnote", "\\footnote{${1:Note de bas de page}}", "format", "Note de bas de page", "Footnote", "حاشية سفلية"),
  cmd("marginpar", "\\marginpar{${1:Note en marge}}", "format", "Note dans la marge", "Margin note", "ملاحظة هامشية"),
  cmd("textcolor", "\\textcolor{${1:WathiqaPrimary}}{${2:texte}}", "format", "Colorer du texte", "Colored text", "تلوين النص", { pkg: "xcolor" }),
  cmd("colorbox", "\\colorbox{${1:yellow!20}}{${2:texte}}", "format", "Fond coloré sur une ligne", "Colored text box", "صندوق بلون خلفية", { pkg: "xcolor" }),
  cmd("definecolor", "\\definecolor{${1:MaCouleur}}{HTML}{${2:003A70}}", "format", "Définir une couleur HTML/RGB", "Define custom color", "تعريف لون مخصّص", { pkg: "xcolor" }),
  cmd("href", "\\href{${1:https://example.com}}{${2:lien}}", "reference", "Lien hypertexte cliquable", "Clickable hyperlink", "رابط تشعّبي قابل للنقر", { pkg: "hyperref" }),
  cmd("url", "\\url{${1:https://example.com}}", "reference", "Afficher une URL", "Formatted URL link", "عرض رابط URL", { pkg: "hyperref" }),
  cmd("newline", "\\newline", "format", "Retour à la ligne", "Line break", "سطر جديد"),
  cmd("newpage", "\\newpage", "format", "Saut de page", "New page break", "صفحة جديدة"),
  cmd("clearpage", "\\clearpage", "format", "Saut de page avec flottants", "Flush floats and new page", "تفريغ الأشكال وصفحة جديدة"),
  cmd("pagebreak", "\\pagebreak", "format", "Saut de page justifié", "Page break", "فاصل صفحة"),
  cmd("hspace", "\\hspace{${1:1cm}}", "format", "Espacement horizontal", "Horizontal space", "مسافة أفقية"),
  cmd("vspace", "\\vspace{${1:0.5cm}}", "format", "Espacement vertical", "Vertical space", "مسافة عمودية"),
  cmd("centering", "\\centering", "format", "Centrer dans un bloc/figure", "Center content", "توسيط المحتوى"),
  cmd("raggedright", "\\raggedright", "format", "Aligner à gauche", "Align left (ragged right)", "محاذاة لليسار"),
  cmd("raggedleft", "\\raggedleft", "format", "Aligner à droite", "Align right (ragged left)", "محاذاة لليمين"),
  cmd("noindent", "\\noindent ", "format", "Supprimer l'alinéa du paragraphe", "Suppress paragraph indent", "إلغاء المسافة البادئة"),

  // Références & Bibliographie
  cmd("label", "\\label{${1:sec:intro}}", "reference", "Poser un marqueur de référence", "Define reference label", "تحديد وسم مرجعي"),
  cmd("ref", "\\ref{${1:label}}", "reference", "Référence vers section/figure/tableau", "Cross-reference number", "إشارة مرجعية"),
  cmd("eqref", "\\eqref{${1:eq:1}}", "reference", "Référence d'équation entre parenthèses", "Parenthesized equation ref", "إشارة لمعادلة بين قوسين", { pkg: "amsmath" }),
  cmd("pageref", "\\pageref{${1:label}}", "reference", "Numéro de page du marqueur", "Referenced page number", "رقم صفحة المرجع"),
  cmd("autoref", "\\autoref{${1:label}}", "reference", "Référence avec préfixe automatique", "Auto-prefixed reference", "مرجع بتسمية تلقائية", { pkg: "hyperref" }),
  cmd("cref", "\\cref{${1:label}}", "reference", "Référence intelligente cleveref", "Cleveref cross-reference", "مرجع ذكي cleveref", { pkg: "cleveref" }),
  cmd("cite", "\\cite{${1:cle}}", "reference", "Citation bibliographique", "Bibliography citation", "اقتباس مرجعي"),
  cmd("parencite", "\\parencite{${1:cle}}", "reference", "Citation entre parenthèses (biblatex)", "Parenthetical citation (biblatex)", "اقتباس بين قوسين", { pkg: "biblatex" }),
  cmd("textcite", "\\textcite{${1:cle}}", "reference", "Citation narrative auteur (biblatex)", "Textual author citation", "اقتباس باسم المؤلف", { pkg: "biblatex" }),
  cmd("autocite", "\\autocite{${1:cle}}", "reference", "Citation automatique (biblatex)", "Auto citation (biblatex)", "اقتباس تلقائي", { pkg: "biblatex" }),
  cmd("citep", "\\citep{${1:cle}}", "reference", "Citation parenthèses (natbib)", "Parenthetical cite (natbib)", "اقتباس بين قوسين (natbib)", { pkg: "natbib" }),
  cmd("citet", "\\citet{${1:cle}}", "reference", "Citation texte (natbib)", "Textual cite (natbib)", "اقتباس نصّي (natbib)", { pkg: "natbib" }),
  cmd("bibliography", "\\bibliography{${1:refs}}", "reference", "Fichier bibliographique BibTeX", "BibTeX bibliography file", "ملف مراجع BibTeX"),
  cmd("bibliographystyle", "\\bibliographystyle{${1:plain}}", "reference", "Style de bibliographie BibTeX", "BibTeX bibliography style", "نمط قائمة المراجع"),
  cmd("addbibresource", "\\addbibresource{${1:refs.bib}}", "reference", "Source .bib pour biblatex", "Add .bib resource (biblatex)", "إضافة ملف مراجع .bib", { pkg: "biblatex" }),
  cmd("printbibliography", "\\printbibliography", "reference", "Afficher la bibliographie (biblatex)", "Print bibliography (biblatex)", "طباعة قائمة المراجع", { pkg: "biblatex" }),

  // Maths & opérateurs
  cmd("frac", "\\frac{${1:a}}{${2:b}}", "math", "Fraction", "Fraction", "كسر رياضي", { mathOnly: true }),
  cmd("dfrac", "\\dfrac{${1:a}}{${2:b}}", "math", "Grande fraction style display", "Display-style fraction", "كسر كبير الحجم", { pkg: "amsmath", mathOnly: true }),
  cmd("tfrac", "\\tfrac{${1:a}}{${2:b}}", "math", "Petite fraction compacte", "Text-style fraction", "كسر مدمج في السطر", { pkg: "amsmath", mathOnly: true }),
  cmd("sqrt", "\\sqrt{${1:x}}", "math", "Racine carrée (ou n-ième)", "Square root", "جذر تربيعي", { mathOnly: true }),
  cmd("sum", "\\sum_{${1:i=1}}^{${2:n}} ", "math", "Somme avec bornes", "Summation with limits", "مجموع بحدود", { mathOnly: true }),
  cmd("prod", "\\prod_{${1:i=1}}^{${2:n}} ", "math", "Produit avec bornes", "Product with limits", "جداء بحدود", { mathOnly: true }),
  cmd("int", "\\int_{${1:a}}^{${2:b}} ${3:f(x)}\\,\\mathrm{d}x", "math", "Intégrale définie", "Definite integral", "تكامل محدود", { mathOnly: true }),
  cmd("iint", "\\iint_{${1:D}} ", "math", "Intégrale double", "Double integral", "تكامل ثنائي", { pkg: "amsmath", mathOnly: true }),
  cmd("oint", "\\oint_{${1:C}} ", "math", "Intégrale curviligne fermée", "Contour integral", "تكامل مساري مغلق", { mathOnly: true }),
  cmd("lim", "\\lim_{${1:x \\to \\infty}} ", "math", "Limite mathématique", "Mathematical limit", "نهاية رياضية", { mathOnly: true }),
  cmd("infty", "\\infty", "symbol", "Symbole infini ∞", "Infinity symbol", "رمز اللانهاية", { mathOnly: true }),
  cmd("partial", "\\partial", "symbol", "Dérivée partielle ∂", "Partial derivative symbol", "مشتق جزئي", { mathOnly: true }),
  cmd("nabla", "\\nabla", "symbol", "Opérateur nabla / gradient ∇", "Nabla gradient symbol", "مؤثّر نبلا", { mathOnly: true }),
  cmd("vec", "\\vec{${1:v}}", "math", "Flèche de vecteur", "Vector arrow", "متّجه", { mathOnly: true }),
  cmd("hat", "\\hat{${1:x}}", "math", "Chapeau / estimateur", "Hat accent", "قبعة رياضية", { mathOnly: true }),
  cmd("bar", "\\bar{${1:x}}", "math", "Barre moyenne", "Overbar", "شرطة علوية", { mathOnly: true }),
  cmd("tilde", "\\tilde{${1:x}}", "math", "Tilde mathématique", "Tilde accent", "علامة مدّة رياضية", { mathOnly: true }),
  cmd("overline", "\\overline{${1:AB}}", "math", "Ligne au-dessus", "Overline span", "خط علوي ممتد", { mathOnly: true }),
  cmd("mathbb", "\\mathbb{${1:R}}", "math", "Lettres ajourées (ℝ, ℕ, ℤ)", "Blackboard bold (ℝ, ℕ)", "حروف مجموعات الأعداد", { pkg: "amssymb", mathOnly: true }),
  cmd("mathcal", "\\mathcal{${1:F}}", "math", "Lettres calligraphiques", "Calligraphic math letters", "حروف خطّية رياضية", { mathOnly: true }),
  cmd("mathfrak", "\\mathfrak{${1:g}}", "math", "Lettres gothiques Fraktur", "Fraktur math letters", "حروف فركتور الرياضية", { pkg: "amssymb", mathOnly: true }),
  cmd("mathrm", "\\mathrm{${1:d}}", "math", "Lettres droites en maths", "Roman upright in math", "نص مستقيم داخل الصيغ", { mathOnly: true }),
  cmd("mathbf", "\\mathbf{${1:X}}", "math", "Gras en maths", "Bold math font", "خط عريض داخل الصيغ", { mathOnly: true }),
  cmd("text", "\\text{${1:texte}}", "math", "Texte normal dans une équation", "Normal text inside math", "نص عادي داخل المعادلة", { pkg: "amsmath", mathOnly: true }),
  cmd("binom", "\\binom{${1:n}}{${2:k}}", "math", "Coefficient binomial", "Binomial coefficient", "معامل ثنائي الحد", { pkg: "amsmath", mathOnly: true }),
  cmd("left", "\\left( ${1} \\right)", "math", "Parenthèses dimensionnées automatiquement", "Auto-sized delimiters", "أقواس متكيّفة الارتفاع", { mathOnly: true }),
  cmd("right", "\\right)", "math", "Délimiteur droit apparié", "Closing delimiter", "قوس إغلاق متكيّف", { mathOnly: true }),
  cmd("cdot", "\\cdot", "symbol", "Point multiplicatif ·", "Center multiplication dot", "نقطة الضرب", { mathOnly: true }),
  cmd("times", "\\times", "symbol", "Produit cartésien / croix ×", "Cross multiplication ×", "علامة الضرب ×", { mathOnly: true }),
  cmd("pm", "\\pm", "symbol", "Plus ou moins ±", "Plus-minus ±", "زائد أو ناقص ±", { mathOnly: true }),
  cmd("mp", "\\mp", "symbol", "Moins ou plus ∓", "Minus-plus ∓", "ناقص أو زائد ∓", { mathOnly: true }),
  cmd("leq", "\\leq", "symbol", "Inférieur ou égal ≤", "Less than or equal ≤", "أصغر أو يساوي ≤", { mathOnly: true }),
  cmd("geq", "\\geq", "symbol", "Supérieur ou égal ≥", "Greater than or equal ≥", "أكبر أو يساوي ≥", { mathOnly: true }),
  cmd("neq", "\\neq", "symbol", "Différent de ≠", "Not equal ≠", "لا يساوي ≠", { mathOnly: true }),
  cmd("approx", "\\approx", "symbol", "Approximativement égal ≈", "Approximately equal ≈", "يساوي تقريباً ≈", { mathOnly: true }),
  cmd("equiv", "\\equiv", "symbol", "Équivalent / congruence ≡", "Equivalent / congruent ≡", "يكافئ ≡", { mathOnly: true }),
  cmd("sim", "\\sim", "symbol", "Suit la loi / similaire ∼", "Similar / distributed ~", "يشبه / يتبع التوزيع", { mathOnly: true }),
  cmd("subset", "\\subset", "symbol", "Sous-ensemble strict ⊂", "Subset ⊂", "مجموعة جزئية", { mathOnly: true }),
  cmd("subseteq", "\\subseteq", "symbol", "Sous-ensemble ou égal ⊆", "Subset or equal ⊆", "مجموعة جزئية أو مساوية", { mathOnly: true }),
  cmd("in", "\\in", "symbol", "Appartient à ∈", "Element of ∈", "ينتمي إلى ∈", { mathOnly: true }),
  cmd("notin", "\\notin", "symbol", "N'appartient pas à ∉", "Not element of ∉", "لا ينتمي إلى ∉", { mathOnly: true }),
  cmd("cup", "\\cup", "symbol", "Union d'ensembles ∪", "Set union ∪", "اتحاد مجموعات ∪", { mathOnly: true }),
  cmd("cap", "\\cap", "symbol", "Intersection d'ensembles ∩", "Set intersection ∩", "تقاطع مجموعات ∩", { mathOnly: true }),
  cmd("forall", "\\forall", "symbol", "Quantificateur universel ∀", "For all ∀", "لكل ∀", { mathOnly: true }),
  cmd("exists", "\\exists", "symbol", "Quantificateur existentiel ∃", "There exists ∃", "يوجد ∃", { mathOnly: true }),
  cmd("rightarrow", "\\rightarrow", "symbol", "Flèche droite →", "Right arrow →", "سهم لليمين →", { mathOnly: true }),
  cmd("Rightarrow", "\\Rightarrow", "symbol", "Implication ⇒", "Implies ⇒", "يستلزم ⇒", { mathOnly: true }),
  cmd("leftrightarrow", "\\leftrightarrow", "symbol", "Double flèche ↔", "Bidirectional arrow ↔", "سهم ثنائي الاتجاه ↔", { mathOnly: true }),
  cmd("Leftrightarrow", "\\Leftrightarrow", "symbol", "Équivalence logique ⇔", "If and only if ⇔", "إذا وفقط إذا ⇔", { mathOnly: true }),
  cmd("mapsto", "\\mapsto", "symbol", "Application ↦", "Maps to ↦", "يربط بـ ↦", { mathOnly: true }),
  cmd("ldots", "\\ldots", "symbol", "Points de suspension bas …", "Low ellipsis dots", "نقاط الحذف", { mathOnly: true }),
  cmd("cdots", "\\cdots", "symbol", "Points médians ⋯", "Centered ellipsis dots", "نقاط وسطية", { mathOnly: true }),
  cmd("vdots", "\\vdots", "symbol", "Points verticaux ⋮", "Vertical dots", "نقاط عمودية", { mathOnly: true }),
  cmd("ddots", "\\ddots", "symbol", "Points diagonaux ⋱", "Diagonal dots", "نقاط قطرية", { mathOnly: true }),

  // Lettres grecques courantes
  cmd("alpha", "\\alpha", "symbol", "Lettre grecque α", "Greek letter α", "الحرف اليوناني ألفا α", { mathOnly: true }),
  cmd("beta", "\\beta", "symbol", "Lettre grecque β", "Greek letter β", "الحرف اليوناني بيتا β", { mathOnly: true }),
  cmd("gamma", "\\gamma", "symbol", "Lettre grecque γ", "Greek letter γ", "الحرف اليوناني غاما γ", { mathOnly: true }),
  cmd("delta", "\\delta", "symbol", "Lettre grecque δ", "Greek letter δ", "الحرف اليوناني دلتا δ", { mathOnly: true }),
  cmd("epsilon", "\\epsilon", "symbol", "Lettre grecque ϵ", "Greek letter ϵ", "الحرف اليوناني إبسيلون", { mathOnly: true }),
  cmd("varepsilon", "\\varepsilon", "symbol", "Lettre grecque ε", "Greek letter ε", "الحرف اليوناني إبسيلون ε", { mathOnly: true }),
  cmd("zeta", "\\zeta", "symbol", "Lettre grecque ζ", "Greek letter ζ", "الحرف اليوناني زيتا ζ", { mathOnly: true }),
  cmd("eta", "\\eta", "symbol", "Lettre grecque η", "Greek letter η", "الحرف اليوناني إيتا η", { mathOnly: true }),
  cmd("theta", "\\theta", "symbol", "Lettre grecque θ", "Greek letter θ", "الحرف اليوناني ثيتا θ", { mathOnly: true }),
  cmd("lambda", "\\lambda", "symbol", "Lettre grecque λ", "Greek letter λ", "الحرف اليوناني لامدا λ", { mathOnly: true }),
  cmd("mu", "\\mu", "symbol", "Lettre grecque μ", "Greek letter μ", "الحرف اليوناني ميو μ", { mathOnly: true }),
  cmd("nu", "\\nu", "symbol", "Lettre grecque ν", "Greek letter ν", "الحرف اليوناني نيو ν", { mathOnly: true }),
  cmd("xi", "\\xi", "symbol", "Lettre grecque ξ", "Greek letter ξ", "الحرف اليوناني كساي ξ", { mathOnly: true }),
  cmd("pi", "\\pi", "symbol", "Lettre grecque π", "Greek letter π", "الحرف اليوناني باي π", { mathOnly: true }),
  cmd("rho", "\\rho", "symbol", "Lettre grecque ρ", "Greek letter ρ", "الحرف اليوناني رو ρ", { mathOnly: true }),
  cmd("sigma", "\\sigma", "symbol", "Lettre grecque σ", "Greek letter σ", "الحرف اليوناني سيغما σ", { mathOnly: true }),
  cmd("tau", "\\tau", "symbol", "Lettre grecque τ", "Greek letter τ", "الحرف اليوناني تاو τ", { mathOnly: true }),
  cmd("phi", "\\phi", "symbol", "Lettre grecque ϕ", "Greek letter ϕ", "الحرف اليوناني فاي ϕ", { mathOnly: true }),
  cmd("varphi", "\\varphi", "symbol", "Lettre grecque φ", "Greek letter φ", "الحرف اليوناني فاي φ", { mathOnly: true }),
  cmd("chi", "\\chi", "symbol", "Lettre grecque χ", "Greek letter χ", "الحرف اليوناني كاي χ", { mathOnly: true }),
  cmd("psi", "\\psi", "symbol", "Lettre grecque ψ", "Greek letter ψ", "الحرف اليوناني بساي ψ", { mathOnly: true }),
  cmd("omega", "\\omega", "symbol", "Lettre grecque ω", "Greek letter ω", "الحرف اليوناني أوميغا ω", { mathOnly: true }),
  cmd("Gamma", "\\Gamma", "symbol", "Lettre grecque Γ", "Greek uppercase Γ", "الحرف اليوناني Γ", { mathOnly: true }),
  cmd("Delta", "\\Delta", "symbol", "Lettre grecque Δ", "Greek uppercase Δ", "الحرف اليوناني Δ", { mathOnly: true }),
  cmd("Theta", "\\Theta", "symbol", "Lettre grecque Θ", "Greek uppercase Θ", "الحرف اليوناني Θ", { mathOnly: true }),
  cmd("Lambda", "\\Lambda", "symbol", "Lettre grecque Λ", "Greek uppercase Λ", "الحرف اليوناني Λ", { mathOnly: true }),
  cmd("Pi", "\\Pi", "symbol", "Lettre grecque Π", "Greek uppercase Π", "الحرف اليوناني Π", { mathOnly: true }),
  cmd("Sigma", "\\Sigma", "symbol", "Lettre grecque Σ", "Greek uppercase Σ", "الحرف اليوناني Σ", { mathOnly: true }),
  cmd("Phi", "\\Phi", "symbol", "Lettre grecque Φ", "Greek uppercase Φ", "الحرف اليوناني Φ", { mathOnly: true }),
  cmd("Psi", "\\Psi", "symbol", "Lettre grecque Ψ", "Greek uppercase Ψ", "الحرف اليوناني Ψ", { mathOnly: true }),
  cmd("Omega", "\\Omega", "symbol", "Lettre grecque Ω", "Greek uppercase Ω", "الحرف اليوناني Ω", { mathOnly: true }),

  // Images, tableaux, TikZ & boîtes
  cmd("includegraphics", "\\includegraphics[width=${1:0.75\\textwidth}]{${2:image}}", "graphics", "Insérer une image", "Include image graphic", "إدراج صورة", { pkg: "graphicx" }),
  cmd("graphicspath", "\\graphicspath{{${1:images/}}}", "graphics", "Dossier par défaut des images", "Default graphics directory", "مسار مجلد الصور الافتراضي", { pkg: "graphicx" }),
  cmd("toprule", "\\toprule", "table", "Ligne épaisse haut de tableau", "Top table rule (booktabs)", "خط علوي سميك للجدول", { pkg: "booktabs" }),
  cmd("midrule", "\\midrule", "table", "Filet séparateur d'en-tête", "Middle table rule (booktabs)", "خط فاصل لرأس الجدول", { pkg: "booktabs" }),
  cmd("bottomrule", "\\bottomrule", "table", "Ligne épaisse bas de tableau", "Bottom table rule (booktabs)", "خط سفلي سميك للجدول", { pkg: "booktabs" }),
  cmd("cmidrule", "\\cmidrule(lr){${1:1-2}}", "table", "Filet partiel sous colonnes", "Partial column rule (booktabs)", "خط جزئي بين أعمدة", { pkg: "booktabs" }),
  cmd("multirow", "\\multirow{${1:2}}{*}{${2:texte}}", "table", "Fusion verticale de lignes", "Vertical multi-row cell", "دمج صفوف عمودياً", { pkg: "multirow" }),
  cmd("multicolumn", "\\multicolumn{${1:2}}{${2:c}}{${3:texte}}", "table", "Fusion horizontale de colonnes", "Horizontal multi-column cell", "دمج أعمدة أفقياً"),
  cmd("qty", "\\qty{${1:9.81}}{${2:\\meter\\per\\second\\squared}}", "math", "Valeur + unité SI (siunitx v3)", "Quantity with SI unit", "قيمة عددية بوحدة دولية", { pkg: "siunitx" }),
  cmd("num", "\\num{${1:1234.5}}", "math", "Nombre formaté (siunitx)", "Formatted number", "رقم منسّق (siunitx)", { pkg: "siunitx" }),
  cmd("unit", "\\unit{${1:\\kilo\\gram}}", "math", "Unité physique SI (siunitx)", "SI unit", "وحدة قياس دولية", { pkg: "siunitx" }),
  cmd("SI", "\\SI{${1:100}}{${2:\\percent}}", "math", "Valeur + unité SI (siunitx v2)", "Quantity + SI unit (legacy)", "قيمة ووحدة SI", { pkg: "siunitx" }),
  cmd("usetikzlibrary", "\\usetikzlibrary{${1:arrows.meta,positioning}}", "tikz", "Charger bibliothèques TikZ", "Load TikZ libraries", "تحميل مكتبات TikZ", { pkg: "tikz" }),
  cmd("node", "\\node[${1:draw,rounded corners}] (${2:n1}) at (${3:0,0}) {${4:Texte}};", "tikz", "Nœud TikZ", "TikZ diagram node", "عقدة رسم TikZ", { pkg: "tikz" }),
  cmd("draw", "\\draw[${1:->,thick}] (${2:a}) -- (${3:b});", "tikz", "Tracé / flèche TikZ", "TikZ path / arrow", "مسار أو سهم TikZ", { pkg: "tikz" }),
  cmd("path", "\\path (${1:0,0}) -- (${2:2,0});", "tikz", "Chemin TikZ invisible", "TikZ coordinate path", "مسار إحداثيات TikZ", { pkg: "tikz" }),
  cmd("coordinate", "\\coordinate (${1:C}) at (${2:1,1});", "tikz", "Définir un point nommé TikZ", "Named TikZ coordinate", "نقطة إحداثية مسمّاة", { pkg: "tikz" }),
  cmd("newtcolorbox", "\\newtcolorbox{${1:MonEncadre}}[1][]{colback=blue!5,colframe=blue!60,#1}", "package", "Créer un encadré tcolorbox", "Define tcolorbox environment", "تعريف صندوق ملون tcolorbox", { pkg: "tcolorbox" }),
  cmd("tcbox", "\\tcbox{${1:texte}}", "package", "Encadré compact inline", "Inline colored box", "صندوق مضمّن صغير", { pkg: "tcolorbox" }),

  // Bilingue, mise en page, Beamer & macros
  cmd("foreignlanguage", "\\foreignlanguage{${1:arabic}}{${2:نص}}", "bilingual", "Passage multilingue babel", "Inline foreign language text", "نص بلغة أخرى داخل الفقرة", { pkg: "babel" }),
  cmd("setmainfont", "\\setmainfont{${1:FreeSerif}}", "bilingual", "Police principale (LuaLaTeX/XeLaTeX)", "Set main OpenType font", "تعيين الخط الرئيسي", { pkg: "fontspec" }),
  cmd("setsansfont", "\\setsansfont{${1:FreeSans}}", "bilingual", "Police sans-serif OpenType", "Set sans-serif font", "تعيين الخط بدون زوائد", { pkg: "fontspec" }),
  cmd("setmonofont", "\\setmonofont{${1:DejaVu Sans Mono}}", "bilingual", "Police monospace OpenType", "Set monospace font", "تعيين خط الشيفرة", { pkg: "fontspec" }),
  cmd("babelfont", "\\babelfont[${1:arabic}]{rm}{${2:Amiri}}", "bilingual", "Police babel par langue", "Set per-language babel font", "تعيين خط خاص بلغة في babel", { pkg: "babel" }),
  cmd("babelprovide", "\\babelprovide[import]{${1:arabic}}", "bilingual", "Activer une langue babel", "Provide babel locale", "تفعيل لغة في babel", { pkg: "babel" }),
  cmd("ar", "\\ar{${1:مرحبا}}", "bilingual", "Raccourci texte arabe RTL Wathiqa", "Wathiqa Arabic RTL inline macro", "اختصار نص عربي في وثيقة"),
  cmd("fr", "\\fr{${1:Texte français}}", "bilingual", "Raccourci texte français LTR Wathiqa", "Wathiqa French LTR inline macro", "اختصار نص فرنسي في وثيقة"),
  cmd("en", "\\en{${1:English text}}", "bilingual", "Raccourci texte anglais LTR Wathiqa", "Wathiqa English LTR inline macro", "اختصار نص إنجليزي في وثيقة"),
  cmd("usetheme", "\\usetheme{${1:Madrid}}", "beamer", "Thème de présentation Beamer", "Set Beamer presentation theme", "تعيين سمة عرض Beamer", { pkg: "beamer" }),
  cmd("frametitle", "\\frametitle{${1:Titre diapositive}}", "beamer", "Titre de la diapositive Beamer", "Slide frame title", "عنوان الشريحة", { pkg: "beamer" }),
  cmd("pause", "\\pause", "beamer", "Pause d'animation Beamer", "Beamer animation pause", "وقفة ظهور تدريجي للشريحة", { pkg: "beamer" }),
  cmd("onslide", "\\onslide<${1:2-}>{${2:Contenu}}", "beamer", "Apparition sélective Beamer", "Beamer slide overlay step", "إظهار عنصر في شرائح محددة", { pkg: "beamer" }),
  cmd("only", "\\only<${1:2}>{${2:Contenu}}", "beamer", "Contenu exclusif à une étape Beamer", "Show only on specific slide step", "عرض عنصر في خطوة محددة فقط", { pkg: "beamer" }),
  cmd("alert", "\\alert{${1:important}}", "beamer", "Mise en avant Beamer", "Beamer highlight alert", "تمييز تنبيهي في Beamer", { pkg: "beamer" }),
  cmd("mintinline", "\\mintinline{${1:python}}{${2:code}}", "format", "Code inline coloré minted", "Inline highlighted code (minted)", "شيفرة ملوّنة مضمّنة", { pkg: "minted" }),
  cmd("inputminted", "\\inputminted{${1:rust}}{${2:src/main.rs}}", "format", "Inclure un fichier source minted", "Include source file (minted)", "تضمين ملف شيفرة ملوّن", { pkg: "minted" }),
  cmd("geometry", "\\geometry{${1:margin=2.5cm}}", "package", "Configurer les marges (geometry)", "Configure page margins", "ضبط هوامش الصفحة", { pkg: "geometry" }),
  cmd("pagestyle", "\\pagestyle{${1:fancy}}", "package", "Style d'en-tête/pied de page", "Page header/footer style", "نمط رأس وتذييل الصفحة"),
  cmd("fancyhead", "\\fancyhead[${1:L}]{${2:Titre}}", "package", "En-tête personnalisé fancyhdr", "Custom fancyhdr header", "ترويسة صفحة مخصّصة", { pkg: "fancyhdr" }),
  cmd("fancyfoot", "\\fancyfoot[${1:C}]{${2:\\thepage}}", "package", "Pied de page personnalisé fancyhdr", "Custom fancyhdr footer", "تذييل صفحة مخصّص", { pkg: "fancyhdr" }),
  cmd("newcommand", "\\newcommand{\\${1:macommande}}[${2:1}]{${3:#1}}", "structure", "Créer une macro LaTeX", "Define custom command", "تعريف أمر LaTeX مخصّص"),
  cmd("renewcommand", "\\renewcommand{\\${1:commande}}{${2:définition}}", "structure", "Redéfinir une macro existante", "Redefine existing command", "إعادة تعريف أمر موجود"),
  cmd("providecommand", "\\providecommand{\\${1:macommande}}[${2:1}]{${3:#1}}", "structure", "Définir une macro si absente", "Define command if missing", "تعريف أمر إذا لم يكن موجوداً"),
  cmd("DeclareMathOperator", "\\DeclareMathOperator{\\${1:Argmax}}{${2:argmax}}", "math", "Déclarer un opérateur mathématique", "Declare upright math operator", "تعريف مؤثّر رياضي جديد", { pkg: "amsmath" }),
  cmd("newenvironment", "\\newenvironment{${1:monenv}}{\n\t${2}\n}{\n\t${3}\n}", "structure", "Créer un nouvel environnement", "Define custom environment", "تعريف بيئة LaTeX جديدة"),
];

const env = (
  name: string,
  bodySnippet: string,
  descFr: string,
  descEn: string,
  descAr: string,
  pkg?: string,
): LatexEnvEntry => ({
  name,
  bodySnippet,
  descFr,
  descEn,
  descAr,
  ...(pkg ? { pkg } : {}),
});

export const LATEX_ENVIRONMENTS: readonly LatexEnvEntry[] = [
  env("document", "${1}", "Corps principal du document", "Main document body", "محتوى المستند الرئيسي"),
  env("itemize", "\\item ${1:Premier point}", "Liste à puces", "Bulleted list", "قائمة نقطية"),
  env("enumerate", "\\item ${1:Étape 1}", "Liste numérotée", "Numbered list", "قائمة مرقّمة"),
  env("description", "\\item[${1:Terme}] ${2:Définition}", "Liste de définitions", "Definition list", "قائمة تعريفات"),
  env("figure", "\\centering\n\\includegraphics[width=0.75\\textwidth]{${1:image}}\n\\caption{${2:Légende}}\n\\label{fig:${3:etiquette}}", "Figure flottante", "Floating figure", "شكل عائم مع تسمية", "graphicx"),
  env("table", "\\centering\n\\caption{${1:Tableau}}\n\\label{tab:${2:etiquette}}\n\\begin{tabular}{ll}\n\t\\toprule\n\t${3:Col 1} & ${4:Col 2} \\\\\n\t\\midrule\n\tA & B \\\\\n\t\\bottomrule\n\\end{tabular}", "Tableau flottant booktabs", "Floating booktabs table", "جدول عائم احترافي", "booktabs"),
  env("tabular", "{${1:ll}}\n\\hline\n${2:A} & ${3:B} \\\\\n\\hline", "Grille tabulaire inline", "Tabular grid", "شبكة جدول"),
  env("equation", "${1:E = mc^2}", "Équation numérotée", "Numbered display equation", "معادلة مرقّمة"),
  env("equation*", "${1:E = mc^2}", "Équation non numérotée", "Unnumbered display equation", "معادلة غير مرقّمة", "amsmath"),
  env("align", "${1:a} &= ${2:b} \\\\\n${3:c} &= ${4:d}", "Système d'équations alignées", "Aligned multi-line equations", "معادلات محاذاة متعدّدة الأسطر", "amsmath"),
  env("align*", "${1:a} &= ${2:b} \\\\\n${3:c} &= ${4:d}", "Équations alignées sans numéros", "Unnumbered aligned equations", "معادلات محاذاة بدون أرقام", "amsmath"),
  env("gather", "${1:x = y} \\\\\n${2:z = w}", "Équations centrées multi-lignes", "Centered grouped equations", "معادلات متوسّطة متعدّدة", "amsmath"),
  env("cases", "${1:x} & \\text{si } ${2:x > 0} \\\\\n${3:0} & \\text{sinon}", "Définition par cas", "Piecewise cases definition", "تعريف دالة بالحالات", "amsmath"),
  env("pmatrix", "${1:1} & ${2:0} \\\\\n${3:0} & ${4:1}", "Matrice entre parenthèses", "Parenthesized matrix", "مصفوفة بين قوسين", "amsmath"),
  env("bmatrix", "${1:1} & ${2:0} \\\\\n${3:0} & ${4:1}", "Matrice entre crochets", "Bracketed matrix", "مصفوفة بين معقوفتين", "amsmath"),
  env("abstract", "${1:Résumé du document...}", "Bloc Résumé / Abstract", "Abstract summary block", "ملخّص المستند"),
  env("quote", "${1:Citation...}", "Citation en retrait", "Block quotation", "اقتباس نصّي"),
  env("quotation", "${1:Citation longue...}", "Citation longue multi-paragraphes", "Multi-paragraph quotation", "اقتباس طويل"),
  env("center", "${1}", "Bloc centré", "Centered block", "فقرة متوسّطة"),
  env("minipage", "{${1:0.48\\textwidth}}\n${2}", "Sous-bloc largeur fixe", "Fixed-width minipage box", "مقطع بعرض ثابت"),
  env("tikzpicture", "[>=Stealth, thick]\n\\node[draw] (A) at (0,0) {${1:A}};", "Schéma vectoriel TikZ", "TikZ vector drawing", "رسم متجهي TikZ", "tikz"),
  env("tcolorbox", "[title={${1:Titre}}]\n${2:Contenu encadré}", "Boîte encadrée tcolorbox", "Styled box (tcolorbox)", "صندوق منسّق tcolorbox", "tcolorbox"),
  env("wathiqaBox", "[title={${1:Encadré}}]\n${2:Contenu}", "Encadré Wathiqa (couleur primaire)", "Wathiqa primary theme box", "صندوق وثيقة الأساسي"),
  env("wathiqaNote", "[title={${1:Remarque}}]\n${2:Note}", "Note Wathiqa (couleur accent)", "Wathiqa accent note box", "ملاحظة وثيقة المميّزة"),
  env("frame", "{${1:Titre de la diapositive}}\n${2}", "Diapositive Beamer", "Beamer presentation slide", "شريحة عرض Beamer", "beamer"),
  env("proof", "${1:Démonstration...}", "Démonstration mathématique", "Mathematical proof", "برهان رياضي", "amsthm"),
  env("otherlanguage", "{${1:arabic}}\n${2}", "Bloc dans une langue secondaire (babel)", "Secondary language block", "فقرة بلغة ثانوية (عربي/فرنسي)", "babel"),
  env("minted", "{${1:python}}\n${2:# code}", "Bloc de code coloré (minted)", "Highlighted code block (minted)", "كتلة شيفرة ملوّنة (minted)", "minted"),
  env("lstlisting", "[language=${1:Python}]\n${2}", "Bloc de code (listings)", "Code block (listings)", "كتلة شيفرة برمجية", "listings"),
  env("subfigure", "[b]{${1:0.48\\textwidth}}\n\t\\centering\n\t\\includegraphics[width=\\linewidth]{${2:image}}\n\t\\caption{${3:Sous-légende}}", "Sous-figure côte à côte", "Side-by-side subfigure", "شكل فرعي متجاور", "subcaption"),
  env("verbatim", "${1}", "Texte brut littéral", "Raw verbatim block", "نص خام حرفي"),
];

export const COMMON_PACKAGES_FALLBACK: readonly string[] = [
  "amsmath",
  "amssymb",
  "amsthm",
  "babel",
  "biblatex",
  "booktabs",
  "cleveref",
  "csquotes",
  "enumitem",
  "fancyhdr",
  "float",
  "fontspec",
  "geometry",
  "graphicx",
  "hyperref",
  "ifthen",
  "iftex",
  "listings",
  "longtable",
  "microtype",
  "minted",
  "multirow",
  "natbib",
  "pdflscape",
  "polyglossia",
  "setspace",
  "siunitx",
  "subcaption",
  "svg",
  "tabularx",
  "tcolorbox",
  "tikz",
  "titlesec",
  "xcolor",
];

export const COMMON_DOCUMENT_CLASSES: readonly string[] = [
  "article",
  "report",
  "book",
  "beamer",
  "letter",
  "standalone",
  "memoir",
  "scrartcl",
  "scrreprt",
  "scrbook",
  "IEEEtran",
  "elsarticle",
];

/**
 * Catalogue partagé des blocs `/` du Mode Visuel (réutilisé par TipTap/ProseMirror en T2.10).
 */
export const VISUAL_SLASH_COMMANDS: readonly VisualSlashCommandEntry[] = [
  {
    id: "part",
    titleFr: "Partie (\\part)",
    titleEn: "Part (\\part)",
    titleAr: "جزء رئيسي (\\part)",
    hintFr: "Grande division du document (\\part)",
    hintEn: "Major document division (\\part)",
    hintAr: "تقسيم رئيسي للمستند \\part",
    keywords: "part partie division tome جزء",
  },
  {
    id: "chapter",
    titleFr: "Chapitre (\\chapter)",
    titleEn: "Chapter (\\chapter)",
    titleAr: "فصل رئيسي (\\chapter)",
    hintFr: "Nouveau chapitre (classes report / book)",
    hintEn: "Numbered chapter (report / book)",
    hintAr: "فصل جديد في التقرير أو الكتاب",
    keywords: "chapter chapitre report book فصل",
  },
  {
    id: "heading1",
    titleFr: "Titre 1 (Section)",
    titleEn: "Heading 1 (Section)",
    titleAr: "عنوان رئيسي 1 (قسم)",
    hintFr: "Crée un \\section{...} numéroté",
    hintEn: "Insert numbered \\section{...}",
    hintAr: "إدراج قسم مرقّم \\section",
    keywords: "h1 titre section heading عنوان قسم",
  },
  {
    id: "heading2",
    titleFr: "Titre 2 (Sous-section)",
    titleEn: "Heading 2 (Subsection)",
    titleAr: "عنوان فرعي 2",
    hintFr: "Crée un \\subsection{...}",
    hintEn: "Insert \\subsection{...}",
    hintAr: "إدراج قسم فرعي \\subsection",
    keywords: "h2 subsection sous-section عنوان فرعي",
  },
  {
    id: "heading3",
    titleFr: "Titre 3",
    titleEn: "Heading 3",
    titleAr: "عنوان فرعي 3",
    hintFr: "Crée un \\subsubsection{...}",
    hintEn: "Insert \\subsubsection{...}",
    hintAr: "إدراج عنوان ثالث \\subsubsection",
    keywords: "h3 subsubsection titre عنوان ثالث",
  },
  {
    id: "paragraph",
    titleFr: "Paragraphe titré (\\paragraph)",
    titleEn: "Paragraph Heading (\\paragraph)",
    titleAr: "عنوان فقرة (\\paragraph)",
    hintFr: "Titre de niveau 4 (\\paragraph)",
    hintEn: "Level 4 heading (\\paragraph)",
    hintAr: "عنوان مستوى رابع \\paragraph",
    keywords: "h4 paragraph paragraphe titre عنوان فقرة",
  },
  {
    id: "subparagraph",
    titleFr: "Sous-paragraphe (\\subparagraph)",
    titleEn: "Subparagraph (\\subparagraph)",
    titleAr: "فقرة فرعية (\\subparagraph)",
    hintFr: "Titre de niveau 5 (\\subparagraph)",
    hintEn: "Level 5 heading (\\subparagraph)",
    hintAr: "عنوان مستوى خامس \\subparagraph",
    keywords: "h5 subparagraph sous-paragraphe titre فقرة فرعية",
  },
  {
    id: "bulletList",
    titleFr: "Liste à puces",
    titleEn: "Bullet List",
    titleAr: "قائمة نقطية",
    hintFr: "Environnement itemize avec \\item",
    hintEn: "LaTeX itemize list",
    hintAr: "قائمة نقطية itemize",
    keywords: "list bullet itemize puce liste قائمة نقاط",
  },
  {
    id: "orderedList",
    titleFr: "Liste numérotée",
    titleEn: "Numbered List",
    titleAr: "قائمة مرقّمة",
    hintFr: "Environnement enumerate numéroté",
    hintEn: "LaTeX enumerate list",
    hintAr: "قائمة مرقّمة enumerate",
    keywords: "ordered number enumerate liste قائمة مرقمة",
  },
  {
    id: "descriptionList",
    titleFr: "Liste de définitions",
    titleEn: "Description List",
    titleAr: "قائمة تعريفات",
    hintFr: "Environnement description avec \\item[Terme]",
    hintEn: "LaTeX description list with \\item[Term]",
    hintAr: "قائمة تعريفات description مع \\item[مصطلح]",
    keywords: "description definition glossaire terme liste قائمة تعريف مصطلح",
  },
  {
    id: "table",
    titleFr: "Tableau Word / booktabs",
    titleEn: "Table (booktabs)",
    titleAr: "جدول احترافي",
    hintFr: "Insérer un tableau éditable dans la page",
    hintEn: "Insert editable LaTeX table",
    hintAr: "إدراج جدول قابل للتحرير",
    keywords: "table tabular booktabs tableau excel جدول",
  },
  {
    id: "image",
    titleFr: "Image / Figure",
    titleEn: "Image / Figure",
    titleAr: "صورة / شكل",
    hintFr: "Figure calibrée sur \\textwidth",
    hintEn: "Figure scaled to \\textwidth",
    hintAr: "إدراج صورة معايرة",
    keywords: "image figure photo png pdf includegraphics صورة شكل",
  },
  {
    id: "equation",
    titleFr: "Équation centrée",
    titleEn: "Display Equation",
    titleAr: "معادلة رياضية",
    hintFr: "Équation LaTeX rendue avec KaTeX",
    hintEn: "Display LaTeX math block",
    hintAr: "كتلة معادلة رياضية",
    keywords: "math equation formula align katex معادلة صيغة رياضيات",
  },
  {
    id: "quote",
    titleFr: "Citation",
    titleEn: "Quote Block",
    titleAr: "اقتباس",
    hintFr: "Environnement \\begin{quote}",
    hintEn: "LaTeX quote block",
    hintAr: "كتلة اقتباس quote",
    keywords: "quote citation abstract اقتباس",
  },
  {
    id: "callout",
    titleFr: "Encadré Wathiqa",
    titleEn: "Callout Box",
    titleAr: "صندوق تنبيه ملون",
    hintFr: "Boîte stylée wathiqaBox / tcolorbox",
    hintEn: "Styled wathiqaBox / tcolorbox",
    hintAr: "صندوق وثيقة الملوّن",
    keywords: "box callout encadre tcolorbox wathiqaBox صندوق ملاحظة",
  },
  {
    id: "arabicBlock",
    titleFr: "Paragraphe Arabe RTL",
    titleEn: "Arabic RTL Paragraph",
    titleAr: "فقرة عربية RTL",
    hintFr: "Bloc \\begin{otherlanguage}{arabic}",
    hintEn: "Arabic babel RTL block",
    hintAr: "فقرة عربية باتجاه من اليمين إلى اليسار",
    keywords: "arabic arabe rtl otherlanguage عربي فقرة",
  },
  {
    id: "codeBlock",
    titleFr: "Bloc de code",
    titleEn: "Code Block",
    titleAr: "كتلة شيفرة",
    hintFr: "Code source monospace",
    hintEn: "Monospace source block",
    hintAr: "مقطع شيفرة برمجية",
    keywords: "code minted lstlisting verbatim شيفرة كود",
  },
  {
    id: "toc",
    titleFr: "Table des matières",
    titleEn: "Table of Contents",
    titleAr: "فهرس المحتويات",
    hintFr: "Insère \\tableofcontents synchronisé avec le Plan",
    hintEn: "Insert dynamic \\tableofcontents",
    hintAr: "إدراج فهرس تلقائي للمحتويات",
    keywords: "toc tableofcontents sommaire table matieres فهرس",
  },
  {
    id: "lof",
    titleFr: "Liste des figures",
    titleEn: "List of Figures",
    titleAr: "قائمة الأشكال",
    hintFr: "Insère \\listoffigures",
    hintEn: "Insert \\listoffigures",
    hintAr: "إدراج قائمة الأشكال التلقائية",
    keywords: "lof listoffigures figures قائمة الاشكال",
  },
  {
    id: "lot",
    titleFr: "Liste des tableaux",
    titleEn: "List of Tables",
    titleAr: "قائمة الجداول",
    hintFr: "Insère \\listoftables",
    hintEn: "Insert \\listoftables",
    hintAr: "إدراج قائمة الجداول التلقائية",
    keywords: "lot listoftables tables tableaux قائمة الجداول",
  },
  {
    id: "pagebreak",
    titleFr: "Saut de page",
    titleEn: "Page Break",
    titleAr: "فاصل صفحة",
    hintFr: "Insère \\newpage",
    hintEn: "Insert \\newpage",
    hintAr: "بدء صفحة جديدة \\newpage",
    keywords: "page break saut page newpage clearpage فاصل صفحة",
  },
  {
    id: "footnote",
    titleFr: "Note de bas de page",
    titleEn: "Footnote",
    titleAr: "حاشية سفلية",
    hintFr: "Insère une note \\footnote{...}",
    hintEn: "Insert inline \\footnote{...}",
    hintAr: "إدراج حاشية سفلية \\footnote",
    keywords: "footnote note bas page حاشية",
  },
  {
    id: "appendix",
    titleFr: "Début des annexes",
    titleEn: "Appendices Section",
    titleAr: "بداية الملاحق",
    hintFr: "Saut de page + \\appendix + Annexe A",
    hintEn: "Page break + \\appendix + Appendix A",
    hintAr: "فاصل صفحة + \\appendix + الملحق A",
    keywords: "appendix annexe annexes ملاحق",
  },
  {
    id: "vspace",
    titleFr: "Espace vertical (1 cm)",
    titleEn: "Vertical Space (1 cm)",
    titleAr: "مسافة عمودية (1 سم)",
    hintFr: "Insère \\vspace{1cm} redimensionnable",
    hintEn: "Insert resizable \\vspace{1cm}",
    hintAr: "إدراج مسافة عمودية قابلة للتغيير",
    keywords: "vspace vertical space espace vertical vfill مسافة عمودية",
  },
  {
    id: "vfill",
    titleFr: "Remplissage vertical (\\vfill)",
    titleEn: "Vertical Fill (\\vfill)",
    titleAr: "ملء عمودي (\\vfill)",
    hintFr: "Pousse la suite vers le bas de la page",
    hintEn: "Push remaining content to bottom of page",
    hintAr: "دفع المحتوى التالي إلى أسفل الصفحة",
    keywords: "vfill vertical fill remplissage espace مسافة",
  },
  {
    id: "hspace",
    titleFr: "Espace horizontal (1 cm)",
    titleEn: "Horizontal Space (1 cm)",
    titleAr: "مسافة أفقية (1 سم)",
    hintFr: "Insère \\hspace{1cm} ajustable",
    hintEn: "Insert adjustable \\hspace{1cm}",
    hintAr: "إدراج مسافة أفقية قابلة للتعديل",
    keywords: "hspace horizontal space espace horizontal quad مسافة أفقية",
  },
  {
    id: "hfill",
    titleFr: "Remplissage horizontal (\\hfill)",
    titleEn: "Horizontal Fill (\\hfill)",
    titleAr: "ملء أفقي (\\hfill)",
    hintFr: "Écarte deux éléments sur la ligne (\\hfill)",
    hintEn: "Push elements apart on the same line (\\hfill)",
    hintAr: "توسيع المسافة بين عنصرين على نفس السطر",
    keywords: "hfill horizontal fill remplissage espace مسافة",
  },
  {
    id: "bibliography",
    titleFr: "Bibliographie (BibTeX)",
    titleEn: "Bibliography (BibTeX)",
    titleAr: "قائمة المراجع (BibTeX)",
    hintFr: "Insère \\bibliographystyle + \\bibliography{references}",
    hintEn: "Insert \\bibliographystyle + \\bibliography{references}",
    hintAr: "إدراج قائمة المراجع BibTeX",
    keywords: "bibliography bibliographie bibtex references مراجع",
  },
  {
    id: "pagenumbering",
    titleFr: "Numérotation romaine → normale",
    titleEn: "Roman → Arabic page numbering",
    titleAr: "ترقيم الصفحات (روماني → عادي)",
    hintFr: "Insère \\pagenumbering{roman} (i, ii) ou {arabic} (1, 2)",
    hintEn: "Insert \\pagenumbering{roman} (i, ii) or {arabic} (1, 2)",
    hintAr: "إدراج تغيير ترقيم الصفحات",
    keywords: "pagenumbering roman arabic numerotation page ترقيم",
  },
  {
    id: "abstract",
    titleFr: "Résumé / Abstract bilingue",
    titleEn: "Bilingual Abstract (FR + EN)",
    titleAr: "ملخص ثنائي اللغة",
    hintFr: "Insère un bloc Résumé + Abstract éditable",
    hintEn: "Insert editable Abstract + Summary block",
    hintAr: "إدراج ملخص ثنائي اللغة قابل للتعديل",
    keywords: "abstract resume summary bilingue ملخص",
  },
  {
    id: "algorithm",
    titleFr: "Algorithme / Code développeur",
    titleEn: "Developer Algorithm / Code",
    titleAr: "خوارزمية / كود برمجي",
    hintFr: "Ouvre l'assistant d'algorithme (tcolorbox, algorithm2e, listings)",
    hintEn: "Open algorithm builder (tcolorbox, algorithm2e, listings)",
    hintAr: "فتح أداة إنشاء الخوارزميات",
    keywords: "algorithm algorithme code pseudocode dev خوارزمية",
  },
  {
    id: "theorem",
    titleFr: "Théorème",
    titleEn: "Theorem",
    titleAr: "مبرهنة",
    hintFr: "Insère \\begin{theorem} avec auto-définition amsthm",
    hintEn: "Insert \\begin{theorem} with auto amsthm definition",
    hintAr: "إدراج مبرهنة مع تعريف تلقائي",
    keywords: "theorem theoreme math amsthm مبرهنة",
  },
  {
    id: "definition",
    titleFr: "Définition",
    titleEn: "Definition",
    titleAr: "تعريف",
    hintFr: "Insère \\begin{definition} avec auto-définition amsthm",
    hintEn: "Insert \\begin{definition} with auto amsthm definition",
    hintAr: "إدراج تعريف مع تعريف تلقائي",
    keywords: "definition def math amsthm تعريف",
  },
  {
    id: "lemma",
    titleFr: "Lemme",
    titleEn: "Lemma",
    titleAr: "تمهيدية",
    hintFr: "Insère \\begin{lemma} avec auto-définition amsthm",
    hintEn: "Insert \\begin{lemma} with auto amsthm definition",
    hintAr: "إدراج تمهيدية مع تعريف تلقائي",
    keywords: "lemma lemme math amsthm تمهيدية",
  },
  {
    id: "proof",
    titleFr: "Démonstration (proof)",
    titleEn: "Proof",
    titleAr: "برهان",
    hintFr: "Insère \\begin{proof} avec carré QED",
    hintEn: "Insert \\begin{proof} with QED square",
    hintAr: "إدراج برهان رياضي",
    keywords: "proof demonstration preuve qed برهان",
  },
  {
    id: "rawLatex",
    titleFr: "Bloc LaTeX brut",
    titleEn: "Raw LaTeX Block",
    titleAr: "كتلة LaTeX خام",
    hintFr: "Code LaTeX libre sans altération",
    hintEn: "Lossless raw LaTeX snippet",
    hintAr: "شيفرة LaTeX خام دون تعديل",
    keywords: "raw tex latex macro tikz خام ماكرو",
  },
];

export function getVisualSlashSuggestions(
  query: string,
  uiLang: UiLang,
): Array<{ id: string; title: string; hint: string }> {
  const q = query.trim().toLowerCase();
  return VISUAL_SLASH_COMMANDS.filter((item) => {
    if (!q) {
      return true;
    }
    return (
      item.titleFr.toLowerCase().includes(q) ||
      item.titleEn.toLowerCase().includes(q) ||
      item.titleAr.includes(q) ||
      item.keywords.includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  }).map((item) => ({
    id: item.id,
    title:
      uiLang === "ar" ? item.titleAr : uiLang === "en" ? item.titleEn : item.titleFr,
    hint:
      uiLang === "ar" ? item.hintAr : uiLang === "en" ? item.hintEn : item.hintFr,
  }));
}

export function getVisualBackslashSuggestions(
  query: string,
  uiLang: UiLang,
  customCommands: readonly { name: string; arity: number }[] = [],
  limit = 40,
): VisualBackslashSuggestion[] {
  const q = query.replace(/^\\/, "").trim().toLowerCase();
  const out: VisualBackslashSuggestion[] = [];
  const seen = new Set<string>();

  for (const cc of customCommands) {
    if (!q || cc.name.toLowerCase().includes(q)) {
      if (!seen.has(cc.name)) {
        seen.add(cc.name);
        const args = Array.from({ length: cc.arity }, () => "{}").join("");
        out.push({
          name: cc.name,
          snippet: `\\${cc.name}${args}`,
          label: `\\${cc.name}`,
          description:
            uiLang === "ar"
              ? "أمر مخصّص في هذا المستند"
              : uiLang === "en"
                ? "Custom document macro"
                : "Macro personnalisée du document",
          isCustom: true,
        });
      }
    }
  }

  for (const item of LATEX_COMMANDS) {
    if (!q || item.name.toLowerCase().includes(q)) {
      if (!seen.has(item.name)) {
        seen.add(item.name);
        out.push({
          name: item.name,
          snippet: item.snippet,
          label: `\\${item.name}`,
          description: getLocalizedDesc(item, uiLang),
          ...(item.pkg ? { pkg: item.pkg } : {}),
        });
        if (out.length >= limit) {
          break;
        }
      }
    }
  }

  return out;
}
