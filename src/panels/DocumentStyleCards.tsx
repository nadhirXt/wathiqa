import type React from "react";
import {
  createThemePreset,
  type ThemeHeadingStyle,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import type { ThemeStyleCardId } from "../stores/useUiStore.ts";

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
  const tocStyle =
    typeof config.toc?.style === "string" ? config.toc.style : "classic";
  const pageFrameEnabled = Boolean(config.pageFrame?.enabled);

  return (
    <div className="wq-style-cards-stack">
      {/* Carte 1 : Modèle global */}
      <section
        className={`wq-style-card ${focusedCard === "global" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <strong>{t.styleCardGlobalTitle}</strong>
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
          <strong>{t.styleCardCoverTitle}</strong>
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
          <strong>{t.styleCardHeadingsTitle}</strong>
          <p>{t.styleCardHeadingsDesc}</p>
        </div>
        <div className="wq-style-preset-grid">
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
        {uiMode === "pro" && onSwitchToProTab && (
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => onSwitchToProTab("structure")}
          >
            {t.styleEditHeadingsCta}
          </button>
        )}
      </section>

      {/* Carte 4 : Table des matières (prêt pour T3.6) */}
      <section
        className={`wq-style-card ${focusedCard === "toc" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <strong>{t.styleCardTocTitle}</strong>
            <span className="wq-badge wq-badge-info">{t.styleReadyT36Badge}</span>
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
                  toc: { ...(prev.toc ?? {}), enabled: e.target.checked, style: tocStyle },
                }))
              }
            />
            <span>{t.ribbonInsertToc}</span>
          </label>
          <select
            className="wq-ribbon-select"
            value={tocStyle}
            disabled={!tocEnabled}
            onChange={(e) =>
              onUpdateConfig((prev) => ({
                ...prev,
                toc: { ...(prev.toc ?? {}), enabled: true, style: e.target.value },
              }))
            }
          >
            <option value="classic">{t.stylePresetAcademic}</option>
            <option value="modern">{t.stylePresetModern}</option>
            <option value="minimal">{t.stylePresetMinimal}</option>
          </select>
        </div>
      </section>

      {/* Carte 5 : Cadres, En-têtes & Boîtes (prêt pour T3.7) */}
      <section
        className={`wq-style-card ${focusedCard === "frames" ? "is-focused" : ""}`}
      >
        <div className="wq-style-card-head">
          <div className="wq-style-card-title-row">
            <strong>{t.styleCardFramesTitle}</strong>
            <span className="wq-badge wq-badge-info">{t.styleReadyT37Badge}</span>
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
                  },
                }))
              }
            />
            <span>{t.styleCardFramesTitle}</span>
          </label>
        </div>
      </section>
    </div>
  );
};
