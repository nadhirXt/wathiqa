import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countChaptersInSource,
  detectDocumentClassInfo,
  updateDocumentClassInSource,
  updatePreambleLineSpacingQuick,
  updatePreambleMarginsQuick,
  updatePreambleTitleMetadata,
} from "./latexDocumentActions.ts";

describe("Actions chirurgicales sur document et préambule LaTeX (T2.11)", () => {
  it("détecte la classe, options et chapitres en ignorant les commentaires et verbatim", () => {
    const tex = [
      "% \\documentclass[10pt]{article}",
      "\\documentclass[12pt,letterpaper,twocolumn]{report}",
      "\\begin{document}",
      "\\chapter{Premier chapitre}",
      "% \\chapter{Commenté}",
      "\\begin{verbatim}",
      "\\chapter{Dans verbatim}",
      "\\end{verbatim}",
      "\\chapter*{Conclusion}",
      "\\end{document}",
    ].join("\n");

    const info = detectDocumentClassInfo(tex);
    assert.equal(info.docClass, "report");
    assert.equal(info.fontSizePt, "12pt");
    assert.equal(info.paperSize, "letterpaper");
    assert.equal(info.twocolumn, true);
    assert.equal(info.supportsChapters, true);

    assert.equal(countChaptersInSource(tex), 2);
  });

  it("met à jour \\documentclass (article -> report, options, colonnes) et rétrograde les \\chapter sans collision", () => {
    const crlfDoc =
      "\uFEFF\\documentclass[11pt,a4paper]{article}\r\n\\begin{document}\r\n\\section{Intro}\r\n\\end{document}\r\n";

    const asReport = updateDocumentClassInSource(crlfDoc, {
      docClass: "report",
      fontSizePt: "12pt",
      twocolumn: true,
    });
    assert.equal(asReport.startsWith("\uFEFF"), true);
    assert.equal(asReport.includes("\r\n"), true);
    assert.equal(
      detectDocumentClassInfo(asReport).supportsChapters,
      true,
    );
    assert.ok(asReport.includes("\\documentclass[12pt,a4paper,twocolumn]{report}"));

    const reportDoc = [
      "\\documentclass[11pt,a4paper]{report}",
      "\\begin{document}",
      "\\chapter{Analyse}",
      "\\section{Contexte}",
      "\\subsection{Détails}",
      "\\chapter*{Annexe}",
      "\\end{document}",
    ].join("\n");

    const downgraded = updateDocumentClassInSource(reportDoc, {
      docClass: "article",
      twocolumn: false,
      convertChaptersToSections: true,
    });

    assert.ok(downgraded.includes("\\documentclass[11pt,a4paper]{article}"));
    assert.ok(downgraded.includes("\\section{Analyse}"));
    assert.ok(downgraded.includes("\\subsection{Contexte}"));
    assert.ok(downgraded.includes("\\subsubsection{Détails}"));
    assert.ok(downgraded.includes("\\section*{Annexe}"));
    assert.equal(countChaptersInSource(downgraded), 0);
  });

  it("met à jour titre, auteur, marges et interligne sans toucher au corps", () => {
    const base = [
      "\\documentclass{article}",
      "\\title{Ancien titre}",
      "\\begin{document}",
      "Corps intact.",
      "\\end{document}",
    ].join("\n");

    const withMeta = updatePreambleTitleMetadata(base, {
      title: "Rapport 2026",
      author: "Nadhir",
      date: "\\today",
    });
    assert.ok(withMeta.includes("\\title{Rapport 2026}"));
    assert.ok(withMeta.includes("\\author{Nadhir}"));
    assert.ok(withMeta.includes("\\date{\\today}"));
    assert.ok(withMeta.includes("Corps intact."));

    const withMargins = updatePreambleMarginsQuick(withMeta, 1.5);
    assert.ok(withMargins.includes("\\usepackage[margin=1.5cm]{geometry}"));

    const withMargins2 = updatePreambleMarginsQuick(withMargins, 3.2);
    assert.ok(withMargins2.includes("\\usepackage[margin=3.2cm]{geometry}"));

    const withSpacing = updatePreambleLineSpacingQuick(withMargins2, "double");
    assert.ok(withSpacing.includes("\\usepackage{setspace}"));
    assert.ok(withSpacing.includes("\\doublespacing"));
  });
});
