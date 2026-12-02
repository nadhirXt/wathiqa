import { useEffect, useMemo, useRef, useState } from "react";
import {
  createThemePreset,
  normalizeHexColor,
  serializeThemeConfig,
  type ThemeHeadingStyle,
  type ThemeLanguageCode,
  type ThemeLineSpacing,
  type ThemePaperSize,
  type ThemeProfileId,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { isTauriRuntime, parentDirectoryOf } from "../fsClient.ts";
import {
  countChaptersInSource,
  detectDocumentClassInfo,
  updateDocumentClassInSource,
} from "../editor/visual/latexDocumentActions.ts";
import {
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";
import {
  buildFontOptionsList,
  canApplyThemeInWorkspace,
  canSaveThemeToDisk,
  listSystemFonts,
  loadProjectTheme,
  type LoadedProjectTheme,
  prepareDocumentForTheme,
  QUICK_PALETTES,
  resolveThemeStudioInitialState,
  saveProjectTheme,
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
  layout?: "docked" | "modal";
  initialConfig?: WathiqaThemeConfig | null;
  onPreviewConfigChange?: (config: WathiqaThemeConfig) => void;
  onAppliedTheme: (payload: AppliedThemePayload) => void;
  onResetThemePreview?: (restoredConfig: WathiqaThemeConfig | null) => void;
  onOpenRawThemeFile: (themeTexPath: string) => void;
  onClose?: () => void;
}

const PROFILE_LABELS: ReadonlyArray<{ id: ThemeProfileId; label: string; hint: string }> = [
  { id: "academic", label: "Académique", hint: "Article · Bordeaux" },
  { id: "corporate", label: "Corporate", hint: "Rapport · Marine & Or" },
  { id: "print-bw", label: "Impression N&B", hint: "Noir & Blanc pur" },
  { id: "beamer", label: "Beamer", hint: "Diapositives 16:9" },
];

const BEAMER_THEMES = ["Madrid", "Berlin", "Copenhagen", "Frankfurt", "Boadilla", "default"];

function ColorHexInput({
  value,
  onCommitHex,
}: {
  value: string;
  onCommitHex: (normalizedHexWithHash: string) => void;
}) {
  const [draft, setDraft] = useState<string>(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  return (
    <input
      type="text"
      maxLength={7}
      value={draft}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (/^#?[0-9a-fA-F]{6}$/.test(next.trim())) {
          onCommitHex(`#${normalizeHexColor(next, value)}`);
        }
      }}
      onBlur={() => setDraft(value)}
    />
  );
}

export function ThemeStudioPanel({
  projectTexPath,
  docSessionId = 0,
  isReadonlyCorpus,
  docContent,
  uiLang = "fr",
  layout = "docked",
  initialConfig = null,
  onPreviewConfigChange,
  onAppliedTheme,
  onResetThemePreview,
  onOpenRawThemeFile,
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
    () =>
      initialConfig ?? resolveThemeStudioInitialState(null, docContent).config,
    // Calculé une fois au montage ; le chargement session s'occupe des transitions
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const loadedConfigRef = useRef<WathiqaThemeConfig>(initialFallback);
  const loadedProjectThemeRef = useRef<LoadedProjectTheme | null>(null);

  const [config, setConfig] = useState<WathiqaThemeConfig>(initialFallback);
  const [guardMode, setGuardMode] = useState<ThemeStudioGuardMode>("normal");
  const [fontsCatalog, setFontsCatalog] = useState<SystemFontsCatalog>({
    allFonts: ["Amiri", "DejaVu Sans Mono", "FreeSans", "FreeSerif"],
    arabicFonts: ["Amiri", "FreeSerif"],
    source: "init",
  });
  const [rawThemeTexPath, setRawThemeTexPath] = useState<string | null>(
    projectTexPath ? `${parentDirectoryOf(projectTexPath)}/wathiqa-theme.tex` : null,
  );
  const [hashInfo, setHashInfo] = useState<{ expected: string | null; actual: string | null }>({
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

  // Charger les polices et le thème disque UNIQUEMENT au changement de document/session
  // (jamais à chaque frappe dans docContent).
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setPanelError(null);

    void Promise.all([
      listSystemFonts(),
      projectTexPath ? loadProjectTheme(projectTexPath) : Promise.resolve(null),
    ])
      .then(([catalog, loaded]) => {
        if (!active) {
          return;
        }
        loadedProjectThemeRef.current = loaded;
        setFontsCatalog(catalog);
        if (loaded?.themeTexPath) {
          setRawThemeTexPath(loaded.themeTexPath);
        } else {
          setRawThemeTexPath(
            projectTexPath ? `${parentDirectoryOf(projectTexPath)}/wathiqa-theme.tex` : null,
          );
        }

        const resolved = resolveThemeStudioInitialState(loaded, latestDocContentRef.current);
        const hasSavedJson = Boolean(loaded?.themeJson && loaded.themeJson.trim().length > 0);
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

  // Synchroniser instantanément les variables CSS du Mode Visuel dès qu'un contrôle change
  useEffect(() => {
    if (isLoading || config === loadedConfigRef.current) {
      return;
    }
    onPreviewConfigChangeRef.current?.(config);
  }, [config, isLoading]);

  const transpiled = useMemo(() => transpileThemeToLatex(config), [config]);

  const controlsLocked =
    guardMode === "conflict_prompt" || guardMode === "keep_manual_raw";

  const canApply = canApplyThemeInWorkspace(guardMode);
  const willSaveToDisk = canSaveThemeToDisk(
    guardMode,
    isReadonlyCorpus,
    Boolean(projectTexPath && projectTexPath.trim()),
  );

  const mainFontOptions = useMemo(
    () => buildFontOptionsList(fontsCatalog.allFonts, config.fonts.main),
    [config.fonts.main, fontsCatalog.allFonts],
  );
  const sansFontOptions = useMemo(
    () => buildFontOptionsList(fontsCatalog.allFonts, config.fonts.sans),
    [config.fonts.sans, fontsCatalog.allFonts],
  );
  const monoFontOptions = useMemo(
    () => buildFontOptionsList(fontsCatalog.allFonts, config.fonts.mono),
    [config.fonts.mono, fontsCatalog.allFonts],
  );
  const arabicFontOptions = useMemo(
    () => buildFontOptionsList(fontsCatalog.arabicFonts, config.fonts.arabic),
    [config.fonts.arabic, fontsCatalog.arabicFonts],
  );

  const handleSelectProfile = (profileId: ThemeProfileId) => {
    const next = createThemePreset(profileId);
    setConfig((prev) => ({
      ...next,
      languages: prev.languages,
    }));
    setUniformMargins(
      next.marginsCm.top === next.marginsCm.bottom &&
        next.marginsCm.left === next.marginsCm.right &&
        next.marginsCm.top === next.marginsCm.left,
    );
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
      marginsCm:
        side === "all"
          ? { ...prev.marginsCm, top: clamped, bottom: clamped, left: clamped, right: clamped }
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
    const resolved = resolveThemeStudioInitialState(loaded, latestDocContentRef.current);
    const hasSavedJson = Boolean(loaded?.themeJson && loaded.themeJson.trim().length > 0);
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
      if (willSaveToDisk && projectTexPath && isTauriRuntime()) {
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
        (config.documentKind !== "article" || countChaptersInSource(docContent) === 0)
      ) {
        sourceToPrepare = updateDocumentClassInSource(docContent, {
          docClass: config.documentKind,
        });
      }
      const nextDoc = prepareDocumentForTheme(sourceToPrepare, {
        injectInput,
        documentKind: config.documentKind,
      });
      const targetNote = willSaveToDisk
        ? "wathiqa-theme.tex"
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
        persistedToDisk: willSaveToDisk,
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
    : guardMode === "revert_authorized"
      ? t.themeRegenerateBtn
      : !willSaveToDisk
        ? t.themeApplyPreviewBtn
        : t.themeApplyBtn;

  const statusBanners = (
    <>
      {guardMode === "conflict_prompt" && (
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

      {guardMode === "keep_manual_raw" && (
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
        <div className="wq-theme-notice-info">
          {t.themeCorpusPreviewNotice}
        </div>
      )}

      {!isReadonlyCorpus && !projectTexPath && (
        <div className="wq-theme-notice-info">
          {t.themeDraftNotice}
        </div>
      )}

      {panelError && (
        <div className="wq-banner-error" role="alert">
          <span>{panelError}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => setPanelError(null)}
          >
            {t.close}
          </button>
        </div>
      )}
    </>
  );

  const controlsFieldset = (
    <fieldset disabled={controlsLocked || isLoading} className="wq-theme-fieldset">
      {/* 1. Profils en 1 clic + Mode Impression N&B */}
      <div className="wq-theme-section">
        <div className="wq-theme-section-head">
          <span>{t.themePresetsTitle}</span>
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
          {PROFILE_LABELS.map((p) => (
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

      {/* 2. Polices système (fc-list) */}
      <div className="wq-theme-section">
        <div className="wq-theme-section-head">
          <span>Polices système (`fontspec`)</span>
        </div>
        <div className="wq-img-grid">
          <label>
            Police principale (Serif / Corps)
            <select
              value={config.fonts.main}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  fonts: { ...prev.fonts, main: e.target.value },
                }))
              }
            >
              {mainFontOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label>
            Police sans-serif (Titres / UI)
            <select
              value={config.fonts.sans}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  fonts: { ...prev.fonts, sans: e.target.value },
                }))
              }
            >
              {sansFontOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label>
            Police monospace (Code)
            <select
              value={config.fonts.mono}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  fonts: { ...prev.fonts, mono: e.target.value },
                }))
              }
            >
              {monoFontOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label>
            Police arabe RTL
            <select
              value={config.fonts.arabic}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  fonts: { ...prev.fonts, arabic: e.target.value },
                }))
              }
            >
              {arabicFontOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* 3. Marges, papier et langues */}
      <div className="wq-theme-section">
        <div className="wq-theme-section-head">
          <span>Marges &amp; mise en page</span>
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={uniformMargins}
              onChange={(e) => setUniformMargins(e.target.checked)}
            />
            Marges uniformes
          </label>
        </div>

        {uniformMargins ? (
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
            {(["top", "bottom", "left", "right"] as const).map((side) => {
              const sideLabels = {
                top: "Haut",
                bottom: "Bas",
                left: "Gauche",
                right: "Droite",
              };
              return (
                <label key={side} className="wq-theme-slider-row">
                  <span>
                    {sideLabels[side]} : {config.marginsCm[side].toFixed(1)} cm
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
              );
            })}
          </div>
        )}

        <div className="wq-img-grid">
          {config.documentKind !== "beamer" && (
            <>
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
                    }))
                  }
                >
                  <option value="single">Simple (1,0)</option>
                  <option value="onehalf">1,5 ligne</option>
                  <option value="double">Double (2,0)</option>
                </select>
              </label>
            </>
          )}

          <label>
            Langue principale (`babel`)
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

      {/* 4. Palette de couleurs */}
      <div className="wq-theme-section">
        <div className="wq-theme-section-head">
          <span>Palette de couleurs</span>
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
            <label key={key} className="wq-theme-color-field">
              <span>{label}</span>
              <div className="wq-theme-color-inputs">
                <input
                  type="color"
                  value={config.palette[key]}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      palette: {
                        ...prev.palette,
                        [key]: `#${normalizeHexColor(e.target.value, prev.palette[key])}`,
                      },
                    }))
                  }
                />
                <ColorHexInput
                  value={config.palette[key]}
                  onCommitHex={(hex) =>
                    setConfig((prev) => ({
                      ...prev,
                      palette: {
                        ...prev.palette,
                        [key]: hex,
                      },
                    }))
                  }
                />
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* 5. Titres, en-têtes / Beamer et encadrés */}
      <div className="wq-theme-section">
        <div className="wq-theme-section-head">
          <span>
            {config.documentKind === "beamer"
              ? "Options Beamer & Encadrés"
              : "Titres, En-têtes & Encadrés"}
          </span>
        </div>
        <div className="wq-img-grid">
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
              <label>
                Style des sections (`titlesec`)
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

              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={config.headerFooter.enabled}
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
                En-têtes et pieds (`fancyhdr`)
              </label>

              {config.headerFooter.enabled && (
                <>
                  <label>
                    En-tête gauche
                    <input
                      type="text"
                      value={config.headerFooter.headerLeft}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          headerFooter: {
                            ...prev.headerFooter,
                            headerLeft: e.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                  <label>
                    En-tête droit
                    <input
                      type="text"
                      value={config.headerFooter.headerRight}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          headerFooter: {
                            ...prev.headerFooter,
                            headerRight: e.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                </>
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
            Encadrés `wathiqaBox` / `wathiqaNote`
          </label>
        </div>
      </div>
    </fieldset>
  );

  if (layout === "docked") {
    return (
      <div className="wq-theme-dock" dir={dir} lang={uiLang}>
        <div className="wq-theme-dock-head">
          <div className="wq-theme-title-row">
            <strong>{t.themeModalTitle}</strong>
            <span className="wq-badge wq-badge-info">
              {fontsCatalog.source === "fc-list"
                ? `${fontsCatalog.allFonts.length}`
                : "Standard"}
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
              <button type="button" className="wq-btn-inline" onClick={onClose}>
                {t.close}
              </button>
            )}
          </div>
        </div>

        <div className="wq-theme-dock-scroll">
          {statusBanners}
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
        </div>

        <footer className="wq-theme-dock-footer">
          <div className="wq-theme-dock-footer-meta">
            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={injectInput}
                onChange={(e) => setInjectInput(e.target.checked)}
                disabled={controlsLocked}
              />
              <code dir="ltr">\input{"{wathiqa-theme.tex}"}</code>
            </label>
            {transpiled.requiresUnicodeEngine && (
              <span className="wq-badge wq-badge-info">LuaLaTeX</span>
            )}
          </div>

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
      className="wq-img-modal-backdrop"
      role="dialog"
      aria-label={t.themeModalTitle}
      dir={dir}
      lang={uiLang}
    >
      <div className="wq-theme-modal">
        <header className="wq-img-modal-header">
          <div className="wq-theme-title-row">
            <strong>{t.themeModalTitle}</strong>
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
            <button type="button" className="wq-btn-inline" onClick={onClose}>
              {t.close}
            </button>
          )}
        </header>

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
                    color: previewPalette.text,
                    padding: `${Math.round(config.marginsCm.top * 8)}px ${Math.round(
                      config.marginsCm.right * 8,
                    )}px ${Math.round(config.marginsCm.bottom * 8)}px ${Math.round(
                      config.marginsCm.left * 8,
                    )}px`,
                    fontFamily: `"${config.fonts.main}", Georgia, serif`,
                  }}
                >
                  {config.documentKind !== "beamer" && config.headerFooter.enabled && (
                    <div
                      className="wq-theme-sheet-header"
                      style={{
                        color: previewPalette.muted,
                        borderBottomColor: previewPalette.border,
                      }}
                    >
                      <span>{config.headerFooter.headerLeft || "Section"}</span>
                      <span>{config.headerFooter.headerRight}</span>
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
                      color: previewPalette.primary,
                      fontFamily: `"${config.fonts.sans}", sans-serif`,
                      borderBottom:
                        config.headingStyle === "minimal"
                          ? "none"
                          : `2px solid ${
                              config.headingStyle === "accent-bar"
                                ? previewPalette.accent
                                : previewPalette.border
                            }`,
                    }}
                  >
                    1. Synthèse de la charte
                  </h4>

                  <p className="wq-theme-sheet-text">
                    Police principale : <strong>{config.fonts.main}</strong> · Marges{" "}
                    {config.marginsCm.left.toFixed(1)} cm.
                  </p>

                  {hasArabicActive && (
                    <p
                      className="wq-theme-sheet-arabic"
                      dir="rtl"
                      style={{ fontFamily: `"${config.fonts.arabic}", "Amiri", serif` }}
                    >
                      نموذج فقرة عربية ثنائية اللغة لسنة 2026
                    </p>
                  )}

                  {config.callouts.enabled && (
                    <div
                      className="wq-theme-sheet-box"
                      style={{
                        backgroundColor: previewPalette.surface,
                        borderColor: previewPalette.primary,
                        borderRadius: `${config.callouts.borderRadiusMm * 2}px`,
                        borderWidth: `${Math.max(1, config.callouts.ruleWidthPt)}px`,
                      }}
                    >
                      <div
                        className="wq-theme-sheet-box-title"
                        style={{ backgroundColor: previewPalette.primary }}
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

        <footer className="wq-img-modal-footer wq-theme-footer">
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={injectInput}
              onChange={(e) => setInjectInput(e.target.checked)}
              disabled={controlsLocked}
            />
            <code dir="ltr">\input{"{wathiqa-theme.tex}"}</code>
          </label>

          <div className="wq-theme-footer-right">
            {transpiled.requiresUnicodeEngine && (
              <span className="wq-badge wq-badge-info">LuaLaTeX / XeLaTeX</span>
            )}
            {onClose && (
              <button type="button" className="wq-btn" onClick={onClose}>
                {t.cancel}
              </button>
            )}
            <button
              type="button"
              className="wq-btn wq-btn-primary"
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
