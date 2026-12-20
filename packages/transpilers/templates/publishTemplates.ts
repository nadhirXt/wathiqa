import { buildEssentialAcademicPackagesBlock } from "../packages/autoPackageResolver.ts";
import {
  createThemePreset,
  serializeThemeConfig,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "../theme/transpileTheme.ts";

export type PublishTemplateCategory = "general" | "journal" | "thesis";

export type PublishTemplateId =
  | "thesis-memoir"
  | "article-twocolumn"
  | "corporate-report"
  | "td-exam-sheet"
  | "beamer-presentation"
  | "ieee-conference"
  | "springer-lncs"
  | "elsevier-article"
  | "acm-sigconf"
  | "pfe-maghreb-fr"
  | "thesis-bilingual-ar-fr";

export interface PublishTemplateMeta {
  id: PublishTemplateId;
  name: string;
  badge: string;
  description: string;
  docClass: "report" | "article" | "beamer";
  category: PublishTemplateCategory;
  recommendedEngine?: "pdflatex" | "lualatex";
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
    category: "thesis",
    recommendedEngine: "pdflatex",
  },
  {
    id: "article-twocolumn",
    name: "Article Scientifique (2 colonnes)",
    badge: "article · 2 col.",
    description:
      "Format revue / conférence (IEEE/ACM), résumé, méthodologie mathématique, tableau résultats et références.",
    docClass: "article",
    category: "journal",
    recommendedEngine: "pdflatex",
  },
  {
    id: "corporate-report",
    name: "Rapport Institutionnel / Bancaire",
    badge: "report · 11 pt",
    description:
      "Synthèse exécutive, indicateurs clés en tableau structuré, gouvernance et plan d'action.",
    docClass: "report",
    category: "general",
    recommendedEngine: "pdflatex",
  },
  {
    id: "td-exam-sheet",
    name: "Feuille de TD / Examen (tcolorbox)",
    badge: "article · TD",
    description:
      "En-tête universitaire, barème, exercices encadrés en tcolorbox et rappel méthodologique.",
    docClass: "article",
    category: "general",
    recommendedEngine: "pdflatex",
  },
  {
    id: "beamer-presentation",
    name: "Présentation Beamer",
    badge: "beamer · 16:9",
    description:
      "Diapositives prêtes à projeter : titre, plan, colonnes, bloc théorème et conclusion.",
    docClass: "beamer",
    category: "general",
    recommendedEngine: "pdflatex",
  },
  {
    id: "ieee-conference",
    name: "IEEE Conference (2 colonnes)",
    badge: "IEEE · 2 col.",
    description:
      "Gabari conférence IEEE : résumé, Index Terms, travaux connexes, équation, évaluation et bibliographie.",
    docClass: "article",
    category: "journal",
    recommendedEngine: "pdflatex",
  },
  {
    id: "springer-lncs",
    name: "Springer LNCS",
    badge: "LNCS · 1 col.",
    description:
      "Géométrie LNCS compacte (12,2 × 19,3 cm), résumé, mots-clés, théorème, preuve et résultats.",
    docClass: "article",
    category: "journal",
    recommendedEngine: "pdflatex",
  },
  {
    id: "elsevier-article",
    name: "Elsevier Journal",
    badge: "Elsevier · Revue",
    description:
      "Article de revue structuré avec Research Highlights, nomenclature acronymes, méthodologie et résultats.",
    docClass: "article",
    category: "journal",
    recommendedEngine: "pdflatex",
  },
  {
    id: "acm-sigconf",
    name: "ACM Computing Paper",
    badge: "ACM · 2 col.",
    description:
      "Double colonne ACM avec CCS Concepts, mots-clés, architecture, évaluation booktabs et références.",
    docClass: "article",
    category: "journal",
    recommendedEngine: "pdflatex",
  },
  {
    id: "pfe-maghreb-fr",
    name: "Mémoire PFE / Master (FR)",
    badge: "PFE · FR",
    description:
      "Page de garde académique, dédicace, remerciements, résumé, table des matières, acronymes et chapitres.",
    docClass: "report",
    category: "thesis",
    recommendedEngine: "pdflatex",
  },
  {
    id: "thesis-bilingual-ar-fr",
    name: "Thèse / Mémoire Bilingue FR + AR",
    badge: "Thèse · FR+AR",
    description:
      "Document LuaLaTeX bilingue français/arabe (RTL) avec double résumé, termes arabes et tableau comparatif.",
    docClass: "report",
    category: "thesis",
    recommendedEngine: "lualatex",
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

  if (id === "ieee-conference") {
    const title = cleanText(
      overrides.title,
      "Adaptive Edge Inference Under Strict Latency Budgets",
    );
    const author = cleanText(overrides.author, "N. Benali, A. Mansouri");
    const institution = cleanText(
      overrides.institution,
      "Department of Computer Engineering",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("ieee-acm"),
      documentKind: "article",
      minimalOutput: true,
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "% Pour la soumission officielle IEEE (si IEEEtran.cls est installe) :",
      "% \\documentclass[conference]{IEEEtran}",
      "\\documentclass[10pt,a4paper,twocolumn]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=1.8cm,columnsep=0.6cm]{geometry}",
      ...buildEssentialAcademicPackagesBlock(),
      "\\sloppy",
      "",
      `\\title{\\textbf{${title}}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\begin{abstract}",
      "We propose a lightweight scheduling policy for edge inference pipelines subject to strict tail-latency bounds. Experimental evaluation demonstrates lower energy consumption while preserving predictive accuracy.",
      "\\end{abstract}",
      "",
      "\\noindent\\textbf{\\textit{Index Terms---}}edge computing, inference scheduling, latency bounds, optimization.",
      "",
      "\\section{Introduction}",
      "Modern sensing applications demand deterministic response times on resource-constrained nodes. Recent surveys highlight the trade-off between model capacity and runtime predictability~\\cite{ref1}.",
      "",
      "\\section{Related Work}",
      "Prior work investigates static partitioning and dynamic batching strategies~\\cite{ref1}. Unlike offline schemes, our formulation adapts directly to runtime queue pressure.",
      "",
      "\\section{Proposed Method}",
      "Given arrival rate $\\lambda$ and service cost $c_k$, we minimize the weighted objective:",
      "\\begin{equation}",
      "  \\min_{x \\in \\mathcal{X}} \\; \\alpha \\, L(x) + (1 - \\alpha) \\, E(x),",
      "\\end{equation}",
      "where $L(x)$ denotes expected latency and $E(x)$ denotes energy expenditure.",
      "",
      "\\section{Evaluation}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Latency and energy summary.}",
      "  \\begin{tabular}{lcc}",
      "    \\toprule",
      "    Policy & Lat. (ms) & Energy (J) \\\\",
      "    \\midrule",
      "    Baseline & 42.6 & 1.85 \\\\",
      "    Static & 31.2 & 1.42 \\\\",
      "    Proposed & 19.4 & 0.98 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\section{Conclusion}",
      "The proposed policy reduces tail latency and energy use across representative workloads without requiring specialized hardware.",
      "",
      "\\begin{thebibliography}{9}",
      "\\bibitem{ref1} A. Researcher and B. Author, ``Latency-aware scheduling in distributed systems,'' \\emph{IEEE Trans. Comput.}, vol.~72, no.~4, pp.~101--112, 2025.",
      "\\end{thebibliography}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "springer-lncs") {
    const title = cleanText(
      overrides.title,
      "Verified Pipelines for Reproducible Scientific Publishing",
    );
    const author = cleanText(overrides.author, "N. Benali, S. Khelifi");
    const institution = cleanText(
      overrides.institution,
      "Applied Informatics Laboratory",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "article",
      minimalOutput: true,
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "% Pour la soumission officielle Springer LNCS (si llncs.cls est installe) :",
      "% \\documentclass[runningheads]{llncs}",
      "\\documentclass[10pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[textwidth=12.2cm,textheight=19.3cm,centering]{geometry}",
      ...buildEssentialAcademicPackagesBlock(),
      "\\usepackage{amsthm}",
      "\\newtheorem{theorem}{Theorem}",
      "",
      `\\title{\\textbf{${title}}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\begin{abstract}",
      "This paper introduces a modular verification pipeline that checks structural integrity and compilation convergence prior to publication.",
      "",
      "\\medskip\\noindent\\textbf{Keywords:} reproducibility $\\cdot$ static verification $\\cdot$ scientific workflows.",
      "\\end{abstract}",
      "",
      "\\section{Introduction}",
      "Ensuring deterministic builds across heterogeneous environments remains a core challenge in computational research~\\cite{lncs1}.",
      "",
      "\\section{Formal Property}",
      "\\begin{theorem}",
      "If every local transformation preserves well-balanced delimiters and acyclic dependencies, then fixed-point convergence holds in finitely many passes.",
      "\\end{theorem}",
      "\\begin{proof}",
      "Each pass strictly resolves at least one pending cross-reference or stabilizes the auxiliary state. Since the number of labels is finite, termination follows immediately.",
      "\\end{proof}",
      "",
      "\\section{Experimental Summary}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Convergence checks across document classes.}",
      "  \\begin{tabular}{lcc}",
      "    \\toprule",
      "    Class & Passes & Time (s) \\\\",
      "    \\midrule",
      "    Article & 2 & 0.62 \\\\",
      "    Report & 2 & 1.14 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\begin{thebibliography}{9}",
      "\\bibitem{lncs1} C. Author, ``Deterministic document pipelines,'' in \\emph{Proc. Conf. Sci. Comput.}, LNCS, Springer, pp.~45--59, 2025.",
      "\\end{thebibliography}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "elsevier-article") {
    const title = cleanText(
      overrides.title,
      "Structured Evaluation of Hybrid Numerical Solvers",
    );
    const author = cleanText(overrides.author, "N. Benali, M. Toumi");
    const institution = cleanText(
      overrides.institution,
      "Faculty of Sciences and Technology",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "article",
      minimalOutput: true,
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "% Pour la soumission officielle Elsevier (si elsarticle.cls est installe) :",
      "% \\documentclass[preprint,12pt]{elsarticle}",
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=2.4cm]{geometry}",
      ...buildEssentialAcademicPackagesBlock(),
      "\\usepackage[printonlyused]{acronym}",
      "\\definecolor{ElsNavy}{HTML}{1E3A5F}",
      "\\definecolor{ElsSurface}{HTML}{F8FAFC}",
      "",
      `\\title{\\textbf{\\color{ElsNavy}${title}}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\begin{tcolorbox}[colback=ElsSurface,colframe=ElsNavy,title=Research Highlights]",
      "\\begin{itemize}",
      "  \\item Hybrid preconditioning reduces iteration count by over 40\\%.",
      "  \\item Memory footprint remains bounded on standard \\ac{GPU} nodes.",
      "  \\item Full numerical protocol is reproducible offline.",
      "\\end{itemize}",
      "\\end{tcolorbox}",
      "",
      "\\begin{abstract}",
      "We compare classical iterative schemes with a hybrid solver accelerated on a single \\ac{GPU}. Results confirm faster convergence and improved numerical stability across benchmark problems~\\cite{els1}.",
      "\\end{abstract}",
      "",
      "\\noindent\\textbf{Keywords:} numerical solver; preconditioning; \\ac{CFD}; reproducibility.",
      "",
      "% BEGIN WATHIQA ACRONYMS",
      "\\section*{Nomenclature}",
      "\\begin{acronym}[CFD]",
      "  \\acro{CFD}[CFD]{Computational Fluid Dynamics}",
      "  \\acro{GPU}[GPU]{Graphics Processing Unit}",
      "\\end{acronym}",
      "% END WATHIQA ACRONYMS",
      "",
      "\\section{Methodology}",
      "The residual norm is tracked at every iteration for large-scale \\ac{CFD} discretizations using a tolerance $\\varepsilon = 10^{-6}$.",
      "",
      "\\section{Results}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Solver benchmark on standard test matrices.}",
      "  \\begin{tabular}{lccc}",
      "    \\toprule",
      "    Solver & Iterations & Residual & Runtime (s) \\\\",
      "    \\midrule",
      "    Classical CG & 312 & $9.4 \\times 10^{-7}$ & 4.21 \\\\",
      "    Hybrid Solver & 178 & $5.1 \\times 10^{-7}$ & 2.38 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\section{Conclusion}",
      "The hybrid strategy offers a practical balance between runtime efficiency and implementation clarity.",
      "",
      "\\begin{thebibliography}{9}",
      "\\bibitem{els1} D. Analyst, ``Preconditioning strategies for sparse systems,'' \\emph{J. Comput. Phys.}, vol.~490, 2025.",
      "\\end{thebibliography}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "acm-sigconf") {
    const title = cleanText(
      overrides.title,
      "Collaborative Authoring Tools With Deterministic Builds",
    );
    const author = cleanText(overrides.author, "N. Benali, R. Haddad");
    const institution = cleanText(
      overrides.institution,
      "Institute of Software Systems",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("ieee-acm"),
      documentKind: "article",
      minimalOutput: true,
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "% Pour la soumission officielle ACM (si acmart.cls est installe) :",
      "% \\documentclass[sigconf]{acmart}",
      "\\documentclass[10pt,a4paper,twocolumn]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=1.8cm,columnsep=0.6cm]{geometry}",
      ...buildEssentialAcademicPackagesBlock(),
      "\\sloppy",
      "",
      `\\title{\\textbf{${title}}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\begin{abstract}",
      "We present an offline-first authoring architecture combining structured editing with deterministic compilation. User studies indicate fewer formatting errors during multi-author revisions.",
      "\\end{abstract}",
      "",
      "\\noindent\\textbf{CCS Concepts:} $\\bullet$~\\textbf{Applied computing} $\\rightarrow$ \\textit{Document management and text processing}.",
      "",
      "\\noindent\\textbf{Keywords:} authoring systems, offline-first, document verification.",
      "",
      "\\section{System Architecture}",
      "The system separates semantic content from presentation macros so reviewers can inspect edits reliably~\\cite{acm1}.",
      "",
      "\\section{Evaluation}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Authoring task metrics.}",
      "  \\begin{tabular}{lcc}",
      "    \\toprule",
      "    Metric & Legacy & Ours \\\\",
      "    \\midrule",
      "    Build failures & 4.2 & 0.6 \\\\",
      "    Task time (min) & 18.5 & 11.2 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\section{Conclusion}",
      "By combining structured templates with explicit verification passes, authors ship clean camera-ready artifacts faster.",
      "",
      "\\begin{thebibliography}{9}",
      "\\bibitem{acm1} E. Designer, ``Structured document editors at scale,'' in \\emph{Proc. ACM Symp. Doc. Eng.}, pp.~12--21, 2025.",
      "\\end{thebibliography}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "pfe-maghreb-fr") {
    const title = cleanText(
      overrides.title,
      "Conception et Réalisation d'une Plateforme Intelligente",
    );
    const author = cleanText(overrides.author, "Prénom NOM");
    const institution = cleanText(
      overrides.institution,
      "Université — Faculté des Sciences et Techniques",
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
      ...buildEssentialAcademicPackagesBlock(),
      "\\usepackage[printonlyused]{acronym}",
      "\\definecolor{PfeNavy}{HTML}{1E3A5F}",
      "\\definecolor{PfeAccent}{HTML}{0F766E}",
      "\\definecolor{PfeSurface}{HTML}{F8FAFC}",
      "",
      "\\begin{document}",
      "",
      "\\begin{titlepage}",
      "  \\centering",
      `  {\\large\\bfseries\\color{PfeNavy}${institution}}\\\\[1.5cm]`,
      "  {\\scshape\\large Mémoire de Projet de Fin d'Études (PFE)}\\\\[0.4cm]",
      "  {\\color{PfeAccent}\\rule{\\linewidth}{1.2pt}}\\\\[0.6cm]",
      `  {\\LARGE\\bfseries\\color{PfeNavy}${title}}\\\\[0.6cm]`,
      "  {\\color{PfeAccent}\\rule{\\linewidth}{1.2pt}}\\\\[2cm]",
      "  \\begin{tabular}{rl}",
      `    \\textbf{Réalisé par :} & ${author} \\\\[0.3cm]`,
      "    \\textbf{Encadrant :} & Pr. Encadrant \\\\[0.3cm]",
      "    \\textbf{Année universitaire :} & 2026--2027 \\\\",
      "  \\end{tabular}",
      "  \\vfill",
      "  {\\small Soutenu publiquement devant le jury d'examen.}",
      "\\end{titlepage}",
      "",
      "\\chapter*{Dédicace}",
      "Je dédie ce travail à ma famille, à mes proches et à toutes les personnes qui m'ont soutenu tout au long de mon parcours universitaire.",
      "",
      "\\chapter*{Remerciements}",
      "Je tiens à remercier mon encadrant pour ses conseils méthodologiques, sa disponibilité et la qualité de son suivi durant ce projet.",
      "",
      "\\chapter*{Résumé}",
      "Ce mémoire présente l'étude, la conception et la réalisation d'une solution logicielle modulaire dans le cadre du \\ac{PFE}. L'architecture s'appuie sur une \\ac{API} claire et des modules d'\\ac{IA} évalués expérimentalement.",
      "\\par\\medskip",
      "\\noindent\\textbf{Abstract.} This thesis details the design, implementation, and experimental evaluation of a modular software platform built around a clean API and validated AI components.",
      "",
      "\\tableofcontents",
      "",
      "% BEGIN WATHIQA ACRONYMS",
      "\\section*{Liste des acronymes}",
      "\\begin{acronym}[API]",
      "  \\acro{API}[API]{Application Programming Interface}",
      "  \\acro{IA}[IA]{Intelligence Artificielle}",
      "  \\acro{PFE}[PFE]{Projet de Fin d'Études}",
      "\\end{acronym}",
      "% END WATHIQA ACRONYMS",
      "",
      "\\chapter{Introduction Générale}",
      "L'objectif de ce \\ac{PFE} est de proposer une architecture fiable, maintenable et mesurable. Ce chapitre expose le contexte, la problématique et le plan du mémoire.",
      "",
      "\\chapter{Conception et Résultats}",
      "\\section{Architecture et Modèle}",
      "Le service principal expose une \\ac{API} typée et intègre un module d'\\ac{IA} dont la performance suit :",
      "\\begin{equation}",
      "  F_1 = \\frac{2 \\cdot P \\cdot R}{P + R}.",
      "\\end{equation}",
      "",
      "\\section{Synthèse des Tests}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Résultats de validation du prototype.}",
      "  \\begin{tabular}{lcc}",
      "    \\toprule",
      "    Indicateur & Cible & Obtenu \\\\",
      "    \\midrule",
      "    Score $F_1$ & 0.85 & 0.91 \\\\",
      "    Latence moyenne (ms) & 120 & 64 \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "",
      "\\chapter*{Conclusion Générale}",
      "Les objectifs fixés ont été atteints. Les perspectives incluent l'extension multi-langues et l'évaluation sur des corpus de plus grande taille.",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

  if (id === "thesis-bilingual-ar-fr") {
    const title = cleanText(
      overrides.title,
      "Modélisation Bilingue des Systèmes Documentaires",
    );
    const author = cleanText(overrides.author, "Prénom NOM");
    const institution = cleanText(
      overrides.institution,
      "Université — École Doctorale",
    );
    const themeConfig: WathiqaThemeConfig = {
      ...createThemePreset("thesis"),
      documentKind: "report",
    };
    const themeJson = serializeThemeConfig(themeConfig);
    const themeTex = transpileThemeToLatex(themeConfig).texWithHeader;

    const texContent = [
      "% !TEX program = lualatex",
      "\\documentclass[12pt,a4paper]{report}",
      "\\usepackage{amsmath,amssymb}",
      "\\usepackage{booktabs}",
      "\\usepackage{graphicx}",
      "\\usepackage[margin=2.5cm]{geometry}",
      "\\usepackage{iftex}",
      "\\ifLuaTeX",
      "  \\usepackage[bidi=basic]{babel}",
      "\\else",
      "  \\usepackage[bidi=default]{babel}",
      "\\fi",
      "\\babelprovide[import, main]{french}",
      "\\babelprovide[import]{arabic}",
      "\\babelfont{rm}{FreeSerif}",
      "\\babelfont[arabic]{rm}{Amiri}",
      "\\usepackage[hidelinks]{hyperref}",
      "\\emergencystretch=1.5em",
      "\\newcommand{\\ar}[1]{\\foreignlanguage{arabic}{#1}}",
      "",
      `\\title{\\textbf{${title}} \\\\ \\ar{النمذجة ثنائية اللغة للأنظمة الوثائقية}}`,
      `\\author{${author} \\\\ \\small ${institution}}`,
      "\\date{\\today}",
      "",
      "\\begin{document}",
      "\\maketitle",
      "",
      "\\chapter*{Résumé}",
      "Cette thèse présente une approche unifiée pour la rédaction et la compilation de documents scientifiques bilingues français et arabe (LTR/RTL) avec LuaLaTeX.",
      "",
      "\\begin{otherlanguage}{arabic}",
      "\\chapter*{الملخص}",
      "تقدم هذه الأطروحة مقاربة موحدة لتحرير وترجمة الوثائق العلمية ثنائية اللغة بالفرنسية والعربية (من اليسار إلى اليمين ومن اليمين إلى اليسار) باستخدام محرك LuaLaTeX.",
      "\\end{otherlanguage}",
      "",
      "\\tableofcontents",
      "",
      "\\chapter{Introduction}",
      "Ce chapitre illustre la coexistence fluide entre le texte français et des termes arabes en ligne tels que \\ar{خوارزمية} ou \\ar{وثيقة علمية}, tout en préservant la lisibilité mathématique.",
      "\\begin{equation}",
      "  E(x) = \\sum_{i=1}^{n} w_i \\, f_i(x).",
      "\\end{equation}",
      "",
      "\\chapter{Comparaison Terminologique}",
      "\\begin{table}[htbp]",
      "  \\centering",
      "  \\caption{Correspondance des termes clés (FR / AR).}",
      "  \\begin{tabular}{ll}",
      "    \\toprule",
      "    Terme français & \\ar{المصطلح العربي} \\\\",
      "    \\midrule",
      "    Compilateur & \\ar{مُصرِّف} \\\\",
      "    Algorithme & \\ar{خوارزمية} \\\\",
      "    Bibliographie & \\ar{قائمة المراجع} \\\\",
      "    \\bottomrule",
      "  \\end{tabular}",
      "\\end{table}",
      "\\end{document}",
      "",
    ].join("\n");

    return { meta, texContent, themeConfig, themeJson, themeTex };
  }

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
      ...buildEssentialAcademicPackagesBlock(),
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
      ...buildEssentialAcademicPackagesBlock(),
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
      ...buildEssentialAcademicPackagesBlock(),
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
      ...buildEssentialAcademicPackagesBlock({ isBeamer: true }),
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
    ...buildEssentialAcademicPackagesBlock(),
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
