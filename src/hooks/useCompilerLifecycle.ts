import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  LATEX_ORIGINAL_MAIN_FONT,
  preparePdfABundle,
  resolveAndInjectAutoPackages,
  transpileThemeToLatex,
} from "../../packages/transpilers/index.ts";
import {
  cancelTexCompilation,
  type CompileMode,
  compileTexDocument,
  type EngineChoice,
  exportPdfADocument,
  formatAccelerationLabel,
  LIVE_DEBOUNCE_MS,
  previewDetectedEngine,
} from "../compilerClient.ts";
import { applyQuickFixToSource, type QuickFix } from "../diagnosticsClient.ts";
import type { CodeMirrorHandle } from "../editor/CodeMirrorPane.tsx";
import {
  analyzeDocumentLanguages,
  syncBilingualPreamble,
} from "../editor/visual/latexBilingual.ts";
import type { WordVisualEditorHandle } from "../editor/visual/WordVisualEditor.tsx";
import { isTauriRuntime, readCompiledPdfBytes } from "../fsClient.ts";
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
  content: string;
  ephemeralThemeTex: string | null;
  engineChoice: EngineChoice;
}

export interface UseCompilerLifecycleParams {
  editorRef: MutableRefObject<CodeMirrorHandle | null>;
  visualEditorRef: MutableRefObject<WordVisualEditorHandle | null>;
  pdfPreviewRef: MutableRefObject<PdfPreviewHandle | null>;
}

export interface CompilerLifecycleApi {
  skipNextLiveDebounceRef: MutableRefObject<boolean>;
  lastCompiledSnapshotRef: MutableRefObject<CompileSnapshot | null>;
  inFlightSnapshotRef: MutableRefObject<CompileSnapshot | null>;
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
  const lastCompiledSnapshotRef = useRef<CompileSnapshot | null>(null);
  const inFlightSnapshotRef = useRef<CompileSnapshot | null>(null);
  const activeThemePackagesRef = useRef<readonly string[]>([]);

  const docContent = useDocumentStore((s) => s.doc.content);
  const activeThemeConfig = useThemeStore((s) => s.activeThemeConfig);
  const customTexBinDir = useCompilerStore((s) => s.customTexBinDir);
  const livePreviewEnabled = useCompilerStore((s) => s.livePreviewEnabled);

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
      return res.nextSource;
    },
    [],
  );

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
      const targetPath = overrideDoc ? overrideDoc.path : docState.doc.path;
      let targetContent = overrideDoc
        ? overrideDoc.content
        : docState.doc.content;
      const effectiveEphemeralThemeTex =
        overrideDoc && "ephemeralThemeTex" in overrideDoc
          ? (overrideDoc.ephemeralThemeTex ?? null)
          : (themeState.ephemeralTheme?.themeTex ?? null);

      if (!docState.doc.isReadonlyCorpus) {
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
      ui.setStatusMsg(
        mode === "live"
          ? `Aperçu direct (${effectiveEngine})…`
          : `Compilation complète (${effectiveEngine})…`,
      );

      try {
        const ephMap = useDocumentStore.getState().ephemeralVisualPages;
        const ephFiles = Object.keys(ephMap).length > 0 ? ephMap : null;
        const res = await compileTexDocument({
          path: targetPath || null,
          content: targetContent,
          engineChoice: compilerState.engineChoice,
          mode,
          cursorLine: useDocumentStore.getState().cursor.line,
          ephemeralThemeTex: effectiveEphemeralThemeTex,
          ephemeralFiles: ephFiles,
          allowShellEscape: docState.doc.isReadonlyCorpus
            ? false
            : compilerState.allowShellEscape,
          customTexBinDir: compilerState.customTexBinDir || null,
        });

        if (reqSeq !== compileReqSeqRef.current || res.status === "cancelled") {
          return;
        }

        useCompilerStore.getState().setLastCompile(res);
        if (res.status === "success") {
          lastCompiledSnapshotRef.current = compileSnapshot;
          useUiStore
            .getState()
            .setStatusMsg(
              `${formatAccelerationLabel(res)} prêt en ${(res.durationMs / 1000).toFixed(2)} s (${res.engine})`,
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
    [applyAutoPackages],
  );

  useEffect(() => {
    if (skipNextLiveDebounceRef.current) {
      skipNextLiveDebounceRef.current = false;
      return;
    }
    if (!livePreviewEnabled || !isTauriRuntime()) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runCompilation("live");
    }, LIVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [docContent, livePreviewEnabled, runCompilation]);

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
      const synctexPath = useCompilerStore.getState().synctexPath;
      if (!synctexPath) {
        return;
      }
      const docPath = useDocumentStore.getState().doc.path;
      try {
        const loc = await synctexBackward({
          synctexPath,
          userTexPath: docPath || null,
          page,
          xPt,
          yPt,
        });
        if (!loc.isCurrentDocument && loc.filePath) {
          await onOpenFile(loc.filePath);
          window.setTimeout(() => {
            jumpToSourceLine(loc.line, true);
          }, 40);
        } else {
          jumpToSourceLine(loc.line, true);
        }
        useUiStore
          .getState()
          .setStatusMsg(`SyncTeX : PDF page ${page} → ligne ${loc.line}`);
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
      const blob = new Blob([u8.buffer as ArrayBuffer], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.fileName.replace(/\.tex$/i, "") + ".pdf";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      useUiStore.getState().setStatusMsg("PDF exporté avec succès.");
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
      const blob = new Blob([u8.buffer as ArrayBuffer], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.fileName.replace(/\.tex$/i, "") + "-PDFA.pdf";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      ui.setStatusMsg(
        `PDF/A-2b exporté (${res.method}, ${res.durationMs} ms).`,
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
        const curEph = useThemeStore.getState().ephemeralTheme?.themeTex ?? null;
        const compiler = useCompilerStore.getState();
        const matchesSnapshot = (snap: CompileSnapshot | null) =>
          Boolean(
            snap &&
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
    useCompilerStore.getState().setLastCompile(null);
    useCompilerStore.getState().setPdfBytes(null);
  }, []);

  return useMemo(
    () => ({
      skipNextLiveDebounceRef,
      lastCompiledSnapshotRef,
      inFlightSnapshotRef,
      applyAutoPackages,
      refreshTexEnvironment,
      runCompilation,
      handleCancelCompile,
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
      handleApplyDiagnosticFix,
      handleBackwardSync,
      handleCancelCompile,
      handleExportPdfDownload,
      handleExportPdfA,
      handleForwardSyncLine,
      handleInstallMissingPackage,
      jumpToSourceLine,
      refreshTexEnvironment,
      resetCompileSnapshots,
      runCompilation,
      switchWorkspaceView,
    ],
  );
}
