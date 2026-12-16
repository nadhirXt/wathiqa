import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { IconClose, IconRefresh } from "../components/UiIcons.tsx";
import {
  applySpellReplacement,
  checkLatexSpelling,
  loadPersonalDictionary,
  savePersonalDictionary,
  type SpellIssue,
  type SpellMode,
} from "../editor/spellcheck/hunspellEngine.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface SpellcheckPanelProps {
  uiLang: UiLang;
  docContent: string;
  onReplaceContent: (nextContent: string) => void;
  onJumpToLine: (line: number) => void;
  onClose: () => void;
}

export const SpellcheckPanel: React.FC<SpellcheckPanelProps> = ({
  uiLang,
  docContent,
  onReplaceContent,
  onJumpToLine,
  onClose,
}) => {
  const t = UI_TRANSLATIONS[uiLang];
  const uiDir = getUiDirection(uiLang);

  const [mode, setMode] = useState<SpellMode>("auto");
  const [personalWords, setPersonalWords] = useState<string[]>(() =>
    loadPersonalDictionary(),
  );
  const [issues, setIssues] = useState<SpellIssue[]>([]);
  const [isChecking, setIsChecking] = useState(false);

  const runCheck = useCallback(async () => {
    setIsChecking(true);
    try {
      const found = await checkLatexSpelling(docContent, {
        mode,
        primaryLatinLang: uiLang === "en" ? "en" : "fr",
        personalWords,
      });
      setIssues(found);
    } finally {
      setIsChecking(false);
    }
  }, [docContent, mode, personalWords, uiLang]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runCheck();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [runCheck]);

  const handleApplySuggestion = (issue: SpellIssue, replacement: string) => {
    const next = applySpellReplacement(docContent, issue, replacement);
    if (next !== docContent) {
      onReplaceContent(next);
    }
  };

  const handleAddToPersonal = (word: string) => {
    const next = Array.from(new Set([...personalWords, word]));
    setPersonalWords(next);
    savePersonalDictionary(next);
  };

  return (
    <aside
      className="wq-math-panel is-floating wq-spell-panel"
      aria-label={t.spellPanelTitle}
      dir={uiDir}
    >
      <div className="wq-math-panel-header">
        <div className="wq-math-panel-title">
          <span className="wq-math-panel-icon" aria-hidden="true">
            ✓
          </span>
          <strong>{t.spellPanelTitle}</strong>
        </div>
        <div className="wq-math-panel-header-actions">
          <select
            className="wq-vis-mini-select"
            value={mode}
            onChange={(e) => setMode(e.target.value as SpellMode)}
            aria-label={t.spellLangLabel}
          >
            <option value="auto">FR + EN + AR</option>
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => void runCheck()}
            disabled={isChecking}
            title={t.spellRecheckBtn}
          >
            <IconRefresh size={13} />
          </button>
          <button
            type="button"
            className="wq-modal-close-btn"
            onClick={onClose}
            title={t.close}
            aria-label={t.close}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      <div className="wq-spell-summary">
        {isChecking
          ? t.spellCheckingStatus
          : issues.length === 0
            ? t.spellNoIssues
            : `${issues.length} ${t.spellIssuesCount}`}
      </div>

      <div className="wq-spell-list">
        {issues.map((issue) => (
          <div
            key={`${issue.from}-${issue.word}`}
            className="wq-spell-item"
          >
            <div className="wq-spell-item-head">
              <button
                type="button"
                className="wq-spell-word-btn"
                onClick={() => onJumpToLine(issue.line)}
                title={`L${issue.line}:${issue.col}`}
              >
                <span className="wq-spell-error-word" dir="auto">
                  {issue.word}
                </span>
                <span className="wq-spell-loc">L{issue.line}</span>
              </button>
              <button
                type="button"
                className="wq-vis-mini-btn"
                onClick={() => handleAddToPersonal(issue.word)}
                title={t.spellAddToDictBtn}
              >
                + {t.spellIgnoreBtn}
              </button>
            </div>

            {issue.suggestions.length > 0 && (
              <div className="wq-spell-suggestions">
                {issue.suggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    className="wq-spell-sug-chip"
                    dir="auto"
                    onClick={() => handleApplySuggestion(issue, sug)}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
};
