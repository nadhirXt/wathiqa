export type TableColumnAlign = "l" | "c" | "r";
export type TableStyleMode = "booktabs" | "plain";

export interface TableCellMergeAnchor {
  row: number;
  col: number;
}

export interface TableCellSpec {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  bold?: boolean;
  italic?: boolean;
  alignOverride?: TableColumnAlign;
  mergedInto?: TableCellMergeAnchor;
}

export interface TableSpec {
  columns: TableColumnAlign[];
  rows: TableCellSpec[][];
  headerRowCount: number;
  style: TableStyleMode;
  wrapInTableEnv: boolean;
  placement: string;
  caption: string;
  label: string;
}

export interface TranspiledTable {
  latex: string;
  requiredPackages: string[];
  rowCount: number;
  colCount: number;
}

export type ParsedPasteFormat =
  | "html-table"
  | "tsv"
  | "csv-semicolon"
  | "csv-comma"
  | "lines";

export interface ParsedPasteResult {
  spec: TableSpec;
  format: ParsedPasteFormat;
  rowCount: number;
  colCount: number;
}

const ESCAPE_MAP: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "#": "\\#",
  "$": "\\$",
  "%": "\\%",
  "&": "\\&",
  "_": "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.trunc(val)));
}

function escapeNonMathSegment(segment: string): string {
  return segment.replace(/[\\#$%&_{}~^]/g, (ch) => ESCAPE_MAP[ch] ?? ch);
}

/**
 * Échappe une cellule de tableau LaTeX en une seule passe tout en préservant
 * intactes les formules mathématiques inline `$...$` appariées.
 */
export function escapeTableCellText(raw: string): string {
  const singleLine = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!singleLine) {
    return "";
  }

  const out: string[] = [];
  let i = 0;
  let plainStart = 0;

  while (i < singleLine.length) {
    if (singleLine[i] === "$" && (i === 0 || singleLine[i - 1] !== "\\")) {
      // Ne pas confondre `$$` vide/display : chercher le `$` fermant d'une formule inline
      if (singleLine[i + 1] !== "$") {
        let closeIdx = -1;
        for (let j = i + 1; j < singleLine.length; j++) {
          if (singleLine[j] === "$" && singleLine[j - 1] !== "\\") {
            closeIdx = j;
            break;
          }
        }
        if (closeIdx > i + 1) {
          if (i > plainStart) {
            out.push(escapeNonMathSegment(singleLine.slice(plainStart, i)));
          }
          out.push(singleLine.slice(i, closeIdx + 1));
          i = closeIdx + 1;
          plainStart = i;
          continue;
        }
      }
    }
    i++;
  }

  if (plainStart < singleLine.length) {
    out.push(escapeNonMathSegment(singleLine.slice(plainStart)));
  }

  return out.join("");
}

export function sanitizeTableLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  const cleaned = trimmed.replace(/[^A-Za-z0-9:_-]/g, "-");
  return cleaned.startsWith("tab:") ? cleaned : `tab:${cleaned}`;
}

function normalizePlacement(raw: string): string {
  const filtered = raw.replace(/[^htbp!H]/g, "");
  return filtered || "htbp";
}

export function createEmptyCell(text = ""): TableCellSpec {
  return { text };
}

export function createDefaultTableSpec(): TableSpec {
  return {
    columns: ["l", "l", "r", "r"],
    rows: [
      [
        { text: "Catégorie", bold: true },
        { text: "Indicateur", bold: true },
        { text: "2025", bold: true },
        { text: "2026", bold: true },
      ],
      [
        { text: "Entreprises" },
        { text: "Investissement" },
        { text: "1 420" },
        { text: "1 580" },
      ],
      [
        { text: "Particuliers" },
        { text: "Immobilier" },
        { text: "760" },
        { text: "835" },
      ],
      [
        { text: "Total général", bold: true },
        { text: "Consolidé", bold: true },
        { text: "2 180", bold: true },
        { text: "2 415", bold: true },
      ],
    ],
    headerRowCount: 1,
    style: "booktabs",
    wrapInTableEnv: true,
    placement: "htbp",
    caption: "Synthèse des indicateurs.",
    label: "tab:synthese",
  };
}

/**
 * Normalise la géométrie d'un tableau (`columns`, matrice rectangulaire, spans bornés
 * sans collision et recalcul cohérent de tous les marqueurs `mergedInto`).
 */
export function normalizeTableSpec(spec: TableSpec): TableSpec {
  const colCount = Math.max(1, spec.columns.length);
  const columns: TableColumnAlign[] = Array.from({ length: colCount }, (_, c) => {
    const a = spec.columns[c];
    return a === "c" || a === "r" ? a : "l";
  });

  const rowCount = Math.max(1, spec.rows.length);
  const rows: TableCellSpec[][] = Array.from({ length: rowCount }, (_, r) => {
    const srcRow = spec.rows[r] ?? [];
    return Array.from({ length: colCount }, (_, c) => {
      const src = srcRow[c];
      if (!src) {
        return { text: "" };
      }
      const next: TableCellSpec = { text: src.text ?? "" };
      if (src.colSpan !== undefined && src.colSpan > 1) {
        next.colSpan = src.colSpan;
      }
      if (src.rowSpan !== undefined && src.rowSpan > 1) {
        next.rowSpan = src.rowSpan;
      }
      if (src.bold) {
        next.bold = true;
      }
      if (src.italic) {
        next.italic = true;
      }
      if (src.alignOverride) {
        next.alignOverride = src.alignOverride;
      }
      return next;
    });
  });

  const owner: Array<Array<TableCellMergeAnchor | null>> = Array.from(
    { length: rowCount },
    () => Array<TableCellMergeAnchor | null>(colCount).fill(null),
  );

  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) {
      if (owner[r]![c] !== null) {
        const covered = rows[r]![c]!;
        covered.text = "";
        delete covered.colSpan;
        delete covered.rowSpan;
        delete covered.bold;
        delete covered.italic;
        delete covered.alignOverride;
        covered.mergedInto = { ...owner[r]![c]! };
        continue;
      }

      const cell = rows[r]![c]!;
      let maxCols = clampInt(cell.colSpan ?? 1, 1, colCount - c);
      let maxRows = clampInt(cell.rowSpan ?? 1, 1, rowCount - r);

      // Éviter qu'une fusion n'empiète sur un bloc déjà occupé
      outer: for (let rr = r; rr < r + maxRows; rr++) {
        for (let cc = c; cc < c + maxCols; cc++) {
          if ((rr !== r || cc !== c) && owner[rr]![cc] !== null) {
            if (rr === r) {
              maxCols = Math.max(1, cc - c);
            } else {
              maxRows = Math.max(1, rr - r);
              break outer;
            }
          }
        }
      }

      if (maxCols > 1) {
        cell.colSpan = maxCols;
      } else {
        delete cell.colSpan;
      }
      if (maxRows > 1) {
        cell.rowSpan = maxRows;
      } else {
        delete cell.rowSpan;
      }
      delete cell.mergedInto;

      for (let rr = r; rr < r + maxRows; rr++) {
        for (let cc = c; cc < c + maxCols; cc++) {
          owner[rr]![cc] = { row: r, col: c };
        }
      }
    }
  }

  return {
    columns,
    rows,
    headerRowCount: clampInt(spec.headerRowCount, 0, rowCount),
    style: spec.style === "plain" ? "plain" : "booktabs",
    wrapInTableEnv: Boolean(spec.wrapInTableEnv),
    placement: normalizePlacement(spec.placement),
    caption: spec.caption,
    label: sanitizeTableLabel(spec.label),
  };
}

function resolveAnchorCoords(
  rows: TableCellSpec[][],
  row: number,
  col: number,
): TableCellMergeAnchor {
  const cell = rows[row]?.[col];
  if (cell?.mergedInto) {
    return cell.mergedInto;
  }
  return { row, col };
}

function clearMergeAtAnchor(
  rows: TableCellSpec[][],
  anchorRow: number,
  anchorCol: number,
): void {
  const anchor = rows[anchorRow]?.[anchorCol];
  if (!anchor) {
    return;
  }
  const cs = anchor.colSpan ?? 1;
  const rs = anchor.rowSpan ?? 1;
  delete anchor.colSpan;
  delete anchor.rowSpan;
  for (let r = anchorRow; r < Math.min(rows.length, anchorRow + rs); r++) {
    for (
      let c = anchorCol;
      c < Math.min((rows[r]?.length ?? 0), anchorCol + cs);
      c++
    ) {
      if (r !== anchorRow || c !== anchorCol) {
        const covered = rows[r]?.[c];
        if (covered) {
          delete covered.mergedInto;
        }
      }
    }
  }
}

export function unmergeCellAt(
  spec: TableSpec,
  row: number,
  col: number,
): TableSpec {
  const norm = normalizeTableSpec(spec);
  if (
    row < 0 ||
    row >= norm.rows.length ||
    col < 0 ||
    col >= norm.columns.length
  ) {
    return norm;
  }
  const anchor = resolveAnchorCoords(norm.rows, row, col);
  clearMergeAtAnchor(norm.rows, anchor.row, anchor.col);
  return normalizeTableSpec(norm);
}

/**
 * Fusionne le rectangle `[r1..r2] × [c1..c2]` en concaténant les textes non vides
 * et en défusionnant proprement toute fusion partiellement chevauchée.
 */
export function mergeCellRange(
  spec: TableSpec,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): TableSpec {
  const norm = normalizeTableSpec(spec);
  const rowCount = norm.rows.length;
  const colCount = norm.columns.length;
  const minR = clampInt(Math.min(r1, r2), 0, rowCount - 1);
  const maxR = clampInt(Math.max(r1, r2), 0, rowCount - 1);
  const minC = clampInt(Math.min(c1, c2), 0, colCount - 1);
  const maxC = clampInt(Math.max(c1, c2), 0, colCount - 1);

  if (minR === maxR && minC === maxC) {
    return norm;
  }

  // Libérer d'abord toute fusion existante qui intersecte la zone cible
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const a = resolveAnchorCoords(norm.rows, r, c);
      clearMergeAtAnchor(norm.rows, a.row, a.col);
    }
  }

  const collectedTexts: string[] = [];
  const baseAnchor = norm.rows[minR]![minC]!;
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const txt = (norm.rows[r]![c]!.text ?? "").trim();
      if (txt) {
        collectedTexts.push(txt);
      }
      if (r !== minR || c !== minC) {
        norm.rows[r]![c] = { text: "" };
      }
    }
  }

  const colSpan = maxC - minC + 1;
  const rowSpan = maxR - minR + 1;
  const nextAnchor: TableCellSpec = {
    text: collectedTexts.join(" "),
    ...(colSpan > 1 ? { colSpan } : {}),
    ...(rowSpan > 1 ? { rowSpan } : {}),
    ...(baseAnchor.bold ? { bold: true } : {}),
    ...(baseAnchor.italic ? { italic: true } : {}),
    ...(colSpan > 1 && minR < norm.headerRowCount
      ? { alignOverride: "c" }
      : baseAnchor.alignOverride
        ? { alignOverride: baseAnchor.alignOverride }
        : {}),
  };

  norm.rows[minR]![minC] = nextAnchor;
  return normalizeTableSpec(norm);
}

export function insertTableRow(spec: TableSpec, atIndex: number): TableSpec {
  const norm = normalizeTableSpec(spec);
  const idx = clampInt(atIndex, 0, norm.rows.length);
  // Si on insère au milieu d'un rowSpan vertical, étendre proprement le rowSpan
  if (idx > 0 && idx < norm.rows.length) {
    for (let c = 0; c < norm.columns.length; c++) {
      const cell = norm.rows[idx]![c]!;
      if (cell.mergedInto && cell.mergedInto.row < idx && cell.mergedInto.col === c) {
        const anchor = norm.rows[cell.mergedInto.row]![c]!;
        anchor.rowSpan = (anchor.rowSpan ?? 1) + 1;
      }
    }
  }
  const emptyRow = Array.from({ length: norm.columns.length }, () => createEmptyCell());
  const nextRows = [
    ...norm.rows.slice(0, idx),
    emptyRow,
    ...norm.rows.slice(idx),
  ];
  return normalizeTableSpec({
    ...norm,
    rows: nextRows,
    headerRowCount:
      idx < norm.headerRowCount ? norm.headerRowCount + 1 : norm.headerRowCount,
  });
}

export function deleteTableRow(spec: TableSpec, rowIndex: number): TableSpec {
  const norm = normalizeTableSpec(spec);
  if (norm.rows.length <= 1 || rowIndex < 0 || rowIndex >= norm.rows.length) {
    return norm;
  }
  // Défusionner les rowSpans ancrés ou passant par `rowIndex`
  for (let c = 0; c < norm.columns.length; c++) {
    const a = resolveAnchorCoords(norm.rows, rowIndex, c);
    const anchorCell = norm.rows[a.row]?.[a.col];
    if (anchorCell && (anchorCell.rowSpan ?? 1) > 1) {
      clearMergeAtAnchor(norm.rows, a.row, a.col);
    }
  }
  const nextRows = norm.rows.filter((_, idx) => idx !== rowIndex);
  return normalizeTableSpec({
    ...norm,
    rows: nextRows,
    headerRowCount:
      rowIndex < norm.headerRowCount
        ? Math.max(0, norm.headerRowCount - 1)
        : Math.min(norm.headerRowCount, nextRows.length),
  });
}

export function insertTableColumn(
  spec: TableSpec,
  atIndex: number,
  align: TableColumnAlign = "l",
): TableSpec {
  const norm = normalizeTableSpec(spec);
  const idx = clampInt(atIndex, 0, norm.columns.length);
  if (idx > 0 && idx < norm.columns.length) {
    for (let r = 0; r < norm.rows.length; r++) {
      const cell = norm.rows[r]![idx]!;
      if (cell.mergedInto && cell.mergedInto.col < idx && cell.mergedInto.row === r) {
        const anchor = norm.rows[r]![cell.mergedInto.col]!;
        anchor.colSpan = (anchor.colSpan ?? 1) + 1;
      }
    }
  }
  const nextCols = [
    ...norm.columns.slice(0, idx),
    align,
    ...norm.columns.slice(idx),
  ];
  const nextRows = norm.rows.map((row) => [
    ...row.slice(0, idx),
    createEmptyCell(),
    ...row.slice(idx),
  ]);
  return normalizeTableSpec({
    ...norm,
    columns: nextCols,
    rows: nextRows,
  });
}

export function deleteTableColumn(spec: TableSpec, colIndex: number): TableSpec {
  const norm = normalizeTableSpec(spec);
  if (
    norm.columns.length <= 1 ||
    colIndex < 0 ||
    colIndex >= norm.columns.length
  ) {
    return norm;
  }
  for (let r = 0; r < norm.rows.length; r++) {
    const a = resolveAnchorCoords(norm.rows, r, colIndex);
    const anchorCell = norm.rows[a.row]?.[a.col];
    if (anchorCell && (anchorCell.colSpan ?? 1) > 1) {
      clearMergeAtAnchor(norm.rows, a.row, a.col);
    }
  }
  const nextCols = norm.columns.filter((_, idx) => idx !== colIndex);
  const nextRows = norm.rows.map((row) => row.filter((_, idx) => idx !== colIndex));
  return normalizeTableSpec({
    ...norm,
    columns: nextCols,
    rows: nextRows,
  });
}

/**
 * Transpileur pur et déterministe `TableSpec` -> LaTeX idiomatique
 * (`tabular` + `booktabs` + `multirow` + `\multicolumn`, zéro filet vertical en mode `booktabs`).
 */
export function transpileTableLatex(rawSpec: TableSpec): TranspiledTable {
  const spec = normalizeTableSpec(rawSpec);
  const rowCount = spec.rows.length;
  const colCount = spec.columns.length;
  const isBooktabs = spec.style === "booktabs";
  const indent = spec.wrapInTableEnv ? "  " : "";
  const cellIndent = `${indent}  `;

  let usesMultirow = false;
  for (const row of spec.rows) {
    for (const cell of row) {
      if ((cell.rowSpan ?? 1) > 1) {
        usesMultirow = true;
      }
    }
  }

  const lines: string[] = [];

  if (spec.wrapInTableEnv) {
    lines.push(`\\begin{table}[${spec.placement}]`);
    lines.push(`${indent}\\centering`);
    const cleanCaption = escapeTableCellText(spec.caption);
    if (cleanCaption) {
      lines.push(`${indent}\\caption{${cleanCaption}}`);
    }
    if (spec.label) {
      lines.push(`${indent}\\label{${spec.label}}`);
    }
  }

  const colSpecStr = isBooktabs
    ? spec.columns.join("")
    : `|${spec.columns.join("|")}|`;
  lines.push(`${indent}\\begin{tabular}{${colSpecStr}}`);
  lines.push(`${cellIndent}${isBooktabs ? "\\toprule" : "\\hline"}`);

  for (let r = 0; r < rowCount; r++) {
    const row = spec.rows[r]!;
    const renderedCells: string[] = [];
    const cmidrules: Array<{ startCol1: number; endCol1: number }> = [];

    let c = 0;
    while (c < colCount) {
      const cell = row[c]!;

      if (cell.mergedInto) {
        const anchor = spec.rows[cell.mergedInto.row]?.[cell.mergedInto.col];
        const anchorCs = anchor?.colSpan ?? 1;
        if (anchorCs > 1 && cell.mergedInto.col === c) {
          const spanAlign = anchor?.alignOverride ?? "c";
          renderedCells.push(`\\multicolumn{${anchorCs}}{${spanAlign}}{}`);
          c += anchorCs;
        } else {
          renderedCells.push("");
          c += 1;
        }
        continue;
      }

      const cs = cell.colSpan ?? 1;
      const rs = cell.rowSpan ?? 1;
      let content = escapeTableCellText(cell.text);
      if (content) {
        if (cell.italic) {
          content = `\\textit{${content}}`;
        }
        if (cell.bold) {
          content = `\\textbf{${content}}`;
        }
      }

      if (rs > 1) {
        content = `\\multirow{${rs}}{*}{${content}}`;
      }

      const colAlign = spec.columns[c] ?? "l";
      const targetAlign = cell.alignOverride ?? (cs > 1 ? "c" : colAlign);
      const needsMulticolumn =
        cs > 1 || (cell.alignOverride !== undefined && cell.alignOverride !== colAlign);

      if (needsMulticolumn) {
        renderedCells.push(`\\multicolumn{${cs}}{${targetAlign}}{${content}}`);
        if (isBooktabs && cs > 1 && r < spec.headerRowCount - 1) {
          cmidrules.push({ startCol1: c + 1, endCol1: c + cs });
        }
      } else {
        renderedCells.push(content);
      }

      c += cs;
    }

    lines.push(`${cellIndent}${renderedCells.join(" & ")} \\\\`);

    for (const cm of cmidrules) {
      lines.push(`${cellIndent}\\cmidrule(lr){${cm.startCol1}-${cm.endCol1}}`);
    }

    if (
      spec.headerRowCount > 0 &&
      r === spec.headerRowCount - 1 &&
      r < rowCount - 1
    ) {
      lines.push(`${cellIndent}${isBooktabs ? "\\midrule" : "\\hline"}`);
    }
  }

  lines.push(`${cellIndent}${isBooktabs ? "\\bottomrule" : "\\hline"}`);
  lines.push(`${indent}\\end{tabular}`);
  if (spec.wrapInTableEnv) {
    lines.push("\\end{table}");
  }

  const requiredPackages: string[] = [];
  if (isBooktabs) {
    requiredPackages.push("booktabs");
  }
  if (usesMultirow) {
    requiredPackages.push("multirow");
  }
  if (spec.wrapInTableEnv && spec.placement.includes("H")) {
    requiredPackages.push("float");
  }

  return {
    latex: `${lines.join("\n")}\n`,
    requiredPackages,
    rowCount,
    colCount,
  };
}

function isNumericCellText(raw: string): boolean {
  const t = raw.trim();
  if (!t) {
    return false;
  }
  // Formats scientifiques / financiers FR & EN : `1 420`, `+11,3 %`, `-0.05`, `$12.40`, `40 %`, `12,5 M€`
  const cleaned = t
    .replace(/[\s\u00A0\u202F]/g, "")
    .replace(/^[+-]/, "")
    .replace(/[%€$£¥]+$/g, "")
    .replace(/^[€$£¥]+/g, "");
  return /^[0-9]+([.,][0-9]+)?([eE][+-]?[0-9]+)?$/.test(cleaned);
}

/**
 * Déduit l'alignement LaTeX optimal (`r` pour colonnes numériques >= 70 %, sinon `l`).
 */
export function inferColumnAlignments(
  rows: readonly (readonly TableCellSpec[])[],
  headerRowCount: number,
): TableColumnAlign[] {
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const dataStart = rows.length > headerRowCount ? headerRowCount : 0;

  return Array.from({ length: colCount }, (_, c) => {
    let nonEmpty = 0;
    let numeric = 0;
    for (let r = dataStart; r < rows.length; r++) {
      const cell = rows[r]?.[c];
      if (!cell || cell.mergedInto || (cell.colSpan ?? 1) > 1) {
        continue;
      }
      const txt = cell.text.trim();
      if (!txt) {
        continue;
      }
      nonEmpty++;
      if (isNumericCellText(txt)) {
        numeric++;
      }
    }
    return nonEmpty > 0 && numeric / nonEmpty >= 0.7 ? "r" : "l";
  });
}

function parseCsvRecords(input: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      records.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    records.push(row);
  }

  // Retirer uniquement les lignes finales totalement vides
  while (
    records.length > 0 &&
    records[records.length - 1]!.every((cell) => cell === "")
  ) {
    records.pop();
  }

  return records;
}

function countUnquotedChars(line: string, target: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && ch === target) {
      count++;
    }
  }
  return count;
}

export function detectPlainTableFormat(
  rawText: string,
): { format: ParsedPasteFormat; delimiter: string | null } {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .slice(0, 8);
  if (lines.length === 0) {
    return { format: "lines", delimiter: null };
  }

  const tabSum = lines.reduce((acc, l) => acc + countUnquotedChars(l, "\t"), 0);
  if (tabSum > 0) {
    return { format: "tsv", delimiter: "\t" };
  }
  const semiSum = lines.reduce((acc, l) => acc + countUnquotedChars(l, ";"), 0);
  const commaSum = lines.reduce((acc, l) => acc + countUnquotedChars(l, ","), 0);

  if (semiSum > 0 && semiSum >= commaSum) {
    return { format: "csv-semicolon", delimiter: ";" };
  }
  if (commaSum > 0) {
    return { format: "csv-comma", delimiter: "," };
  }
  return { format: "lines", delimiter: null };
}

/**
 * Parse du texte tabulaire issu d'Excel/LibreOffice (`\t`), CSV (`;` ou `,`) ou lignes simples.
 */
export function parseDelimitedTableText(rawText: string): {
  rows: TableCellSpec[][];
  format: ParsedPasteFormat;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { rows: [], format: "lines" };
  }
  const { format, delimiter } = detectPlainTableFormat(rawText);
  if (!delimiter) {
    const rawLines = rawText
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    return {
      rows: rawLines.map((l) => [{ text: l }]),
      format: "lines",
    };
  }

  const records = parseCsvRecords(rawText, delimiter);
  const maxCols = Math.max(1, ...records.map((r) => r.length));
  const rows: TableCellSpec[][] = records.map((rec) =>
    Array.from({ length: maxCols }, (_, c) => ({ text: rec[c] ?? "" })),
  );
  return { rows, format };
}

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  agrave: "à",
  ccedil: "ç",
  euro: "€",
};

function decodeHtmlEntities(raw: string): string {
  return raw.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);/g,
    (full, body: string) => {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        const cp = Number.parseInt(body.slice(2), 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : full;
      }
      if (body.startsWith("#")) {
        const cp = Number.parseInt(body.slice(1), 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : full;
      }
      return HTML_ENTITIES[body] ?? full;
    },
  );
}

function readIntAttr(attrs: string, attrName: string): number {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"(\\d+)"|'(\\d+)'|(\\d+))`, "i");
  const m = re.exec(attrs);
  const valStr = m?.[1] ?? m?.[2] ?? m?.[3];
  if (!valStr) {
    return 1;
  }
  return clampInt(Number.parseInt(valStr, 10), 1, 20);
}

/**
 * Parseur pur (zéro `DOMParser`, zéro `innerHTML`) de tableaux HTML collés depuis
 * Excel, LibreOffice Calc ou Microsoft Word, préservant `colspan`, `rowspan` et `<th>`.
 */
export function parseHtmlTableToMatrix(html: string): TableCellSpec[][] | null {
  if (!html || (!/<table\b/i.test(html) && !/<tr\b/i.test(html))) {
    return null;
  }

  // Défense en profondeur AppSec : supprimer tout bloc script/style avant extraction
  const sanitizedHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");

  const tableMatch = /<table\b[^>]*>([\s\S]*?)<\/table>/i.exec(sanitizedHtml);
  const tableBody = tableMatch?.[1] ?? sanitizedHtml;

  const rowMatches: string[] = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trExec: RegExpExecArray | null;
  while ((trExec = trRe.exec(tableBody)) !== null) {
    if (trExec[1] !== undefined) {
      rowMatches.push(trExec[1]);
    }
  }
  if (rowMatches.length === 0) {
    return null;
  }

  const grid: Array<Array<TableCellSpec | undefined>> = [];

  for (let r = 0; r < rowMatches.length; r++) {
    if (!grid[r]) {
      grid[r] = [];
    }
    const rowHtml = rowMatches[r]!;
    const cellRe = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cellExec: RegExpExecArray | null;
    let colCursor = 0;

    while ((cellExec = cellRe.exec(rowHtml)) !== null) {
      while (grid[r]![colCursor] !== undefined) {
        colCursor++;
      }
      const tag = (cellExec[1] ?? "td").toLowerCase();
      const attrs = cellExec[2] ?? "";
      const inner = cellExec[3] ?? "";

      const colSpan = readIntAttr(attrs, "colspan");
      const rowSpan = readIntAttr(attrs, "rowspan");

      const stripped = inner
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<\/(?:p|div|li)>/gi, " ")
        .replace(/<[^>]+>/g, "");
      const text = decodeHtmlEntities(stripped)
        .replace(/[\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const cell: TableCellSpec = {
        text,
        ...(colSpan > 1 ? { colSpan } : {}),
        ...(rowSpan > 1 ? { rowSpan } : {}),
        ...(tag === "th" ? { bold: true } : {}),
      };

      for (let dr = 0; dr < rowSpan; dr++) {
        const targetRow = r + dr;
        if (!grid[targetRow]) {
          grid[targetRow] = [];
        }
        for (let dc = 0; dc < colSpan; dc++) {
          const targetCol = colCursor + dc;
          if (dr === 0 && dc === 0) {
            grid[targetRow]![targetCol] = cell;
          } else {
            grid[targetRow]![targetCol] = {
              text: "",
              mergedInto: { row: r, col: colCursor },
            };
          }
        }
      }

      colCursor += colSpan;
    }
  }

  const maxCols = Math.max(0, ...grid.map((row) => row.length));
  if (maxCols === 0) {
    return null;
  }

  return grid.map((row) =>
    Array.from({ length: maxCols }, (_, c) => row[c] ?? { text: "" }),
  );
}

/**
 * Point d'entrée unique de collage Excel / LibreOffice / CSV / Word.
 */
export function importPastedTableData(params: {
  plainText?: string;
  htmlText?: string;
  baseSpec?: Partial<TableSpec>;
}): ParsedPasteResult | null {
  let rows: TableCellSpec[][] | null = null;
  let format: ParsedPasteFormat = "tsv";

  if (params.htmlText) {
    const htmlRows = parseHtmlTableToMatrix(params.htmlText);
    if (htmlRows && htmlRows.length > 0 && (htmlRows[0]?.length ?? 0) > 0) {
      rows = htmlRows;
      format = "html-table";
    }
  }

  if (!rows && params.plainText) {
    const parsed = parseDelimitedTableText(params.plainText);
    if (parsed.rows.length > 0 && (parsed.rows[0]?.length ?? 0) > 0) {
      rows = parsed.rows;
      format = parsed.format;
    }
  }

  if (!rows) {
    return null;
  }

  const defaults = createDefaultTableSpec();
  const base = params.baseSpec ?? {};
  let inferredHeaderRows = rows.length > 1 ? 1 : 0;
  if (format === "html-table" && rows.length > 1) {
    let leadingThRows = 0;
    while (
      leadingThRows < rows.length - 1 &&
      rows[leadingThRows]!.some((cell) => Boolean(cell.bold))
    ) {
      leadingThRows++;
    }
    if (leadingThRows > 0) {
      inferredHeaderRows = leadingThRows;
    }
  }
  const headerRowCount =
    base.headerRowCount !== undefined
      ? clampInt(base.headerRowCount, 0, rows.length)
      : inferredHeaderRows;

  // Mettre en gras la première ligne d'en-tête importée si aucune mise en forme HTML `<th>` n'était présente
  if (headerRowCount === 1 && format !== "html-table") {
    for (const cell of rows[0]!) {
      if (cell.text.trim()) {
        cell.bold = true;
      }
    }
  }

  const columns = inferColumnAlignments(rows, headerRowCount);
  const spec = normalizeTableSpec({
    columns,
    rows,
    headerRowCount,
    style: base.style ?? defaults.style,
    wrapInTableEnv: base.wrapInTableEnv ?? defaults.wrapInTableEnv,
    placement: base.placement ?? defaults.placement,
    caption: base.caption ?? defaults.caption,
    label: base.label ?? defaults.label,
  });

  return {
    spec,
    format,
    rowCount: spec.rows.length,
    colCount: spec.columns.length,
  };
}
