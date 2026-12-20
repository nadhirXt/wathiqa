import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractLatexOutline, findActiveOutlineId } from "./latexOutline.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS_DIR = path.resolve(__dirname, "../../../corpus");

describe("Moteur de Plan LaTeX auto-numéroté (T2.10)", () => {
  it("numérote automatiquement section, subsection, subsubsection, étoiles et annexes A./B.", () => {
    const tex = [
      "\\documentclass{article}",
      "% \\section{Commenté à ignorer}",
      "\\begin{document}",
      "\\section*{Résumé}",
      "\\section{Introduction \\textbf{générale}\\label{sec:intro}}",
      "\\subsection{Contexte}",
      "\\subsubsection{Historique}",
      "\\subsection{Objectifs}",
      "\\section{Méthodologie}",
      "\\begin{verbatim}",
      "\\section{Ne pas compter dans verbatim}",
      "\\end{verbatim}",
      "\\appendix",
      "\\section{Données brutes}",
      "\\subsection{Tableaux annexes}",
      "\\section{Preuves}",
      "\\end{document}",
    ].join("\n");

    const outline = extractLatexOutline(tex);
    assert.equal(outline.hasChapters, false);

    assert.deepEqual(
      outline.headings.map((h) => [h.numberLabel, h.title, h.starred, h.isAppendix]),
      [
        ["", "Résumé", true, false],
        ["1.", "Introduction générale", false, false],
        ["1.1", "Contexte", false, false],
        ["1.1.1", "Historique", false, false],
        ["1.2", "Objectifs", false, false],
        ["2.", "Méthodologie", false, false],
        ["A.", "Données brutes", false, true],
        ["A.1", "Tableaux annexes", false, true],
        ["B.", "Preuves", false, true],
      ],
    );

    const activeAtObj = findActiveOutlineId(outline, 8);
    assert.equal(
      outline.headings.find((h) => h.id === activeAtObj)?.numberLabel,
      "1.2",
    );
  });

  it("gère la hiérarchie \\chapter + \\section + \\subsection", () => {
    const tex = [
      "\\documentclass{report}",
      "\\begin{document}",
      "\\chapter{Fondements}",
      "\\section{Définitions}",
      "\\subsection{Notations}",
      "\\chapter{Expériences}",
      "\\section{Protocole}",
      "\\end{document}",
    ].join("\n");

    const outline = extractLatexOutline(tex);
    assert.equal(outline.hasChapters, true);
    assert.deepEqual(
      outline.headings.map((h) => [h.level, h.numberLabel, h.title]),
      [
        [1, "1.", "Fondements"],
        [2, "1.1", "Définitions"],
        [3, "1.1.1", "Notations"],
        [1, "2.", "Expériences"],
        [2, "2.1", "Protocole"],
      ],
    );
  });

  it("extrait titres, figures et tableaux sur les fichiers réels de corpus/", () => {
    const src01 = fs.readFileSync(
      path.join(CORPUS_DIR, "01-rapport-bilingue-fr-ar.tex"),
      "utf8",
    );
    const out01 = extractLatexOutline(src01);
    assert.ok(out01.headings.length >= 4);
    assert.equal(out01.tables.length, 1);
    assert.ok(out01.tables[0]!.title.includes("LTR"));

    const src03 = fs.readFileSync(
      path.join(CORPUS_DIR, "03-figures-subcaption.tex"),
      "utf8",
    );
    const out03 = extractLatexOutline(src03);
    assert.ok(out03.figures.length >= 1);

    const src04 = fs.readFileSync(
      path.join(CORPUS_DIR, "04-tableaux-booktabs-multirow.tex"),
      "utf8",
    );
    const out04 = extractLatexOutline(src04);
    assert.equal(out04.tables.length, 2);
  });

  it("détecte \\part, \\subparagraph et inToc via \\addcontentsline", () => {
    const tex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\part*{Avant-propos}",
      "\\addcontentsline{toc}{part}{Avant-propos}",
      "\\part{Fondations}",
      "\\section*{Notes}",
      "\\subparagraph*{Détail}",
      "\\end{document}",
    ].join("\n");

    const out = extractLatexOutline(tex);
    assert.deepEqual(
      out.headings.map((h) => [h.command, h.starred, Boolean(h.inToc), h.numberLabel]),
      [
        ["part", true, true, ""],
        ["part", false, true, "1."],
        ["section", true, false, ""],
        ["subparagraph", true, false, ""],
      ],
    );
  });
});
