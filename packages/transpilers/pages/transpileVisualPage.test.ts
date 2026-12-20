import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  centerElementBetweenTwo,
  checkVisualPageFileProtection,
  computeSmartSnap,
  createVisualPageTemplate,
  ensureVisualPageInputInDocument,
  fitSizeToAspectRatio,
  getPaperDimensionsMm,
  normalizeRotationDeg,
  parseVisualPageSpec,
  transpileVisualPageToLatex,
  type VisualImageElement,
  type VisualTextElement,
} from "./transpileVisualPage.ts";
import { verifyGeneratedLatex } from "../hash/guard.ts";

describe("transpileVisualPage", () => {
  it("generates hash-protected TikZ overlay LaTeX for PFE dual-logo cover template", () => {
    const spec = createVisualPageTemplate("pfe-dual-logo");
    const logoLeft = spec.elements.find((e) => e.id === "logo-left") as VisualImageElement;
    logoLeft.src = "figures/logo-univ.png";

    const tex = transpileVisualPageToLatex(spec);
    const check = verifyGeneratedLatex(tex);

    assert.equal(check.hasHeader, true);
    assert.equal(check.isUntouched, true);
    assert.equal(check.sourcePath, ".wathiqa/pages/cover.json");
    assert.match(tex, /\\begin\{titlepage\}/);
    assert.match(tex, /\\begin\{tikzpicture\}\[remember picture, overlay\]/);
    assert.match(tex, /\\includegraphics\[width=28mm, height=28mm, keepaspectratio\]\{figures\/logo-univ\.png\}/);
    assert.match(tex, /\\end\{titlepage\}/);

    const protection = checkVisualPageFileProtection(tex);
    assert.equal(protection.status, "untouched");
    assert.equal(protection.canOverwriteSilently, true);

    const modified = checkVisualPageFileProtection(`${tex}\n% user edit`);
    assert.equal(modified.status, "modified_manually");
    assert.equal(modified.canOverwriteSilently, false);
  });

  it("wraps free pages with clearpage and supports Arabic RTL, custom font, and rawLatex", () => {
    const spec = createVisualPageTemplate("blank", {
      id: "dedication",
      name: "Dédicace",
      role: "free",
    });
    spec.elements.push(
      {
        id: "ar-text",
        type: "text",
        xMm: 30,
        yMm: 80,
        widthMm: 150,
        heightMm: 30,
        content: "إهداء إلى عائلتي 100% & grâce",
        fontFamily: "Amiri",
        fontSizePt: 16,
        lineHeightFactor: 1.4,
        bold: true,
        italic: false,
        color: "#1E3A5F",
        align: "center",
        direction: "rtl",
      },
      {
        id: "math-raw",
        type: "rawLatex",
        xMm: 40,
        yMm: 130,
        widthMm: 130,
        heightMm: 20,
        latex: "$E = mc^2$",
        align: "center",
        color: "#0F172A",
        fontSizePt: 14,
      }
    );

    const tex = transpileVisualPageToLatex(spec);
    assert.match(tex, /\\clearpage/);
    assert.doesNotMatch(tex, /\\begin\{titlepage\}/);
    assert.match(tex, /\\fontspec\{Amiri\}/);
    assert.match(tex, /\\textarabic\{/);
    assert.match(tex, /100\\% \\&/);
    assert.match(tex, /\$E = mc\^2\$/);
  });

  it("injects required packages and \\input idempotently for cover and free pages", () => {
    const baseTex = [
      "\\documentclass[12pt,a4paper]{report}",
      "\\usepackage{graphicx}",
      "\\begin{document}",
      "\\chapter{Introduction}",
      "Hello",
      "\\end{document}",
    ].join("\n");

    const coverRes = ensureVisualPageInputInDocument(baseTex, "cover", "cover");
    assert.equal(coverRes.insertedInput, true);
    assert.deepEqual(coverRes.addedPackages, ["xcolor", "tikz"]);
    assert.match(coverRes.tex, /\\usepackage\{tikz\}/);
    assert.match(coverRes.tex, /\\begin\{document\}\n\\input\{\.wathiqa\/wathiqa-page-cover\.tex\}/);

    const again = ensureVisualPageInputInDocument(coverRes.tex, "cover", "cover");
    assert.equal(again.insertedInput, false);
    assert.deepEqual(again.addedPackages, []);

    const freeRes = ensureVisualPageInputInDocument(coverRes.tex, "4e Couverture", "free");
    assert.equal(freeRes.insertedInput, true);
    assert.match(freeRes.tex, /\\input\{\.wathiqa\/wathiqa-page-4e-couverture\.tex\}\n\n\\end\{document\}/);
  });

  it("snaps text exactly to the midpoint between two flanking institution logos", () => {
    const paper = getPaperDimensionsMm("a4");
    const leftLogo = { id: "l1", xMm: 16, yMm: 16, widthMm: 28, heightMm: 28 }; // right = 44
    const rightLogo = { id: "l2", xMm: 166, yMm: 16, widthMm: 28, heightMm: 28 }; // left = 166 -> midX = 105
    const textMoving = { id: "t1", xMm: 54, yMm: 17, widthMm: 100, heightMm: 26 }; // center = 104 (1mm off midX=105)

    const snapped = computeSmartSnap(textMoving, [leftLogo, rightLogo], paper, {
      snapToGrid: true,
      gridStepMm: 5,
      snapToGuides: true,
      toleranceMm: 2.5,
    });

    assert.equal(snapped.xMm, 55); // 55 + 100/2 = 105 (exact midpoint between 44 and 166)
    assert.ok(snapped.guides.some((g) => g.axis === "x" && (g.kind === "between-pair" || g.kind === "page-center")));
  });

  it("centers an element strictly between two asymmetric logos with centerElementBetweenTwo", () => {
    const leftLogo: VisualImageElement = {
      id: "l1",
      type: "image",
      xMm: 15,
      yMm: 20,
      widthMm: 30,
      heightMm: 30,
      src: "figures/a.png",
      keepAspectRatio: true,
      opacity: 1,
    }; // right = 45, cy = 35
    const rightLogo: VisualImageElement = {
      id: "l2",
      type: "image",
      xMm: 155,
      yMm: 20,
      widthMm: 40,
      heightMm: 30,
      src: "figures/b.png",
      keepAspectRatio: true,
      opacity: 1,
    }; // left = 155, cy = 35 -> gap = [45, 155] = 110mm -> mid = 100mm
    const header: VisualTextElement = {
      id: "hdr",
      type: "text",
      xMm: 10,
      yMm: 80,
      widthMm: 90,
      heightMm: 20,
      content: "Header",
      fontFamily: "Latin Modern Roman",
      fontSizePt: 11,
      lineHeightFactor: 1.3,
      bold: true,
      italic: false,
      color: "#111827",
      align: "center",
      direction: "ltr",
    };

    const centered = centerElementBetweenTwo(header, leftLogo, rightLogo, true);
    assert.equal(centered.xMm, 55); // 45 + (110 - 90)/2 = 55 -> center = 100
    assert.equal(centered.yMm, 25); // 35 - 20/2 = 25
  });

  it("round-trips all 4 templates through JSON parsing cleanly", () => {
    for (const tpl of ["pfe-dual-logo", "thesis-classic", "internship-report", "blank"] as const) {
      const spec = createVisualPageTemplate(tpl);
      const parsed = parseVisualPageSpec(JSON.stringify(spec));
      assert.equal(parsed.id, spec.id);
      assert.equal(parsed.elements.length, spec.elements.length);
      assert.match(parsed.backgroundColor, /^#[0-9A-F]{6}$/);
    }
  });

  it("emits valid 6-char HTML hex colors and compiles cleanly on pdflatex", () => {
    const spec = createVisualPageTemplate("pfe-dual-logo");
    const coverTex = transpileVisualPageToLatex(spec);
    const defs = [...coverTex.matchAll(/\\definecolor\{[^}]+\}\{HTML\}\{([^}]+)\}/g)];
    assert.ok(defs.length > 0);
    for (const m of defs) {
      assert.match(m[1]!, /^[0-9A-F]{6}$/, `Invalid HTML color: ${m[1]}`);
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-cover-test-"));
    try {
      fs.mkdirSync(path.join(tmpDir, ".wathiqa"), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, ".wathiqa", "wathiqa-page-cover.tex"), coverTex, "utf8");
      const baseDoc = [
        "\\documentclass[12pt,a4paper]{article}",
        "\\usepackage[utf8]{inputenc}",
        "\\usepackage[T1]{fontenc}",
        "\\begin{document}",
        "\\section{Introduction}",
        "Hello cover page.",
        "\\end{document}",
      ].join("\n");
      const { tex } = ensureVisualPageInputInDocument(baseDoc, "cover", "cover");
      fs.writeFileSync(path.join(tmpDir, "main.tex"), tex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      const pdfStat = fs.statSync(path.join(tmpDir, "main.pdf"));
      assert.ok(pdfStat.size > 5000, "Compiled PDF should be non-empty");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("fits logos to natural aspect ratio and transpiles rotation, circle clip, rounded corners, and pending images cleanly", () => {
    const wide = fitSizeToAspectRatio(800, 400, 36, 36);
    assert.equal(wide.widthMm, 36);
    assert.equal(wide.heightMm, 18);
    assert.equal(wide.aspectRatio, 2);

    const tall = fitSizeToAspectRatio(300, 600, 40, 30);
    assert.equal(tall.widthMm, 15);
    assert.equal(tall.heightMm, 30);

    assert.equal(normalizeRotationDeg(375), 15);
    assert.equal(normalizeRotationDeg(-190), 170);
    assert.equal(normalizeRotationDeg(0.01), 0);

    const spec = createVisualPageTemplate("blank", { id: "cover", role: "cover" });
    spec.elements.push(
      {
        id: "img-circle",
        type: "image",
        xMm: 20,
        yMm: 20,
        widthMm: 30,
        heightMm: 30,
        src: "images/logo.png",
        keepAspectRatio: true,
        opacity: 0.9,
        rotationDeg: 15,
        shape: "circle",
        borderColor: "#1E3A5F",
        borderWidthPt: 1.5,
      },
      {
        id: "img-rounded",
        type: "image",
        xMm: 70,
        yMm: 20,
        widthMm: 40,
        heightMm: 20,
        src: "images/banner.png",
        keepAspectRatio: true,
        opacity: 1,
        cornerRadiusMm: 4,
        borderColor: "#8B2635",
        borderWidthPt: 1,
      },
      {
        id: "img-pending",
        type: "image",
        xMm: 130,
        yMm: 20,
        widthMm: 30,
        heightMm: 30,
        src: "wathiqa-pending://tmp-1/logo.png",
        keepAspectRatio: true,
        opacity: 1,
      }
    );

    const coverTex = transpileVisualPageToLatex(spec);
    assert.match(coverTex, /rotate=-15/);
    assert.match(coverTex, /\\clip \(0,0\) ellipse \(15mm and 15mm\);/);
    assert.match(coverTex, /\\clip\[rounded corners=4mm\]/);
    assert.match(coverTex, /Logo \(enregistrer le \.tex\)/);
    assert.doesNotMatch(coverTex, /wathiqa-pending:/);

    // Verify real pdflatex compilation with minimal 1x1 PNG fixtures
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    );
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-cover-logo-test-"));
    try {
      fs.mkdirSync(path.join(tmpDir, ".wathiqa"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "images"), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, "images", "logo.png"), png1x1);
      fs.writeFileSync(path.join(tmpDir, "images", "banner.png"), png1x1);
      fs.writeFileSync(path.join(tmpDir, ".wathiqa", "wathiqa-page-cover.tex"), coverTex, "utf8");
      const baseDoc = [
        "\\documentclass[12pt,a4paper]{article}",
        "\\usepackage[utf8]{inputenc}",
        "\\begin{document}",
        "Body.",
        "\\end{document}",
      ].join("\n");
      const { tex } = ensureVisualPageInputInDocument(baseDoc, "cover", "cover");
      fs.writeFileSync(path.join(tmpDir, "main.tex"), tex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      const pdfStat = fs.statSync(path.join(tmpDir, "main.pdf"));
      assert.ok(pdfStat.size > 2000, "Compiled cover PDF with rotated/clipped logos should be non-empty");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
