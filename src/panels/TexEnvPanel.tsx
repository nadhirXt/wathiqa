import { useEffect, useMemo, useState } from "react";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconRefresh,
  IconSettings,
} from "../components/UiIcons.tsx";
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
    envInfo?.distro === "tiny_tex_bundled"
      ? "TinyTeX"
      : envInfo?.distro === "mik_tex"
        ? "MiKTeX"
        : envInfo?.distro === "tex_live"
          ? "TeX Live"
          : "TeX";

  const cleanInstallDraft = normalizePackageInstallName(installDraft);

  return (
    <ModalDialogShell
      title={t.texEnvModalTitle}
      icon={<IconSettings size={15} />}
      closeLabel={t.close}
      size="lg"
      dir={dir}
      lang={uiLang}
      onClose={onClose}
      headerExtra={
        <>
          <span className="wq-badge wq-badge-info">{distroBadge}</span>
          {!isReadonlyCorpus && allowShellEscape && (
            <span className="wq-badge wq-badge-warn">-shell-escape ON</span>
          )}
        </>
      }
      footerStart={
        envInfo?.activeBinDir ? (
          <code className="wq-texenv-bin-pill" dir="ltr">
            {envInfo.activeBinDir}
          </code>
        ) : undefined
      }
      footerEnd={
        <button type="button" className="wq-modal-btn is-primary" onClick={onClose}>
          {t.close}
        </button>
      }
    >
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

        {envInfo?.bundledTinytexDir && (
          <div className="wq-theme-notice-info">
            <span>
              {t.texEnvBundledTinytexLabel} :{" "}
              <code dir="ltr">{envInfo.bundledTinytexDir}</code>
            </span>
            {!envInfo.usingBundledTinytex && (
              <button
                type="button"
                className="wq-modal-btn"
                onClick={() => {
                  const tinyDir = envInfo.bundledTinytexDir!;
                  setDraftBinDir(tinyDir);
                  onApplyCustomBinDir(tinyDir);
                }}
              >
                {t.texEnvUseTinytexBtn}
              </button>
            )}
          </div>
        )}

        {tools.length > 0 ? (
          <div className="wq-texenv-tools-grid" dir="ltr">
            {tools.map((tool) => (
              <span
                key={tool.name}
                className={`wq-texenv-tool ${tool.found ? "is-ok" : "is-missing"}`}
                title={tool.path ?? tool.name}
              >
                {tool.found ? <IconCheck size={12} /> : <IconClose size={12} />}
                <span>{tool.name}</span>
              </span>
            ))}
          </div>
        ) : (
          <div className="wq-modal-empty">
            Détection de l&apos;environnement TeX en cours…
          </div>
        )}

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
            <button type="submit" className="wq-modal-btn is-primary">
              {t.texEnvApplyRescanBtn}
            </button>
            <button
              type="button"
              className="wq-modal-btn"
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
            className="wq-modal-btn is-sm"
            onClick={onReindexPackages}
          >
            <IconRefresh size={13} />
            <span>{t.texEnvReindexBtn}</span>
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
            className="wq-modal-btn is-primary"
            disabled={!cleanInstallDraft || installingPackage !== null}
          >
            <IconDownload size={14} />
            <span>{installingPackage ? t.texEnvInstallingBtn : t.texEnvInstallBtn}</span>
          </button>
        </form>

        {installFeedback && (
          <div
            role={installFeedback.success ? "status" : "alert"}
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
          dir="ltr"
          className="wq-texenv-search-input"
          value={pkgSearch}
          onChange={(e) => setPkgSearch(e.target.value)}
          placeholder={t.texEnvPackagesSearchPlaceholder}
        />

        {matchedItems.length > 0 ? (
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
        ) : (
          <div className="wq-modal-empty">
            {pkgIndex
              ? `Aucun paquet ou classe trouvé pour « ${pkgSearch.trim()} ».`
              : "Aucun paquet indexé pour le moment. Cliquez sur Réindexer."}
          </div>
        )}
      </section>
    </ModalDialogShell>
  );
}
