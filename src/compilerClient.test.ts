import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { previewDetectedEngine } from "./compilerClient.ts";

describe("Détection de moteur % !TEX program côté client (T1.3)", () => {
  it("reconnaît pdflatex, lualatex, xelatex et le repli fontspec", () => {
    assert.equal(
      previewDetectedEngine("% !TEX program = lualatex\n\\documentclass{article}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("% !TeX TS-program = xelatex\n\\documentclass{article}"),
      "xelatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{report}\n\\usepackage{fontspec}\n\\begin{document}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{report}\n\\ifXeTeX\n\\usepackage{fontspec}\n\\fi\n\\begin{document}"),
      "pdflatex",
    );
  });
});
