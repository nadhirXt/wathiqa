import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createThemePreset } from "../../packages/transpilers/index.ts";
import { useCompilerStore } from "./useCompilerStore.ts";
import {
  createInitialTexDocument,
  useDocumentStore,
} from "./useDocumentStore.ts";
import { useThemeStore } from "./useThemeStore.ts";
import { useUiStore } from "./useUiStore.ts";

describe("Stores Zustand Wathiqa (R2)", () => {
  it("useDocumentStore met à jour dirty, fin de ligne et outline automatiquement", () => {
    const store = useDocumentStore.getState();
    const loaded = {
      ...createInitialTexDocument("memoire.tex", "\\section{Un}\nTexte"),
      path: "/tmp/memoire.tex",
    };
    store.setDoc(loaded);
    store.setSavedContent(loaded.content);
    assert.equal(useDocumentStore.getState().isDirty, false);
    assert.equal(useDocumentStore.getState().outline.headings.length, 1);

    store.setDoc((prev) => ({
      ...prev,
      content: "\\section{Un}\n\\subsection{Deux}\nModifié",
    }));
    assert.equal(useDocumentStore.getState().isDirty, true);
    assert.equal(useDocumentStore.getState().outline.headings.length, 2);

    const nextEnding = store.toggleLineEnding();
    assert.equal(nextEnding, "CRLF");
    assert.equal(useDocumentStore.getState().doc.lineEnding, "CRLF");
  });

  it("useThemeStore recalcule les variables CSS live lors d'un changement de thème ou de survol police", () => {
    const store = useThemeStore.getState();
    const academic = createThemePreset("academic");
    store.setActiveThemeConfig(academic);
    assert.ok(useThemeStore.getState().liveCssVars["--wq-doc-primary"]);

    store.setHoverPreviewFont("TeX Gyre Pagella");
    assert.ok(
      String(useThemeStore.getState().liveCssVars["--wq-doc-font-main"] ?? "").includes(
        "TeX Gyre Pagella",
      ),
    );
    store.resetTheme();
    assert.equal(useThemeStore.getState().activeThemeConfig, null);
  });

  it("useCompilerStore synchronise diagnostics et synctexPath depuis lastCompile", () => {
    const store = useCompilerStore.getState();
    store.setLastCompile({
      status: "error",
      engine: "lualatex",
      pdfPath: null,
      synctexPath: "/tmp/doc.synctex.gz",
      log: "! Undefined control sequence.",
      durationMs: 120,
      acceleration: "full",
      diagnostics: [
        {
          severity: "error",
          line: 10,
          title: "Commande inconnue",
          explanation: "Commande LaTeX inconnue.",
          rawSnippet: "\\foo",
          quickFix: null,
          missingPackage: null,
        },
      ],
    });
    assert.equal(useCompilerStore.getState().diagnostics.length, 1);
    assert.equal(useCompilerStore.getState().synctexPath, "/tmp/doc.synctex.gz");

    store.setPdfBytes(new Uint8Array([37, 80, 68, 70]));
    assert.equal(useCompilerStore.getState().pdfBytes?.byteLength, 4);
  });

  it("useUiStore gère langue FR/EN/AR, mode simple/pro et ouverture/fermeture des modales", () => {
    const store = useUiStore.getState();
    assert.equal(store.uiMode, "simple");
    assert.equal(store.showCodeWindow, false);
    assert.equal(store.showMathSymbols, false);
    store.setShowMathSymbols(true);
    assert.equal(useUiStore.getState().showMathSymbols, true);
    store.setShowMathSymbols(false);
    store.setUiMode("pro");
    assert.equal(useUiStore.getState().uiMode, "pro");
    store.setUiMode("simple");

    store.setUiLang("ar");
    assert.equal(useUiStore.getState().uiLang, "ar");
    store.setUiLang("fr");

    store.openTikzStudio({ headingLevel: "chapter" });
    assert.equal(useUiStore.getState().showTikzStudio, true);
    assert.equal(useUiStore.getState().tikzInitialHeadingLevel, "chapter");
    store.closeTikzStudio();
    assert.equal(useUiStore.getState().showTikzStudio, false);

    store.openDocumentStyleCard("headings");
    assert.equal(useUiStore.getState().sidebarTab, "theme");
    assert.equal(useUiStore.getState().themeCardFocus, "headings");
    assert.equal(useUiStore.getState().showWelcomeScreen, false);

    store.addRecentDocument("/tmp/a.tex", "a.tex");
    store.addRecentDocument("/tmp/b.tex", "b.tex");
    assert.equal(useUiStore.getState().recentDocuments[0]?.fileName, "b.tex");

    store.setShowCommandPalette(true);
    assert.equal(useUiStore.getState().showCommandPalette, true);
    store.setShowCommandPalette(false);
  });
});
