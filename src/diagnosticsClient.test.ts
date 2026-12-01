import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyQuickFixToSource, getQuickFixLabel } from "./diagnosticsClient.ts";

describe("Application chirurgicale des correctifs automatiques (T1.7)", () => {
  it("insère \\usepackage{...} juste avant \\begin{document} sans toucher au reste", () => {
    const src = "\\documentclass{article}\n\\begin{document}\n\\toprule\n\\end{document}\n";
    const fixed = applyQuickFixToSource(src, {
      kind: "add_package",
      package: "booktabs",
      label_fr: "Ajouter \\usepackage{booktabs}",
      label_en: "Add \\usepackage{booktabs}",
    });
    assert.equal(
      fixed,
      "\\documentclass{article}\n\\usepackage{booktabs}\n\\begin{document}\n\\toprule\n\\end{document}\n",
    );
  });

  it("corrige une accolade ou un caractère spécial uniquement sur la ligne cible", () => {
    const src = "Ligne 1 intacte\n\\textbf{gras oublié\nLigne 3 intacte\n";
    const fix = {
      kind: "append_to_line" as const,
      line: 2,
      suffix: "}",
      label_fr: "Ajouter `}`",
      label_en: "Append `}`",
    };
    assert.equal(getQuickFixLabel(fix, "fr"), "Ajouter `}`");
    assert.equal(getQuickFixLabel(fix, "en"), "Append `}`");
    assert.equal(
      applyQuickFixToSource(src, fix),
      "Ligne 1 intacte\n\\textbf{gras oublié}\nLigne 3 intacte\n",
    );
  });
});
