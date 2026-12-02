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
  buildVisualThemeCssVars,
  canApplyThemeInWorkspace,
  canSaveThemeToDisk,
  detectDocumentKindFromSource,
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
    assert.equal(suggestInitialPresetForSource("\\documentclass{report}"), "corporate");
    assert.equal(suggestInitialPresetForSource("\\documentclass{article}"), "academic");
  });

  it("gère l'état initial : nouveau projet, thème intact et détection de conflit S10", () => {
    // 1. Nouveau projet sans fichier thème
    const fresh = resolveThemeStudioInitialState(null, "\\documentclass{report}\n");
    assert.equal(fresh.guardMode, "normal");
    assert.equal(fresh.config.profile, "corporate");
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

  it("déduplique les polices système et expose 4 palettes rapides complètes", () => {
    const fonts = buildFontOptionsList(
      ["Amiri", "FreeSerif", "FreeSans", "FreeSerif"],
      "CustomFont",
    );
    assert.deepEqual(fonts, ["CustomFont", "Amiri", "FreeSerif", "FreeSans"]);
    assert.equal(QUICK_PALETTES.length, 4);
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
  });
});
