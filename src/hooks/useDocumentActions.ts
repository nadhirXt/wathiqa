import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  type BibEntry,
  type BibStyleId,
  createThemePreset,
  ensureBibliographyInSource,
  ensureLatexPackages,
  importDocxToLatex,
  LATEX_ORIGINAL_MAIN_FONT,
  parseThemeConfig,
  serializeThemeConfig,
  type ThemeDocumentKind,
  type TikzHeadingLevel,
  type TikzNumberingDecorationConfig,
  transpileThemeToLatex,
  updateIncludegraphicsWidthAtLine,
  type VisualPageSpec,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import type { CodeMirrorHandle } from "../editor/CodeMirrorPane.tsx";
import {
  analyzeDocumentLanguages,
  type ArabicDigitsMode,
  type BilingualDocMode,
  syncBilingualPreamble,
} from "../editor/visual/latexBilingual.ts";
import {
  detectDocumentClassInfo,
  updateDocumentClassInSource,
  updatePreambleLineSpacingQuick,
  updatePreambleMarginsQuick,
  updatePreambleTitleMetadata,
} from "../editor/visual/latexDocumentActions.ts";
import type { DocumentLayoutUpdate } from "../editor/visual/WordRibbon.tsx";
import type { WordVisualEditorHandle } from "../editor/visual/WordVisualEditor.tsx";
import {
  isSupportedGraphicPath,
  isTauriRuntime,
  listDirectory,
  openTexDocument,
  parentDirectoryOf,
  saveTexDocument,
} from "../fsClient.ts";
import type { CreatedProDocumentPayload } from "../panels/NewDocumentWizardModal.tsx";
import type { AppliedThemePayload } from "../panels/ThemeStudioPanel.tsx";
import {
  buildQuickGlobalPresetConfig,
  type QuickGlobalPresetId,
} from "../panels/DocumentStyleCards.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import {
  createInitialTexDocument,
  DEFAULT_DOCUMENT_TEMPLATE,
  useDocumentStore,
} from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import {
  loadProjectShellEscape,
  saveProjectShellEscape,
  scanProjectCompletionAssets,
} from "../texEnvClient.ts";
import {
  listSystemFonts,
  loadProjectTheme,
  prepareDocumentForTheme,
  saveProjectTheme,
} from "../themeClient.ts";
import { saveProjectVisualPage } from "../visualPageClient.ts";
import type { CompilerLifecycleApi } from "./useCompilerLifecycle.ts";

export interface UseDocumentActionsParams {
  editorRef: MutableRefObject<CodeMirrorHandle | null>;
  visualEditorRef: MutableRefObject<WordVisualEditorHandle | null>;
  compiler: CompilerLifecycleApi;
}

export function useDocumentActions({
  editorRef,
  visualEditorRef,
  compiler,
}: UseDocumentActionsParams) {
  const activeDocPathRef = useRef<string>("");
  const docPath = useDocumentStore((s) => s.doc.path);
  const docContent = useDocumentStore((s) => s.doc.content);
  const isReadonlyCorpus = useDocumentStore((s) => s.doc.isReadonlyCorpus);
  const bilingualMode = useDocumentStore((s) => s.bilingualMode);
  const arabicDigits = useDocumentStore((s) => s.arabicDigits);
  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const fontsCatalog = useThemeStore((s) => s.fontsCatalog);

  activeDocPathRef.current = docPath;

  const refreshDir = useCallback(async (targetDir?: string) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const [resolved, list] = await listDirectory(targetDir);
      useDocumentStore.getState().setDirectoryListing(resolved, list);
    } catch (err) {
      useUiStore.getState().setErrorMsg(String(err));
    }
  }, []);

  useEffect(() => {
    void refreshDir();
  }, [refreshDir]);

  useEffect(() => {
    let active = true;
    void listSystemFonts().then((catalog) => {
      if (active) {
        useThemeStore.getState().setFontsCatalog(catalog);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshProjectAssets = useCallback(async (projectPath: string | null) => {
    if (!isTauriRuntime() || !projectPath) {
      useDocumentStore
        .getState()
        .setProjectAssets({ bibEntries: [], images: [], texFiles: [] });
      return;
    }
    try {
      const assets = await scanProjectCompletionAssets(projectPath);
      if (activeDocPathRef.current === projectPath) {
        useDocumentStore.getState().setProjectAssets(assets);
      }
    } catch {
      // Scan optionnel non bloquant
    }
  }, []);

  useEffect(() => {
    void refreshProjectAssets(docPath || null);
  }, [docPath, refreshProjectAssets]);

  const handleOpenFile = useCallback(
    async (filePath: string) => {
      const ui = useUiStore.getState();
      ui.setErrorMsg(null);
      try {
        const loaded = await openTexDocument(filePath);
        const loadedLang = analyzeDocumentLanguages(loaded.content);
        compiler.skipNextLiveDebounceRef.current = true;
        activeDocPathRef.current = loaded.path;

        const themeStore = useThemeStore.getState();
        themeStore.setEphemeralTheme(null);
        themeStore.setActiveThemeConfig(null);

        const docStore = useDocumentStore.getState();
        docStore.setBilingualMode("auto");
        docStore.setArabicDigits(loadedLang.managedDigits ?? "western");
        useCompilerStore
          .getState()
          .setAllowShellEscape(
            loaded.isReadonlyCorpus ? false : loadProjectShellEscape(loaded.path),
          );
        docStore.setDoc(loaded);
        docStore.setSavedContent(loaded.content);
        docStore.bumpDocSession();
        compiler.resetCompileSnapshots();
        ui.setShowSaveAs(false);
        ui.setShowWelcomeScreen(false);
        if (loaded.path) {
          ui.addRecentDocument(loaded.path, loaded.fileName);
        }
        ui.setStatusMsg(
          loaded.isReadonlyCorpus
            ? `Ouvert en lecture seule (corpus protégé) : ${loaded.fileName}`
            : `Ouvert : ${loaded.fileName} (${loaded.lineEnding})`,
        );

        if (isTauriRuntime() && loaded.path) {
          void loadProjectTheme(loaded.path)
            .then((projTheme) => {
              if (
                activeDocPathRef.current === loaded.path &&
                projTheme?.themeJson &&
                projTheme.themeJson.trim().length > 0
              ) {
                try {
                  const parsedTheme = parseThemeConfig(projTheme.themeJson);
                  useThemeStore.getState().setActiveThemeConfig(parsedTheme);
                  if (parsedTheme.languages.arabicDigits) {
                    useDocumentStore
                      .getState()
                      .setArabicDigits(parsedTheme.languages.arabicDigits);
                  }
                  if (parsedTheme.languages.autoScriptDetect === false) {
                    useDocumentStore
                      .getState()
                      .setBilingualMode(parsedTheme.languages.main);
                  }
                } catch {
                  // Thème JSON invalide ignoré pour l'aperçu CSS initial
                }
              }
            })
            .catch(() => {
              // Aucun thème projet enregistré
            });
        }
      } catch (err) {
        useUiStore.getState().setErrorMsg(String(err));
      }
    },
    [compiler],
  );

  // Glisser-déposer natif Tauri 2 d'images (.png/.jpg/.pdf/.eps) ou de fichiers .tex
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | null = null;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const ui = useUiStore.getState();
        if (event.payload.type === "enter") {
          ui.setIsDraggingFiles(true);
        } else if (event.payload.type === "leave") {
          ui.setIsDraggingFiles(false);
        } else if (event.payload.type === "drop") {
          ui.setIsDraggingFiles(false);
          const paths = event.payload.paths;
          const texFile = paths.find((p) => /\.tex$/i.test(p));
          if (texFile) {
            void handleOpenFile(texFile);
            return;
          }
          const graphicPaths = paths.filter(isSupportedGraphicPath);
          if (graphicPaths.length > 0) {
            useDocumentStore.getState().setDroppedImages(graphicPaths);
            ui.setShowImageTool(true);
            ui.setStatusMsg(
              graphicPaths.length >= 2
                ? `${graphicPaths.length} images déposées — mode Côte à côte prêt.`
                : `Image déposée : ${graphicPaths[0]!.split("/").pop()}`,
            );
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [handleOpenFile]);

  const handleSaveToPath = useCallback(
    async (targetPath: string) => {
      const ui = useUiStore.getState();
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const compilerStore = useCompilerStore.getState();
      const doc = docStore.doc;
      ui.setErrorMsg(null);
      try {
        const res = await saveTexDocument({
          path: targetPath,
          content: doc.content,
          lineEnding: doc.lineEnding,
          hasBom: doc.hasBom,
        });
        const fileName =
          res.path.replace(/\\/g, "/").split("/").pop() ?? doc.fileName;
        let persistedEphemeral = false;
        if (isTauriRuntime()) {
          for (const spec of Object.values(docStore.ephemeralVisualSpecs)) {
            try {
              await saveProjectVisualPage({
                projectTexPath: res.path,
                spec,
                forceOverwriteManual: false,
              });
              persistedEphemeral = true;
            } catch {
              // Ignore if manually modified
            }
          }
          docStore.clearEphemeralVisualSpecs();
        }
        let themeNotice: string | null = null;
        const ephemeralTheme = themeStore.ephemeralTheme;
        if (ephemeralTheme && isTauriRuntime()) {
          try {
            await saveProjectTheme({
              projectTexPath: res.path,
              themeJson: ephemeralTheme.themeJson,
              themeTex: ephemeralTheme.themeTex,
              forceOverwrite: false,
            });
            persistedEphemeral = true;
            themeStore.setEphemeralTheme(null);
          } catch (themeErr) {
            themeNotice = String(themeErr);
          }
        }
        docStore.setDoc((prev) => ({
          ...prev,
          path: res.path,
          fileName,
          sha256: res.sha256,
          isReadonlyCorpus: false,
          ...(persistedEphemeral
            ? {
                hasWathiqaDir: true,
                wathiqaDir: `${parentDirectoryOf(res.path)}/.wathiqa`,
              }
            : {}),
        }));
        docStore.setSavedContent(doc.content);
        ui.setShowSaveAs(false);
        ui.setShowWelcomeScreen(false);
        ui.addRecentDocument(res.path, fileName);
        saveProjectShellEscape(res.path, compilerStore.allowShellEscape);
        ui.setStatusMsg(
          themeNotice
            ? `Enregistré (${res.bytesWritten} octets) — thème non écrit : ${themeNotice}`
            : persistedEphemeral
              ? `Enregistré avec wathiqa-theme.tex (${res.bytesWritten} octets · ${res.lineEnding}) — compilation complète…`
              : `Enregistré (${res.bytesWritten} octets · ${res.lineEnding}) — compilation complète…`,
        );
        await refreshDir(parentDirectoryOf(res.path));
        await refreshProjectAssets(res.path);
        await compiler.runCompilation("full", {
          path: res.path,
          content: doc.content,
          ephemeralThemeTex: persistedEphemeral
            ? null
            : (ephemeralTheme?.themeTex ?? null),
        });
      } catch (err) {
        useUiStore.getState().setErrorMsg(String(err));
      }
    },
    [compiler, refreshDir, refreshProjectAssets],
  );

  const handleSave = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const { doc, currentDir } = docStore;
    if (!doc.path || doc.isReadonlyCorpus) {
      const baseDir = currentDir || "/tmp";
      docStore.setSaveAsPath(`${baseDir}/${doc.fileName}`);
      useUiStore.getState().setShowSaveAs(true);
      return;
    }
    await handleSaveToPath(doc.path);
  }, [handleSaveToPath]);

  const handleEnsurePackages = useCallback((packages: readonly string[]) => {
    if (packages.length === 0) return;
    useDocumentStore.getState().setDoc((prev) => {
      const next = ensureLatexPackages(prev.content, packages);
      return next === prev.content ? prev : { ...prev, content: next };
    });
  }, []);

  const insertLatexBlock = useCallback(
    (latexBlock: string) => {
      if (useUiStore.getState().workspaceView === "code-split") {
        editorRef.current?.insertBlockAtCursor(latexBlock.trimEnd());
      } else {
        visualEditorRef.current?.insertLatexBlockAtCursor(latexBlock.trimEnd());
      }
    },
    [editorRef, visualEditorRef],
  );

  const handleInsertFigureFromTool = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      useUiStore.getState().setShowImageTool(false);
      insertLatexBlock(latexBlock);
      window.setTimeout(() => {
        handleEnsurePackages(requiredPackages);
        useUiStore
          .getState()
          .setStatusMsg("Figure LaTeX insérée — compilation de l'aperçu…");
        const p = useDocumentStore.getState().doc.path;
        if (p) {
          void refreshDir(parentDirectoryOf(p));
          void refreshProjectAssets(p);
        }
      }, 15);
    },
    [handleEnsurePackages, insertLatexBlock, refreshDir, refreshProjectAssets],
  );

  const handleInsertTableFromEditor = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      useUiStore.getState().setShowTableEditor(false);
      insertLatexBlock(latexBlock);
      window.setTimeout(() => {
        handleEnsurePackages(requiredPackages);
        useUiStore
          .getState()
          .setStatusMsg(
            "Tableau LaTeX (booktabs) inséré — compilation de l'aperçu…",
          );
      }, 15);
    },
    [handleEnsurePackages, insertLatexBlock],
  );

  const handleInsertLocalComponent = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      insertLatexBlock(latexBlock);
      window.setTimeout(() => {
        handleEnsurePackages(requiredPackages);
        useUiStore
          .getState()
          .setStatusMsg(
            "Composant personnalisé inséré — compilation de l'aperçu…",
          );
      }, 15);
    },
    [handleEnsurePackages, insertLatexBlock],
  );

  const handleResizeFigureOnPdf = useCallback(
    (includeLine: number, newFraction: number) => {
      const docStore = useDocumentStore.getState();
      const updated = updateIncludegraphicsWidthAtLine(
        docStore.doc.content,
        includeLine,
        newFraction,
      );
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.setDoc((prev) => ({ ...prev, content: updated }));
      compiler.jumpToSourceLine(includeLine, true);
      useUiStore
        .getState()
        .setStatusMsg(
          `Figure calibrée à ${Math.round(newFraction * 100)} % de \\textwidth — recompilation…`,
        );
      void compiler.runCompilation("live", {
        path: docStore.doc.path,
        content: updated,
      });
    },
    [compiler],
  );

  const resolveThemeBaseConfig = useCallback((): WathiqaThemeConfig => {
    const doc = useDocumentStore.getState().doc;
    const currentTheme = useThemeStore.getState().activeThemeConfig;
    const docClass = detectDocumentClassInfo(doc.content).docClass;
    const docKind: ThemeDocumentKind =
      docClass === "report" || docClass === "book" || docClass === "beamer"
        ? docClass
        : "article";
    const baseConfig =
      currentTheme ??
      createThemePreset(
        docKind === "report"
          ? "thesis"
          : docKind === "book"
            ? "book-academic"
            : docKind === "beamer"
              ? "beamer"
              : "latex-classic",
      );
    return {
      ...baseConfig,
      documentKind: docKind,
    };
  }, []);

  const persistBilingualThemeConfig = useCallback(
    async (nextConfig: WathiqaThemeConfig): Promise<string | null> => {
      const doc = useDocumentStore.getState().doc;
      const themeStore = useThemeStore.getState();
      const transpiled = transpileThemeToLatex(nextConfig);
      const themeJson = serializeThemeConfig(nextConfig);
      themeStore.setActiveThemeConfig(nextConfig);
      if (doc.path && !doc.isReadonlyCorpus && isTauriRuntime()) {
        try {
          await saveProjectTheme({
            projectTexPath: doc.path,
            themeJson,
            themeTex: transpiled.texWithHeader,
            forceOverwrite: false,
          });
          themeStore.setEphemeralTheme(null);
          return null;
        } catch {
          // Bascule éphémère ci-dessous
        }
      }
      themeStore.setEphemeralTheme({
        config: nextConfig,
        themeJson,
        themeTex: transpiled.texWithHeader,
      });
      return transpiled.texWithHeader;
    },
    [],
  );

  const handleAppliedTheme = useCallback(
    (payload: AppliedThemePayload) => {
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      const contentStats = analyzeDocumentLanguages(payload.nextDocContent);
      const activeArabicFont =
        themeStore.activeThemeConfig?.fonts.arabic ||
        contentStats.managedArabicFont ||
        themeStore.fontsCatalog?.arabicFonts[0] ||
        "Amiri";

      let finalConfig = payload.config;
      let finalThemeTex = payload.themeTex;
      let finalThemeJson = payload.themeJson;

      if (
        contentStats.hasArabic &&
        (finalConfig.languages.autoScriptDetect !== true ||
          (finalConfig.languages.main !== "arabic" &&
            !finalConfig.languages.secondary.includes("arabic")))
      ) {
        finalConfig = {
          ...finalConfig,
          fonts: {
            ...finalConfig.fonts,
            arabic: finalConfig.fonts.arabic || activeArabicFont,
          },
          languages: {
            ...finalConfig.languages,
            secondary:
              finalConfig.languages.main === "arabic"
                ? finalConfig.languages.secondary
                : Array.from(
                    new Set([
                      ...finalConfig.languages.secondary,
                      "arabic" as const,
                    ]),
                  ),
            autoScriptDetect: true,
            arabicDigits: docStore.arabicDigits,
          },
        };
        const tr = transpileThemeToLatex(finalConfig);
        finalThemeTex = tr.texWithHeader;
        finalThemeJson = serializeThemeConfig(finalConfig);
        if (
          payload.persistedToDisk &&
          doc.path &&
          !doc.isReadonlyCorpus &&
          isTauriRuntime()
        ) {
          void saveProjectTheme({
            projectTexPath: doc.path,
            themeJson: finalThemeJson,
            themeTex: finalThemeTex,
            forceOverwrite: false,
          }).catch(() => {});
        }
      }

      const isInlineTheme = finalConfig.injectionMode === "inline_preamble";
      const nextEph =
        isInlineTheme || payload.persistedToDisk ? null : finalThemeTex;
      const prevEph = themeStore.ephemeralTheme?.themeTex ?? null;
      if (payload.nextDocContent !== doc.content || nextEph !== prevEph) {
        compiler.skipNextLiveDebounceRef.current = true;
      }
      themeStore.setActiveThemeConfig(finalConfig);
      if (isInlineTheme || payload.persistedToDisk) {
        themeStore.setEphemeralTheme(null);
      } else {
        themeStore.setEphemeralTheme({
          config: finalConfig,
          themeJson: finalThemeJson,
          themeTex: finalThemeTex,
        });
      }
      docStore.setDoc((prev) => ({
        ...prev,
        content: payload.nextDocContent,
        ...(payload.persistedToDisk
          ? {
              hasWathiqaDir: true,
              wathiqaDir: prev.path
                ? `${parentDirectoryOf(prev.path)}/.wathiqa`
                : prev.wathiqaDir,
            }
          : {}),
      }));
      useUiStore.getState().setStatusMsg(payload.summaryMsg);
      if (payload.persistedToDisk && doc.path) {
        void refreshDir(parentDirectoryOf(doc.path));
      }
      void compiler.runCompilation("full", {
        path: doc.path,
        content: payload.nextDocContent,
        ephemeralThemeTex: nextEph,
      });
    },
    [compiler, refreshDir],
  );

  const handleChangeDocumentFont = useCallback(
    async (fontName: string) => {
      const cleanFont = fontName.trim();
      if (!cleanFont) return;

      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      const baseConfig = resolveThemeBaseConfig();
      const stats = analyzeDocumentLanguages(doc.content);
      const activeArabicFont =
        themeStore.activeThemeConfig?.fonts.arabic ||
        stats.managedArabicFont ||
        themeStore.fontsCatalog?.arabicFonts[0] ||
        "Amiri";

      const nextSecondary =
        stats.hasArabic && baseConfig.languages.main !== "arabic"
          ? Array.from(
              new Set([...baseConfig.languages.secondary, "arabic" as const]),
            )
          : baseConfig.languages.secondary;

      const nextConfig: WathiqaThemeConfig = {
        ...baseConfig,
        fonts: {
          ...baseConfig.fonts,
          main: cleanFont,
          ...(stats.hasArabic
            ? { arabic: baseConfig.fonts.arabic || activeArabicFont }
            : {}),
        },
        ...(stats.hasArabic
          ? {
              languages: {
                ...baseConfig.languages,
                secondary: nextSecondary,
                autoScriptDetect: true,
                arabicDigits: docStore.arabicDigits,
              },
            }
          : {}),
      };

      const transpiled = transpileThemeToLatex(nextConfig);
      const themeJson = serializeThemeConfig(nextConfig);
      themeStore.setActiveThemeConfig(nextConfig);

      const isInlineMode = nextConfig.injectionMode === "inline_preamble";
      const canPersistDisk = Boolean(
        !isInlineMode && doc.path && !doc.isReadonlyCorpus && isTauriRuntime(),
      );
      let persistedOk = false;
      if (canPersistDisk) {
        try {
          await saveProjectTheme({
            projectTexPath: doc.path,
            themeJson,
            themeTex: transpiled.texWithHeader,
            forceOverwrite: false,
          });
          persistedOk = true;
          themeStore.setEphemeralTheme(null);
        } catch {
          persistedOk = false;
        }
      }

      if (isInlineMode) {
        themeStore.setEphemeralTheme(null);
      } else if (!persistedOk) {
        themeStore.setEphemeralTheme({
          config: nextConfig,
          themeJson,
          themeTex: transpiled.texWithHeader,
        });
      }

      const nextContent = prepareDocumentForTheme(doc.content, {
        injectInput: true,
        documentKind: nextConfig.documentKind,
        injectionMode: nextConfig.injectionMode,
        texBody: transpiled.texBody,
        customMarginsEnabled: nextConfig.customMarginsEnabled,
      });
      if (nextContent !== doc.content) {
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      useUiStore
        .getState()
        .setStatusMsg(`Police principale appliquée : ${cleanFont}`);
      void compiler.runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex:
          isInlineMode || persistedOk ? null : transpiled.texWithHeader,
      });
    },
    [compiler, resolveThemeBaseConfig],
  );

  const handleChangeDocumentLayout = useCallback(
    async (patch: DocumentLayoutUpdate) => {
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      let nextContent = doc.content;

      if (
        patch.docClass !== undefined ||
        patch.fontSizePt !== undefined ||
        patch.paperSize !== undefined ||
        patch.twocolumn !== undefined ||
        patch.convertChaptersToSections
      ) {
        nextContent = updateDocumentClassInSource(nextContent, {
          docClass: patch.docClass,
          fontSizePt: patch.fontSizePt,
          paperSize: patch.paperSize,
          twocolumn: patch.twocolumn,
          convertChaptersToSections: patch.convertChaptersToSections,
        });
      }

      const usesThemeInput = /\\input\s*\{\s*wathiqa-theme\.tex\s*\}/.test(
        nextContent,
      );
      if (patch.marginsCm !== undefined && !usesThemeInput) {
        nextContent = updatePreambleMarginsQuick(nextContent, patch.marginsCm);
      }
      if (patch.lineSpacing !== undefined && !usesThemeInput) {
        nextContent = updatePreambleLineSpacingQuick(
          nextContent,
          patch.lineSpacing,
        );
      }

      let nextEphTex: string | null = themeStore.ephemeralTheme?.themeTex ?? null;
      const curTheme = themeStore.activeThemeConfig;
      if (curTheme) {
        const docKind: ThemeDocumentKind =
          patch.docClass === "report" ||
          patch.docClass === "book" ||
          patch.docClass === "beamer" ||
          patch.docClass === "article"
            ? patch.docClass
            : curTheme.documentKind;
        const nextTheme: WathiqaThemeConfig = {
          ...curTheme,
          documentKind: docKind,
          ...(patch.paperSize ? { paper: patch.paperSize } : {}),
          ...(patch.lineSpacing ? { lineSpacing: patch.lineSpacing } : {}),
          ...(patch.marginsCm !== undefined
            ? {
                marginsCm: {
                  ...curTheme.marginsCm,
                  top: patch.marginsCm,
                  bottom: patch.marginsCm,
                  left: patch.marginsCm,
                  right: patch.marginsCm,
                },
              }
            : {}),
        };
        themeStore.setActiveThemeConfig(nextTheme);
        if (
          patch.docClass ||
          patch.paperSize ||
          patch.lineSpacing ||
          patch.marginsCm !== undefined
        ) {
          const tr = transpileThemeToLatex(nextTheme);
          const jsonStr = serializeThemeConfig(nextTheme);
          if (doc.path && !doc.isReadonlyCorpus && isTauriRuntime()) {
            try {
              await saveProjectTheme({
                projectTexPath: doc.path,
                themeJson: jsonStr,
                themeTex: tr.texWithHeader,
                forceOverwrite: false,
              });
              nextEphTex = null;
            } catch {
              themeStore.setEphemeralTheme({
                config: nextTheme,
                themeJson: jsonStr,
                themeTex: tr.texWithHeader,
              });
              nextEphTex = tr.texWithHeader;
            }
          } else {
            themeStore.setEphemeralTheme({
              config: nextTheme,
              themeJson: jsonStr,
              themeTex: tr.texWithHeader,
            });
            nextEphTex = tr.texWithHeader;
          }
        }
      }

      if (nextContent !== doc.content) {
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.setDoc((prev) => ({ ...prev, content: nextContent }));
      }

      useUiStore
        .getState()
        .setStatusMsg(
          patch.docClass
            ? `Classe : \\documentclass{${patch.docClass}}`
            : "Mise en page mise à jour.",
        );
      void compiler.runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: nextEphTex,
      });
    },
    [compiler],
  );

  // Synchronisation bilingue automatique FR/EN/AR
  useEffect(() => {
    if (isReadonlyCorpus) return;
    const stats = analyzeDocumentLanguages(docContent);
    const activeDocFont =
      activeThemeConfig?.fonts.main || LATEX_ORIGINAL_MAIN_FONT;
    const activeArabicFont =
      activeThemeConfig?.fonts.arabic ||
      stats.managedArabicFont ||
      fontsCatalog?.arabicFonts[0] ||
      "Amiri";

    if (
      !stats.usesThemeInput &&
      (!stats.hasCustomLangSetup ||
        stats.hasManagedBlock ||
        stats.hasManualBabelWithoutArabic) &&
      (stats.hasArabic || stats.hasManagedBlock || bilingualMode === "arabic")
    ) {
      const synced = syncBilingualPreamble(docContent, {
        mode: bilingualMode,
        arabicFont: activeArabicFont,
        latinFont: activeDocFont,
        digits: arabicDigits,
      });
      if (synced !== docContent) {
        useDocumentStore
          .getState()
          .setDoc((prev) =>
            prev.content === docContent ? { ...prev, content: synced } : prev,
          );
      }
      return;
    }

    if (stats.usesThemeInput && activeThemeConfig && stats.hasArabic) {
      const targetMain =
        bilingualMode === "auto" ? stats.dominantLang : bilingualMode;
      const curLang = activeThemeConfig.languages;
      const hasArabicInTheme =
        curLang.main === "arabic" || curLang.secondary.includes("arabic");
      const targetSecondary =
        targetMain === "arabic"
          ? Array.from(
              new Set([
                ...curLang.secondary.filter((l) => l !== "arabic"),
                stats.latinChars > 0 && stats.dominantLang === "english"
                  ? ("english" as const)
                  : ("french" as const),
              ]),
            )
          : Array.from(
              new Set([
                ...curLang.secondary.filter((l) => l !== targetMain),
                "arabic" as const,
              ]),
            );

      const alreadySynced =
        curLang.autoScriptDetect === true &&
        hasArabicInTheme &&
        curLang.main === targetMain &&
        (curLang.arabicDigits ?? "western") === arabicDigits &&
        targetSecondary.length === curLang.secondary.length &&
        targetSecondary.every((l) => curLang.secondary.includes(l));

      if (!alreadySynced) {
        void persistBilingualThemeConfig({
          ...activeThemeConfig,
          languages: {
            main: targetMain,
            secondary: targetSecondary,
            autoScriptDetect: true,
            arabicDigits,
          },
        });
      }
    }
  }, [
    activeThemeConfig,
    arabicDigits,
    bilingualMode,
    docContent,
    fontsCatalog?.arabicFonts,
    isReadonlyCorpus,
    persistBilingualThemeConfig,
  ]);

  const handleChangeArabicFont = useCallback(
    async (fontName: string) => {
      const cleanFont = fontName.trim();
      if (!cleanFont) return;

      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      const stats = analyzeDocumentLanguages(doc.content);

      if (themeStore.activeThemeConfig || stats.usesThemeInput) {
        const baseConfig = resolveThemeBaseConfig();
        const nextSecondary =
          baseConfig.languages.main === "arabic"
            ? baseConfig.languages.secondary
            : Array.from(
                new Set([...baseConfig.languages.secondary, "arabic" as const]),
              );
        const nextEph = await persistBilingualThemeConfig({
          ...baseConfig,
          fonts: { ...baseConfig.fonts, arabic: cleanFont },
          languages: {
            ...baseConfig.languages,
            secondary: nextSecondary,
            autoScriptDetect: true,
            arabicDigits: docStore.arabicDigits,
          },
        });
        useUiStore
          .getState()
          .setStatusMsg(`Police arabe appliquée : ${cleanFont}`);
        void compiler.runCompilation("live", {
          path: doc.path,
          content: doc.content,
          ephemeralThemeTex: nextEph,
        });
        return;
      }

      const activeDocFont = LATEX_ORIGINAL_MAIN_FONT;
      const nextContent = doc.isReadonlyCorpus
        ? doc.content
        : syncBilingualPreamble(doc.content, {
            mode: docStore.bilingualMode,
            arabicFont: cleanFont,
            latinFont: activeDocFont,
            digits: docStore.arabicDigits,
            forceInject: true,
          });
      if (nextContent !== doc.content) {
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      useUiStore
        .getState()
        .setStatusMsg(`Police arabe appliquée : ${cleanFont}`);
      void compiler.runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: themeStore.ephemeralTheme?.themeTex ?? null,
      });
    },
    [compiler, persistBilingualThemeConfig, resolveThemeBaseConfig],
  );

  const handleChangeBilingualSettings = useCallback(
    async (patch: { mode?: BilingualDocMode; digits?: ArabicDigitsMode }) => {
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      const nextMode = patch.mode ?? docStore.bilingualMode;
      const nextDigits = patch.digits ?? docStore.arabicDigits;
      if (patch.mode !== undefined) docStore.setBilingualMode(nextMode);
      if (patch.digits !== undefined) docStore.setArabicDigits(nextDigits);

      const stats = analyzeDocumentLanguages(doc.content);
      const effectiveAfter =
        nextMode === "auto" ? stats.dominantLang : nextMode;

      if (themeStore.activeThemeConfig || stats.usesThemeInput) {
        const baseConfig = resolveThemeBaseConfig();
        const needArabic =
          stats.hasArabic ||
          effectiveAfter === "arabic" ||
          nextDigits === "eastern";
        const nextSecondary =
          effectiveAfter === "arabic"
            ? Array.from(
                new Set([
                  ...baseConfig.languages.secondary.filter(
                    (l) => l !== "arabic",
                  ),
                  stats.latinChars > 0 && stats.dominantLang === "english"
                    ? ("english" as const)
                    : ("french" as const),
                ]),
              )
            : needArabic
              ? Array.from(
                  new Set([
                    ...baseConfig.languages.secondary.filter(
                      (l) => l !== effectiveAfter,
                    ),
                    "arabic" as const,
                  ]),
                )
              : baseConfig.languages.secondary.filter(
                  (l) => l !== effectiveAfter,
                );

        const nextEph = await persistBilingualThemeConfig({
          ...baseConfig,
          languages: {
            main: effectiveAfter,
            secondary: nextSecondary,
            autoScriptDetect: nextMode === "auto" || needArabic,
            arabicDigits: nextDigits,
          },
        });
        useUiStore
          .getState()
          .setStatusMsg(
            `Langue : ${nextMode === "auto" ? `Auto (${effectiveAfter})` : effectiveAfter} · Chiffres ${nextDigits === "eastern" ? "١٢٣" : "123"}`,
          );
        void compiler.runCompilation("live", {
          path: doc.path,
          content: doc.content,
          ephemeralThemeTex: nextEph,
        });
        return;
      }

      const activeDocFont = LATEX_ORIGINAL_MAIN_FONT;
      const activeArabicFont =
        stats.managedArabicFont ||
        themeStore.fontsCatalog?.arabicFonts[0] ||
        "Amiri";

      const nextContent = doc.isReadonlyCorpus
        ? doc.content
        : syncBilingualPreamble(doc.content, {
            mode: nextMode,
            arabicFont: activeArabicFont,
            latinFont: activeDocFont,
            digits: nextDigits,
            forceInject:
              nextMode !== "auto" ||
              nextDigits === "eastern" ||
              stats.hasArabic ||
              stats.hasManagedBlock,
          });
      if (nextContent !== doc.content) {
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      useUiStore
        .getState()
        .setStatusMsg(
          `Langue : ${nextMode === "auto" ? `Auto (${effectiveAfter})` : effectiveAfter} · Chiffres ${nextDigits === "eastern" ? "١٢٣" : "123"}`,
        );
      void compiler.runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: themeStore.ephemeralTheme?.themeTex ?? null,
      });
    },
    [compiler, persistBilingualThemeConfig, resolveThemeBaseConfig],
  );

  const handleUpdateTitleMeta = useCallback(
    (meta: { title?: string; author?: string; date?: string }) => {
      useDocumentStore.getState().setDoc((prev) => ({
        ...prev,
        content: updatePreambleTitleMetadata(prev.content, meta),
      }));
    },
    [],
  );

  const handleNewDocument = useCallback(() => {
    const ui = useUiStore.getState();
    const docStore = useDocumentStore.getState();
    const themeStore = useThemeStore.getState();
    ui.setShowNewDocWizard(false);
    ui.setShowWelcomeScreen(false);
    ui.setErrorMsg(null);
    if (
      docStore.doc.content !== DEFAULT_DOCUMENT_TEMPLATE ||
      themeStore.ephemeralTheme !== null
    ) {
      compiler.skipNextLiveDebounceRef.current = true;
    }
    docStore.replaceEphemeralVisualPages({}, {});
    themeStore.resetTheme();
    docStore.setBilingualMode("auto");
    docStore.setArabicDigits("western");
    useCompilerStore
      .getState()
      .setAllowShellEscape(loadProjectShellEscape(null));
    docStore.setDoc(createInitialTexDocument("nouveau.tex"));
    docStore.setSavedContent("");
    compiler.resetCompileSnapshots();
    docStore.bumpDocSession();
    ui.setStatusMsg("Nouveau document prêt.");
  }, [compiler]);

  const handleCreateProDocument = useCallback(
    (payload: CreatedProDocumentPayload) => {
      const ui = useUiStore.getState();
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      ui.setShowNewDocWizard(false);
      ui.setErrorMsg(null);
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.replaceEphemeralVisualPages(
        payload.coverPage
          ? { [payload.coverPage.relPath]: payload.coverPage.generatedLatex }
          : {},
        payload.coverPage
          ? { [payload.coverPage.spec.id]: payload.coverPage.spec }
          : {},
      );
      themeStore.setEphemeralTheme({
        config: payload.themeConfig,
        themeJson: payload.themeJson,
        themeTex: payload.themeTex,
      });
      themeStore.setActiveThemeConfig(payload.themeConfig);
      docStore.setBilingualMode("auto");
      docStore.setArabicDigits("western");
      useCompilerStore
        .getState()
        .setAllowShellEscape(loadProjectShellEscape(null));
      docStore.setDoc(
        createInitialTexDocument("document-pro.tex", payload.texContent),
      );
      docStore.setSavedContent("");
      compiler.resetCompileSnapshots();
      docStore.bumpDocSession();
      ui.setSidebarTab("theme");
      ui.setStatusMsg("Document Pro initialisé — compilation complète…");
      void compiler.runCompilation("full", {
        path: "",
        content: payload.texContent,
        ephemeralThemeTex: payload.themeTex,
      });
    },
    [compiler],
  );

  const persistThemeConfigQuick = useCallback(
    (nextConfig: WathiqaThemeConfig, statusText: string) => {
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const doc = docStore.doc;
      const transpiled = transpileThemeToLatex(nextConfig);
      const themeJson = serializeThemeConfig(nextConfig);
      themeStore.setActiveThemeConfig(nextConfig);

      const isInlineMode = nextConfig.injectionMode === "inline_preamble";
      const canPersistDisk = Boolean(
        !isInlineMode && doc.path && !doc.isReadonlyCorpus && isTauriRuntime(),
      );
      if (canPersistDisk) {
        void saveProjectTheme({
          projectTexPath: doc.path,
          themeJson,
          themeTex: transpiled.texWithHeader,
          forceOverwrite: false,
        })
          .then(() => useThemeStore.getState().setEphemeralTheme(null))
          .catch(() => {
            useThemeStore.getState().setEphemeralTheme({
              config: nextConfig,
              themeJson,
              themeTex: transpiled.texWithHeader,
            });
          });
      } else if (!isInlineMode) {
        themeStore.setEphemeralTheme({
          config: nextConfig,
          themeJson,
          themeTex: transpiled.texWithHeader,
        });
      }

      const nextContent = prepareDocumentForTheme(doc.content, {
        injectInput: true,
        documentKind: nextConfig.documentKind,
        injectionMode: nextConfig.injectionMode,
        texBody: transpiled.texBody,
        customMarginsEnabled: nextConfig.customMarginsEnabled,
      });
      if (nextContent !== doc.content) {
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      useUiStore.getState().setStatusMsg(statusText);
    },
    [compiler],
  );

  const handleApplyQuickPreset = useCallback(
    (preset: QuickGlobalPresetId) => {
      const baseConfig = resolveThemeBaseConfig();
      const nextConfig = buildQuickGlobalPresetConfig(preset, baseConfig);
      useUiStore.getState().setShowWelcomeScreen(false);
      persistThemeConfigQuick(
        nextConfig,
        `Modèle appliqué : ${nextConfig.name}`,
      );
    },
    [persistThemeConfigQuick, resolveThemeBaseConfig],
  );

  const handleAssignTikzHeading = useCallback(
    (level: TikzHeadingLevel, figure: WathiqaFigureSpec | null) => {
      const doc = useDocumentStore.getState().doc;
      const docClass = detectDocumentClassInfo(doc.content).docClass;
      const baseConfig =
        useThemeStore.getState().activeThemeConfig ??
        createThemePreset("academic");
      const nextHeadings = { ...(baseConfig.customTikzHeadings ?? {}) };
      if (figure) {
        nextHeadings[level] = figure;
      } else {
        delete nextHeadings[level];
      }
      const nextConfig: WathiqaThemeConfig = {
        ...baseConfig,
        documentKind:
          docClass === "book" || docClass === "report" || docClass === "beamer"
            ? docClass
            : baseConfig.documentKind,
        customTikzHeadings:
          Object.keys(nextHeadings).length > 0 ? nextHeadings : undefined,
      };
      persistThemeConfigQuick(
        nextConfig,
        figure
          ? `Style TikZ appliqué à tous les \\${level}{} du document.`
          : `Style \\${level}{} réinitialisé.`,
      );
    },
    [persistThemeConfigQuick],
  );

  const handleUpdateTikzNumbering = useCallback(
    (nextNumbering: TikzNumberingDecorationConfig) => {
      const doc = useDocumentStore.getState().doc;
      const docClass = detectDocumentClassInfo(doc.content).docClass;
      const baseConfig =
        useThemeStore.getState().activeThemeConfig ??
        createThemePreset("academic");
      const nextConfig: WathiqaThemeConfig = {
        ...baseConfig,
        documentKind:
          docClass === "book" || docClass === "report" || docClass === "beamer"
            ? docClass
            : baseConfig.documentKind,
        tikzNumbering: nextNumbering,
      };
      persistThemeConfigQuick(
        nextConfig,
        "Décoration TikZ des numérotations mise à jour.",
      );
    },
    [persistThemeConfigQuick],
  );

  const handleInsertTikzDiagram = useCallback(
    ({
      latexBlock,
      requiredPackages,
      requiredTikzLibraries,
    }: {
      latexBlock: string;
      requiredPackages: string[];
      requiredTikzLibraries: string[];
    }) => {
      const ui = useUiStore.getState();
      const editTarget = ui.tikzEditTarget;
      ui.closeTikzStudio();
      if (editTarget) {
        editTarget.commitLatex(latexBlock.trimEnd());
      } else {
        visualEditorRef.current?.insertLatexBlockAtCursor(latexBlock.trimEnd());
      }
      window.setTimeout(() => {
        useDocumentStore.getState().setDoc((prev) => {
          let next = ensureLatexPackages(prev.content, requiredPackages);
          if (requiredTikzLibraries.length > 0) {
            const beginIdx = next.search(
              /^[^%\n]*\\begin\s*\{\s*document\s*\}/m,
            );
            if (beginIdx !== -1) {
              const pre = next.slice(0, beginIdx);
              const missingLibs = requiredTikzLibraries.filter(
                (lib) =>
                  !new RegExp(
                    `\\\\usetikzlibrary\\{[^}]*\\b${lib.replace(".", "\\.")}\\b`,
                  ).test(pre),
              );
              if (missingLibs.length > 0) {
                next =
                  next.slice(0, beginIdx) +
                  `\\usetikzlibrary{${missingLibs.join(",")}}\n` +
                  next.slice(beginIdx);
              }
            }
          }
          return { ...prev, content: next };
        });
        useUiStore
          .getState()
          .setStatusMsg(
            editTarget
              ? "Décoration TikZ mise à jour dans le document."
              : "Décoration / Schéma TikZ inséré avec ses librairies minimales.",
          );
      }, 20);
    },
    [visualEditorRef],
  );

  const handleApplyCoverPageTex = useCallback(
    (
      nextTex: string,
      msg: string,
      ephemeralPage?: {
        relPath: string;
        generatedLatex: string;
        spec: VisualPageSpec;
      },
    ) => {
      const docStore = useDocumentStore.getState();
      const doc = docStore.doc;
      if (ephemeralPage) {
        docStore.setEphemeralVisualPage(
          ephemeralPage.relPath,
          ephemeralPage.generatedLatex,
          doc.path ? undefined : ephemeralPage.spec,
        );
      }
      docStore.setDoc((prev) => ({ ...prev, content: nextTex }));
      useUiStore.getState().setStatusMsg(msg);
      void compiler.runCompilation("full", {
        path: doc.path,
        content: nextTex,
      });
    },
    [compiler],
  );

  const handleImportDocxFile = useCallback(
    async (file: File) => {
      const ui = useUiStore.getState();
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      try {
        ui.setErrorMsg(null);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const imported = await importDocxToLatex(bytes, {
          sourceFileName: file.name,
        });
        ui.setShowWelcomeScreen(false);
        ui.setShowNewDocWizard(false);
        compiler.skipNextLiveDebounceRef.current = true;
        docStore.replaceEphemeralVisualPages({}, {});
        themeStore.resetTheme();
        docStore.setBilingualMode("auto");
        docStore.setArabicDigits("western");
        docStore.setDoc(
          createInitialTexDocument(
            imported.suggestedFileName,
            imported.texContent,
          ),
        );
        docStore.setSavedContent("");
        compiler.resetCompileSnapshots();
        docStore.bumpDocSession();
        const { headings, tables, images, footnotes } = imported.stats;
        ui.setStatusMsg(
          `Import .docx réussi (${file.name}) : ${headings} titre(s), ${tables} tableau(x), ${images} image(s), ${footnotes} note(s).`,
        );
      } catch (err) {
        ui.setErrorMsg(`Échec de l'import .docx : ${String(err)}`);
      }
    },
    [compiler],
  );

  const handleSaveBibEntries = useCallback(
    async (
      entries: BibEntry[],
      serializedBib: string,
      style: BibStyleId,
      applyStyleToDoc: boolean,
    ) => {
      const docStore = useDocumentStore.getState();
      const ui = useUiStore.getState();
      const doc = docStore.doc;
      docStore.setProjectAssets({
        ...docStore.projectAssets,
        bibEntries: entries.map((e) => ({
          key: e.key,
          entryType: e.type,
          title: e.title,
          author: e.author,
          year: e.year,
          sourceFile: "references.bib",
        })),
      });
      if (isTauriRuntime() && doc.path && !doc.isReadonlyCorpus) {
        try {
          const bibPath = `${parentDirectoryOf(doc.path)}/references.bib`;
          await saveTexDocument({
            path: bibPath,
            content: serializedBib,
            lineEnding: "LF",
            hasBom: false,
          });
        } catch (err) {
          ui.setErrorMsg(`Écriture references.bib échouée : ${String(err)}`);
        }
      }
      if (applyStyleToDoc) {
        docStore.setDoc((prev) => ({
          ...prev,
          content: ensureBibliographyInSource(prev.content, style, "references"),
        }));
      }
      ui.setStatusMsg(
        `Bibliographie mise à jour (${entries.length} référence(s)${applyStyleToDoc ? ` · style ${style.toUpperCase()}` : ""}).`,
      );
    },
    [],
  );

  const handleInsertCitation = useCallback(
    (citeLatex: string) => {
      if (!citeLatex.trim()) return;
      visualEditorRef.current?.insertLatexBlockAtCursor(citeLatex);
      useUiStore.getState().setStatusMsg(`Citation insérée : ${citeLatex}`);
    },
    [visualEditorRef],
  );

  return useMemo(
    () => ({
      refreshDir,
      refreshProjectAssets,
      handleOpenFile,
      handleSaveToPath,
      handleSave,
      handleEnsurePackages,
      handleInsertFigureFromTool,
      handleInsertTableFromEditor,
      handleInsertLocalComponent,
      handleResizeFigureOnPdf,
      handleAppliedTheme,
      handleChangeDocumentFont,
      handleChangeDocumentLayout,
      handleChangeArabicFont,
      handleChangeBilingualSettings,
      handleUpdateTitleMeta,
      handleNewDocument,
      handleCreateProDocument,
      handleImportDocxFile,
      handleSaveBibEntries,
      handleInsertCitation,
      handleApplyQuickPreset,
      handleAssignTikzHeading,
      handleUpdateTikzNumbering,
      handleInsertTikzDiagram,
      handleApplyCoverPageTex,
    }),
    [
      handleAppliedTheme,
      handleApplyCoverPageTex,
      handleApplyQuickPreset,
      handleAssignTikzHeading,
      handleChangeArabicFont,
      handleChangeBilingualSettings,
      handleChangeDocumentFont,
      handleChangeDocumentLayout,
      handleCreateProDocument,
      handleEnsurePackages,
      handleImportDocxFile,
      handleInsertCitation,
      handleInsertFigureFromTool,
      handleInsertLocalComponent,
      handleInsertTableFromEditor,
      handleInsertTikzDiagram,
      handleNewDocument,
      handleOpenFile,
      handleResizeFigureOnPdf,
      handleSave,
      handleSaveBibEntries,
      handleSaveToPath,
      handleUpdateTikzNumbering,
      handleUpdateTitleMeta,
      refreshDir,
      refreshProjectAssets,
    ],
  );
}
