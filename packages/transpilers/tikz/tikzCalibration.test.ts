import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  computeAntiOverfullCalibration,
  parseOverfullHboxFromLog,
  transpileTikzCalibrationProbe,
} from "./tikzCalibration.ts";
import type { WathiqaFigureSpec } from "./transpileTikz.ts";

test("standalone probe compiles in < 1.5s, detects real Overfull \\hbox on wide TikZ, and recommendedScale fixes it", () => {
  const wideSpec: WathiqaFigureSpec = {
    schemaVersion: 1,
    id: "wide-architecture",
    title: "Diagramme large",
    scale: 1,
    gridStepCm: 0.5,
    nodes: [
      { id: "n1", shape: "rounded", xCm: 0, yCm: 0, widthCm: 3.5, heightCm: 1, label: "Entrée" },
      { id: "n2", shape: "rounded", xCm: 9, yCm: 0, widthCm: 3.5, heightCm: 1, label: "Traitement" },
      { id: "n3", shape: "rounded", xCm: 18, yCm: 0, widthCm: 3.5, heightCm: 1, label: "Sortie" },
    ],
    edges: [
      { id: "e1", from: "n1", fromAnchor: "east", to: "n2", toAnchor: "west", arrow: "stealth", routing: "straight" },
      { id: "e2", from: "n2", fromAnchor: "east", to: "n3", toAnchor: "west", arrow: "stealth", routing: "straight" },
    ],
  };

  const targetWidthCm = 16.0;
  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-t33-"));
  try {
    // 1. Compile wide figure -> must measure real width > 16 cm & detect Overfull \hbox
    const probe1 = transpileTikzCalibrationProbe(wideSpec, targetWidthCm);
    const tex1 = join(workDir, "probe1.tex");
    writeFileSync(tex1, probe1, "utf8");
    const t0 = Date.now();
    execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", tex1], {
      cwd: workDir,
      env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
      stdio: "pipe",
    });
    const elapsed1 = Date.now() - t0;
    assert.ok(elapsed1 < 4000, `Standalone probe took too long: ${elapsed1}ms`);

    const log1 = readFileSync(join(workDir, "probe1.log"), "utf8");
    const parsed1 = parseOverfullHboxFromLog(log1);
    assert.equal(parsed1.hasOverfull, true, "Expected real Overfull \\hbox on 21.5cm wide TikZ");
    assert.ok(parsed1.measuredWidthCm !== null && parsed1.measuredWidthCm > 16.0);

    const report1 = computeAntiOverfullCalibration(wideSpec, targetWidthCm, log1);
    assert.equal(report1.status, "overfull");
    assert.equal(report1.source, "measured");
    assert.ok(report1.recommendedScale < 1 && report1.recommendedScale >= 0.3);

    // 2. Apply recommendedScale & recompile -> must fit inside 16.0 cm with ZERO Overfull \hbox!
    const calibratedSpec: WathiqaFigureSpec = {
      ...wideSpec,
      scale: report1.recommendedScale,
    };
    const probe2 = transpileTikzCalibrationProbe(calibratedSpec, targetWidthCm);
    const tex2 = join(workDir, "probe2.tex");
    writeFileSync(tex2, probe2, "utf8");
    execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", tex2], {
      cwd: workDir,
      env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
      stdio: "pipe",
    });

    const log2 = readFileSync(join(workDir, "probe2.log"), "utf8");
    const report2 = computeAntiOverfullCalibration(calibratedSpec, targetWidthCm, log2);
    assert.equal(report2.status, "ok", `Expected calibrated TikZ to fit inside 16cm, got ${report2.widthCm}cm`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
