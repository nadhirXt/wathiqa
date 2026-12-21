import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  type BibEntry,
  type BibStyleId,
  createThemePreset,
  createVisualPageTemplate,
  ensureBibliographyInSource,
  ensureLatexPackages,
  ensureVisualPageInputInDocument,
  exportLatexToDocx,
  getThemeTexRelPath,
  getVisualPageTexRelPath,
  importDocxToLatex,
  injectEssentialAcademicPackages,
  LATEX_ORIGINAL_MAIN_FONT,
  parseThemeConfig,
  rewriteDocumentSupportPaths,
  sanitizeDocStem,
  serializeThemeConfig,
  suggestLabelFromImagePath,
  type ThemeDocumentKind,
  type TikzHeadingLevel,
  type TikzNumberingDecorationConfig,
  type TocTargetId,
  transpileFigureLatex,
  transpileThemeToLatex,
  transpileVisualPageToLatex,
  updateIncludegraphicsWidthAtLine,
  type VisualPageSpec,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { verifyGeneratedLatex } from "../../packages/transpilers/hash/guard.ts";
import type { CodeMirrorHandle } from "../editor/CodeMirrorPane.tsx";
import {
  basenameOf,
  dirnameOf,
  isFileInProjectDir,
  parseTexRootDirective,
  sameFsPath,
} from "../editor/project/texRootResolver.ts";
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
  copyDocumentSupportAssets,
  getFileSha256,
  importProjectImage,
  importProjectImageBytes,
  isSupportedGraphicPath,
  isTauriRuntime,
  listDirectory,
  openTexDocument,
  parentDirectoryOf,
  pickImageFiles,
  pickOpenTexFile,
  pickSaveTexFile,
  readLocalGraphicBytes,
  saveLastBrowseDir,
  saveExportedBinary,
  saveTexDocument,
} from "../fsClient.ts";
import {
  clearRecoveryDraft,
  loadRecoveryDraft,
  type RecoveryDraft,
  saveHistorySnapshot,
  saveRecoveryDraft,
} from "../historyClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { CreatedProDocumentPayload } from "../panels/NewDocumentWizardModal.tsx";
import type { AppliedThemePayload } from "../panels/ThemeStudioPanel.tsx";
import {
  buildQuickGlobalPresetConfig,
  type QuickGlobalPresetId,
} from "../panels/DocumentStyleCards.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import {
  createInitialTexDocument,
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
import { resolveFilePreview } from "../imagePreviewHelper.ts";
import {
  getPendingVisualImage,
  isPendingVisualImageSrc,
  PENDING_VISUAL_IMAGE_PREFIX,
  persistPendingImagesInSpec,
  registerPendingVisualImage,
} from "../pendingVisualImages.ts";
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
  const handleInsertImagesDirectRef = useRef<
    ((source: string[] | FileList) => Promise<void>) | null
  >(null);
  const activeDocPathRef = useRef<string>("");
  const docPath = useDocumentStore((s) => s.doc.path);
  const docContent = useDocumentStore((s) => s.doc.content);
  const docFileName = useDocumentStore((s) => s.doc.fileName);
  const isDirty = useDocumentStore((s) => s.isDirty);
  const isReadonlyCorpus = useDocumentStore((s) => s.doc.isReadonlyCorpus);
  const autosaveEnabled = useUiStore((s) => s.autosaveEnabled);
  const bilingualMode = useDocumentStore((s) => s.bilingualMode);
  const arabicDigits = useDocumentStore((s) => s.arabicDigits);
  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const fontsCatalog = useThemeStore((s) => s.fontsCatalog);
  const [pendingRecoveryDraft, setPendingRecoveryDraft] =
    useState<RecoveryDraft | null>(null);

  activeDocPathRef.current = docPath;

  // Brouillon anti-crash en localStorage (debounce 4 s)
  useEffect(() => {
    if (!autosaveEnabled || !isDirty || isReadonlyCorpus) return;
    const timer = window.setTimeout(() => {
      saveRecoveryDraft({
        path: docPath,
        fileName: docFileName,
        content: docContent,
      });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [autosaveEnabled, docContent, docFileName, docPath, isDirty, isReadonlyCorpus]);

  // Snapshot d'historique périodique (60 s, dédupliqué côté Rust)
  useEffect(() => {
    if (!autosaveEnabled || !docPath || isReadonlyCorpus || !isDirty) return;
    const timer = window.setInterval(() => {
      const latest = useDocumentStore.getState();
      if (!latest.isDirty || !latest.doc.path || latest.doc.isReadonlyCorpus) {
        return;
      }
      void saveHistorySnapshot({
        filePath: latest.doc.path,
        content: latest.doc.content,
        kind: "autosave",
      }).catch(() => {});
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [autosaveEnabled, docPath, isDirty, isReadonlyCorpus]);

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

  const loadThemeForPath = useCallback(async (filePath: string) => {
    const themeStore = useThemeStore.getState();
    themeStore.setEphemeralTheme(null);
    themeStore.setActiveThemeConfig(null);
    if (!isTauriRuntime() || !filePath) {
      return;
    }
    try {
      const projTheme = await loadProjectTheme(filePath);
      if (
        sameFsPath(activeDocPathRef.current, filePath) &&
        projTheme?.themeJson &&
        projTheme.themeJson.trim().length > 0
      ) {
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
      }
    } catch {
      // Aucun thème projet enregistré ou JSON invalide
    }
  }, []);

  const handleSwitchTab = useCallback(
    (tabId: string) => {
      const docStore = useDocumentStore.getState();
      if (tabId === docStore.activeTabId) {
        return;
      }
      const target = docStore.openTabs.find((t) => t.id === tabId);
      if (!target) {
        return;
      }
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.switchTab(tabId);
      const nextDoc = target.doc;
      activeDocPathRef.current = nextDoc.path;
      useCompilerStore
        .getState()
        .setAllowShellEscape(
          nextDoc.isReadonlyCorpus ? false : loadProjectShellEscape(nextDoc.path || null),
        );
      const ui = useUiStore.getState();
      ui.setShowSaveAs(false);
      ui.setShowWelcomeScreen(false);
      ui.setErrorMsg(null);
      ui.setStatusMsg(`Onglet : ${nextDoc.fileName}`);
      void loadThemeForPath(nextDoc.path);
    },
    [compiler, loadThemeForPath],
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      const docStore = useDocumentStore.getState();
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.closeTab(tabId);
      const nextDoc = useDocumentStore.getState().doc;
      activeDocPathRef.current = nextDoc.path;
      useCompilerStore
        .getState()
        .setAllowShellEscape(
          nextDoc.isReadonlyCorpus ? false : loadProjectShellEscape(nextDoc.path || null),
        );
      if (useUiStore.getState().showSaveAs) {
        useUiStore.getState().setShowSaveAs(false);
      }
      void loadThemeForPath(nextDoc.path);
    },
    [compiler, loadThemeForPath],
  );

  const handleTogglePinMaster = useCallback((tabPath: string | null) => {
    const docStore = useDocumentStore.getState();
    const ui = useUiStore.getState();
    if (!tabPath || !tabPath.trim()) {
      docStore.setPinnedRootPath(null);
      ui.setStatusMsg("Document maître épinglé retiré.");
      return;
    }
    if (sameFsPath(docStore.pinnedRootPath, tabPath)) {
      docStore.setPinnedRootPath(null);
      ui.setStatusMsg("Document maître épinglé retiré.");
      return;
    }
    docStore.setPinnedRootPath(tabPath);
    ui.setStatusMsg(`Document maître épinglé : ${basenameOf(tabPath)}`);
  }, []);

  const handleOpenFile = useCallback(
    async (filePath: string) => {
      const ui = useUiStore.getState();
      ui.setErrorMsg(null);

      const docStoreBefore = useDocumentStore.getState();
      const existingDirtyTab = docStoreBefore.openTabs.find(
        (t) => sameFsPath(t.doc.path, filePath) && t.isDirty,
      );
      if (existingDirtyTab) {
        if (existingDirtyTab.id !== docStoreBefore.activeTabId) {
          handleSwitchTab(existingDirtyTab.id);
        } else {
          ui.setShowWelcomeScreen(false);
        }
        return;
      }

      try {
        const loaded = await openTexDocument(filePath);
        const loadedLang = analyzeDocumentLanguages(loaded.content);
        compiler.skipNextLiveDebounceRef.current = true;
        activeDocPathRef.current = loaded.path;

        const docStore = useDocumentStore.getState();
        docStore.openOrFocusTab(loaded, {
          savedContent: loaded.content,
          bilingualMode: "auto",
          arabicDigits: loadedLang.managedDigits ?? "western",
          replaceCleanInitial: true,
        });

        useCompilerStore
          .getState()
          .setAllowShellEscape(
            loaded.isReadonlyCorpus ? false : loadProjectShellEscape(loaded.path),
          );

        const lastMaster = useCompilerStore.getState().lastCompiledMasterPath;
        const masterDir = lastMaster ? dirnameOf(lastMaster) : "";
        const belongsToCurrentProject =
          Boolean(lastMaster) &&
          (sameFsPath(loaded.path, lastMaster) ||
            (Boolean(masterDir) && isFileInProjectDir(masterDir, loaded.path)));
        if (!belongsToCurrentProject) {
          compiler.resetCompileSnapshots();
        }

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

        const draft = loaded.isReadonlyCorpus
          ? null
          : loadRecoveryDraft(loaded.path);
        if (draft && draft.content !== loaded.content) {
          setPendingRecoveryDraft(draft);
        } else {
          setPendingRecoveryDraft(null);
        }

        void loadThemeForPath(loaded.path);
      } catch (err) {
        useUiStore.getState().setErrorMsg(String(err));
      }
    },
    [compiler, handleSwitchTab, loadThemeForPath],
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
            if (ui.showCoverPageStudio) {
              ui.setCoverPageDropPayload({
                paths: graphicPaths,
                position: event.payload.position,
                nonce: Date.now(),
              });
              return;
            }
            void handleInsertImagesDirectRef.current?.(graphicPaths);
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

  const checkActiveFileExternalChange = useCallback(async () => {
    if (!isTauriRuntime()) return;
    const docStore = useDocumentStore.getState();
    const doc = docStore.doc;
    if (!doc.path || !doc.sha256) return;
    try {
      const diskSha = await getFileSha256(doc.path);
      if (!diskSha || diskSha === doc.sha256) {
        return;
      }
      const latestStore = useDocumentStore.getState();
      if (!sameFsPath(latestStore.doc.path, doc.path)) {
        return;
      }
      const ui = useUiStore.getState();
      const t = UI_TRANSLATIONS[ui.uiLang];
      if (!latestStore.isDirty) {
        const reloaded = await openTexDocument(doc.path);
        compiler.skipNextLiveDebounceRef.current = true;
        latestStore.setDoc(reloaded);
        latestStore.setSavedContent(reloaded.content);
        latestStore.clearExternalConflict(doc.path);
        latestStore.bumpDocSession();
        ui.setStatusMsg(`${t.diskAutoReloadedStatus} (${reloaded.fileName})`);
      } else {
        latestStore.setExternalConflict(doc.path, diskSha);
      }
    } catch {
      // Vérification disque silencieuse non bloquante
    }
  }, [compiler]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const onFocus = () => {
      void checkActiveFileExternalChange();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [checkActiveFileExternalChange]);

  const handleSaveToPath = useCallback(
    async (targetPath: string, opts?: { forceOverwrite?: boolean }) => {
      const ui = useUiStore.getState();
      const t = UI_TRANSLATIONS[ui.uiLang];
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      const compilerStore = useCompilerStore.getState();
      const doc = docStore.doc;
      ui.setErrorMsg(null);
      if (
        !opts?.forceOverwrite &&
        isTauriRuntime() &&
        sameFsPath(targetPath, doc.path) &&
        doc.sha256
      ) {
        try {
          const diskSha = await getFileSha256(targetPath);
          if (diskSha && diskSha !== doc.sha256) {
            docStore.setExternalConflict(targetPath, diskSha);
            ui.setStatusMsg(t.diskConflictBlockedSave);
            return;
          }
        } catch {
          // Si la vérification échoue, on continue prudemment
        }
      }
      try {
        const prevPath = doc.path;
        const isRenameOrMove =
          Boolean(prevPath) && !sameFsPath(prevPath, targetPath);
        const nextStem = sanitizeDocStem(targetPath);

        if (isTauriRuntime() && isRenameOrMove && prevPath) {
          await copyDocumentSupportAssets(prevPath, targetPath);
        }

        // Persist any pending in-memory body images (`wathiqa-pending://...`) into `<stem>/images/`
        let contentToSave = rewriteDocumentSupportPaths(doc.content, targetPath);
        if (isTauriRuntime() && contentToSave.includes(PENDING_VISUAL_IMAGE_PREFIX)) {
          const pendingMatches = Array.from(
            new Set(
              contentToSave.match(/wathiqa-pending:\/\/[^\s}\]]+/g) ?? [],
            ),
          );
          for (const pendingSrc of pendingMatches) {
            const rec = getPendingVisualImage(pendingSrc);
            if (!rec) continue;
            try {
              const imported = await importProjectImageBytes({
                projectTexPath: targetPath,
                fileName: rec.fileName,
                bytes: rec.bytes,
              });
              contentToSave = contentToSave.split(pendingSrc).join(imported.latexPath);
            } catch {
              // keep pending ref if write fails
            }
          }
        }

        const res = await saveTexDocument({
          path: targetPath,
          content: contentToSave,
          lineEnding: doc.lineEnding,
          hasBom: doc.hasBom,
        });
        saveLastBrowseDir(parentDirectoryOf(res.path));
        const fileName =
          res.path.replace(/\\/g, "/").split("/").pop() ?? doc.fileName;
        let persistedEphemeral = false;
        if (isTauriRuntime()) {
          const handledRelPaths = new Set<string>();
          for (const rawSpec of Object.values(docStore.ephemeralVisualSpecs)) {
            const newRelPath = getVisualPageTexRelPath(rawSpec.id, res.path);
            const legacyRelPath = getVisualPageTexRelPath(rawSpec.id);
            handledRelPaths.add(newRelPath);
            handledRelPaths.add(legacyRelPath);
            const ephTex =
              docStore.ephemeralVisualPages[newRelPath] ??
              docStore.ephemeralVisualPages[legacyRelPath];
            const isCustom =
              typeof ephTex === "string" &&
              (ephTex.includes("% wathiqa-custom-cover") ||
                !verifyGeneratedLatex(ephTex).isUntouched);
            try {
              const { spec } = await persistPendingImagesInSpec(res.path, rawSpec);
              if (isCustom && typeof ephTex === "string") {
                await saveTexDocument({
                  path: `${parentDirectoryOf(res.path)}/${newRelPath}`,
                  content: ephTex,
                  lineEnding: "LF",
                  hasBom: false,
                });
              } else {
                await saveProjectVisualPage({
                  projectTexPath: res.path,
                  spec,
                  forceOverwriteManual: false,
                });
              }
              persistedEphemeral = true;
            } catch {
              // Ignore if manually modified
            }
          }
          for (const [relPath, rawTex] of Object.entries(docStore.ephemeralVisualPages)) {
            if (handledRelPaths.has(relPath) || !rawTex.trim()) continue;
            const mappedRel =
              relPath.includes("wathiqa-page-cover.tex") || relPath.endsWith("-cover.tex")
                ? getVisualPageTexRelPath("cover", res.path)
                : relPath;
            try {
              await saveTexDocument({
                path: `${parentDirectoryOf(res.path)}/${mappedRel}`,
                content: rawTex,
                lineEnding: "LF",
                hasBom: false,
              });
              persistedEphemeral = true;
            } catch {
              // Non-blocking fallback
            }
          }
          docStore.clearEphemeralVisualSpecs();
        }
        const ephBib = docStore.ephemeralBibTex;
        if (ephBib && ephBib.trim().length > 0 && isTauriRuntime()) {
          try {
            await saveTexDocument({
              path: `${parentDirectoryOf(res.path)}/references.bib`,
              content: ephBib,
              lineEnding: "LF",
              hasBom: false,
            });
          } catch {
            // Non bloquant : l'utilisateur peut resauvegarder depuis le gestionnaire .bib
          }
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
        const expectedThemeRel = getThemeTexRelPath(res.path);
        const docReferencesExpectedTheme =
          contentToSave.includes(`\\input{${expectedThemeRel}}`) ||
          contentToSave.includes(`\\input{./${expectedThemeRel}}`);
        if (
          isTauriRuntime() &&
          !persistedEphemeral &&
          docReferencesExpectedTheme
        ) {
          try {
            const activeCfg = themeStore.activeThemeConfig;
            const fallbackCfg =
              activeCfg ??
              (() => {
                const cls = detectDocumentClassInfo(contentToSave).docClass;
                const base = createThemePreset(
                  cls === "book"
                    ? "book-academic"
                    : cls === "report"
                      ? "thesis"
                      : cls === "beamer"
                        ? "beamer"
                        : "latex-classic",
                );
                return {
                  ...base,
                  documentKind:
                    cls === "book" || cls === "report" || cls === "beamer"
                      ? cls
                      : "article",
                };
              })();
            const transpiled = transpileThemeToLatex(fallbackCfg);
            await saveProjectTheme({
              projectTexPath: res.path,
              themeJson: serializeThemeConfig(fallbackCfg),
              themeTex: transpiled.texWithHeader,
              forceOverwrite: false,
            });
            persistedEphemeral = true;
          } catch (fallbackErr) {
            const msg = String(fallbackErr);
            if (!msg.includes("wathiqa-hash")) {
              themeNotice = themeNotice ?? msg;
            }
          }
        }
        docStore.setDoc((prev) => ({
          ...prev,
          path: res.path,
          fileName,
          content: contentToSave,
          sha256: res.sha256,
          isReadonlyCorpus: false,
          ...(persistedEphemeral
            ? {
                hasWathiqaDir: true,
                wathiqaDir: `${parentDirectoryOf(res.path)}/${nextStem}`,
              }
            : {}),
        }));
        docStore.setSavedContent(contentToSave);
        docStore.clearExternalConflict(res.path);
        clearRecoveryDraft(res.path);
        setPendingRecoveryDraft((prev) =>
          prev && sameFsPath(prev.path, res.path) ? null : prev,
        );
        void saveHistorySnapshot({
          filePath: res.path,
          content: contentToSave,
          kind: "save",
        }).catch(() => {});
        ui.setShowSaveAs(false);
        ui.setShowWelcomeScreen(false);
        ui.addRecentDocument(res.path, fileName);
        saveProjectShellEscape(res.path, compilerStore.allowShellEscape);
        const themeRel = getThemeTexRelPath(res.path);
        ui.setStatusMsg(
          themeNotice
            ? `Enregistré (${res.bytesWritten} octets) — thème non écrit : ${themeNotice}`
            : persistedEphemeral
              ? `Enregistré avec ${themeRel} (${res.bytesWritten} octets · ${res.lineEnding})`
              : `Enregistré (${res.bytesWritten} octets · ${res.lineEnding})`,
        );
        await refreshDir(parentDirectoryOf(res.path));
        await refreshProjectAssets(res.path);
        const hasDifferentMaster =
          parseTexRootDirective(contentToSave) !== null ||
          (Boolean(docStore.pinnedRootPath) &&
            !sameFsPath(docStore.pinnedRootPath, res.path));
        if (hasDifferentMaster) {
          await compiler.runCompilation("full");
        } else {
          await compiler.runCompilation("full", {
            path: res.path,
            content: contentToSave,
            ephemeralThemeTex: persistedEphemeral
              ? null
              : (ephemeralTheme?.themeTex ?? null),
          });
        }
      } catch (err) {
        useUiStore.getState().setErrorMsg(String(err));
      }
    },
    [compiler, refreshDir, refreshProjectAssets],
  );

  const handleReloadFromDisk = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const doc = docStore.doc;
    if (!doc.path || !isTauriRuntime()) return;
    const ui = useUiStore.getState();
    try {
      const loaded = await openTexDocument(doc.path);
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.setDoc(loaded);
      docStore.setSavedContent(loaded.content);
      docStore.clearExternalConflict(doc.path);
      docStore.bumpDocSession();
      ui.setStatusMsg(`Rechargé depuis le disque : ${loaded.fileName}`);
    } catch (err) {
      ui.setErrorMsg(String(err));
    }
  }, [compiler]);

  const handleForceOverwriteDisk = useCallback(async () => {
    const doc = useDocumentStore.getState().doc;
    if (!doc.path) return;
    await handleSaveToPath(doc.path, { forceOverwrite: true });
  }, [handleSaveToPath]);

  const handleDismissExternalConflict = useCallback(() => {
    const doc = useDocumentStore.getState().doc;
    if (doc.path) {
      useDocumentStore.getState().clearExternalConflict(doc.path);
    }
  }, []);

  const handleRestoreHistoryContent = useCallback(
    async (snapshotContent: string) => {
      const docStore = useDocumentStore.getState();
      const doc = docStore.doc;
      const ui = useUiStore.getState();
      const t = UI_TRANSLATIONS[ui.uiLang];
      if (doc.path && !doc.isReadonlyCorpus) {
        try {
          await saveHistorySnapshot({
            filePath: doc.path,
            content: doc.content,
            kind: "pre_restore",
          });
        } catch {
          // Ne pas bloquer la restauration si le snapshot sécurité échoue
        }
      }
      compiler.skipNextLiveDebounceRef.current = true;
      docStore.setDoc((prev) => ({ ...prev, content: snapshotContent }));
      docStore.bumpDocSession();
      ui.setStatusMsg(t.historyRestoredStatus);
    },
    [compiler],
  );

  const handleApplyRecoveryDraft = useCallback(() => {
    if (!pendingRecoveryDraft) return;
    const docStore = useDocumentStore.getState();
    const ui = useUiStore.getState();
    compiler.skipNextLiveDebounceRef.current = true;
    docStore.setDoc((prev) => ({
      ...prev,
      content: pendingRecoveryDraft.content,
    }));
    docStore.bumpDocSession();
    setPendingRecoveryDraft(null);
    ui.setStatusMsg(`Brouillon récupéré : ${pendingRecoveryDraft.fileName}`);
  }, [compiler, pendingRecoveryDraft]);

  const handleDiscardRecoveryDraft = useCallback(() => {
    if (pendingRecoveryDraft) {
      clearRecoveryDraft(pendingRecoveryDraft.path);
    }
    setPendingRecoveryDraft(null);
  }, [pendingRecoveryDraft]);

  const handleJumpToProjectMatch = useCallback(
    async (filePath: string, line: number) => {
      const docStore = useDocumentStore.getState();
      if (!sameFsPath(filePath, docStore.doc.path)) {
        const existing = docStore.openTabs.find(
          (t) =>
            sameFsPath(t.doc.path, filePath) ||
            (!t.doc.path && t.doc.fileName === filePath),
        );
        if (existing) {
          handleSwitchTab(existing.id);
        } else if (isTauriRuntime()) {
          await handleOpenFile(filePath);
        }
      }
      window.setTimeout(() => {
        compiler.jumpToSourceLine(line, true);
      }, 45);
    },
    [compiler, handleOpenFile, handleSwitchTab],
  );

  const handleBrowseOpenFile = useCallback(async () => {
    if (isTauriRuntime()) {
      const picked = await pickOpenTexFile(useDocumentStore.getState().currentDir || null);
      if (!picked) return;
      useUiStore.getState().setShowWelcomeScreen(false);
      await handleOpenFile(picked);
      return;
    }
    useUiStore.getState().setShowWelcomeScreen(false);
    useUiStore.getState().setSidebarCollapsed(false);
    useUiStore.getState().setSidebarTab("files");
  }, [handleOpenFile]);

  const handleSaveAs = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const { doc, currentDir } = docStore;
    if (isTauriRuntime()) {
      const picked = await pickSaveTexFile(currentDir || null, doc.fileName || "document.tex");
      if (!picked) return;
      await handleSaveToPath(picked);
      return;
    }
    const baseDir = currentDir || "/tmp";
    docStore.setSaveAsPath(`${baseDir}/${doc.fileName}`);
    useUiStore.getState().setShowSaveAs(true);
  }, [handleSaveToPath]);

  const handleSave = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const { doc } = docStore;
    if (!doc.path || doc.isReadonlyCorpus) {
      await handleSaveAs();
      return;
    }
    await handleSaveToPath(doc.path);
  }, [handleSaveAs, handleSaveToPath]);

  const handleSaveAndCloseTab = useCallback(
    async (tabId: string) => {
      const docStore = useDocumentStore.getState();
      const target = docStore.openTabs.find((t) => t.id === tabId);
      if (!target) {
        return;
      }
      if (!target.doc.path || target.doc.isReadonlyCorpus) {
        if (tabId !== docStore.activeTabId) {
          handleSwitchTab(tabId);
        }
        const baseDir = docStore.currentDir || "/tmp";
        docStore.setSaveAsPath(`${baseDir}/${target.doc.fileName}`);
        useUiStore.getState().setShowSaveAs(true);
        return;
      }
      if (tabId === docStore.activeTabId) {
        await handleSave();
        const after = useDocumentStore
          .getState()
          .openTabs.find((t) => t.id === tabId);
        if (after && !after.isDirty) {
          handleCloseTab(tabId);
        }
        return;
      }
      try {
        const res = await saveTexDocument({
          path: target.doc.path,
          content: target.doc.content,
          lineEnding: target.doc.lineEnding,
          hasBom: target.doc.hasBom,
        });
        useDocumentStore.getState().updateTabAfterSave(tabId, {
          path: res.path,
          fileName: basenameOf(res.path) || target.doc.fileName,
          sha256: res.sha256,
          savedContent: target.doc.content,
        });
        handleCloseTab(tabId);
      } catch (err) {
        useUiStore.getState().setErrorMsg(String(err));
      }
    },
    [handleCloseTab, handleSave, handleSwitchTab],
  );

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

  const handleInsertImagesDirect = useCallback(
    async (source: string[] | FileList) => {
      const docStore = useDocumentStore.getState();
      const ui = useUiStore.getState();
      const doc = docStore.doc;
      const canWriteDisk = Boolean(isTauriRuntime() && doc.path && !doc.isReadonlyCorpus);
      const resolvedPaths: string[] = [];

      if (Array.isArray(source)) {
        for (const rawPath of source) {
          if (!rawPath || !isSupportedGraphicPath(rawPath)) continue;
          if (canWriteDisk) {
            try {
              const imported = await importProjectImage({
                projectTexPath: doc.path,
                sourceImagePath: rawPath,
                copyToImagesDir: true,
              });
              resolvedPaths.push(imported.latexPath);
              continue;
            } catch {
              // fallback to pending preview
            }
          }
          const bytes = await readLocalGraphicBytes(rawPath);
          if (bytes) {
            const fileName = rawPath.replace(/\\/g, "/").split("/").pop() ?? "image.png";
            const mime = /\.jpe?g$/i.test(fileName)
              ? "image/jpeg"
              : /\.svg$/i.test(fileName)
                ? "image/svg+xml"
                : /\.webp$/i.test(fileName)
                  ? "image/webp"
                  : /\.gif$/i.test(fileName)
                    ? "image/gif"
                    : "image/png";
            const blobUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }));
            const rec = registerPendingVisualImage({
              fileName,
              bytes,
              previewUrl: blobUrl,
              naturalWidth: 0,
              naturalHeight: 0,
              isPdf: /\.pdf$/i.test(fileName),
            });
            resolvedPaths.push(rec.src);
          } else {
            resolvedPaths.push(rawPath.replace(/\\/g, "/"));
          }
        }
      } else {
        for (const file of Array.from(source)) {
          if (!file.name || !isSupportedGraphicPath(file.name)) continue;
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (canWriteDisk) {
            try {
              const imported = await importProjectImageBytes({
                projectTexPath: doc.path,
                fileName: file.name,
                bytes,
              });
              resolvedPaths.push(imported.latexPath);
              continue;
            } catch {
              // fallback to pending preview
            }
          }
          const probed = await resolveFilePreview(file).catch(() => null);
          const rec = registerPendingVisualImage({
            fileName: file.name,
            bytes,
            previewUrl: probed?.preview.url ?? URL.createObjectURL(file),
            naturalWidth: probed?.preview.naturalWidth ?? 0,
            naturalHeight: probed?.preview.naturalHeight ?? 0,
            isPdf: probed?.preview.isPdf ?? false,
          });
          resolvedPaths.push(rec.src);
        }
      }

      if (resolvedPaths.length === 0) return;

      if (resolvedPaths.length === 2) {
        const out = transpileFigureLatex({
          kind: "side_by_side",
          placement: "H",
          subAlignment: "b",
          left: {
            imagePath: resolvedPaths[0]!,
            widthFraction: 0.48,
            caption: "",
            label: suggestLabelFromImagePath(resolvedPaths[0]!),
          },
          right: {
            imagePath: resolvedPaths[1]!,
            widthFraction: 0.48,
            caption: "",
            label: suggestLabelFromImagePath(resolvedPaths[1]!),
          },
          caption: "",
          label: "",
        });
        handleInsertFigureFromTool(out.latex, out.requiredPackages);
      } else {
        for (const p of resolvedPaths) {
          const out = transpileFigureLatex({
            kind: "single",
            imagePath: p,
            widthFraction: 0.65,
            placement: "H",
            alignment: "center",
            caption: "",
            label: isPendingVisualImageSrc(p) ? "" : suggestLabelFromImagePath(p),
          });
          handleInsertFigureFromTool(out.latex, out.requiredPackages);
        }
      }
      ui.setStatusMsg(
        resolvedPaths.length === 1
          ? "Image insérée dans le document."
          : `${resolvedPaths.length} images insérées dans le document.`,
      );
    },
    [handleInsertFigureFromTool],
  );
  handleInsertImagesDirectRef.current = handleInsertImagesDirect;

  const handlePickAndInsertImage = useCallback(() => {
    if (isTauriRuntime()) {
      void pickImageFiles(useDocumentStore.getState().currentDir || null, true).then(
        (paths) => {
          if (paths.length > 0) {
            void handleInsertImagesDirect(paths);
          }
        },
      );
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf";
    input.multiple = true;
    input.onchange = () => {
      if (input.files && input.files.length > 0) {
        void handleInsertImagesDirect(input.files);
      }
    };
    input.click();
  }, [handleInsertImagesDirect]);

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
        themeFile: getThemeTexRelPath(doc.path || doc.fileName),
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

  const handleInjectEssentialPackages = useCallback(() => {
    const ui = useUiStore.getState();
    const docStore = useDocumentStore.getState();
    if (docStore.doc.isReadonlyCorpus) {
      ui.setStatusMsg(
        "Corpus protégé en lecture seule : enregistrez une copie pour modifier les packages.",
      );
      return;
    }
    const res = injectEssentialAcademicPackages(docStore.doc.content);
    if (!res.changed) {
      ui.setStatusMsg("Tous les packages académiques essentiels sont déjà présents.");
      return;
    }
    docStore.setDoc((prev) => ({ ...prev, content: res.nextSource }));
    ui.setStatusMsg(
      `+${res.addedPackages.length} packages académiques ajoutés au préambule.`,
    );
  }, []);

  const handleNewDocument = useCallback(() => {
    const ui = useUiStore.getState();
    const docStore = useDocumentStore.getState();
    const themeStore = useThemeStore.getState();
    ui.setShowNewDocWizard(false);
    ui.setShowWelcomeScreen(false);
    ui.setErrorMsg(null);
    compiler.skipNextLiveDebounceRef.current = true;
    themeStore.resetTheme();
    useCompilerStore
      .getState()
      .setAllowShellEscape(loadProjectShellEscape(null));
    docStore.openOrFocusTab(createInitialTexDocument("nouveau.tex"), {
      savedContent: "",
      bilingualMode: "auto",
      arabicDigits: "western",
      ephemeralVisualPages: {},
      ephemeralVisualSpecs: {},
      replaceCleanInitial: true,
    });
    activeDocPathRef.current = "";
    compiler.resetCompileSnapshots();
    ui.setStatusMsg("Nouveau document prêt.");
  }, [compiler]);

  const handleCreateProDocument = useCallback(
    (payload: CreatedProDocumentPayload) => {
      const ui = useUiStore.getState();
      const docStore = useDocumentStore.getState();
      const themeStore = useThemeStore.getState();
      ui.setShowNewDocWizard(false);
      ui.setShowWelcomeScreen(false);
      ui.setErrorMsg(null);
      compiler.skipNextLiveDebounceRef.current = true;
      themeStore.setEphemeralTheme({
        config: payload.themeConfig,
        themeJson: payload.themeJson,
        themeTex: payload.themeTex,
      });
      themeStore.setActiveThemeConfig(payload.themeConfig);
      useCompilerStore
        .getState()
        .setAllowShellEscape(loadProjectShellEscape(null));
      docStore.openOrFocusTab(
        createInitialTexDocument("document-pro.tex", payload.texContent),
        {
          savedContent: "",
          bilingualMode: "auto",
          arabicDigits: "western",
          ephemeralVisualPages: payload.coverPage
            ? { [payload.coverPage.relPath]: payload.coverPage.generatedLatex }
            : {},
          ephemeralVisualSpecs: payload.coverPage
            ? { [payload.coverPage.spec.id]: payload.coverPage.spec }
            : {},
          replaceCleanInitial: true,
        },
      );
      activeDocPathRef.current = "";
      compiler.resetCompileSnapshots();
      ui.setSidebarTab("theme");
      ui.setStatusMsg("Document Pro initialisé — compilation complète…");
      if (isTauriRuntime()) {
        ui.setShowPdfViewer(true);
      }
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
        themeFile: getThemeTexRelPath(doc.path || doc.fileName),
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

  const handleAssignTikzToc = useCallback(
    (target: TocTargetId, figure: WathiqaFigureSpec | null) => {
      const doc = useDocumentStore.getState().doc;
      const docClass = detectDocumentClassInfo(doc.content).docClass;
      const baseConfig =
        useThemeStore.getState().activeThemeConfig ??
        createThemePreset("academic");
      const nextToc = { ...(baseConfig.toc ?? {}), enabled: true };
      if (target === "header") {
        if (figure) {
          nextToc.customTikzHeader = figure;
        } else {
          delete nextToc.customTikzHeader;
        }
      } else {
        const nextLevels = { ...(nextToc.customTikzLevels ?? {}) };
        if (figure) {
          nextLevels[target] = figure;
        } else {
          delete nextLevels[target];
        }
        if (Object.keys(nextLevels).length > 0) {
          nextToc.customTikzLevels = nextLevels;
        } else {
          delete nextToc.customTikzLevels;
        }
      }
      const nextConfig: WathiqaThemeConfig = {
        ...baseConfig,
        documentKind:
          docClass === "book" || docClass === "report" || docClass === "beamer"
            ? docClass
            : baseConfig.documentKind,
        toc: nextToc,
      };
      persistThemeConfigQuick(
        nextConfig,
        figure
          ? target === "header"
            ? "Style TikZ appliqué à l'en-tête de la Table des matières."
            : `Style TikZ appliqué aux lignes \\${target} de la Table des matières.`
          : target === "header"
            ? "En-tête TikZ de la Table des matières réinitialisé."
            : `Style TikZ TDM \\${target} réinitialisé.`,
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
          ephemeralPage.spec,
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

  const loadCoverTexForCurrentDoc = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const docRef = docStore.doc.path || docStore.doc.fileName;
    const relPath = getVisualPageTexRelPath("cover", docRef);
    const legacyRelPath = getVisualPageTexRelPath("cover");
    const existingEph =
      docStore.ephemeralVisualPages[relPath] ??
      docStore.ephemeralVisualPages[legacyRelPath];
    if (existingEph && existingEph.trim().length > 0) return existingEph;

    const currentPath = docStore.doc.path;
    if (isTauriRuntime() && currentPath) {
      for (const candidate of [relPath, legacyRelPath]) {
        try {
          const absPath = `${parentDirectoryOf(currentPath)}/${candidate}`;
          const loaded = await openTexDocument(absPath);
          docStore.setEphemeralVisualPage(relPath, loaded.content);
          return loaded.content;
        } catch {
          // try next candidate
        }
      }
    }

    const spec =
      docStore.ephemeralVisualSpecs["cover"] ??
      createVisualPageTemplate("pfe-dual-logo");
    const generated = transpileVisualPageToLatex(spec);
    docStore.setEphemeralVisualPage(relPath, generated, spec);
    return generated;
  }, []);

  const handleUpdateCoverTexDraft = useCallback((nextLatex: string) => {
    const docStore = useDocumentStore.getState();
    const relPath = getVisualPageTexRelPath("cover", docStore.doc.path || docStore.doc.fileName);
    const existingSpec = docStore.ephemeralVisualSpecs["cover"];
    docStore.setEphemeralVisualPage(relPath, nextLatex, existingSpec);
  }, []);

  const handleSaveCoverTexCustom = useCallback(
    async (explicitLatex?: string) => {
      const docStore = useDocumentStore.getState();
      const ui = useUiStore.getState();
      const docRef = docStore.doc.path || docStore.doc.fileName;
      const relPath = getVisualPageTexRelPath("cover", docRef);
      const legacyRelPath = getVisualPageTexRelPath("cover");
      const raw =
        explicitLatex ??
        docStore.ephemeralVisualPages[relPath] ??
        docStore.ephemeralVisualPages[legacyRelPath] ??
        "";
      if (!raw.trim()) return;

      const header =
        "% wathiqa-custom-cover (mode libre — non écrasé automatiquement par le Studio)\n";
      const finalLatex = raw.startsWith("% wathiqa-custom-cover")
        ? raw
        : `${header}${raw}`;

      const currentDoc = docStore.doc;
      if (isTauriRuntime() && currentDoc.path && !currentDoc.isReadonlyCorpus) {
        try {
          const absPath = `${parentDirectoryOf(currentDoc.path)}/${relPath}`;
          await saveTexDocument({
            path: absPath,
            content: finalLatex,
            lineEnding: "LF",
            hasBom: false,
          });
        } catch (err) {
          ui.setErrorMsg(String(err));
          return;
        }
      }

      const existingSpec = docStore.ephemeralVisualSpecs["cover"];
      docStore.setEphemeralVisualPage(relPath, finalLatex, existingSpec);

      const { tex, insertedInput } = ensureVisualPageInputInDocument(
        currentDoc.content,
        "cover",
        "cover",
        docRef,
      );
      if (insertedInput || tex !== currentDoc.content) {
        docStore.setDoc((prev) => ({ ...prev, content: tex }));
      }
      ui.setStatusMsg(
        insertedInput
          ? `Page de garde personnalisée enregistrée (${relPath}).`
          : `Page de garde personnalisée mise à jour (${relPath}).`,
      );
      void compiler.runCompilation("full", {
        path: currentDoc.path,
        content: tex,
      });
    },
    [compiler],
  );

  const handleResetCoverTexToVisual = useCallback(async () => {
    const docStore = useDocumentStore.getState();
    const ui = useUiStore.getState();
    const relPath = getVisualPageTexRelPath("cover", docStore.doc.path || docStore.doc.fileName);
    const spec =
      docStore.ephemeralVisualSpecs["cover"] ??
      createVisualPageTemplate("pfe-dual-logo");
    const generated = transpileVisualPageToLatex(spec);
    const currentDoc = docStore.doc;

    if (isTauriRuntime() && currentDoc.path && !currentDoc.isReadonlyCorpus) {
      try {
        await saveProjectVisualPage({
          projectTexPath: currentDoc.path,
          spec,
          forceOverwriteManual: true,
        });
      } catch (err) {
        ui.setErrorMsg(String(err));
        return;
      }
    }

    docStore.setEphemeralVisualPage(relPath, generated, spec);
    ui.setStatusMsg(`Page de garde réinitialisée depuis le Studio visuel (${relPath}).`);
    void compiler.runCompilation("full", {
      path: currentDoc.path,
      content: currentDoc.content,
    });
  }, [compiler]);

  const handleOpenCoverCodeEditor = useCallback(() => {
    const ui = useUiStore.getState();
    void loadCoverTexForCurrentDoc();
    ui.setShowCoverPageStudio(false);
    ui.setCodeWindowActiveTab("cover");
    if (ui.workspaceView !== "code-split") {
      ui.setShowCodeWindow(true);
    }
  }, [loadCoverTexForCurrentDoc]);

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
        themeStore.resetTheme();
        docStore.openOrFocusTab(
          createInitialTexDocument(
            imported.suggestedFileName,
            imported.texContent,
          ),
          {
            savedContent: "",
            bilingualMode: "auto",
            arabicDigits: "western",
            ephemeralVisualPages: {},
            ephemeralVisualSpecs: {},
            replaceCleanInitial: true,
          },
        );
        activeDocPathRef.current = "";
        compiler.resetCompileSnapshots();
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
      includeUncited = false,
    ) => {
      const docStore = useDocumentStore.getState();
      const ui = useUiStore.getState();
      const doc = docStore.doc;
      docStore.setEphemeralBibTex(serializedBib);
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
          content: ensureBibliographyInSource(prev.content, style, "references", {
            includeUncited,
          }),
        }));
      }
      ui.setStatusMsg(
        `Bibliographie mise à jour (${entries.length} référence(s)${applyStyleToDoc ? ` · style ${style.toUpperCase()}` : ""}).`,
      );
      if (applyStyleToDoc && ui.showPdfViewer) {
        void compiler.runCompilation("full");
      }
    },
    [compiler],
  );

  const handleExportDocx = useCallback(() => {
    const doc = useDocumentStore.getState().doc;
    const ui = useUiStore.getState();
    void (async () => {
      try {
        const res = exportLatexToDocx(doc.content, {
          fileName: doc.fileName,
        });
        const saved = await saveExportedBinary({
          defaultName: res.suggestedFileName,
          initialDir: doc.path ? dirnameOf(doc.path) : null,
          filterName: "Word Document",
          filterExt: "docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          bytes: res.bytes,
        });
        ui.setStatusMsg(
          saved.saved
            ? `DOCX exporté : ${saved.path ?? res.suggestedFileName} (${res.stats.headings} titres, ${res.stats.tables} tableaux, ${res.stats.footnotes} notes).`
            : "Export DOCX annulé.",
        );
      } catch (err) {
        ui.setErrorMsg(`Export DOCX impossible : ${String(err)}`);
      }
    })();
  }, []);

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
      handleBrowseOpenFile,
      handleSaveAs,
      handleSwitchTab,
      handleCloseTab,
      handleSaveAndCloseTab,
      handleTogglePinMaster,
      handleReloadFromDisk,
      handleForceOverwriteDisk,
      handleDismissExternalConflict,
      pendingRecoveryDraft,
      handleRestoreHistoryContent,
      handleApplyRecoveryDraft,
      handleDiscardRecoveryDraft,
      handleJumpToProjectMatch,
      handleSaveToPath,
      handleSave,
      handleEnsurePackages,
      handleInsertFigureFromTool,
      handleInsertImagesDirect,
      handlePickAndInsertImage,
      handleInsertTableFromEditor,
      handleInsertLocalComponent,
      handleResizeFigureOnPdf,
      handleAppliedTheme,
      handleChangeDocumentFont,
      handleChangeDocumentLayout,
      handleChangeArabicFont,
      handleChangeBilingualSettings,
      handleUpdateTitleMeta,
      handleInjectEssentialPackages,
      handleNewDocument,
      handleCreateProDocument,
      handleImportDocxFile,
      handleExportDocx,
      handleSaveBibEntries,
      handleInsertCitation,
      handleApplyQuickPreset,
      handleAssignTikzHeading,
      handleAssignTikzToc,
      handleUpdateTikzNumbering,
      handleInsertTikzDiagram,
      handleApplyCoverPageTex,
      loadCoverTexForCurrentDoc,
      handleUpdateCoverTexDraft,
      handleSaveCoverTexCustom,
      handleResetCoverTexToVisual,
      handleOpenCoverCodeEditor,
    }),
    [
      handleAppliedTheme,
      handleApplyCoverPageTex,
      handleOpenCoverCodeEditor,
      handleResetCoverTexToVisual,
      handleSaveCoverTexCustom,
      handleUpdateCoverTexDraft,
      loadCoverTexForCurrentDoc,
      handleApplyQuickPreset,
      handleApplyRecoveryDraft,
      handleAssignTikzHeading,
      handleAssignTikzToc,
      handleChangeArabicFont,
      handleChangeBilingualSettings,
      handleChangeDocumentFont,
      handleChangeDocumentLayout,
      handleCloseTab,
      handleCreateProDocument,
      handleDiscardRecoveryDraft,
      handleDismissExternalConflict,
      handleEnsurePackages,
      handleExportDocx,
      handleForceOverwriteDisk,
      handleImportDocxFile,
      handleInjectEssentialPackages,
      handleInsertCitation,
      handleInsertFigureFromTool,
      handleInsertImagesDirect,
      handlePickAndInsertImage,
      handleInsertLocalComponent,
      handleInsertTableFromEditor,
      handleInsertTikzDiagram,
      handleJumpToProjectMatch,
      handleNewDocument,
      handleOpenFile,
      handleBrowseOpenFile,
      handleSaveAs,
      handleReloadFromDisk,
      handleResizeFigureOnPdf,
      handleRestoreHistoryContent,
      handleSave,
      handleSaveAndCloseTab,
      handleSaveBibEntries,
      handleSaveToPath,
      handleSwitchTab,
      handleTogglePinMaster,
      handleUpdateTikzNumbering,
      handleUpdateTitleMeta,
      pendingRecoveryDraft,
      refreshDir,
      refreshProjectAssets,
    ],
  );
}
