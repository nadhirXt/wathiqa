import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { verifyGeneratedLatex } from "../hash/guard.ts";
import {
  checkTikzFileProtection,
  mirrorTikzFigureSpecRtl,
  parseWfigJson,
  resolveTikzDependencies,
  serializeWfigJson,
  transpileTikzStandaloneDocument,
  transpileTikzToLatex,
  type WathiqaFigureSpec,
} from "./transpileTikz.ts";

const GOLDEN_DIR = path.resolve(process.cwd(), "packages/transpilers/__golden__");

export const GOLDEN_TIKZ_FIXTURES: Record<string, WathiqaFigureSpec> = {
  "tikz-flowchart-basic.golden.tex": {
    schemaVersion: 1,
    id: "flowchart-basic",
    title: "Organigramme décisionnel",
    scale: 1,
    gridStepCm: 0.5,
    nodes: [
      {
        id: "start",
        shape: "rounded",
        xCm: 0,
        yCm: 3,
        widthCm: 2.6,
        heightCm: 0.9,
        label: "Entrée $x$",
        fillColor: "#F8FAFC",
        strokeColor: "#1E3A5F",
      },
      {
        id: "check",
        shape: "diamond",
        xCm: 0,
        yCm: 1,
        widthCm: 2.4,
        heightCm: 1.4,
        label: "$x > 0$ ?",
        fillColor: "#FFFBEB",
        strokeColor: "#B45309",
      },
      {
        id: "ok",
        shape: "rectangle",
        xCm: 4,
        yCm: 1,
        widthCm: 2.4,
        heightCm: 0.9,
        label: "Valider",
        fillColor: "#ECFDF5",
        strokeColor: "#0F766E",
      },
    ],
    edges: [
      {
        id: "e1",
        from: "start",
        fromAnchor: "south",
        to: "check",
        toAnchor: "north",
        arrow: "stealth",
        routing: "straight",
      },
      {
        id: "e2",
        from: "check",
        fromAnchor: "east",
        to: "ok",
        toAnchor: "west",
        arrow: "stealth",
        routing: "straight",
        label: "Oui",
        labelPos: "above",
      },
    ],
  },
  "tikz-architecture-grouped.golden.tex": {
    schemaVersion: 1,
    id: "architecture-grouped",
    title: "Architecture modulaire groupée",
    scale: 1,
    gridStepCm: 0.5,
    nodes: [
      {
        id: "ui",
        shape: "rounded",
        xCm: 0,
        yCm: 0,
        widthCm: 2.6,
        heightCm: 1,
        label: "Éditeur\nVisuel",
        fillColor: "#EFF6FF",
        strokeColor: "#1E3A5F",
        dropShadow: true,
      },
      {
        id: "ast",
        shape: "rounded",
        xCm: 4,
        yCm: 0,
        widthCm: 2.6,
        heightCm: 1,
        label: "Codec AST",
        fillColor: "#F8FAFC",
        strokeColor: "#1E3A5F",
      },
      {
        id: "tex",
        shape: "rectangle",
        xCm: 8,
        yCm: 0,
        widthCm: 2.6,
        heightCm: 1,
        label: "LuaLaTeX",
        fillColor: "#ECFDF5",
        strokeColor: "#0F766E",
      },
    ],
    edges: [
      {
        id: "e1",
        from: "ui",
        to: "ast",
        arrow: "both",
        routing: "straight",
        label: "Sync",
        labelPos: "above",
      },
      {
        id: "e2",
        from: "ast",
        to: "tex",
        arrow: "stealth",
        routing: "hv",
        label: ".tex",
        labelPos: "above",
      },
    ],
    groups: [
      {
        id: "grpFront",
        nodeIds: ["ui", "ast"],
        label: "Frontend Wathiqa",
        fillColor: "#F1F5F9",
        strokeColor: "#64748B",
        strokeStyle: "dashed",
        paddingMm: 5,
      },
    ],
  },
  "tikz-math-graph.golden.tex": {
    schemaVersion: 1,
    id: "math-graph",
    title: "Graphe orienté mathématique",
    scale: 1.1,
    gridStepCm: 0.5,
    nodes: [
      {
        id: "A",
        shape: "circle",
        xCm: 0,
        yCm: 0,
        label: "$A$",
        strokeColor: "#1E3A5F",
      },
      {
        id: "B",
        shape: "circle",
        xCm: 3.5,
        yCm: 0,
        label: "$B$",
        strokeColor: "#0F766E",
      },
    ],
    edges: [
      {
        id: "eAB",
        from: "A",
        to: "B",
        arrow: "latex",
        routing: "bend-left",
        bendDeg: 25,
        label: "$f(x) = \\frac{1}{2}x$",
        labelPos: "above",
      },
      {
        id: "eBA",
        from: "B",
        to: "A",
        arrow: "latex",
        routing: "bend-left",
        bendDeg: 25,
        label: "$f^{-1}$",
        labelPos: "below",
        strokeStyle: "dashed",
      },
    ],
  },
};

describe("T3.1 — Schéma .wfig.json & Transpileur TikZ pur + Dependency Resolver", () => {
  it("calcule l'ensemble minimal exact des \\usetikzlibrary{...} et paquets", () => {
    const flowDeps = resolveTikzDependencies(GOLDEN_TIKZ_FIXTURES["tikz-flowchart-basic.golden.tex"]!);
    assert.deepEqual(flowDeps.tikzLibraries, ["arrows.meta", "shapes.geometric"]);
    assert.deepEqual(flowDeps.packages, ["tikz", "xcolor"]);

    const grpDeps = resolveTikzDependencies(GOLDEN_TIKZ_FIXTURES["tikz-architecture-grouped.golden.tex"]!);
    assert.deepEqual(grpDeps.tikzLibraries, ["arrows.meta", "backgrounds", "fit", "shadows"]);

    const mathDeps = resolveTikzDependencies(GOLDEN_TIKZ_FIXTURES["tikz-math-graph.golden.tex"]!);
    assert.deepEqual(mathDeps.tikzLibraries, ["arrows.meta"]);
    assert.deepEqual(mathDeps.packages, ["amsmath", "tikz", "xcolor"]);
  });

  it("produit au caractère près les 3 Golden Files TikZ et valide wathiqa-hash", () => {
    for (const [goldenFile, spec] of Object.entries(GOLDEN_TIKZ_FIXTURES)) {
      const roundTripped = parseWfigJson(serializeWfigJson(spec));
      const res = transpileTikzToLatex(roundTripped);
      const expected = fs.readFileSync(path.join(GOLDEN_DIR, goldenFile), "utf8");
      assert.equal(res.texWithHeader, expected, `Golden mismatch for ${goldenFile}`);

      const check = verifyGeneratedLatex(res.texWithHeader);
      assert.equal(check.hasHeader, true);
      assert.equal(check.isUntouched, true);
      assert.equal(checkTikzFileProtection(res.texWithHeader).status, "untouched");
      assert.equal(checkTikzFileProtection(`${res.texWithHeader}% edit`).status, "modified_manually");
    }
  });

  it("compile sans erreur les 3 schémas en mode standalone sur pdflatex (TeX Live)", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-tikz-t31-"));
    try {
      for (const [name, spec] of Object.entries(GOLDEN_TIKZ_FIXTURES)) {
        const stem = name.replace(/\.golden\.tex$/, "");
        const standaloneTex = transpileTikzStandaloneDocument(spec);
        fs.writeFileSync(path.join(tmpDir, `${stem}.tex`), standaloneTex, "utf8");
        execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", `${stem}.tex`], {
          cwd: tmpDir,
          stdio: "pipe",
        });
        const stat = fs.statSync(path.join(tmpDir, `${stem}.pdf`));
        assert.ok(stat.size > 3000, `PDF ${stem}.pdf should be non-empty`);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("compile sans erreur les 6 nouvelles formes décoratives, dégradés, opacité, double bordure, rotation et typo sur pdflatex", () => {
    const proSpec: WathiqaFigureSpec = {
      schemaVersion: 1,
      id: "pro-decorations-showcase",
      title: "Studio TikZ Pro",
      scale: 1,
      gridStepCm: 0.25,
      nodes: [
        {
          id: "hex",
          shape: "hexagon",
          xCm: 0,
          yCm: 0,
          widthCm: 2.0,
          heightCm: 2.0,
          label: "Hex",
          fillColor: "#1E3A8A",
          fillColor2: "#3B82F6",
          gradientAngle: "vertical",
          strokeColor: "#1E3A8A",
          textColor: "#FFFFFF",
          fontFamily: "sans",
          fontSize: "large",
          fontBold: true,
          uppercase: true,
          dropShadow: true,
        },
        {
          id: "st",
          shape: "star",
          xCm: 3.5,
          yCm: 0,
          widthCm: 2.0,
          heightCm: 2.0,
          label: "1",
          fillColor: "#FEF3C7",
          fillColor2: "#F59E0B",
          gradientAngle: "radial",
          strokeColor: "#B45309",
          textColor: "#78350F",
          rotateDeg: 15,
          opacity: 0.9,
        },
        {
          id: "rib",
          shape: "ribbon",
          xCm: 7.5,
          yCm: 0,
          widthCm: 3.6,
          heightCm: 1.0,
          label: "Exercice 1",
          fillColor: "#0F766E",
          fillColor2: "#14B8A6",
          gradientAngle: "horizontal",
          strokeColor: "#0F766E",
          textColor: "#FFFFFF",
          fontBold: true,
          fontItalic: true,
        },
        {
          id: "ch",
          shape: "chamfered",
          xCm: 0,
          yCm: -3,
          widthCm: 3.2,
          heightCm: 1.1,
          label: "Biseauté",
          fillColor: "#F8FAFC",
          strokeColor: "#1E3A8A",
          doubleBorder: true,
        },
        {
          id: "ban",
          shape: "banner",
          xCm: 5.0,
          yCm: -3,
          widthCm: 3.4,
          heightCm: 1.0,
          label: "Bannière",
          fillColor: "#EFF6FF",
          strokeColor: "#1E3A8A",
          textAlign: "center",
        },
        {
          id: "ln",
          shape: "line",
          xCm: 4.0,
          yCm: -4.5,
          widthCm: 8.0,
          heightCm: 0.15,
          label: "",
          fillColor: "#0F766E",
          strokeColor: "#0F766E",
        },
      ],
      edges: [],
    };

    const standaloneTex = transpileTikzStandaloneDocument(proSpec);
    assert.ok(standaloneTex.includes("shapes.geometric"));
    assert.ok(standaloneTex.includes("shapes.symbols"));
    assert.ok(standaloneTex.includes("shapes.misc"));
    assert.ok(standaloneTex.includes("top color="));
    assert.ok(standaloneTex.includes("double, double distance=1.5pt"));
    assert.ok(standaloneTex.includes("rotate=15"));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-tikz-pro-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "pro.tex"), standaloneTex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "pro.tex"], {
        cwd: tmpDir,
        env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "pro.pdf")).size > 3000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("aplique un miroir RTL exact (involution), préserve rtlMirror et compile sur pdflatex", () => {
    const baseSpec: WathiqaFigureSpec = {
      schemaVersion: 1,
      id: "rtl-mirror-test",
      title: "Flux RTL",
      scale: 1,
      gridStepCm: 0.5,
      rtlMirror: true,
      nodes: [
        { id: "a", shape: "rectangle", xCm: 0, yCm: 0, label: "Input", textAlign: "left", rotateDeg: 10 },
        { id: "b", shape: "rounded", xCm: 5, yCm: 0, label: "Output", textAlign: "right", rotateDeg: -5 },
      ],
      edges: [
        {
          id: "e1",
          from: "a",
          to: "b",
          fromAnchor: "north east",
          toAnchor: "south west",
          arrow: "stealth",
          routing: "bend-left",
          label: "flow",
          labelPos: "left",
        },
      ],
    };

    const roundTripped = parseWfigJson(serializeWfigJson(baseSpec));
    assert.equal(roundTripped.rtlMirror, true);

    const mirrored = mirrorTikzFigureSpecRtl(baseSpec);
    assert.equal(mirrored.nodes[0]?.xCm, 5);
    assert.equal(mirrored.nodes[0]?.textAlign, "right");
    assert.equal(mirrored.nodes[0]?.rotateDeg, -10);
    assert.equal(mirrored.nodes[1]?.xCm, 0);
    assert.equal(mirrored.nodes[1]?.textAlign, "left");
    assert.equal(mirrored.nodes[1]?.rotateDeg, 5);
    assert.equal(mirrored.edges[0]?.fromAnchor, "north west");
    assert.equal(mirrored.edges[0]?.toAnchor, "south east");
    assert.equal(mirrored.edges[0]?.routing, "bend-right");
    assert.equal(mirrored.edges[0]?.labelPos, "right");

    const back = mirrorTikzFigureSpecRtl(mirrored);
    assert.deepEqual(back, baseSpec);

    const standaloneTex = transpileTikzStandaloneDocument(mirrored);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-tikz-rtl-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "rtl.tex"), standaloneTex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "rtl.tex"], {
        cwd: tmpDir,
        env: { ...process.env, TEXMFVAR: process.env.TEXMFVAR || "/tmp/wathiqa-texmfvar" },
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "rtl.pdf")).size > 3000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
