import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  extractPdfAMetadataFromTex,
  generatePdfAXmpData,
  preparePdfABundle,
} from "./transpilePdfA.ts";

describe("Export académique PDF/A-2b (T3.12)", () => {
  it("extrait les métadonnées académiques et génère un .xmpdata propre", () => {
    const tex = [
      "\\documentclass[12pt,a4paper]{article}",
      "\\usepackage[french]{babel}",
      "\\title{Mémoire de Master \\textbf{Wathiqa}}",
      "\\author{Nadhir Benali}",
      "\\begin{document}",
      "\\maketitle",
      "Texte académique.",
      "\\end{document}",
    ].join("\n");

    const meta = extractPdfAMetadataFromTex(tex);
    assert.equal(meta.title, "Mémoire de Master Wathiqa");
    assert.equal(meta.author, "Nadhir Benali");
    assert.equal(meta.language, "fr");
    assert.equal(meta.conformance, "a-2b");

    const xmp = generatePdfAXmpData(meta);
    assert.ok(xmp.includes("\\Title{Mémoire de Master Wathiqa}"));
    assert.ok(xmp.includes("\\Author{Nadhir Benali}"));
    assert.ok(xmp.includes("\\Language{fr}"));
  });

  it("prépare un bundle pdfx idempotent et compile un vrai PDF/A-2b avec marqueurs XMP pdfaid", () => {
    const tex = [
      "\\documentclass[12pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage{hyperref}",
      "\\title{Rapport Archivage PDF/A}",
      "\\author{Wathiqa Test}",
      "\\begin{document}",
      "\\maketitle",
      "Document de test conforme au dépôt académique.",
      "\\end{document}",
    ].join("\n");

    const bundle = preparePdfABundle(tex);
    assert.ok(bundle.texSource.includes("\\usepackage[a-2b]{pdfx}"));
    // Vérifier l'idempotence
    const second = preparePdfABundle(bundle.texSource);
    assert.equal(second.texSource, bundle.texSource);

    // Compilation réelle pdflatex dans /tmp
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-pdfa-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "archive.xmpdata"), bundle.xmpDataContent, "utf8");
      fs.writeFileSync(path.join(tmpDir, "archive.tex"), bundle.texSource, "utf8");

      const res = spawnSync(
        "pdflatex",
        ["-interaction=nonstopmode", "-halt-on-error", "archive.tex"],
        { cwd: tmpDir, encoding: "utf8", timeout: 20000 },
      );

      assert.equal(
        res.status,
        0,
        `pdflatex PDF/A a échoué:\n${res.stdout}\n${res.stderr}`,
      );

      const pdfPath = path.join(tmpDir, "archive.pdf");
      assert.ok(fs.existsSync(pdfPath), "archive.pdf doit être généré");

      const pdfText = fs.readFileSync(pdfPath).toString("latin1");
      assert.ok(
        pdfText.includes("pdfaid:part") && pdfText.includes("pdfaid:conformance"),
        "Le PDF généré doit contenir les balises XMP PDF/A (pdfaid:part et pdfaid:conformance)",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
