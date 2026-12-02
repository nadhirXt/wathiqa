import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyQuickFixToSource,
  getDiagnosticExplanation,
  getDiagnosticTitle,
  getQuickFixLabel,
} from "./diagnosticsClient.ts";

describe("Application chirurgicale des correctifs automatiques (T1.7 & T2.6 AR)", () => {
  it("insère \\usepackage{...} juste avant \\begin{document} sans toucher au reste", () => {
    const src = "\\documentclass{article}\n\\begin{document}\n\\toprule\n\\end{document}\n";
    const fixed = applyQuickFixToSource(src, {
      kind: "add_package",
      package: "booktabs",
      label_fr: "Ajouter \\usepackage{booktabs}",
      label_en: "Add \\usepackage{booktabs}",
      label_ar: "إضافة \\usepackage{booktabs}",
    });
    assert.equal(
      fixed,
      "\\documentclass{article}\n\\usepackage{booktabs}\n\\begin{document}\n\\toprule\n\\end{document}\n",
    );
  });

  it("corrige une accolade et expose les libellés FR / EN / AR", () => {
    const src = "Ligne 1 intacte\n\\textbf{gras oublié\nLigne 3 intacte\n";
    const fix = {
      kind: "append_to_line" as const,
      line: 2,
      suffix: "}",
      label_fr: "Ajouter `}`",
      label_en: "Append `}`",
      label_ar: "إضافة `}`",
    };
    assert.equal(getQuickFixLabel(fix, "fr"), "Ajouter `}`");
    assert.equal(getQuickFixLabel(fix, "en"), "Append `}`");
    assert.equal(getQuickFixLabel(fix, "ar"), "إضافة `}`");

    const sampleDiag = {
      code: "MISSING_CLOSE_BRACE",
      severity: "error" as const,
      line: 2,
      rawMessage: "! Missing } inserted.",
      titleFr: "Accolade manquante",
      explanationFr: "Explication FR",
      titleEn: "Missing brace",
      explanationEn: "Explanation EN",
      titleAr: "قوس مغلق مفقود",
      explanationAr: "شرح عربي واضح",
      fix,
    };
    assert.equal(getDiagnosticTitle(sampleDiag, "ar"), "قوس مغلق مفقود");
    assert.equal(getDiagnosticExplanation(sampleDiag, "ar"), "شرح عربي واضح");

    assert.equal(
      applyQuickFixToSource(src, fix),
      "Ligne 1 intacte\n\\textbf{gras oublié}\nLigne 3 intacte\n",
    );
  });
});
