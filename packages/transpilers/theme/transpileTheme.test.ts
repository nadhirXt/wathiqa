import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyGeneratedLatex } from "../hash/guard.ts";
import {
  THEME_PRESET_IDS,
  checkThemeFileProtection,
  createThemePreset,
  ensureThemeInputInDocument,
  normalizeHexColor,
  parseThemeConfig,
  sanitizeHeaderFooterText,
  sanitizeIdentifierName,
  serializeThemeConfig,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "./transpileTheme.ts";

const GOLDEN_DIR = resolve(process.cwd(), "packages/transpilers/__golden__");

function compileTempLatexProject(
  engine: "pdflatex" | "lualatex",
  themeTex: string,
  mainTex: string,
): number {
  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-theme-test-"));
  try {
    writeFileSync(join(workDir, "wathiqa-theme.tex"), themeTex, "utf8");
    writeFileSync(join(workDir, "main.tex"), mainTex, "utf8");

    execFileSync(
      engine,
      ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
      {
        cwd: workDir,
        stdio: "pipe",
        timeout: 45_000,
      },
    );

    const pdfPath = join(workDir, "main.pdf");
    const st = statSync(pdfPath);
    assert.ok(st.isFile() && st.size > 1024, `PDF invalide (${st.size} o)`);
    return st.size;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

describe("Transpileur pur theme.json -> wathiqa-theme.tex + wathiqa-hash (T2.3 — S07 & S10)", () => {
  it("produit au caractère près les 5 Golden Files officiels et valide leur empreinte wathiqa-hash", () => {
    const cases: Array<[string, WathiqaThemeConfig]> = [
      ["theme-academic.golden.tex", createThemePreset("academic")],
      ["theme-corporate.golden.tex", createThemePreset("corporate")],
      ["theme-print-bw.golden.tex", createThemePreset("print-bw")],
      ["theme-beamer.golden.tex", createThemePreset("beamer")],
      [
        "theme-bilingual-fr-ar.golden.tex",
        {
          ...createThemePreset("corporate"),
          name: "Bilingue FR/AR",
          languages: { main: "french", secondary: ["arabic"] },
        },
      ],
    ];

    for (const [goldenFile, cfg] of cases) {
      const expected = readFileSync(resolve(GOLDEN_DIR, goldenFile), "utf8");
      const out = transpileThemeToLatex(cfg);
      assert.equal(out.texWithHeader, expected, `Dérive sur ${goldenFile}`);

      const verified = verifyGeneratedLatex(out.texWithHeader);
      assert.equal(verified.hasHeader, true);
      assert.equal(verified.sourcePath, ".wathiqa/theme.json");
      assert.equal(verified.isUntouched, true);
      assert.equal(out.contentHash, verified.actualHash);
    }

    assert.deepEqual([...THEME_PRESET_IDS], [
      "academic",
      "corporate",
      "print-bw",
      "beamer",
    ]);
  });

  it("détecte toute modification manuelle via checkThemeFileProtection (S10)", () => {
    assert.equal(checkThemeFileProtection(null).status, "missing");
    assert.equal(checkThemeFileProtection("   \n").status, "missing");

    const generated = transpileThemeToLatex(createThemePreset("corporate")).texWithHeader;
    const intact = checkThemeFileProtection(generated);
    assert.equal(intact.status, "untouched");
    assert.equal(intact.check?.isUntouched, true);

    const editedOneChar = generated.replace("{HTML}{003A70}", "{HTML}{003A71}");
    assert.notEqual(editedOneChar, generated);
    const tampered = checkThemeFileProtection(editedOneChar);
    assert.equal(tampered.status, "modified_manually");
    assert.equal(tampered.check?.isUntouched, false);

    const noHeader = checkThemeFileProtection("\\usepackage{xcolor}\n");
    assert.equal(noHeader.status, "modified_manually");
  });

  it("insère \\input{wathiqa-theme.tex} de façon chirurgicale et idempotente (LF et CRLF)", () => {
    const lfDoc =
      "\\documentclass{article}\n\\usepackage{amsmath}\n% \\begin{document} commente\n\\begin{document}\nBonjour.\n\\end{document}\n";
    const once = ensureThemeInputInDocument(lfDoc);
    assert.ok(once.includes("\\input{wathiqa-theme.tex}\n\n\\begin{document}"));
    assert.ok(
      once.indexOf("% \\begin{document} commente") <
        once.indexOf("\\input{wathiqa-theme.tex}"),
      "Ne doit pas insérer avant un \\begin{document} commenté",
    );
    assert.equal(ensureThemeInputInDocument(once), once, "Idempotence LF");

    const crlfDoc =
      "\\documentclass{article}\r\n\\begin{document}\r\nBonjour.\r\n\\end{document}\r\n";
    const crlfOnce = ensureThemeInputInDocument(crlfDoc);
    assert.ok(
      crlfOnce.includes("\\input{wathiqa-theme.tex}\r\n\r\n\\begin{document}"),
    );
    assert.equal(ensureThemeInputInDocument(crlfOnce), crlfOnce, "Idempotence CRLF");
  });

  it("sérialise et valide .wathiqa/theme.json tout en neutralisant toute injection LaTeX", () => {
    for (const id of THEME_PRESET_IDS) {
      const preset = createThemePreset(id);
      const roundtrip = parseThemeConfig(serializeThemeConfig(preset));
      assert.deepEqual(roundtrip, preset);
    }

    assert.equal(normalizeHexColor("#zzzzzz", "#003A70"), "003A70");
    assert.equal(normalizeHexColor("d49b15", "#003A70"), "D49B15");
    assert.equal(
      sanitizeIdentifierName("FreeSerif}\\write18{id}{", "FreeSerif"),
      "FreeSerifwrite18id",
    );
    const safeHf = sanitizeHeaderFooterText(
      "Rapport % \\input{/etc/passwd} & _ $ # ^ ~ \\thepage",
    );
    assert.equal(safeHf.includes("\\input{/etc/passwd}"), false);
    assert.ok(safeHf.includes("\\textbackslash{}input\\{/etc/passwd\\}"));
    assert.ok(safeHf.includes("\\%"));
    assert.ok(safeHf.includes("\\&"));
    assert.ok(safeHf.includes("\\textasciicircum{}"));
    assert.ok(safeHf.includes("\\textasciitilde{}"));
    assert.ok(safeHf.includes("\\thepage"));

    const maliciousJson = JSON.stringify({
      schemaVersion: 1,
      profile: "corporate",
      name: "Test\n\\write18{rm -rf /}",
      marginsCm: { top: -5, bottom: 99, left: 2.5, right: 2.5 },
      fonts: {
        main: "FreeSerif}\\write18{id}",
        sans: "FreeSans",
        mono: "DejaVu Sans Mono",
        arabic: "Amiri",
      },
      palette: {
        primary: "#nothex",
        accent: "#D49B15",
        text: "#0F172A",
        muted: "#475569",
        surface: "#F5F8FC",
        border: "#B8C7D9",
      },
      headerFooter: {
        enabled: true,
        headerLeft: "A & B % \\thepage",
        headerRight: "2026",
        footerCenter: "\\thepage",
        headRulePt: 12,
      },
      callouts: { enabled: true, borderRadiusMm: 50, ruleWidthPt: -2 },
    });

    const sanitized = parseThemeConfig(maliciousJson);
    assert.equal(sanitized.marginsCm.top, 0.5);
    assert.equal(sanitized.marginsCm.bottom, 6);
    assert.equal(sanitized.palette.primary, "#003A70");
    assert.equal(sanitized.headerFooter.headRulePt, 3);
    assert.equal(sanitized.callouts.borderRadiusMm, 10);
    assert.equal(sanitized.callouts.ruleWidthPt, 0.2);

    const out = transpileThemeToLatex(sanitized);
    assert.equal(out.texWithHeader.includes("\n\\write18"), false);
    assert.ok(out.texWithHeader.includes("A \\& B \\% \\thepage"));
  });

  it("compile sans erreur sur TeX Live standard (pdflatex et lualatex) pour tous les profils et le bilingue FR/AR", () => {
    // 1. Académique (pdflatex ET lualatex)
    const academicTex = transpileThemeToLatex(
      createThemePreset("academic"),
    ).texWithHeader;
    const academicMain = ensureThemeInputInDocument(
      [
        "\\documentclass[11pt,a4paper]{article}",
        "\\begin{document}",
        "\\section{Synthèse}",
        "Texte de vérification académique.",
        "\\begin{wathiqaBox}[title={Encadré}]",
        "Contenu de test.",
        "\\end{wathiqaBox}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("pdflatex", academicTex, academicMain) > 1024);
    assert.ok(compileTempLatexProject("lualatex", academicTex, academicMain) > 1024);

    // 2. Corporate (`report` sous `lualatex`)
    const corporateTex = transpileThemeToLatex(
      createThemePreset("corporate"),
    ).texWithHeader;
    const corporateMain = ensureThemeInputInDocument(
      [
        "\\documentclass[12pt,a4paper]{report}",
        "\\begin{document}",
        "\\chapter{Exercice 2026}",
        "\\section{Indicateurs}",
        "\\begin{wathiqaNote}[title={Point d'attention}]",
        "Note institutionnelle.",
        "\\end{wathiqaNote}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("lualatex", corporateTex, corporateMain) > 1024);

    // 3. Impression N&B (`report` sous `pdflatex`)
    const printBwTex = transpileThemeToLatex(
      createThemePreset("print-bw"),
    ).texWithHeader;
    assert.ok(compileTempLatexProject("pdflatex", printBwTex, corporateMain) > 1024);

    // 4. Beamer (`pdflatex` sans conflit `geometry`/`xcolor`)
    const beamerTex = transpileThemeToLatex(
      createThemePreset("beamer"),
    ).texWithHeader;
    const beamerMain = ensureThemeInputInDocument(
      [
        "\\documentclass[aspectratio=169,11pt]{beamer}",
        "\\title{Wathiqa Studio}",
        "\\begin{document}",
        "\\begin{frame}{Diapositive de test}",
        "  \\begin{wathiqaBox}[title={Thème Beamer}]",
        "    Couleurs et marges synchronisées.",
        "  \\end{wathiqaBox}",
        "\\end{frame}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("pdflatex", beamerTex, beamerMain) > 1024);

    // 5. Bilingue Français / Arabe RTL (`lualatex`)
    const bilingualTex = transpileThemeToLatex({
      ...createThemePreset("corporate"),
      name: "Bilingue FR/AR",
      languages: { main: "french", secondary: ["arabic"] },
    }).texWithHeader;
    const bilingualMain = ensureThemeInputInDocument(
      [
        "\\documentclass[12pt,a4paper]{article}",
        "\\begin{document}",
        "\\section{Introduction}",
        "Document bilingue avec mot arabe \\ar{مرحبا} en 2026.",
        "\\begin{otherlanguage}{arabic}",
        "فقرة عربية كاملة لعام 2026.",
        "\\end{otherlanguage}",
        "\\begin{wathiqaBox}[title={Bilingue}]",
        "Encadré compatible FR/AR.",
        "\\end{wathiqaBox}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("lualatex", bilingualTex, bilingualMain) > 1024);
  });
});
