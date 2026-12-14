import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveAndInjectAutoPackages } from "./autoPackageResolver.ts";

test("detects all missing packages from a bare document, keeps hyperref last, and compiles on pdflatex", () => {
  const bareDoc = [
    "\\documentclass[11pt,a4paper]{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\begin{document}",
    "\\begin{align}",
    "  x \\in \\mathbb{R} \\quad \\text{et} \\quad E = mc^2",
    "\\end{align}",
    "\\textcolor{blue}{Texte coloré} et \\sout{barré} et \\href{https://example.org}{Wathiqa}.",
    "\\begin{tabular}{ll}",
    "\\toprule",
    "A & B \\\\",
    "\\midrule",
    "1 & 2 \\\\",
    "\\bottomrule",
    "\\end{tabular}",
    "\\begin{tcolorbox}",
    "Boite de methode.",
    "\\end{tcolorbox}",
    "\\begin{tikzpicture}",
    "  \\node[circle, draw, drop shadow] (n1) {1};",
    "\\end{tikzpicture}",
    "\\AddToShipoutPictureFG*{\\AtPageUpperLeft{\\put(\\LenToUnit{2cm},\\LenToUnit{-2cm}){Badge}}}",
    "\\end{document}",
    "",
  ].join("\n");

  const res = resolveAndInjectAutoPackages(bareDoc);
  assert.equal(res.changed, true);
  assert.ok(res.addedPackages.includes("amsmath"));
  assert.ok(res.addedPackages.includes("amssymb"));
  assert.ok(res.addedPackages.includes("xcolor"));
  assert.ok(res.addedPackages.includes("booktabs"));
  assert.ok(res.addedPackages.includes("tcolorbox"));
  assert.ok(res.addedPackages.includes("tikz"));
  assert.ok(res.addedPackages.includes("eso-pic"));
  assert.ok(res.addedPackages.includes("ulem"));
  assert.ok(res.addedPackages.includes("hyperref"));
  assert.ok(res.addedTikzLibraries.includes("shadows"));
  assert.ok(res.nextSource.includes("\\usepackage[normalem]{ulem}"));

  // hyperref must be loaded AFTER all other injected packages
  const idxXcolor = res.nextSource.indexOf("\\usepackage{xcolor}");
  const idxTikz = res.nextSource.indexOf("\\usepackage{tikz}");
  const idxHyperref = res.nextSource.indexOf("\\usepackage{hyperref}");
  assert.ok(idxXcolor < idxTikz && idxTikz < idxHyperref);

  // Idempotent on second pass
  const second = resolveAndInjectAutoPackages(res.nextSource);
  assert.equal(second.changed, false);
  assert.deepEqual(second.addedPackages, []);
  assert.deepEqual(second.addedTikzLibraries, []);

  // Real pdflatex compilation check
  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-autopkg-"));
  try {
    const texPath = join(workDir, "auto-packages.tex");
    writeFileSync(texPath, res.nextSource, "utf8");
    execFileSync(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", texPath],
      {
        cwd: workDir,
        env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
        stdio: "pipe",
      },
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});

test("avoids Beamer clashes, respects alreadyLoadedPackages, inserts before existing hyperref, and ignores comments", () => {
  const beamerDoc = [
    "\\documentclass{beamer}",
    "\\begin{document}",
    "\\begin{frame}",
    "\\textcolor{red}{Hi} \\href{https://a.b}{link} $\\mathbb{N}$",
    "% \\toprule \\begin{tcolorbox}",
    "\\end{frame}",
    "\\end{document}",
  ].join("\n");

  const beamerRes = resolveAndInjectAutoPackages(beamerDoc);
  assert.equal(beamerRes.changed, false);
  assert.deepEqual(beamerRes.addedPackages, []);

  const withExistingHyperref = [
    "\\documentclass{article}",
    "\\usepackage[table]{xcolor}",
    "\\usepackage{hyperref}",
    "\\begin{document}",
    "\\textcolor{blue}{ok} \\toprule \\begin{tcolorbox}x\\end{tcolorbox}",
    "\\end{document}",
  ].join("\n");

  const r2 = resolveAndInjectAutoPackages(withExistingHyperref, {
    alreadyLoadedPackages: ["tcolorbox"],
  });
  assert.deepEqual(r2.addedPackages, ["booktabs"]);
  assert.ok(
    r2.nextSource.indexOf("\\usepackage{booktabs}") <
      r2.nextSource.indexOf("\\usepackage{hyperref}"),
    "New package must be inserted before existing hyperref",
  );
});
