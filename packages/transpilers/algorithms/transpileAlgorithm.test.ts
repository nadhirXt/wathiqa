import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  ALGORITHM_TEMPLATES,
  transpileAlgorithmLatex,
} from "./transpileAlgorithm.ts";

describe("transpileAlgorithmLatex", () => {
  it("transpiles standalone, algorithm2e and code modes with proper packages", () => {
    const tpl = ALGORITHM_TEMPLATES[0]!;
    const standalone = transpileAlgorithmLatex({
      mode: "standalone",
      title: tpl.titleFr,
      label: "alg:binsearch",
      inputs: tpl.inputs,
      outputs: tpl.outputs,
      body: tpl.pseudoBody,
      numberedLines: true,
    });
    assert.deepEqual(standalone.requiredPackages, ["tcolorbox", "xcolor"]);
    assert.ok(standalone.latex.includes("% wathiqa:algorithm:standalone"));
    assert.ok(standalone.latex.includes("\\label{alg:binsearch}"));
    assert.ok(standalone.latex.includes("\\textbf{Tant que}"));
    assert.ok(standalone.latex.includes("$\\leftarrow$"));

    const alg2e = transpileAlgorithmLatex({
      mode: "algorithm2e",
      title: tpl.titleFr,
      inputs: tpl.inputs,
      outputs: tpl.outputs,
      body: "// init\n" + tpl.pseudoBody,
    });
    assert.deepEqual(alg2e.requiredPackages, ["algorithm2e"]);
    assert.ok(alg2e.latex.includes("\\begin{algorithm}[H]"));
    assert.ok(alg2e.latex.includes("\\tcp{init}"));

    const code = transpileAlgorithmLatex({
      mode: "code",
      title: "Implémentation Python",
      label: "lst:binsearch",
      language: "Python",
      body: tpl.codeBody,
      numberedLines: true,
    });
    assert.deepEqual(code.requiredPackages, ["listings"]);
    assert.ok(code.latex.includes("\\begin{lstlisting}"));
    assert.ok(code.latex.includes("language=Python"));
  });

  it("compiles standalone tcolorbox and listings code cleanly with pdflatex", () => {
    const tpl = ALGORITHM_TEMPLATES[0]!;
    const s = transpileAlgorithmLatex({
      mode: "standalone",
      title: tpl.titleFr,
      label: "alg:bsearch",
      inputs: tpl.inputs,
      outputs: tpl.outputs,
      body: tpl.pseudoBody,
      numberedLines: true,
    });
    const c = transpileAlgorithmLatex({
      mode: "code",
      title: "Binary Search (Python)",
      label: "lst:bsearch",
      language: "Python",
      body: tpl.codeBody,
      numberedLines: true,
    });

    const tex = [
      "\\documentclass{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage{xcolor}",
      "\\usepackage{tcolorbox}",
      "\\usepackage{listings}",
      "\\begin{document}",
      s.latex,
      "\\vspace{1cm}",
      c.latex,
      "\\end{document}",
      "",
    ].join("\n");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-algo-test-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "main.tex"), tex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "main.pdf")).size > 5_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
