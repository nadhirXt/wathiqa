import { useEffect, useState } from "react";
import {
  IconCheck,
  IconClose,
  IconCode,
  IconCopy,
  IconDownload,
} from "../components/UiIcons.tsx";
import {
  type DiagnosticUiLang,
  getDiagnosticExplanation,
  getDiagnosticTitle,
  getQuickFixLabel,
  type LatexDiagnostic,
  type QuickFix,
} from "../diagnosticsClient.ts";
import {
  formatUiMessage,
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";
import { normalizePackageInstallName } from "../texEnvClient.ts";

interface DiagnosticsPanelProps {
  diagnostics: LatexDiagnostic[];
  rawLogExcerpt: string;
  engineName: string;
  uiLang?: UiLang;
  onJumpToLine: (line: number) => void;
  onApplyFix: (fix: QuickFix, targetLine: number | null) => void;
  onInstallPackage?: (styName: string) => void;
  installingPackage?: string | null;
  installFeedback?: {
    pkg: string;
    success: boolean;
    message: string;
    commandDisplay?: string;
  } | null;
  onClose: () => void;
}

export function DiagnosticsPanel({
  diagnostics,
  rawLogExcerpt,
  engineName,
  uiLang = "fr",
  onJumpToLine,
  onApplyFix,
  onInstallPackage,
  installingPackage = null,
  installFeedback = null,
  onClose,
}: DiagnosticsPanelProps) {
  const [lang, setLang] = useState<DiagnosticUiLang>(uiLang);
  const [showRawLog, setShowRawLog] = useState<boolean>(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    setLang(uiLang);
  }, [uiLang]);

  const t = UI_TRANSLATIONS[lang];
  const dir = getUiDirection(lang);
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warnCount = diagnostics.filter((d) => d.severity === "warning").length;

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Presse-papiers indisponible
    }
  };

  return (
    <div
      className="wq-diag-drawer"
      role="region"
      aria-label={t.debuggerTitle}
      dir={dir}
      lang={lang}
    >
      <div className="wq-diag-header">
        <div className="wq-diag-header-left">
          <strong>{t.debuggerTitle}</strong>
          <span className="wq-diag-summary">
            {errorCount > 0 &&
              `${errorCount} ${errorCount > 1 ? t.errorPlural : t.errorSingular}`}
            {errorCount > 0 && warnCount > 0 ? " · " : ""}
            {warnCount > 0 &&
              `${warnCount} ${warnCount > 1 ? t.warningPlural : t.warningSingular}`}
            {errorCount === 0 && warnCount === 0 && t.noErrorsDetected}
          </span>
        </div>

        <div className="wq-diag-header-right">
          <div className="wq-lang-switch" role="group" aria-label="Langue des erreurs">
            <button
              type="button"
              aria-pressed={lang === "fr"}
              className={`wq-btn-inline ${lang === "fr" ? "active" : ""}`}
              onClick={() => setLang("fr")}
            >
              FR
            </button>
            <button
              type="button"
              aria-pressed={lang === "en"}
              className={`wq-btn-inline ${lang === "en" ? "active" : ""}`}
              onClick={() => setLang("en")}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={lang === "ar"}
              className={`wq-btn-inline ${lang === "ar" ? "active" : ""}`}
              onClick={() => setLang("ar")}
            >
              عربي
            </button>
          </div>
          <button
            type="button"
            aria-pressed={showRawLog}
            className={`wq-btn-inline wq-diag-icon-btn ${showRawLog ? "active" : ""}`}
            onClick={() => setShowRawLog((v) => !v)}
          >
            <IconCode size={12} />
            <span>{showRawLog ? t.translatedErrorsBtn : `${t.logBtn} (${engineName})`}</span>
          </button>
          <button
            type="button"
            className="wq-modal-close-btn"
            onClick={onClose}
            aria-label={t.close}
            title={t.close}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      {showRawLog ? (
        <pre className="wq-diag-raw-log" dir="ltr">
          {rawLogExcerpt || t.noLogOutput}
        </pre>
      ) : diagnostics.length === 0 ? (
        <div className="wq-diag-empty">{t.cleanBuildHint}</div>
      ) : (
        <ul className="wq-diag-list">
          {diagnostics.map((d, idx) => {
            const title = getDiagnosticTitle(d, lang);
            const explanation = getDiagnosticExplanation(d, lang);
            const fix = d.fix;

            return (
              <li
                key={`${d.code}-${d.line ?? 0}-${idx}`}
                className={`wq-diag-card ${d.severity === "error" ? "is-error" : "is-warn"}`}
              >
                <div className="wq-diag-card-top">
                  <div className="wq-diag-title-wrap">
                    <span
                      className={`wq-diag-sev-pill ${
                        d.severity === "error" ? "is-error" : "is-warn"
                      }`}
                    >
                      {d.severity === "error" ? t.errorSingular : t.warningSingular}
                    </span>
                    <span className="wq-diag-title">{title}</span>
                  </div>
                  {d.line !== null && (
                    <button
                      type="button"
                      className="wq-diag-line-btn"
                      dir="ltr"
                      onClick={() => onJumpToLine(d.line!)}
                      title={t.jumpLineTitle}
                    >
                      {formatUiMessage(t.lineBadge, { line: d.line })}
                    </button>
                  )}
                </div>

                <p className="wq-diag-expl">{explanation}</p>

                {fix && fix.kind === "install_package_hint" && (
                  <>
                    <div className="wq-diag-install-box">
                      {onInstallPackage && (
                        <button
                          type="button"
                          className="wq-btn wq-btn-fix"
                          disabled={installingPackage !== null}
                          onClick={() => onInstallPackage(fix.sty_name)}
                        >
                          <IconDownload size={13} />
                          <span>
                            {installingPackage ===
                            normalizePackageInstallName(fix.sty_name)
                              ? t.diagInstallingNowBtn
                              : t.diagInstallNowBtn}
                          </span>
                        </button>
                      )}
                      <code dir="ltr">{fix.command}</code>
                      <button
                        type="button"
                        className="wq-btn"
                        onClick={() => void handleCopyCommand(fix.command)}
                      >
                        <IconCopy size={12} />
                        <span>
                          {copiedCmd === fix.command
                            ? t.copiedExcl
                            : getQuickFixLabel(fix, lang)}
                        </span>
                      </button>
                    </div>
                    {installFeedback &&
                      installFeedback.pkg ===
                        normalizePackageInstallName(fix.sty_name) && (
                        <div
                          role={installFeedback.success ? "status" : "alert"}
                          className={`wq-texenv-install-feedback ${
                            installFeedback.success ? "is-ok" : "is-err"
                          }`}
                        >
                          <pre dir="ltr">{installFeedback.message}</pre>
                        </div>
                      )}
                  </>
                )}

                {fix && fix.kind !== "install_package_hint" && (
                  <div className="wq-diag-actions">
                    <button
                      type="button"
                      className="wq-btn wq-btn-fix"
                      onClick={() => onApplyFix(fix, d.line)}
                    >
                      <IconCheck size={13} />
                      <span>
                        {t.fixPrefix}
                        {getQuickFixLabel(fix, lang)}
                      </span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
