import { type ClipboardEvent, useMemo, useRef, useState } from "react";
import {
  createDefaultTableSpec,
  deleteTableColumn,
  deleteTableRow,
  importPastedTableData,
  insertTableColumn,
  insertTableRow,
  mergeCellRange,
  normalizeTableSpec,
  type ParsedPasteFormat,
  sanitizeTableLabel,
  type TableColumnAlign,
  type TableSpec,
  type TableStyleMode,
  transpileTableLatex,
  unmergeCellAt,
} from "../../packages/transpilers/index.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import { IconCheck, IconTable } from "../components/UiIcons.tsx";
import {
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";

interface TableEditorPanelProps {
  uiLang?: UiLang;
  onInsertTable: (latexBlock: string, requiredPackages: string[]) => void;
  onClose: () => void;
}

const FORMAT_LABELS: Record<ParsedPasteFormat, string> = {
  "html-table": "Tableau Excel / Word (HTML)",
  tsv: "Tableur Excel / LibreOffice (TSV)",
  "csv-semicolon": "CSV (point-virgule)",
  "csv-comma": "CSV (virgule)",
  lines: "Lignes simples",
};

const PLACEMENT_CHOICES = ["htbp", "h!", "t", "b", "H"];

export function TableEditorPanel({
  uiLang = "fr",
  onInsertTable,
  onClose,
}: TableEditorPanelProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);
  const [spec, setSpec] = useState<TableSpec>(() => createDefaultTableSpec());
  const [anchor, setAnchor] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [focus, setFocus] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [pasteDraft, setPasteDraft] = useState<string>("");
  const [pasteStatus, setPasteStatus] = useState<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const transpiled = useMemo(() => transpileTableLatex(spec), [spec]);

  const minR = Math.min(anchor.row, focus.row, spec.rows.length - 1);
  const maxR = Math.min(
    Math.max(anchor.row, focus.row),
    spec.rows.length - 1,
  );
  const minC = Math.min(anchor.col, focus.col, spec.columns.length - 1);
  const maxC = Math.min(
    Math.max(anchor.col, focus.col),
    spec.columns.length - 1,
  );

  const canMerge = maxR > minR || maxC > minC;
  const activeCell = spec.rows[anchor.row]?.[anchor.col];
  const canUnmerge = Boolean(
    activeCell &&
      ((activeCell.colSpan ?? 1) > 1 ||
        (activeCell.rowSpan ?? 1) > 1 ||
        activeCell.mergedInto),
  );

  const clampSelectionTo = (nextSpec: TableSpec) => {
    const rLimit = Math.max(0, nextSpec.rows.length - 1);
    const cLimit = Math.max(0, nextSpec.columns.length - 1);
    setAnchor((prev) => ({
      row: Math.min(prev.row, rLimit),
      col: Math.min(prev.col, cLimit),
    }));
    setFocus((prev) => ({
      row: Math.min(prev.row, rLimit),
      col: Math.min(prev.col, cLimit),
    }));
  };

  const applyPasteImport = (plainText: string, htmlText = "") => {
    const res = importPastedTableData({
      plainText,
      htmlText,
      baseSpec: {
        style: spec.style,
        wrapInTableEnv: spec.wrapInTableEnv,
        placement: spec.placement,
        caption: spec.caption,
        label: spec.label,
      },
    });
    if (!res) {
      setPasteStatus("Aucune donnée tabulaire détectée dans le presse-papiers.");
      return;
    }
    setSpec(res.spec);
    setAnchor({ row: 0, col: 0 });
    setFocus({ row: 0, col: 0 });
    setPasteDraft("");
    setPasteStatus(
      `Importé : ${FORMAT_LABELS[res.format]} · ${res.rowCount}×${res.colCount} (alignements détectés)`,
    );
  };

  const handleZonePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const htmlText = e.clipboardData.getData("text/html") ?? "";
    const plainText = e.clipboardData.getData("text/plain") ?? "";
    if (htmlText.trim() || plainText.trim()) {
      e.preventDefault();
      applyPasteImport(plainText, htmlText);
    }
  };

  const handleCellPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const htmlText = e.clipboardData.getData("text/html") ?? "";
    const plainText = e.clipboardData.getData("text/plain") ?? "";
    const looksMultiCell =
      /<table\b|<tr\b/i.test(htmlText) ||
      plainText.includes("\t") ||
      plainText.includes("\n") ||
      plainText.includes(";");
    if (looksMultiCell) {
      e.preventDefault();
      applyPasteImport(plainText, htmlText);
    }
  };

  const handleUpdateCellText = (rowIdx: number, colIdx: number, nextText: string) => {
    setSpec((prev) => {
      const nextRows = prev.rows.map((row, r) =>
        r === rowIdx
          ? row.map((cell, c) => (c === colIdx ? { ...cell, text: nextText } : cell))
          : row,
      );
      return normalizeTableSpec({ ...prev, rows: nextRows });
    });
  };

  const handleToggleFormat = (field: "bold" | "italic") => {
    setSpec((prev) => {
      const targetVal = !prev.rows[minR]?.[minC]?.[field];
      const nextRows = prev.rows.map((row, r) =>
        row.map((cell, c) => {
          if (r >= minR && r <= maxR && c >= minC && c <= maxC && !cell.mergedInto) {
            return { ...cell, [field]: targetVal };
          }
          return cell;
        }),
      );
      return normalizeTableSpec({ ...prev, rows: nextRows });
    });
  };

  const handleSetColumnAlign = (colIdx: number, align: TableColumnAlign) => {
    setSpec((prev) => ({
      ...prev,
      columns: prev.columns.map((cur, idx) => (idx === colIdx ? align : cur)),
    }));
  };

  return (
    <ModalDialogShell
      title={t.tableModalTitle}
      icon={<IconTable size={15} />}
      closeLabel={t.close}
      size="xl"
      dir={dir}
      lang={uiLang}
      onClose={onClose}
      headerExtra={
        <>
          <span className="wq-badge wq-badge-info" dir="ltr">
            {transpiled.rowCount}×{transpiled.colCount}
          </span>
          {transpiled.requiredPackages.length > 0 && (
            <span className="wq-badge wq-badge-warn" dir="ltr">
              +{transpiled.requiredPackages.join(", ")}
            </span>
          )}
        </>
      }
      footerStart={
        <span>
          Shift + Clic : sélectionner une plage · Entrée : ligne suivante
        </span>
      }
      footerEnd={
        <>
          <button type="button" className="wq-modal-btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-primary"
            onClick={() =>
              onInsertTable(transpiled.latex, transpiled.requiredPackages)
            }
          >
            <IconCheck size={14} />
            <span>{t.tableInsertBtn}</span>
          </button>
        </>
      }
    >
      {/* Zone de collage rapide Excel / LibreOffice / CSV / Word */}
      <div className="wq-table-paste-box">
        <div className="wq-table-paste-head">
          <span>{t.tablePasteTitle}</span>
          {pasteStatus && (
            <span role="status" className="wq-table-paste-badge">
              {pasteStatus}
            </span>
          )}
        </div>
        <div className="wq-table-paste-row">
          <textarea
            rows={2}
            value={pasteDraft}
            onPaste={handleZonePaste}
            onChange={(e) => setPasteDraft(e.target.value)}
            placeholder="Ctrl+V…"
          />
          <button
            type="button"
            className="wq-modal-btn"
            disabled={!pasteDraft.trim()}
            onClick={() => applyPasteImport(pasteDraft, "")}
          >
            {t.tableImportTextBtn}
          </button>
        </div>
      </div>

      {/* Barre d'outils tableur */}
      <div className="wq-table-toolbar">
        <div className="wq-table-toolgroup">
          <button
            type="button"
            className="wq-modal-btn is-sm"
            onClick={() =>
              setSpec((prev) => insertTableRow(prev, anchor.row + 1))
            }
          >
            {t.tableAddRow}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            disabled={spec.rows.length <= 1}
            onClick={() => {
              const next = deleteTableRow(spec, anchor.row);
              setSpec(next);
              clampSelectionTo(next);
            }}
          >
            {t.tableDelRow}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            onClick={() =>
              setSpec((prev) => insertTableColumn(prev, anchor.col + 1, "l"))
            }
          >
            {t.tableAddCol}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            disabled={spec.columns.length <= 1}
            onClick={() => {
              const next = deleteTableColumn(spec, anchor.col);
              setSpec(next);
              clampSelectionTo(next);
            }}
          >
            {t.tableDelCol}
          </button>
        </div>

        <div className="wq-table-toolgroup">
          <button
            type="button"
            className={`wq-modal-btn is-sm${canMerge ? " is-active" : ""}`}
            disabled={!canMerge}
            onClick={() => {
              const next = mergeCellRange(
                spec,
                minR,
                minC,
                maxR,
                maxC,
              );
              setSpec(next);
              setAnchor({ row: minR, col: minC });
              setFocus({ row: minR, col: minC });
            }}
          >
            {t.tableMerge}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-sm"
            disabled={!canUnmerge}
            onClick={() =>
              setSpec((prev) => unmergeCellAt(prev, anchor.row, anchor.col))
            }
          >
            {t.tableUnmerge}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(activeCell?.bold)}
            className={`wq-modal-btn is-sm is-icon${activeCell?.bold ? " is-active" : ""}`}
            onClick={() => handleToggleFormat("bold")}
            title="Gras (\textbf{...})"
            aria-label="Gras"
          >
            <strong>G</strong>
          </button>
          <button
            type="button"
            aria-pressed={Boolean(activeCell?.italic)}
            className={`wq-modal-btn is-sm is-icon${activeCell?.italic ? " is-active" : ""}`}
            onClick={() => handleToggleFormat("italic")}
            title="Italique (\textit{...})"
            aria-label="Italique"
          >
            <em>I</em>
          </button>
        </div>

        <div className="wq-table-toolgroup">
          <label className="wq-table-inline-select">
            {t.tableHeadersLabel}
            <select
              value={spec.headerRowCount}
              onChange={(e) =>
                setSpec((prev) =>
                  normalizeTableSpec({
                    ...prev,
                    headerRowCount: Number.parseInt(e.target.value, 10) || 0,
                  }),
                )
              }
            >
              <option value={0}>0</option>
              <option value={1}>1 ligne</option>
              {spec.rows.length >= 2 && <option value={2}>2 lignes</option>}
            </select>
          </label>

          <label className="wq-table-inline-select">
            {t.tableStyleLabel}
            <select
              value={spec.style}
              onChange={(e) =>
                setSpec((prev) => ({
                  ...prev,
                  style: e.target.value as TableStyleMode,
                }))
              }
            >
              <option value="booktabs">booktabs (recommandé)</option>
              <option value="plain">Standard (\hline)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="wq-table-hint">
        Astuce : <strong>Shift + Clic</strong> pour sélectionner un rectangle et
        fusionner (horizontal, vertical <code>\multirow</code> ou 2D).
      </div>

      {/* Grille interactive type tableur */}
      <div className="wq-table-grid-wrap">
        <table className="wq-table-grid">
          <thead>
            <tr>
              <th className="wq-table-corner" title="Index ligne">
                #
              </th>
              {spec.columns.map((align, colIdx) => (
                <th key={colIdx} className="wq-table-col-head">
                  <span className="wq-table-col-title">C{colIdx + 1}</span>
                  <div className="wq-table-align-pills">
                    {(
                      [
                        ["l", "G"],
                        ["c", "C"],
                        ["r", "D"],
                      ] as const
                    ).map(([code, lbl]) => (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={align === code}
                        className={`wq-align-pill ${align === code ? "active" : ""}`}
                        onClick={() => handleSetColumnAlign(colIdx, code)}
                        title={
                          code === "l"
                            ? "Aligner à gauche (l)"
                            : code === "c"
                              ? "Centrer (c)"
                              : "Aligner à droite (r)"
                        }
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row, r) => (
              <tr
                key={r}
                className={r < spec.headerRowCount ? "is-header-row" : ""}
              >
                <th className="wq-table-row-head">
                  {r < spec.headerRowCount ? `H${r + 1}` : r + 1}
                </th>
                {row.map((cell, c) => {
                  if (cell.mergedInto) {
                    return null;
                  }
                  const cs = cell.colSpan ?? 1;
                  const rs = cell.rowSpan ?? 1;
                  const isSelected =
                    r <= maxR &&
                    r + rs - 1 >= minR &&
                    c <= maxC &&
                    c + cs - 1 >= minC;
                  const isActiveAnchor =
                    anchor.row === r && anchor.col === c;
                  const resolvedAlign = cell.alignOverride ?? spec.columns[c];
                  const alignClass =
                    resolvedAlign === "r"
                      ? "is-align-right"
                      : resolvedAlign === "c"
                        ? "is-align-center"
                        : "is-align-left";

                  return (
                    <td
                      key={c}
                      colSpan={cs}
                      rowSpan={rs}
                      className={`wq-table-cell ${
                        isSelected ? "is-selected" : ""
                      } ${isActiveAnchor ? "is-anchor" : ""}`}
                      onClick={(e) => {
                        if (e.shiftKey) {
                          setFocus({ row: r, col: c });
                        } else {
                          setAnchor({ row: r, col: c });
                          setFocus({ row: r, col: c });
                        }
                      }}
                    >
                      <input
                        ref={(el) => {
                          const k = `${r}:${c}`;
                          if (el) {
                            inputRefs.current.set(k, el);
                          } else {
                            inputRefs.current.delete(k);
                          }
                        }}
                        type="text"
                        value={cell.text}
                        className={`${cell.bold ? "is-bold " : ""}${
                          cell.italic ? "is-italic " : ""
                        }${alignClass}`}
                        onFocus={(e) => {
                          if (!e.relatedTarget) {
                            return;
                          }
                          setAnchor({ row: r, col: c });
                          setFocus({ row: r, col: c });
                        }}
                        onPaste={handleCellPaste}
                        onChange={(e) =>
                          handleUpdateCellText(r, c, e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && r + 1 < spec.rows.length) {
                            e.preventDefault();
                            const targetRow = r + rs;
                            const nextInput = inputRefs.current.get(
                              `${targetRow}:${c}`,
                            );
                            nextInput?.focus();
                          }
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Métadonnées LaTeX & Aperçu code */}
      <div className="wq-img-grid">
        <label>
          Légende (\caption)
          <input
            type="text"
            value={spec.caption}
            disabled={!spec.wrapInTableEnv}
            onChange={(e) =>
              setSpec((prev) => ({ ...prev, caption: e.target.value }))
            }
          />
        </label>
        <label>
          Étiquette (\label)
          <input
            type="text"
            dir="ltr"
            value={spec.label}
            disabled={!spec.wrapInTableEnv}
            onChange={(e) =>
              setSpec((prev) => ({ ...prev, label: e.target.value }))
            }
            onBlur={(e) =>
              setSpec((prev) => ({
                ...prev,
                label: sanitizeTableLabel(e.target.value),
              }))
            }
          />
        </label>
        <label>
          Placement flottant
          <select
            value={spec.placement}
            disabled={!spec.wrapInTableEnv}
            onChange={(e) =>
              setSpec((prev) => ({ ...prev, placement: e.target.value }))
            }
          >
            {PLACEMENT_CHOICES.map((p) => (
              <option key={p} value={p}>
                [{p}]
              </option>
            ))}
          </select>
        </label>
        <label className="wq-img-checkbox">
          <input
            type="checkbox"
            checked={spec.wrapInTableEnv}
            onChange={(e) =>
              setSpec((prev) => ({
                ...prev,
                wrapInTableEnv: e.target.checked,
              }))
            }
          />
          <span>
            Envelopper dans <code>\begin{"{table}"}</code>
          </span>
        </label>
      </div>

      <div className="wq-img-code-preview">
        <span className="wq-figbar-label">LaTeX :</span>
        <pre dir="ltr">{transpiled.latex}</pre>
      </div>
    </ModalDialogShell>
  );
}
