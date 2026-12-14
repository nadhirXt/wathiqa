import {
  createThemePreset,
  serializeThemeConfig,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "../theme/transpileTheme.ts";

export type PublishTemplateId =
  | "thesis-memoir"
  | "article-twocolumn"
  | "corporate-report"
  | "td-exam-sheet"
  | "beamer-presentation";

export interface PublishTemplateMeta {
  id: PublishTemplateId;
  name: string;
  badge: string;
  description: string;
  docClass: "report" | "article" | "beamer";
}

export interface GeneratedPublishTemplate {
  meta: PublishTemplateMeta;
  texContent: string;
  themeConfig: WathiqaThemeConfig;
  themeJson: string;
  themeTex: string;
}

export const PUBLISH_TEMPLATES_CATALOG: readonly PublishTemplateMeta[] = [
  {
    id: "thesis-memoir",
    name: "Thèse / Mémoire Académique",
    badge: "report · 12 pt",
    description:
      "Structure complète avec table des matières, chapitres, équations, tableau booktabs et encadré méthode.",
    docClass: "report",
  },
  {
    id: "article-twocolumn",
    name: "Article Scientifique (2 colonnes)",
    badge: "article · 2 col.",
    description:
      "Format revue / conférence (IEEE/ACM), résumé, méthodologie mathématique, tableau résultats et références.",
    docClass: "article",
  },
  {
    id: "corporate-report",
    name: "Rapport Institutionnel / Bancaire",
    badge: "report · 11 pt",
    description:
      "Synthèse exécutive, indicateurs clés en tableau structuré, gouvernance et plan d'action.",
    docClass: "report",
  },
  {
    id: "td-exam-sheet",
    name: "Feuille de TD / Examen (tcolorbox)",
    badge: "article · TD",
    description:
      "En-tête universitaire, barème, exercices encadrés en tcolorbox et rappel méthodologique.",
    docClass: "article",
  },
  {
    id: "beamer-presentation",
    name: "Présentation Beamer",
    badge: "beamer · 16:9",
    description:
      "Diapositives prêtes à projeter : titre, plan, colonnes, bloc théorème et conclusion.",
    docClass: "beamer",
  },
];

export interface PublishTemplateOverrides {
  title?: string;
  author?: string;
  institution?: string;
}

function cleanText(raw: string | undefined, fallback: string): string {
  const s = (raw ?? "").trim();
  if (!s) return fallback;
  return s
    .replace(/\\/g, "")
    .replace(/[{}%$#&_~^]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || fallback;
}

export function generatePublishTemplate(
  id: PublishTemplateId,
  overrides: PublishTemplateOverrides = {},
): GeneratedPublishTemplate {
  const meta = PUBLISH_TEMPLATES_CATALOG.find((m) => m.id === id)!;

  if (id === "article-twocolumn") {
    const title = cleanText(
      overrides.title,
      "Optimisation Numérique pour Systèmes Distribués",
    );
    const author = cleanText(overrides.author, "N. Benali, A. Mansouri");
    const institution = cleanText(
      overrides.institution,
      "Laboratoire d'Informatique et Mathématiques Appliquées",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("ieee-acm"),
      documentKind: "article",
      minimalOutput: true,
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "\\documentclass[10pt,a4paper,twocolumn]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=1.8cm]{geometry}",
      "\\usepackage{amsmath,amssymb}",
      "\\usepackage{booktabs}",
      "\\usepackage{xcolor}",
      "",
      `\\title{\\textbf{${title}}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\begin{abstract}",
      "Cet article présente une méthode de convergence rapide adaptée aux systèmes distribués sous contraintes de latence. Les expériences montrent une réduction significative du coût de calcul sans perte de précision.",
      "\\end{abstract}",
      "",
      "\\section{Introduction}",
      "La mise à l'échelle des algorithmes scientifiques exige des formulations stables et reproductibles. Nous présentons le modèle mathématique puis les résultats expérimentaux.",
      "",
      "\\section{Formulation Mathématique}",
      "Soit $f : \\mathbb{R}^n \\to \\mathbb{R}$ une fonction convexe différentiable. Le critère d'arrêt est défini par :",
      "\\begin{equation}",
      "  \\|\\nabla f(x_k)\\|_2 \\leqslant \\varepsilon, \\qquad \\varepsilon = 10^{-4}.",
      "\\end{equation}",
      "",
      "\\section{Résultats Expérimentaux}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Comparaison des performances.}",
      "  \\begin{tabular}{lcc}",
      "    \\toprule",
      "    Méthode & Itérations & Temps (s) \\\\",
      "    \\midrule",
      "    Gradient classique & 240 & 1.84 \\\\",
      "    Méthode proposée & 68 & 0.51 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\section{Conclusion}",
      "L'approche proposée combine simplicité d'implémentation et garantie de convergence pour des volumes de données importants.",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "corporate-report") {
    const title = cleanText(
      overrides.title,
      "Rapport Annuel de Performance et Gouvernance",
    );
    const author = cleanText(overrides.author, "Direction des Études et Stratégie");
    const institution = cleanText(
      overrides.institution,
      "Institution Financière — Comité Exécutif",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("corporate"),
      documentKind: "report",
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "\\documentclass[11pt,a4paper]{report}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=2.4cm]{geometry}",
      "\\usepackage{booktabs}",
      "\\usepackage{xcolor}",
      "\\usepackage{tcolorbox}",
      "\\definecolor{CorpNavy}{HTML}{1E3A5F}",
      "\\definecolor{CorpSurface}{HTML}{F8FAFC}",
      "",
      `\\title{\\textbf{\\color{CorpNavy}${title}}}`,
      `\\author{${author} \\\\ ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "\\tableofcontents",
      "",
      "\\chapter{Synthèse Exécutive}",
      "\\begin{tcolorbox}[colback=CorpSurface,colframe=CorpNavy,title=Points Clés de l'Exercice]",
      "Croissance consolidée de 12.4\\%, maîtrise des risques opérationnels et amélioration du ratio d'efficacité de 3.2 points sur l'année écoulée.",
      "\\end{tcolorbox}",
      "",
      "\\section{Indicateurs Clés}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Tableau de bord consolidé.}",
      "  \\begin{tabular}{lccc}",
      "    \\toprule",
      "    Indicateur & N-1 & N & Variation \\\\",
      "    \\midrule",
      "    Produit net (M\\texteuro) & 42.5 & 47.8 & +12.4\\% \\\\",
      "    Coefficient d'exploitation & 58.1\\% & 54.9\\% & -3.2 pts \\\\",
      "    Ratio de solvabilité & 14.2\\% & 15.6\\% & +1.4 pts \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\chapter{Plan d'Action}",
      "\\section{Priorités Stratégiques}",
      "\\begin{enumerate}",
      "  \\item Modernisation des outils de pilotage et de conformité.",
      "  \\item Renforcement de la résilience opérationnelle et de la qualité de service.",
      "  \\item Déploiement d'une feuille de route mesurable par trimestre.",
      "\\end{enumerate}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "td-exam-sheet") {
    const title = cleanText(
      overrides.title,
      "Fiche de Travaux Dirigés n° 1 — Analyse Mathématique",
    );
    const author = cleanText(overrides.author, "Département de Mathématiques");
    const institution = cleanText(
      overrides.institution,
      "Université des Sciences — Semestre 1",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "article",
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=2cm]{geometry}",
      "\\usepackage{amsmath,amssymb}",
      "\\usepackage{xcolor}",
      "\\usepackage{tcolorbox}",
      "\\definecolor{TdPrimary}{HTML}{1E3A8A}",
      "\\definecolor{TdAccent}{HTML}{0F766E}",
      "\\definecolor{TdSurface}{HTML}{F8FAFC}",
      "",
      "\\begin{document}",
      "",
      "\\begin{tcolorbox}[colback=TdSurface,colframe=TdPrimary,arc=3pt,boxrule=1pt]",
      `  \\begin{center}`,
      `    {\\small\\color{TdAccent}\\textbf{${institution}}} \\\\[4pt]`,
      `    {\\Large\\bfseries\\color{TdPrimary}${title}} \\\\[4pt]`,
      `    {\\small ${author} \\quad$\\cdot$\\quad Durée : 1h30 \\quad$\\cdot$\\quad Barème : 20 points}`,
      `  \\end{center}`,
      "\\end{tcolorbox}",
      "",
      "\\vspace{0.4cm}",
      "",
      "\\begin{tcolorbox}[colback=white,colframe=TdPrimary,title=\\textbf{Exercice 1 — Suites Numériques (6 pts)}]",
      "On considère la suite $(u_n)_{n \\in \\mathbb{N}}$ définie par $u_0 = 2$ et $u_{n+1} = \\frac{1}{2}\\left(u_n + \\frac{2}{u_n}\\right)$.",
      "\\begin{enumerate}",
      "  \\item Montrer par récurrence que pour tout $n \\in \\mathbb{N}$, $u_n \\geqslant \\sqrt{2}$.",
      "  \\item Étudier la monotonie de la suite $(u_n)$ et en déduire sa convergence.",
      "  \\item Calculer la limite $\\ell = \\lim_{n \\to +\\infty} u_n$.",
      "\\end{enumerate}",
      "\\end{tcolorbox}",
      "",
      "\\vspace{0.3cm}",
      "",
      "\\begin{tcolorbox}[colback=white,colframe=TdPrimary,title=\\textbf{Exercice 2 — Intégration et Fonctions (8 pts)}]",
      "Calculer les intégrales suivantes en précisant la méthode utilisée :",
      "\\begin{equation*}",
      "  I = \\int_0^1 x e^x \\, dx, \\qquad J = \\int_1^e \\frac{\\ln(x)}{x} \\, dx.",
      "\\end{equation*}",
      "\\end{tcolorbox}",
      "",
      "\\vspace{0.3cm}",
      "",
      "\\begin{tcolorbox}[colback=TdSurface,colframe=TdAccent,title=\\textbf{Méthode / Rappel (Bonus 6 pts)}]",
      "Pour toute intégration par parties sur $[a,b]$, vérifier la régularité $C^1$ des fonctions $u$ et $v$ avant d'appliquer $\\int_a^b u'v = [uv]_a^b - \\int_a^b uv'$.",
      "\\end{tcolorbox}",
      "",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "beamer-presentation") {
    const title = cleanText(
      overrides.title,
      "Soutenance de Projet Scientifique",
    );
    const author = cleanText(overrides.author, "Prénom NOM");
    const institution = cleanText(
      overrides.institution,
      "Université — Laboratoire de Recherche",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("beamer"),
      documentKind: "beamer",
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "\\documentclass[aspectratio=169,11pt]{beamer}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usetheme{Madrid}",
      "\\usecolortheme{default}",
      "\\setbeamertemplate{navigation symbols}{}",
      "",
      `\\title[Soutenance]{${title}}`,
      `\\author[${author.slice(0, 18)}]{${author}}`,
      `\\institute[Univ.]{${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "",
      "\\begin{frame}",
      "  \\titlepage",
      "\\end{frame}",
      "",
      "\\begin{frame}{Plan de la présentation}",
      "  \\tableofcontents",
      "\\end{frame}",
      "",
      "\\section{Contexte et Objectifs}",
      "\\begin{frame}{Problématique et Méthodologie}",
      "  \\begin{columns}[T]",
      "    \\begin{column}{0.46\\textwidth}",
      "      \\begin{itemize}",
      "        \\item Objectif principal : précision et reproductibilité.",
      "        \\item Architecture modulaire validée sur jeu de test.",
      "        \\item Compilation rapide sans avertissement.",
      "      \\end{itemize}",
      "    \\end{column}",
      "    \\begin{column}{0.48\\textwidth}",
      "      \\begin{block}{Résultat Clé}",
      "        Pour tout $x \\in \\mathbb{R}^n$,",
      "        \\[ \\|x_k - x^*\\| \\leqslant \\rho^k \\|x_0 - x^*\\|. \\]",
      "      \\end{block}",
      "    \\end{column}",
      "  \\end{columns}",
      "\\end{frame}",
      "",
      "\\section{Conclusion}",
      "\\begin{frame}{Synthèse et Perspectives}",
      "  \\begin{alertblock}{Points à retenir}",
      "    La solution est opérationnelle, documentée et prête pour le déploiement.",
      "  \\end{alertblock}",
      "\\end{frame}",
      "",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  // Default: thesis-memoir
  const title = cleanText(
    overrides.title,
    "Mémoire de Master — Modélisation et Algorithmes",
  );
  const author = cleanText(overrides.author, "Prénom NOM");
  const institution = cleanText(
    overrides.institution,
    "Université — Faculté des Sciences",
  );
  const themeConfig: WathiqaThemeConfig = {
    ...createThemePreset("thesis"),
    documentKind: "report",
  };
  const themeJson = serializeThemeConfig(themeConfig);
  const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

  const texContent = [
    "\\documentclass[12pt,a4paper]{report}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage[margin=2.5cm]{geometry}",
    "\\usepackage{amsmath,amssymb}",
    "\\usepackage{booktabs}",
    "\\usepackage{xcolor}",
    "\\usepackage{tcolorbox}",
    "\\definecolor{ThesisNavy}{HTML}{1E3A5F}",
    "\\definecolor{ThesisSurface}{HTML}{F8FAFC}",
    "",
    `\\title{\\textbf{\\color{ThesisNavy}${title}}}`,
    `\\author{${author} \\\\ ${institution}}`,
    "\\date{\\today}",
    "",
    "\\begin{document}",
    "\\maketitle",
    "\\tableofcontents",
    "",
    "\\chapter{Introduction Générale}",
    "Ce mémoire étudie les fondements théoriques et l'évaluation expérimentale d'une approche structurée. Chaque chapitre présente les définitions, résultats et validations reproductibles.",
    "",
    "\\begin{tcolorbox}[colback=ThesisSurface,colframe=ThesisNavy,title=Contribution Principale]",
    "Une formulation unifiée permettant d'analyser la stabilité numérique tout en réduisant le temps d'exécution.",
    "\\end{tcolorbox}",
    "",
    "\\chapter{Cadre Théorique et Résultats}",
    "\\section{Définition du Modèle}",
    "Soit $(E, \\|\\cdot\\|)$ un espace vectoriel normé. L'opérateur $T : E \\to E$ vérifie :",
    "\\begin{equation}",
    "  \\|T(x) - T(y)\\| \\leqslant k \\|x - y\\|, \\qquad 0 < k < 1.",
    "\\end{equation}",
    "",
    "\\section{Synthèse Expérimentale}",
    "\\begin{table}[htbp]",
    "  \\centering",
    "  \\caption{Synthèse des mesures expérimentales.}",
    "  \\begin{tabular}{lcc}",
    "    \\toprule",
    "    Scénario & Erreur relative & Temps (ms) \\\\",
    "    \\midrule",
    "    Référence & $2.1 \\times 10^{-3}$ & 142 \\\\",
    "    Modèle proposé & $4.8 \\times 10^{-5}$ & 39 \\\\",
    "    \\bottomrule",
    "  \\end{tabular}",
    "\\end{table}",
    "",
    "\\end{document}",
    "",
  ].join("\n");

  return { meta, texContent, themeConfig, themeJson, themeTex };
}
