import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createThemePreset } from "../../packages/transpilers/index.ts";
import { getLiveDebounceMs } from "../compilerClient.ts";
import { stripWindowsVerbatimPrefix } from "../osProfile.ts";
import { normalizeFsPath } from "../editor/project/texRootResolver.ts";
import { useCompilerStore } from "./useCompilerStore.ts";
import {
  createInitialTexDocument,
  useDocumentStore,
} from "./useDocumentStore.ts";
import { useThemeStore } from "./useThemeStore.ts";
import {
  clampCodeSplitRatio,
  clampPageZoom,
  clampPdfDrawerWidth,
  clampSidebarWidth,
  clampUiScale,
  useUiStore,
} from "./useUiStore.ts";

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

    store.setLastCompile({
      jobId: 7,
      status: "partial",
      engine: "lualatex",
      engineSource: "auto_fontspec",
      mode: "live",
      acceleration: "single_pass",
      activeSectionTitle: null,
      durationMs: 420,
      pdfPath: "/tmp/doc.pdf",
      pdfSizeBytes: 2048,
      synctexPath: "/tmp/doc.synctex.gz",
      logPath: "/tmp/doc.log",
      exitCode: 1,
      logExcerpt: "Undefined control sequence",
      diagnostics: [],
    });
    assert.equal(useCompilerStore.getState().lastCompile?.status, "partial");
    assert.equal(useCompilerStore.getState().lastCompile?.pdfPath, "/tmp/doc.pdf");
    assert.equal(getLiveDebounceMs("pdflatex"), 450);
    assert.equal(getLiveDebounceMs("lualatex"), 850);
    assert.equal(getLiveDebounceMs("xelatex"), 850);
    assert.equal(
      stripWindowsVerbatimPrefix("\\\\?\\C:\\Users\\Nadhir\\doc.tex"),
      "C:\\Users\\Nadhir\\doc.tex",
    );
    assert.equal(
      normalizeFsPath("\\\\?\\C:\\Users\\Nadhir\\doc.tex"),
      "C:/Users/Nadhir/doc.tex",
    );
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

  it("useUiStore borne codeSplitRatio et gère workspaceView Pro/Simple (Lot P4)", () => {
    assert.equal(clampCodeSplitRatio(0.1), 0.25);
    assert.equal(clampCodeSplitRatio(0.9), 0.75);
    assert.equal(clampCodeSplitRatio(0.5), 0.5);
    assert.equal(clampCodeSplitRatio(Number.NaN), 0.5);

    const store = useUiStore.getState();
    store.setUiMode("pro");
    store.setWorkspaceView("code-split");
    assert.equal(useUiStore.getState().workspaceView, "code-split");

    store.setCodeSplitRatio(0.6);
    assert.equal(useUiStore.getState().codeSplitRatio, 0.6);

    store.setUiMode("simple");
    assert.equal(useUiStore.getState().workspaceView, "visual-word");

    // Reset clean defaults
    store.setCodeSplitRatio(0.5);
  });

  it("useUiStore borne uiScale, pageZoom, sidebarWidth, pdfDrawerWidth et useDocumentStore stocke ephemeralBibTex", () => {
    assert.equal(clampUiScale(0.5), 0.85);
    assert.equal(clampUiScale(2), 1.2);
    assert.equal(clampUiScale(1.05), 1.05);
    assert.equal(clampPageZoom(0.2), 0.75);
    assert.equal(clampPageZoom(3), 1.4);
    assert.equal(clampSidebarWidth(100), 210);
    assert.equal(clampSidebarWidth(600), 420);
    assert.equal(clampPdfDrawerWidth(150), 320);
    assert.equal(clampPdfDrawerWidth(1000), 760);

    const ui = useUiStore.getState();
    ui.resetPageZoom();
    ui.stepPageZoom(0.1);
    assert.equal(useUiStore.getState().pageZoom, 1.1);
    ui.resetPageZoom();
    assert.equal(useUiStore.getState().pageZoom, 1);

    ui.resetUiScale();
    ui.stepUiScale(-0.05);
    assert.equal(useUiStore.getState().uiScale, 0.95);
    ui.resetUiScale();
    assert.equal(useUiStore.getState().uiScale, 1);

    const docStore = useDocumentStore.getState();
    docStore.setEphemeralBibTex("@article{a,title={Test}}");
    assert.equal(useDocumentStore.getState().ephemeralBibTex, "@article{a,title={Test}}");
    docStore.setEphemeralBibTex(null);
    assert.equal(useDocumentStore.getState().ephemeralBibTex, null);
  });
});
