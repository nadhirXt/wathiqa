import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import {
  detectCompletionContext,
  extractDocumentLatexContext,
  findNearestUnclosedEnvironment,
} from "./documentContext.ts";
import {
  LATEX_COMMANDS,
  LATEX_ENVIRONMENTS,
  VISUAL_SLASH_COMMANDS,
  getVisualBackslashSuggestions,
  getVisualSlashSuggestions,
} from "./latexCatalog.ts";
import {
  createLatexCompletionSource,
  type LatexCompletionProviderData,
} from "./latexCompletionExtension.ts";

function runCompletionAtEnd(
  doc: string,
  overrides: Partial<LatexCompletionProviderData> = {},
  explicit = false,
): CompletionResult | null {
  const state = EditorState.create({ doc });
  const ctx = new CompletionContext(state, doc.length, explicit);
  const data: LatexCompletionProviderData = {
    uiLang: "fr",
    localPackages: ["amsmath", "booktabs", "bookman", "geometry", "hyperref"],
    localClasses: ["article", "beamer", "book", "report"],
    bibEntries: [
      {
        key: "knuth1984",
        entryType: "book",
        title: "The TeXbook",
        author: "Donald E. Knuth",
        year: "1984",
        sourceFile: "refs.bib",
      },
    ],
    projectImages: ["figures/courbe.png", "assets/logo.pdf"],
    projectTexFiles: ["chapters/intro.tex", "annexe.tex"],
    ...overrides,
  };
  const source = createLatexCompletionSource(() => data);
  return source(ctx) as CompletionResult | null;
}

describe("Extraction du contexte LaTeX du document (T2.9)", () => {
  it("extrait paquets, labels, bibitems, macros, opérateurs et environnements en ignorant les commentaires", () => {
    const tex = [
      "% \\usepackage{commentedpkg}",
      "\\documentclass{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage{amsmath, booktabs, tikz}",
      "\\RequirePackage{xcolor}",
      "\\newcommand{\\myMac}[2]{\\textbf{#1} #2}",
      "\\renewcommand*{\\vect}[1]{\\vec{#1}}",
      "\\providecommand{\\eps}{\\varepsilon}",
      "\\DeclareMathOperator*{\\argmax}{arg\\,max}",
      "\\newenvironment{mybox}{\\par}{\\par}",
      "\\newtcolorbox{callout}{colback=blue!5}",
      "\\begin{document}",
      "\\section{Introduction}\\label{sec:intro}",
      "% \\label{sec:ignored}",
      "\\begin{equation}\\label{eq:einstein}",
      "E = mc^2",
      "\\end{equation}",
      "\\begin{thebibliography}{9}",
      "\\bibitem{lamport1994} Leslie Lamport.",
      "% \\bibitem{ignored_bib}",
      "\\end{thebibliography}",
      "\\end{document}",
    ].join("\n");

    const ctx = extractDocumentLatexContext(tex);

    assert.equal(ctx.loadedPackages.has("inputenc"), true);
    assert.equal(ctx.loadedPackages.has("amsmath"), true);
    assert.equal(ctx.loadedPackages.has("booktabs"), true);
    assert.equal(ctx.loadedPackages.has("tikz"), true);
    assert.equal(ctx.loadedPackages.has("xcolor"), true);
    assert.equal(ctx.loadedPackages.has("commentedpkg"), false);

    assert.deepEqual(
      ctx.labels.map((l) => l.name),
      ["sec:intro", "eq:einstein"],
    );
    assert.equal(ctx.labels[0]?.line, 13);

    assert.deepEqual(
      ctx.bibitems.map((b) => b.key),
      ["lamport1994"],
    );

    const macroMap = new Map(ctx.customCommands.map((c) => [c.name, c.arity]));
    assert.equal(macroMap.get("myMac"), 2);
    assert.equal(macroMap.get("vect"), 1);
    assert.equal(macroMap.get("eps"), 0);
    assert.equal(macroMap.get("argmax"), 0);

    assert.deepEqual(ctx.customEnvironments, ["mybox", "callout"]);
  });

  it("identifie l'environnement ouvert le plus proche pour \\end{...}", () => {
    const snippet = [
      "\\begin{document}",
      "\\begin{itemize}",
      "\\item Un",
      "\\begin{equation}",
      "x = 1",
    ].join("\n");
    assert.equal(findNearestUnclosedEnvironment(snippet), "equation");

    const closedInner = `${snippet}\n\\end{equation}\n`;
    assert.equal(findNearestUnclosedEnvironment(closedInner), "itemize");

    const onlyDoc = "\\begin{document}\nHello";
    assert.equal(findNearestUnclosedEnvironment(onlyDoc), "document");
  });
});

describe("Détection de déclencheur sur les 8 contextes LaTeX (T2.9)", () => {
  it("détecte chaque contexte et rejette les commentaires % et sauts de ligne \\\\", () => {
    assert.deepEqual(detectCompletionContext("\\usepackage[T1]{am", 0), {
      kind: "usepackage",
      from: 16,
      query: "am",
    });
    assert.deepEqual(detectCompletionContext("\\usepackage{amsmath, book", 0), {
      kind: "usepackage",
      from: 21,
      query: "book",
    });
    assert.deepEqual(detectCompletionContext("\\documentclass[12pt]{bea", 0), {
      kind: "documentclass",
      from: 21,
      query: "bea",
    });
    assert.deepEqual(detectCompletionContext("\\begin{eq", 0), {
      kind: "environment",
      tag: "begin",
      from: 7,
      query: "eq",
    });
    assert.deepEqual(detectCompletionContext("\\end{it", 10), {
      kind: "environment",
      tag: "end",
      from: 15,
      query: "it",
    });
    assert.deepEqual(detectCompletionContext("Voir \\eqref{eq:", 0), {
      kind: "ref",
      from: 12,
      query: "eq:",
    });
    assert.deepEqual(detectCompletionContext("Selon \\autocite[p. 4]{knu", 0), {
      kind: "cite",
      from: 22,
      query: "knu",
    });
    assert.deepEqual(detectCompletionContext("\\includegraphics[width=0.8\\textwidth]{fig", 0), {
      kind: "includegraphics",
      from: 38,
      query: "fig",
    });
    assert.deepEqual(detectCompletionContext("\\input{chap", 0), {
      kind: "input",
      from: 7,
      query: "chap",
    });
    assert.deepEqual(detectCompletionContext("Soit \\sec", 0), {
      kind: "command",
      from: 5,
      query: "sec",
    });

    // Rejets attendus
    assert.equal(detectCompletionContext("% commentaire \\sec", 0), null);
    assert.equal(detectCompletionContext("Ligne 1 \\\\", 0), null);
    assert.equal(detectCompletionContext("50\\% de réussite et \\frac", 0)?.kind, "command");
  });
});

describe("Source de complétion CodeMirror 6 unifiée (T2.9)", () => {
  it("propose \\section avec info localisée FR/EN/AR et priorité aux paquets chargés", () => {
    const frRes = runCompletionAtEnd("\\usepackage{amsmath}\n\\sec", { uiLang: "fr" });
    assert.ok(frRes);
    const secFr = frRes.options.find((o) => o.label === "\\section");
    assert.ok(secFr);
    assert.equal(typeof secFr.info, "string");
    assert.ok(String(secFr.info).includes("Section"));

    const enRes = runCompletionAtEnd("\\frac", { uiLang: "en" });
    assert.ok(enRes);
    const fracEn = enRes.options.find((o) => o.label === "\\frac");
    assert.ok(fracEn);
    assert.ok(String(fracEn.info).includes("Fraction"));

    const arRes = runCompletionAtEnd("\\usep", { uiLang: "ar" });
    assert.ok(arRes);
    const pkgAr = arRes.options.find((o) => o.label === "\\usepackage");
    assert.ok(pkgAr);
    assert.ok(String(pkgAr.info).length > 0);

    const mathRes = runCompletionAtEnd("\\usepackage{amsmath}\n\\df", { uiLang: "fr" });
    assert.ok(mathRes);
    const dfracOpt = mathRes.options.find((o) => o.label === "\\dfrac");
    assert.ok(dfracOpt);
    assert.equal(dfracOpt.detail, "✓ amsmath");
    assert.equal(dfracOpt.boost, 15);
  });

  it("filtre rapidement \\usepackage{book sur plus de 3600 paquets locaux sans figer", () => {
    const manyPkgs: string[] = [];
    for (let i = 0; i < 3650; i++) {
      manyPkgs.push(`pkg-${String(i).padStart(4, "0")}`);
    }
    manyPkgs.push("booktabs", "bookman", "bookmark");

    const t0 = performance.now();
    const broadRes = runCompletionAtEnd("\\usepackage{p", { localPackages: manyPkgs });
    const filteredRes = runCompletionAtEnd("\\usepackage{book", { localPackages: manyPkgs });
    const elapsedMs = performance.now() - t0;

    assert.ok(elapsedMs < 50, `Filtrage trop lent : ${elapsedMs.toFixed(1)} ms`);
    assert.ok(broadRes);
    // Plus de 80 paquets commencent par p -> validFor omis pour forcer la ré-interrogation au fil de la frappe
    assert.equal(broadRes.validFor, undefined);

    assert.ok(filteredRes);
    const labels = filteredRes.options.map((o) => o.label);
    assert.equal(labels.includes("booktabs"), true);
    assert.equal(labels.includes("bookman"), true);
    assert.equal(labels.includes("bookmark"), true);
    assert.ok(filteredRes.validFor instanceof RegExp);
  });

  it("complète \\documentclass, \\ref, \\cite (.bib + \\bibitem), \\includegraphics, \\input, macros et \\end{", () => {
    const clsRes = runCompletionAtEnd("\\documentclass{bea");
    assert.ok(clsRes?.options.some((o) => o.label === "beamer"));

    const refRes = runCompletionAtEnd(
      "\\section{Intro}\\label{sec:intro}\nVoir \\ref{",
    );
    assert.ok(refRes?.options.some((o) => o.label === "sec:intro"));

    const citeRes = runCompletionAtEnd(
      "\\bibitem{manual2025} Manuel.\nSelon \\cite{",
    );
    assert.ok(citeRes?.options.some((o) => o.label === "knuth1984"));
    assert.ok(citeRes?.options.some((o) => o.label === "manual2025"));

    const imgRes = runCompletionAtEnd("\\includegraphics{");
    assert.ok(imgRes?.options.some((o) => o.label === "figures/courbe.png"));

    const inpRes = runCompletionAtEnd("\\input{");
    assert.ok(inpRes?.options.some((o) => o.label === "chapters/intro.tex"));

    const macroRes = runCompletionAtEnd(
      "\\newcommand{\\myMac}[2]{#1+#2}\n\\myMac",
    );
    const myMac = macroRes?.options.find((o) => o.label === "\\myMac");
    assert.ok(myMac);
    assert.equal(myMac.boost, 25);

    const endRes = runCompletionAtEnd(
      "\\begin{document}\n\\begin{itemize}\n\\begin{align}\nx=y\n\\end{",
    );
    assert.ok(endRes);
    const nearest = endRes.options[0];
    assert.equal(nearest?.label, "align");
    assert.equal(nearest?.boost, 99);
  });
});

describe("Hooks partagés Mode Visuel `/` et `\\` & intégrité catalogue (T2.9 / T2.10)", () => {
  it("expose les commandes slash et backslash localisées en FR/EN/AR", () => {
    assert.ok(LATEX_COMMANDS.length >= 160);
    assert.ok(LATEX_ENVIRONMENTS.length >= 25);
    assert.ok(VISUAL_SLASH_COMMANDS.length >= 10);

    const fr = getVisualSlashSuggestions("titre", "fr");
    assert.ok(fr.some((item) => item.id === "heading1"));

    const en = getVisualSlashSuggestions("equation", "en");
    assert.ok(en.some((item) => item.id === "equation"));

    const ar = getVisualSlashSuggestions("جدول", "ar");
    assert.ok(ar.some((item) => item.id === "table"));

    const back = getVisualBackslashSuggestions("frac", "fr", [
      { name: "myFrac", arity: 2 },
    ]);
    assert.equal(back[0]?.label, "\\myFrac");
    assert.equal(back[0]?.snippet, "\\myFrac{}{}");
    assert.equal(back[0]?.isCustom, true);
    assert.ok(back.some((item) => item.name === "frac"));
  });
});
