import { useEffect, useMemo, useRef, useState } from "react";
import {
  ACADEMIC_PRESET_IDS,
  createThemePreset,
  defaultHeadingLevelStyle,
  getThemeTexRelPath,
  LATEX_ORIGINAL_MAIN_FONT,
  normalizeHexColor,
  parseThemeConfig,
  serializeThemeConfig,
  type AcademicChapterVisualStyle,
  type HeadingAlign,
  type HeadingFontRole,
  type HeadingLatexSize,
  type HeadingLevelId,
  type HeadingLevelStyle,
  type HeadingNumberingStyle,
  type HeadingRuleKind,
  type ParagraphHeadingMode,
  type ThemeCalloutBorderStyle,
  type ThemeColorOverrides,
  type ThemeHeadingStyle,
  type ThemeInjectionMode,
  type ThemeLanguageCode,
  type ThemeLineSpacing,
  type ThemePaperSize,
  type ThemeProfileId,
  type TocTargetId,
  transpileThemeToLatex,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import { DocumentComponentsSection } from "../components/DocumentComponentsSection.tsx";
import { FontPickerDropdown } from "../components/FontPickerDropdown.tsx";
import { StructurePreviewCard } from "../components/StructurePreviewCard.tsx";
import { IconClose, IconPalette } from "../components/UiIcons.tsx";
import { DocumentStyleCards } from "./DocumentStyleCards.tsx";
import type { ThemeStyleCardId } from "../stores/useUiStore.ts";
import {
  countChaptersInSource,
  detectDocumentClassInfo,
  updateDocumentClassInSource,
} from "../editor/visual/latexDocumentActions.ts";
import { isTauriRuntime, parentDirectoryOf } from "../fsClient.ts";
import {
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";
import {
  buildFontOptionsList,
  buildMathFontOptions,
  canApplyThemeInWorkspace,
  canSaveThemeToDisk,
  deleteUserTheme,
  exportThemeAsSty,
  listSystemFonts,
  listUserThemes,
  type LoadedProjectTheme,
  loadProjectTheme,
  prepareDocumentForTheme,
  QUICK_PALETTES,
  resolveThemeStudioInitialState,
  type SavedUserThemeItem,
  saveProjectTheme,
  saveUserTheme,
  type SystemFontsCatalog,
  type ThemeStudioGuardMode,
  transitionThemeGuardMode,
} from "../themeClient.ts";

export interface AppliedThemePayload {
  nextDocContent: string;
  summaryMsg: string;
  config: WathiqaThemeConfig;
  themeJson: string;
  themeTex: string;
  persistedToDisk: boolean;
}

interface ThemeStudioPanelProps {
  projectTexPath: string | null;
  docSessionId?: number;
  isReadonlyCorpus: boolean;
  docContent: string;
  uiLang?: UiLang;
  uiMode?: "simple" | "pro";
  focusedCard?: ThemeStyleCardId | null;
  onOpenCoverPageStudio?: () => void;
  onEnableChapters?: () => void;
  onOpenTikzForLevel?: (
    level: HeadingLevelId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
  onOpenTikzForToc?: (
    target: TocTargetId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
  layout?: "docked" | "modal";
  initialConfig?: WathiqaThemeConfig | null;
  onPreviewConfigChange?: (config: WathiqaThemeConfig) => void;
  onHoverPreviewFont?: (fontName: string | null) => void;
  onAppliedTheme: (payload: AppliedThemePayload) => void;
  onResetThemePreview?: (restoredConfig: WathiqaThemeConfig | null) => void;
  onOpenRawThemeFile: (themeTexPath: string) => void;
  onInsertLocalComponent?: (latex: string, requiredPackages: string[]) => void;
  onClose?: () => void;
}

type StudioTabId = "themes" | "fonts" | "colors" | "structure" | "components";

const PROFILE_LABELS: ReadonlyArray<{
  id: ThemeProfileId;
  label: string;
  hint: string;
}> = [
  { id: "latex-classic", label: "LaTeX Classique", hint: "Original · Latin Modern" },
  { id: "thesis", label: "Thèse / Mémoire", hint: "Chapitres · Recto-verso" },
  { id: "ieee-acm", label: "IEEE / ACM", hint: "Times · Publication" },
  { id: "book-academic", label: "Livre Universitaire", hint: "Pagella · Encadrés" },
  { id: "beamer", label: "Beamer", hint: "Diapositives 16:9" },
];

const BEAMER_THEMES = [
  "Madrid",
  "Berlin",
  "Copenhagen",
  "Frankfurt",
  "Boadilla",
  "default",
];

function downloadTextFile(filename: string, content: string, mime = "text/plain"): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function ThemeStudioPanel({
  projectTexPath,
  docSessionId = 0,
  isReadonlyCorpus,
  docContent,
  uiLang = "fr",
  uiMode = "pro",
  focusedCard = null,
  onOpenCoverPageStudio,
  onEnableChapters,
  onOpenTikzForLevel,
  onOpenTikzForToc,
  layout = "docked",
  initialConfig = null,
  onPreviewConfigChange,
  onHoverPreviewFont,
  onAppliedTheme,
  onResetThemePreview,
  onOpenRawThemeFile,
  onInsertLocalComponent,
  onClose,
}: ThemeStudioPanelProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);

  const latestDocContentRef = useRef(docContent);
  latestDocContentRef.current = docContent;

  const latestInitialConfigRef = useRef(initialConfig);
  latestInitialConfigRef.current = initialConfig;

  const onPreviewConfigChangeRef = useRef(onPreviewConfigChange);
  onPreviewConfigChangeRef.current = onPreviewConfigChange;

  const initialFallback = useMemo(
    () => initialConfig ?? resolveThemeStudioInitialState(null, docContent).config,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const loadedConfigRef = useRef<WathiqaThemeConfig>(initialFallback);
  const loadedProjectThemeRef = useRef<LoadedProjectTheme | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [config, setConfig] = useState<WathiqaThemeConfig>(initialFallback);
  const [studioTab, setStudioTab] = useState<StudioTabId>("themes");
  const [activeHeadingLvl, setActiveHeadingLvl] =
    useState<HeadingLevelId>("section");
  const [guardMode, setGuardMode] = useState<ThemeStudioGuardMode>("normal");
  const [fontsCatalog, setFontsCatalog] = useState<SystemFontsCatalog>({
    allFonts: [
      LATEX_ORIGINAL_MAIN_FONT,
      "Latin Modern Sans",
      "Latin Modern Mono",
      "TeX Gyre Termes",
      "TeX Gyre Pagella",
      "Amiri",
      "FreeSerif",
    ],
    arabicFonts: ["Amiri", "FreeSerif"],
    mathFonts: [
      "Latin Modern Math",
      "TeX Gyre Termes Math",
      "TeX Gyre Pagella Math",
    ],
    source: "init",
  });
  const [userThemes, setUserThemes] = useState<SavedUserThemeItem[]>([]);
  const [saveThemeName, setSaveThemeName] = useState<string>("");
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);
  const docThemeRelPath = useMemo(
    () => getThemeTexRelPath(projectTexPath),
    [projectTexPath],
  );
  const [rawThemeTexPath, setRawThemeTexPath] = useState<string | null>(
    projectTexPath
      ? `${parentDirectoryOf(projectTexPath)}/${getThemeTexRelPath(projectTexPath)}`
      : null,
  );
  const [hashInfo, setHashInfo] = useState<{
    expected: string | null;
    actual: string | null;
  }>({
    expected: null,
    actual: null,
  });
  const [uniformMargins, setUniformMargins] = useState<boolean>(
    initialFallback.marginsCm.top === initialFallback.marginsCm.bottom &&
      initialFallback.marginsCm.left === initialFallback.marginsCm.right &&
      initialFallback.marginsCm.top === initialFallback.marginsCm.left,
  );
  const [previewTab, setPreviewTab] = useState<"visual" | "code">("visual");
  const [injectInput, setInjectInput] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setPanelError(null);

    void Promise.all([
      listSystemFonts(),
      listUserThemes().catch(() => [] as SavedUserThemeItem[]),
      projectTexPath ? loadProjectTheme(projectTexPath) : Promise.resolve(null),
    ])
      .then(([catalog, savedList, loaded]) => {
        if (!active) {
          return;
        }
        loadedProjectThemeRef.current = loaded;
        setFontsCatalog(catalog);
        setUserThemes(savedList);
        if (loaded?.themeTexPath) {
          setRawThemeTexPath(loaded.themeTexPath);
        } else {
          setRawThemeTexPath(
            projectTexPath
              ? `${parentDirectoryOf(projectTexPath)}/${getThemeTexRelPath(projectTexPath)}`
              : null,
          );
        }

        const resolved = resolveThemeStudioInitialState(
          loaded,
          latestDocContentRef.current,
        );
        const hasSavedJson = Boolean(
          loaded?.themeJson && loaded.themeJson.trim().length > 0,
        );
        const nextConfig =
          !hasSavedJson && latestInitialConfigRef.current
            ? latestInitialConfigRef.current
            : resolved.config;

        loadedConfigRef.current = nextConfig;
        setConfig(nextConfig);
        setGuardMode(resolved.guardMode);
        setUniformMargins(
          nextConfig.marginsCm.top === nextConfig.marginsCm.bottom &&
            nextConfig.marginsCm.left === nextConfig.marginsCm.right &&
            nextConfig.marginsCm.top === nextConfig.marginsCm.left,
        );
        if (resolved.protection.check) {
          setHashInfo({
            expected: resolved.protection.check.expectedHash,
            actual: resolved.protection.check.actualHash,
          });
        } else {
          setHashInfo({ expected: null, actual: null });
        }
        if (resolved.jsonParseError) {
          setPanelError(resolved.jsonParseError);
        }
      })
      .catch((err) => {
        if (active) {
          setPanelError(String(err));
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [docSessionId, projectTexPath]);

  useEffect(() => {
    if (isLoading || config === loadedConfigRef.current) {
      return;
    }
    onPreviewConfigChangeRef.current?.(config);
  }, [config, isLoading]);

  // Synchronise les mises à jour externes (ex. assignation depuis l'Atelier TikZ ou passage en Rapport)
  useEffect(() => {
    if (isLoading || !initialConfig) return;
    setConfig((prev) => {
      const sameCustom =
        prev.customTikzHeadings === initialConfig.customTikzHeadings;
      const sameKind = prev.documentKind === initialConfig.documentKind;
      const sameTocHeader =
        prev.toc?.customTikzHeader === initialConfig.toc?.customTikzHeader;
      const sameTocLevels =
        prev.toc?.customTikzLevels === initialConfig.toc?.customTikzLevels;
      if (sameCustom && sameKind && sameTocHeader && sameTocLevels) return prev;
      return {
        ...prev,
        documentKind: initialConfig.documentKind,
        customTikzHeadings: initialConfig.customTikzHeadings,
        toc:
          sameTocHeader && sameTocLevels
            ? prev.toc
            : {
                ...(prev.toc ?? {}),
                ...(initialConfig.toc ?? {}),
                customTikzHeader: initialConfig.toc?.customTikzHeader,
                customTikzLevels: initialConfig.toc?.customTikzLevels,
              },
      };
    });
  }, [
    isLoading,
    initialConfig?.customTikzHeadings,
    initialConfig?.documentKind,
    initialConfig?.toc?.customTikzHeader,
    initialConfig?.toc?.customTikzLevels,
  ]);

  useEffect(() => {
    if (layout !== "modal" || !onClose) return;
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [layout, onClose]);

  const transpiled = useMemo(() => transpileThemeToLatex(config), [config]);

  const injectionMode: ThemeInjectionMode =
    config.injectionMode ?? "external_file";
  const controlsLocked =
    injectionMode !== "inline_preamble" &&
    (guardMode === "conflict_prompt" || guardMode === "keep_manual_raw");

  const canApply =
    injectionMode === "inline_preamble" || canApplyThemeInWorkspace(guardMode);
  const willSaveExternalToDisk =
    injectionMode !== "inline_preamble" &&
    canSaveThemeToDisk(
      guardMode,
      isReadonlyCorpus,
      Boolean(projectTexPath && projectTexPath.trim()),
    );

  const allFontsList = useMemo(
    () => buildFontOptionsList(fontsCatalog.allFonts, config.fonts.main),
    [config.fonts.main, fontsCatalog.allFonts],
  );
  const arabicFontsList = useMemo(
    () => buildFontOptionsList(fontsCatalog.arabicFonts, config.fonts.arabic),
    [config.fonts.arabic, fontsCatalog.arabicFonts],
  );
  const mathFontOptions = useMemo(
    () =>
      buildMathFontOptions(
        fontsCatalog.mathFonts ?? ["Latin Modern Math"],
        config.fonts.main,
      ),
    [config.fonts.main, fontsCatalog.mathFonts],
  );

  const supportsChapters =
    config.documentKind === "report" || config.documentKind === "book";

  const handleSelectProfile = (profileId: ThemeProfileId) => {
    const next = createThemePreset(profileId);
    setConfig((prev) => ({
      ...next,
      languages: prev.languages,
      injectionMode: prev.injectionMode ?? next.injectionMode,
    }));
    setUniformMargins(
      next.marginsCm.top === next.marginsCm.bottom &&
        next.marginsCm.left === next.marginsCm.right &&
        next.marginsCm.top === next.marginsCm.left,
    );
  };

  const updateColorOverride = (
    key: keyof ThemeColorOverrides,
    hex: string | undefined,
  ) => {
    setConfig((prev) => {
      const nextOv: ThemeColorOverrides = { ...(prev.colorOverrides ?? {}) };
      if (hex === undefined) {
        delete nextOv[key];
      } else {
        (nextOv as Record<string, string | boolean>)[key] = hex;
      }
      const hasKeys = Object.keys(nextOv).length > 0;
      return {
        ...prev,
        colorOverrides: hasKeys ? nextOv : undefined,
      };
    });
  };

  const updateHeadingLevel = (
    lvl: HeadingLevelId,
    patch: Partial<HeadingLevelStyle>,
  ) => {
    setConfig((prev) => {
      const curGranular = prev.headingsGranular ?? {
        mode: "granular",
        levels: {},
      };
      const curLvl = curGranular.levels[lvl] ?? defaultHeadingLevelStyle(lvl);
      return {
        ...prev,
        headingsGranular: {
          ...curGranular,
          mode: "granular",
          levels: {
            ...curGranular.levels,
            [lvl]: { ...curLvl, ...patch },
          },
        },
      };
    });
  };

  const handleMarginChange = (
    side: "top" | "bottom" | "left" | "right" | "all",
    rawVal: string,
  ) => {
    const val = Number.parseFloat(rawVal);
    if (!Number.isFinite(val)) {
      return;
    }
    const clamped = Math.round(Math.min(5, Math.max(0.5, val)) * 10) / 10;
    setConfig((prev) => ({
      ...prev,
      customMarginsEnabled: true,
      marginsCm:
        side === "all"
          ? {
              ...prev.marginsCm,
              top: clamped,
              bottom: clamped,
              left: clamped,
              right: clamped,
            }
          : { ...prev.marginsCm, [side]: clamped },
    }));
  };

  const handleToggleArabicSecondary = (enabled: boolean) => {
    setConfig((prev) => {
      if (prev.languages.main === "arabic") {
        const secs: ThemeLanguageCode[] = enabled
          ? Array.from(new Set([...prev.languages.secondary, "french" as const]))
          : prev.languages.secondary.filter((l) => l !== "french");
        return { ...prev, languages: { ...prev.languages, secondary: secs } };
      }
      const secs: ThemeLanguageCode[] = enabled
        ? Array.from(new Set([...prev.languages.secondary, "arabic" as const]))
        : prev.languages.secondary.filter((l) => l !== "arabic");
      return { ...prev, languages: { ...prev.languages, secondary: secs } };
    });
  };

  const handleSaveToUserLibrary = async () => {
    const name = saveThemeName.trim() || config.name || "Mon thème académique";
    const id =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || `theme-${Date.now()}`;
    const namedConfig: WathiqaThemeConfig = { ...config, name };
    try {
      const saved = await saveUserTheme({
        id: `${id}-${Date.now().toString(36).slice(-4)}`,
        name,
        themeJson: serializeThemeConfig(namedConfig),
      });
      setUserThemes((prev) => [
        saved,
        ...prev.filter((item) => item.id !== saved.id),
      ]);
      setSaveThemeName("");
      setLibraryNotice(`Thème « ${saved.name} » enregistré dans Mes Thèmes.`);
    } catch (err) {
      setPanelError(String(err));
    }
  };

  const handleDuplicateUserTheme = async (item: SavedUserThemeItem) => {
    try {
      const parsed = parseThemeConfig(item.themeJson);
      const copyName = `${item.name} (copie)`;
      const saved = await saveUserTheme({
        id: `${item.id.slice(0, 40)}-copy-${Date.now().toString(36).slice(-4)}`,
        name: copyName,
        themeJson: serializeThemeConfig({ ...parsed, name: copyName }),
      });
      setUserThemes((prev) => [saved, ...prev]);
      setLibraryNotice(`Dupliqué : « ${copyName} ».`);
    } catch (err) {
      setPanelError(String(err));
    }
  };

  const handleDeleteUserTheme = async (id: string) => {
    try {
      await deleteUserTheme(id);
      setUserThemes((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setPanelError(String(err));
    }
  };

  const handleLoadUserTheme = (item: SavedUserThemeItem) => {
    try {
      const parsed = parseThemeConfig(item.themeJson);
      setConfig(parsed);
      setLibraryNotice(`Thème « ${item.name} » chargé.`);
    } catch (err) {
      setPanelError(String(err));
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseThemeConfig(text);
      setConfig(parsed);
      const saved = await saveUserTheme({
        id: `import-${Date.now().toString(36)}`,
        name: parsed.name || file.name.replace(/\.json$/i, ""),
        themeJson: serializeThemeConfig(parsed),
      });
      setUserThemes((prev) => [saved, ...prev]);
      setLibraryNotice(`Thème « ${saved.name} » importé.`);
    } catch (err) {
      setPanelError(String(err));
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(transpiled.texWithHeader);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleReset = () => {
    const loaded = loadedProjectThemeRef.current;
    const resolved = resolveThemeStudioInitialState(
      loaded,
      latestDocContentRef.current,
    );
    const hasSavedJson = Boolean(
      loaded?.themeJson && loaded.themeJson.trim().length > 0,
    );
    loadedConfigRef.current = resolved.config;
    setConfig(resolved.config);
    setGuardMode(resolved.guardMode);
    setUniformMargins(
      resolved.config.marginsCm.top === resolved.config.marginsCm.bottom &&
        resolved.config.marginsCm.left === resolved.config.marginsCm.right &&
        resolved.config.marginsCm.top === resolved.config.marginsCm.left,
    );
    onResetThemePreview?.(hasSavedJson ? resolved.config : null);
  };

  const handleApplyTheme = async () => {
    if (!canApply || isSaving) {
      return;
    }
    setPanelError(null);
    setIsSaving(true);
    try {
      const themeJson = serializeThemeConfig(config);
      if (willSaveExternalToDisk && projectTexPath && isTauriRuntime()) {
        await saveProjectTheme({
          projectTexPath,
          themeJson,
          themeTex: transpiled.texWithHeader,
          forceOverwrite: guardMode === "revert_authorized",
        });
      }
      let sourceToPrepare = docContent;
      const curClassInfo = detectDocumentClassInfo(docContent);
      if (
        injectInput &&
        curClassInfo.docClass !== config.documentKind &&
        (config.documentKind !== "article" ||
          countChaptersInSource(docContent) === 0)
      ) {
        sourceToPrepare = updateDocumentClassInSource(docContent, {
          docClass: config.documentKind,
        });
      }
      const nextDoc = prepareDocumentForTheme(sourceToPrepare, {
        injectInput,
        documentKind: config.documentKind,
        injectionMode,
        texBody: transpiled.texBody,
        customMarginsEnabled: config.customMarginsEnabled,
        themeFile: docThemeRelPath,
      });
      const targetNote =
        injectionMode === "inline_preamble"
          ? "intégré dans le préambule .tex"
          : willSaveExternalToDisk
            ? docThemeRelPath
            : isReadonlyCorpus
              ? "aperçu /tmp (corpus protégé)"
              : "aperçu /tmp (brouillon)";
      const summary = `Thème « ${config.name} » (${config.printMonochrome ? "N&B" : "Couleur"}) appliqué (${targetNote}).`;
      onAppliedTheme({
        nextDocContent: nextDoc,
        summaryMsg: summary,
        config,
        themeJson,
        themeTex: transpiled.texWithHeader,
        persistedToDisk: willSaveExternalToDisk,
      });
    } catch (err) {
      const msg = String(err);
      if (msg.includes("wathiqa-hash") || msg.includes("modifié manuellement")) {
        setGuardMode("conflict_prompt");
      }
      setPanelError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const previewPalette = useMemo(
    () =>
      config.printMonochrome
        ? {
            primary: "#111111",
            accent: "#444444",
            text: "#000000",
            muted: "#555555",
            surface: "#F4F4F4",
            border: "#888888",
          }
        : config.palette,
    [config.palette, config.printMonochrome],
  );

  const hasArabicActive =
    config.languages.main === "arabic" ||
    config.languages.secondary.includes("arabic");

  const applyButtonLabel = isSaving
    ? t.recompiling
    : injectionMode === "inline_preamble"
      ? "Intégrer au préambule .tex"
      : guardMode === "revert_authorized"
        ? t.themeRegenerateBtn
        : !willSaveExternalToDisk
          ? t.themeApplyPreviewBtn
          : t.themeApplyBtn;

  const activeHeadingStyle =
    config.headingsGranular?.levels[activeHeadingLvl] ??
    defaultHeadingLevelStyle(activeHeadingLvl);

  const hf = config.headerFooter;
  const ov = config.colorOverrides ?? {};
  const typo = config.typography ?? { paragraphMode: "indent" as const };
  const thm = config.theorems ?? {
    mode: "none" as const,
    numberWithin: "section" as const,
  };

  const statusBanners = (
    <>
      {guardMode === "conflict_prompt" && injectionMode !== "inline_preamble" && (
        <div className="wq-theme-conflict-banner" role="alert">
          <div>
            <strong>{t.themeConflictTitle}</strong>
            <p>{t.themeConflictBody}</p>
            {hashInfo.actual && (
              <p className="wq-theme-hash-diff" dir="ltr">
                expected:{" "}
                <code>
                  {hashInfo.expected ? hashInfo.expected.slice(0, 12) : "none"}
                </code>{" "}
                · disk: <code>{hashInfo.actual.slice(0, 12)}</code>
              </p>
            )}
          </div>
          <div className="wq-theme-conflict-actions">
            <button
              type="button"
              className="wq-btn"
              onClick={() =>
                setGuardMode((m) => transitionThemeGuardMode(m, "keep_manual"))
              }
            >
              {t.themeKeepManual}
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-danger"
              onClick={() =>
                setGuardMode((m) => transitionThemeGuardMode(m, "revert_visual"))
              }
            >
              {t.themeRevertVisual}
            </button>
          </div>
        </div>
      )}

      {guardMode === "keep_manual_raw" && injectionMode !== "inline_preamble" && (
        <div className="wq-theme-locked-banner">
          <span>{t.themeLockedNotice}</span>
          <div className="wq-theme-conflict-actions">
            {rawThemeTexPath && (
              <button
                type="button"
                className="wq-btn wq-btn-primary"
                onClick={() => onOpenRawThemeFile(rawThemeTexPath)}
              >
                {t.themeOpenRawBtn}
              </button>
            )}
            <button
              type="button"
              className="wq-btn"
              onClick={() =>
                setGuardMode((m) => transitionThemeGuardMode(m, "revert_visual"))
              }
            >
              {t.themeUnlockBtn}
            </button>
          </div>
        </div>
      )}

      {isReadonlyCorpus && (
        <div className="wq-theme-notice-info">{t.themeCorpusPreviewNotice}</div>
      )}

      {!isReadonlyCorpus && !projectTexPath && (
        <div className="wq-theme-notice-info">{t.themeDraftNotice}</div>
      )}

      {libraryNotice && (
        <div className="wq-theme-notice-info" role="status">
          <span>{libraryNotice}</span>
          <button
            type="button"
            className="wq-modal-close-btn"
            onClick={() => setLibraryNotice(null)}
            aria-label={t.close}
          >
            <IconClose size={13} />
          </button>
        </div>
      )}

      {panelError && (
        <div className="wq-banner-error" role="alert">
          <span>{panelError}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => setPanelError(null)}
            aria-label={t.close}
          >
            <IconClose size={12} />
          </button>
        </div>
      )}
    </>
  );

  const studioTabsBar = (
    <div className="wq-theme-tabs" role="tablist" aria-label={t.themeModalTitle}>
      {(
        [
          ["themes", t.themeTabThemes],
          ["fonts", t.themeTabFonts],
          ["colors", t.themeTabColors],
          ["structure", t.themeTabStructure],
          ["components", t.themeTabComponents],
        ] as const
      ).map(([tabId, lbl]) => (
        <button
          key={tabId}
          type="button"
          role="tab"
          aria-selected={studioTab === tabId}
          className={`wq-theme-tab-btn ${studioTab === tabId ? "active" : ""}`}
          onClick={() => setStudioTab(tabId)}
          title={lbl}
        >
          {lbl}
        </button>
      ))}
    </div>
  );

  const controlsFieldset = (
    <fieldset disabled={controlsLocked || isLoading} className="wq-theme-fieldset">
      {studioTab === "themes" && (
        <>
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Bases académiques déverrouillées</span>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={config.printMonochrome}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      printMonochrome: e.target.checked,
                    }))
                  }
                />
                {t.themePrintBwToggle}
              </label>
            </div>
            <div className="wq-theme-presets-grid">
              {PROFILE_LABELS.filter((p) =>
                ACADEMIC_PRESET_IDS.includes(p.id),
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`wq-theme-preset-card ${
                    config.profile === p.id ? "active" : ""
                  }`}
                  onClick={() => handleSelectProfile(p.id)}
                >
                  <strong>{p.label}</strong>
                  <span>{p.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Mes Thèmes ({userThemes.length})</span>
              <div className="wq-theme-quick-palettes">
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="wq-sr-hidden"
                  onChange={(e) => void handleImportJsonFile(e)}
                />
                <button
                  type="button"
                  className="wq-btn-inline"
                  onClick={() => importInputRef.current?.click()}
                >
                  Importer .json
                </button>
                <button
                  type="button"
                  className="wq-btn-inline"
                  onClick={() =>
                    downloadTextFile(
                      `${(config.name || "wathiqa-theme").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`,
                      serializeThemeConfig(config),
                      "application/json",
                    )
                  }
                >
                  Exporter .json
                </button>
                <button
                  type="button"
                  className="wq-btn-inline"
                  onClick={() =>
                    downloadTextFile(
                      "wathiqa-custom-theme.sty",
                      exportThemeAsSty(config),
                      "text/x-tex",
                    )
                  }
                >
                  Exporter .sty
                </button>
              </div>
            </div>

            <div className="wq-theme-library-save-row">
              <input
                type="text"
                value={saveThemeName}
                onChange={(e) => setSaveThemeName(e.target.value)}
                placeholder={config.name || "Nom du thème personnel…"}
              />
              <button
                type="button"
                className="wq-btn wq-btn-primary"
                onClick={() => void handleSaveToUserLibrary()}
              >
                Enregistrer
              </button>
            </div>

            {userThemes.length > 0 && (
              <div className="wq-theme-library-list">
                {userThemes.map((item) => (
                  <div key={item.id} className="wq-theme-library-item">
                    <span>{item.name}</span>
                    <div className="wq-theme-library-actions">
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() => handleLoadUserTheme(item)}
                      >
                        Charger
                      </button>
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() => void handleDuplicateUserTheme(item)}
                      >
                        Dupliquer
                      </button>
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() => void handleDeleteUserTheme(item.id)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {studioTab === "fonts" && (
        <>
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Polices Word &amp; LaTeX (`fontspec` / `unicode-math`)</span>
            </div>
            <div className="wq-img-grid">
              <label>
                Police principale (Corps — Original LaTeX en n°1)
                <FontPickerDropdown
                  value={config.fonts.main}
                  installedFonts={allFontsList}
                  arabicFonts={arabicFontsList}
                  role="all"
                  onHoverPreview={onHoverPreviewFont}
                  onChange={(f) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, main: f },
                    }))
                  }
                />
              </label>

              <label>
                Police des titres
                <FontPickerDropdown
                  value={config.fonts.headings ?? ""}
                  installedFonts={allFontsList}
                  arabicFonts={arabicFontsList}
                  role="all"
                  allowInheritOption
                  inheritLabel="Hériter de la police principale"
                  onChange={(f) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, headings: f },
                    }))
                  }
                />
              </label>

              <label>
                Police Mathématique (`unicode-math`)
                <select
                  value={config.fonts.math ?? "latex-default"}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, math: e.target.value },
                    }))
                  }
                >
                  {mathFontOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Police sans-serif (`\textsf`)
                <FontPickerDropdown
                  value={config.fonts.sans}
                  installedFonts={allFontsList}
                  role="sans"
                  onChange={(f) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, sans: f },
                    }))
                  }
                />
              </label>

              <label>
                Police monospace (`\texttt`)
                <FontPickerDropdown
                  value={config.fonts.mono}
                  installedFonts={allFontsList}
                  role="mono"
                  onChange={(f) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, mono: f },
                    }))
                  }
                />
              </label>

              <label>
                Police arabe RTL
                <FontPickerDropdown
                  value={config.fonts.arabic}
                  installedFonts={allFontsList}
                  arabicFonts={arabicFontsList}
                  role="arabic"
                  onChange={(f) =>
                    setConfig((prev) => ({
                      ...prev,
                      fonts: { ...prev.fonts, arabic: f },
                    }))
                  }
                />
              </label>
            </div>
          </div>

          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Langues &amp; bilingue (`babel`)</span>
            </div>
            <div className="wq-img-grid">
              <label>
                Langue principale
                <select
                  value={config.languages.main}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      languages: {
                        ...prev.languages,
                        main: e.target.value as ThemeLanguageCode,
                      },
                    }))
                  }
                >
                  <option value="french">Français (LTR)</option>
                  <option value="english">Anglais (LTR)</option>
                  <option value="arabic">Arabe (RTL)</option>
                </select>
              </label>

              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={
                    config.languages.main === "arabic"
                      ? config.languages.secondary.includes("french")
                      : config.languages.secondary.includes("arabic")
                  }
                  onChange={(e) => handleToggleArabicSecondary(e.target.checked)}
                />
                {config.languages.main === "arabic"
                  ? "Ajouter Français secondaire (LTR)"
                  : "Activer support Arabe bilingue (RTL)"}
              </label>
            </div>
          </div>
        </>
      )}

      {studioTab === "colors" && (
        <>
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Palette globale liée</span>
              <div className="wq-theme-quick-palettes">
                {QUICK_PALETTES.map((qp) => (
                  <button
                    key={qp.id}
                    type="button"
                    className="wq-btn-inline"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        palette: { ...qp.palette },
                      }))
                    }
                    title={qp.label}
                  >
                    <span
                      className="wq-color-dot"
                      style={{ backgroundColor: qp.palette.primary }}
                    />
                    <span
                      className="wq-color-dot"
                      style={{ backgroundColor: qp.palette.accent }}
                    />
                    {qp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="wq-theme-palette-grid">
              {(
                [
                  ["primary", "Primaire"],
                  ["accent", "Accent"],
                  ["text", "Texte"],
                  ["muted", "Secondaire"],
                  ["surface", "Fond encadré"],
                  ["border", "Bordure"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="wq-theme-color-field">
                  <span>{label}</span>
                  <ColorPalettePicker
                    value={config.palette[key]}
                    fallbackColor={config.palette[key]}
                    themePalette={config.palette}
                    label={label}
                    onChange={(hex) => {
                      if (!hex) return;
                      setConfig((prev) => ({
                        ...prev,
                        palette: {
                          ...prev.palette,
                          [key]: `#${normalizeHexColor(hex, prev.palette[key])}`,
                        },
                      }));
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>Couleurs libres par élément (indépendantes)</span>
              {config.colorOverrides && (
                <button
                  type="button"
                  className="wq-btn-inline"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, colorOverrides: undefined }))
                  }
                >
                  Tout réinitialiser
                </button>
              )}
            </div>

            {(
              [
                ["pageBackground", "Fond de page", "#FFFFFF"],
                ["bodyText", "Texte du corps", config.palette.text],
                ["chapterHeading", "Titres Chapitre", config.palette.primary],
                ["sectionHeading", "Titres Section", config.palette.primary],
                ["subsectionHeading", "Titres Sous-section", config.palette.accent],
                ["headingRule", "Filets des titres", config.palette.border],
                ["headerFooterText", "Texte en-têtes/pieds", config.palette.muted],
                ["headerFooterRule", "Filet en-têtes/pieds", config.palette.border],
                ["calloutFrame", "Cadre des boîtes", config.palette.primary],
                ["calloutBackground", "Fond des boîtes", config.palette.surface],
              ] as const
            ).map(([key, label, fb]) => (
              <div key={key} className="wq-theme-override-row">
                <span>{label}</span>
                <ColorPalettePicker
                  allowReset
                  resetLabel="Hériter du thème"
                  value={ov[key]}
                  fallbackColor={fb}
                  themePalette={config.palette}
                  label={label}
                  onChange={(hex) => updateColorOverride(key, hex)}
                />
              </div>
            ))}

            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={Boolean(ov.linksEnabled)}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    colorOverrides: {
                      ...(prev.colorOverrides ?? {}),
                      linksEnabled: e.target.checked,
                    },
                  }))
                }
              />
              Colorer liens, citations et URLs (`hyperref`)
            </label>

            {ov.linksEnabled && (
              <div className="wq-theme-palette-grid">
                {(
                  [
                    ["linkColor", "Liens internes", config.palette.primary],
                    ["citeColor", "Citations", config.palette.accent],
                    ["urlColor", "URLs", config.palette.accent],
                  ] as const
                ).map(([key, lbl, fb]) => (
                  <div key={key} className="wq-theme-color-field">
                    <span>{lbl}</span>
                    <ColorPalettePicker
                      allowReset
                      value={ov[key]}
                      fallbackColor={fb}
                      themePalette={config.palette}
                      onChange={(hex) => updateColorOverride(key, hex)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {studioTab === "structure" && (
        <>
          {config.documentKind !== "beamer" && (
            <div className="wq-theme-section">
              <StructurePreviewCard
                config={config}
                activeLevel={activeHeadingLvl}
                onSelectLevel={(lvl) => {
                  setConfig((prev) => ({
                    ...prev,
                    headingsGranular: {
                      mode: "granular",
                      chapterStyle: prev.headingsGranular?.chapterStyle,
                      levels: prev.headingsGranular?.levels ?? {},
                    },
                  }));
                  setActiveHeadingLvl(lvl);
                }}
              />
            </div>
          )}

          {/* Bloc 1 : Titres niveau par niveau */}
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>1. Parties, Chapitres, Sections &amp; Paragraphes (`titlesec`)</span>
            </div>

            {config.documentKind === "beamer" ? (
              <label>
                Thème Beamer
                <select
                  value={config.beamerTheme ?? "Madrid"}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      beamerTheme: e.target.value,
                    }))
                  }
                >
                  {BEAMER_THEMES.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <div className="wq-theme-subtabs">
                  {(
                    [
                      ["latex-default", "Original LaTeX"],
                      ["preset", "Style rapide"],
                      ["granular", "Sur mesure par niveau"],
                    ] as const
                  ).map(([modeId, lbl]) => (
                    <button
                      key={modeId}
                      type="button"
                      className={`wq-theme-subtab-btn ${
                        (config.headingsGranular?.mode ?? "preset") === modeId
                          ? "active"
                          : ""
                      }`}
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          headingsGranular: {
                            mode: modeId,
                            chapterStyle: prev.headingsGranular?.chapterStyle,
                            levels: prev.headingsGranular?.levels ?? {},
                          },
                        }))
                      }
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {(config.headingsGranular?.mode ?? "preset") === "preset" && (
                  <label>
                    Style rapide des sections
                    <select
                      value={config.headingStyle}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          headingStyle: e.target.value as ThemeHeadingStyle,
                        }))
                      }
                    >
                      <option value="classic">Classique (filet léger)</option>
                      <option value="accent-bar">Barre accent colorée</option>
                      <option value="minimal">Épuré (sans filet)</option>
                    </select>
                  </label>
                )}

                {config.headingsGranular?.mode === "granular" && (
                  <>
                    <div className="wq-theme-subtabs">
                      {(supportsChapters
                        ? (["part", "chapter", "section", "subsection", "subsubsection", "paragraph", "subparagraph"] as const)
                        : (["part", "section", "subsection", "subsubsection", "paragraph", "subparagraph"] as const)
                      ).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          className={`wq-theme-subtab-btn ${
                            activeHeadingLvl === lvl ? "active" : ""
                          }`}
                          onClick={() => setActiveHeadingLvl(lvl)}
                        >
                          \{lvl}
                        </button>
                      ))}
                    </div>

                    {(activeHeadingLvl === "part" || activeHeadingLvl === "chapter") && (
                      <div className="wq-theme-subblock">
                        <div className="wq-theme-sublabel">
                          Style visuel académique (\{activeHeadingLvl})
                        </div>
                        <div className="wq-theme-grid-3">
                          {(
                            [
                              ["classic", "Classique"],
                              ["giant-number", "N° Géant"],
                              ["color-banner", "Bandeau"],
                              ["double-rule", "Double filet"],
                              ["academic-frame", "Encadré"],
                              ["left-bar", "Barre gauche"],
                            ] as Array<[AcademicChapterVisualStyle, string]>
                          ).map(([vId, vLabel]) => (
                            <button
                              key={vId}
                              type="button"
                              aria-pressed={(activeHeadingStyle.visualStyle ?? "classic") === vId}
                              className={`wq-theme-subtab-btn ${
                                (activeHeadingStyle.visualStyle ?? "classic") === vId ? "active" : ""
                              }`}
                              onClick={() => updateHeadingLevel(activeHeadingLvl, { visualStyle: vId })}
                            >
                              {vLabel}
                            </button>
                          ))}
                        </div>
                        <div className="wq-img-grid">
                          <label>
                            Préfixe (ex. Chapitre, Partie, الفصل)
                            <input
                              type="text"
                              value={activeHeadingStyle.prefixLabel ?? ""}
                              placeholder={activeHeadingLvl === "part" ? "Partie" : "Chapitre"}
                              onChange={(e) =>
                                updateHeadingLevel(activeHeadingLvl, {
                                  prefixLabel: e.target.value,
                                })
                              }
                            />
                          </label>
                          <div>
                            <span className="wq-theme-field-label">
                              Couleur du numéro
                            </span>
                            <ColorPalettePicker
                              value={activeHeadingStyle.numberColor}
                              fallbackColor={`#${normalizeHexColor(config.palette.primary, "1E3A5F")}`}
                              allowReset
                              resetLabel="Comme titre"
                              compact
                              onChange={(hex) =>
                                updateHeadingLevel(activeHeadingLvl, {
                                  numberColor: hex,
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {(activeHeadingLvl === "paragraph" ||
                      activeHeadingLvl === "subparagraph") && (
                      <div className="wq-img-grid wq-theme-spacer-sm">
                        <label>
                          Affichage de \{activeHeadingLvl}
                          {"{}"}
                          <select
                            value={activeHeadingStyle.paragraphHeadingMode ?? "runin"}
                            onChange={(e) =>
                              updateHeadingLevel(activeHeadingLvl, {
                                paragraphHeadingMode: e.target.value as ParagraphHeadingMode,
                              })
                            }
                          >
                            <option value="runin">En ligne avec point (académique)</option>
                            <option value="hang">Sur sa propre ligne (bloc)</option>
                            <option value="accent">En ligne + barre d&apos;accent</option>
                          </select>
                        </label>
                        <div>
                          <span className="wq-theme-field-label">
                            Couleur titre \{activeHeadingLvl}
                          </span>
                          <ColorPalettePicker
                            value={
                              activeHeadingLvl === "paragraph"
                                ? config.colorOverrides?.paragraphHeading
                                : config.colorOverrides?.subparagraphHeading
                            }
                            fallbackColor={`#${normalizeHexColor(config.palette.primary, "1E3A5F")}`}
                            allowReset
                            resetLabel="Auto"
                            compact
                            onChange={(hex) =>
                              setConfig((prev) => ({
                                ...prev,
                                colorOverrides: {
                                  ...(prev.colorOverrides ?? {}),
                                  ...(activeHeadingLvl === "paragraph"
                                    ? { paragraphHeading: hex }
                                    : { subparagraphHeading: hex }),
                                },
                              }))
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div className="wq-img-grid">
                      <label>
                        Police du niveau
                        <select
                          value={activeHeadingStyle.fontRole}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              fontRole: e.target.value as HeadingFontRole,
                            })
                          }
                        >
                          <option value="inherit">Hériter</option>
                          <option value="serif">Serif (\rmfamily)</option>
                          <option value="sans">Sans-serif (\sffamily)</option>
                          <option value="custom">Police choisie…</option>
                        </select>
                      </label>

                      {activeHeadingStyle.fontRole === "custom" && (
                        <label>
                          Police dédiée (\{activeHeadingLvl})
                          <FontPickerDropdown
                            value={
                              activeHeadingStyle.customFont ?? config.fonts.sans
                            }
                            installedFonts={allFontsList}
                            onChange={(f) =>
                              updateHeadingLevel(activeHeadingLvl, {
                                customFont: f,
                              })
                            }
                          />
                        </label>
                      )}

                      <label>
                        Taille
                        <select
                          value={activeHeadingStyle.size}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              size: e.target.value as HeadingLatexSize,
                            })
                          }
                        >
                          <option value="Huge">\Huge</option>
                          <option value="huge">\huge</option>
                          <option value="LARGE">\LARGE</option>
                          <option value="Large">\Large</option>
                          <option value="large">\large</option>
                          <option value="normalsize">\normalsize</option>
                        </select>
                      </label>

                      <label>
                        Numérotation
                        <select
                          value={activeHeadingStyle.numbering}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              numbering: e.target.value as HeadingNumberingStyle,
                            })
                          }
                        >
                          <option value="arabic">1, 1.1, 1.1.1</option>
                          <option value="roman">I, I.I (Romaine)</option>
                          <option value="Alpha">A, A.A (Lettres)</option>
                          <option value="none">Aucune (sans numéro)</option>
                        </select>
                      </label>

                      <label>
                        Alignement
                        <select
                          value={activeHeadingStyle.align}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              align: e.target.value as HeadingAlign,
                            })
                          }
                        >
                          <option value="left">Gauche</option>
                          <option value="center">Centré</option>
                          <option value="right">Droite</option>
                        </select>
                      </label>

                      <label>
                        Filet / Cadre
                        <select
                          value={activeHeadingStyle.rule}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              rule: e.target.value as HeadingRuleKind,
                            })
                          }
                        >
                          <option value="none">Aucun</option>
                          <option value="bottom">Filet bas</option>
                          <option value="top-bottom">Filet haut &amp; bas</option>
                          <option value="left-bar">Barre verticale gauche</option>
                          <option value="framed">Encadré</option>
                        </select>
                      </label>
                    </div>

                    <div className="wq-theme-toggles-row">
                      <label className="wq-img-checkbox">
                        <input
                          type="checkbox"
                          checked={activeHeadingStyle.bold}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              bold: e.target.checked,
                            })
                          }
                        />
                        Gras
                      </label>
                      <label className="wq-img-checkbox">
                        <input
                          type="checkbox"
                          checked={activeHeadingStyle.italic}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              italic: e.target.checked,
                            })
                          }
                        />
                        Italique
                      </label>
                      <label className="wq-img-checkbox">
                        <input
                          type="checkbox"
                          checked={activeHeadingStyle.smallCaps}
                          onChange={(e) =>
                            updateHeadingLevel(activeHeadingLvl, {
                              smallCaps: e.target.checked,
                            })
                          }
                        />
                        Petites maj.
                      </label>
                    </div>
                  </>
                )}
              </>
            )}
          </div>

          {/* Bloc 2 : Théorèmes & Encadrés */}
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>2. Théorèmes &amp; Encadrés</span>
            </div>
            <div className="wq-img-grid">
              {config.documentKind !== "beamer" && (
                <>
                  <label>
                    Théorèmes / Définitions / Remarques
                    <select
                      value={thm.mode}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          theorems: {
                            mode: e.target.value as
                              | "none"
                              | "amsthm-classic"
                              | "tcolorbox-academic",
                            numberWithin: prev.theorems?.numberWithin ?? "section",
                          },
                        }))
                      }
                    >
                      <option value="none">Aucun</option>
                      <option value="amsthm-classic">
                        Académique sobre (amsthm)
                      </option>
                      <option value="tcolorbox-academic">
                        Encadrés (tcolorbox)
                      </option>
                    </select>
                  </label>

                  {thm.mode === "amsthm-classic" && (
                    <label>
                      Numérotation des théorèmes
                      <select
                        value={thm.numberWithin}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            theorems: {
                              mode: prev.theorems?.mode ?? "amsthm-classic",
                              numberWithin: e.target.value as
                                | "none"
                                | "section"
                                | "chapter",
                            },
                          }))
                        }
                      >
                        <option value="section">Par section (1.1)</option>
                        {supportsChapters && (
                          <option value="chapter">Par chapitre</option>
                        )}
                        <option value="none">Continue (1, 2, 3)</option>
                      </select>
                    </label>
                  )}
                </>
              )}

              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={config.callouts.enabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      callouts: { ...prev.callouts, enabled: e.target.checked },
                    }))
                  }
                />
                Activer boîtes `wathiqaBox` / `wathiqaNote`
              </label>

              {config.callouts.enabled && (
                <label>
                  Style des boîtes
                  <select
                    value={config.callouts.borderStyle ?? "framed"}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        callouts: {
                          ...prev.callouts,
                          borderStyle: e.target.value as ThemeCalloutBorderStyle,
                        },
                      }))
                    }
                  >
                    <option value="framed">Cadre complet</option>
                    <option value="left-bar">Barre latérale gauche</option>
                    <option value="minimal">Filets haut &amp; bas</option>
                  </select>
                </label>
              )}
            </div>
          </div>

          {/* Bloc 3 : En-têtes & Pieds 6 zones */}
          {config.documentKind !== "beamer" && (
            <div className="wq-theme-section">
              <div className="wq-theme-section-head">
                <span>3. En-têtes &amp; Pieds (`fancyhdr`)</span>
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={hf.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        headerFooter: {
                          ...prev.headerFooter,
                          enabled: e.target.checked,
                        },
                      }))
                    }
                  />
                  Activer
                </label>
              </div>

              {hf.enabled && (
                <>
                  <label className="wq-img-checkbox">
                    <input
                      type="checkbox"
                      checked={Boolean(hf.twoside)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          headerFooter: {
                            ...prev.headerFooter,
                            twoside: e.target.checked,
                          },
                        }))
                      }
                    />
                    Mode recto-verso thèse (`twoside` LE,RO / RE,LO)
                  </label>

                  <div className="wq-img-grid">
                    {(
                      [
                        ["headerLeft", "Haut gauche", hf.headerLeft],
                        ["headerCenter", "Haut centre", hf.headerCenter ?? ""],
                        ["headerRight", "Haut droit", hf.headerRight],
                        ["footerLeft", "Bas gauche", hf.footerLeft ?? ""],
                        ["footerCenter", "Bas centre", hf.footerCenter],
                        ["footerRight", "Bas droit", hf.footerRight ?? ""],
                      ] as const
                    ).map(([fieldKey, lbl, val]) => (
                      <label key={fieldKey}>
                        {lbl}
                        <input
                          type="text"
                          value={val}
                          placeholder="\\thepage, \\leftmark…"
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              headerFooter: {
                                ...prev.headerFooter,
                                [fieldKey]: e.target.value,
                              },
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Bloc 4 : Marges, Paragraphes, Légendes & Listes */}
          <div className="wq-theme-section">
            <div className="wq-theme-section-head">
              <span>4. Marges, Paragraphes, Légendes &amp; Listes</span>
            </div>

            {config.documentKind !== "beamer" && (
              <div className="wq-theme-toggles-row">
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={config.customMarginsEnabled !== false}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        customMarginsEnabled: e.target.checked,
                      }))
                    }
                  />
                  Personnaliser marges (`geometry`)
                </label>
                {config.customMarginsEnabled !== false && (
                  <label className="wq-img-checkbox">
                    <input
                      type="checkbox"
                      checked={uniformMargins}
                      onChange={(e) => setUniformMargins(e.target.checked)}
                    />
                    Uniformes
                  </label>
                )}
              </div>
            )}

            {config.customMarginsEnabled !== false &&
              (uniformMargins ? (
                <label className="wq-theme-slider-row">
                  <span>Toutes les marges : {config.marginsCm.top.toFixed(1)} cm</span>
                  <input
                    type="range"
                    min={0.5}
                    max={5}
                    step={0.1}
                    value={config.marginsCm.top}
                    onChange={(e) => handleMarginChange("all", e.target.value)}
                  />
                </label>
              ) : (
                <div className="wq-theme-margins-grid">
                  {(["top", "bottom", "left", "right"] as const).map((side) => (
                    <label key={side} className="wq-theme-slider-row">
                      <span>
                        {side === "top"
                          ? "Haut"
                          : side === "bottom"
                            ? "Bas"
                            : side === "left"
                              ? "Gauche"
                              : "Droite"}{" "}
                        : {config.marginsCm[side].toFixed(1)} cm
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={5}
                        step={0.1}
                        value={config.marginsCm[side]}
                        onChange={(e) => handleMarginChange(side, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              ))}

            {config.documentKind !== "beamer" && (
              <div className="wq-img-grid">
                <label>
                  Format papier
                  <select
                    value={config.paper}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        paper: e.target.value as ThemePaperSize,
                      }))
                    }
                  >
                    <option value="a4paper">A4 (21 × 29,7 cm)</option>
                    <option value="letterpaper">US Letter</option>
                  </select>
                </label>

                <label>
                  Interligne
                  <select
                    value={config.lineSpacing}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        lineSpacing: e.target.value as ThemeLineSpacing,
                        typography: prev.typography
                          ? { ...prev.typography, customLineStretch: undefined }
                          : undefined,
                      }))
                    }
                  >
                    <option value="single">Simple (1,0)</option>
                    <option value="onehalf">1,5 ligne</option>
                    <option value="double">Double (2,0)</option>
                  </select>
                </label>

                <label>
                  Style des paragraphes
                  <select
                    value={typo.paragraphMode}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          paragraphMode: e.target.value as "indent" | "parskip",
                        },
                      }))
                    }
                  >
                    <option value="indent">Alinéa LaTeX classique</option>
                    <option value="parskip">Espacement sans alinéa (parskip)</option>
                  </select>
                </label>

                <label>
                  Alignement du corps
                  <select
                    value={typo.paragraphAlign ?? "justified"}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          paragraphAlign: e.target.value as "justified" | "left",
                        },
                      }))
                    }
                  >
                    <option value="justified">Justifié (académique LaTeX)</option>
                    <option value="left">Aligné à gauche (ragged2e)</option>
                  </select>
                </label>

                <label>
                  Retrait 1re ligne (`\parindent` : {typo.parIndentEm ?? (typo.paragraphMode === "parskip" ? 0 : 1.5)} em)
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.25}
                    value={typo.parIndentEm ?? (typo.paragraphMode === "parskip" ? 0 : 1.5)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          parIndentEm: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>

                <label>
                  Espace entre paragraphes (`\parskip` : {typo.parSkipPt ?? (typo.paragraphMode === "parskip" ? 6 : 0)} pt)
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={typo.parSkipPt ?? (typo.paragraphMode === "parskip" ? 6 : 0)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          parSkipPt: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>

                <label>
                  Interligne fin ({typo.customLineStretch ?? 1.15})
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.05}
                    value={typo.customLineStretch ?? 1.15}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          customLineStretch: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </label>

                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(typo.indentFirst)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          indentFirst: e.target.checked,
                        },
                      }))
                    }
                  />
                  Alinéa sur le 1er paragraphe après un titre (`indentfirst`)
                </label>

                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(typo.captions?.enabled)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          captions: {
                            enabled: e.target.checked,
                            fontSize:
                              prev.typography?.captions?.fontSize ?? "small",
                            labelFormat:
                              prev.typography?.captions?.labelFormat ?? "bold",
                            separator:
                              prev.typography?.captions?.separator ?? "colon",
                            align:
                              prev.typography?.captions?.align ?? "justified",
                          },
                        },
                      }))
                    }
                  />
                  Légendes soignées (`caption`)
                </label>

                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(typo.lists?.enabled)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        typography: {
                          ...(prev.typography ?? { paragraphMode: "indent" }),
                          lists: {
                            enabled: e.target.checked,
                            compact: prev.typography?.lists?.compact ?? true,
                            bullet: prev.typography?.lists?.bullet ?? "bullet",
                          },
                        },
                      }))
                    }
                  />
                  Listes compactes (`enumitem`)
                </label>
              </div>
            )}
          </div>
        </>
      )}

      {studioTab === "components" && (
        <div className="wq-theme-section">
          <div className="wq-theme-section-head">
            <span>Tous les composants du document (Global + Local)</span>
          </div>
          <DocumentComponentsSection
            config={config}
            onChangeComponents={(nextComps) =>
              setConfig((prev) => ({
                ...prev,
                components: nextComps,
              }))
            }
            onInsertLocalComponent={onInsertLocalComponent}
          />
        </div>
      )}
    </fieldset>
  );

  const injectionControls = (
    <div className="wq-theme-injection-row">
      <div className="wq-theme-toggles-row">
        <label className="wq-img-checkbox">
          <input
            type="checkbox"
            checked={injectInput}
            onChange={(e) => setInjectInput(e.target.checked)}
            disabled={controlsLocked}
          />
          {t.themeApplyToTex}
        </label>
        <label className="wq-img-checkbox">
          <input
            type="checkbox"
            checked={config.minimalOutput === true}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                minimalOutput: e.target.checked,
              }))
            }
          />
          {t.themeMinimalLatex}
        </label>
      </div>
      <div className="wq-theme-injection-pills">
        <button
          type="button"
          className={`wq-theme-subtab-btn ${
            injectionMode === "external_file" ? "active" : ""
          }`}
          dir="ltr"
          onClick={() =>
            setConfig((prev) => ({ ...prev, injectionMode: "external_file" }))
          }
        >
          {docThemeRelPath}
        </button>
        <button
          type="button"
          className={`wq-theme-subtab-btn ${
            injectionMode === "inline_preamble" ? "active" : ""
          }`}
          onClick={() =>
            setConfig((prev) => ({ ...prev, injectionMode: "inline_preamble" }))
          }
        >
          {t.themeInlinePreamble}
        </button>
      </div>
    </div>
  );

  if (layout === "docked") {
    return (
      <div className="wq-theme-dock" dir={dir} lang={uiLang}>
        <div className="wq-theme-dock-head">
          <div className="wq-theme-title-row">
            <IconPalette size={16} />
            <strong>{t.themeModalTitle}</strong>
            <span className="wq-badge wq-badge-info">
              {fontsCatalog.source === "fc-list"
                ? `${fontsCatalog.allFonts.length}`
                : t.themeStandardFonts}
            </span>
            {config.printMonochrome && (
              <span className="wq-badge wq-badge-warn">{t.themePrintBwBadge}</span>
            )}
          </div>
          <div className="wq-theme-dock-head-actions">
            {onResetThemePreview && (
              <button
                type="button"
                className="wq-btn-inline"
                onClick={handleReset}
                title={t.themeResetVisualBtn}
              >
                {t.themeResetVisualBtn}
              </button>
            )}
            {onClose && (
              <button
                type="button"
                className="wq-modal-close-btn"
                onClick={onClose}
                aria-label={t.close}
                title={t.close}
              >
                <IconClose size={14} />
              </button>
            )}
          </div>
        </div>

        {uiMode === "pro" && studioTabsBar}

        <div className="wq-theme-dock-scroll">
          {statusBanners}
          {uiMode === "simple" ? (
            <fieldset
              disabled={controlsLocked || isLoading}
              className="wq-theme-fieldset"
            >
              <DocumentStyleCards
                config={config}
                uiLang={uiLang}
                uiMode="simple"
                focusedCard={focusedCard}
                onUpdateConfig={setConfig}
                onOpenCoverPageStudio={() => onOpenCoverPageStudio?.()}
                onEnableChapters={() => {
                  setConfig((prev) => ({ ...prev, documentKind: "report" }));
                  onEnableChapters?.();
                }}
                onOpenTikzForLevel={onOpenTikzForLevel}
                onOpenTikzForToc={onOpenTikzForToc}
              />
            </fieldset>
          ) : (
            <>
              {studioTab === "themes" && (
                <fieldset
                  disabled={controlsLocked || isLoading}
                  className="wq-theme-fieldset"
                >
                  <DocumentStyleCards
                    config={config}
                    uiLang={uiLang}
                    uiMode="pro"
                    focusedCard={focusedCard}
                    onUpdateConfig={setConfig}
                    onOpenCoverPageStudio={() => onOpenCoverPageStudio?.()}
                    onEnableChapters={() => {
                      setConfig((prev) => ({ ...prev, documentKind: "report" }));
                      onEnableChapters?.();
                    }}
                    onOpenTikzForLevel={onOpenTikzForLevel}
                    onOpenTikzForToc={onOpenTikzForToc}
                    onSwitchToProTab={setStudioTab}
                  />
                </fieldset>
              )}
              {controlsFieldset}

              <details className="wq-theme-code-details">
                <summary>{t.themePreviewCodeTab}</summary>
                <div className="wq-theme-code-pane">
                  <div className="wq-theme-code-bar">
                    <span className="wq-theme-hash-tag" title="Empreinte SHA-256">
                      sha256:{transpiled.contentHash.slice(0, 10)}
                    </span>
                    <button
                      type="button"
                      className="wq-btn-inline"
                      onClick={() => void handleCopyCode()}
                    >
                      {copiedCode ? t.copiedExcl : "Copy"}
                    </button>
                  </div>
                  <pre dir="ltr">{transpiled.texWithHeader}</pre>
                </div>
              </details>
            </>
          )}
        </div>

        <footer className="wq-theme-dock-footer">
          {uiMode === "pro" && (
            <div className="wq-theme-dock-footer-meta">
              {injectionControls}
              {transpiled.requiresUnicodeEngine && (
                <span className="wq-badge wq-badge-info">LuaLaTeX</span>
              )}
            </div>
          )}

          <button
            type="button"
            className="wq-btn wq-btn-primary wq-theme-apply-full"
            disabled={!canApply || isSaving}
            onClick={() => void handleApplyTheme()}
          >
            {applyButtonLabel}
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div
      className="wq-modal-backdrop"
      dir={dir}
      lang={uiLang}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        className="wq-theme-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.themeModalTitle}
      >
        <header className="wq-modal-header">
          <div className="wq-modal-title-group">
            <span className="wq-modal-title-icon">
              <IconPalette size={15} />
            </span>
            <h2 className="wq-modal-title">{t.themeModalTitle}</h2>
            <span className="wq-badge wq-badge-info">
              {fontsCatalog.source === "fc-list"
                ? `${fontsCatalog.allFonts.length}`
                : "Standard"}
            </span>
            {config.printMonochrome && (
              <span className="wq-badge wq-badge-warn">{t.themePrintBwBadge}</span>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              className="wq-modal-close-btn"
              onClick={onClose}
              aria-label={t.close}
              title={`${t.close} (Esc)`}
            >
              <IconClose size={15} />
            </button>
          )}
        </header>

        {studioTabsBar}
        {statusBanners}

        <div className="wq-theme-body">
          <div className="wq-theme-controls">{controlsFieldset}</div>

          <aside className="wq-theme-preview-col">
            <div className="wq-theme-preview-tabs">
              <div className="wq-img-tabs">
                <button
                  type="button"
                  className={`wq-btn-inline ${previewTab === "visual" ? "active" : ""}`}
                  onClick={() => setPreviewTab("visual")}
                >
                  {t.themePreviewVisualTab}
                </button>
                <button
                  type="button"
                  className={`wq-btn-inline ${previewTab === "code" ? "active" : ""}`}
                  onClick={() => setPreviewTab("code")}
                >
                  {t.themePreviewCodeTab}
                </button>
              </div>
              <span className="wq-theme-hash-tag" title="Empreinte SHA-256">
                sha256:{transpiled.contentHash.slice(0, 10)}
              </span>
            </div>

            {previewTab === "visual" ? (
              <div className="wq-theme-sheet-stage">
                <div
                  className={`wq-theme-sheet ${
                    config.documentKind === "beamer" ? "is-beamer" : ""
                  }`}
                  style={{
                    backgroundColor: ov.pageBackground ?? "#FFFFFF",
                    color: ov.bodyText ?? previewPalette.text,
                    padding: `${Math.round(config.marginsCm.top * 8)}px ${Math.round(
                      config.marginsCm.right * 8,
                    )}px ${Math.round(config.marginsCm.bottom * 8)}px ${Math.round(
                      config.marginsCm.left * 8,
                    )}px`,
                    fontFamily: `"${config.fonts.main}", Georgia, serif`,
                  }}
                >
                  {config.documentKind !== "beamer" && hf.enabled && (
                    <div
                      className="wq-theme-sheet-header"
                      style={{
                        color: ov.headerFooterText ?? previewPalette.muted,
                        borderBottomColor:
                          ov.headerFooterRule ?? previewPalette.border,
                      }}
                    >
                      <span>{hf.headerLeft || "Section"}</span>
                      <span>{hf.headerRight}</span>
                    </div>
                  )}

                  {config.documentKind === "beamer" && (
                    <div
                      className="wq-theme-beamer-bar"
                      style={{ backgroundColor: previewPalette.primary }}
                    >
                      <span>{config.beamerTheme ?? "Madrid"} · Diapositive</span>
                      <span
                        className="wq-theme-beamer-accent"
                        style={{ backgroundColor: previewPalette.accent }}
                      />
                    </div>
                  )}

                  <h4
                    style={{
                      color: ov.sectionHeading ?? previewPalette.primary,
                      fontFamily: `"${config.fonts.headings || config.fonts.main}", sans-serif`,
                      borderBottom:
                        config.headingsGranular?.mode === "latex-default" ||
                        config.headingStyle === "minimal"
                          ? "none"
                          : `2px solid ${
                              ov.headingRule ??
                              (config.headingStyle === "accent-bar"
                                ? previewPalette.accent
                                : previewPalette.border)
                            }`,
                    }}
                  >
                    1. Synthèse académique
                  </h4>

                  <p className="wq-theme-sheet-text">
                    Police : <strong>{config.fonts.main}</strong>
                    {config.fonts.math && config.fonts.math !== "latex-default"
                      ? ` · Math : ${config.fonts.math}`
                      : " · Maths LaTeX"}
                  </p>

                  {hasArabicActive && (
                    <p
                      className="wq-theme-sheet-arabic"
                      dir="rtl"
                      style={{
                        fontFamily: `"${config.fonts.arabic}", "Amiri", serif`,
                      }}
                    >
                      نموذج فقرة عربية ثنائية اللغة لسنة 2026
                    </p>
                  )}

                  {config.callouts.enabled && (
                    <div
                      className="wq-theme-sheet-box"
                      style={{
                        backgroundColor:
                          ov.calloutBackground ?? previewPalette.surface,
                        borderColor: ov.calloutFrame ?? previewPalette.primary,
                        borderRadius: `${config.callouts.borderRadiusMm * 2}px`,
                        borderWidth: `${Math.max(1, config.callouts.ruleWidthPt)}px`,
                      }}
                    >
                      <div
                        className="wq-theme-sheet-box-title"
                        style={{
                          backgroundColor:
                            ov.calloutFrame ?? previewPalette.primary,
                        }}
                      >
                        wathiqaBox
                      </div>
                      <div className="wq-theme-sheet-box-body">
                        Encadré généré automatiquement en LaTeX standard.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="wq-theme-code-pane">
                <div className="wq-theme-code-bar">
                  <span>{transpiled.packagesUsed.join(", ")}</span>
                  <button
                    type="button"
                    className="wq-btn-inline"
                    onClick={() => void handleCopyCode()}
                  >
                    {copiedCode ? t.copiedExcl : "Copy"}
                  </button>
                </div>
                <pre dir="ltr">{transpiled.texWithHeader}</pre>
              </div>
            )}
          </aside>
        </div>

        <footer className="wq-modal-footer wq-theme-footer">
          {injectionControls}

          <div className="wq-theme-footer-right">
            {transpiled.requiresUnicodeEngine && (
              <span className="wq-badge wq-badge-info">LuaLaTeX / XeLaTeX</span>
            )}
            {onClose && (
              <button type="button" className="wq-modal-btn" onClick={onClose}>
                {t.cancel}
              </button>
            )}
            <button
              type="button"
              className="wq-modal-btn is-primary"
              disabled={!canApply || isSaving}
              onClick={() => void handleApplyTheme()}
            >
              {applyButtonLabel}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
