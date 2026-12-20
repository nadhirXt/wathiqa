import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildMatrixLatex,
  detectRequiredMathPackages,
  extractEquationLabel,
  formatLatexEquation,
  isNumberedEquationKind,
  MATH_VISUAL_STRUCTURES,
  normalizeMathLiveLatex,
  parseLatexEquation,
  stripEquationLabelForPreview,
  toggleNumberedEquationKind,
  upsertEquationLabel,
} from "./mathEquationModel.ts";

describe("Modèle d'équations visuel hors ligne MathLive (T3.11)", () => {
  it("préserve octet par octet l'équation originale si inchangée (inline et bloc)", () => {
    const samples = [
      "$E = mc^2$",
      "\\(\\alpha + \\beta\\)",
      "$$\n\\int_0^1 x^2 \\, dx\n$$",
      "\\[\n  \\frac{a}{b}\n\\]",
      "\\begin{equation}\n  \\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\n\\end{equation}",
      "\\begin{align*}\n  x &= 1 \\\\\n  y &= 2\n\\end{align*}",
    ];

    for (const raw of samples) {
      const parsed = parseLatexEquation(raw);
      const out = formatLatexEquation(parsed.kind, parsed.inner, parsed);
      assert.equal(out, raw, `Aller-retour altéré pour: ${raw}`);
    }
  });

  it("normalise les macros spécifiques MathLive vers du LaTeX standard et détecte amsmath/amssymb", () => {
    const rawMathLive =
      "\\int_{0}^{\\infty} \\frac{\\exponentialE^{-x^2}}{1 + \\placeholder{x}} \\differentialD x + \\doubleStruckCapitalR";
    const normalized = normalizeMathLiveLatex(rawMathLive);

    assert.equal(
      normalized,
      "\\int_{0}^{\\infty} \\frac{\\mathrm{e}^{-x^2}}{1 + x} \\mathrm{d} x + \\mathbb{R}",
    );
    assert.ok(!normalized.includes("\\placeholder"));
    assert.ok(!normalized.includes("\\differentialD"));
    assert.ok(!normalized.includes("\\doubleStruckCapitalR"));

    const pkgs = detectRequiredMathPackages(
      `${normalized} + \\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}`,
    );
    assert.deepEqual(pkgs, ["amsmath", "amssymb"]);
  });

  it("génère des matrices m x n propres (MathLive placeholders et LaTeX pur) et expose tous les templates visuels", () => {
    const mlMat = buildMatrixLatex(2, 3, "bmatrix", { forMathLive: true });
    assert.equal(
      mlMat,
      "\\begin{bmatrix} #0 & #? & #? \\\\ #? & #? & #? \\end{bmatrix}",
    );

    const texMat = buildMatrixLatex(2, 2, "pmatrix", {
      cells: [
        ["1", "\\frac{1}{2}"],
        ["0", "1"],
      ],
    });
    assert.equal(texMat, "\\begin{pmatrix} 1 & \\frac{1}{2} \\\\ 0 & 1 \\end{pmatrix}");

    const ids = new Set(MATH_VISUAL_STRUCTURES.map((s) => s.id));
    assert.ok(ids.has("frac"));
    assert.ok(ids.has("int-def"));
    assert.ok(ids.has("pmatrix-2x2"));
    assert.ok(ids.has("cases-2"));
  });

  it("compile sans erreur sur pdflatex une intégrale avec fraction et matrice 2x2 composée visuellement", () => {
    const matrix = buildMatrixLatex(2, 2, "pmatrix", {
      cells: [
        ["\\cos t", "-\\sin t"],
        ["\\sin t", "\\cos t"],
      ],
    });
    const mathLiveOutput = `\\int_{0}^{\\pi} \\frac{\\sin(t)}{1 + t^2} \\, \\differentialD t \\cdot ${matrix} \\in \\doubleStruckCapitalR^{2\\times 2}`;
    const equationBlock = formatLatexEquation("equation", mathLiveOutput);
    const requiredPkgs = detectRequiredMathPackages(equationBlock);

    assert.deepEqual(requiredPkgs, ["amsmath", "amssymb"]);

    const texDoc = [
      "\\documentclass[12pt,a4paper]{article}",
      ...requiredPkgs.map((p) => `\\usepackage{${p}}`),
      "\\begin{document}",
      equationBlock,
      "\\end{document}",
      "",
    ].join("\n");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-t311-"));
    try {
      const texFile = path.join(tmpDir, "eq.tex");
      fs.writeFileSync(texFile, texDoc, "utf8");
      const res = spawnSync(
        "pdflatex",
        ["-interaction=nonstopmode", "-halt-on-error", "eq.tex"],
        { cwd: tmpDir, encoding: "utf8", timeout: 15000 },
      );
      assert.equal(
        res.status,
        0,
        `pdflatex a échoué:\n${res.stdout}\n${res.stderr}`,
      );
      assert.ok(fs.existsSync(path.join(tmpDir, "eq.pdf")));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("gère la numérotation d'équations, les \\label et le nettoyage pour KaTeX/MathLive", () => {
    assert.equal(isNumberedEquationKind("equation"), true);
    assert.equal(isNumberedEquationKind("equation*"), false);
    assert.equal(toggleNumberedEquationKind("equation", false), "equation*");
    assert.equal(toggleNumberedEquationKind("equation*", true), "equation");
    assert.equal(toggleNumberedEquationKind("$$", true), "equation");
    assert.equal(extractEquationLabel("E = mc^2\n  \\label{eq:einstein}"), "eq:einstein");
    assert.equal(
      stripEquationLabelForPreview("\\begin{equation}\nE=mc^2 \\label{eq:einstein}\n\\end{equation}"),
      "\\begin{equation}\nE=mc^2\n\\end{equation}",
    );
    assert.equal(
      upsertEquationLabel("E = mc^2 \\label{old}", "eq:new"),
      "E = mc^2\n  \\label{eq:new}",
    );
    assert.equal(upsertEquationLabel("E = mc^2 \\label{old}", ""), "E = mc^2");
  });
});
