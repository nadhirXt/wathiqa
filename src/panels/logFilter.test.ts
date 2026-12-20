import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterRawLatexLog, formatBytesCompact } from "./logFilter.ts";

describe("logFilter (Lot P2 — Log brut & taille auxiliaires)", () => {
  const sampleLog = [
    "This is LuaHBTeX, Version 1.17.0",
    "! Undefined control sequence.",
    "l.12 \\badmacro",
    "LaTeX Warning: Reference `sec:intro' on page 1 undefined.",
    "LaTeX Warning: Citation `knuth84' undefined.",
    "Overfull \\hbox (12.4pt too wide) in paragraph at lines 10--15",
    "Underfull \\vbox (badness 10000) has occurred",
    "Fatal error occurred, no output PDF file produced!",
    "Output written on main.pdf (2 pages).",
  ].join("\n");

  it("gère le log vide et le filtre all sans requête", () => {
    assert.deepEqual(filterRawLatexLog("", "", "all"), {
      text: "",
      matchedLines: 0,
      totalLines: 0,
    });
    const all = filterRawLatexLog(sampleLog, "", "all");
    assert.equal(all.matchedLines, 9);
    assert.equal(all.totalLines, 9);
    assert.equal(all.text, sampleLog);
  });

  it("filtre correctement errors, warnings et boxes", () => {
    const errors = filterRawLatexLog(sampleLog, "", "errors");
    assert.equal(errors.matchedLines, 2);
    assert.ok(errors.text.includes("! Undefined control sequence."));
    assert.ok(errors.text.includes("Fatal error occurred"));

    const warnings = filterRawLatexLog(sampleLog, "", "warnings");
    assert.equal(warnings.matchedLines, 2);
    assert.ok(warnings.text.includes("sec:intro"));
    assert.ok(warnings.text.includes("knuth84"));

    const boxes = filterRawLatexLog(sampleLog, "", "boxes");
    assert.equal(boxes.matchedLines, 2);
    assert.ok(boxes.text.includes("Overfull \\hbox"));
    assert.ok(boxes.text.includes("Underfull \\vbox"));
  });

  it("cumule le filtre de sévérité et la requête texte insensible à la casse", () => {
    const res = filterRawLatexLog(sampleLog, "KNUTH84", "warnings");
    assert.equal(res.matchedLines, 1);
    assert.equal(res.totalLines, 9);
    assert.equal(res.text, "LaTeX Warning: Citation `knuth84' undefined.");
  });

  it("formate les tailles de fichiers de manière compacte", () => {
    assert.equal(formatBytesCompact(512), "512 o");
    assert.equal(formatBytesCompact(2048), "2.0 Ko");
    assert.equal(formatBytesCompact(1536 * 1024), "1.5 Mo");
    assert.equal(formatBytesCompact(-10), "0 o");
  });
});
