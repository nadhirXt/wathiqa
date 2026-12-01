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
  canSaveThemeToDisk,
  detectDocumentKindFromSource,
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
});
