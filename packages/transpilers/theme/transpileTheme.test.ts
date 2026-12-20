import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyGeneratedLatex } from "../hash/guard.ts";
import {
  ACADEMIC_PRESET_IDS,
  HEADING_DECORATION_STARTERS,
  THEME_PRESET_IDS,
  TOC_HEADER_STARTERS,
  TOC_LEVEL_STARTERS,
  checkThemeFileProtection,
  copyHeadingDecorationsToToc,
  createThemePreset,
  defaultHeadingLevelStyle,
  defaultTocHeaderDecoration,
  defaultTocLevelDecoration,
  ensureThemeInputInDocument,
  headingDecorationToTikzFigure,
  injectInlineThemeInPreamble,
  normalizeHexColor,
  parseThemeConfig,
  removeInlineThemeFromPreamble,
  sanitizeHeaderFooterText,
  sanitizeIdentifierName,
  serializeThemeConfig,
  tocHeaderDecorationToTikzFigure,
  tocLevelDecorationToTikzFigure,
  transpileThemeToLatex,
  type ThemeExtensionHook,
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

  it("génère du LaTeX minimal pour les 4 nouvelles bases académiques et compile en pdflatex/lualatex", () => {
    assert.deepEqual([...ACADEMIC_PRESET_IDS], [
      "latex-classic",
      "thesis",
      "ieee-acm",
      "book-academic",
      "beamer",
    ]);

    for (const id of ACADEMIC_PRESET_IDS) {
      const preset = createThemePreset(id);
      const roundtrip = parseThemeConfig(serializeThemeConfig(preset));
      assert.deepEqual(roundtrip, preset, `Roundtrip JSON échoué sur ${id}`);
    }

    // 1. Article LaTeX Classique : n'impose ni fontspec, ni geometry, ni fancyhdr, ni tcolorbox
    const classic = createThemePreset("latex-classic");
    const classicOut = transpileThemeToLatex(classic);
    assert.equal(classicOut.requiresUnicodeEngine, false);
    assert.equal(classicOut.texBody.includes("\\usepackage{fontspec}"), false);
    assert.equal(classicOut.texBody.includes("\\usepackage{tcolorbox}"), false);
    assert.equal(classicOut.texBody.includes("\\usepackage{fancyhdr}"), false);
    assert.equal(classicOut.texBody.includes("\\usepackage[a4paper"), false);

    const classicMain = ensureThemeInputInDocument(
      [
        "\\documentclass[11pt,a4paper]{article}",
        "\\begin{document}",
        "\\section{Introduction}",
        "Texte classique avec formule $E = mc^2$.",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("pdflatex", classicOut.texWithHeader, classicMain) > 1024);
    assert.ok(compileTempLatexProject("lualatex", classicOut.texWithHeader, classicMain) > 1024);

    // 2. IEEE/ACM : TeX Gyre Termes + unicode-math + caption
    const ieee = createThemePreset("ieee-acm");
    const ieeeOut = transpileThemeToLatex(ieee);
    assert.equal(ieeeOut.requiresUnicodeEngine, true);
    assert.ok(ieeeOut.texBody.includes("\\usepackage{unicode-math}"));
    assert.ok(ieeeOut.texBody.includes("\\setmathfont{TeX Gyre Termes Math}"));
    assert.ok(ieeeOut.texBody.includes("\\usepackage[font=footnotesize, labelfont=bf, labelsep=period]{caption}"));
    const ieeeMain = ensureThemeInputInDocument(
      [
        "\\documentclass[10pt,a4paper]{article}",
        "\\begin{document}",
        "\\section{Méthodologie}",
        "Équation : $\\int_0^1 x^2\\,dx = \\frac{1}{3}$.",
        "\\begin{theorem}Théorème de convergence.\\end{theorem}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("lualatex", ieeeOut.texWithHeader, ieeeMain) > 1024);

    // 3. Thèse (`report`) + amsthm
    const thesis = createThemePreset("thesis");
    const thesisOut = transpileThemeToLatex(thesis);
    assert.ok(thesisOut.texBody.includes("\\usepackage{amsthm}"));
    const thesisMain = ensureThemeInputInDocument(
      [
        "\\documentclass[12pt,a4paper,twoside]{report}",
        "\\begin{document}",
        "\\chapter{État de l'art}",
        "\\section{Contexte}",
        "\\begin{definition}Définition formelle.\\end{definition}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("lualatex", thesisOut.texWithHeader, thesisMain) > 1024);

    // 4. Livre universitaire (`book`) + tcolorbox théorèmes
    const book = createThemePreset("book-academic");
    const bookOut = transpileThemeToLatex(book);
    assert.ok(bookOut.texBody.includes("leftrule="));
    const bookMain = ensureThemeInputInDocument(
      [
        "\\documentclass[11pt,a4paper]{book}",
        "\\begin{document}",
        "\\chapter{Analyse}",
        "\\begin{theorem}Énoncé principal.\\end{theorem}",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("lualatex", bookOut.texWithHeader, bookMain) > 1024);
  });

  it("gère la personnalisation totale (couleurs par élément, titres granulaires, 6 zones, typographie) et l'injection inline", () => {
    const customCfg: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      name: "Personnalisation Complète",
      documentKind: "article",
      customMarginsEnabled: true,
      fonts: {
        main: "TeX Gyre Pagella",
        sans: "TeX Gyre Heros",
        mono: "TeX Gyre Cursor",
        arabic: "Amiri",
        headings: "TeX Gyre Heros",
        math: "TeX Gyre Pagella Math",
      },
      colorOverrides: {
        pageBackground: "#FFFDF7",
        bodyText: "#1E293B",
        sectionHeading: "#7C2D12",
        subsectionHeading: "#0F52BA",
        headingRule: "#D97706",
        linksEnabled: true,
        linkColor: "#0F52BA",
        citeColor: "#14532D",
        urlColor: "#7C2D12",
        headerFooterText: "#475569",
        headerFooterRule: "#CBD5E1",
      },
      headingsGranular: {
        mode: "granular",
        levels: {
          section: {
            ...defaultHeadingLevelStyle("section"),
            fontRole: "custom",
            customFont: "TeX Gyre Heros",
            numbering: "roman",
            align: "center",
            rule: "top-bottom",
            ruleWidthPt: 0.8,
          },
          subsection: {
            ...defaultHeadingLevelStyle("subsection"),
            fontRole: "sans",
            italic: true,
            smallCaps: true,
            rule: "left-bar",
            ruleWidthPt: 1,
          },
          subsubsection: {
            ...defaultHeadingLevelStyle("subsubsection"),
            numbering: "none",
          },
        },
      },
      headerFooter: {
        enabled: true,
        headerLeft: "Université",
        headerCenter: "\\leftmark",
        headerRight: "2026",
        footerLeft: "Confidentiel",
        footerCenter: "\\thepage",
        footerRight: "Wathiqa",
        headRulePt: 0.5,
        footRulePt: 0.4,
        twoside: true,
      },
      theorems: {
        mode: "amsthm-classic",
        numberWithin: "section",
      },
      typography: {
        paragraphMode: "parskip",
        parSkipPt: 6,
        customLineStretch: 1.25,
        captions: {
          enabled: true,
          fontSize: "small",
          labelFormat: "smallcaps",
          separator: "endash",
          align: "centering",
        },
        lists: {
          enabled: true,
          compact: true,
          bullet: "diamond",
        },
      },
    };

    const parsedRoundtrip = parseThemeConfig(serializeThemeConfig(customCfg));
    assert.deepEqual(parsedRoundtrip, customCfg);

    const out = transpileThemeToLatex(customCfg);
    assert.ok(out.texBody.includes("\\pagecolor{WathiqaPageBg}"));
    assert.ok(out.texBody.includes("\\hypersetup{colorlinks=true"));
    assert.ok(out.texBody.includes("\\renewcommand{\\thesection}{\\Roman{section}}"));
    assert.ok(out.texBody.includes("\\wathiqaHeadFontSection"));
    assert.ok(out.texBody.includes("\\fancyfoot[R]"));
    assert.ok(out.texBody.includes("\\usepackage{parskip}"));
    assert.ok(out.texBody.includes("\\usepackage{enumitem}"));
    assert.equal(out.texBody.includes("\\titleformat{\\chapter}"), false);

    // Injection directe dans le préambule + bascule propre vers fichier externe
    const rawDoc = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\begin{document}",
      "\\section{Premier Chapitre}",
      "Un paragraphe avec référence \\ref{sec:next} et liste :",
      "\\begin{itemize}",
      "  \\item Élément 1",
      "  \\item Élément 2",
      "\\end{itemize}",
      "\\subsection{Sous-section}\\label{sec:next}",
      "\\subsubsection{Sans numéro}",
      "\\begin{theorem}Preuve directe.\\end{theorem}",
      "\\end{document}",
      "",
    ].join("\n");

    const inlineDoc = injectInlineThemeInPreamble(rawDoc, out.texBody);
    assert.ok(inlineDoc.includes("% [wathiqa-theme:start]"));
    assert.ok(inlineDoc.includes("% [wathiqa-theme:end]"));
    assert.equal(inlineDoc.includes("\\input{wathiqa-theme.tex}"), false);

    // Compiler le fichier unique avec thème intégré en inline !
    assert.ok(compileTempLatexProject("lualatex", "% inutilisé", inlineDoc) > 1024);

    // Bascule retour vers fichier externe retire le bloc inline
    const externalAgain = ensureThemeInputInDocument(inlineDoc);
    assert.ok(externalAgain.includes("\\input{wathiqa-theme.tex}"));
    assert.equal(externalAgain.includes("% [wathiqa-theme:start]"), false);
    assert.equal(removeInlineThemeFromPreamble(inlineDoc).includes("% [wathiqa-theme:start]"), false);
  });

  it("personnalise Parties, Chapitres (6 styles visuels) et Paragraphes (indentfirst, ragged2e, \\paragraph) et compile en pdflatex", () => {
    const styles = [
      "classic",
      "giant-number",
      "color-banner",
      "double-rule",
      "academic-frame",
      "left-bar",
    ] as const;

    for (const vStyle of styles) {
      const cfg: WathiqaThemeConfig = {
        ...createThemePreset("latex-classic"),
        documentKind: "report",
        headingsGranular: {
          mode: "granular",
          levels: {
            part: {
              ...defaultHeadingLevelStyle("part"),
              visualStyle: vStyle,
              prefixLabel: "Partie",
              numberColor: "#B45309",
            },
            chapter: {
              ...defaultHeadingLevelStyle("chapter"),
              visualStyle: vStyle,
              prefixLabel: "Chapitre",
              numberColor: "#1E3A5F",
            },
            paragraph: {
              ...defaultHeadingLevelStyle("paragraph"),
              paragraphHeadingMode: vStyle === "classic" ? "hang" : "accent",
            },
          },
        },
        typography: {
          paragraphMode: "indent",
          parIndentEm: 1.75,
          parSkipPt: 4,
          paragraphAlign: "left",
          indentFirst: true,
        },
      };
      const parsed = parseThemeConfig(serializeThemeConfig(cfg));
      assert.equal(parsed.headingsGranular?.levels.chapter?.visualStyle, vStyle);
      assert.equal(parsed.typography?.indentFirst, true);
      assert.equal(parsed.typography?.paragraphAlign, "left");

      const out = transpileThemeToLatex(cfg);
      assert.ok(out.texBody.includes("\\titleformat{\\part}"));
      assert.ok(out.texBody.includes("\\titleformat{\\chapter}"));
      assert.ok(out.texBody.includes("\\titleformat{\\paragraph}"));
      assert.ok(out.texBody.includes("\\usepackage{indentfirst}"));
      assert.ok(out.texBody.includes("\\usepackage{ragged2e}"));
    }

    // Compilation réelle pdflatex avec bandeau coloré + numéro géant + indentfirst + paragraph accentué
    const compileCfg: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      documentKind: "report",
      headingsGranular: {
        mode: "granular",
        levels: {
          part: {
            ...defaultHeadingLevelStyle("part"),
            visualStyle: "double-rule",
            prefixLabel: "Partie",
            numberColor: "#B45309",
          },
          chapter: {
            ...defaultHeadingLevelStyle("chapter"),
            visualStyle: "giant-number",
            prefixLabel: "Chapitre",
            numberColor: "#1E3A5F",
          },
          paragraph: {
            ...defaultHeadingLevelStyle("paragraph"),
            paragraphHeadingMode: "accent",
          },
        },
      },
      typography: {
        paragraphMode: "indent",
        parIndentEm: 1.5,
        parSkipPt: 4,
        paragraphAlign: "justified",
        indentFirst: true,
      },
    };
    const out = transpileThemeToLatex(compileCfg);
    const reportMain = ensureThemeInputInDocument(
      [
        "\\documentclass[12pt,a4paper]{report}",
        "\\usepackage[utf8]{inputenc}",
        "\\usepackage[T1]{fontenc}",
        "\\begin{document}",
        "\\part{Fondements}",
        "\\chapter{Analyse}",
        "\\section{Cadre}",
        "\\paragraph{Remarque}Texte du paragraphe.",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("pdflatex", out.texWithHeader, reportMain) > 2048);
  });

  it("exécute les hooks extensibles (slots toc T3.6 / pageFrame T3.7) sans grossir l'assembleur", () => {
    const cfg: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      toc: { enabled: true, style: "dotted" },
      pageFrame: { enabled: true, border: "classic" },
    };
    const roundTripped = parseThemeConfig(serializeThemeConfig(cfg));
    assert.deepEqual(roundTripped.toc, { enabled: true, style: "dotted" });
    assert.deepEqual(roundTripped.pageFrame, { enabled: true, border: "classic" });

    const tocHook: ThemeExtensionHook = {
      id: "toc",
      slot: "after-headings",
      emit(ctx, lines) {
        if (ctx.config.toc?.enabled) {
          ctx.packages.add("tocloft");
          lines.push("% --- Extension TOC (test) ---");
          lines.push("\\usepackage{tocloft}");
          lines.push("");
        }
      },
    };
    const pageFrameHook: ThemeExtensionHook = {
      id: "pageFrame",
      slot: "after-components",
      emit(ctx, lines) {
        if (ctx.config.pageFrame?.enabled) {
          ctx.packages.add("eso-pic");
          lines.push("% --- Extension PageFrame (test) ---");
          lines.push("\\usepackage{eso-pic}");
          lines.push("");
        }
      },
    };

    const out = transpileThemeToLatex(roundTripped, ".wathiqa/theme.json", {
      extensions: [tocHook, pageFrameHook],
    });
    assert.ok(out.texBody.includes("\\usepackage{tocloft}"));
    assert.ok(out.texBody.includes("\\usepackage{eso-pic}"));
    assert.ok(out.packagesUsed.includes("tocloft"));
    assert.ok(out.packagesUsed.includes("eso-pic"));
    assert.ok(verifyGeneratedLatex(out.texWithHeader).isUntouched);
  });

  it("gère secnumdepth/tocdepth (-1..5), le niveau subparagraph et la numérotation profonde", () => {
    // 1. Mode latex-default : émet uniquement les compteurs sans forcer titlesec
    const minimalDepthCfg: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      secnumdepth: 5,
      tocdepth: 4,
    };
    const roundTripDepth = parseThemeConfig(serializeThemeConfig(minimalDepthCfg));
    assert.equal(roundTripDepth.secnumdepth, 5);
    assert.equal(roundTripDepth.tocdepth, 4);

    const outMinimal = transpileThemeToLatex(roundTripDepth);
    assert.ok(outMinimal.texBody.includes("\\setcounter{secnumdepth}{5}"));
    assert.ok(outMinimal.texBody.includes("\\setcounter{tocdepth}{4}"));
    assert.ok(!outMinimal.texBody.includes("\\usepackage{titlesec}"));

    // 2. Bornage sécurisé des valeurs extrêmes (-99 -> -1, 99 -> 5)
    const clampedCfg = parseThemeConfig(
      JSON.stringify({
        ...minimalDepthCfg,
        secnumdepth: 99,
        tocdepth: -99,
      }),
    );
    assert.equal(clampedCfg.secnumdepth, 5);
    assert.equal(clampedCfg.tocdepth, -1);

    // 3. Niveau subparagraph en mode granulaire + compilation réelle pdflatex
    const deepReportCfg: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "report",
      secnumdepth: 5,
      tocdepth: 5,
      headingsGranular: {
        mode: "granular",
        levels: {
          paragraph: {
            ...defaultHeadingLevelStyle("paragraph"),
            numbering: "arabic",
            paragraphHeadingMode: "hang",
          },
          subparagraph: {
            ...defaultHeadingLevelStyle("subparagraph"),
            numbering: "arabic",
            paragraphHeadingMode: "hang",
          },
        },
      },
    };
    const deepParsed = parseThemeConfig(serializeThemeConfig(deepReportCfg));
    assert.equal(deepParsed.headingsGranular?.levels.subparagraph?.numbering, "arabic");
    const deepOut = transpileThemeToLatex(deepParsed);
    assert.ok(deepOut.texBody.includes("\\setcounter{secnumdepth}{5}"));
    assert.ok(deepOut.texBody.includes("\\setcounter{tocdepth}{5}"));
    assert.ok(deepOut.texBody.includes("\\titleformat{\\subparagraph}[hang]"));
    assert.ok(deepOut.texBody.includes("\\thesubparagraph"));

    const deepMain = ensureThemeInputInDocument(
      [
        "\\documentclass[11pt,a4paper]{report}",
        "\\usepackage[utf8]{inputenc}",
        "\\usepackage[T1]{fontenc}",
        "\\begin{document}",
        "\\tableofcontents",
        "\\part{Partie Un}",
        "\\chapter{Chapitre Un}",
        "\\section{Section Un}",
        "\\subsection{Sous-section Un}",
        "\\subsubsection{Sous-sous-section Un}",
        "\\paragraph{Paragraphe Un}Contenu du paragraphe.",
        "\\subparagraph{Sous-paragraphe Un}Contenu du sous-paragraphe.",
        "\\end{document}",
        "",
      ].join("\n"),
    );
    assert.ok(compileTempLatexProject("pdflatex", deepOut.texWithHeader, deepMain) > 2048);
  });

  it("génère le Golden File TOC TikZ (T3.6) et compile les 4 presets titletoc+TikZ en 2 passes pdflatex", () => {
    const goldenCfg: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      name: "TOC TikZ Moderne",
      documentKind: "report",
      secnumdepth: 4,
      tocdepth: 4,
      toc: {
        enabled: true,
        preset: "framed-tikz",
        title: "Sommaire",
        headerStyle: "banner",
        badgeShape: "circle",
        leaderStyle: "dots",
        framed: true,
      },
    };
    const parsedGolden = parseThemeConfig(serializeThemeConfig(goldenCfg));
    assert.equal(parsedGolden.toc?.preset, "framed-tikz");
    assert.equal(parsedGolden.toc?.badgeShape, "circle");
    assert.equal(parsedGolden.toc?.framed, true);

    const outGolden = transpileThemeToLatex(parsedGolden);
    const expectedGolden = readFileSync(
      resolve(GOLDEN_DIR, "theme-toc-tikz.golden.tex"),
      "utf8",
    );
    assert.equal(outGolden.texWithHeader, expectedGolden);
    assert.ok(verifyGeneratedLatex(outGolden.texWithHeader).isUntouched);
    assert.ok(outGolden.packagesUsed.includes("titletoc"));
    assert.ok(outGolden.packagesUsed.includes("tikz"));
    assert.ok(outGolden.packagesUsed.includes("tcolorbox"));

    // Compile en 2 passes pdflatex (pour peupler et rendre réellement le .toc)
    const presetsToCompile: Array<{
      preset: "classic" | "modern-badges" | "framed-tikz" | "academic-bilingual";
      kind: "article" | "report";
    }> = [
      { preset: "framed-tikz", kind: "report" },
      { preset: "modern-badges", kind: "article" },
      { preset: "academic-bilingual", kind: "article" },
    ];

    for (const { preset, kind } of presetsToCompile) {
      const cfg: WathiqaThemeConfig = {
        ...createThemePreset("academic"),
        documentKind: kind,
        secnumdepth: 4,
        tocdepth: 4,
        toc: { enabled: true, preset },
      };
      const out = transpileThemeToLatex(cfg);
      const bodyLines =
        kind === "report"
          ? [
              "\\tableofcontents",
              "\\part{Premiere Partie}",
              "\\chapter{Introduction Generale}",
              "\\section{Contexte}",
              "\\subsection{Objectifs}",
              "\\subsubsection{Details}",
              "\\paragraph{Note}Texte du paragraphe.",
            ]
          : [
              "\\tableofcontents",
              "\\section{Introduction}",
              "\\subsection{Methodologie}",
              "\\subsubsection{Hypotheses}",
              "\\paragraph{Remarque}Texte du paragraphe.",
            ];
      const mainTex = ensureThemeInputInDocument(
        [
          `\\documentclass[11pt,a4paper]{${kind}}`,
          "\\usepackage[utf8]{inputenc}",
          "\\usepackage[T1]{fontenc}",
          "\\begin{document}",
          ...bodyLines,
          "\\end{document}",
          "",
        ].join("\n"),
      );
      const workDir = mkdtempSync(join(tmpdir(), `wathiqa-toc-${preset}-`));
      try {
        writeFileSync(join(workDir, "wathiqa-theme.tex"), out.texWithHeader, "utf8");
        writeFileSync(join(workDir, "main.tex"), mainTex, "utf8");
        // 2 passes pdflatex pour générer puis composer réellement la TOC stylisée
        for (let pass = 0; pass < 2; pass++) {
          execFileSync(
            "pdflatex",
            ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
            { cwd: workDir, stdio: "pipe", timeout: 45_000 },
          );
        }
        const st = statSync(join(workDir, "main.pdf"));
        assert.ok(st.size > 2048, `PDF invalide pour TOC ${preset}`);
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });

  it("gère les badges TikZ de numéros de page (T3.6 pageBadgeShape) et compile en 2 passes sur pdflatex et lualatex", () => {
    const cfg: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "report",
      secnumdepth: 3,
      tocdepth: 3,
      toc: {
        enabled: true,
        preset: "modern-badges",
        title: "Sommaire",
        headerStyle: "banner",
        badgeShape: "rounded",
        pageBadgeShape: "pill",
        leaderStyle: "dots",
        framed: false,
      },
    };
    const parsed = parseThemeConfig(serializeThemeConfig(cfg));
    assert.equal(parsed.toc?.pageBadgeShape, "pill");
    const out = transpileThemeToLatex(parsed);
    assert.ok(out.texBody.includes("\\wathiqaTocPageBadge{\\thecontentspage}"));
    assert.ok(out.texBody.includes("\\wathiqaTocSubPageBadge{\\thecontentspage}"));
    assert.ok(out.packagesUsed.includes("titletoc"));
    assert.ok(out.packagesUsed.includes("tikz"));

    const engines: Array<"pdflatex" | "lualatex"> = ["pdflatex", "lualatex"];
    for (const engine of engines) {
      const mainTex = ensureThemeInputInDocument(
        [
          "\\documentclass[11pt,a4paper]{report}",
          ...(engine === "pdflatex"
            ? ["\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}"]
            : []),
          "\\begin{document}",
          "\\tableofcontents",
          "\\chapter{Introduction}",
          "\\section{Contexte}",
          "\\subsection{Objectifs}",
          "Texte de validation T3.6.",
          "\\end{document}",
          "",
        ].join("\n"),
      );
      const workDir = mkdtempSync(join(tmpdir(), `wathiqa-toc-pbadge-${engine}-`));
      try {
        writeFileSync(join(workDir, "wathiqa-theme.tex"), out.texWithHeader, "utf8");
        writeFileSync(join(workDir, "main.tex"), mainTex, "utf8");
        for (let pass = 0; pass < 2; pass++) {
          execFileSync(
            engine,
            ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
            { cwd: workDir, stdio: "pipe", timeout: 45_000 },
          );
        }
        const st = statSync(join(workDir, "main.pdf"));
        assert.ok(st.size > 2048, `PDF invalide pour TOC pageBadgeShape (${engine})`);
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });

  it("génère et compile (pdflatex + lualatex) cadres de page eso-pic, filigrane, badges fancyhdr et boîtes TikZ Théorèmes/Définitions/Exercices (T3.7)", () => {
    const cfg: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "article",
      pageFrame: {
        enabled: true,
        borderStyle: "double",
        marginMm: 12,
        lineWidthPt: 0.9,
        cornerRadiusMm: 2,
        watermarkText: "BROUILLON \\write18{bad}",
        watermarkOpacity: 0.08,
        watermarkAngle: 45,
        fancyBadgeStyle: "pill",
        tikzTheoremBoxes: true,
      },
    };
    const parsed = parseThemeConfig(serializeThemeConfig(cfg));
    assert.equal(parsed.pageFrame?.enabled, true);
    assert.equal(parsed.pageFrame?.borderStyle, "double");
    assert.equal(parsed.pageFrame?.fancyBadgeStyle, "pill");
    assert.equal(parsed.pageFrame?.tikzTheoremBoxes, true);
    assert.ok(!parsed.pageFrame?.watermarkText?.includes("\\"));

    const out = transpileThemeToLatex(parsed);
    assert.ok(out.packagesUsed.includes("eso-pic"));
    assert.ok(out.packagesUsed.includes("tikz"));
    assert.ok(out.packagesUsed.includes("tcolorbox"));
    assert.ok(out.texBody.includes("\\AddToShipoutPictureBG"));
    assert.ok(out.texBody.includes("\\wathiqaPageBadge{\\thepage}"));
    assert.ok(out.texBody.includes("\\newtcolorbox[auto counter]{wathiqaTheorem}"));
    assert.ok(out.texBody.includes("\\newtcolorbox[auto counter]{wathiqaDefinition}"));
    assert.ok(out.texBody.includes("\\newtcolorbox[auto counter]{wathiqaExercise}"));

    const engines: Array<"pdflatex" | "lualatex"> = ["pdflatex", "lualatex"];
    for (const engine of engines) {
      const mainTex = ensureThemeInputInDocument(
        [
          "\\documentclass[11pt,a4paper]{article}",
          ...(engine === "pdflatex"
            ? ["\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}"]
            : []),
          "\\begin{document}",
          "\\section{Validation T3.7}",
          "\\begin{wathiqaTheorem}",
          "Pour tout entier $n \\ge 1$, la somme vaut $n(n+1)/2$.",
          "\\end{wathiqaTheorem}",
          "\\begin{wathiqaDefinition}",
          "Un espace métrique est un couple $(E, d)$.",
          "\\end{wathiqaDefinition}",
          "\\begin{wathiqaExercise}",
          "Montrer que la suite $(u_n)$ converge.",
          "\\end{wathiqaExercise}",
          "\\end{document}",
          "",
        ].join("\n"),
      );
      const workDir = mkdtempSync(join(tmpdir(), `wathiqa-t37-${engine}-`));
      try {
        writeFileSync(join(workDir, "wathiqa-theme.tex"), out.texWithHeader, "utf8");
        writeFileSync(join(workDir, "main.tex"), mainTex, "utf8");
        for (let pass = 0; pass < 2; pass++) {
          execFileSync(
            engine,
            ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
            { cwd: workDir, stdio: "pipe", timeout: 45_000 },
          );
        }
        const st = statSync(join(workDir, "main.pdf"));
        assert.ok(st.size > 2048, `PDF invalide pour T3.7 (${engine})`);
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });

  it("sérialise, transpile et compile (pdflatex + lualatex) le Constructeur modulaire de décorations de titres (y compris titres étoilés *)", () => {
    const cfg: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "report",
      headingDecorations: {
        part: {
          enabled: true,
          numShape: "giant",
          boxStyle: "none",
          lineStyle: "double-rule",
          accentColor: "#1E3A8A",
          secondaryColor: "#B45309",
          prefixLabel: "Partie",
          align: "center",
          cornerRadiusMm: 0,
        },
        chapter: {
          enabled: true,
          numShape: "rounded",
          boxStyle: "gradient",
          lineStyle: "none",
          accentColor: "#1E3A8A",
          secondaryColor: "#0F766E",
          textColor: "#FFFFFF",
          numTextColor: "#FFFFFF",
          prefixLabel: "Chapitre",
          dropShadow: true,
          cornerRadiusMm: 3,
          align: "left",
        },
        section: {
          enabled: true,
          numShape: "ribbon",
          boxStyle: "tab",
          lineStyle: "accent-line",
          accentColor: "#1E3A8A",
          secondaryColor: "#2563EB",
          cornerRadiusMm: 2,
          align: "left",
        },
        subsection: {
          enabled: true,
          numShape: "hexagon",
          boxStyle: "framed",
          lineStyle: "none",
          accentColor: "#0F766E",
          secondaryColor: "#14B8A6",
          dropShadow: true,
          cornerRadiusMm: 2,
          align: "left",
        },
        subsubsection: {
          enabled: true,
          numShape: "circle",
          boxStyle: "none",
          lineStyle: "left-bar",
          accentColor: "#7C2D12",
          secondaryColor: "#D97706",
          align: "left",
        },
      },
    };

    // 1. Aller-retour JSON déterministe
    const jsonStr = serializeThemeConfig(cfg);
    const parsed = parseThemeConfig(jsonStr);
    assert.equal(parsed.headingDecorations?.chapter?.boxStyle, "gradient");
    assert.equal(parsed.headingDecorations?.chapter?.numShape, "rounded");
    assert.equal(parsed.headingDecorations?.section?.numShape, "ribbon");
    assert.equal(parsed.headingDecorations?.subsection?.numShape, "hexagon");
    assert.equal(parsed.headingDecorations?.part?.align, "center");

    // 2. Transpilation LaTeX & vérification des garde-fous
    const out = transpileThemeToLatex(parsed);
    assert.ok(out.texBody.includes("\\wathiqaDecoHeadingChapter"));
    assert.ok(out.texBody.includes("\\wathiqaDecoHeadingSection"));
    assert.ok(out.texBody.includes("\\wathiqaDecoHeadingSubsection"));
    assert.ok(out.texBody.includes("name=\\chapter,numberless"));
    assert.ok(out.texBody.includes("name=\\section,numberless"));
    assert.ok(out.texBody.includes("shapes.geometric"));
    assert.ok(out.texBody.includes("shapes.symbols"));
    assert.ok(out.texBody.includes("shadows"));
    assert.equal(out.texBody.includes("transparent"), false);
    assert.ok(verifyGeneratedLatex(out.texWithHeader).isUntouched);

    // 3. Passerelle hybride vers l'Atelier TikZ Pro
    for (const starter of HEADING_DECORATION_STARTERS) {
      const fig = headingDecorationToTikzFigure(
        "section",
        { ...starter.spec, enabled: true },
        cfg.palette,
      );
      assert.ok(fig.nodes.length >= 2);
      assert.ok(
        fig.nodes.some((n) => n.label.includes("{TITRE}")),
        `{TITRE} absent pour ${starter.id}`,
      );
      assert.ok(
        fig.nodes.some((n) => n.label.includes("{NUM}")),
        `{NUM} absent pour ${starter.id}`,
      );
    }

    // 4. Compilation réelle pdflatex & lualatex avec TOC + titres numérotés et étoilés (*)
    const mainTex = ensureThemeInputInDocument(
      [
        "\\documentclass[11pt,a4paper]{report}",
        "\\begin{document}",
        "\\tableofcontents",
        "\\part{Cadre Général}",
        "\\chapter*{Introduction Générale}",
        "Texte d'introduction sans numéro.",
        "\\chapter{Analyse et Méthodologie}",
        "\\section{Collecte des données}",
        "\\subsection{Échantillonnage}",
        "\\subsubsection{Critères retenus}",
        "\\section*{Remarque finale}",
        "Paragraphe de conclusion.",
        "\\end{document}",
        "",
      ].join("\n"),
    );

    const pdfSize = compileTempLatexProject("pdflatex", out.texWithHeader, mainTex);
    assert.ok(pdfSize > 4096, "PDF pdflatex trop petit");

    const luaSize = compileTempLatexProject("lualatex", out.texWithHeader, mainTex);
    assert.ok(luaSize > 4096, "PDF lualatex trop petit");
  });

  it("personnalise granulairement la TDM (En-tête + part..subparagraph + TikZ libre + copie titres + LOF/LOT) et compile en 2 passes pdflatex/lualatex", () => {
    // 1. Copie du style des titres vers la TDM (y compris protection contre texte blanc sur fond clair)
    const withHeadings: WathiqaThemeConfig = {
      ...createThemePreset("academic"),
      documentKind: "report",
      headingDecorations: {
        chapter: {
          enabled: true,
          numShape: "hexagon",
          boxStyle: "solid-banner",
          lineStyle: "none",
          accentColor: "#1E3A8A",
          secondaryColor: "#0F766E",
          textColor: "#FFFFFF",
          numTextColor: "#FFFFFF",
        },
        section: {
          enabled: true,
          numShape: "ribbon",
          boxStyle: "soft-band",
          lineStyle: "accent-line",
          accentColor: "#0F766E",
          secondaryColor: "#D97706",
          textColor: "#0F172A",
          numTextColor: "#FFFFFF",
        },
      },
    };
    const copiedToc = copyHeadingDecorationsToToc(withHeadings);
    assert.equal(copiedToc.enabled, true);
    assert.equal(copiedToc.headerDecoration?.enabled, true);
    assert.equal(copiedToc.headerDecoration?.boxStyle, "solid-banner");
    assert.equal(copiedToc.levels?.chapter?.badgeShape, "hexagon");
    // Le texte blanc de la bannière sombre doit basculer vers une couleur lisible dans la TDM
    assert.equal(copiedToc.levels?.chapter?.textColor, "#1E3A8A");
    assert.equal(copiedToc.levels?.section?.badgeShape, "ribbon");

    // 2. Passerelles Atelier TikZ pour En-tête ({TITRE}) et Niveaux ({NUM}, {TITRE}, {PAGE})
    for (const st of TOC_HEADER_STARTERS) {
      const fig = tocHeaderDecorationToTikzFigure(
        { ...st.spec, enabled: true },
        withHeadings.palette,
      );
      assert.ok(fig.nodes.some((n) => n.label.includes("{TITRE}")));
    }
    for (const st of TOC_LEVEL_STARTERS) {
      const fig = tocLevelDecorationToTikzFigure(
        "section",
        { ...defaultTocLevelDecoration("section", withHeadings.palette, "report"), ...st.spec, enabled: true },
        withHeadings.palette,
      );
      assert.ok(fig.nodes.some((n) => n.label.includes("{NUM}")));
      assert.ok(fig.nodes.some((n) => n.label.includes("{TITRE}")));
      assert.ok(fig.nodes.some((n) => n.label.includes("{PAGE}")));
    }

    // 3. Configuration complète combinant niveaux granulaires + dessin TikZ libre + LOF/LOT
    const customHdrFig = tocHeaderDecorationToTikzFigure(
      { ...defaultTocHeaderDecoration(withHeadings.palette), enabled: true, boxStyle: "gradient" },
      withHeadings.palette,
    );
    const customPartFig = tocLevelDecorationToTikzFigure(
      "part",
      {
        ...defaultTocLevelDecoration("part", withHeadings.palette, "report"),
        enabled: true,
        badgeShape: "pill",
        pageBadgeShape: "circle",
        leaderStyle: "dashed",
      },
      withHeadings.palette,
    );

    const cfg: WathiqaThemeConfig = {
      ...withHeadings,
      secnumdepth: 5,
      tocdepth: 5,
      toc: {
        ...copiedToc,
        title: "Sommaire Détaillé",
        customTikzHeader: customHdrFig,
        customTikzLevels: {
          part: customPartFig,
        },
        levels: {
          ...(copiedToc.levels ?? {}),
          subsection: {
            ...defaultTocLevelDecoration("subsection", withHeadings.palette, "report"),
            enabled: true,
            badgeShape: "circle",
            pageBadgeShape: "pill",
            leaderStyle: "dashed",
          },
          paragraph: {
            ...defaultTocLevelDecoration("paragraph", withHeadings.palette, "report"),
            enabled: true,
            badgeShape: "none",
            pageBadgeShape: "none",
            leaderStyle: "line",
            italic: true,
          },
          subparagraph: {
            ...defaultTocLevelDecoration("subparagraph", withHeadings.palette, "report"),
            enabled: true,
            badgeShape: "none",
            pageBadgeShape: "none",
            leaderStyle: "dots",
            italic: true,
          },
        },
        applyToListOfFigures: true,
        applyToListOfTables: true,
      },
    };

    const parsed = parseThemeConfig(serializeThemeConfig(cfg));
    assert.equal(parsed.toc?.applyToListOfFigures, true);
    assert.equal(parsed.toc?.applyToListOfTables, true);
    assert.equal(parsed.toc?.levels?.subsection?.leaderStyle, "dashed");
    assert.ok(parsed.toc?.customTikzHeader?.nodes.length);
    assert.ok(parsed.toc?.customTikzLevels?.part?.nodes.length);

    const out = transpileThemeToLatex(parsed);
    assert.ok(out.texBody.includes("\\wathiqaRenderTocTitle"));
    assert.ok(out.texBody.includes("\\wathiqaTikzTocPart"));
    assert.ok(out.texBody.includes("\\wathiqaTocChapterBadge"));
    assert.ok(out.texBody.includes("\\wathiqaTocSectionBadge"));
    assert.ok(out.texBody.includes("\\titlecontents{figure}"));
    assert.ok(out.texBody.includes("\\titlecontents{table}"));
    assert.ok(out.texBody.includes("\\renewcommand{\\listoffigures}"));
    assert.ok(out.texBody.includes("\\renewcommand{\\listoftables}"));
    assert.ok(verifyGeneratedLatex(out.texWithHeader).isUntouched);

    // 4. Compilation réelle 2 passes sur pdflatex et lualatex (TDM + LOF + LOT)
    const engines: Array<"pdflatex" | "lualatex"> = ["pdflatex", "lualatex"];
    for (const engine of engines) {
      const mainTex = ensureThemeInputInDocument(
        [
          "\\documentclass[11pt,a4paper]{report}",
          ...(engine === "pdflatex"
            ? ["\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}"]
            : []),
          "\\begin{document}",
          "\\tableofcontents",
          "\\listoffigures",
          "\\listoftables",
          "\\part{Cadre Général}",
          "\\chapter{Analyse}",
          "\\section{Méthodologie}",
          "\\subsection{Protocole}",
          "\\subsubsection{Variables}",
          "\\paragraph{Détail}Texte de paragraphe.",
          "\\subparagraph{Note}Texte de sous-paragraphe.",
          "\\begin{figure}[htbp]\\centering\\rule{3cm}{1cm}\\caption{Schéma de test}\\end{figure}",
          "\\begin{table}[htbp]\\centering\\begin{tabular}{ll}A & B\\\\\\end{tabular}\\caption{Tableau de test}\\end{table}",
          "\\end{document}",
          "",
        ].join("\n"),
      );
      const workDir = mkdtempSync(join(tmpdir(), `wathiqa-toc-adv-${engine}-`));
      try {
        writeFileSync(join(workDir, "wathiqa-theme.tex"), out.texWithHeader, "utf8");
        writeFileSync(join(workDir, "main.tex"), mainTex, "utf8");
        for (let pass = 0; pass < 2; pass++) {
          execFileSync(
            engine,
            ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
            { cwd: workDir, stdio: "pipe", timeout: 45_000 },
          );
        }
        const st = statSync(join(workDir, "main.pdf"));
        assert.ok(st.size > 4096, `PDF TDM avancée invalide (${engine})`);
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });
});
