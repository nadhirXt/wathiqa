import assert from "node:assert/strict";
import test from "node:test";
import {
  formatHorizontalSpacingLatex,
  formatVerticalSpacingLatex,
  horizontalSpacingToPreviewPx,
  isHorizontalSpacingMacro,
  isVerticalSpacingDirective,
  parseHorizontalSpacingLatex,
  parseVerticalSpacingLatex,
  verticalSpacingToPreviewPx,
} from "./latexSpacing.ts";

test("parseVerticalSpacingLatex handles vspace, starred vspace, skips and vfill", () => {
  assert.deepEqual(parseVerticalSpacingLatex("\\vspace{1cm}"), {
    kind: "vspace",
    amount: 1,
    unit: "cm",
    starred: false,
  });
  assert.deepEqual(parseVerticalSpacingLatex("\\vspace*{1.5em}"), {
    kind: "vspace",
    amount: 1.5,
    unit: "em",
    starred: true,
  });
  assert.deepEqual(parseVerticalSpacingLatex("  \\vspace{2,5mm}  "), {
    kind: "vspace",
    amount: 2.5,
    unit: "mm",
    starred: false,
  });
  assert.deepEqual(parseVerticalSpacingLatex("\\smallskip"), { kind: "smallskip" });
  assert.deepEqual(parseVerticalSpacingLatex("\\medskip"), { kind: "medskip" });
  assert.deepEqual(parseVerticalSpacingLatex("\\bigskip"), { kind: "bigskip" });
  assert.deepEqual(parseVerticalSpacingLatex("\\vfill"), { kind: "vfill" });
  assert.equal(parseVerticalSpacingLatex("\\vspace{invalid}"), null);
  assert.equal(parseVerticalSpacingLatex("\\hspace{1cm}"), null);
  assert.equal(isVerticalSpacingDirective("\\vspace{0.5cm}"), true);
  assert.equal(isVerticalSpacingDirective("\\newpage"), false);
});

test("formatVerticalSpacingLatex round-trips cleanly and preview px is clamped", () => {
  assert.equal(
    formatVerticalSpacingLatex({ kind: "vspace", amount: 1.5, unit: "cm", starred: false }),
    "\\vspace{1.5cm}",
  );
  assert.equal(
    formatVerticalSpacingLatex({ kind: "vspace", amount: 2, unit: "cm", starred: true }),
    "\\vspace*{2cm}",
  );
  assert.equal(formatVerticalSpacingLatex({ kind: "vfill" }), "\\vfill");
  assert.equal(verticalSpacingToPreviewPx({ kind: "vspace", amount: 0, unit: "cm" }), 24);
  assert.equal(verticalSpacingToPreviewPx({ kind: "vspace", amount: 100, unit: "cm" }), 220);
  assert.equal(verticalSpacingToPreviewPx({ kind: "vfill" }), 64);
});

test("parseHorizontalSpacingLatex handles hspace, quad, qquad, hfill, enspace and thinspace", () => {
  assert.deepEqual(parseHorizontalSpacingLatex("\\hspace{1cm}"), {
    kind: "hspace",
    amount: 1,
    unit: "cm",
    starred: false,
  });
  assert.deepEqual(parseHorizontalSpacingLatex("\\hspace*{12pt}"), {
    kind: "hspace",
    amount: 12,
    unit: "pt",
    starred: true,
  });
  assert.deepEqual(parseHorizontalSpacingLatex("\\quad"), { kind: "quad" });
  assert.deepEqual(parseHorizontalSpacingLatex("\\qquad"), { kind: "qquad" });
  assert.deepEqual(parseHorizontalSpacingLatex("\\hfill"), { kind: "hfill" });
  assert.deepEqual(parseHorizontalSpacingLatex("\\enspace"), { kind: "enspace" });
  assert.deepEqual(parseHorizontalSpacingLatex("\\,"), { kind: "thinspace" });
  assert.equal(parseHorizontalSpacingLatex("\\vspace{1cm}"), null);
  assert.equal(isHorizontalSpacingMacro("\\quad"), true);
  assert.equal(isHorizontalSpacingMacro("\\cite{a}"), false);
});

test("formatHorizontalSpacingLatex and horizontalSpacingToPreviewPx", () => {
  assert.equal(
    formatHorizontalSpacingLatex({ kind: "hspace", amount: 0.5, unit: "cm", starred: false }),
    "\\hspace{0.5cm}",
  );
  assert.equal(
    formatHorizontalSpacingLatex({ kind: "hspace", amount: 1, unit: "em", starred: true }),
    "\\hspace*{1em}",
  );
  assert.equal(formatHorizontalSpacingLatex({ kind: "hfill" }), "\\hfill");
  assert.equal(horizontalSpacingToPreviewPx({ kind: "hspace", amount: 0.1, unit: "cm" }), 18);
  assert.equal(horizontalSpacingToPreviewPx({ kind: "hspace", amount: 20, unit: "cm" }), 180);
  assert.equal(horizontalSpacingToPreviewPx({ kind: "hfill" }), 72);
});
