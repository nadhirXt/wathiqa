import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import {
  buildMatrixLatex,
  detectRequiredMathPackages,
  extractEquationLabel,
  formatLatexEquation,
  isNumberedEquationKind,
  MATH_VISUAL_STRUCTURES,
  parseLatexEquation,
  stripEquationLabelForPreview,
  toggleNumberedEquationKind,
  upsertEquationLabel,
  type MathEquationKind,
  type MathStructureTemplate,
  type MatrixStyle,
} from "../editor/math/mathEquationModel.ts";
import {
  MathLiveField,
  type MathLiveFieldHandle,
} from "../editor/math/MathLiveField.tsx";
import { safeRenderMathIntoElement } from "../editor/visual/safeKatex.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface MathEquationModalProps {
  uiLang: UiLang;
  initialRawLatex?: string;
  initialKind?: MathEquationKind;
  onInsert: (payload: {
    rawLatex: string;
    innerLatex: string;
    kind: MathEquationKind;
    requiredPackages: ("amsmath" | "amssymb")[];
  }) => void;
  onClose: () => void;
}

const KatexMiniGlyph: React.FC<{ latex: string }> = ({ latex }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      safeRenderMathIntoElement(ref.current, latex, false);
    }
  }, [latex]);
  return <span ref={ref} className="wq-eq-glyph" dir="ltr" />;
};

type StructureGroupId = MathStructureTemplate["group"];

export const MathEquationModal: React.FC<MathEquationModalProps> = ({
  uiLang,
  initialRawLatex,
  initialKind = "equation",
  onInsert,
  onClose,
}) => {
  const t = UI_TRANSLATIONS[uiLang];
  const uiDir = getUiDirection(uiLang);

  const parsedInitial = useMemo(
    () =>
      initialRawLatex
        ? parseLatexEquation(initialRawLatex, initialKind)
        : undefined,
    [initialRawLatex, initialKind],
  );

  const [kind, setKind] = useState<MathEquationKind>(
    parsedInitial?.kind ?? initialKind,
  );
  const [innerLatex, setInnerLatex] = useState<string>(
    stripEquationLabelForPreview(parsedInitial?.inner ?? ""),
  );
  const [eqLabel, setEqLabel] = useState<string>(
    extractEquationLabel(parsedInitial?.inner ?? ""),
  );
  const [activeGroup, setActiveGroup] = useState<StructureGroupId>("structures");
  const [searchQuery, setSearchQuery] = useState("");
  const [matrixRows, setMatrixRows] = useState(2);
  const [matrixCols, setMatrixCols] = useState(2);
  const [matrixStyle, setMatrixStyle] = useState<MatrixStyle>("pmatrix");
  const [showRawCode, setShowRawCode] = useState(false);

  const isNumbered = isNumberedEquationKind(kind);

  const mathFieldRef = useRef<MathLiveFieldHandle | null>(null);
  const livePreviewRef = useRef<HTMLDivElement | null>(null);

  const visibleTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return MATH_VISUAL_STRUCTURES.filter((item) =>
        `${item.id} ${item.labelFr} ${item.labelEn} ${item.labelAr} ${item.rawLatexSnippet} ${item.previewLatex}`
          .toLowerCase()
          .includes(q),
      );
    }
    return MATH_VISUAL_STRUCTURES.filter((item) => item.group === activeGroup);
  }, [activeGroup, searchQuery]);

  useEffect(() => {
    if (!livePreviewRef.current) return;
    const stripped = stripEquationLabelForPreview(innerLatex);
    if (!stripped) {
      livePreviewRef.current.innerHTML = "";
      return;
    }
    safeRenderMathIntoElement(livePreviewRef.current, stripped, true);
  }, [innerLatex]);

  const requiredPackages = useMemo(
    () => detectRequiredMathPackages(innerLatex),
    [innerLatex],
  );

  const handleInsertSnippet = (tpl: MathStructureTemplate) => {
    if (mathFieldRef.current) {
      mathFieldRef.current.insert(tpl.mathliveSnippet);
    } else {
      setInnerLatex((prev) => `${prev}${tpl.rawLatexSnippet}`);
    }
  };

  const handleInsertCustomMatrix = () => {
    const snippet = buildMatrixLatex(matrixRows, matrixCols, matrixStyle, {
      forMathLive: true,
    });
    if (mathFieldRef.current) {
      mathFieldRef.current.insert(snippet);
    } else {
      setInnerLatex((prev) =>
        `${prev}${buildMatrixLatex(matrixRows, matrixCols, matrixStyle)}`,
      );
    }
  };

  const handleConfirm = () => {
    const rawFromField = mathFieldRef.current?.getLatex() ?? innerLatex;
    const withLabel = isNumbered
      ? upsertEquationLabel(rawFromField, eqLabel)
      : stripEquationLabelForPreview(rawFromField);
    const rawLatex = formatLatexEquation(kind, withLabel, parsedInitial);
    onInsert({
      rawLatex,
      innerLatex: withLabel,
      kind,
      requiredPackages: detectRequiredMathPackages(rawLatex),
    });
  };

  const getTemplateLabel = (tpl: MathStructureTemplate): string => {
    if (uiLang === "ar") return tpl.labelAr;
    if (uiLang === "en") return tpl.labelEn;
    return tpl.labelFr;
  };

  const groupLabels: Record<StructureGroupId, string> = {
    structures: t.mathEqTabStructures,
    calculus: t.mathEqTabCalculus,
    greek: t.mathEqTabGreek,
    relations: t.mathEqTabRelations,
    arrows: t.mathEqTabArrows,
    accents: t.mathEqTabAccents,
    sets: t.mathEqTabSets,
    functions: t.mathEqTabFunctions,
    matrices: t.mathEqTabMatrices,
  };

  return (
    <ModalDialogShell
      title={t.mathEqModalTitle}
      subtitle={t.mathEqModalSubtitle}
      closeLabel={t.close}
      dir={uiDir}
      lang={uiLang}
      size="lg"
      onClose={onClose}
      footerStart={
        requiredPackages.length > 0 ? (
          <span className="wq-eq-pkg-badge" dir="ltr">
            {t.mathEqAutoPackages}: {requiredPackages.join(", ")}
          </span>
        ) : null
      }
      footerEnd={
        <div className="wq-eq-modal-footer-actions">
          <button type="button" className="wq-btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="wq-btn wq-btn-primary"
            onClick={handleConfirm}
            disabled={!innerLatex.trim()}
          >
            {initialRawLatex ? t.mathEqUpdateBtn : t.mathEqInsertBtn}
          </button>
        </div>
      }
    >
      <div className="wq-eq-builder">
        {/* Ligne 1 : Type d'équation + Clavier virtuel + Toggle LaTeX */}
        <div className="wq-eq-topbar">
          <label className="wq-eq-kind-label">
            <span>{t.mathEqKindLabel}</span>
            <select
              className="wq-select"
              value={kind}
              onChange={(e) => setKind(e.target.value as MathEquationKind)}
            >
              <option value="$">{t.mathEqKindInline}</option>
              <option value="equation">{t.mathEqKindNumbered}</option>
              <option value="equation*">{t.mathEqKindDisplay}</option>
              <option value="align">align (1)</option>
              <option value="align*">{t.mathEqKindAlign}</option>
              <option value="gather">gather (1)</option>
              <option value="\[">{"\\[ ... \\]"}</option>
            </select>
          </label>

          <label className="wq-img-checkbox">
            <input
              type="checkbox"
              checked={isNumbered}
              onChange={(e) =>
                setKind(toggleNumberedEquationKind(kind, e.target.checked))
              }
            />
            <span>{t.mathEqNumberedToggle}</span>
          </label>

          {isNumbered && (
            <label className="wq-eq-kind-label">
              <span>\label</span>
              <input
                type="text"
                className="wq-modal-input wq-eq-label-input"
                dir="ltr"
                value={eqLabel}
                placeholder="eq:einstein"
                onChange={(e) => setEqLabel(e.target.value)}
              />
            </label>
          )}

          <div className="wq-eq-topbar-actions">
            <button
              type="button"
              className="wq-btn wq-btn-sm"
              onClick={() => mathFieldRef.current?.toggleVirtualKeyboard()}
            >
              {t.mathEqVirtualKeyboardBtn}
            </button>
            <button
              type="button"
              className={`wq-btn wq-btn-sm ${showRawCode ? "is-active" : ""}`}
              onClick={() => setShowRawCode((v) => !v)}
            >
              {t.mathEqToggleRawLatex}
            </button>
          </div>
        </div>

        {/* Barre de recherche instantanée + Onglets de structures visuelles */}
        <div className="wq-eq-search-row">
          <input
            type="search"
            className="wq-modal-input wq-eq-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.mathEqSearchPlaceholder}
          />
          {searchQuery && (
            <button
              type="button"
              className="wq-vis-mini-btn"
              onClick={() => setSearchQuery("")}
            >
              ×
            </button>
          )}
        </div>
        <div className="wq-eq-tabs is-nine" role="tablist">
          {(Object.keys(groupLabels) as StructureGroupId[]).map((gid) => (
            <button
              key={gid}
              type="button"
              role="tab"
              aria-selected={activeGroup === gid}
              className={`wq-eq-tab ${activeGroup === gid ? "is-active" : ""}`}
              onClick={() => setActiveGroup(gid)}
            >
              {groupLabels[gid]}
            </button>
          ))}
        </div>

        {/* Ligne 3 : Boutons visuels KaTeX */}
        <div className="wq-eq-palette">
          {visibleTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="wq-eq-tpl-btn"
              title={getTemplateLabel(tpl)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleInsertSnippet(tpl)}
            >
              <KatexMiniGlyph latex={tpl.previewLatex} />
              <span className="wq-eq-tpl-label">{getTemplateLabel(tpl)}</span>
            </button>
          ))}
        </div>

        {/* Générateur de matrice m × n dans l'onglet Matrices */}
        {activeGroup === "matrices" && (
          <div className="wq-eq-matrix-gen">
            <span className="wq-eq-matrix-gen-title">{t.mathEqMatrixBuilder}:</span>
            <label className="wq-eq-matrix-field">
              <span>{t.mathEqMatrixRows}</span>
              <input
                type="number"
                min={1}
                max={8}
                value={matrixRows}
                onChange={(e) => setMatrixRows(Number(e.target.value) || 2)}
                className="wq-input wq-eq-num-input"
              />
            </label>
            {matrixStyle !== "cases" && (
              <label className="wq-eq-matrix-field">
                <span>{t.mathEqMatrixCols}</span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={matrixCols}
                  onChange={(e) => setMatrixCols(Number(e.target.value) || 2)}
                  className="wq-input wq-eq-num-input"
                />
              </label>
            )}
            <select
              className="wq-select"
              value={matrixStyle}
              onChange={(e) => setMatrixStyle(e.target.value as MatrixStyle)}
            >
              <option value="pmatrix">( ... ) pmatrix</option>
              <option value="bmatrix">[ ... ] bmatrix</option>
              <option value="vmatrix">| ... | vmatrix</option>
              <option value="Bmatrix">{"{ ... } Bmatrix"}</option>
              <option value="cases">{"{ cases"}</option>
            </select>
            <button
              type="button"
              className="wq-btn wq-btn-sm wq-btn-primary"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleInsertCustomMatrix}
            >
              {t.mathEqMatrixInsertBtn}
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const sys = "\\begin{cases} #0 = #? \\\\ #? = #? \\end{cases}";
                if (mathFieldRef.current) mathFieldRef.current.insert(sys);
                else setInnerLatex((prev) => `${prev}\\begin{cases} x = 0 \\\\ y = 0 \\end{cases}`);
              }}
            >
              + {t.mathEqSystemBtn}
            </button>
          </div>
        )}

        {/* Champ MathLive WYSIWYG hors ligne */}
        <div className="wq-eq-canvas-wrap">
          <div className="wq-eq-canvas-hint">{t.mathEqCanvasHint}</div>
          <MathLiveField
            ref={mathFieldRef}
            value={innerLatex}
            onChange={setInnerLatex}
            onSubmit={handleConfirm}
            onEscape={onClose}
            autoFocus
            ariaLabel={t.mathEqModalTitle}
          />
          {innerLatex.trim() && (
            <div className="wq-eq-live-preview" dir="ltr">
              <div ref={livePreviewRef} className="wq-vis-katex-box" />
              {isNumbered && <span className="wq-vis-math-eqnum">(1)</span>}
            </div>
          )}
        </div>

        {/* Code LaTeX synchronisé (optionnel / expert) */}
        {showRawCode && (
          <div className="wq-eq-raw-box">
            <label className="wq-eq-raw-label" htmlFor="wq-eq-raw-input">
              LaTeX
            </label>
            <textarea
              id="wq-eq-raw-input"
              dir="ltr"
              rows={2}
              className="wq-vis-code-textarea"
              value={innerLatex}
              onChange={(e) => setInnerLatex(e.target.value)}
              placeholder="\int_{0}^{1} \frac{1}{1+x^2}\,\mathrm{d}x"
            />
          </div>
        )}
      </div>
    </ModalDialogShell>
  );
};
