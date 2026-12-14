import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs, { readFileSync } from "node:fs";
import os from "node:os";
import path, { resolve } from "node:path";
import {
  ensureLatexPackages,
  parseFiguresInSource,
  transpileFigureLatex,
  transpileWordInteractiveFigure,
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

  it("génère les 4 modes d'image style Word (Fixe [H], Habillage wrapfigure, Grille 3 col., Libre X/Y TikZ) et compile en pdflatex", () => {
    const fixed = transpileWordInteractiveFigure({
      layoutMode: "fixed",
      imagePath: "example-image-a",
      widthFraction: 0.6,
      alignment: "right",
      caption: "Image fixe alignée à droite.",
      label: "fig:fixe",
    });
    assert.match(fixed.latex, /\\begin\{figure\}\[H\]/);
    assert.match(fixed.latex, /\\raggedleft/);

    const wrapped = transpileWordInteractiveFigure({
      layoutMode: "wrap",
      wrapSide: "l",
      imagePath: "example-image-b",
      widthFraction: 0.35,
      alignment: "center",
      caption: "Image habillée à gauche.",
      label: "fig:wrap",
    });
    assert.match(wrapped.latex, /\\begin\{wrapfigure\}\{l\}\{0\.35\\textwidth\}/);

    const grid3 = transpileWordInteractiveFigure({
      layoutMode: "grid",
      imagePath: "example-image-a",
      widthFraction: 1,
      alignment: "center",
      caption: "Grille de 3 figures.",
      label: "fig:grid3",
      gridItems: [
        { imagePath: "example-image-a", caption: "A" },
        { imagePath: "example-image-b", caption: "B" },
        { imagePath: "example-image-c", caption: "C" },
      ],
    });
    assert.equal((grid3.latex.match(/\\begin\{subfigure\}\[b\]\{0\.31\\textwidth\}/g) ?? []).length, 3);

    const free = transpileWordInteractiveFigure({
      layoutMode: "free",
      imagePath: "example-image-a",
      widthFraction: 0.3,
      alignment: "center",
      caption: "Position libre exacte.",
      label: "fig:free",
      freeXCm: 11.5,
      freeYCm: 4.2,
      freeLayer: "front",
    });
    assert.match(free.latex, /\\AddToShipoutPictureFG\*/);
    assert.match(free.latex, /\\LenToUnit\{11\.5cm\},\\LenToUnit\{-4\.2cm\}/);

    const freeBehind = transpileWordInteractiveFigure({
      layoutMode: "free",
      imagePath: "example-image-b",
      widthFraction: 0.25,
      alignment: "center",
      caption: "",
      label: "",
      freeXCm: 2.0,
      freeYCm: 12.5,
      freeLayer: "behind",
    });
    assert.match(freeBehind.latex, /\\AddToShipoutPictureBG\*/);

    const allPkgs = Array.from(
      new Set([
        ...fixed.requiredPackages,
        ...wrapped.requiredPackages,
        ...grid3.requiredPackages,
        ...free.requiredPackages,
        ...freeBehind.requiredPackages,
      ]),
    );
    const baseDoc = [
      "\\documentclass[12pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\begin{document}",
      "\\section{Test des 4 modes Word}",
      fixed.latex,
      wrapped.latex,
      "Texte long qui contourne l'image en mode habillage exactement comme dans Microsoft Word sans jamais provoquer de dérive flottante aléatoire.",
      grid3.latex,
      free.latex,
      freeBehind.latex,
      "\\end{document}",
    ].join("\n\n");
    const readyDoc = ensureLatexPackages(baseDoc, allPkgs);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-img4-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "main.tex"), readyDoc, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "main.pdf")).size > 15_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
