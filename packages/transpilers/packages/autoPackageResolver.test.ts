import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildEssentialAcademicPackagesBlock,
  ensureTheoremDefinitionsInSource,
  ESSENTIAL_ACADEMIC_PACKAGES,
  ESSENTIAL_BEAMER_PACKAGES,
  injectEssentialAcademicPackages,
  resolveAndInjectAutoPackages,
} from "./autoPackageResolver.ts";
import {
  createThemePreset,
  defaultTocComponent,
  transpileThemeToLatex,
} from "../index.ts";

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

test("ensureTheoremDefinitionsInSource injects guarded amsthm/newtheorem and compiles on pdflatex", () => {
  const bare = [
    "\\documentclass{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\begin{document}",
    "\\begin{theorem}[Pythagore]",
    "  $a^2 + b^2 = c^2$.",
    "\\end{theorem}",
    "\\begin{definition}",
    "  Un triangle rectangle possède un angle droit.",
    "\\end{definition}",
    "\\begin{lemma}",
    "  Résultat intermédiaire.",
    "\\end{lemma}",
    "\\begin{remark}",
    "  Remarque utile.",
    "\\end{remark}",
    "\\begin{proof}",
    "  Démonstration directe.",
    "\\end{proof}",
    "\\end{document}",
    "",
  ].join("\n");

  const withThms = ensureTheoremDefinitionsInSource(bare, "fr");
  assert.ok(withThms.includes("\\usepackage{amsthm}"));
  assert.ok(withThms.includes("\\newtheorem{theorem}{Théorème}"));
  assert.ok(withThms.includes("\\newtheorem{definition}[theorem]{Définition}"));
  assert.ok(withThms.includes("\\newtheorem{lemma}[theorem]{Lemme}"));
  assert.ok(withThms.includes("\\newtheorem*{remark}{Remarque}"));
  // Idempotent
  assert.equal(ensureTheoremDefinitionsInSource(withThms, "fr"), withThms);

  // Beamer untouched
  const beamer = "\\documentclass{beamer}\n\\begin{document}\n\\begin{theorem}x\\end{theorem}\n\\end{document}\n";
  assert.equal(ensureTheoremDefinitionsInSource(beamer, "fr"), beamer);

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-thm-"));
  try {
    const texPath = join(workDir, "thm.tex");
    writeFileSync(texPath, withThms, "utf8");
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

test("builds and injects the full essential academic package pack safely for pdflatex and lualatex (with theme caption guard and Beamer subset)", () => {
  const stdLines = buildEssentialAcademicPackagesBlock();
  assert.equal(stdLines.length, ESSENTIAL_ACADEMIC_PACKAGES.length);
  assert.equal(stdLines[stdLines.length - 1], "\\usepackage{hyperref}");
  assert.ok(stdLines.includes("\\usepackage[normalem]{ulem}"));
  assert.ok(stdLines.includes("\\usepackage[expansion=false]{microtype}"));

  const beamerLines = buildEssentialAcademicPackagesBlock({ isBeamer: true });
  assert.equal(beamerLines.length, ESSENTIAL_BEAMER_PACKAGES.length);
  assert.equal(beamerLines.some((l) => l.includes("{hyperref}")), false);
  assert.equal(beamerLines.some((l) => l.includes("{caption}")), false);
  assert.equal(beamerLines.some((l) => l.includes("{enumitem}")), false);

  const bareArticle = [
    "\\documentclass[12pt,a4paper]{article}",
    "\\usepackage{amsmath}",
    "\\usepackage{hyperref}",
    "\\begin{document}",
    "Texte académique.",
    "\\end{document}",
    "",
  ].join("\n");

  const injected = injectEssentialAcademicPackages(bareArticle);
  assert.equal(injected.changed, true);
  assert.equal(injected.addedPackages.includes("amsmath"), false);
  assert.equal(injected.addedPackages.includes("hyperref"), false);
  assert.ok(
    injected.nextSource.indexOf("\\usepackage{tikz}") <
      injected.nextSource.indexOf("\\usepackage{hyperref}"),
  );

  // Idempotent on second call
  const second = injectEssentialAcademicPackages(injected.nextSource);
  assert.equal(second.changed, false);
  assert.deepEqual(second.addedPackages, []);

  // Beamer injection skips incompatible/built-in packages
  const bareBeamer = [
    "\\documentclass{beamer}",
    "\\begin{document}",
    "\\begin{frame}Slide\\end{frame}",
    "\\end{document}",
  ].join("\n");
  const injectedBeamer = injectEssentialAcademicPackages(bareBeamer);
  assert.equal(injectedBeamer.changed, true);
  assert.equal(injectedBeamer.addedPackages.includes("hyperref"), false);
  assert.equal(injectedBeamer.addedPackages.includes("caption"), false);
  assert.ok(injectedBeamer.addedPackages.includes("booktabs"));

  // Real compilation on BOTH pdflatex and lualatex with theme captions enabled (tests \@ifpackageloaded{caption} guard)
  const themeCfg = createThemePreset("academic");
  themeCfg.typography = {
    ...(themeCfg.typography ?? { paragraphMode: "indent" }),
    captions: {
      enabled: true,
      fontSize: "small",
      labelFormat: "bold",
      separator: "colon",
      align: "centering",
    },
  };
  themeCfg.components = { toc: defaultTocComponent() };
  const themeOut = transpileThemeToLatex(themeCfg);

  const fullDoc = [
    "\\documentclass[12pt,a4paper]{article}",
    ...buildEssentialAcademicPackagesBlock({ includeHyperref: false }),
    "\\input{wathiqa-theme.tex}",
    "\\makeatletter",
    "\\@ifpackageloaded{hyperref}{}{\\usepackage{hyperref}}",
    "\\makeatother",
    "\\begin{document}",
    "\\section{Validation}",
    "$x \\in \\mathbb{R}$, \\sout{ancien} nouveau, \\begin{tcolorbox}OK\\end{tcolorbox}",
    "\\begin{table}[H]\\centering\\begin{tabular}{ll}\\toprule A & B \\\\\\midrule 1 & 2 \\\\\\bottomrule\\end{tabular}\\caption{Test}\\end{table}",
    "\\end{document}",
    "",
  ].join("\n");

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-essential-pack-"));
  try {
    writeFileSync(join(workDir, "wathiqa-theme.tex"), themeOut.texWithHeader, "utf8");
    writeFileSync(join(workDir, "main.tex"), fullDoc, "utf8");
    for (const engine of ["pdflatex", "lualatex"] as const) {
      execFileSync(engine, ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: workDir,
        env: { ...process.env, TEXMFVAR: "/tmp/texmf-var" },
        stdio: "pipe",
      });
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
