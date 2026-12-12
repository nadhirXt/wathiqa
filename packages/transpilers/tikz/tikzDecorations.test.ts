import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  getBuiltinTikzDecorations,
  getBuiltinTikzHeadingTemplates,
  parseTikzEmbeddedMarker,
  transpileTikzDecorationBlock,
  type TikzEmbeddedPayload,
} from "./tikzDecorations.ts";
import {
  createThemePreset,
  parseThemeConfig,
  serializeThemeConfig,
  transpileThemeToLatex,
} from "../theme/transpileTheme.ts";
import {
  latexToTiptapDoc,
  tiptapDocToLatex,
} from "../../../src/editor/visual/latexTiptapCodec.ts";

test("all 5 builtin TD decorations round-trip embedded markers and compile cleanly with pdflatex", () => {
  const builtins = getBuiltinTikzDecorations("#1E3A8A", "#0F766E");
  assert.equal(builtins.length, 5);

  const allPackages = new Set<string>(["tikz", "xcolor", "graphicx"]);
  const allLibs = new Set<string>();
  const renderedBlocks: string[] = [];

  for (const item of builtins) {
    const payload: TikzEmbeddedPayload = {
      v: 1,
      kind: "decoration",
      name: item.name,
      alignment: item.alignment,
      fitToLineWidth: item.fitToLineWidth,
      figure: item.figure,
    };
    const res = transpileTikzDecorationBlock(payload);
    for (const p of res.dependencies.packages) allPackages.add(p);
    for (const l of res.dependencies.tikzLibraries) allLibs.add(l);

    // Round-trip marker parsing
    const firstLine = res.latexBlock.split("\n")[0] ?? "";
    const parsed = parseTikzEmbeddedMarker(firstLine);
    assert.ok(parsed, `Marker failed to parse for ${item.id}`);
    assert.equal(parsed.name, item.name);
    assert.equal(parsed.figure.nodes.length, item.figure.nodes.length);

    renderedBlocks.push(res.latexBlock);
  }

  // Compile all 5 decorations together in a real A4 LaTeX document via pdflatex
  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-tikz-deco-"));
  try {
    const texPath = join(workDir, "td-decorations.tex");
    const docLines = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=2cm]{geometry}",
      ...Array.from(allPackages).map((p) => `\\usepackage{${p}}`),
      ...(allLibs.size > 0 ? [`\\usetikzlibrary{${Array.from(allLibs).join(",")}}`] : []),
      "\\begin{document}",
      ...renderedBlocks.flatMap((b) => [b, "", "\\medskip", ""]),
      "\\end{document}",
    ];
    writeFileSync(texPath, `${docLines.join("\n")}\n`, "utf8");

    execFileSync(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", texPath],
      {
        cwd: workDir,
        env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
        stdio: "pipe",
      },
    );

    const logContent = readFileSync(join(workDir, "td-decorations.log"), "utf8");
    assert.equal(
      /Overfull \\hbox/.test(logContent),
      false,
      "Expected zero Overfull \\hbox warnings in compiled TD decorations PDF",
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});

test("latexTiptapCodec preserves embedded TikZ decoration as a single lossless rawLatexBlock", () => {
  const first = getBuiltinTikzDecorations("#1E3A8A", "#0F766E")[0]!;
  const res = transpileTikzDecorationBlock({
    v: 1,
    kind: "decoration",
    name: first.name,
    alignment: first.alignment,
    fitToLineWidth: first.fitToLineWidth,
    figure: first.figure,
  });

  const sampleDoc = [
    "\\documentclass{article}",
    "\\usepackage{tikz}",
    "\\begin{document}",
    "",
    res.latexBlock,
    "",
    "Texte de la question 1.",
    "\\end{document}",
    "",
  ].join("\n");

  const { doc, envelope } = latexToTiptapDoc(sampleDoc);
  const tikzBlocks = (doc.content ?? []).filter(
    (n) => n.type === "rawLatexBlock" && n.attrs?.envName === "wathiqa-tikz",
  );
  assert.equal(tikzBlocks.length, 1, "Embedded TikZ decoration must parse as 1 wathiqa-tikz block");

  const roundTripped = tiptapDocToLatex(doc, envelope);
  assert.equal(roundTripped, sampleDoc);
});

test("free-positioned TikZ decorations (front FG and behind BG via eso-pic) compile cleanly on pdflatex", () => {
  const builtins = getBuiltinTikzDecorations("#1E3A8A", "#0F766E");
  const frontRes = transpileTikzDecorationBlock({
    v: 1,
    kind: "decoration",
    name: "Pastille Libre Devant",
    alignment: "left",
    fitToLineWidth: false,
    placementMode: "free",
    freeXCm: 1.5,
    freeYCm: 2.5,
    layer: "front",
    figure: builtins[0]!.figure,
  });
  const behindRes = transpileTikzDecorationBlock({
    v: 1,
    kind: "decoration",
    name: "Bandeau Libre Derriere",
    alignment: "center",
    fitToLineWidth: false,
    placementMode: "free",
    freeXCm: 3.0,
    freeYCm: 6.0,
    layer: "behind",
    figure: builtins[3]!.figure,
  });

  assert.ok(frontRes.dependencies.packages.includes("eso-pic"));
  assert.ok(frontRes.latexBlock.includes("\\AddToShipoutPictureFG*"));
  assert.ok(behindRes.latexBlock.includes("\\AddToShipoutPictureBG*"));

  const parsedFront = parseTikzEmbeddedMarker(frontRes.latexBlock.split("\n")[0] ?? "");
  assert.equal(parsedFront?.placementMode, "free");
  assert.equal(parsedFront?.freeXCm, 1.5);
  assert.equal(parsedFront?.freeYCm, 2.5);
  assert.equal(parsedFront?.layer, "front");

  const parsedBehind = parseTikzEmbeddedMarker(behindRes.latexBlock.split("\n")[0] ?? "");
  assert.equal(parsedBehind?.layer, "behind");

  const pkgs = new Set([
    ...frontRes.dependencies.packages,
    ...behindRes.dependencies.packages,
    "tikz",
    "xcolor",
  ]);
  const libs = new Set([
    ...frontRes.dependencies.tikzLibraries,
    ...behindRes.dependencies.tikzLibraries,
  ]);

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-tikz-free-"));
  try {
    const texPath = join(workDir, "free-decorations.tex");
    const docLines = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage[margin=2cm]{geometry}",
      ...Array.from(pkgs).map((p) => `\\usepackage{${p}}`),
      ...(libs.size > 0 ? [`\\usetikzlibrary{${Array.from(libs).join(",")}}`] : []),
      "\\begin{document}",
      frontRes.latexBlock,
      behindRes.latexBlock,
      "Texte normal de la fiche de TD sur la page.",
      "\\end{document}",
    ];
    writeFileSync(texPath, `${docLines.join("\n")}\n`, "utf8");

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

test("all 7 TikZ heading levels (part..subparagraph) and TikZ numbering badges persist in theme.json and compile cleanly via pdflatex", () => {
  const templates = getBuiltinTikzHeadingTemplates("#1E3A8A", "#0F766E");
  assert.equal(templates.length, 7);

  const byLevel = Object.fromEntries(templates.map((t) => [t.level, t.figure]));
  const base = createThemePreset("academic");
  const config = {
    ...base,
    documentKind: "report" as const,
    secnumdepth: 5,
    tocdepth: 5,
    customTikzHeadings: byLevel,
    tikzNumbering: {
      enumerateBadge: {
        enabled: true,
        shape: "square" as const,
        fillColor: "#1E3A8A",
        strokeColor: "#1E3A8A",
        textColor: "#FFFFFF",
        dropShadow: true,
      },
      itemizeBadge: {
        enabled: true,
        shape: "diamond" as const,
        fillColor: "#0F766E",
        strokeColor: "#0F766E",
        textColor: "#FFFFFF",
      },
      descriptionBadge: {
        enabled: true,
        shape: "rounded" as const,
        fillColor: "#1E3A8A",
        strokeColor: "#1E3A8A",
        textColor: "#FFFFFF",
      },
      pageNumberBadge: {
        enabled: true,
        shape: "pill" as const,
        fillColor: "#0F766E",
        strokeColor: "#0F766E",
        textColor: "#FFFFFF",
      },
      exerciseBadge: {
        enabled: true,
        shape: "rounded" as const,
        fillColor: "#1E3A8A",
        strokeColor: "#1E3A8A",
        textColor: "#FFFFFF",
      },
    },
  };

  // Round-trip theme.json persistence
  const serialized = serializeThemeConfig(config);
  const parsed = parseThemeConfig(serialized);
  assert.equal(Object.keys(parsed.customTikzHeadings ?? {}).length, 7);
  assert.equal(parsed.secnumdepth, 5);
  assert.equal(parsed.tocdepth, 5);
  assert.equal(parsed.tikzNumbering?.enumerateBadge?.enabled, true);
  assert.equal(parsed.tikzNumbering?.enumerateBadge?.shape, "square");
  assert.equal(parsed.tikzNumbering?.itemizeBadge?.shape, "diamond");
  assert.equal(parsed.tikzNumbering?.descriptionBadge?.shape, "rounded");
  assert.equal(parsed.tikzNumbering?.pageNumberBadge?.shape, "pill");
  assert.equal(parsed.tikzNumbering?.exerciseBadge?.enabled, true);

  const themeTex = transpileThemeToLatex(parsed);
  assert.ok(themeTex.texBody.includes("\\setcounter{secnumdepth}{5}"));
  assert.ok(themeTex.texBody.includes("\\setcounter{tocdepth}{5}"));
  for (const macro of [
    "\\wathiqaTikzHeadingPart",
    "\\wathiqaTikzHeadingChapter",
    "\\wathiqaTikzHeadingSection",
    "\\wathiqaTikzHeadingSubsection",
    "\\wathiqaTikzHeadingSubsubsection",
    "\\wathiqaTikzHeadingParagraph",
    "\\wathiqaTikzHeadingSubparagraph",
    "\\wathiqaTikzEnumBadge",
    "ref=\\arabic*",
    "\\wathiqaTikzItemBullet",
    "\\wathiqaTikzDescBadge",
    "\\wathiqaTikzPageBadge",
    "\\wathiqaExercice",
  ]) {
    assert.ok(themeTex.texBody.includes(macro), `Missing macro ${macro}`);
  }

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-tikz-7levels-"));
  try {
    writeFileSync(join(workDir, "wathiqa-theme.tex"), themeTex.texWithHeader, "utf8");
    const mainTex = [
      "\\documentclass[11pt,a4paper]{report}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\input{wathiqa-theme.tex}",
      "\\usepackage{hyperref}",
      "\\begin{document}",
      "\\tableofcontents",
      "\\part{Fondements}",
      "\\chapter{Analyse Vectorielle}",
      "\\section{Espaces Normes}",
      "\\subsection{Proprietes de base}",
      "\\subsubsection{Cas fini}",
      "\\paragraph{Remarque importante}",
      "Texte du paragraphe.",
      "\\subparagraph{Detail technique}",
      "Texte du sous-paragraphe.",
      "\\wathiqaExercice{Suites convergentes}",
      "\\begin{enumerate}",
      "  \\item\\label{it:conv} Montrer la convergence.",
      "  \\item Calculer la limite (voir point~\\ref{it:conv}).",
      "\\end{enumerate}",
      "\\begin{itemize}",
      "  \\item Premier point losange TikZ.",
      "  \\item Second point.",
      "\\end{itemize}",
      "\\begin{description}",
      "  \\item[Norme] Application sous-additive et homogène.",
      "  \\item[Convergence] Tendance vers une limite unique.",
      "\\end{description}",
      "\\section*{Conclusion sans numero}",
      "Texte final.",
      "\\end{document}",
    ].join("\n");
    const texPath = join(workDir, "report-7levels.tex");
    writeFileSync(texPath, `${mainTex}\n`, "utf8");

    execFileSync(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", texPath],
      {
        cwd: workDir,
        env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
        stdio: "pipe",
      },
    );
    // 2e passe pour charger réellement le .toc avec les 7 niveaux numérotés et signets hyperref
    execFileSync(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", texPath],
      {
        cwd: workDir,
        env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
        stdio: "pipe",
      },
    );
    const tocContent = readFileSync(join(workDir, "report-7levels.toc"), "utf8");
    for (const tocEntry of [
      "{part}{I\\hspace",
      "{chapter}{\\numberline {1}Analyse Vectorielle}",
      "{section}{\\numberline {1.1}Espaces Normes}",
      "{subsection}{\\numberline {1.1.1}Proprietes de base}",
      "{subsubsection}{\\numberline {1.1.1.1}Cas fini}",
      "{paragraph}{\\numberline {1.1.1.1.1}Remarque importante}",
      "{subparagraph}{\\numberline {1.1.1.1.1.1}Detail technique}",
    ]) {
      assert.ok(
        tocContent.includes(tocEntry),
        `TOC missing expected entry: ${tocEntry}\nActual TOC:\n${tocContent}`,
      );
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
