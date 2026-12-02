import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type TableSpec,
  createDefaultTableSpec,
  deleteTableColumn,
  deleteTableRow,
  escapeTableCellText,
  importPastedTableData,
  insertTableColumn,
  insertTableRow,
  mergeCellRange,
  parseDelimitedTableText,
  parseHtmlTableToMatrix,
  transpileTableLatex,
  unmergeCellAt,
} from "./transpileTable.ts";

const GOLDEN_DIR = resolve(process.cwd(), "packages/transpilers/__golden__");

function makeS08Spec(): TableSpec {
  return {
    columns: ["l", "l", "r", "r", "r"],
    headerRowCount: 2,
    style: "booktabs",
    wrapInTableEnv: true,
    placement: "htbp",
    caption: "Synthèse trimestrielle des engagements.",
    label: "tab:engagements",
    rows: [
      [
        { text: "Segment" },
        { text: "Produit" },
        { text: "Exercice", colSpan: 2, alignOverride: "c" },
        { text: "" },
        { text: "Variation" },
      ],
      [
        { text: "" },
        { text: "" },
        { text: "2025" },
        { text: "2026" },
        { text: "" },
      ],
      [
        { text: "Entreprises" },
        { text: "Investissement" },
        { text: "1 420" },
        { text: "1 580" },
        { text: "+11,3 %" },
      ],
      [
        { text: "Particuliers" },
        { text: "Immobilier" },
        { text: "760" },
        { text: "835" },
        { text: "+9,9 %" },
      ],
    ],
  };
}

function makeMultirow2dSpec(): TableSpec {
  return {
    columns: ["l", "l", "r", "r"],
    headerRowCount: 1,
    style: "booktabs",
    wrapInTableEnv: true,
    placement: "htbp",
    caption: "Détail des flux par pôle.",
    label: "tab:flux",
    rows: [
      [
        { text: "Pôle", bold: true },
        { text: "Ligne", bold: true },
        { text: "Q1", bold: true },
        { text: "Q2", bold: true },
      ],
      [
        { text: "Entreprises", rowSpan: 2 },
        { text: "Investissement" },
        { text: "1 420" },
        { text: "1 580" },
      ],
      [
        { text: "" },
        { text: "Exploitation" },
        { text: "980" },
        { text: "1 045" },
      ],
      [
        { text: "Total", colSpan: 2, bold: true, alignOverride: "l" },
        { text: "" },
        { text: "2 400", bold: true },
        { text: "2 625", bold: true },
      ],
    ],
  };
}

function makePlainMinimalSpec(): TableSpec {
  return {
    columns: ["l", "c", "r"],
    headerRowCount: 1,
    style: "plain",
    wrapInTableEnv: false,
    placement: "htbp",
    caption: "",
    label: "",
    rows: [
      [
        { text: "Indicateur & Clé" },
        { text: "Formule" },
        { text: "Taux %" },
      ],
      [
        { text: "Masse_énergie" },
        { text: "$E = mc^2$" },
        { text: "12,5 %" },
      ],
    ],
  };
}

describe("Transpileur & Parseur de Tableaux booktabs/multirow (T2.5 — S08)", () => {
  it("produit au caractère près les 3 Golden Files officiels et calcule exacts requiredPackages", () => {
    const cases: Array<[string, TableSpec, string[]]> = [
      ["table-booktabs-s08.golden.tex", makeS08Spec(), ["booktabs"]],
      [
        "table-multirow-2d.golden.tex",
        makeMultirow2dSpec(),
        ["booktabs", "multirow"],
      ],
      ["table-plain-minimal.golden.tex", makePlainMinimalSpec(), []],
    ];

    for (const [goldenFile, spec, expectedPkgs] of cases) {
      const expected = readFileSync(resolve(GOLDEN_DIR, goldenFile), "utf8");
      const out = transpileTableLatex(spec);
      assert.equal(out.latex, expected, `Dérive sur ${goldenFile}`);
      assert.deepEqual(out.requiredPackages, expectedPkgs);
    }
  });

  it("échappe les caractères spéciaux LaTeX hors formules $...$ sans double-échappement", () => {
    assert.equal(
      escapeTableCellText("R&D _v2_ 100% #1 Coût 50$"),
      "R\\&D \\_v2\\_ 100\\% \\#1 Coût 50\\$",
    );
    assert.equal(
      escapeTableCellText("Formule $E = mc^2 + x_i$ (taux 12%)"),
      "Formule $E = mc^2 + x_i$ (taux 12\\%)",
    );
  });

  it("gère fusions horizontales, verticales, 2D, chevauchements et insertions/suppressions de lignes et colonnes", () => {
    let spec = createDefaultTableSpec();
    // Fusion horizontale sur l'en-tête (colonnes 2..3)
    spec = mergeCellRange(spec, 0, 2, 0, 3);
    assert.equal(spec.rows[0]![2]!.colSpan, 2);
    assert.deepEqual(spec.rows[0]![3]!.mergedInto, { row: 0, col: 2 });

    // Fusion 2D chevauchant (lignes 1..2, colonnes 0..1)
    spec = mergeCellRange(spec, 1, 0, 2, 1);
    assert.equal(spec.rows[1]![0]!.colSpan, 2);
    assert.equal(spec.rows[1]![0]!.rowSpan, 2);
    const out2d = transpileTableLatex(spec);
    assert.ok(out2d.requiredPackages.includes("multirow"));
    assert.ok(out2d.latex.includes("\\multicolumn{2}{c}{\\multirow{2}{*}{"));
    // La seconde ligne d'une fusion 2D doit émettre `\multicolumn{2}{c}{}` pour aligner les `&`
    assert.ok(out2d.latex.includes("\\multicolumn{2}{c}{} & "));

    // Défusion depuis une cellule esclave
    const unmerged = unmergeCellAt(spec, 2, 1);
    assert.equal(unmerged.rows[1]![0]!.rowSpan, undefined);
    assert.equal(unmerged.rows[2]![1]!.mergedInto, undefined);

    // Insertion & suppression ligne / colonne
    const rowInserted = insertTableRow(spec, 2);
    assert.equal(rowInserted.rows.length, 5);
    assert.equal(rowInserted.rows[1]![0]!.rowSpan, 3);

    const rowDeleted = deleteTableRow(rowInserted, 2);
    assert.equal(rowDeleted.rows.length, 4);

    const colInserted = insertTableColumn(spec, 1, "c");
    assert.equal(colInserted.columns.length, 5);
    const colDeleted = deleteTableColumn(colInserted, 1);
    assert.equal(colDeleted.columns.length, 4);
  });

  it("importe Excel/LibreOffice TSV, CSV (; et , avec guillemets) et HTML Word/Excel neutralisé XSS", () => {
    // 1. TSV Excel avec pourcentages FR -> colonnes numériques alignées à droite
    const tsv =
      "Segment\t2025\t2026\tVariation\n" +
      "Entreprises\t1 420\t1 580\t+11,3 %\n" +
      "Particuliers\t760\t835\t+9,9 %\n";
    const tsvRes = importPastedTableData({ plainText: tsv });
    assert.ok(tsvRes !== null);
    assert.equal(tsvRes.format, "tsv");
    assert.deepEqual(tsvRes.spec.columns, ["l", "r", "r", "r"]);
    assert.equal(tsvRes.rowCount, 3);
    assert.equal(tsvRes.colCount, 4);

    // 2. CSV français point-virgule
    const csvSemi = "Nom;Part (%);Score\nAlpha;40,5;18\nBêta;59,5;22\n";
    const semiRes = importPastedTableData({ plainText: csvSemi });
    assert.ok(semiRes !== null);
    assert.equal(semiRes.format, "csv-semicolon");
    assert.deepEqual(semiRes.spec.columns, ["l", "r", "r"]);

    // 3. CSV standard virgule avec champs entre guillemets
    const csvComma =
      '"Libellé, détaillé",Montant\n"Produit ""Premium""",1250.50\n"Standard",400.00\n';
    const commaParsed = parseDelimitedTableText(csvComma);
    assert.equal(commaParsed.format, "csv-comma");
    assert.equal(commaParsed.rows[0]![0]!.text, "Libellé, détaillé");
    assert.equal(commaParsed.rows[1]![0]!.text, 'Produit "Premium"');

    // 4. HTML table Word / Excel avec <script> piégé et colspan/rowspan
    const dirtyHtml = `
      <script>alert("xss")</script>
      <table>
        <tr><th rowspan="2">Pôle</th><th colspan="2">Exercice</th></tr>
        <tr><th>2025</th><th>2026</th></tr>
        <tr><td>Crédits &amp; Dépôts</td><td>1420</td><td>1580</td></tr>
      </table>
    `;
    const htmlMatrix = parseHtmlTableToMatrix(dirtyHtml);
    assert.ok(htmlMatrix !== null);
    assert.equal(htmlMatrix.length, 3);
    assert.equal(htmlMatrix[0]![0]!.rowSpan, 2);
    assert.equal(htmlMatrix[0]![1]!.colSpan, 2);
    assert.equal(htmlMatrix[2]![0]!.text, "Crédits & Dépôts");

    const htmlImported = importPastedTableData({
      htmlText: dirtyHtml,
      plainText: "fallback",
    });
    assert.ok(htmlImported !== null);
    assert.equal(htmlImported.format, "html-table");
    assert.equal(htmlImported.spec.headerRowCount, 2);
    const compiledFromHtml = transpileTableLatex(htmlImported.spec);
    assert.equal(compiledFromHtml.latex.includes("alert"), false);
    assert.ok(compiledFromHtml.latex.includes("\\cmidrule(lr){2-3}"));
    assert.ok(compiledFromHtml.latex.includes("Crédits \\& Dépôts"));
  });

  it("compile sans erreur les 3 Golden Files et une fusion 2D sur pdflatex (TeX Live)", () => {
    const t1 = transpileTableLatex(makeS08Spec()).latex;
    const t2 = transpileTableLatex(makeMultirow2dSpec()).latex;
    const t3 = transpileTableLatex(makePlainMinimalSpec()).latex;
    const t4 = transpileTableLatex(
      mergeCellRange(createDefaultTableSpec(), 1, 0, 2, 1),
    ).latex;

    const fullDoc = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage{lmodern}",
      "\\usepackage[french, provide=*]{babel}",
      "\\usepackage{booktabs}",
      "\\usepackage{multirow}",
      "\\begin{document}",
      "\\section{Tests Tableaux Wathiqa T2.5}",
      t1,
      t2,
      t3,
      t4,
      "\\end{document}",
      "",
    ].join("\n");

    const workDir = mkdtempSync(join(tmpdir(), "wathiqa-table-test-"));
    try {
      writeFileSync(join(workDir, "main.tex"), fullDoc, "utf8");
      execFileSync(
        "pdflatex",
        ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
        { cwd: workDir, stdio: "pipe", timeout: 30_000 },
      );
      const pdfStat = statSync(join(workDir, "main.pdf"));
      assert.ok(pdfStat.isFile() && pdfStat.size > 1024);
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});
