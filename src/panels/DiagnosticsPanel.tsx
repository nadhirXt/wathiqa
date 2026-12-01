import { useState } from "react";
import {
  type DiagnosticUiLang,
  getQuickFixLabel,
  type LatexDiagnostic,
  type QuickFix,
} from "../diagnosticsClient.ts";

interface DiagnosticsPanelProps {
  diagnostics: LatexDiagnostic[];
  rawLogExcerpt: string;
  engineName: string;
  onJumpToLine: (line: number) => void;
  onApplyFix: (fix: QuickFix, targetLine: number | null) => void;
  onClose: () => void;
}

export function DiagnosticsPanel({
  diagnostics,
  rawLogExcerpt,
  engineName,
  onJumpToLine,
  onApplyFix,
  onClose,
}: DiagnosticsPanelProps) {
  const [lang, setLang] = useState<DiagnosticUiLang>("fr");
  const [showRawLog, setShowRawLog] = useState<boolean>(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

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
    <div className="wq-diag-drawer" role="region" aria-label="Débogueur LaTeX">
      <div className="wq-diag-header">
        <div className="wq-diag-header-left">
          <strong>{lang === "fr" ? "Débogueur" : "Debugger"}</strong>
          <span className="wq-diag-summary">
            {errorCount > 0 &&
              (lang === "fr"
                ? `${errorCount} erreur${errorCount > 1 ? "s" : ""}`
                : `${errorCount} error${errorCount > 1 ? "s" : ""}`)}
            {errorCount > 0 && warnCount > 0 ? " · " : ""}
            {warnCount > 0 &&
              (lang === "fr"
                ? `${warnCount} avertissement${warnCount > 1 ? "s" : ""}`
                : `${warnCount} warning${warnCount > 1 ? "s" : ""}`)}
            {errorCount === 0 &&
              warnCount === 0 &&
              (lang === "fr" ? "Aucune erreur détectée" : "No errors detected")}
          </span>
        </div>

        <div className="wq-diag-header-right">
          <div className="wq-lang-switch" role="group" aria-label="Langue des erreurs">
            <button
              type="button"
              className={`wq-btn-inline ${lang === "fr" ? "active" : ""}`}
              onClick={() => setLang("fr")}
            >
              FR
            </button>
            <button
              type="button"
              className={`wq-btn-inline ${lang === "en" ? "active" : ""}`}
              onClick={() => setLang("en")}
            >
              EN
            </button>
          </div>
          <button
            type="button"
            className={`wq-btn-inline ${showRawLog ? "active" : ""}`}
            onClick={() => setShowRawLog((v) => !v)}
          >
            {showRawLog ? "Erreurs traduites" : `Log (${engineName})`}
          </button>
          <button type="button" className="wq-btn-inline" onClick={onClose}>
            {lang === "fr" ? "Fermer" : "Close"}
          </button>
        </div>
      </div>

      {showRawLog ? (
        <pre className="wq-diag-raw-log">{rawLogExcerpt || "Aucune sortie."}</pre>
      ) : diagnostics.length === 0 ? (
        <div className="wq-diag-empty">
          {lang === "fr"
            ? "Compilation propre. Cliquez sur « Log » pour inspecter la sortie brute."
            : "Clean build. Click 'Log' to view raw compiler output."}
        </div>
      ) : (
        <ul className="wq-diag-list">
          {diagnostics.map((d, idx) => {
            const title = lang === "fr" ? d.titleFr : d.titleEn;
            const explanation = lang === "fr" ? d.explanationFr : d.explanationEn;
            const fix = d.fix;

            return (
              <li
                key={`${d.code}-${d.line ?? 0}-${idx}`}
                className={`wq-diag-card ${d.severity === "error" ? "is-error" : "is-warn"}`}
              >
                <div className="wq-diag-card-top">
                  <span className="wq-diag-title">{title}</span>
                  {d.line !== null && (
                    <button
                      type="button"
                      className="wq-diag-line-btn"
                      onClick={() => onJumpToLine(d.line!)}
                      title={
                        lang === "fr"
                          ? "Aller à cette ligne dans l'éditeur"
                          : "Jump to this line in editor"
                      }
                    >
                      {lang === "fr" ? `Ligne ${d.line}` : `Line ${d.line}`}
                    </button>
                  )}
                </div>

                <p className="wq-diag-expl">{explanation}</p>

                {fix && fix.kind === "install_package_hint" && (
                  <div className="wq-diag-install-box">
                    <code>{fix.command}</code>
                    <button
                      type="button"
                      className="wq-btn wq-btn-fix"
                      onClick={() => void handleCopyCommand(fix.command)}
                    >
                      {copiedCmd === fix.command
                        ? lang === "fr"
                          ? "Copié !"
                          : "Copied!"
                        : getQuickFixLabel(fix, lang)}
                    </button>
                  </div>
                )}

                {fix && fix.kind !== "install_package_hint" && (
                  <div className="wq-diag-actions">
                    <button
                      type="button"
                      className="wq-btn wq-btn-fix"
                      onClick={() => onApplyFix(fix, d.line)}
                    >
                      {lang === "fr" ? "Corriger : " : "Fix: "}
                      {getQuickFixLabel(fix, lang)}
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
