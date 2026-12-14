import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatAccelerationLabel, previewDetectedEngine } from "./compilerClient.ts";

describe("Détection de moteur et libellés deux vitesses (T1.3 & T1.5)", () => {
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
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n\\input{wathiqa-theme.tex}\n\\begin{document}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n\\input{./wathiqa-theme.tex}\n\\begin{document}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("% !TEX program = pdflatex\n\\documentclass{article}\n\\input{wathiqa-theme.tex}\n\\begin{document}"),
      "pdflatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n% \\input{wathiqa-theme.tex}\n\\begin{document}"),
      "pdflatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n\\begin{document}\nBonjour مرحبا\n\\end{document}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n% تعليق عربي فقط\n\\begin{document}\nBonjour\\end{document}"),
      "pdflatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n\\begin{document}\n{\\fontspec{TeX Gyre Pagella} Texte}\\end{document}"),
      "lualatex",
    );
    assert.equal(
      previewDetectedEngine("\\documentclass{article}\n\\usepackage{unicode-math}\n\\begin{document}\n$x$\\end{document}"),
      "lualatex",
    );
  });

  it("formate clairement le mode d'accélération affiché à l'utilisateur", () => {
    assert.equal(
      formatAccelerationLabel({ acceleration: "precompiled_fmt", activeSectionTitle: null }),
      "Direct (.fmt)",
    );
    assert.equal(
      formatAccelerationLabel({ acceleration: "active_section", activeSectionTitle: "Introduction" }),
      "Section : Introduction",
    );
    assert.equal(
      formatAccelerationLabel({ acceleration: "full_latexmk", activeSectionTitle: null }),
      "Complet",
    );
    assert.equal(
      formatAccelerationLabel({ acceleration: "native_multipass", activeSectionTitle: null }),
      "Complet (natif)",
    );
  });
});
