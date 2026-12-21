import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ensureTheoremDefinitionsInSource,
  getThemeTexRelPath,
  getVisualPageTexRelPath,
  LATEX_ORIGINAL_MAIN_FONT,
  preparePdfABundle,
  resolveAndInjectAutoPackages,
  transpileThemeToLatex,
  transpileVisualPageToLatex,
} from "../../packages/transpilers/index.ts";
import {
  getPendingVisualImage,
  PENDING_VISUAL_IMAGE_PREFIX,
  persistPendingImagesInSpec,
} from "../pendingVisualImages.ts";
import { importProjectImageBytes } from "../fsClient.ts";
import { saveProjectVisualPage } from "../visualPageClient.ts";
import {
  cancelTexCompilation,
  cleanAuxFiles,
  type CleanAuxItem,
  type CompileMode,
  compileTexDocument,
  type EngineChoice,
  exportPdfADocument,
  formatAccelerationLabel,
  getLiveDebounceMs,
  previewDetectedEngine,
} from "../compilerClient.ts";
import { applyQuickFixToSource, type QuickFix } from "../diagnosticsClient.ts";
import type { CodeMirrorHandle } from "../editor/CodeMirrorPane.tsx";
import {
  basenameOf,
  dirnameOf,
  hasUncommentedDocumentClass,
  isFileInProjectDir,
  parseTexRootDirective,
  relativePathWithinDir,
  type ResolvedTexRoot,
  resolveSyncTexTargetPath,
  resolveTexRoot,
  sameFsPath,
  scoreMasterFileName,
  type TexRootCandidate,
} from "../editor/project/texRootResolver.ts";
import {
  analyzeDocumentLanguages,
  syncBilingualPreamble,
} from "../editor/visual/latexBilingual.ts";
import type { WordVisualEditorHandle } from "../editor/visual/WordVisualEditor.tsx";
import {
  isTauriRuntime,
  listDirectory,
  openTexDocument,
  readCompiledPdfBytes,
  saveExportedBinary,
  saveTexDocument,
} from "../fsClient.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { formatBytesCompact } from "../panels/logFilter.ts";
import type { PdfPreviewHandle } from "../preview/PdfPreviewPane.tsx";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import {
  useUiStore,
  type WorkspaceViewMode,
} from "../stores/useUiStore.ts";
import { synctexBackward, synctexForward } from "../synctexClient.ts";
import {
  detectTexEnvironment,
  indexLocalPackages,
  installMissingPackage,
  normalizePackageInstallName,
} from "../texEnvClient.ts";

export interface CompileSnapshot {
  masterPath: string;
  content: string;
  ephemeralThemeTex: string | null;
  engineChoice: EngineChoice;
}

export interface UseCompilerLifecycleParams {
  editorRef: MutableRefObject<CodeMirrorHandle | null>;
  visualEditorRef: MutableRefObject<WordVisualEditorHandle | null>;
  pdfPreviewRef: MutableRefObject<PdfPreviewHandle | null>;
}

export interface CleanAuxPreviewState {
  projectDir: string;
  masterStem: string | null;
  files: CleanAuxItem[];
  totalBytes: number;
}

export interface CompilerLifecycleApi {
  skipNextLiveDebounceRef: MutableRefObject<boolean>;
  lastCompiledSnapshotRef: MutableRefObject<CompileSnapshot | null>;
  inFlightSnapshotRef: MutableRefObject<CompileSnapshot | null>;
  cleanAuxPreview: CleanAuxPreviewState | null;
  isCleaningAux: boolean;
  applyAutoPackages: (rawContent: string, isReadonly: boolean) => string;
  refreshTexEnvironment: (
    binDir: string,
    projectPath: string | null,
    forceRefresh?: boolean,
  ) => Promise<void>;
  runCompilation: (
    mode: CompileMode,
    overrideDoc?: {
      path: string;
      content: string;
      ephemeralThemeTex?: string | null;
    },
  ) => Promise<void>;
  handleCancelCompile: () => Promise<void>;
  requestCleanAuxPreview: () => Promise<void>;
  confirmCleanAux: (onAfterClean?: (dir: string) => Promise<void>) => Promise<void>;
  cancelCleanAux: () => void;
  handleForwardSyncLine: (targetLine?: number) => Promise<void>;
  jumpToSourceLine: (lineNumber: number, flashHighlight?: boolean) => void;
  handleBackwardSync: (
    page: number,
    xPt: number,
    yPt: number,
    onOpenFile: (filePath: string) => Promise<void>,
  ) => Promise<void>;
  handleApplyDiagnosticFix: (fix: QuickFix, targetLine: number | null) => void;
  handleInstallMissingPackage: (rawName: string) => Promise<void>;
  handleExportPdfDownload: () => Promise<void>;
  handleExportPdfA: () => Promise<void>;
  switchWorkspaceView: (nextView: WorkspaceViewMode) => void;
  resetCompileSnapshots: () => void;
}

export function useCompilerLifecycle({
  editorRef,
  visualEditorRef,
  pdfPreviewRef,
}: UseCompilerLifecycleParams): CompilerLifecycleApi {
  const compileReqSeqRef = useRef<number>(0);
  const skipNextLiveDebounceRef = useRef<boolean>(true);
  const hasAutoOpenedPdfRef = useRef<boolean>(false);
  const lastCompiledSnapshotRef = useRef<CompileSnapshot | null>(null);
  const inFlightSnapshotRef = useRef<CompileSnapshot | null>(null);
  const activeThemePackagesRef = useRef<readonly string[]>([]);
  const [cleanAuxPreview, setCleanAuxPreview] =
    useState<CleanAuxPreviewState | null>(null);
  const [isCleaningAux, setIsCleaningAux] = useState<boolean>(false);

  const docContent = useDocumentStore((s) => s.doc.content);
  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const ephemeralThemeTex = useThemeStore(
    (s) => s.ephemeralTheme?.themeTex ?? null,
  );
  const customTexBinDir = useCompilerStore((s) => s.customTexBinDir);
  const engineChoice = useCompilerStore((s) => s.engineChoice);
  const livePreviewEnabled = useCompilerStore((s) => s.livePreviewEnabled);
  const showWelcomeScreen = useUiStore((s) => s.showWelcomeScreen);
  const texEnvInfo = useCompilerStore((s) => s.texEnvInfo);

  useEffect(() => {
    if (!activeThemeConfig) {
      activeThemePackagesRef.current = [];
      return;
    }
    try {
      activeThemePackagesRef.current =
        transpileThemeToLatex(activeThemeConfig).packagesUsed;
    } catch {
      activeThemePackagesRef.current = [];
    }
  }, [activeThemeConfig]);

  const refreshTexEnvironment = useCallback(
    async (
      binDir: string,
      projectPath: string | null,
      forceRefresh = false,
    ) => {
      if (!isTauriRuntime()) {
        return;
      }
      try {
        const [env, idx] = await Promise.all([
          detectTexEnvironment(binDir || null),
          indexLocalPackages(binDir || null, projectPath, forceRefresh),
        ]);
        const compiler = useCompilerStore.getState();
        if (env) {
          compiler.setTexEnvInfo(env);
        }
        if (idx) {
          compiler.setLocalPackageIndex(idx);
        }
      } catch {
        // Sonde silencieuse hors-Tauri / premier démarrage
      }
    },
    [],
  );

  useEffect(() => {
    void refreshTexEnvironment(customTexBinDir, null, false);
  }, [customTexBinDir, refreshTexEnvironment]);

  const applyAutoPackages = useCallback(
    (rawContent: string, isReadonly: boolean): string => {
      if (isReadonly) return rawContent;
      const usesThemeInput =
        /\\input\s*\{\s*(?:\.wathiqa\/)?wathiqa-theme\.tex\s*\}/.test(
          rawContent,
        );
      const res = resolveAndInjectAutoPackages(rawContent, {
        alreadyLoadedPackages: usesThemeInput
          ? activeThemePackagesRef.current
          : [],
      });
      if (res.changed) {
        const addedLabels = [
          ...res.addedPackages,
          ...res.addedTikzLibraries.map((lib) => `tikz:${lib}`),
        ];
        if (addedLabels.length > 0) {
          useUiStore
            .getState()
            .setStatusMsg(`Paquets ajoutés auto : ${addedLabels.join(", ")}`);
        }
      }
      const uiLang = useUiStore.getState().uiLang;
      return ensureTheoremDefinitionsInSource(res.nextSource, uiLang);
    },
    [],
  );

  const resolveMasterForActiveDoc = useCallback(async (): Promise<ResolvedTexRoot> => {
    const docState = useDocumentStore.getState();
    const activePath = docState.doc.path;
    const activeContent = docState.doc.content;
    const openTabCandidates: TexRootCandidate[] = docState.openTabs
      .filter((t) => Boolean(t.doc.path))
      .map((t) => ({
        path: t.doc.path,
        content: t.doc.content,
      }));

    const projectCandidates: TexRootCandidate[] = [];
    const hasDirective = parseTexRootDirective(activeContent) !== null;
    if (
      activePath &&
      !hasDirective &&
      !docState.pinnedRootPath &&
      !hasUncommentedDocumentClass(activeContent) &&
      isTauriRuntime()
    ) {
      const dirsToScan: string[] = [];
      const curDir = dirnameOf(activePath);
      if (curDir) dirsToScan.push(curDir);
      const parentDir = curDir ? dirnameOf(curDir) : "";
      if (parentDir && !sameFsPath(parentDir, curDir)) {
        dirsToScan.push(parentDir);
      }

      const rawPaths: string[] = [];
      for (const dir of dirsToScan) {
        try {
          const [, entries] = await listDirectory(dir);
          for (const entry of entries) {
            if (
              entry.isTex &&
              !sameFsPath(entry.path, activePath) &&
              !openTabCandidates.some((c) => sameFsPath(c.path, entry.path)) &&
              !rawPaths.some((p) => sameFsPath(p, entry.path))
            ) {
              rawPaths.push(entry.path);
            }
          }
        } catch {
          // Scan optionnel non bloquant
        }
      }

      rawPaths.sort(
        (a, b) =>
          scoreMasterFileName(basenameOf(a)) -
            scoreMasterFileName(basenameOf(b)) ||
          a.localeCompare(b),
      );

      for (const candidatePath of rawPaths.slice(0, 8)) {
        try {
          const loaded = await openTexDocument(candidatePath);
          projectCandidates.push({
            path: loaded.path,
            content: loaded.content,
            hasDocumentClass: hasUncommentedDocumentClass(loaded.content),
          });
        } catch {
          // Ignore les fichiers illisibles
        }
      }
    }

    return resolveTexRoot({
      activePath,
      activeContent,
      pinnedRootPath: docState.pinnedRootPath,
      openTabs: openTabCandidates,
      projectCandidates,
    });
  }, []);

  const runCompilation = useCallback(
    async (
      mode: CompileMode,
      overrideDoc?: {
        path: string;
        content: string;
        ephemeralThemeTex?: string | null;
      },
    ) => {
      const ui = useUiStore.getState();
      if (!isTauriRuntime()) {
        if (mode === "full") {
          ui.setErrorMsg("La compilation nécessite la fenêtre bureau Tauri.");
        }
        return;
      }

      const docState = useDocumentStore.getState();
      const themeState = useThemeStore.getState();
      const compilerState = useCompilerStore.getState();

      const reqSeq = ++compileReqSeqRef.current;
      let targetPath = overrideDoc ? overrideDoc.path : docState.doc.path;
      let targetContent = overrideDoc
        ? overrideDoc.content
        : docState.doc.content;
      const effectiveEphemeralThemeTex =
        overrideDoc && "ephemeralThemeTex" in overrideDoc
          ? (overrideDoc.ephemeralThemeTex ?? null)
          : (themeState.ephemeralTheme?.themeTex ?? null);
      const extraEphemeralFiles: Record<string, string> = {};
      let missingDocClassNotice: string | null = null;
      let targetIsActiveTab =
        !overrideDoc ||
        sameFsPath(overrideDoc.path, docState.doc.path) ||
        (!overrideDoc.path && !docState.doc.path);
      let masterIsReadonlyCorpus = docState.doc.isReadonlyCorpus;

      if (!overrideDoc) {
        const resolvedMaster = await resolveMasterForActiveDoc();
        if (reqSeq !== compileReqSeqRef.current) {
          return;
        }
        if (resolvedMaster.missingDocumentClassWarning) {
          missingDocClassNotice =
            "Attention : aucun \\documentclass détecté — définissez % !TEX root ou épinglez le maître.";
        }

        const isExternalMaster =
          Boolean(resolvedMaster.path) &&
          !sameFsPath(resolvedMaster.path, docState.doc.path);

        if (isExternalMaster) {
          targetIsActiveTab = false;
          targetPath = resolvedMaster.path;
          const masterDir = dirnameOf(resolvedMaster.path);
          const openMasterTab = useDocumentStore
            .getState()
            .openTabs.find((t) => sameFsPath(t.doc.path, resolvedMaster.path));

          if (openMasterTab) {
            targetContent = openMasterTab.doc.content;
            masterIsReadonlyCorpus = openMasterTab.doc.isReadonlyCorpus;
          } else {
            try {
              const loadedMaster = await openTexDocument(resolvedMaster.path);
              targetContent = loadedMaster.content;
              masterIsReadonlyCorpus = loadedMaster.isReadonlyCorpus;
            } catch (err) {
              if (reqSeq === compileReqSeqRef.current) {
                ui.setErrorMsg(
                  `Fichier maître introuvable (${resolvedMaster.path}) : ${String(err)}`,
                );
                ui.setStatusMsg("Compilation annulée : document maître introuvable.");
              }
              return;
            }
          }

          if (mode === "full" && masterDir) {
            const latestTabs = useDocumentStore.getState().openTabs;
            for (const tab of latestTabs) {
              if (!tab.isDirty || !tab.doc.path || tab.doc.isReadonlyCorpus) {
                continue;
              }
              const belongsToProject =
                sameFsPath(tab.doc.path, resolvedMaster.path) ||
                isFileInProjectDir(masterDir, tab.doc.path);
              if (!belongsToProject) continue;
              try {
                const saved = await saveTexDocument({
                  path: tab.doc.path,
                  content: tab.doc.content,
                  lineEnding: tab.doc.lineEnding,
                  hasBom: tab.doc.hasBom,
                });
                useDocumentStore.getState().updateTabAfterSave(tab.id, {
                  path: saved.path,
                  fileName: basenameOf(saved.path) || tab.doc.fileName,
                  sha256: saved.sha256,
                  savedContent: tab.doc.content,
                });
              } catch (saveErr) {
                if (reqSeq === compileReqSeqRef.current) {
                  ui.setErrorMsg(
                    `Impossible d'enregistrer ${tab.doc.fileName} avant compilation : ${String(saveErr)}`,
                  );
                }
                return;
              }
            }
          } else if (mode === "live" && masterDir) {
            const latestTabs = useDocumentStore.getState().openTabs;
            for (const tab of latestTabs) {
              if (!tab.isDirty || !tab.doc.path) continue;
              if (sameFsPath(tab.doc.path, resolvedMaster.path)) continue;
              const rel = relativePathWithinDir(masterDir, tab.doc.path);
              if (rel) {
                extraEphemeralFiles[rel] = tab.doc.content;
              }
            }
          }
        }
      }

      if (!masterIsReadonlyCorpus && targetIsActiveTab) {
        const preStats = analyzeDocumentLanguages(targetContent);
        if (
          preStats.hasArabic &&
          !preStats.usesThemeInput &&
          (!preStats.hasCustomLangSetup ||
            preStats.hasManagedBlock ||
            preStats.hasManualBabelWithoutArabic)
        ) {
          const activeDocFont =
            themeState.activeThemeConfig?.fonts.main ||
            LATEX_ORIGINAL_MAIN_FONT;
          const activeArabicFont =
            themeState.activeThemeConfig?.fonts.arabic ||
            preStats.managedArabicFont ||
            themeState.fontsCatalog?.arabicFonts[0] ||
            "Amiri";
          const syncedBeforeCompile = syncBilingualPreamble(targetContent, {
            mode: docState.bilingualMode,
            arabicFont: activeArabicFont,
            latinFont: activeDocFont,
            digits: docState.arabicDigits,
          });
          if (syncedBeforeCompile !== targetContent) {
            targetContent = syncedBeforeCompile;
            if (!overrideDoc || overrideDoc.content === docState.doc.content) {
              skipNextLiveDebounceRef.current = true;
              docState.setDoc((prev) =>
                prev.content === targetContent
                  ? prev
                  : { ...prev, content: targetContent },
              );
            }
          }
        }

        const withAutoPkgs = applyAutoPackages(targetContent, false);
        if (withAutoPkgs !== targetContent) {
          targetContent = withAutoPkgs;
          if (!overrideDoc || overrideDoc.content === docState.doc.content) {
            skipNextLiveDebounceRef.current = true;
            docState.setDoc((prev) =>
              prev.content === targetContent
                ? prev
                : { ...prev, content: targetContent },
            );
          }
        }
      }

      const compileSnapshot: CompileSnapshot = {
        masterPath: targetPath,
        content: targetContent,
        ephemeralThemeTex: effectiveEphemeralThemeTex,
        engineChoice: compilerState.engineChoice,
      };
      inFlightSnapshotRef.current = compileSnapshot;

      const effectiveEngine =
        compilerState.engineChoice === "auto"
          ? previewDetectedEngine(targetContent)
          : compilerState.engineChoice;

      ui.setErrorMsg(null);
      compilerState.setIsCompiling(true);
      const targetLabel = targetPath ? ` · ${basenameOf(targetPath)}` : "";
      ui.setStatusMsg(
        missingDocClassNotice ??
          (mode === "live"
            ? `Aperçu direct (${effectiveEngine}${targetLabel})…`
            : `Compilation complète (${effectiveEngine}${targetLabel})…`),
      );

      try {
        const docState = useDocumentStore.getState();
        const ephMap: Record<string, string> = { ...docState.ephemeralVisualPages };
        // Auto-persist any pending memory logos (wathiqa-pending://) before compiling F7
        let effectiveTargetContent = targetContent;
        if (targetPath && !masterIsReadonlyCorpus && isTauriRuntime()) {
          if (effectiveTargetContent.includes(PENDING_VISUAL_IMAGE_PREFIX)) {
            const matches = Array.from(
              new Set(effectiveTargetContent.match(/wathiqa-pending:\/\/[^\s}\]]+/g) ?? []),
            );
            for (const pendingSrc of matches) {
              const rec = getPendingVisualImage(pendingSrc);
              if (!rec) continue;
              try {
                const imported = await importProjectImageBytes({
                  projectTexPath: targetPath,
                  fileName: rec.fileName,
                  bytes: rec.bytes,
                });
                effectiveTargetContent = effectiveTargetContent
                  .split(pendingSrc)
                  .join(imported.latexPath);
              } catch {
                // non-blocking
              }
            }
            if (effectiveTargetContent !== targetContent) {
              docState.setDoc((prev) => ({ ...prev, content: effectiveTargetContent }));
            }
          }
          for (const rawSpec of Object.values(docState.ephemeralVisualSpecs)) {
            const hasPending = rawSpec.elements.some(
              (el) => el.type === "image" && el.src.startsWith("wathiqa-pending://"),
            );
            if (!hasPending) continue;
            const newRelPath = getVisualPageTexRelPath(rawSpec.id, targetPath);
            const legacyRelPath = getVisualPageTexRelPath(rawSpec.id);
            if (
              ephMap[newRelPath]?.includes("% wathiqa-custom-cover") ||
              ephMap[legacyRelPath]?.includes("% wathiqa-custom-cover")
            ) {
              continue;
            }
            try {
              const { spec, persistedCount } = await persistPendingImagesInSpec(
                targetPath,
                rawSpec,
              );
              if (persistedCount > 0) {
                const generatedLatex = transpileVisualPageToLatex(spec);
                ephMap[newRelPath] = generatedLatex;
                docState.setEphemeralVisualPage(newRelPath, generatedLatex, spec);
                await saveProjectVisualPage({
                  projectTexPath: targetPath,
                  spec,
                  forceOverwriteManual: false,
                }).catch(() => {});
              }
            } catch {
              // Non-blocking fallback
            }
          }
        }
        const ephBib = docState.ephemeralBibTex;
        const perDocThemeRel = getThemeTexRelPath(targetPath || docState.doc.fileName);
        const mergedEph: Record<string, string> = {
          ...ephMap,
          ...extraEphemeralFiles,
          ...(effectiveEphemeralThemeTex && effectiveEphemeralThemeTex.trim().length > 0
            ? { [perDocThemeRel]: effectiveEphemeralThemeTex }
            : {}),
          ...(ephBib && ephBib.trim().length > 0
            ? { "references.bib": ephBib }
            : {}),
        };
        const ephFiles = Object.keys(mergedEph).length > 0 ? mergedEph : null;
        const res = await compileTexDocument({
          path: targetPath || null,
          content: effectiveTargetContent,
          engineChoice: compilerState.engineChoice,
          mode,
          cursorLine: targetIsActiveTab
            ? useDocumentStore.getState().cursor.line
            : undefined,
          ephemeralThemeTex: effectiveEphemeralThemeTex,
          ephemeralFiles: ephFiles,
          allowShellEscape: masterIsReadonlyCorpus
            ? false
            : compilerState.allowShellEscape,
          customTexBinDir: compilerState.customTexBinDir || null,
        });

        if (reqSeq !== compileReqSeqRef.current || res.status === "cancelled") {
          return;
        }

        const nextCompiler = useCompilerStore.getState();
        nextCompiler.setLastCompile(res);
        nextCompiler.setLastCompiledMasterPath(targetPath || null);
        if (res.status === "success") {
          lastCompiledSnapshotRef.current = compileSnapshot;
          useUiStore
            .getState()
            .setStatusMsg(
              missingDocClassNotice
                ? `${missingDocClassNotice} (${formatAccelerationLabel(res)} · ${(res.durationMs / 1000).toFixed(2)} s)`
                : `${formatAccelerationLabel(res)} prêt en ${(res.durationMs / 1000).toFixed(2)} s (${res.engine}${targetLabel})`,
            );
        } else if (res.status === "partial") {
          lastCompiledSnapshotRef.current = compileSnapshot;
          const warnCount = res.diagnostics.length;
          useUiStore
            .getState()
            .setStatusMsg(
              `${formatAccelerationLabel(res)} · ${warnCount} avertissement(s) (${(res.durationMs / 1000).toFixed(2)} s · ${res.engine}${targetLabel})`,
            );
        } else {
          useUiStore
            .getState()
            .setStatusMsg(
              `Erreur TeX (${res.engine} · ${(res.durationMs / 1000).toFixed(2)} s)`,
            );
        }
      } catch (err) {
        if (reqSeq === compileReqSeqRef.current) {
          useUiStore.getState().setErrorMsg(String(err));
          useUiStore
            .getState()
            .setStatusMsg("Erreur lors de l'exécution du compilateur.");
        }
      } finally {
        if (reqSeq === compileReqSeqRef.current) {
          inFlightSnapshotRef.current = null;
          useCompilerStore.getState().setIsCompiling(false);
        }
      }
    },
    [applyAutoPackages, resolveMasterForActiveDoc],
  );

  useEffect(() => {
    if (skipNextLiveDebounceRef.current) {
      skipNextLiveDebounceRef.current = false;
      return;
    }
    if (!livePreviewEnabled || !isTauriRuntime() || showWelcomeScreen) {
      return;
    }
    const detectedEngine =
      engineChoice === "auto"
        ? previewDetectedEngine(docContent)
        : engineChoice;
    const delayMs = getLiveDebounceMs(detectedEngine);
    const timer = window.setTimeout(() => {
      void runCompilation("live");
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    docContent,
    activeThemeConfig,
    ephemeralThemeTex,
    engineChoice,
    livePreviewEnabled,
    showWelcomeScreen,
    runCompilation,
  ]);

  useEffect(() => {
    if (
      hasAutoOpenedPdfRef.current ||
      showWelcomeScreen ||
      !isTauriRuntime() ||
      !livePreviewEnabled
    ) {
      return;
    }
    const hasTex = Boolean(
      texEnvInfo?.pdflatex.found ||
        texEnvInfo?.lualatex.found ||
        texEnvInfo?.xelatex.found,
    );
    if (!hasTex) {
      return;
    }
    hasAutoOpenedPdfRef.current = true;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    if (vw >= 1040 && !useUiStore.getState().showPdfViewer) {
      useUiStore.getState().setShowPdfViewer(true);
    }
    void runCompilation("live");
  }, [showWelcomeScreen, livePreviewEnabled, texEnvInfo, runCompilation]);

  const handleCancelCompile = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      compileReqSeqRef.current++;
      await cancelTexCompilation();
      useCompilerStore.getState().setIsCompiling(false);
      useUiStore.getState().setStatusMsg("Compilation arrêtée.");
    } catch (err) {
      useUiStore.getState().setErrorMsg(String(err));
    }
  }, []);

  const requestCleanAuxPreview = useCallback(async () => {
    const ui = useUiStore.getState();
    const t = UI_TRANSLATIONS[ui.uiLang];
    if (!isTauriRuntime()) {
      ui.setStatusMsg(t.cleanAuxBrowserNotice);
      return;
    }
    const targetPath =
      useCompilerStore.getState().lastCompiledMasterPath ||
      useDocumentStore.getState().doc.path;
    if (!targetPath) {
      ui.setStatusMsg(t.cleanAuxNoSavedFile);
      return;
    }
    const projectDir = dirnameOf(targetPath);
    const masterStem = basenameOf(targetPath).replace(/\.tex$/i, "") || null;
    try {
      ui.setErrorMsg(null);
      const res = await cleanAuxFiles({
        projectDir,
        masterStem,
        dryRun: true,
      });
      if (res.files.length === 0) {
        ui.setStatusMsg(t.cleanAuxEmptyStatus);
        return;
      }
      setCleanAuxPreview({
        projectDir,
        masterStem,
        files: res.files,
        totalBytes: res.totalBytes,
      });
    } catch (err) {
      ui.setErrorMsg(String(err));
    }
  }, []);

  const confirmCleanAux = useCallback(
    async (onAfterClean?: (dir: string) => Promise<void>) => {
      if (!cleanAuxPreview || isCleaningAux) return;
      const ui = useUiStore.getState();
      const t = UI_TRANSLATIONS[ui.uiLang];
      setIsCleaningAux(true);
      try {
        const res = await cleanAuxFiles({
          projectDir: cleanAuxPreview.projectDir,
          masterStem: cleanAuxPreview.masterStem,
          dryRun: false,
        });
        const targetDir = cleanAuxPreview.projectDir;
        setCleanAuxPreview(null);
        lastCompiledSnapshotRef.current = null;
        const compilerStore = useCompilerStore.getState();
        if (compilerStore.lastCompile && compilerStore.synctexPath) {
          compilerStore.setLastCompile({
            ...compilerStore.lastCompile,
            synctexPath: null,
          });
        }
        await onAfterClean?.(targetDir);
        ui.setStatusMsg(
          `${t.cleanAuxDoneStatus} : ${res.deletedCount} fichier(s) (${formatBytesCompact(res.totalBytes)}).`,
        );
      } catch (err) {
        ui.setErrorMsg(String(err));
      } finally {
        setIsCleaningAux(false);
      }
    },
    [cleanAuxPreview, isCleaningAux],
  );

  const cancelCleanAux = useCallback(() => {
    setCleanAuxPreview(null);
  }, []);

  const handleForwardSyncLine = useCallback(async (targetLine?: number) => {
    const synctexPath = useCompilerStore.getState().synctexPath;
    if (!synctexPath) {
      if (targetLine === undefined) {
        useUiStore
          .getState()
          .setStatusMsg(
            "Compilez d'abord le document pour utiliser SyncTeX (F7).",
          );
      }
      return;
    }
    const cursor = useDocumentStore.getState().cursor;
    const ln = targetLine ?? cursor.line;
    try {
      const rect = await synctexForward({
        synctexPath,
        line: ln,
        column: targetLine ? 1 : cursor.column,
      });
      pdfPreviewRef.current?.highlightAndCenterRect(rect);
      useUiStore
        .getState()
        .setStatusMsg(`SyncTeX : L${ln} → PDF page ${rect.page}`);
    } catch (err) {
      useUiStore.getState().setStatusMsg(String(err));
    }
  }, [pdfPreviewRef]);

  const jumpToSourceLine = useCallback(
    (lineNumber: number, flashHighlight = true) => {
      const view = useUiStore.getState().workspaceView;
      if (view === "code-split") {
        editorRef.current?.jumpToLine(lineNumber, flashHighlight);
      } else if (view === "pdf-full") {
        useUiStore.getState().setWorkspaceView("visual-word");
        window.setTimeout(
          () => visualEditorRef.current?.jumpToLine(lineNumber),
          45,
        );
      } else {
        visualEditorRef.current?.jumpToLine(lineNumber);
      }
    },
    [editorRef, visualEditorRef],
  );

  const handleBackwardSync = useCallback(
    async (
      page: number,
      xPt: number,
      yPt: number,
      onOpenFile: (filePath: string) => Promise<void>,
    ) => {
      const compilerState = useCompilerStore.getState();
      const synctexPath = compilerState.synctexPath;
      if (!synctexPath) {
        return;
      }
      const activeDocPath = useDocumentStore.getState().doc.path;
      const masterPath =
        compilerState.lastCompiledMasterPath || activeDocPath || null;
      try {
        const loc = await synctexBackward({
          synctexPath,
          userTexPath: masterPath,
          page,
          xPt,
          yPt,
        });
        const resolvedTargetPath = resolveSyncTexTargetPath(
          loc.filePath,
          masterPath,
        );
        const currentDocPath = useDocumentStore.getState().doc.path;
        if (
          resolvedTargetPath &&
          !sameFsPath(resolvedTargetPath, currentDocPath)
        ) {
          await onOpenFile(resolvedTargetPath);
          window.setTimeout(() => {
            jumpToSourceLine(loc.line, true);
          }, 50);
        } else {
          jumpToSourceLine(loc.line, true);
        }
        const label = resolvedTargetPath
          ? `${basenameOf(resolvedTargetPath)}:${loc.line}`
          : `ligne ${loc.line}`;
        useUiStore
          .getState()
          .setStatusMsg(`SyncTeX : PDF page ${page} → ${label}`);
      } catch (err) {
        useUiStore.getState().setStatusMsg(String(err));
      }
    },
    [jumpToSourceLine],
  );

  const handleApplyDiagnosticFix = useCallback(
    (fix: QuickFix, targetLine: number | null) => {
      const docState = useDocumentStore.getState();
      const updated = applyQuickFixToSource(docState.doc.content, fix);
      skipNextLiveDebounceRef.current = true;
      docState.setDoc((prev) => ({ ...prev, content: updated }));
      if (targetLine !== null) {
        window.setTimeout(() => {
          jumpToSourceLine(targetLine, true);
        }, 20);
      }
      useUiStore
        .getState()
        .setStatusMsg("Correctif appliqué — recompilation de vérification…");
      void runCompilation("full", { path: docState.doc.path, content: updated });
    },
    [jumpToSourceLine, runCompilation],
  );

  const handleInstallMissingPackage = useCallback(
    async (rawName: string) => {
      const compiler = useCompilerStore.getState();
      const cleanName = normalizePackageInstallName(rawName);
      if (!cleanName || compiler.installingPackage !== null) {
        return;
      }
      compiler.setInstallingPackage(cleanName);
      compiler.setInstallFeedback(null);
      useUiStore
        .getState()
        .setStatusMsg(`Installation du paquet « ${cleanName} »…`);
      try {
        const res = await installMissingPackage(
          cleanName,
          compiler.customTexBinDir || null,
        );
        useCompilerStore.getState().setInstallFeedback({
          pkg: res.packageName || cleanName,
          success: res.success,
          message:
            res.output ||
            (res.success ? "Paquet installé." : "Échec d'installation."),
          commandDisplay: res.commandDisplay,
        });
        if (res.success) {
          await refreshTexEnvironment(
            useCompilerStore.getState().customTexBinDir,
            useDocumentStore.getState().doc.path || null,
            true,
          );
          useUiStore
            .getState()
            .setStatusMsg(`Paquet « ${cleanName} » installé — recompilation…`);
          void runCompilation("full");
        } else {
          useUiStore
            .getState()
            .setStatusMsg(
              `Installation « ${cleanName} » non aboutie (${res.manager}).`,
            );
        }
      } catch (err) {
        useCompilerStore.getState().setInstallFeedback({
          pkg: cleanName,
          success: false,
          message: String(err),
        });
        useUiStore
          .getState()
          .setStatusMsg(`Erreur installation « ${cleanName} ».`);
      } finally {
        useCompilerStore.getState().setInstallingPackage(null);
      }
    },
    [refreshTexEnvironment, runCompilation],
  );

  const handleExportPdfDownload = useCallback(async () => {
    const compiler = useCompilerStore.getState();
    const doc = useDocumentStore.getState().doc;
    if (!compiler.lastCompile?.pdfPath) {
      useUiStore.getState().setShowPdfViewer(true);
      await runCompilation("full");
      return;
    }
    try {
      const bytes = await readCompiledPdfBytes(compiler.lastCompile.pdfPath);
      const u8 = new Uint8Array(bytes);
      compiler.setPdfBytes(u8);
      const defaultName = doc.fileName.replace(/\.tex$/i, "") + ".pdf";
      const res = await saveExportedBinary({
        defaultName,
        initialDir: doc.path ? dirnameOf(doc.path) : null,
        filterName: "PDF Document",
        filterExt: "pdf",
        mimeType: "application/pdf",
        bytes: u8,
      });
      useUiStore
        .getState()
        .setStatusMsg(
          res.saved
            ? `PDF exporté : ${res.path ?? defaultName}`
            : "Export PDF annulé.",
        );
    } catch (err) {
      useUiStore.getState().setErrorMsg(`Export PDF impossible : ${String(err)}`);
    }
  }, [runCompilation]);

  const handleExportPdfA = useCallback(async () => {
    const compiler = useCompilerStore.getState();
    const doc = useDocumentStore.getState().doc;
    const ui = useUiStore.getState();

    if (!isTauriRuntime()) {
      ui.setErrorMsg("Export PDF/A disponible dans l'application bureau Tauri.");
      return;
    }

    ui.setErrorMsg(null);
    ui.setStatusMsg("Génération PDF/A-2b en cours…");

    try {
      const bundle = preparePdfABundle(doc.content);
      const detectedEngine =
        compiler.engineChoice === "auto"
          ? previewDetectedEngine(bundle.texSource)
          : compiler.engineChoice;
      const projectDir = doc.path
        ? doc.path.replace(/[/\\][^/\\]+$/, "")
        : null;

      const res = await exportPdfADocument({
        texSource: bundle.texSource,
        xmpdataContent: bundle.xmpDataContent,
        engine: detectedEngine,
        projectDir,
        fallbackPdfPath: compiler.lastCompile?.pdfPath ?? null,
        customBinDir: compiler.customTexBinDir || null,
      });

      if (!res.success || !res.pdfPath) {
        ui.setErrorMsg(res.errorSummary ?? "Échec de l'export PDF/A.");
        return;
      }

      const bytes = await readCompiledPdfBytes(res.pdfPath);
      const u8 = new Uint8Array(bytes);
      const defaultName = doc.fileName.replace(/\.tex$/i, "") + "-PDFA.pdf";
      const saved = await saveExportedBinary({
        defaultName,
        initialDir: projectDir,
        filterName: "PDF/A Document",
        filterExt: "pdf",
        mimeType: "application/pdf",
        bytes: u8,
      });
      ui.setStatusMsg(
        saved.saved
          ? `PDF/A-2b exporté (${res.method}, ${res.durationMs} ms) : ${saved.path ?? defaultName}`
          : "Export PDF/A annulé.",
      );
    } catch (err) {
      ui.setErrorMsg(`Export PDF/A impossible : ${String(err)}`);
    }
  }, []);

  const switchWorkspaceView = useCallback(
    (nextView: WorkspaceViewMode) => {
      useUiStore.getState().setWorkspaceView(nextView);
      if (
        (nextView === "pdf-full" || nextView === "code-split") &&
        isTauriRuntime()
      ) {
        const docContentNow = useDocumentStore.getState().doc.content;
        const activeDocPath = useDocumentStore.getState().doc.path;
        const curEph = useThemeStore.getState().ephemeralTheme?.themeTex ?? null;
        const compiler = useCompilerStore.getState();
        const matchesSnapshot = (snap: CompileSnapshot | null) =>
          Boolean(
            snap &&
              snap.masterPath === activeDocPath &&
              snap.content === docContentNow &&
              snap.ephemeralThemeTex === curEph &&
              snap.engineChoice === compiler.engineChoice,
          );
        const alreadyUpToDate =
          matchesSnapshot(lastCompiledSnapshotRef.current) ||
          matchesSnapshot(inFlightSnapshotRef.current);

        if (
          !alreadyUpToDate &&
          (!compiler.isCompiling ||
            !matchesSnapshot(inFlightSnapshotRef.current))
        ) {
          void runCompilation(compiler.lastCompile ? "live" : "full");
        }
      }
    },
    [runCompilation],
  );

  const resetCompileSnapshots = useCallback(() => {
    lastCompiledSnapshotRef.current = null;
    inFlightSnapshotRef.current = null;
    const compiler = useCompilerStore.getState();
    compiler.setLastCompile(null);
    compiler.setLastCompiledMasterPath(null);
    compiler.setPdfBytes(null);
  }, []);

  return useMemo(
    () => ({
      skipNextLiveDebounceRef,
      lastCompiledSnapshotRef,
      inFlightSnapshotRef,
      cleanAuxPreview,
      isCleaningAux,
      applyAutoPackages,
      refreshTexEnvironment,
      runCompilation,
      handleCancelCompile,
      requestCleanAuxPreview,
      confirmCleanAux,
      cancelCleanAux,
      handleForwardSyncLine,
      jumpToSourceLine,
      handleBackwardSync,
      handleApplyDiagnosticFix,
      handleInstallMissingPackage,
      handleExportPdfDownload,
      handleExportPdfA,
      switchWorkspaceView,
      resetCompileSnapshots,
    }),
    [
      applyAutoPackages,
      cancelCleanAux,
      cleanAuxPreview,
      confirmCleanAux,
      handleApplyDiagnosticFix,
      handleBackwardSync,
      handleCancelCompile,
      handleExportPdfDownload,
      handleExportPdfA,
      handleForwardSyncLine,
      handleInstallMissingPackage,
      isCleaningAux,
      jumpToSourceLine,
      refreshTexEnvironment,
      requestCleanAuxPreview,
      resetCompileSnapshots,
      runCompilation,
      switchWorkspaceView,
    ],
  );
}
