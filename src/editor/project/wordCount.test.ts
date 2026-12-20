import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { countLatexWords, formatWordCount } from "./wordCount.ts";

describe("wordCount (Lot P3 — Compteur de mots LaTeX)", () => {
  it("ignore le préambule, les commentaires et les pourcentages échappés", () => {
    const tex = `
\\documentclass[12pt]{article}
\\title{Ignoré ici}
\\usepackage{amsmath}
\\begin{document}
% Ceci est un commentaire ignoré
Bonjour le monde à 100\\% ici.
\\end{document}
`;
    const stats = countLatexWords(tex);
    assert.equal(stats.words, 6); // Bonjour, le, monde, à, 100, ici
    assert.equal(stats.mathBlocks, 0);
  });

  it("fonctionne sur un chapitre inclus sans \\begin{document}", () => {
    const chapter = `
% !TEX root = ../main.tex
\\chapter{Introduction générale}
Ce chapitre présente \\textbf{trois idées} importantes.
`;
    const stats = countLatexWords(chapter);
    assert.equal(stats.words, 8);
  });

  it("compte les équations à part et ignore TikZ, label, cite et includegraphics", () => {
    const tex = `
\\begin{document}
Voici une formule $x^2 + 1 = 0$ et un bloc :
\\begin{equation}
  E = mc^2
\\end{equation}
\\label{eq:einstein}\\cite{einstein1905}
\\includegraphics[width=0.5\\textwidth]{images/plot.png}
\\begin{tikzpicture}
  \\draw (0,0) node {ignored node text};
\\end{tikzpicture}
\\caption{Légende utile}
\\end{document}
`;
    const stats = countLatexWords(tex);
    assert.equal(stats.mathBlocks, 2);
    // Voici(1) une(2) formule(3) et(4) un(5) bloc(6) Légende(7) utile(8)
    assert.equal(stats.words, 8);
  });

  it("compte les mots multilingues FR / EN / AR", () => {
    const tex = "Hello world مرحبا بكم في وثيقة Étude numérique.";
    const stats = countLatexWords(tex);
    assert.equal(stats.words, 8);
  });

  it("formate le compteur selon la langue", () => {
    assert.equal(formatWordCount(1420, "fr"), "1\u202f420 mots");
    assert.equal(formatWordCount(1420, "en"), "1,420 words");
    assert.ok(formatWordCount(42, "ar").includes("كلمة"));
  });
});
