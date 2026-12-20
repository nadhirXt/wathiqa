import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeVisualPageLabels,
  formatPageNumber,
  formatPageNumberingLatex,
  parsePageNumberingLatex,
  toRomanNumeral,
} from "./latexPageNumbering.ts";

describe("latexPageNumbering", () => {
  it("converts arabic integers to lowercase and uppercase Roman numerals", () => {
    assert.equal(toRomanNumeral(1), "i");
    assert.equal(toRomanNumeral(4), "iv");
    assert.equal(toRomanNumeral(9), "ix");
    assert.equal(toRomanNumeral(14), "xiv");
    assert.equal(toRomanNumeral(42, true), "XLII");
    assert.equal(formatPageNumber(3, "gobble"), "");
    assert.equal(formatPageNumber(3, "arabic"), "3");
  });

  it("parses and formats pagenumbering with optional setcounter{page}", () => {
    assert.deepEqual(parsePageNumberingLatex("\\pagenumbering{roman}"), {
      style: "roman",
    });
    assert.deepEqual(
      parsePageNumberingLatex("\\pagenumbering{arabic}\n\\setcounter{page}{5}"),
      { style: "arabic", startPage: 5 },
    );
    assert.equal(parsePageNumberingLatex("\\setcounter{secnumdepth}{3}"), null);
    assert.equal(
      formatPageNumberingLatex({ style: "roman", startPage: 1 }),
      "\\pagenumbering{roman}",
    );
    assert.equal(
      formatPageNumberingLatex({ style: "arabic", startPage: 3 }),
      "\\pagenumbering{arabic}\n\\setcounter{page}{3}",
    );
  });

  it("computes visual page labels across roman front-matter and arabic body", () => {
    const labels = computeVisualPageLabels(6, [
      { pageIndex: 1, spec: { style: "roman" } },
      { pageIndex: 3, spec: { style: "arabic", startPage: 1 } },
      { pageIndex: 6, spec: { style: "gobble" } },
    ]);
    assert.deepEqual(labels, ["i", "ii", "1", "2", "3", ""]);
  });
});
