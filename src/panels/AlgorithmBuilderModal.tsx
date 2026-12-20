import type React from "react";
import { useMemo, useRef, useState } from "react";
import {
  ALGORITHM_TEMPLATES,
  transpileAlgorithmLatex,
  type AlgorithmRenderMode,
} from "../../packages/transpilers/index.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import { IconCheck, IconCode } from "../components/UiIcons.tsx";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface AlgorithmBuilderModalProps {
  uiLang: UiLang;
  onInsert: (payload: { latexBlock: string; requiredPackages: string[] }) => void;
  onClose: () => void;
}

const LANGUAGES = ["Python", "TypeScript", "JavaScript", "C++", "Java", "Rust", "SQL", "Bash"];

export const AlgorithmBuilderModal: React.FC<AlgorithmBuilderModalProps> = ({
  uiLang,
  onInsert,
  onClose,
}) => {
  const t = UI_TRANSLATIONS[uiLang];
  const initialTpl = ALGORITHM_TEMPLATES[0]!;
  const [mode, setMode] = useState<AlgorithmRenderMode>("standalone");
  const [title, setTitle] = useState(initialTpl.titleFr);
  const [label, setLabel] = useState("alg:exemple");
  const [inputs, setInputs] = useState(initialTpl.inputs);
  const [outputs, setOutputs] = useState(initialTpl.outputs);
  const [language, setLanguage] = useState(initialTpl.language);
  const [body, setBody] = useState(initialTpl.pseudoBody);
  const [numberedLines, setNumberedLines] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const transpiled = useMemo(
    () =>
      transpileAlgorithmLatex({
        mode,
        title,
        label,
        inputs,
        outputs,
        body,
        language,
        numberedLines,
      }),
    [mode, title, label, inputs, outputs, body, language, numberedLines],
  );

  const applyTemplate = (tplId: string) => {
    const tpl = ALGORITHM_TEMPLATES.find((item) => item.id === tplId);
    if (!tpl) return;
    setTitle(tpl.titleFr);
    setInputs(tpl.inputs);
    setOutputs(tpl.outputs);
    setLanguage(tpl.language);
    setBody(mode === "code" ? tpl.codeBody : tpl.pseudoBody);
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${prev ? "\n" : ""}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? start;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const handleModeChange = (nextMode: AlgorithmRenderMode) => {
    const prevWasCode = mode === "code";
    const nextIsCode = nextMode === "code";
    setMode(nextMode);
    if (prevWasCode !== nextIsCode) {
      const match = ALGORITHM_TEMPLATES.find((item) => item.titleFr === title);
      if (match) {
        setBody(nextIsCode ? match.codeBody : match.pseudoBody);
      }
    }
  };

  const previewLines = body.replace(/\r\n/g, "\n").split("\n");

  return (
    <ModalDialogShell
      title={t.algoModalTitle}
      subtitle={t.algoModalSubtitle}
      icon={<IconCode size={16} />}
      size="lg"
      closeLabel={t.close}
      dir={getUiDirection(uiLang)}
      lang={uiLang}
      onClose={onClose}
      footerStart={
        <button
          type="button"
          className="wq-modal-btn"
          onClick={() => setShowRaw((v) => !v)}
        >
          {showRaw ? t.algoHideLatexBtn : t.algoShowLatexBtn}
        </button>
      }
      footerEnd={
        <>
          <button type="button" className="wq-modal-btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-primary"
            onClick={() => {
              onInsert({
                latexBlock: transpiled.latex,
                requiredPackages: transpiled.requiredPackages,
              });
              onClose();
            }}
          >
            <IconCheck size={14} />
            <span>{t.algoInsertBtn}</span>
          </button>
        </>
      }
    >
      <div className="wq-algo-modal-body">
        {/* Sélecteur de mode */}
        <div className="wq-algo-mode-tabs" role="tablist">
          {(
            [
              ["standalone", t.algoModeStandalone],
              ["algorithm2e", t.algoModeAlg2e],
              ["code", t.algoModeCode],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`wq-modal-btn ${mode === id ? "is-primary" : ""}`}
              onClick={() => handleModeChange(id)}
            >
              {lbl}
            </button>
          ))}
        </div>

        {/* Modèles prêts */}
        <div className="wq-algo-templates-row">
          <span className="wq-algo-label-inline">{t.algoTemplatesLabel}</span>
          {ALGORITHM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => applyTemplate(tpl.id)}
            >
              {uiLang === "ar" ? tpl.labelAr : uiLang === "en" ? tpl.labelEn : tpl.labelFr}
            </button>
          ))}
        </div>

        {/* Métadonnées */}
        <div className="wq-algo-fields-grid">
          <label className="wq-algo-field">
            <span>{t.algoTitleLabel}</span>
            <input
              type="text"
              className="wq-modal-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="wq-algo-field">
            <span>{t.algoLabelField}</span>
            <input
              type="text"
              className="wq-modal-input"
              dir="ltr"
              value={label}
              placeholder="alg:tri"
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          {mode !== "code" ? (
            <>
              <label className="wq-algo-field">
                <span>{t.algoInputsLabel}</span>
                <input
                  type="text"
                  className="wq-modal-input"
                  value={inputs}
                  onChange={(e) => setInputs(e.target.value)}
                />
              </label>
              <label className="wq-algo-field">
                <span>{t.algoOutputsLabel}</span>
                <input
                  type="text"
                  className="wq-modal-input"
                  value={outputs}
                  onChange={(e) => setOutputs(e.target.value)}
                />
              </label>
            </>
          ) : (
            <label className="wq-algo-field">
              <span>{t.algoLanguageLabel}</span>
              <select
                className="wq-modal-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="wq-img-checkbox">
          <input
            type="checkbox"
            checked={numberedLines}
            onChange={(e) => setNumberedLines(e.target.checked)}
          />
          <span>{t.algoNumberLinesLabel}</span>
        </label>

        {/* Barre mots-clés rapides */}
        {mode !== "code" && (
          <div className="wq-algo-keywords-bar">
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertSnippet("Si condition Alors\n  \nSinon\n  \nFin Si\n")}>
              Si / Sinon
            </button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertSnippet("Pour i <- 1 à n Faire\n  \nFin Pour\n")}>
              Pour
            </button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertSnippet("Tant que condition Faire\n  \nFin Tant que\n")}>
              Tant que
            </button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertSnippet("Retourner résultat")}>
              Retourner
            </button>
            <button type="button" className="wq-vis-mini-btn" onClick={() => insertSnippet(" <- ")}>
              ←
            </button>
          </div>
        )}

        {/* Zone d'édition + Aperçu */}
        <div className="wq-algo-split">
          <textarea
            ref={textareaRef}
            className="wq-modal-input wq-algo-textarea"
            dir="ltr"
            rows={10}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            spellCheck={false}
          />
          <div className="wq-algo-preview-card" dir="ltr">
            <div className="wq-algo-preview-title">
              {mode === "code" ? `${language} — ${title}` : `Algorithme : ${title}`}
            </div>
            {mode !== "code" && (inputs || outputs) && (
              <div className="wq-algo-preview-io">
                {inputs && <div><strong>Entrées :</strong> {inputs}</div>}
                {outputs && <div><strong>Sorties :</strong> {outputs}</div>}
              </div>
            )}
            <pre className="wq-algo-preview-body">
              {previewLines.map((line, i) => (
                <div key={i} className="wq-algo-preview-line">
                  {numberedLines && <span className="wq-algo-ln">{i + 1}</span>}
                  <span>{line || " "}</span>
                </div>
              ))}
            </pre>
          </div>
        </div>

        {showRaw && (
          <pre className="wq-algo-raw-out" dir="ltr">
            {transpiled.latex}
          </pre>
        )}
      </div>
    </ModalDialogShell>
  );
};
