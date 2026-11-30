import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { computeContentHash, wrapGeneratedLatex, verifyGeneratedLatex } from "./guard.ts";

describe("Protection des fichiers générés (Principe 4 — wathiqa-hash)", () => {
  it("produit le même SHA-256 que OpenSSL/Node sur du texte multilingue FR/AR", () => {
    const sample = "Rapport — تقرير اختبار 2026\n\\section{Test}\n";
    const expected = createHash("sha256").update(sample, "utf8").digest("hex");
    assert.equal(computeContentHash(sample), expected);
  });
  it("valide un fichier généré non modifié", () => {
    const body = "\\begin{tikzpicture}\n  \\node (a) at (0,0) {Test};\n\\end{tikzpicture}\n";
    const wrapped = wrapGeneratedLatex(".wathiqa/schema1.wfig.json", body);
    const check = verifyGeneratedLatex(wrapped);

    assert.equal(check.hasHeader, true);
    assert.equal(check.sourcePath, ".wathiqa/schema1.wfig.json");
    assert.equal(check.isUntouched, true);
  });

  it("détecte toute modification manuelle d'un seul caractère", () => {
    const body = "\\begin{tikzpicture}\n  \\node (a) at (0,0) {Test};\n\\end{tikzpicture}\n";
    const wrapped = wrapGeneratedLatex(".wathiqa/schema1.wfig.json", body);
    const editedByUser = wrapped.replace("{Test}", "{Modifié à la main}");
    const check = verifyGeneratedLatex(editedByUser);

    assert.equal(check.hasHeader, true);
    assert.equal(check.isUntouched, false);
    assert.notEqual(check.expectedHash, check.actualHash);
  });
});
