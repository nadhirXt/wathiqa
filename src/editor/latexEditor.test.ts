import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { detectLatexLineDirection } from "./rtlLineDirection.ts";
import { computeLatexFoldSpan, stripUnescapedLatexComment } from "./latexFolding.ts";

describe("Direction LTR/RTL ligne par ligne sur LaTeX (T1.2)", () => {
  it("détecte exactement les lignes RTL et LTR sur corpus/01-rapport-bilingue-fr-ar.tex", () => {
    const corpusPath = resolve(process.cwd(), "corpus/01-rapport-bilingue-fr-ar.tex");
    const lines = readFileSync(corpusPath, "utf8").split(/\r?\n/);

    // Préambule et directives magiques -> LTR
    assert.equal(detectLatexLineDirection(lines[0]!), "ltr"); // % !TEX program = lualatex
    assert.equal(detectLatexLineDirection("\\documentclass[12pt,a4paper]{article}"), "ltr");
    assert.equal(detectLatexLineDirection("\\begin{otherlanguage}{arabic}"), "ltr");

    // Titre de section en arabe et items arabes -> RTL
    assert.equal(detectLatexLineDirection("\\section{مقدمة باللغة العربية}"), "rtl");
    assert.equal(detectLatexLineDirection("  \\item العنصر الأول من القائمة"), "rtl");
    assert.equal(detectLatexLineDirection("  \\item العنصر الثاني مع رقم: 2026"), "rtl");

    // Paragraphe arabe contenant une commande française \fr{\LaTeX} -> RTL
    const arabicParaLine = lines.find((l) => l.includes("\\fr{\\LaTeX}"));
    assert.ok(arabicParaLine, "ligne arabe mixte trouvée");
    assert.equal(detectLatexLineDirection(arabicParaLine), "rtl");

    // Ligne française coupée commençant par une macro en ligne \ar{مرحبا} -> reste LTR
    const frenchParaLine = lines.find((l) => l.includes("\\ar{مرحبا}"));
    assert.ok(frenchParaLine, "ligne française mixte trouvée");
    assert.equal(detectLatexLineDirection(frenchParaLine), "ltr");

    // Équation mathématique à l'intérieur d'un bloc arabe -> LTR
    assert.equal(detectLatexLineDirection("  a^2 + b^2 = c^2"), "ltr");
  });
});

describe("Pliage d'environnements et de sections LaTeX (T1.2)", () => {
  it("ignore les % échappés (\\%) et retire les vrais commentaires", () => {
    assert.equal(stripUnescapedLatexComment("65\\% de la largeur % commentaire"), "65\\% de la largeur ");
  });

  it("plie proprement les environnements imbriqués et les sections sur le corpus bilingue", () => {
    const corpusPath = resolve(process.cwd(), "corpus/01-rapport-bilingue-fr-ar.tex");
    const lines = readFileSync(corpusPath, "utf8").split(/\r?\n/);

    const otherLangIdx = lines.findIndex((l) => l.startsWith("\\begin{otherlanguage}{arabic}"));
    assert.ok(otherLangIdx >= 0);
    const foldEnv = computeLatexFoldSpan(lines, otherLangIdx);
    assert.ok(foldEnv);
    assert.equal(foldEnv.fromLine, otherLangIdx);
    // La ligne suivante après toLine doit être le \end{otherlanguage} correspondant
    assert.match(lines[foldEnv.toLine + 1]!, /^\\end\{otherlanguage\}/);

    const introSecIdx = lines.findIndex((l) => l.startsWith("\\section{Introduction en français}"));
    assert.ok(introSecIdx >= 0);
    const foldSec = computeLatexFoldSpan(lines, introSecIdx);
    assert.ok(foldSec);
    assert.ok(foldSec.toLine > introSecIdx);
  });
});
