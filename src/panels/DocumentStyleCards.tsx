import type React from "react";
import {
  createThemePreset,
  getTocPresetDefaults,
  type HeadingLevelId,
  type PageFrameBorderStyle,
  type PageFrameFancyBadgeStyle,
  type ThemeHeadingStyle,
  type TocBadgeShape,
  type TocHeaderStyle,
  type TocLeaderStyle,
  type TocPresetId,
  type TocTargetId,
  type WathiqaFigureSpec,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import type { ThemeStyleCardId } from "../stores/useUiStore.ts";
import { HeadingDecorationBuilder } from "./HeadingDecorationBuilder.tsx";
import { TocDecorationBuilder } from "./TocDecorationBuilder.tsx";

export type QuickGlobalPresetId =
  | "academic"
  | "modern"
  | "minimal"
  | "arabic-rtl";

export interface DocumentStyleCardsProps {
  config: WathiqaThemeConfig;
  uiLang: UiLang;
  uiMode: "simple" | "pro";
  focusedCard: ThemeStyleCardId | null;
  onUpdateConfig: (updater: (prev: WathiqaThemeConfig) => WathiqaThemeConfig) => void;
  onOpenCoverPageStudio: () => void;
  onEnableChapters?: () => void;
  onOpenTikzForLevel?: (
    level: HeadingLevelId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
  onOpenTikzForToc?: (
    target: TocTargetId,
    seedFigure: WathiqaFigureSpec,
  ) => void;
  onSwitchToProTab?: (tab: "themes" | "fonts" | "colors" | "structure" | "components") => void;
}

export function buildQuickGlobalPresetConfig(
  preset: QuickGlobalPresetId,
  current: WathiqaThemeConfig,
): WathiqaThemeConfig {
  if (preset === "academic") {
    return {
      ...createThemePreset("academic"),
      documentKind: current.documentKind,
    };
  }
  if (preset === "modern") {
    return {
      ...createThemePreset("corporate"),
      documentKind: current.documentKind,
    };
  }
  if (preset === "minimal") {
    return {
      ...createThemePreset("latex-classic"),
      documentKind: current.documentKind,
    };
  }
  const base = createThemePreset("academic");
  return {
    ...base,
    name: "Arabe RTL",
    documentKind: current.documentKind,
    fonts: {
      ...base.fonts,
      arabic: current.fonts.arabic || "Amiri",
    },
    languages: {
      main: "arabic",
      secondary: ["french"],
      autoScriptDetect: true,
      arabicDigits: "western",
    },
  };
}

export const DocumentStyleCards: React.FC<DocumentStyleCardsProps> = ({
  config,
  uiLang,
  uiMode,
  focusedCard,
  onUpdateConfig,
  onOpenCoverPageStudio,
  onEnableChapters,
  onOpenTikzForLevel,
  onOpenTikzForToc,
  onSwitchToProTab,
}) => {
  const t = UI_TRANSLATIONS[uiLang];

  const activeGlobalPreset: QuickGlobalPresetId =
    config.languages.main === "arabic"
      ? "arabic-rtl"
      : config.profile === "corporate"
        ? "modern"
        : config.profile === "latex-classic"
          ? "minimal"
          : "academic";

  const tocEnabled = Boolean(config.toc?.enabled);
  const tocPreset: TocPresetId =
    config.toc?.preset === "modern-badges" ||
    config.toc?.preset === "framed-tikz" ||
    config.toc?.preset === "academic-bilingual" ||
    config.toc?.preset === "classic"
      ? config.toc.preset
      : "classic";
  const tocPresetDefaults = getTocPresetDefaults(tocPreset);
  const tocBadgeShape: TocBadgeShape =
    config.toc?.badgeShape ?? tocPresetDefaults.badgeShape;
  const tocPageBadgeShape: TocBadgeShape =
    config.toc?.pageBadgeShape ?? "none";
  const tocLeaderStyle: TocLeaderStyle =
    config.toc?.leaderStyle ?? tocPresetDefaults.leaderStyle;
  const tocHeaderStyle: TocHeaderStyle =
    config.toc?.headerStyle ?? tocPresetDefaults.headerStyle;
  const tocFramed =
    typeof config.toc?.framed === "boolean"
      ? config.toc.framed
      : tocPresetDefaults.framed;
  const tocTitle = config.toc?.title ?? "";
  const tocPrimaryHex = config.toc?.primaryColor ?? config.palette.primary;
  const tocAccentHex = config.toc?.accentColor ?? config.palette.accent;
  const supportsChapters =
    config.documentKind === "report" || config.documentKind === "book";
  const depthOptions: ReadonlyArray<[number, string]> = supportsChapters
    ? [
        [-1, "\\part (-1)"],
        [0, "\\chapter (0)"],
        [1, "\\section (1)"],
        [2, "\\subsection (2)"],
        [3, "\\subsubsection (3)"],
        [4, "\\paragraph (4)"],
        [5, "\\subparagraph (5)"],
      ]
    : [
        [0, "\\part (0)"],
        [1, "\\section (1)"],
        [2, "\\subsection (2)"],
        [3, "\\subsubsection (3)"],
        [4, "\\paragraph (4)"],
        [5, "\\subparagraph (5)"],
      ];
  const pageFrameEnabled = Boolean(config.pageFrame?.enabled);
  const pageFrameBorder: PageFrameBorderStyle =
    config.pageFrame?.borderStyle ?? "simple";
  const pageFrameBadge: PageFrameFancyBadgeStyle =
    config.pageFrame?.fancyBadgeStyle ?? "none";
  const pageFrameWatermark = config.pageFrame?.watermarkText ?? "";
  const pageFrameTheoremBoxes = Boolean(config.pageFrame?.tikzTheoremBoxes);

  return (
    <div className="wq-style-cards-stack">
      {/* Carte 1 : Modèle global */}
      <section
        className={`wq-style-card ${focusedCard === "global" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <span className="wq-style-card-title-main">
              <span className="wq-style-card-index" aria-hidden="true">01</span>
              <strong>{t.styleCardGlobalTitle}</strong>
            </span>
          </div>
          <p>{t.styleCardGlobalDesc}</p>
        </div>
        <div className="wq-style-preset-grid">
          {(
            [
              ["academic", t.stylePresetAcademic, "#1E3A5F"],
              ["modern", t.stylePresetModern, "#003A70"],
              ["minimal", t.stylePresetMinimal, "#181A1F"],
              ["arabic-rtl", t.stylePresetArabicRtl, "#0F766E"],
            ] as const
          ).map(([id, label, swatch]) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeGlobalPreset === id}
              className={`wq-style-preset-pill ${activeGlobalPreset === id ? "active" : ""}`}
              onClick={() =>
                onUpdateConfig((prev) => buildQuickGlobalPresetConfig(id, prev))
              }
            >
              <span
                className="wq-style-swatch"
                style={{ backgroundColor: swatch }}
                aria-hidden="true"
              />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Carte 2 : Page de garde */}
      <section
        className={`wq-style-card ${focusedCard === "cover" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <span className="wq-style-card-title-main">
              <span className="wq-style-card-index" aria-hidden="true">02</span>
              <strong>{t.styleCardCoverTitle}</strong>
            </span>
          </div>
          <p>{t.styleCardCoverDesc}</p>
        </div>
        <button
          type="button"
          className="wq-btn wq-btn-primary wq-style-card-cta"
          onClick={onOpenCoverPageStudio}
        >
          {t.styleCardCoverBtn}
        </button>
      </section>

      {/* Carte 3 : Titres & Numérotation */}
      <section
        className={`wq-style-card ${focusedCard === "headings" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <span className="wq-style-card-title-main">
              <span className="wq-style-card-index" aria-hidden="true">03</span>
              <strong>{t.styleCardHeadingsTitle}</strong>
            </span>
          </div>
          <p>{t.styleCardHeadingsDesc}</p>
        </div>
        <div className="wq-style-preset-grid is-three">
          {(
            [
              ["classic", t.stylePresetAcademic],
              ["accent-bar", t.stylePresetModern],
              ["minimal", t.stylePresetMinimal],
            ] as ReadonlyArray<[ThemeHeadingStyle, string]>
          ).map(([styleId, label]) => (
            <button
              key={styleId}
              type="button"
              aria-pressed={config.headingStyle === styleId}
              className={`wq-style-preset-pill ${config.headingStyle === styleId ? "active" : ""}`}
              onClick={() =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  headingStyle: styleId,
                  headingsGranular: {
                    ...(prev.headingsGranular ?? { levels: {} }),
                    mode: "preset",
                  },
                }))
              }
            >
              <span>{label}</span>
            </button>
          ))}
        </div>

        <HeadingDecorationBuilder
          config={config}
          uiLang={uiLang}
          supportsChapters={supportsChapters}
          onUpdateConfig={onUpdateConfig}
          onEnableChapters={onEnableChapters}
          onOpenTikzForLevel={onOpenTikzForLevel}
        />

        {uiMode === "pro" && onSwitchToProTab && (
          <button
            type="button"
            className="wq-btn-inline wq-style-pro-link"
            onClick={() => onSwitchToProTab("structure")}
          >
            {t.styleEditHeadingsCta}
          </button>
        )}
      </section>

      {/* Carte 4 : Table des matières (T3.6 · titletoc + TikZ) & Profondeurs */}
      <section
        className={`wq-style-card ${focusedCard === "toc" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <span className="wq-style-card-title-main">
              <span className="wq-style-card-index" aria-hidden="true">04</span>
              <strong>{t.styleCardTocTitle}</strong>
            </span>
            {tocEnabled && (
              <span className="wq-badge wq-badge-info">{t.styleReadyT36Badge}</span>
            )}
          </div>
          <p>{t.styleCardTocDesc}</p>
        </div>
        <div className="wq-style-inline-controls">
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={tocEnabled}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  toc: {
                    ...(prev.toc ?? {}),
                    enabled: e.target.checked,
                    preset: tocPreset,
                  },
                }))
              }
            />
            <span>{t.ribbonInsertToc}</span>
          </label>
        </div>

        <div className="wq-style-preset-grid">
          {(
            [
              ["classic", t.tocPresetClassic],
              ["modern-badges", t.tocPresetModernBadges],
              ["framed-tikz", t.tocPresetFramedTikz],
              ["academic-bilingual", t.tocPresetAcademicBilingual],
            ] as ReadonlyArray<[TocPresetId, string]>
          ).map(([presetId, label]) => (
            <button
              key={presetId}
              type="button"
              aria-pressed={tocEnabled && tocPreset === presetId}
              className={`wq-style-preset-pill ${tocEnabled && tocPreset === presetId ? "active" : ""}`}
              onClick={() => {
                const defs = getTocPresetDefaults(presetId);
                onUpdateConfig((prev) => ({
                  ...prev,
                  toc: {
                    ...(prev.toc ?? {}),
                    enabled: true,
                    preset: presetId,
                    headerStyle: defs.headerStyle,
                    badgeShape: defs.badgeShape,
                    leaderStyle: defs.leaderStyle,
                    framed: defs.framed,
                  },
                }));
              }}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>

        {tocEnabled && (
          <>
            <div
              className={`wq-toc-mini-pv ${tocFramed ? "is-framed" : ""} is-hdr-${tocHeaderStyle}`}
              style={
                {
                  "--wq-toc-pv-primary": tocPrimaryHex,
                  "--wq-toc-pv-accent": tocAccentHex,
                } as React.CSSProperties
              }
              aria-hidden="true"
            >
              <div className="wq-toc-mini-pv-head">
                {tocTitle.trim() || t.tocCustomTitlePlaceholder}
              </div>
              <div className="wq-toc-mini-pv-row is-major">
                <span className={`wq-toc-mini-pv-badge is-shape-${tocBadgeShape}`}>
                  1
                </span>
                <span className="wq-toc-mini-pv-label">Introduction</span>
                <span className={`wq-toc-mini-pv-leader is-leader-${tocLeaderStyle}`} />
                <span className={`wq-toc-mini-pv-page is-shape-${tocPageBadgeShape}`}>
                  3
                </span>
              </div>
              <div className="wq-toc-mini-pv-row is-minor">
                <span className={`wq-toc-mini-pv-badge is-sub is-shape-${tocBadgeShape}`}>
                  1.1
                </span>
                <span className="wq-toc-mini-pv-label">Méthodologie</span>
                <span className={`wq-toc-mini-pv-leader is-leader-${tocLeaderStyle}`} />
                <span className={`wq-toc-mini-pv-page is-sub is-shape-${tocPageBadgeShape}`}>
                  5
                </span>
              </div>
            </div>

            <div className="wq-style-toc-grid">
              <label className="wq-style-field">
                <span>{t.tocBadgeShapeLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={tocBadgeShape}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        badgeShape: e.target.value as TocBadgeShape,
                      },
                    }))
                  }
                >
                  <option value="none">—</option>
                  <option value="circle">Cercle</option>
                  <option value="square">Carré</option>
                  <option value="rounded">Arrondi</option>
                  <option value="pill">Pilule</option>
                  <option value="hexagon">Hexagone</option>
                  <option value="ribbon">Ruban</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.tocPageBadgeShapeLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={tocPageBadgeShape}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        pageBadgeShape: e.target.value as TocBadgeShape,
                      },
                    }))
                  }
                >
                  <option value="none">—</option>
                  <option value="circle">Cercle</option>
                  <option value="square">Carré</option>
                  <option value="rounded">Arrondi</option>
                  <option value="pill">Pilule</option>
                  <option value="hexagon">Hexagone</option>
                  <option value="ribbon">Ruban</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.tocLeaderStyleLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={tocLeaderStyle}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        leaderStyle: e.target.value as TocLeaderStyle,
                      },
                    }))
                  }
                >
                  <option value="dots">······</option>
                  <option value="line">──────</option>
                  <option value="dashed">- - - - -</option>
                  <option value="none">—</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.tocHeaderStyleLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={tocHeaderStyle}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        headerStyle: e.target.value as TocHeaderStyle,
                      },
                    }))
                  }
                >
                  <option value="classic">{t.tocPresetClassic}</option>
                  <option value="rule">Filet</option>
                  <option value="banner">Bandeau TikZ</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.tocCustomTitleLabel}</span>
                <input
                  type="text"
                  className="wq-ribbon-select"
                  value={tocTitle}
                  placeholder={t.tocCustomTitlePlaceholder}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        title: e.target.value || undefined,
                      },
                    }))
                  }
                />
              </label>
              <label className="wq-img-checkbox wq-style-check-end">
                <input
                  type="checkbox"
                  checked={tocFramed}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      toc: {
                        ...(prev.toc ?? {}),
                        enabled: true,
                        preset: tocPreset,
                        framed: e.target.checked,
                      },
                    }))
                  }
                />
                <span>{t.tocFramedLabel}</span>
              </label>
            </div>

            <TocDecorationBuilder
              config={config}
              uiLang={uiLang}
              supportsChapters={supportsChapters}
              onUpdateConfig={onUpdateConfig}
              onEnableChapters={onEnableChapters}
              onOpenTikzForToc={onOpenTikzForToc}
            />
          </>
        )}

        <div className="wq-style-toc-grid">
          <label className="wq-style-field">
            <span>{t.depthSecnumLabel}</span>
            <select
              className="wq-ribbon-select"
              value={config.secnumdepth === undefined ? "" : String(config.secnumdepth)}
              onChange={(e) => {
                const raw = e.target.value;
                onUpdateConfig((prev) => ({
                  ...prev,
                  secnumdepth: raw === "" ? undefined : Number(raw),
                }));
              }}
            >
              <option value="">{t.depthDefaultOption}</option>
              {depthOptions.map(([val, lbl]) => (
                <option key={val} value={String(val)}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>
          <label className="wq-style-field">
            <span>{t.depthTocLabel}</span>
            <select
              className="wq-ribbon-select"
              value={config.tocdepth === undefined ? "" : String(config.tocdepth)}
              onChange={(e) => {
                const raw = e.target.value;
                onUpdateConfig((prev) => ({
                  ...prev,
                  tocdepth: raw === "" ? undefined : Number(raw),
                }));
              }}
            >
              <option value="">{t.depthDefaultOption}</option>
              {depthOptions.map(([val, lbl]) => (
                <option key={val} value={String(val)}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* Carte 5 : Cadres, En-têtes & Boîtes (T3.7) */}
      <section
        className={`wq-style-card ${focusedCard === "frames" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <span className="wq-style-card-title-main">
              <span className="wq-style-card-index" aria-hidden="true">05</span>
              <strong>{t.styleCardFramesTitle}</strong>
            </span>
            {pageFrameEnabled && (
              <span className="wq-badge wq-badge-info">{t.styleReadyT37Badge}</span>
            )}
          </div>
          <p>{t.styleCardFramesDesc}</p>
        </div>
        <div className="wq-style-checks-col">
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={config.headerFooter.enabled}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  headerFooter: {
                    ...prev.headerFooter,
                    enabled: e.target.checked,
                  },
                }))
              }
            />
            <span>{t.ribbonOpenThemeBtn.replace(" →", "")}</span>
          </label>
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={config.callouts.enabled}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  callouts: {
                    ...prev.callouts,
                    enabled: e.target.checked,
                  },
                }))
              }
            />
            <span>{t.ribbonInsertCallout}</span>
          </label>
          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={pageFrameEnabled}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  pageFrame: {
                    ...(prev.pageFrame ?? {}),
                    enabled: e.target.checked,
                    borderStyle: prev.pageFrame?.borderStyle ?? "simple",
                  },
                }))
              }
            />
            <span>{t.styleCardFramesTitle}</span>
          </label>
        </div>

        {pageFrameEnabled && (
          <>
            <div
              className={`wq-pframe-mini-pv is-border-${pageFrameBorder}`}
              style={
                {
                  "--wq-pf-primary": config.pageFrame?.borderColor ?? config.palette.primary,
                  "--wq-pf-accent": config.pageFrame?.accentColor ?? config.palette.accent,
                } as React.CSSProperties
              }
              aria-hidden="true"
            >
              {pageFrameWatermark.trim() && (
                <span className="wq-pframe-mini-wm">{pageFrameWatermark.trim()}</span>
              )}
              {pageFrameTheoremBoxes ? (
                <div className="wq-pframe-mini-thm">
                  <span className="wq-pframe-mini-thm-pill">Théorème 1</span>
                  <span className="wq-pframe-mini-thm-line" />
                </div>
              ) : (
                <div className="wq-pframe-mini-lines">
                  <span />
                  <span />
                </div>
              )}
              {pageFrameBadge !== "none" && (
                <span className={`wq-pframe-mini-badge is-badge-${pageFrameBadge}`}>
                  1
                </span>
              )}
            </div>

            <div className="wq-style-toc-grid">
              <label className="wq-style-field">
                <span>{t.pageFrameBorderLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={pageFrameBorder}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      pageFrame: {
                        ...(prev.pageFrame ?? {}),
                        enabled: true,
                        borderStyle: e.target.value as PageFrameBorderStyle,
                      },
                    }))
                  }
                >
                  <option value="none">—</option>
                  <option value="simple">Simple</option>
                  <option value="double">Double filet</option>
                  <option value="corners">Coins académiques</option>
                  <option value="accent-bar">Bande latérale</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.pageFrameBadgeLabel}</span>
                <select
                  className="wq-ribbon-select"
                  value={pageFrameBadge}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      pageFrame: {
                        ...(prev.pageFrame ?? {}),
                        enabled: true,
                        fancyBadgeStyle: e.target.value as PageFrameFancyBadgeStyle,
                      },
                    }))
                  }
                >
                  <option value="none">—</option>
                  <option value="pill">▭ Pilule</option>
                  <option value="circle">● Cercle</option>
                  <option value="ribbon">▬ Ruban</option>
                </select>
              </label>
              <label className="wq-style-field">
                <span>{t.pageFrameWatermarkLabel}</span>
                <input
                  type="text"
                  className="wq-ribbon-select"
                  value={pageFrameWatermark}
                  placeholder={t.pageFrameWatermarkPlaceholder}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      pageFrame: {
                        ...(prev.pageFrame ?? {}),
                        enabled: true,
                        watermarkText: e.target.value || undefined,
                      },
                    }))
                  }
                />
              </label>
              <label className="wq-img-checkbox wq-style-check-end">
                <input
                  type="checkbox"
                  checked={pageFrameTheoremBoxes}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      pageFrame: {
                        ...(prev.pageFrame ?? {}),
                        enabled: true,
                        tikzTheoremBoxes: e.target.checked,
                      },
                    }))
                  }
                />
                <span>{t.pageFrameTheoremBoxesLabel}</span>
              </label>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
