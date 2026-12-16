import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { AR_HUNSPELL_AFF, AR_HUNSPELL_DIC } from "./arHunspellDict.ts";
import {
  applySpellReplacement,
  checkLatexSpelling,
  setHunspellDictionaryLoader,
} from "./hunspellEngine.ts";
import { extractLatexProseWords } from "./latexTextExtractor.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "../../..");

setHunspellDictionaryLoader(async (lang) => {
  if (lang === "ar") {
    return { aff: AR_HUNSPELL_AFF, dic: AR_HUNSPELL_DIC };
  }
  const pkgDir = path.join(
    rootDir,
    "node_modules",
    lang === "fr" ? "dictionary-fr" : "dictionary-en",
  );
  return {
    aff: fs.readFileSync(path.join(pkgDir, "index.aff"), "utf8"),
    dic: fs.readFileSync(path.join(pkgDir, "index.dic"), "utf8"),
  };
});

describe("Correcteur orthographique hors ligne Hunspell FR/EN/AR (T3.12)", () => {
  it("ignore le préambule, les commentaires, les maths, TikZ et les arguments techniques LaTeX", () => {
    const tex = [
      "\\documentclass[12pt]{article}",
      "\\usepackage{amsmath,xyzzynonexistent}",
      "\\begin{document}",
      "% Commentaire avec foteorthographe volontaire",
      "\\section{Introduction}",
      "Voir la figure~\\ref{fig:mafigbizarre} et \\cite{dupont2024xyz}.",
      "Formule $x + \\alpha_{xyz} = \\frac{1}{2}$ et \\[ \\int_0^1 f(t)\\,dt \\].",
      "\\begin{tikzpicture}",
      "  \\node (abcdefg) {zzznonword};",
      "\\end{tikzpicture}",
      "\\href{https://example.org/nonwordpath}{Bonjour}",
      "\\end{document}",
    ].join("\n");

    const words = extractLatexProseWords(tex).map((w) => w.word);
    assert.ok(words.includes("Introduction"));
    assert.ok(words.includes("Bonjour"));
    assert.ok(!words.includes("xyzzynonexistent"));
    assert.ok(!words.includes("foteorthographe"));
    assert.ok(!words.includes("mafigbizarre"));
    assert.ok(!words.includes("dupont2024xyz"));
    assert.ok(!words.includes("zzznonword"));
    assert.ok(!words.includes("nonwordpath"));
  });

  it("détecte et suggère hors ligne en FR, EN et AR sans toucher aux macros LaTeX", async () => {
    const tex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\section{Analyse}",
      "Ceci est un documment de recherche avec \\textbf{beautifull} résultats.",
      "هذه مقالة عن الرياضياات في الجامعة.",
      "\\end{document}",
    ].join("\n");

    const issues = await checkLatexSpelling(tex, {
      mode: "auto",
      primaryLatinLang: "fr",
    });

    const byWord = new Map(issues.map((i) => [i.word, i]));

    // FR
    const frIssue = byWord.get("documment");
    assert.ok(frIssue, "Doit détecter 'documment' en FR");
    assert.ok(
      frIssue.suggestions.some((s) => s.toLowerCase() === "document"),
      `Suggestions FR attendues contenant 'document', reçu: ${frIssue.suggestions.join(", ")}`,
    );

    // EN
    const enIssue = byWord.get("beautifull");
    assert.ok(enIssue, "Doit détecter 'beautifull' en EN");
    assert.ok(
      enIssue.suggestions.some((s) => s.toLowerCase() === "beautiful"),
      `Suggestions EN attendues contenant 'beautiful', reçu: ${enIssue.suggestions.join(", ")}`,
    );

    // AR
    const arIssue = byWord.get("الرياضياات");
    assert.ok(arIssue, "Doit détecter 'الرياضياات' en AR");
    assert.equal(arIssue.lang, "ar");
    assert.ok(
      arIssue.suggestions.length > 0,
      "Doit proposer au moins une suggestion arabe",
    );

    // Remplacement chirurgical : les macros \textbf{...} restent intactes
    const fixed = applySpellReplacement(tex, enIssue, "beautiful");
    assert.ok(fixed.includes("\\textbf{beautiful}"));
    assert.ok(fixed.includes("\\documentclass{article}"));
    assert.ok(fixed.includes("\\section{Analyse}"));
  });
});
