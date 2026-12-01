import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ensureLatexPackages,
  parseFiguresInSource,
  transpileFigureLatex,
  updateIncludegraphicsWidthAtLine,
} from "./transpileImage.ts";

const GOLDEN_DIR = resolve(process.cwd(), "packages/transpilers/__golden__");

describe("Transpileur pur Images & Golden Files (T1.8 — S01 & S02)", () => {
  it("génère au caractère près le Golden File d'une figure centrée calibrée à 0.75\\textwidth", () => {
    const expected = readFileSync(
      resolve(GOLDEN_DIR, "images-single-centered.golden.tex"),
      "utf8",
    );
    const out = transpileFigureLatex({
      kind: "single",
      imagePath: "images\\graphique.png",
      widthFraction: 0.75,
      placement: "htbp",
      alignment: "center",
      caption: "Évolution trimestrielle des encours de crédits.",
      label: "graphique",
    });

    assert.equal(out.latex, expected);
    assert.deepEqual(out.requiredPackages, ["graphicx"]);
  });

  it("génère au caractère près le Golden File d'une figure minimale [H] pleine largeur", () => {
    const expected = readFileSync(
      resolve(GOLDEN_DIR, "images-single-minimal.golden.tex"),
      "utf8",
    );
    const out = transpileFigureLatex({
      kind: "single",
      imagePath: "example-image-a",
      widthFraction: 1.0,
      placement: "H",
      alignment: "left",
      caption: "",
      label: "",
    });

    assert.equal(out.latex, expected);
    assert.deepEqual(out.requiredPackages, ["graphicx", "float"]);
  });

  it("génère au caractère près le Golden File de 2 images côte à côte (subcaption)", () => {
    const expected = readFileSync(
      resolve(GOLDEN_DIR, "images-side-by-side-subcaption.golden.tex"),
      "utf8",
    );
    const out = transpileFigureLatex({
      kind: "side_by_side",
      placement: "htbp",
      subAlignment: "b",
      left: {
        imagePath: "images/avant.png",
        widthFraction: 0.48,
        caption: "Avant optimisation.",
        label: "fig:avant",
      },
      right: {
        imagePath: "images/apres.png",
        widthFraction: 0.48,
        caption: "Après optimisation.",
        label: "apres",
      },
      caption: "Comparaison côte à côte des deux configurations.",
      label: "fig:comparaison",
    });

    assert.equal(out.latex, expected);
    assert.deepEqual(out.requiredPackages, ["graphicx", "subcaption"]);
  });

  it("injecte uniquement les \\usepackage manquants et met à jour chirurgicalement width=...", () => {
    const doc =
      "\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\begin{figure}[htbp]\n  \\includegraphics[width=0.65\\textwidth, keepaspectratio]{example-image-a} % note perso\n  \\label{fig:a}\n\\end{figure}\n\\end{document}\n";

    const withSub = ensureLatexPackages(doc, ["graphicx", "subcaption"]);
    assert.equal(
      (withSub.match(/\\usepackage\{graphicx\}/g) ?? []).length,
      1,
      "graphicx ne doit pas être dupliqué",
    );
    assert.ok(withSub.includes("\\usepackage{subcaption}\n\\begin{document}"));

    const detected = parseFiguresInSource(withSub);
    assert.equal(detected.length, 1);
    assert.equal(detected[0]!.widthFraction, 0.65);
    assert.equal(detected[0]!.label, "fig:a");

    const resized = updateIncludegraphicsWidthAtLine(
      withSub,
      detected[0]!.includeLine,
      0.8,
    );
    assert.ok(
      resized.includes(
        "\\includegraphics[width=0.8\\textwidth, keepaspectratio]{example-image-a} % note perso",
      ),
      "options supplémentaires et commentaires conservés",
    );
  });
});
