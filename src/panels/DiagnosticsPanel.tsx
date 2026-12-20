import { useEffect, useMemo, useState } from "react";
import { readCompileLog } from "../compilerClient.ts";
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
import { isTauriRuntime } from "../fsClient.ts";
import {
  formatUiMessage,
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";
import { normalizePackageInstallName } from "../texEnvClient.ts";
import { filterRawLatexLog, type LogSeverityFilter } from "./logFilter.ts";

interface DiagnosticsPanelProps {
  diagnostics: LatexDiagnostic[];
  rawLogExcerpt: string;
  logPath?: string | null;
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
  logPath = null,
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
  const [activeTab, setActiveTab] = useState<"cards" | "raw">("cards");
  const [fullLogText, setFullLogText] = useState<string | null>(null);
  const [isLoadingFullLog, setIsLoadingFullLog] = useState<boolean>(false);
  const [logQuery, setLogQuery] = useState<string>("");
  const [logSeverity, setLogSeverity] = useState<LogSeverityFilter>("all");
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [copiedLog, setCopiedLog] = useState<boolean>(false);

  useEffect(() => {
    setLang(uiLang);
  }, [uiLang]);

  useEffect(() => {
    setFullLogText(null);
  }, [logPath, rawLogExcerpt]);

  useEffect(() => {
    if (activeTab !== "raw" || !logPath || !isTauriRuntime()) {
      return;
    }
    let cancelled = false;
    setIsLoadingFullLog(true);
    void readCompileLog(logPath)
      .then((content) => {
        if (!cancelled) {
          setFullLogText(content);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFullLogText(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingFullLog(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, logPath, rawLogExcerpt]);

  const t = UI_TRANSLATIONS[lang];
  const dir = getUiDirection(lang);
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warnCount = diagnostics.filter((d) => d.severity === "warning").length;

  const effectiveRawLog = fullLogText ?? rawLogExcerpt;
  const filteredLog = useMemo(
    () => filterRawLatexLog(effectiveRawLog, logQuery, logSeverity),
    [effectiveRawLog, logQuery, logSeverity],
  );

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Presse-papiers indisponible
    }
  };

  const handleCopyLog = async () => {
    try {
      const payload = filteredLog.text || effectiveRawLog;
      await navigator.clipboard.writeText(payload);
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1800);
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
          <div className="wq-diag-tabs" role="tablist" aria-label={t.debuggerTitle}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cards"}
              className={`wq-diag-tab ${activeTab === "cards" ? "active" : ""}`}
              onClick={() => setActiveTab("cards")}
            >
              <span>{t.diagTabCards}</span>
              {(errorCount > 0 || warnCount > 0) && (
                <span className="wq-tab-count">
                  {errorCount + warnCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "raw"}
              className={`wq-diag-tab ${activeTab === "raw" ? "active" : ""}`}
              onClick={() => setActiveTab("raw")}
            >
              <IconCode size={12} />
              <span>
                {t.diagTabRawLog} ({engineName})
              </span>
            </button>
          </div>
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
          <div
            className="wq-lang-switch"
            role="group"
            aria-label="Langue des erreurs"
          >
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
            className="wq-modal-close-btn"
            onClick={onClose}
            aria-label={t.close}
            title={t.close}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      {activeTab === "raw" ? (
        <>
          <div className="wq-diag-log-toolbar">
            <input
              type="search"
              className="wq-diag-log-search"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder={t.diagLogFilterPlaceholder}
              aria-label={t.diagLogFilterPlaceholder}
            />
            <div className="wq-diag-filter-chips" role="group">
              {(
                [
                  ["all", t.diagFilterAll],
                  ["errors", t.diagFilterErrors],
                  ["warnings", t.diagFilterWarnings],
                  ["boxes", t.diagFilterBoxes],
                ] as const
              ).map(([sev, label]) => (
                <button
                  key={sev}
                  type="button"
                  aria-pressed={logSeverity === sev}
                  className={`wq-btn-inline ${logSeverity === sev ? "active" : ""}`}
                  onClick={() => setLogSeverity(sev)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="wq-diag-log-count" dir="ltr">
              {filteredLog.matchedLines} / {filteredLog.totalLines}
            </span>
            <button
              type="button"
              className="wq-btn-inline wq-diag-icon-btn"
              onClick={() => void handleCopyLog()}
            >
              <IconCopy size={12} />
              <span>{copiedLog ? t.copiedExcl : t.diagCopyLogBtn}</span>
            </button>
          </div>
          <pre className="wq-diag-raw-log" dir="ltr">
            {isLoadingFullLog && !fullLogText
              ? t.diagLoadingLog
              : filteredLog.matchedLines > 0
                ? filteredLog.text
                : effectiveRawLog
                  ? t.diagNoMatchingLogLines
                  : t.noLogOutput}
          </pre>
        </>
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
