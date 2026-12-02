import { useEffect, useMemo, useState } from "react";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/translations.ts";
import {
  type LocalPackageIndex,
  normalizePackageInstallName,
  type TexEnvironmentInfo,
} from "../texEnvClient.ts";

export interface PackageInstallFeedback {
  pkg: string;
  success: boolean;
  message: string;
  commandDisplay?: string;
}

interface TexEnvPanelProps {
  uiLang?: UiLang;
  envInfo: TexEnvironmentInfo | null;
  pkgIndex: LocalPackageIndex | null;
  customBinDir: string;
  isReadonlyCorpus: boolean;
  allowShellEscape: boolean;
  installingPackage: string | null;
  installFeedback: PackageInstallFeedback | null;
  onApplyCustomBinDir: (nextDir: string) => void;
  onReindexPackages: () => void;
  onToggleShellEscape: (enabled: boolean) => void;
  onInstallPackage: (pkgName: string) => void;
  onClose: () => void;
}

export function TexEnvPanel({
  uiLang = "fr",
  envInfo,
  pkgIndex,
  customBinDir,
  isReadonlyCorpus,
  allowShellEscape,
  installingPackage,
  installFeedback,
  onApplyCustomBinDir,
  onReindexPackages,
  onToggleShellEscape,
  onInstallPackage,
  onClose,
}: TexEnvPanelProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);

  const [draftBinDir, setDraftBinDir] = useState<string>(customBinDir);
  const [pkgSearch, setPkgSearch] = useState<string>("");
  const [installDraft, setInstallDraft] = useState<string>("");

  useEffect(() => {
    setDraftBinDir(customBinDir);
  }, [customBinDir]);

  const tools = useMemo(
    () =>
      envInfo
        ? [
            { name: "pdflatex", found: envInfo.pdflatex.found, path: envInfo.pdflatex.path },
            { name: "lualatex", found: envInfo.lualatex.found, path: envInfo.lualatex.path },
            { name: "xelatex", found: envInfo.xelatex.found, path: envInfo.xelatex.path },
            { name: "latexmk", found: envInfo.latexmk.found, path: envInfo.latexmk.path },
            { name: "perl", found: envInfo.perlAvailable, path: null },
            { name: "biber", found: envInfo.biber.found, path: envInfo.biber.path },
            { name: "bibtex", found: envInfo.bibtex.found, path: envInfo.bibtex.path },
            { name: "makeindex", found: envInfo.makeindex.found, path: envInfo.makeindex.path },
            { name: "kpsewhich", found: envInfo.kpsewhich.found, path: envInfo.kpsewhich.path },
            {
              name: envInfo.distro === "mik_tex" ? "miktex/mpm" : "tlmgr",
              found: envInfo.distro === "mik_tex" ? envInfo.miktexPkg.found : envInfo.tlmgr.found,
              path: envInfo.distro === "mik_tex" ? envInfo.miktexPkg.path : envInfo.tlmgr.path,
            },
          ]
        : [],
    [envInfo],
  );

  const { matchedItems, totalMatches } = useMemo(() => {
    if (!pkgIndex) {
      return { matchedItems: [] as Array<{ name: string; kind: ".sty" | ".cls" }>, totalMatches: 0 };
    }
    const q = pkgSearch.trim().toLowerCase();
    const out: Array<{ name: string; kind: ".sty" | ".cls" }> = [];
    let total = 0;

    for (const name of pkgIndex.packages) {
      if (!q || name.toLowerCase().includes(q)) {
        total++;
        if (out.length < 60) {
          out.push({ name, kind: ".sty" });
        }
      }
    }
    for (const name of pkgIndex.classes) {
      if (!q || name.toLowerCase().includes(q)) {
        total++;
        if (out.length < 60) {
          out.push({ name, kind: ".cls" });
        }
      }
    }
    return { matchedItems: out, totalMatches: total };
  }, [pkgIndex, pkgSearch]);

  const distroBadge =
    envInfo?.distro === "mik_tex"
      ? "MiKTeX"
      : envInfo?.distro === "tex_live"
        ? "TeX Live"
        : "TeX";

  const cleanInstallDraft = normalizePackageInstallName(installDraft);

  return (
    <div
      className="wq-img-modal-backdrop"
      role="dialog"
      aria-label={t.texEnvModalTitle}
      dir={dir}
      lang={uiLang}
    >
      <div className="wq-texenv-modal">
        <header className="wq-img-modal-header">
          <div className="wq-theme-title-row">
            <strong>{t.texEnvModalTitle}</strong>
            <span className="wq-badge wq-badge-info">{distroBadge}</span>
            {!isReadonlyCorpus && allowShellEscape && (
              <span className="wq-badge wq-badge-warn">-shell-escape ON</span>
            )}
          </div>
          <button type="button" className="wq-btn-inline" onClick={onClose}>
            {t.close}
          </button>
        </header>

        <div className="wq-img-modal-body">
          {/* 1. Distribution & outils détectés */}
          <section className="wq-texenv-section">
            <div className="wq-theme-section-head">
              <span>
                {t.texEnvDistroLabel}{" "}
                <strong>{envInfo ? envInfo.distroLabel : "…"}</strong>
              </span>
              {envInfo?.activeBinDir && (
                <code className="wq-texenv-bin-pill" dir="ltr">
                  {envInfo.activeBinDir}
                </code>
              )}
            </div>

            {envInfo && !envInfo.canUseLatexmk && (
              <div className="wq-theme-notice-info">{t.texEnvNativeFallbackNotice}</div>
            )}

            <div className="wq-texenv-tools-grid" dir="ltr">
              {tools.map((tool) => (
                <span
                  key={tool.name}
                  className={`wq-texenv-tool ${tool.found ? "is-ok" : "is-missing"}`}
                  title={tool.path ?? tool.name}
                >
                  <span>{tool.found ? "✓" : "×"}</span>
                  <span>{tool.name}</span>
                </span>
              ))}
            </div>

            <form
              className="wq-texenv-path-form"
              onSubmit={(e) => {
                e.preventDefault();
                onApplyCustomBinDir(draftBinDir.trim());
              }}
            >
              <label htmlFor="wq-tex-custom-bin">{t.texEnvCustomBinLabel}</label>
              <div className="wq-texenv-path-row">
                <input
                  id="wq-tex-custom-bin"
                  type="text"
                  dir="ltr"
                  value={draftBinDir}
                  onChange={(e) => setDraftBinDir(e.target.value)}
                  placeholder={t.texEnvCustomBinPlaceholder}
                />
                <button type="submit" className="wq-btn wq-btn-primary">
                  {t.texEnvApplyRescanBtn}
                </button>
                <button
                  type="button"
                  className="wq-btn"
                  onClick={() => {
                    setDraftBinDir("");
                    onApplyCustomBinDir("");
                  }}
                >
                  {t.texEnvAutoDetectBtn}
                </button>
              </div>
            </form>
          </section>

          {/* 2. Sécurité -shell-escape par projet */}
          <section className="wq-texenv-section">
            <div className="wq-theme-section-head">
              <span>{t.texEnvShellEscapeTitle}</span>
            </div>
            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={isReadonlyCorpus ? false : allowShellEscape}
                disabled={isReadonlyCorpus}
                onChange={(e) => onToggleShellEscape(e.target.checked)}
              />
              <span>{t.texEnvShellEscapeToggle}</span>
            </label>
            {isReadonlyCorpus ? (
              <div className="wq-theme-notice-warn">{t.texEnvShellEscapeCorpusLocked}</div>
            ) : (
              <div
                className={
                  allowShellEscape ? "wq-theme-notice-warn" : "wq-theme-notice-info"
                }
              >
                {t.texEnvShellEscapeWarn}
              </div>
            )}
          </section>

          {/* 3. Index local (.sty / .cls) & Installateur 1 clic */}
          <section className="wq-texenv-section">
            <div className="wq-theme-section-head">
              <div className="wq-theme-title-row">
                <span>{t.texEnvPackagesTitle}</span>
                <span className="wq-badge wq-badge-info" dir="ltr">
                  {pkgIndex?.packages.length ?? 0} .sty · {pkgIndex?.classes.length ?? 0} .cls
                </span>
                {pkgIndex?.source && (
                  <span className="wq-theme-hash-tag" dir="ltr">
                    {pkgIndex.source} ({pkgIndex.durationMs} ms)
                  </span>
                )}
              </div>
              <button
                type="button"
                className="wq-btn-inline"
                onClick={onReindexPackages}
              >
                {t.texEnvReindexBtn}
              </button>
            </div>

            <form
              className="wq-texenv-path-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (cleanInstallDraft && installingPackage === null) {
                  onInstallPackage(cleanInstallDraft);
                }
              }}
            >
              <input
                type="text"
                dir="ltr"
                value={installDraft}
                onChange={(e) => setInstallDraft(e.target.value)}
                placeholder={t.texEnvInstallInputPlaceholder}
              />
              <button
                type="submit"
                className="wq-btn wq-btn-compile"
                disabled={!cleanInstallDraft || installingPackage !== null}
              >
                {installingPackage ? t.texEnvInstallingBtn : t.texEnvInstallBtn}
              </button>
            </form>

            {installFeedback && (
              <div
                className={`wq-texenv-install-feedback ${
                  installFeedback.success ? "is-ok" : "is-err"
                }`}
              >
                {installFeedback.commandDisplay && (
                  <code dir="ltr">{installFeedback.commandDisplay}</code>
                )}
                <pre dir="ltr">{installFeedback.message}</pre>
              </div>
            )}

            <input
              type="text"
              className="wq-texenv-search-input"
              value={pkgSearch}
              onChange={(e) => setPkgSearch(e.target.value)}
              placeholder={t.texEnvPackagesSearchPlaceholder}
            />

            <div className="wq-texenv-pkg-list" dir="ltr">
              {matchedItems.map((item) => (
                <button
                  key={`${item.kind}:${item.name}`}
                  type="button"
                  className="wq-texenv-pkg-pill"
                  onClick={() => setInstallDraft(item.name)}
                >
                  <span>{item.name}</span>
                  <span className="wq-texenv-pkg-ext">{item.kind}</span>
                </button>
              ))}
              {totalMatches > matchedItems.length && (
                <span className="wq-texenv-pkg-more">
                  +{totalMatches - matchedItems.length}
                </span>
              )}
            </div>
          </section>
        </div>

        <footer className="wq-img-modal-footer">
          <button type="button" className="wq-btn wq-btn-primary" onClick={onClose}>
            {t.close}
          </button>
        </footer>
      </div>
    </div>
  );
}
