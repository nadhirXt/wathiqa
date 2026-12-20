import assert from "node:assert/strict";
import test from "node:test";
import { exportLatexToDocx } from "./exportDocx.ts";
import { importDocxToLatex } from "./transpileDocx.ts";
import { readZipEntries } from "./zipReader.ts";
import { writeZipEntries } from "./zipWriter.ts";

test("writeZipEntries round-trips UTF-8 and binary data via readZipEntries and rejects path traversal", async () => {
  const bytes = writeZipEntries([
    { path: "doc/note-fr.txt", data: "Bonjour Wathiqa — مرحبا" },
    { path: "bin/raw.dat", data: new Uint8Array([0, 1, 2, 250, 255]) },
  ]);
  const entries = await readZipEntries(bytes);
  const decoder = new TextDecoder("utf-8");
  assert.equal(decoder.decode(entries.get("doc/note-fr.txt")), "Bonjour Wathiqa — مرحبا");
  assert.deepEqual(entries.get("bin/raw.dat"), new Uint8Array([0, 1, 2, 250, 255]));

  assert.throws(() => writeZipEntries([{ path: "../evil.txt", data: "nope" }]));
});

test("exportLatexToDocx produces valid OOXML with headings, formatting, lists, tables, equations, and footnotes", async () => {
  const tex = [
    "\\documentclass[11pt,a4paper]{report}",
    "\\title{Rapport Technique}",
    "\\author{N. Benali}",
    "\\date{2026-12-19}",
    "\\begin{document}",
    "\\maketitle",
    "\\chapter{Introduction}",
    "Texte avec \\textbf{gras}, \\textit{italique}, \\texttt{code} et une note\\footnote{Note importante.}.",
    "\\section{Points cles}",
    "\\begin{itemize}",
    "  \\item Premier point",
    "  \\item Deuxieme point",
    "\\end{itemize}",
    "\\begin{equation}",
    "  E = mc^2",
    "\\end{equation}",
    "\\begin{table}[htbp]",
    "  \\caption{Resultats}",
    "  \\begin{tabular}{lcc}",
    "    \\toprule",
    "    Methode & Score & Temps \\\\",
    "    \\midrule",
    "    \\multicolumn{2}{l}{Fusionne} & 1.2 \\\\",
    "    \\bottomrule",
    "  \\end{tabular}",
    "\\end{table}",
    "\\end{document}",
    "",
  ].join("\n");

  const res = exportLatexToDocx(tex, { fileName: "rapport.tex" });
  assert.equal(res.suggestedFileName, "rapport.docx");
  assert.equal(res.stats.headings, 2);
  assert.equal(res.stats.lists, 2);
  assert.equal(res.stats.tables, 1);
  assert.equal(res.stats.equations, 1);
  assert.equal(res.stats.footnotes, 1);

  const entries = await readZipEntries(res.bytes);
  const decoder = new TextDecoder("utf-8");
  assert.ok(entries.has("[Content_Types].xml"));
  assert.ok(entries.has("word/styles.xml"));
  assert.ok(entries.has("word/footnotes.xml"));
  const docXml = decoder.decode(entries.get("word/document.xml"));
  assert.ok(docXml.includes('<w:gridSpan w:val="2"/>'));
  assert.ok(docXml.includes("<w:footnoteReference w:id=\"1\"/>"));
  assert.ok(docXml.includes("Rapport Technique"));
});

test("exportLatexToDocx preserves Arabic RTL paragraphs and runs", async () => {
  const tex = [
    "% !TEX program = lualatex",
    "\\documentclass{article}",
    "\\begin{document}",
    "\\section{Overview}",
    "English text before Arabic.",
    "\\begin{otherlanguage}{arabic}",
    "\\section{مقدمة}",
    "هذا النص مكتوب باللغة العربية.",
    "\\end{otherlanguage}",
    "\\end{document}",
  ].join("\n");

  const res = exportLatexToDocx(tex);
  assert.equal(res.stats.hasArabic, true);
  const entries = await readZipEntries(res.bytes);
  const docXml = new TextDecoder("utf-8").decode(entries.get("word/document.xml"));
  assert.ok(docXml.includes("<w:bidi/>"));
  assert.ok(docXml.includes("<w:rtl/>"));
  assert.ok(docXml.includes("هذا النص مكتوب باللغة العربية."));
});

test("round-trip exportLatexToDocx -> importDocxToLatex recovers structure, table, and footnote", async () => {
  const tex = [
    "\\documentclass{article}",
    "\\title{Round Trip Test}",
    "\\begin{document}",
    "\\maketitle",
    "\\section{Method}",
    "Paragraph with a note\\footnote{Round trip note.}.",
    "\\begin{tabular}{ll}",
    "  \\toprule",
    "  ColA & ColB \\\\",
    "  \\midrule",
    "  Val1 & Val2 \\\\",
    "  \\bottomrule",
    "\\end{tabular}",
    "\\end{document}",
  ].join("\n");

  const exported = exportLatexToDocx(tex, { fileName: "roundtrip.tex" });
  const imported = await importDocxToLatex(exported.bytes, {
    sourceFileName: exported.suggestedFileName,
  });

  assert.equal(imported.suggestedFileName, "roundtrip.tex");
  assert.ok(imported.texContent.includes("Round Trip Test"));
  assert.ok(imported.texContent.includes("\\section{Method}"));
  assert.ok(imported.texContent.includes("\\footnote{Round trip note.}"));
  assert.ok(imported.texContent.includes("\\begin{tabular}"));
  assert.ok(imported.stats.tables >= 1);
});
