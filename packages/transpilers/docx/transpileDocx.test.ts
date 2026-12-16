import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { deflateRawSync } from "node:zlib";
import { importDocxToLatex } from "./transpileDocx.ts";

// PNG 1x1 valide (bleu académique)
const SAMPLE_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Construit une archive ZIP `.docx` standard (STORE ou DEFLATE) pour les tests.
 */
function buildZipArchive(
  files: Record<string, string | Uint8Array>,
  useDeflate = true,
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  let count = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const raw = typeof content === "string" ? encoder.encode(content) : content;
    const method = useDeflate ? 8 : 0;
    const comp = useDeflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const crc = crc32(raw);

    const local = new Uint8Array(30 + nameBytes.length + comp.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, comp.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(comp, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
    count++;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function compileDocxResult(
  engine: "pdflatex" | "lualatex",
  texContent: string,
  images: Array<{ fileName: string; bytes: Uint8Array }> = [],
): number {
  const workDir = mkdtempSync(join(tmpdir(), `wathiqa-docx-${engine}-`));
  try {
    if (images.length > 0) {
      mkdirSync(join(workDir, "images"), { recursive: true });
      for (const img of images) {
        writeFileSync(join(workDir, "images", img.fileName), img.bytes);
      }
    }
    writeFileSync(join(workDir, "main.tex"), texContent, "utf8");
    execFileSync(
      engine,
      ["-interaction=nonstopmode", "-halt-on-error", "main.tex"],
      { cwd: workDir, stdio: "pipe", timeout: 45_000 },
    );
    return statSync(join(workDir, "main.pdf")).size;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

describe("Import .docx -> .tex (T3.9 — 5 documents Word compilés)", () => {
  it("1/5 : Mémoire (report) avec Titre, Chapitre/Section/Sous-section et notes de bas de page", async () => {
    const docx = buildZipArchive({
      "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Mémoire de Recherche</w:t></w:r></w:p>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Introduction</w:t></w:r></w:p>
            <w:p><w:r><w:t>Ce travail étudie la compilation LaTeX</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:t>.</w:t></w:r></w:p>
            <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Contexte scientifique</w:t></w:r></w:p>
            <w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr><w:r><w:t>Hypothèses</w:t></w:r></w:p>
            <w:p><w:r><w:t>Première hypothèse validée.</w:t></w:r></w:p>
          </w:body>
        </w:document>`,
      "word/footnotes.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:footnote w:id="1"><w:p><w:r><w:t>Voir documentation TeX Live 2026.</w:t></w:r></w:p></w:footnote>
        </w:footnotes>`,
    });

    const res = await importDocxToLatex(docx, {
      documentClass: "report",
      sourceFileName: "memoire.docx",
    });
    assert.equal(res.suggestedFileName, "memoire.tex");
    assert.equal(res.stats.headings, 3);
    assert.equal(res.stats.footnotes, 1);
    assert.ok(res.texContent.includes("\\title{Mémoire de Recherche}"));
    assert.ok(res.texContent.includes("\\chapter{Introduction}"));
    assert.ok(res.texContent.includes("\\section{Contexte scientifique}"));
    assert.ok(res.texContent.includes("\\subsection{Hypothèses}"));
    assert.ok(res.texContent.includes("\\footnote{Voir documentation TeX Live 2026.}"));
    assert.ok(compileDocxResult("pdflatex", res.texContent) > 2048);
  });

  it("2/5 : Article avec mise en forme riche (gras, italique, barré, exposant, code) et listes imbriquées", async () => {
    const docx = buildZipArchive({
      "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Méthodologie</w:t></w:r></w:p>
            <w:p>
              <w:r><w:rPr><w:b/></w:rPr><w:t>Gras</w:t></w:r>
              <w:r><w:t> </w:t></w:r>
              <w:r><w:rPr><w:i/></w:rPr><w:t>Italique</w:t></w:r>
              <w:r><w:t> </w:t></w:r>
              <w:r><w:rPr><w:strike/></w:rPr><w:t>Ancien</w:t></w:r>
              <w:r><w:t> x</w:t></w:r>
              <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>2</w:t></w:r>
              <w:r><w:t> et </w:t></w:r>
              <w:r><w:rPr><w:rFonts w:ascii="Consolas"/></w:rPr><w:t>pdflatex</w:t></w:r>
            </w:p>
            <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Étape une</w:t></w:r></w:p>
            <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>Sous-puce A</w:t></w:r></w:p>
            <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Étape deux</w:t></w:r></w:p>
          </w:body>
        </w:document>`,
      "word/numbering.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
          <w:abstractNum w:abstractNumId="20"><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
          <w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num>
          <w:num w:numId="2"><w:abstractNumId w:val="20"/></w:num>
        </w:numbering>`,
    });

    const res = await importDocxToLatex(docx);
    assert.ok(res.texContent.includes("\\textbf{Gras}"));
    assert.ok(res.texContent.includes("\\textit{Italique}"));
    assert.ok(res.texContent.includes("\\sout{Ancien}"));
    assert.ok(res.texContent.includes("\\textsuperscript{2}"));
    assert.ok(res.texContent.includes("\\texttt{pdflatex}"));
    assert.ok(res.texContent.includes("\\begin{enumerate}"));
    assert.ok(res.texContent.includes("\\begin{itemize}"));
    assert.ok(compileDocxResult("pdflatex", res.texContent) > 2048);
  });

  it("3/5 : Tableau booktabs avec fusion horizontale (gridSpan) et caractères spéciaux LaTeX échappés", async () => {
    const docx = buildZipArchive(
      {
        "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?>
          <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
            <w:body>
              <w:p><w:pPr><w:pStyle w:val="Titre1"/></w:pPr><w:r><w:t>Résultats R&amp;D (100%)</w:t></w:r></w:p>
              <w:tbl>
                <w:tr>
                  <w:tc><w:p><w:r><w:t>Indicateur</w:t></w:r></w:p></w:tc>
                  <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Valeurs ($ &amp; %)</w:t></w:r></w:p></w:tc>
                </w:tr>
                <w:tr>
                  <w:tc><w:p><w:r><w:t>Score_1</w:t></w:r></w:p></w:tc>
                  <w:tc><w:p><w:r><w:t>98%</w:t></w:r></w:p></w:tc>
                  <w:tc><w:p><w:r><w:t>{OK}</w:t></w:r></w:p></w:tc>
                </w:tr>
              </w:tbl>
            </w:body>
          </w:document>`,
      },
      false, // teste aussi le mode ZIP STORE (méthode 0)
    );

    const res = await importDocxToLatex(docx);
    assert.equal(res.stats.tables, 1);
    assert.ok(res.requiredPackages.includes("booktabs"));
    assert.ok(res.texContent.includes("\\multicolumn{2}{l}"));
    assert.ok(res.texContent.includes("R\\&D (100\\%)"));
    assert.ok(res.texContent.includes("Score\\_1"));
    assert.ok(compileDocxResult("pdflatex", res.texContent) > 2048);
  });

  it("4/5 : Document Word avec image PNG embarquée extraite et compilée dans \\begin{figure}", async () => {
    const docx = buildZipArchive({
      "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Figures expérimentales</w:t></w:r></w:p>
            <w:p><w:r><w:drawing><a:blip r:embed="rId7"/></w:drawing></w:r></w:p>
          </w:body>
        </w:document>`,
      "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId7" Target="media/chart1.png"/>
        </Relationships>`,
      "word/media/chart1.png": SAMPLE_PNG_BYTES,
    });

    const res = await importDocxToLatex(docx);
    assert.equal(res.stats.images, 1);
    assert.equal(res.extractedImages.length, 1);
    assert.equal(res.extractedImages[0].fileName, "chart1.png");
    assert.ok(res.texContent.includes("\\includegraphics[width=0.75\\textwidth]{images/chart1.png}"));
    assert.ok(compileDocxResult("pdflatex", res.texContent, res.extractedImages) > 2048);
  });

  it("5/5 : Document bilingue FR + Arabe RTL détecté automatiquement et compilé sur lualatex", async () => {
    const docx = buildZipArchive({
      "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>مقدمة عامة</w:t></w:r></w:p>
            <w:p><w:r><w:t>هذا نص عربي مع مصطلح LaTeX في نفس الفقرة.</w:t></w:r></w:p>
          </w:body>
        </w:document>`,
    });

    const res = await importDocxToLatex(docx);
    assert.equal(res.stats.hasArabic, true);
    assert.ok(res.texContent.includes("% !TEX program = lualatex"));
    assert.ok(res.texContent.includes("\\babelprovide[import, onchar=ids fonts]{arabic}"));
    assert.ok(compileDocxResult("lualatex", res.texContent) > 2048);
  });
});
