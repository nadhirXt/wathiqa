import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createThemePreset,
  serializeThemeConfig,
  transpileThemeToLatex,
} from "../packages/transpilers/index.ts";
import {
  QUICK_PALETTES,
  buildFontOptionsList,
  buildHeadingDecorationDataAttrs,
  buildMathFontOptions,
  buildVisualThemeCssVars,
  canApplyThemeInWorkspace,
  canSaveThemeToDisk,
  detectDocumentKindFromSource,
  exportThemeAsSty,
  partitionFontCatalog,
  prepareDocumentForTheme,
  resolveThemeStudioInitialState,
  suggestInitialPresetForSource,
  transitionThemeGuardMode,
} from "./themeClient.ts";

describe("Client et machine à états Studio de Thèmes (T2.4 — S07 & S10)", () => {
  it("détecte la classe LaTeX réelle en ignorant les \\documentclass commentés", () => {
    assert.equal(
      detectDocumentKindFromSource(
        "% \\documentclass{beamer}\n\\documentclass[12pt,a4paper]{report}\n",
      ),
      "report",
    );
    assert.equal(
      detectDocumentKindFromSource("\\documentclass[aspectratio=169]{beamer}\n"),
      "beamer",
    );
    assert.equal(
      detectDocumentKindFromSource("\\documentclass{book}\n"),
      "book",
    );
    assert.equal(
      detectDocumentKindFromSource("\\documentclass{article}\n"),
      "article",
    );
    assert.equal(suggestInitialPresetForSource("\\documentclass{beamer}"), "beamer");
    assert.equal(suggestInitialPresetForSource("\\documentclass{report}"), "thesis");
    assert.equal(suggestInitialPresetForSource("\\documentclass{book}"), "book-academic");
    assert.equal(suggestInitialPresetForSource("\\documentclass{article}"), "latex-classic");
  });

  it("gère l'état initial : nouveau projet, thème intact et détection de conflit S10", () => {
    // 1. Nouveau projet sans fichier thème
    const fresh = resolveThemeStudioInitialState(null, "\\documentclass{report}\n");
    assert.equal(fresh.guardMode, "normal");
    assert.equal(fresh.config.profile, "thesis");
    assert.equal(fresh.config.documentKind, "report");
    assert.equal(fresh.protection.status, "missing");

    // 2. Projet existant avec wathiqa-theme.tex non modifié
    const preset = createThemePreset("academic");
    const signedTex = transpileThemeToLatex(preset).texWithHeader;
    const intact = resolveThemeStudioInitialState(
      {
        projectDir: "/tmp/proj",
        themeJsonPath: "/tmp/proj/.wathiqa/theme.json",
        themeTexPath: "/tmp/proj/wathiqa-theme.tex",
        themeJson: serializeThemeConfig(preset),
        themeTex: signedTex,
        isReadonlyCorpus: false,
      },
      "\\documentclass{article}\n",
    );
    assert.equal(intact.guardMode, "normal");
    assert.equal(intact.protection.status, "untouched");
    assert.equal(canSaveThemeToDisk(intact.guardMode, false, true), true);

    // 3. Modification manuelle d'un caractère -> dialogue explicite `conflict_prompt`
    const tamperedTex = signedTex.replace("FreeSerif", "DejaVu Serif");
    const conflict = resolveThemeStudioInitialState(
      {
        projectDir: "/tmp/proj",
        themeJsonPath: "/tmp/proj/.wathiqa/theme.json",
        themeTexPath: "/tmp/proj/wathiqa-theme.tex",
        themeJson: serializeThemeConfig(preset),
        themeTex: tamperedTex,
        isReadonlyCorpus: false,
      },
      "\\documentclass{article}\n",
    );
    assert.equal(conflict.guardMode, "conflict_prompt");
    assert.equal(conflict.protection.status, "modified_manually");
    assert.equal(canSaveThemeToDisk(conflict.guardMode, false, true), false);
  });

  it("impose la machine à états S10 et verrouille l'écriture si lecture seule ou version manuelle conservée", () => {
    const afterKeep = transitionThemeGuardMode("conflict_prompt", "keep_manual");
    assert.equal(afterKeep, "keep_manual_raw");
    assert.equal(canSaveThemeToDisk(afterKeep, false, true), false);

    const afterRevert = transitionThemeGuardMode("conflict_prompt", "revert_visual");
    assert.equal(afterRevert, "revert_authorized");
    assert.equal(canSaveThemeToDisk(afterRevert, false, true), true);
    assert.equal(canSaveThemeToDisk(afterRevert, true, true), false);
    assert.equal(canSaveThemeToDisk(afterRevert, false, false), false);
  });

  it("déduplique les polices système et expose 5 palettes rapides complètes", () => {
    const fonts = buildFontOptionsList(
      ["Amiri", "FreeSerif", "FreeSans", "FreeSerif"],
      "CustomFont",
    );
    assert.deepEqual(fonts, ["CustomFont", "Amiri", "FreeSerif", "FreeSans"]);
    assert.equal(QUICK_PALETTES.length, 5);
  });

  it("épingle Latin Modern Roman en n°1, filtre les polices académiques installées et prépare le .sty", () => {
    const partitioned = partitionFontCatalog(
      ["TeX Gyre Termes", "Roboto", "FreeSerif", "Amiri"],
      ["Amiri", "Noto Naskh Arabic"],
      "all",
    );
    assert.equal(partitioned.pinned[0]?.family, "Latin Modern Roman");
    assert.equal(partitioned.pinned[0]?.isLatexOriginal, true);
    assert.ok(partitioned.academic.some((f) => f.family === "TeX Gyre Termes"));
    assert.equal(
      partitioned.academic.some((f) => f.family === "EB Garamond"),
      false,
    );
    assert.ok(partitioned.system.some((f) => f.family === "Roboto"));

    const mathOpts = buildMathFontOptions(
      ["Latin Modern Math", "TeX Gyre Termes Math"],
      "TeX Gyre Termes",
    );
    assert.equal(mathOpts[0]?.value, "latex-default");
    assert.equal(mathOpts[1]?.value, "auto-match");
    assert.ok(mathOpts[1]?.label.includes("TeX Gyre Termes Math"));

    const sty = exportThemeAsSty(createThemePreset("latex-classic"), "mon-theme");
    assert.ok(sty.includes("\\ProvidesPackage{mon-theme}"));
    assert.ok(sty.includes("\\endinput"));
  });

  it("débloque l'application dans l'espace de travail sur brouillon et corpus tout en respectant S10", () => {
    assert.equal(canApplyThemeInWorkspace("normal"), true);
    assert.equal(canApplyThemeInWorkspace("revert_authorized"), true);
    assert.equal(canApplyThemeInWorkspace("conflict_prompt"), false);
    assert.equal(canApplyThemeInWorkspace("keep_manual_raw"), false);
  });

  it("prépare le document pour wathiqa-theme.tex sans Option clash geometry et en respectant CRLF et l'idempotence", () => {
    const lfWithGeometry = [
      "\\documentclass[12pt,a4paper]{article}",
      "\\usepackage{amsmath}",
      "\\usepackage[margin=2.5cm]{geometry}",
      "\\begin{document}",
      "Contenu \\usepackage{geometry} reste intact dans le corps.",
      "\\end{document}",
      "",
    ].join("\n");

    const preparedOnce = prepareDocumentForTheme(lfWithGeometry, {
      injectInput: true,
      documentKind: "article",
    });
    assert.ok(preparedOnce.includes("% [wathiqa-theme] \\usepackage[margin=2.5cm]{geometry}"));
    assert.ok(preparedOnce.includes("\\input{wathiqa-theme.tex}\n\n\\begin{document}"));
    assert.ok(preparedOnce.includes("Contenu \\usepackage{geometry} reste intact dans le corps."));
    assert.equal(
      prepareDocumentForTheme(preparedOnce, {
        injectInput: true,
        documentKind: "article",
      }),
      preparedOnce,
    );

    const untouched = prepareDocumentForTheme(lfWithGeometry, {
      injectInput: false,
      documentKind: "article",
    });
    assert.equal(untouched, lfWithGeometry);

    const crlfDoc =
      "\\documentclass{article}\r\n\\usepackage{geometry}\r\n\\begin{document}\r\nHi\r\n\\end{document}\r\n";
    const preparedCrlf = prepareDocumentForTheme(crlfDoc, {
      injectInput: true,
      documentKind: "article",
    });
    assert.ok(preparedCrlf.includes("% [wathiqa-theme] \\usepackage{geometry}\r\n"));
    assert.ok(preparedCrlf.includes("\\input{wathiqa-theme.tex}\r\n\r\n\\begin{document}"));

    // En mode Beamer, on n'altère pas geometry dans le préambule
    const beamerSrc = "\\documentclass{beamer}\n\\usepackage{geometry}\n\\begin{document}\nHi\n\\end{document}\n";
    const preparedBeamer = prepareDocumentForTheme(beamerSrc, {
      injectInput: true,
      documentKind: "beamer",
    });
    assert.ok(preparedBeamer.includes("\n\\usepackage{geometry}\n"));
    assert.ok(preparedBeamer.includes("\\input{wathiqa-theme.tex}"));
  });

  it("génère les variables CSS live pour le Mode Visuel (couleur, N&B, interligne et style des titres)", () => {
    assert.deepEqual(buildVisualThemeCssVars(null), {});

    const corp = createThemePreset("corporate");
    const corpVars = buildVisualThemeCssVars(corp);
    assert.equal(corpVars["--wq-doc-primary"], "#003A70");
    assert.equal(corpVars["--wq-doc-accent"], "#D49B15");
    assert.equal(corpVars["--wq-doc-line-height"], "1.95");
    assert.equal(corpVars["--wq-doc-h1-border"], "2px solid #D49B15");

    const bwVars = buildVisualThemeCssVars({
      ...corp,
      printMonochrome: true,
      headingStyle: "minimal",
      lineSpacing: "double",
    });
    assert.equal(bwVars["--wq-doc-primary"], "#111111");
    assert.equal(bwVars["--wq-doc-accent"], "#444444");
    assert.equal(bwVars["--wq-doc-line-height"], "2.25");
    assert.equal(bwVars["--wq-doc-h1-border"], "none");

    // Surcharges libres + aperçu police au survol + inline_preamble
    const customVars = buildVisualThemeCssVars(
      {
        ...createThemePreset("latex-classic"),
        colorOverrides: {
          pageBackground: "#FFFDF7",
          sectionHeading: "#7C2D12",
          subsectionHeading: "#0F52BA",
        },
        typography: {
          paragraphMode: "parskip",
          parSkipPt: 8,
        },
      },
      "TeX Gyre Pagella",
    );
    assert.equal(customVars["--wq-doc-page-bg"], "#FFFDF7");
    assert.equal(customVars["--wq-doc-h1-color"], "#7C2D12");
    assert.equal(customVars["--wq-doc-h2-color"], "#0F52BA");
    assert.ok(customVars["--wq-doc-font-main"]?.includes("TeX Gyre Pagella"));

    const inlineSrc = prepareDocumentForTheme(
      "\\documentclass{article}\n\\usepackage[margin=2cm]{geometry}\n\\begin{document}\nHi\n\\end{document}\n",
      {
        injectInput: true,
        documentKind: "article",
        injectionMode: "inline_preamble",
        texBody: "\\usepackage{xcolor}",
        customMarginsEnabled: false,
      },
    );
    assert.ok(inlineSrc.includes("% [wathiqa-theme:start]"));
    assert.ok(inlineSrc.includes("\\usepackage[margin=2cm]{geometry}"));
    const backToExternal = prepareDocumentForTheme(inlineSrc, {
      injectInput: true,
      documentKind: "article",
      injectionMode: "external_file",
    });
    assert.ok(backToExternal.includes("\\input{wathiqa-theme.tex}"));
    assert.equal(backToExternal.includes("% [wathiqa-theme:start]"), false);
  });

  it("génère les variables CSS et attributs data-hdeco-* pour le rendu live des décorations de titres", () => {
    assert.deepEqual(buildHeadingDecorationDataAttrs(null), {});

    const decoratedCfg = {
      ...createThemePreset("academic"),
      documentKind: "report" as const,
      headingDecorations: {
        chapter: {
          enabled: true,
          numShape: "rounded" as const,
          boxStyle: "gradient" as const,
          lineStyle: "none" as const,
          accentColor: "#1E3A8A",
          secondaryColor: "#0F766E",
          textColor: "#FFFFFF",
          prefixLabel: "Chapitre",
          dropShadow: true,
          cornerRadiusMm: 3,
          align: "left" as const,
        },
        section: {
          enabled: true,
          numShape: "hexagon" as const,
          boxStyle: "tab" as const,
          lineStyle: "accent-line" as const,
          accentColor: "#003A70",
          secondaryColor: "#D49B15",
          align: "left" as const,
        },
      },
    };

    const vars = buildVisualThemeCssVars(decoratedCfg);
    assert.ok(vars["--wq-hdeco-chapter-bg"]?.includes("linear-gradient"));
    assert.equal(vars["--wq-hdeco-chapter-fg"], "#FFFFFF");
    assert.equal(vars["--wq-hdeco-chapter-prefix"], '"Chapitre "');
    assert.ok(vars["--wq-hdeco-section-num-clip"]?.includes("polygon("));
    assert.equal(vars["--wq-hdeco-section-border-start"], "4px solid #003A70");

    const attrs = buildHeadingDecorationDataAttrs(decoratedCfg);
    assert.equal(attrs["data-hdeco-chapter"], "1");
    assert.equal(attrs["data-hdeco-chapter-num"], "rounded");
    assert.equal(attrs["data-hdeco-section"], "1");
    assert.equal(attrs["data-hdeco-section-num"], "hexagon");
    assert.equal(attrs["data-hdeco-section-line"], "accent-line");
    assert.equal(attrs["data-hdeco-subsection"], undefined);
  });
});
