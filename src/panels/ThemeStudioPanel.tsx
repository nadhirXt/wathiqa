import { useEffect, useMemo, useState } from "react";
import {
  createThemePreset,
  ensureThemeInputInDocument,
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
  buildFontOptionsList,
  canSaveThemeToDisk,
  listSystemFonts,
  loadProjectTheme,
  QUICK_PALETTES,
  resolveThemeStudioInitialState,
  saveProjectTheme,
  type SystemFontsCatalog,
  type ThemeStudioGuardMode,
  transitionThemeGuardMode,
} from "../themeClient.ts";

interface ThemeStudioPanelProps {
  projectTexPath: string | null;
  isReadonlyCorpus: boolean;
  docContent: string;
  onAppliedTheme: (nextDocContent: string, summaryMsg: string) => void;
  onOpenRawThemeFile: (themeTexPath: string) => void;
  onClose: () => void;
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
  isReadonlyCorpus,
  docContent,
  onAppliedTheme,
  onOpenRawThemeFile,
  onClose,
}: ThemeStudioPanelProps) {
  const initialFallback = useMemo(
    () => resolveThemeStudioInitialState(null, docContent),
    [docContent],
  );

  const [config, setConfig] = useState<WathiqaThemeConfig>(initialFallback.config);
  const [guardMode, setGuardMode] = useState<ThemeStudioGuardMode>(
    initialFallback.guardMode,
  );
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
  const [uniformMargins, setUniformMargins] = useState<boolean>(true);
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
      projectTexPath ? loadProjectTheme(projectTexPath) : Promise.resolve(null),
    ])
      .then(([catalog, loaded]) => {
        if (!active) {
          return;
        }
        setFontsCatalog(catalog);
        if (loaded?.themeTexPath) {
          setRawThemeTexPath(loaded.themeTexPath);
        }
        const resolved = resolveThemeStudioInitialState(loaded, docContent);
        setConfig(resolved.config);
        setGuardMode(resolved.guardMode);
        setUniformMargins(
          resolved.config.marginsCm.top === resolved.config.marginsCm.bottom &&
            resolved.config.marginsCm.left === resolved.config.marginsCm.right &&
            resolved.config.marginsCm.top === resolved.config.marginsCm.left,
        );
        if (resolved.protection.check) {
          setHashInfo({
            expected: resolved.protection.check.expectedHash,
            actual: resolved.protection.check.actualHash,
          });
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
  }, [docContent, projectTexPath]);

  const transpiled = useMemo(() => transpileThemeToLatex(config), [config]);

  const controlsLocked =
    guardMode === "conflict_prompt" || guardMode === "keep_manual_raw";

  const canApplyToDisk = canSaveThemeToDisk(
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

  const handleApplyTheme = async () => {
    if (!canApplyToDisk || !projectTexPath || isSaving) {
      return;
    }
    setPanelError(null);
    setIsSaving(true);
    try {
      if (isTauriRuntime()) {
        await saveProjectTheme({
          projectTexPath,
          themeJson: serializeThemeConfig(config),
          themeTex: transpiled.texWithHeader,
          forceOverwrite: guardMode === "revert_authorized",
        });
      }
      const nextDoc = injectInput
        ? ensureThemeInputInDocument(docContent)
        : docContent;
      const summary = `Thème « ${config.name} » (${config.printMonochrome ? "N&B" : "Couleur"}) enregistré dans wathiqa-theme.tex.`;
      onAppliedTheme(nextDoc, summary);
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

  return (
    <div
      className="wq-img-modal-backdrop"
      role="dialog"
      aria-label="Studio de Thèmes Wathiqa"
    >
      <div className="wq-theme-modal">
        <header className="wq-img-modal-header">
          <div className="wq-theme-title-row">
            <strong>Studio de Thèmes</strong>
            <span className="wq-badge wq-badge-info">
              {fontsCatalog.source === "fc-list"
                ? `${fontsCatalog.allFonts.length} polices système`
                : "Polices standard"}
            </span>
            {config.printMonochrome && (
              <span className="wq-badge wq-badge-warn">Impression N&amp;B</span>
            )}
          </div>
          <button type="button" className="wq-btn-inline" onClick={onClose}>
            Fermer
          </button>
        </header>

        {guardMode === "conflict_prompt" && (
          <div className="wq-theme-conflict-banner" role="alert">
            <div>
              <strong>Modification manuelle détectée dans wathiqa-theme.tex</strong>
              <p>
                L&apos;empreinte <code>wathiqa-hash</code> ne correspond plus à la version
                générée par le Studio. Wathiqa n&apos;écrasera jamais vos modifications
                sans votre accord.
              </p>
              {hashInfo.actual && (
                <p className="wq-theme-hash-diff">
                  Attendu : <code>{hashInfo.expected ? hashInfo.expected.slice(0, 12) : "aucun"}</code>{" "}
                  · Disque : <code>{hashInfo.actual.slice(0, 12)}</code>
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
                Garder ma version
              </button>
              <button
                type="button"
                className="wq-btn wq-btn-danger"
                onClick={() =>
                  setGuardMode((m) => transitionThemeGuardMode(m, "revert_visual"))
                }
              >
                Revenir à la version visuelle
              </button>
            </div>
          </div>
        )}

        {guardMode === "keep_manual_raw" && (
          <div className="wq-theme-locked-banner">
            <span>
              Mode code brut actif : <code>wathiqa-theme.tex</code> reste protégé et
              ne sera pas modifié par le Studio.
            </span>
            <div className="wq-theme-conflict-actions">
              {rawThemeTexPath && (
                <button
                  type="button"
                  className="wq-btn wq-btn-primary"
                  onClick={() => onOpenRawThemeFile(rawThemeTexPath)}
                >
                  Ouvrir wathiqa-theme.tex dans l&apos;éditeur
                </button>
              )}
              <button
                type="button"
                className="wq-btn"
                onClick={() =>
                  setGuardMode((m) => transitionThemeGuardMode(m, "revert_visual"))
                }
              >
                Déverrouiller et régénérer
              </button>
            </div>
          </div>
        )}

        {isReadonlyCorpus && (
          <div className="wq-theme-notice-warn">
            Document du dossier protégé <code>corpus/</code> : écriture de{" "}
            <code>wathiqa-theme.tex</code> bloquée (aperçu et copie disponibles).
          </div>
        )}

        {!isReadonlyCorpus && !projectTexPath && (
          <div className="wq-theme-notice-warn">
            Document non enregistré : utilisez « Enregistrer sous… » pour créer{" "}
            <code>.wathiqa/theme.json</code> et <code>wathiqa-theme.tex</code> sur
            disque.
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
              Fermer
            </button>
          </div>
        )}

        <div className="wq-theme-body">
          <div className="wq-theme-controls">
            <fieldset disabled={controlsLocked || isLoading} className="wq-theme-fieldset">
              {/* 1. Profils en 1 clic + Mode Impression N&B */}
              <div className="wq-theme-section">
                <div className="wq-theme-section-head">
                  <span>Profils en 1 clic</span>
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
                    Mode Impression N&amp;B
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
          </div>

          {/* Colonne droite : Aperçu temps réel + Code généré */}
          <aside className="wq-theme-preview-col">
            <div className="wq-theme-preview-tabs">
              <div className="wq-img-tabs">
                <button
                  type="button"
                  className={`wq-btn-inline ${previewTab === "visual" ? "active" : ""}`}
                  onClick={() => setPreviewTab("visual")}
                >
                  Aperçu visuel
                </button>
                <button
                  type="button"
                  className={`wq-btn-inline ${previewTab === "code" ? "active" : ""}`}
                  onClick={() => setPreviewTab("code")}
                >
                  Code wathiqa-theme.tex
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
                    {copiedCode ? "Copié ✓" : "Copier"}
                  </button>
                </div>
                <pre>{transpiled.texWithHeader}</pre>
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
            Ajouter <code>\input{"{wathiqa-theme.tex}"}</code> si absent du préambule
          </label>

          <div className="wq-theme-footer-right">
            {transpiled.requiresUnicodeEngine && (
              <span className="wq-badge wq-badge-info">
                Moteur Unicode requis (LuaLaTeX / XeLaTeX)
              </span>
            )}
            <button type="button" className="wq-btn" onClick={onClose}>
              Annuler
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              disabled={!canApplyToDisk || isSaving}
              onClick={() => void handleApplyTheme()}
            >
              {isSaving
                ? "Application…"
                : guardMode === "revert_authorized"
                  ? "Régénérer et appliquer"
                  : "Appliquer le thème"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
