import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  createThemePreset,
  ensureLatexPackages,
  parseFiguresInSource,
  parseThemeConfig,
  serializeThemeConfig,
  type ThemeDocumentKind,
  transpileThemeToLatex,
  updateIncludegraphicsWidthAtLine,
  type WathiqaThemeConfig,
} from "../packages/transpilers/index.ts";
import {
  type DirEntryItem,
  isSupportedGraphicPath,
  isTauriRuntime,
  type LineEnding,
  listDirectory,
  openTexDocument,
  parentDirectoryOf,
  saveTexDocument,
  type TexDocument,
} from "./fsClient.ts";
import {
  cancelTexCompilation,
  type CompileMode,
  type CompileResult,
  compileTexDocument,
  type EngineChoice,
  formatAccelerationLabel,
  LIVE_DEBOUNCE_MS,
  previewDetectedEngine,
} from "./compilerClient.ts";
import {
  type CodeMirrorHandle,
  CodeMirrorPane,
  type CursorStatus,
} from "./editor/CodeMirrorPane.tsx";
import type { LatexCompletionProviderData } from "./editor/intellisense/latexCompletionExtension.ts";
import { extractLatexOutline } from "./editor/outline/latexOutline.ts";
import {
  countChaptersInSource,
  detectDocumentClassInfo,
  updateDocumentClassInSource,
  updatePreambleLineSpacingQuick,
  updatePreambleMarginsQuick,
  updatePreambleTitleMetadata,
} from "./editor/visual/latexDocumentActions.ts";
import type { DocumentLayoutUpdate } from "./editor/visual/WordRibbon.tsx";
import {
  analyzeDocumentLanguages,
  type ArabicDigitsMode,
  type BilingualDocMode,
  syncBilingualPreamble,
} from "./editor/visual/latexBilingual.ts";
import {
  WordVisualEditor,
  type WordVisualEditorHandle,
} from "./editor/visual/WordVisualEditor.tsx";
import {
  type PdfPreviewHandle,
  PdfPreviewPane,
} from "./preview/PdfPreviewPane.tsx";
import { synctexBackward, synctexForward } from "./synctexClient.ts";
import {
  applyQuickFixToSource,
  type QuickFix,
} from "./diagnosticsClient.ts";
import { ImageToolPanel } from "./panels/ImageToolPanel.tsx";
import { LatexOutlinePanel } from "./panels/LatexOutlinePanel.tsx";
import { TableEditorPanel } from "./panels/TableEditorPanel.tsx";
import {
  type AppliedThemePayload,
  ThemeStudioPanel,
} from "./panels/ThemeStudioPanel.tsx";
import {
  type PackageInstallFeedback,
  TexEnvPanel,
} from "./panels/TexEnvPanel.tsx";
import {
  buildFontOptionsList,
  buildVisualThemeCssVars,
  listSystemFonts,
  loadProjectTheme,
  prepareDocumentForTheme,
  saveProjectTheme,
  type SystemFontsCatalog,
} from "./themeClient.ts";
import {
  detectTexEnvironment,
  formatDistroBadge,
  indexLocalPackages,
  installMissingPackage,
  loadCustomTexBinDir,
  loadProjectShellEscape,
  type LocalPackageIndex,
  normalizePackageInstallName,
  type ProjectCompletionAssets,
  saveCustomTexBinDir,
  saveProjectShellEscape,
  scanProjectCompletionAssets,
  type TexEnvironmentInfo,
} from "./texEnvClient.ts";
import {
  formatUiMessage,
  getUiDirection,
  loadSavedUiLang,
  saveUiLang,
  UI_TRANSLATIONS,
  type UiLang,
} from "./i18n/translations.ts";

const DEFAULT_TEMPLATE = `% !TEX program = lualatex
\\documentclass[12pt,a4paper]{article}

\\usepackage{amsmath}
% Marges, polices et charte pilotables directement depuis l'onglet Thème

\\title{Nouveau document Wathiqa}
\\author{}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Écrivez votre contenu ici.

\\end{document}
`;

export type WorkspaceViewMode = "visual-word" | "pdf-full" | "code-split";

export function App() {
  const editorRef = useRef<CodeMirrorHandle | null>(null);
  const visualEditorRef = useRef<WordVisualEditorHandle | null>(null);
  const pdfPreviewRef = useRef<PdfPreviewHandle | null>(null);
  const compileReqSeqRef = useRef<number>(0);
  const cursorLineRef = useRef<number>(1);
  const cursorColRef = useRef<number>(1);
  const skipNextLiveDebounceRef = useRef<boolean>(true);
  const activeDocPathRef = useRef<string>("");
  const lastCompiledSnapshotRef = useRef<{
    content: string;
    ephemeralThemeTex: string | null;
    engineChoice: EngineChoice;
  } | null>(null);
  const inFlightSnapshotRef = useRef<{
    content: string;
    ephemeralThemeTex: string | null;
    engineChoice: EngineChoice;
  } | null>(null);

  const [docSessionId, setDocSessionId] = useState<number>(1);
  const [doc, setDoc] = useState<TexDocument>({
    path: "",
    fileName: "sans-titre.tex",
    content: DEFAULT_TEMPLATE,
    lineEnding: "LF",
    hasBom: false,
    sha256: "",
    hasWathiqaDir: false,
    wathiqaDir: null,
    isReadonlyCorpus: false,
  });
  const [savedContent, setSavedContent] = useState<string>(DEFAULT_TEMPLATE);
  const [cursor, setCursor] = useState<CursorStatus>({
    line: 1,
    column: 1,
    direction: "ltr",
  });
  const [engineChoice, setEngineChoice] = useState<EngineChoice>("auto");
  const [workspaceView, setWorkspaceView] =
    useState<WorkspaceViewMode>("visual-word");
  const [fontsCatalog, setFontsCatalog] = useState<SystemFontsCatalog | null>(
    null,
  );
  const [uiLang, setUiLang] = useState<UiLang>(() => loadSavedUiLang());
  const [livePreviewEnabled, setLivePreviewEnabled] = useState<boolean>(true);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [lastCompile, setLastCompile] = useState<CompileResult | null>(null);
  const [currentDir, setCurrentDir] = useState<string>("");
  const [entries, setEntries] = useState<DirEntryItem[]>([]);
  const [saveAsPath, setSaveAsPath] = useState<string>("");
  const [showSaveAs, setShowSaveAs] = useState<boolean>(false);
  const [showImageTool, setShowImageTool] = useState<boolean>(false);
  const [showTableEditor, setShowTableEditor] = useState<boolean>(false);
  const [showTexEnvModal, setShowTexEnvModal] = useState<boolean>(false);
  const [customTexBinDir, setCustomTexBinDir] = useState<string>(() =>
    loadCustomTexBinDir(),
  );
  const [texEnvInfo, setTexEnvInfo] = useState<TexEnvironmentInfo | null>(null);
  const [localPackageIndex, setLocalPackageIndex] =
    useState<LocalPackageIndex | null>(null);
  const [projectAssets, setProjectAssets] = useState<ProjectCompletionAssets>({
    bibEntries: [],
    images: [],
    texFiles: [],
  });
  const [allowShellEscape, setAllowShellEscape] = useState<boolean>(() =>
    loadProjectShellEscape(null),
  );
  const [installingPackage, setInstallingPackage] = useState<string | null>(
    null,
  );
  const [installFeedback, setInstallFeedback] =
    useState<PackageInstallFeedback | null>(null);
  const [sidebarTab, setSidebarTab] = useState<"files" | "outline" | "theme">(
    "files",
  );
  const [activeThemeConfig, setActiveThemeConfig] =
    useState<WathiqaThemeConfig | null>(null);
  const [bilingualMode, setBilingualMode] = useState<BilingualDocMode>("auto");
  const [arabicDigits, setArabicDigits] = useState<ArabicDigitsMode>("western");
  const [ephemeralTheme, setEphemeralTheme] = useState<{
    config: WathiqaThemeConfig;
    themeJson: string;
    themeTex: string;
  } | null>(null);
  const [droppedImages, setDroppedImages] = useState<string[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>(
    () => UI_TRANSLATIONS[loadSavedUiLang()].readyStatus,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = UI_TRANSLATIONS[uiLang];
  const uiDir = getUiDirection(uiLang);

  useEffect(() => {
    saveUiLang(uiLang);
    if (typeof document !== "undefined") {
      document.documentElement.dir = uiDir;
      document.documentElement.lang = uiLang;
    }
  }, [uiDir, uiLang]);

  cursorLineRef.current = cursor.line;
  cursorColRef.current = cursor.column;
  activeDocPathRef.current = doc.path;

  const bilingualStats = useMemo(
    () => analyzeDocumentLanguages(doc.content),
    [doc.content],
  );

  const effectiveMainLang =
    bilingualMode === "auto" ? bilingualStats.effectiveMainLang : bilingualMode;

  const availableFonts = useMemo(
    () =>
      buildFontOptionsList(
        fontsCatalog?.allFonts ?? ["FreeSerif", "FreeSans", "DejaVu Sans", "Liberation Serif", "Amiri"],
        activeThemeConfig?.fonts.main || "FreeSerif",
      ),
    [activeThemeConfig?.fonts.main, fontsCatalog?.allFonts],
  );

  const activeDocFont =
    activeThemeConfig?.fonts.main || availableFonts[0] || "FreeSerif";

  const availableArabicFonts = useMemo(
    () =>
      buildFontOptionsList(
        fontsCatalog?.arabicFonts ?? [
          "Amiri",
          "Noto Naskh Arabic",
          "Scheherazade New",
          "DejaVu Sans",
        ],
        activeThemeConfig?.fonts.arabic ||
          bilingualStats.managedArabicFont ||
          "Amiri",
      ),
    [
      activeThemeConfig?.fonts.arabic,
      bilingualStats.managedArabicFont,
      fontsCatalog?.arabicFonts,
    ],
  );

  const activeArabicFont =
    activeThemeConfig?.fonts.arabic ||
    bilingualStats.managedArabicFont ||
    availableArabicFonts[0] ||
    "Amiri";

  const bilingualRuntimeRef = useRef({
    bilingualMode,
    arabicDigits,
    activeArabicFont,
    activeDocFont,
  });
  bilingualRuntimeRef.current = {
    bilingualMode,
    arabicDigits,
    activeArabicFont,
    activeDocFont,
  };

  const visualThemeStyle = useMemo(() => {
    const baseVars = buildVisualThemeCssVars(activeThemeConfig);
    const safeAr = activeArabicFont.replace(/["\\{}\r\n]/g, "") || "Amiri";
    return {
      ...baseVars,
      "--wq-doc-font-arabic": `"${safeAr}", "Amiri", "Noto Naskh Arabic", serif`,
    } as CSSProperties;
  }, [activeArabicFont, activeThemeConfig]);

  const isDirty = useMemo(
    () => doc.path === "" || doc.content !== savedContent,
    [doc.path, doc.content, savedContent],
  );

  const lineCount = useMemo(
    () => doc.content.split("\n").length,
    [doc.content],
  );

  const autoEngine = useMemo(
    () => previewDetectedEngine(doc.content),
    [doc.content],
  );

  const detectedFigures = useMemo(
    () => parseFiguresInSource(doc.content),
    [doc.content],
  );

  const latexOutline = useMemo(
    () => extractLatexOutline(doc.content),
    [doc.content],
  );

  const docClassInfo = useMemo(
    () => detectDocumentClassInfo(doc.content),
    [doc.content],
  );

  const chapterCount = useMemo(
    () => countChaptersInSource(doc.content),
    [doc.content],
  );

  const folderImages = useMemo(
    () => entries.filter((e) => e.isImage),
    [entries],
  );

  const completionData = useMemo<
    Omit<LatexCompletionProviderData, "uiLang">
  >(() => {
    const imgSet = new Set(projectAssets.images);
    for (const img of folderImages) {
      if (img.name && !imgSet.has(img.name) && !imgSet.has(`images/${img.name}`)) {
        imgSet.add(img.name);
      }
    }
    return {
      localPackages: localPackageIndex?.packages ?? [],
      localClasses: localPackageIndex?.classes ?? [],
      bibEntries: projectAssets.bibEntries,
      projectImages: Array.from(imgSet),
      projectTexFiles: projectAssets.texFiles,
    };
  }, [
    folderImages,
    localPackageIndex?.classes,
    localPackageIndex?.packages,
    projectAssets.bibEntries,
    projectAssets.images,
    projectAssets.texFiles,
  ]);

  const refreshDir = useCallback(async (targetDir?: string) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const [resolved, list] = await listDirectory(targetDir);
      setCurrentDir(resolved);
      setEntries(list);
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  useEffect(() => {
    void refreshDir();
  }, [refreshDir]);

  const refreshTexEnvironment = useCallback(
    async (binDir: string, projectPath: string | null, forceRefresh = false) => {
      if (!isTauriRuntime()) {
        return;
      }
      try {
        const [env, idx] = await Promise.all([
          detectTexEnvironment(binDir || null),
          indexLocalPackages(binDir || null, projectPath, forceRefresh),
        ]);
        if (env) {
          setTexEnvInfo(env);
        }
        if (idx) {
          setLocalPackageIndex(idx);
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

  useEffect(() => {
    let active = true;
    void listSystemFonts().then((catalog) => {
      if (active) {
        setFontsCatalog(catalog);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshProjectAssets = useCallback(async (projectPath: string | null) => {
    if (!isTauriRuntime() || !projectPath) {
      setProjectAssets({ bibEntries: [], images: [], texFiles: [] });
      return;
    }
    try {
      const assets = await scanProjectCompletionAssets(projectPath);
      if (activeDocPathRef.current === projectPath) {
        setProjectAssets(assets);
      }
    } catch {
      // Scan optionnel non bloquant
    }
  }, []);

  useEffect(() => {
    void refreshProjectAssets(doc.path || null);
  }, [doc.path, refreshProjectAssets]);

  const runCompilation = useCallback(
    async (
      mode: CompileMode,
      overrideDoc?: {
        path: string;
        content: string;
        ephemeralThemeTex?: string | null;
      },
    ) => {
      if (!isTauriRuntime()) {
        if (mode === "full") {
          setErrorMsg("La compilation nécessite la fenêtre bureau Tauri.");
        }
        return;
      }
      const reqSeq = ++compileReqSeqRef.current;
      const targetPath = overrideDoc ? overrideDoc.path : doc.path;
      let targetContent = overrideDoc ? overrideDoc.content : doc.content;
      const effectiveEphemeralThemeTex =
        overrideDoc && "ephemeralThemeTex" in overrideDoc
          ? (overrideDoc.ephemeralThemeTex ?? null)
          : (ephemeralTheme?.themeTex ?? null);

      if (!doc.isReadonlyCorpus) {
        const preStats = analyzeDocumentLanguages(targetContent);
        if (
          preStats.hasArabic &&
          !preStats.usesThemeInput &&
          (!preStats.hasCustomLangSetup ||
            preStats.hasManagedBlock ||
            preStats.hasManualBabelWithoutArabic)
        ) {
          const rt = bilingualRuntimeRef.current;
          const syncedBeforeCompile = syncBilingualPreamble(targetContent, {
            mode: rt.bilingualMode,
            arabicFont: rt.activeArabicFont,
            latinFont: rt.activeDocFont,
            digits: rt.arabicDigits,
          });
          if (syncedBeforeCompile !== targetContent) {
            targetContent = syncedBeforeCompile;
            if (!overrideDoc || overrideDoc.content === doc.content) {
              skipNextLiveDebounceRef.current = true;
              setDoc((prev) =>
                prev.content === targetContent
                  ? prev
                  : { ...prev, content: targetContent },
              );
            }
          }
        }
      }

      const compileSnapshot = {
        content: targetContent,
        ephemeralThemeTex: effectiveEphemeralThemeTex,
        engineChoice,
      };
      inFlightSnapshotRef.current = compileSnapshot;

      const effectiveEngine =
        engineChoice === "auto"
          ? previewDetectedEngine(targetContent)
          : engineChoice;

      setErrorMsg(null);
      setIsCompiling(true);
      setStatusMsg(
        mode === "live"
          ? `Aperçu direct (${effectiveEngine})…`
          : `Compilation complète (${effectiveEngine})…`,
      );

      try {
        const res = await compileTexDocument({
          path: targetPath || null,
          content: targetContent,
          engineChoice,
          mode,
          cursorLine: cursorLineRef.current,
          ephemeralThemeTex: effectiveEphemeralThemeTex,
          allowShellEscape: doc.isReadonlyCorpus ? false : allowShellEscape,
          customTexBinDir: customTexBinDir || null,
        });

        if (reqSeq !== compileReqSeqRef.current || res.status === "cancelled") {
          return;
        }

        setLastCompile(res);
        if (res.status === "success") {
          lastCompiledSnapshotRef.current = compileSnapshot;
          setStatusMsg(
            `${formatAccelerationLabel(res)} prêt en ${(res.durationMs / 1000).toFixed(2)} s (${res.engine})`,
          );
        } else {
          setStatusMsg(
            `Erreur TeX (${res.engine} · ${(res.durationMs / 1000).toFixed(2)} s)`,
          );
        }
      } catch (err) {
        if (reqSeq === compileReqSeqRef.current) {
          setErrorMsg(String(err));
          setStatusMsg("Erreur lors de l'exécution du compilateur.");
        }
      } finally {
        if (reqSeq === compileReqSeqRef.current) {
          inFlightSnapshotRef.current = null;
          setIsCompiling(false);
        }
      }
    },
    [
      allowShellEscape,
      customTexBinDir,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      engineChoice,
      ephemeralTheme?.themeTex,
    ],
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
  }, [doc.content, livePreviewEnabled, runCompilation]);

  const handleOpenFile = useCallback(async (filePath: string) => {
    setErrorMsg(null);
    try {
      const loaded = await openTexDocument(filePath);
      const loadedLang = analyzeDocumentLanguages(loaded.content);
      skipNextLiveDebounceRef.current = true;
      activeDocPathRef.current = loaded.path;
      setEphemeralTheme(null);
      setActiveThemeConfig(null);
      setBilingualMode("auto");
      setArabicDigits(loadedLang.managedDigits ?? "western");
      setAllowShellEscape(
        loaded.isReadonlyCorpus ? false : loadProjectShellEscape(loaded.path),
      );
      setDoc(loaded);
      setSavedContent(loaded.content);
      setDocSessionId((n) => n + 1);
      lastCompiledSnapshotRef.current = null;
      inFlightSnapshotRef.current = null;
      setLastCompile(null);
      setShowSaveAs(false);
      setStatusMsg(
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
                setActiveThemeConfig(parsedTheme);
                if (parsedTheme.languages.arabicDigits) {
                  setArabicDigits(parsedTheme.languages.arabicDigits);
                }
                if (parsedTheme.languages.autoScriptDetect === false) {
                  setBilingualMode(parsedTheme.languages.main);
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
      setErrorMsg(String(err));
    }
  }, []);

  // Glisser-déposer natif Tauri 2 d'images (.png/.jpg/.pdf/.eps) ou de fichiers .tex
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | null = null;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter") {
          setIsDraggingFiles(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingFiles(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingFiles(false);
          const paths = event.payload.paths;
          const texFile = paths.find((p) => /\.tex$/i.test(p));
          if (texFile) {
            void handleOpenFile(texFile);
            return;
          }
          const graphicPaths = paths.filter(isSupportedGraphicPath);
          if (graphicPaths.length > 0) {
            setDroppedImages(graphicPaths);
            setShowImageTool(true);
            setStatusMsg(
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
      setErrorMsg(null);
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
        let themeNotice: string | null = null;
        if (ephemeralTheme && isTauriRuntime()) {
          try {
            await saveProjectTheme({
              projectTexPath: res.path,
              themeJson: ephemeralTheme.themeJson,
              themeTex: ephemeralTheme.themeTex,
              forceOverwrite: false,
            });
            persistedEphemeral = true;
            setEphemeralTheme(null);
          } catch (themeErr) {
            themeNotice = String(themeErr);
          }
        }
        setDoc((prev) => ({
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
        setSavedContent(doc.content);
        setShowSaveAs(false);
        saveProjectShellEscape(res.path, allowShellEscape);
        setStatusMsg(
          themeNotice
            ? `Enregistré (${res.bytesWritten} octets) — thème non écrit : ${themeNotice}`
            : persistedEphemeral
              ? `Enregistré avec wathiqa-theme.tex (${res.bytesWritten} octets · ${res.lineEnding}) — compilation complète…`
              : `Enregistré (${res.bytesWritten} octets · ${res.lineEnding}) — compilation complète…`,
        );
        await refreshDir(parentDirectoryOf(res.path));
        await refreshProjectAssets(res.path);
        await runCompilation("full", {
          path: res.path,
          content: doc.content,
          ephemeralThemeTex: persistedEphemeral
            ? null
            : (ephemeralTheme?.themeTex ?? null),
        });
      } catch (err) {
        setErrorMsg(String(err));
      }
    },
    [
      allowShellEscape,
      doc.content,
      doc.fileName,
      doc.hasBom,
      doc.lineEnding,
      ephemeralTheme,
      refreshDir,
      refreshProjectAssets,
      runCompilation,
    ],
  );

  const handleSave = useCallback(async () => {
    if (!doc.path || doc.isReadonlyCorpus) {
      const baseDir = currentDir || "/tmp";
      setSaveAsPath(`${baseDir}/${doc.fileName}`);
      setShowSaveAs(true);
      return;
    }
    await handleSaveToPath(doc.path);
  }, [currentDir, doc.fileName, doc.isReadonlyCorpus, doc.path, handleSaveToPath]);

  const handleCancelCompile = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      compileReqSeqRef.current++;
      await cancelTexCompilation();
      setIsCompiling(false);
      setStatusMsg("Compilation arrêtée.");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  const handleForwardSyncLine = useCallback(
    async (targetLine?: number) => {
      const synctexPath = lastCompile?.synctexPath;
      if (!synctexPath) {
        if (targetLine === undefined) {
          setStatusMsg("Compilez d'abord le document pour utiliser SyncTeX (F7).");
        }
        return;
      }
      const ln = targetLine ?? cursorLineRef.current;
      try {
        const rect = await synctexForward({
          synctexPath,
          line: ln,
          column: targetLine ? 1 : cursorColRef.current,
        });
        pdfPreviewRef.current?.highlightAndCenterRect(rect);
        setStatusMsg(`SyncTeX : L${ln} → PDF page ${rect.page}`);
      } catch (err) {
        setStatusMsg(String(err));
      }
    },
    [lastCompile?.synctexPath],
  );

  const jumpToSourceLine = useCallback(
    (lineNumber: number, flashHighlight = true) => {
      if (workspaceView === "code-split") {
        editorRef.current?.jumpToLine(lineNumber, flashHighlight);
      } else if (workspaceView === "pdf-full") {
        setWorkspaceView("visual-word");
        window.setTimeout(() => visualEditorRef.current?.jumpToLine(lineNumber), 45);
      } else {
        visualEditorRef.current?.jumpToLine(lineNumber);
      }
    },
    [workspaceView],
  );

  const handleEnsurePackages = useCallback((packages: readonly string[]) => {
    if (packages.length === 0) {
      return;
    }
    setDoc((prev) => {
      const next = ensureLatexPackages(prev.content, packages);
      return next === prev.content ? prev : { ...prev, content: next };
    });
  }, []);

  const handleBackwardSync = useCallback(
    async (page: number, xPt: number, yPt: number) => {
      const synctexPath = lastCompile?.synctexPath;
      if (!synctexPath) {
        return;
      }
      try {
        const loc = await synctexBackward({
          synctexPath,
          userTexPath: doc.path || null,
          page,
          xPt,
          yPt,
        });
        if (!loc.isCurrentDocument && loc.filePath) {
          await handleOpenFile(loc.filePath);
          window.setTimeout(() => {
            jumpToSourceLine(loc.line, true);
          }, 40);
        } else {
          jumpToSourceLine(loc.line, true);
        }
        setStatusMsg(`SyncTeX : PDF page ${page} → ligne ${loc.line}`);
      } catch (err) {
        setStatusMsg(String(err));
      }
    },
    [doc.path, handleOpenFile, jumpToSourceLine, lastCompile?.synctexPath],
  );

  const handleApplyDiagnosticFix = useCallback(
    (fix: QuickFix, targetLine: number | null) => {
      const updated = applyQuickFixToSource(doc.content, fix);
      skipNextLiveDebounceRef.current = true;
      setDoc((prev) => ({ ...prev, content: updated }));
      if (targetLine !== null) {
        window.setTimeout(() => {
          jumpToSourceLine(targetLine, true);
        }, 20);
      }
      setStatusMsg("Correctif appliqué — recompilation de vérification…");
      void runCompilation("full", { path: doc.path, content: updated });
    },
    [doc.content, doc.path, jumpToSourceLine, runCompilation],
  );

  const handleInsertFigureFromTool = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      setShowImageTool(false);
      // 1. Insérer d'abord le bloc figure à la position exacte du curseur (Code ou Visuel)
      if (workspaceView === "code-split") {
        editorRef.current?.insertBlockAtCursor(latexBlock.trimEnd());
      } else {
        visualEditorRef.current?.insertLatexBlockAtCursor(latexBlock.trimEnd());
      }
      // 2. S'assurer que `\usepackage{graphicx}` / `\usepackage{subcaption}` sont dans le préambule
      window.setTimeout(() => {
        setDoc((prev) => {
          const withPkgs = ensureLatexPackages(prev.content, requiredPackages);
          return { ...prev, content: withPkgs };
        });
        setStatusMsg("Figure LaTeX insérée — compilation de l'aperçu…");
        if (doc.path) {
          void refreshDir(parentDirectoryOf(doc.path));
          void refreshProjectAssets(doc.path);
        }
      }, 15);
    },
    [doc.path, refreshDir, refreshProjectAssets, workspaceView],
  );

  const handleInsertTableFromEditor = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      setShowTableEditor(false);
      if (workspaceView === "code-split") {
        editorRef.current?.insertBlockAtCursor(latexBlock.trimEnd());
      } else {
        visualEditorRef.current?.insertLatexBlockAtCursor(latexBlock.trimEnd());
      }
      window.setTimeout(() => {
        setDoc((prev) => {
          const withPkgs = ensureLatexPackages(prev.content, requiredPackages);
          return { ...prev, content: withPkgs };
        });
        setStatusMsg("Tableau LaTeX (booktabs) inséré — compilation de l'aperçu…");
      }, 15);
    },
    [workspaceView],
  );

  const handleResizeFigureOnPdf = useCallback(
    (includeLine: number, newFraction: number) => {
      const updated = updateIncludegraphicsWidthAtLine(
        doc.content,
        includeLine,
        newFraction,
      );
      skipNextLiveDebounceRef.current = true;
      setDoc((prev) => ({ ...prev, content: updated }));
      jumpToSourceLine(includeLine, true);
      setStatusMsg(
        `Figure calibrée à ${Math.round(newFraction * 100)} % de \\textwidth — recompilation…`,
      );
      void runCompilation("live", { path: doc.path, content: updated });
    },
    [doc.content, doc.path, jumpToSourceLine, runCompilation],
  );

  const handleAppliedTheme = useCallback(
    (payload: AppliedThemePayload) => {
      const contentStats = analyzeDocumentLanguages(payload.nextDocContent);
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
            arabicDigits,
          },
        };
        const tr = transpileThemeToLatex(finalConfig);
        finalThemeTex = tr.texWithHeader;
        finalThemeJson = serializeThemeConfig(finalConfig);
        if (payload.persistedToDisk && doc.path && !doc.isReadonlyCorpus && isTauriRuntime()) {
          void saveProjectTheme({
            projectTexPath: doc.path,
            themeJson: finalThemeJson,
            themeTex: finalThemeTex,
            forceOverwrite: false,
          }).catch(() => {});
        }
      }

      const nextEph = payload.persistedToDisk ? null : finalThemeTex;
      const prevEph = ephemeralTheme?.themeTex ?? null;
      if (payload.nextDocContent !== doc.content || nextEph !== prevEph) {
        skipNextLiveDebounceRef.current = true;
      }
      setActiveThemeConfig(finalConfig);
      if (payload.persistedToDisk) {
        setEphemeralTheme(null);
      } else {
        setEphemeralTheme({
          config: finalConfig,
          themeJson: finalThemeJson,
          themeTex: finalThemeTex,
        });
      }
      setDoc((prev) => ({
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
      setStatusMsg(payload.summaryMsg);
      if (payload.persistedToDisk && doc.path) {
        void refreshDir(parentDirectoryOf(doc.path));
      }
      void runCompilation("full", {
        path: doc.path,
        content: payload.nextDocContent,
        ephemeralThemeTex: nextEph,
      });
    },
    [
      activeArabicFont,
      arabicDigits,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      ephemeralTheme?.themeTex,
      refreshDir,
      runCompilation,
    ],
  );

  const handleChangeDocumentFont = useCallback(
    async (fontName: string) => {
      const cleanFont = fontName.trim();
      if (!cleanFont) return;

      const docKind: ThemeDocumentKind =
        docClassInfo.docClass === "report" ||
        docClassInfo.docClass === "book" ||
        docClassInfo.docClass === "beamer"
          ? docClassInfo.docClass
          : "article";
      const baseConfig =
        activeThemeConfig ??
        createThemePreset(
          docKind === "report" || docKind === "book"
            ? "corporate"
            : docKind === "beamer"
              ? "beamer"
              : "academic",
        );

      const contentHasArabic = analyzeDocumentLanguages(doc.content).hasArabic;
      const nextSecondary =
        contentHasArabic && baseConfig.languages.main !== "arabic"
          ? Array.from(new Set([...baseConfig.languages.secondary, "arabic" as const]))
          : baseConfig.languages.secondary;

      const nextConfig: WathiqaThemeConfig = {
        ...baseConfig,
        documentKind: docKind,
        fonts: {
          ...baseConfig.fonts,
          main: cleanFont,
          ...(contentHasArabic
            ? { arabic: baseConfig.fonts.arabic || activeArabicFont }
            : {}),
        },
        ...(contentHasArabic
          ? {
              languages: {
                ...baseConfig.languages,
                secondary: nextSecondary,
                autoScriptDetect: true,
                arabicDigits,
              },
            }
          : {}),
      };

      const transpiled = transpileThemeToLatex(nextConfig);
      const themeJson = serializeThemeConfig(nextConfig);
      setActiveThemeConfig(nextConfig);

      const canPersistDisk = Boolean(
        doc.path && !doc.isReadonlyCorpus && isTauriRuntime(),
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
          setEphemeralTheme(null);
        } catch {
          persistedOk = false;
        }
      }

      if (!persistedOk) {
        setEphemeralTheme({
          config: nextConfig,
          themeJson,
          themeTex: transpiled.texWithHeader,
        });
      }

      const nextContent = prepareDocumentForTheme(doc.content, {
        injectInput: true,
        documentKind: nextConfig.documentKind,
      });
      if (nextContent !== doc.content) {
        skipNextLiveDebounceRef.current = true;
        setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      setStatusMsg(`Police globale appliquée : ${cleanFont}`);
      void runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: persistedOk ? null : transpiled.texWithHeader,
      });
    },
    [
      activeArabicFont,
      activeThemeConfig,
      arabicDigits,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      docClassInfo.docClass,
      runCompilation,
    ],
  );

  const handleChangeDocumentLayout = useCallback(
    async (patch: DocumentLayoutUpdate) => {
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

      let nextEphTex: string | null = ephemeralTheme?.themeTex ?? null;
      if (activeThemeConfig) {
        const docKind: ThemeDocumentKind =
          patch.docClass === "report" ||
          patch.docClass === "book" ||
          patch.docClass === "beamer" ||
          patch.docClass === "article"
            ? patch.docClass
            : activeThemeConfig.documentKind;
        const nextTheme: WathiqaThemeConfig = {
          ...activeThemeConfig,
          documentKind: docKind,
          ...(patch.paperSize ? { paper: patch.paperSize } : {}),
          ...(patch.lineSpacing ? { lineSpacing: patch.lineSpacing } : {}),
          ...(patch.marginsCm !== undefined
            ? {
                marginsCm: {
                  ...activeThemeConfig.marginsCm,
                  top: patch.marginsCm,
                  bottom: patch.marginsCm,
                  left: patch.marginsCm,
                  right: patch.marginsCm,
                },
              }
            : {}),
        };
        setActiveThemeConfig(nextTheme);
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
              setEphemeralTheme({ config: nextTheme, themeJson: jsonStr, themeTex: tr.texWithHeader });
              nextEphTex = tr.texWithHeader;
            }
          } else {
            setEphemeralTheme({ config: nextTheme, themeJson: jsonStr, themeTex: tr.texWithHeader });
            nextEphTex = tr.texWithHeader;
          }
        }
      }

      if (nextContent !== doc.content) {
        skipNextLiveDebounceRef.current = true;
        setDoc((prev) => ({ ...prev, content: nextContent }));
      }

      const infoLabel = patch.docClass
        ? `Classe : \\documentclass{${patch.docClass}}`
        : "Mise en page mise à jour.";
      setStatusMsg(infoLabel);
      void runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: nextEphTex,
      });
    },
    [
      activeThemeConfig,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      ephemeralTheme?.themeTex,
      runCompilation,
    ],
  );

  const persistBilingualThemeConfig = useCallback(
    async (nextConfig: WathiqaThemeConfig): Promise<string | null> => {
      const transpiled = transpileThemeToLatex(nextConfig);
      const themeJson = serializeThemeConfig(nextConfig);
      setActiveThemeConfig(nextConfig);
      if (doc.path && !doc.isReadonlyCorpus && isTauriRuntime()) {
        try {
          await saveProjectTheme({
            projectTexPath: doc.path,
            themeJson,
            themeTex: transpiled.texWithHeader,
            forceOverwrite: false,
          });
          setEphemeralTheme(null);
          return null;
        } catch {
          // Bascule éphémère ci-dessous
        }
      }
      setEphemeralTheme({
        config: nextConfig,
        themeJson,
        themeTex: transpiled.texWithHeader,
      });
      return transpiled.texWithHeader;
    },
    [doc.isReadonlyCorpus, doc.path],
  );

  useEffect(() => {
    if (doc.isReadonlyCorpus) {
      return;
    }
    if (
      !bilingualStats.usesThemeInput &&
      (!bilingualStats.hasCustomLangSetup ||
        bilingualStats.hasManagedBlock ||
        bilingualStats.hasManualBabelWithoutArabic) &&
      (bilingualStats.hasArabic ||
        bilingualStats.hasManagedBlock ||
        bilingualMode === "arabic")
    ) {
      const synced = syncBilingualPreamble(doc.content, {
        mode: bilingualMode,
        arabicFont: activeArabicFont,
        latinFont: activeDocFont,
        digits: arabicDigits,
      });
      if (synced !== doc.content) {
        setDoc((prev) =>
          prev.content === doc.content ? { ...prev, content: synced } : prev,
        );
      }
      return;
    }

    if (
      bilingualStats.usesThemeInput &&
      activeThemeConfig &&
      bilingualStats.hasArabic
    ) {
      const targetMain =
        bilingualMode === "auto" ? bilingualStats.dominantLang : bilingualMode;
      const curLang = activeThemeConfig.languages;
      const hasArabicInTheme =
        curLang.main === "arabic" || curLang.secondary.includes("arabic");
      const targetSecondary =
        targetMain === "arabic"
          ? Array.from(
              new Set([
                ...curLang.secondary.filter((l) => l !== "arabic"),
                bilingualStats.latinChars > 0 &&
                bilingualStats.dominantLang === "english"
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
    activeArabicFont,
    activeDocFont,
    activeThemeConfig,
    arabicDigits,
    bilingualMode,
    bilingualStats,
    doc.content,
    doc.isReadonlyCorpus,
    persistBilingualThemeConfig,
  ]);

  const resolveThemeBaseConfig = useCallback((): WathiqaThemeConfig => {
    const docKind: ThemeDocumentKind =
      docClassInfo.docClass === "report" ||
      docClassInfo.docClass === "book" ||
      docClassInfo.docClass === "beamer"
        ? docClassInfo.docClass
        : "article";
    const baseConfig =
      activeThemeConfig ??
      createThemePreset(
        docKind === "report" || docKind === "book"
          ? "corporate"
          : docKind === "beamer"
            ? "beamer"
            : "academic",
      );
    return {
      ...baseConfig,
      documentKind: docKind,
    };
  }, [activeThemeConfig, docClassInfo.docClass]);

  const handleChangeArabicFont = useCallback(
    async (fontName: string) => {
      const cleanFont = fontName.trim();
      if (!cleanFont) return;

      if (activeThemeConfig || bilingualStats.usesThemeInput) {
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
            arabicDigits,
          },
        });
        setStatusMsg(`Police arabe appliquée : ${cleanFont}`);
        void runCompilation("live", {
          path: doc.path,
          content: doc.content,
          ephemeralThemeTex: nextEph,
        });
        return;
      }

      const nextContent = doc.isReadonlyCorpus
        ? doc.content
        : syncBilingualPreamble(doc.content, {
            mode: bilingualMode,
            arabicFont: cleanFont,
            latinFont: activeDocFont,
            digits: arabicDigits,
            forceInject: true,
          });
      if (nextContent !== doc.content) {
        skipNextLiveDebounceRef.current = true;
        setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      setStatusMsg(`Police arabe appliquée : ${cleanFont}`);
      void runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: ephemeralTheme?.themeTex ?? null,
      });
    },
    [
      activeDocFont,
      activeThemeConfig,
      arabicDigits,
      bilingualMode,
      bilingualStats.usesThemeInput,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      ephemeralTheme?.themeTex,
      persistBilingualThemeConfig,
      resolveThemeBaseConfig,
      runCompilation,
    ],
  );

  const handleChangeBilingualSettings = useCallback(
    async (patch: { mode?: BilingualDocMode; digits?: ArabicDigitsMode }) => {
      const nextMode = patch.mode ?? bilingualMode;
      const nextDigits = patch.digits ?? arabicDigits;
      if (patch.mode !== undefined) {
        setBilingualMode(nextMode);
      }
      if (patch.digits !== undefined) {
        setArabicDigits(nextDigits);
      }
      const effectiveAfter =
        nextMode === "auto" ? bilingualStats.dominantLang : nextMode;

      if (activeThemeConfig || bilingualStats.usesThemeInput) {
        const baseConfig = resolveThemeBaseConfig();
        const needArabic =
          bilingualStats.hasArabic ||
          effectiveAfter === "arabic" ||
          nextDigits === "eastern";
        const nextSecondary =
          effectiveAfter === "arabic"
            ? Array.from(
                new Set([
                  ...baseConfig.languages.secondary.filter(
                    (l) => l !== "arabic",
                  ),
                  bilingualStats.latinChars > 0 &&
                  bilingualStats.dominantLang === "english"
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
        setStatusMsg(
          `Langue : ${nextMode === "auto" ? `Auto (${effectiveAfter})` : effectiveAfter} · Chiffres ${nextDigits === "eastern" ? "١٢٣" : "123"}`,
        );
        void runCompilation("live", {
          path: doc.path,
          content: doc.content,
          ephemeralThemeTex: nextEph,
        });
        return;
      }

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
              bilingualStats.hasArabic ||
              bilingualStats.hasManagedBlock,
          });
      if (nextContent !== doc.content) {
        skipNextLiveDebounceRef.current = true;
        setDoc((prev) => ({ ...prev, content: nextContent }));
      }
      setStatusMsg(
        `Langue : ${nextMode === "auto" ? `Auto (${effectiveAfter})` : effectiveAfter} · Chiffres ${nextDigits === "eastern" ? "١٢٣" : "123"}`,
      );
      void runCompilation("live", {
        path: doc.path,
        content: nextContent,
        ephemeralThemeTex: ephemeralTheme?.themeTex ?? null,
      });
    },
    [
      activeArabicFont,
      activeDocFont,
      activeThemeConfig,
      arabicDigits,
      bilingualMode,
      bilingualStats.dominantLang,
      bilingualStats.hasArabic,
      bilingualStats.hasManagedBlock,
      bilingualStats.latinChars,
      bilingualStats.usesThemeInput,
      doc.content,
      doc.isReadonlyCorpus,
      doc.path,
      ephemeralTheme?.themeTex,
      persistBilingualThemeConfig,
      resolveThemeBaseConfig,
      runCompilation,
    ],
  );

  const handleUpdateTitleMeta = useCallback(
    (meta: { title?: string; author?: string; date?: string }) => {
      setDoc((prev) => ({
        ...prev,
        content: updatePreambleTitleMetadata(prev.content, meta),
      }));
    },
    [],
  );

  const switchWorkspaceView = useCallback(
    (nextView: WorkspaceViewMode) => {
      setWorkspaceView(nextView);
      if (
        (nextView === "pdf-full" || nextView === "code-split") &&
        isTauriRuntime()
      ) {
        const curEph = ephemeralTheme?.themeTex ?? null;
        const matchesSnapshot = (
          snap: {
            content: string;
            ephemeralThemeTex: string | null;
            engineChoice: EngineChoice;
          } | null,
        ) =>
          Boolean(
            snap &&
              snap.content === doc.content &&
              snap.ephemeralThemeTex === curEph &&
              snap.engineChoice === engineChoice,
          );
        const alreadyUpToDate =
          matchesSnapshot(lastCompiledSnapshotRef.current) ||
          matchesSnapshot(inFlightSnapshotRef.current);

        if (!alreadyUpToDate && (!isCompiling || !matchesSnapshot(inFlightSnapshotRef.current))) {
          void runCompilation(lastCompile ? "live" : "full");
        }
      }
    },
    [
      doc.content,
      engineChoice,
      ephemeralTheme?.themeTex,
      isCompiling,
      lastCompile,
      runCompilation,
    ],
  );

  const handleInstallMissingPackage = useCallback(
    async (rawName: string) => {
      const cleanName = normalizePackageInstallName(rawName);
      if (!cleanName || installingPackage !== null) {
        return;
      }
      setInstallingPackage(cleanName);
      setInstallFeedback(null);
      setStatusMsg(`Installation du paquet « ${cleanName} »…`);
      try {
        const res = await installMissingPackage(
          cleanName,
          customTexBinDir || null,
        );
        setInstallFeedback({
          pkg: res.packageName || cleanName,
          success: res.success,
          message:
            res.output ||
            (res.success ? "Paquet installé." : "Échec d'installation."),
          commandDisplay: res.commandDisplay,
        });
        if (res.success) {
          await refreshTexEnvironment(
            customTexBinDir,
            doc.path || null,
            true,
          );
          setStatusMsg(`Paquet « ${cleanName} » installé — recompilation…`);
          void runCompilation("full");
        } else {
          setStatusMsg(
            `Installation « ${cleanName} » non aboutie (${res.manager}).`,
          );
        }
      } catch (err) {
        const msg = String(err);
        setInstallFeedback({
          pkg: cleanName,
          success: false,
          message: msg,
        });
        setStatusMsg(`Erreur installation « ${cleanName} ».`);
      } finally {
        setInstallingPackage(null);
      }
    },
    [
      customTexBinDir,
      doc.path,
      installingPackage,
      refreshTexEnvironment,
      runCompilation,
    ],
  );

  const handleNewDocument = useCallback(() => {
    setErrorMsg(null);
    if (doc.content !== DEFAULT_TEMPLATE || ephemeralTheme !== null) {
      skipNextLiveDebounceRef.current = true;
    }
    setEphemeralTheme(null);
    setActiveThemeConfig(null);
    setBilingualMode("auto");
    setArabicDigits("western");
    setAllowShellEscape(loadProjectShellEscape(null));
    setDoc({
      path: "",
      fileName: "nouveau.tex",
      content: DEFAULT_TEMPLATE,
      lineEnding: "LF",
      hasBom: false,
      sha256: "",
      hasWathiqaDir: false,
      wathiqaDir: null,
      isReadonlyCorpus: false,
    });
    setSavedContent("");
    lastCompiledSnapshotRef.current = null;
    inFlightSnapshotRef.current = null;
    setLastCompile(null);
    setDocSessionId((n) => n + 1);
    setStatusMsg("Nouveau document prêt.");
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runCompilation("full");
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "m"
      ) {
        e.preventDefault();
        const nextView: WorkspaceViewMode =
          workspaceView === "visual-word"
            ? "pdf-full"
            : workspaceView === "pdf-full"
              ? "code-split"
              : "visual-word";
        switchWorkspaceView(nextView);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, runCompilation, switchWorkspaceView, workspaceView]);

  const toggleLineEnding = () => {
    const next: LineEnding = doc.lineEnding === "LF" ? "CRLF" : "LF";
    setDoc((prev) => ({ ...prev, lineEnding: next }));
    setStatusMsg(`Fin de ligne définie sur ${next} pour la prochaine sauvegarde.`);
  };

  return (
    <div
      className={`wq-shell ${isDraggingFiles ? "is-dragging" : ""}`}
      dir={uiDir}
      lang={uiLang}
    >
      <header className="wq-topbar">
        <div className="wq-brand">
          <span className="wq-brand-mark" aria-hidden="true" />
          <strong>{t.brandName}</strong>
          <span className="wq-file-pill" dir="ltr">
            {doc.fileName}
            {isDirty ? " *" : ""}
          </span>
          {doc.isReadonlyCorpus && (
            <span className="wq-badge wq-badge-warn">
              {t.readonlyCorpusBadge}
            </span>
          )}
          {doc.hasWathiqaDir && (
            <span className="wq-badge wq-badge-info">{t.wathiqaActiveBadge}</span>
          )}
        </div>

        <div className="wq-actions">
          <div
            className="wq-ui-lang-switch"
            role="group"
            aria-label="Langue interface FR / EN / AR"
          >
            <button
              type="button"
              className={`wq-mode-btn ${uiLang === "fr" ? "active" : ""}`}
              aria-pressed={uiLang === "fr"}
              onClick={() => setUiLang("fr")}
            >
              FR
            </button>
            <button
              type="button"
              className={`wq-mode-btn ${uiLang === "en" ? "active" : ""}`}
              aria-pressed={uiLang === "en"}
              onClick={() => setUiLang("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={`wq-mode-btn ${uiLang === "ar" ? "active" : ""}`}
              aria-pressed={uiLang === "ar"}
              onClick={() => setUiLang("ar")}
            >
              عربي
            </button>
          </div>

          <div
            className="wq-mode-switch"
            role="group"
            aria-label={t.modeGroupTitle}
            title={t.modeGroupTitle}
          >
            <button
              type="button"
              className={`wq-mode-btn ${workspaceView === "visual-word" ? "active" : ""}`}
              aria-pressed={workspaceView === "visual-word"}
              onClick={() => switchWorkspaceView("visual-word")}
            >
              {t.viewWordFull}
            </button>
            <button
              type="button"
              className={`wq-mode-btn ${workspaceView === "pdf-full" ? "active" : ""}`}
              aria-pressed={workspaceView === "pdf-full"}
              onClick={() => switchWorkspaceView("pdf-full")}
            >
              {t.viewPdfFull}
            </button>
            <button
              type="button"
              className={`wq-mode-btn ${workspaceView === "code-split" ? "active" : ""}`}
              aria-pressed={workspaceView === "code-split"}
              onClick={() => switchWorkspaceView("code-split")}
            >
              {t.viewCodePdf}
            </button>
          </div>

          <button
            type="button"
            className="wq-btn wq-btn-accent"
            onClick={() => {
              setDroppedImages([]);
              setShowImageTool(true);
            }}
            title={t.btnImage}
          >
            {t.btnImage}
          </button>

          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowTableEditor(true)}
            title={t.btnTable}
          >
            {t.btnTable}
          </button>

          <button
            type="button"
            className={`wq-btn ${sidebarTab === "theme" ? "active" : ""}`}
            aria-pressed={sidebarTab === "theme"}
            onClick={() =>
              setSidebarTab((prev) => (prev === "theme" ? "files" : "theme"))
            }
            title={t.btnTheme}
          >
            {t.btnTheme}
          </button>

          <button
            type="button"
            className={`wq-btn ${livePreviewEnabled ? "wq-btn-live-on" : ""}`}
            onClick={() => setLivePreviewEnabled((v) => !v)}
          >
            {livePreviewEnabled ? t.liveOn : t.liveOff}
          </button>

          <select
            className="wq-select"
            aria-label="Moteur LaTeX"
            value={engineChoice}
            onChange={(e) => setEngineChoice(e.target.value as EngineChoice)}
          >
            <option value="auto">
              {formatUiMessage(t.engineAuto, { engine: autoEngine })}
            </option>
            <option value="pdflatex">pdfLaTeX</option>
            <option value="lualatex">LuaLaTeX</option>
            <option value="xelatex">XeLaTeX</option>
          </select>

          <button
            type="button"
            className={`wq-btn ${!doc.isReadonlyCorpus && allowShellEscape ? "wq-btn-shell-warn" : ""}`}
            onClick={() => setShowTexEnvModal(true)}
            title={t.texEnvBtnTitle}
          >
            ⚙{!doc.isReadonlyCorpus && allowShellEscape ? " -shell-escape" : ""}
          </button>

          <button
            type="button"
            className="wq-btn wq-btn-compile"
            onClick={() => void runCompilation("full")}
          >
            {t.btnCompileAll}
          </button>

          <button
            type="button"
            className="wq-btn"
            onClick={() => void handleForwardSyncLine()}
            disabled={!lastCompile?.synctexPath}
          >
            {t.btnSyncPdf}
          </button>

          {isCompiling && (
            <button
              type="button"
              className="wq-btn wq-btn-danger"
              onClick={() => void handleCancelCompile()}
            >
              {t.btnStop}
            </button>
          )}

          <button
            type="button"
            className="wq-btn"
            onClick={() => {
              if (workspaceView !== "code-split") {
                setWorkspaceView("code-split");
                window.setTimeout(() => editorRef.current?.openSearch(), 30);
              } else {
                editorRef.current?.openSearch();
              }
            }}
          >
            {t.btnSearch}
          </button>
          <button type="button" className="wq-btn" onClick={handleNewDocument}>
            {t.btnNew}
          </button>
          <button
            type="button"
            className="wq-btn wq-btn-primary"
            onClick={() => void handleSave()}
          >
            {doc.isReadonlyCorpus || !doc.path ? t.btnSaveAs : t.btnSave}
          </button>
        </div>
      </header>

      {isDraggingFiles && <div className="wq-drop-banner">{t.dropBanner}</div>}

      {errorMsg && (
        <div className="wq-banner-error" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => setErrorMsg(null)}
          >
            {t.close}
          </button>
        </div>
      )}

      {showSaveAs && (
        <form
          className="wq-saveas-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (saveAsPath.trim()) {
              void handleSaveToPath(saveAsPath.trim());
            }
          }}
        >
          <label htmlFor="saveas-input">{t.saveAsLabel}</label>
          <input
            id="saveas-input"
            type="text"
            dir="ltr"
            value={saveAsPath}
            onChange={(e) => setSaveAsPath(e.target.value)}
            placeholder="/chemin/vers/mon-document.tex"
          />
          <button type="submit" className="wq-btn wq-btn-primary">
            {t.validate}
          </button>
          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowSaveAs(false)}
          >
            {t.cancel}
          </button>
        </form>
      )}

      {showImageTool && (
        <ImageToolPanel
          projectTexPath={doc.path || null}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          folderImages={folderImages}
          initialPaths={droppedImages}
          uiLang={uiLang}
          onInsertFigure={handleInsertFigureFromTool}
          onClose={() => setShowImageTool(false)}
        />
      )}

      {showTableEditor && (
        <TableEditorPanel
          uiLang={uiLang}
          onInsertTable={handleInsertTableFromEditor}
          onClose={() => setShowTableEditor(false)}
        />
      )}

      {showTexEnvModal && (
        <TexEnvPanel
          uiLang={uiLang}
          envInfo={texEnvInfo}
          pkgIndex={localPackageIndex}
          customBinDir={customTexBinDir}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          allowShellEscape={doc.isReadonlyCorpus ? false : allowShellEscape}
          installingPackage={installingPackage}
          installFeedback={installFeedback}
          onApplyCustomBinDir={(nextDir) => {
            saveCustomTexBinDir(nextDir);
            setCustomTexBinDir(nextDir);
            void refreshTexEnvironment(nextDir, doc.path || null, true);
          }}
          onReindexPackages={() =>
            void refreshTexEnvironment(customTexBinDir, doc.path || null, true)
          }
          onToggleShellEscape={(enabled) => {
            if (doc.isReadonlyCorpus) {
              return;
            }
            setAllowShellEscape(enabled);
            saveProjectShellEscape(doc.path || null, enabled);
          }}
          onInstallPackage={(pkgName) => void handleInstallMissingPackage(pkgName)}
          onClose={() => setShowTexEnvModal(false)}
        />
      )}

      <main
        className={`wq-workspace ${workspaceView !== "code-split" ? "is-word-full" : ""} ${sidebarTab === "theme" ? "is-theme-open" : ""}`}
      >
        <aside className="wq-sidebar" aria-label={t.sidebarTitle}>
          <div className="wq-sidebar-tabs" role="tablist" aria-label={t.sidebarTitle}>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "files"}
              className={`wq-sidebar-tab ${sidebarTab === "files" ? "active" : ""}`}
              onClick={() => setSidebarTab("files")}
            >
              {t.sidebarTabFiles}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "outline"}
              className={`wq-sidebar-tab ${sidebarTab === "outline" ? "active" : ""}`}
              onClick={() => setSidebarTab("outline")}
            >
              <span>{t.sidebarTabOutline}</span>
              {latexOutline.headings.length > 0 && (
                <span className="wq-tab-count">
                  {latexOutline.headings.length}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "theme"}
              className={`wq-sidebar-tab ${sidebarTab === "theme" ? "active" : ""}`}
              onClick={() => setSidebarTab("theme")}
            >
              <span>{t.sidebarTabTheme}</span>
              {activeThemeConfig && (
                <span className="wq-theme-dot" aria-hidden="true" />
              )}
            </button>
          </div>

          {sidebarTab === "files" ? (
            <>
              <div className="wq-sidebar-header">
                <span className="wq-sidebar-title">{t.sidebarTitle}</span>
                {currentDir && (
                  <button
                    type="button"
                    className="wq-btn-inline"
                    onClick={() => void refreshDir(parentDirectoryOf(currentDir))}
                  >
                    {t.parentDir}
                  </button>
                )}
              </div>
              <div className="wq-current-dir" dir="ltr" title={currentDir}>
                {currentDir || t.browserFallbackDir}
              </div>
              <ul className="wq-file-list">
                {entries.map((item) => (
                  <li key={item.path}>
                    <button
                      type="button"
                      className={`wq-file-item ${doc.path === item.path ? "active" : ""}`}
                      onClick={() => {
                        if (item.isDir) {
                          void refreshDir(item.path);
                        } else if (item.isImage) {
                          setDroppedImages([item.path]);
                          setShowImageTool(true);
                        } else {
                          void handleOpenFile(item.path);
                        }
                      }}
                    >
                      <span className="wq-item-kind">
                        {item.isDir ? t.dirTag : item.isImage ? t.imgTag : ".tex"}
                      </span>
                      <span className="wq-item-name" dir="ltr">
                        {item.name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : sidebarTab === "outline" ? (
            <LatexOutlinePanel
              outline={latexOutline}
              activeLine={cursor.line}
              uiLang={uiLang}
              onJumpToLine={(ln) => jumpToSourceLine(ln, true)}
            />
          ) : (
            <ThemeStudioPanel
              layout="docked"
              projectTexPath={doc.path || null}
              docSessionId={docSessionId}
              isReadonlyCorpus={doc.isReadonlyCorpus}
              docContent={doc.content}
              uiLang={uiLang}
              initialConfig={activeThemeConfig}
              onPreviewConfigChange={setActiveThemeConfig}
              onAppliedTheme={handleAppliedTheme}
              onResetThemePreview={(restoredConfig) => {
                setEphemeralTheme(null);
                setActiveThemeConfig(restoredConfig);
              }}
              onOpenRawThemeFile={(themeTexPath) => {
                setSidebarTab("files");
                void handleOpenFile(themeTexPath);
              }}
            />
          )}
        </aside>

        {workspaceView !== "pdf-full" && (
          <section
            className="wq-editor-pane"
            aria-label={workspaceView === "code-split" ? "CodeMirror 6" : "Word Visuel"}
            style={visualThemeStyle}
          >
            {workspaceView === "code-split" ? (
              <CodeMirrorPane
                ref={editorRef}
                docSessionId={docSessionId}
                value={doc.content}
                mode="code"
                uiLang={uiLang}
                completionData={completionData}
                onChange={(nextContent) =>
                  setDoc((prev) => ({ ...prev, content: nextContent }))
                }
                onCursorChange={setCursor}
                onForwardSync={() => void handleForwardSyncLine()}
              />
            ) : (
              <WordVisualEditor
                ref={visualEditorRef}
                docSessionId={docSessionId}
                value={doc.content}
                projectTexPath={doc.path || null}
                uiLang={uiLang}
                hasChapters={latexOutline.hasChapters}
                docClassInfo={docClassInfo}
                chapterCount={chapterCount}
                outline={latexOutline}
                availableFonts={availableFonts}
                activeDocFont={activeDocFont}
                availableArabicFonts={availableArabicFonts}
                activeArabicFont={activeArabicFont}
                bilingualMode={bilingualMode}
                effectiveMainLang={effectiveMainLang}
                arabicDigits={arabicDigits}
                activeMarginsCm={activeThemeConfig?.marginsCm.top ?? 2.5}
                activeLineSpacing={activeThemeConfig?.lineSpacing ?? "onehalf"}
                bibEntries={projectAssets.bibEntries}
                fullPageMode={workspaceView === "visual-word"}
                onChange={(nextContent) =>
                  setDoc((prev) => ({ ...prev, content: nextContent }))
                }
                onCursorLineChange={(ln) =>
                  setCursor((prev) => ({ ...prev, line: ln }))
                }
                onEnsurePackages={handleEnsurePackages}
                onChangeDocumentFont={(font) => void handleChangeDocumentFont(font)}
                onChangeArabicFont={(font) => void handleChangeArabicFont(font)}
                onChangeBilingualSettings={(patch) =>
                  void handleChangeBilingualSettings(patch)
                }
                onChangeDocumentLayout={(patch) => void handleChangeDocumentLayout(patch)}
                onUpdateTitleMeta={handleUpdateTitleMeta}
                onOpenThemeTab={() => setSidebarTab("theme")}
                onJumpToLine={(ln) => jumpToSourceLine(ln, true)}
                onSwitchToCodeMode={() => switchWorkspaceView("code-split")}
                onOpenImageTool={() => {
                  setDroppedImages([]);
                  setShowImageTool(true);
                }}
                onOpenAdvancedTableTool={() => setShowTableEditor(true)}
              />
            )}
          </section>
        )}

        {workspaceView !== "visual-word" && (
          <section className="wq-preview-pane" aria-label={t.previewHeading}>
            <PdfPreviewPane
              ref={pdfPreviewRef}
              isCompiling={isCompiling}
              compileResult={lastCompile}
              figures={detectedFigures}
              uiLang={uiLang}
              onCompileFull={() => void runCompilation("full")}
              onBackwardSyncClick={(page, xPt, yPt) =>
                void handleBackwardSync(page, xPt, yPt)
              }
              onJumpToLine={(ln) => {
                if (workspaceView === "pdf-full") {
                  switchWorkspaceView("visual-word");
                  window.setTimeout(() => visualEditorRef.current?.jumpToLine(ln), 40);
                } else {
                  jumpToSourceLine(ln, true);
                  void handleForwardSyncLine(ln);
                }
              }}
              onApplyDiagnosticFix={handleApplyDiagnosticFix}
              onResizeFigureWidth={handleResizeFigureOnPdf}
              onInstallPackage={(sty) => void handleInstallMissingPackage(sty)}
              installingPackage={installingPackage}
              installFeedback={installFeedback}
            />
          </section>
        )}
      </main>

      <footer className="wq-statusbar">
        <span>{statusMsg}</span>
        <div className="wq-status-meta">
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => setShowTexEnvModal(true)}
            title={t.texEnvBtnTitle}
          >
            {formatDistroBadge(texEnvInfo, localPackageIndex?.packages.length ?? null)}
          </button>
          <span
            className="wq-status-bidi"
            title={`Langue active : ${effectiveMainLang} (${bilingualMode === "auto" ? "détection auto" : "verrouillée"})`}
          >
            {(bilingualStats.hasArabic && bilingualStats.latinChars > 0
              ? effectiveMainLang === "arabic"
                ? "AR+FR"
                : `${effectiveMainLang === "english" ? "EN" : "FR"}+AR`
              : effectiveMainLang === "arabic"
                ? "AR"
                : effectiveMainLang === "english"
                  ? "EN"
                  : "FR") + (bilingualMode === "auto" ? " · Auto" : "")}
          </span>
          <span className="wq-status-mode">
            {workspaceView === "code-split"
              ? t.viewCodePdf
              : workspaceView === "pdf-full"
                ? t.viewPdfFull
                : t.viewWordFull}
          </span>
          <span dir="ltr">
            L{cursor.line}, Col {cursor.column} ({cursor.direction.toUpperCase()})
          </span>
          <span>
            {lineCount} {t.linesUnit}
          </span>
          <span>{doc.hasBom ? t.utf8Bom : "UTF-8"}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={toggleLineEnding}
            title="Basculer entre LF (Unix) et CRLF (Windows)"
          >
            {doc.lineEnding}
          </button>
          {doc.sha256 && <span>sha256:{doc.sha256.slice(0, 10)}</span>}
        </div>
      </footer>
    </div>
  );
}
