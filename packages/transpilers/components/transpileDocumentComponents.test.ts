import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createThemePreset,
  defaultCodeBlocksComponent,
  defaultEquationsBibComponent,
  defaultQuotesFootnotesComponent,
  defaultTablesComponent,
  defaultTocComponent,
  evaluateAcademicTypographyAdvice,
  generateProLatexStarterDocument,
  parseThemeConfig,
  serializeThemeConfig,
  transpileLocalComponentSnippet,
  transpileThemeToLatex,
  type WathiqaThemeConfig,
} from "../index.ts";

describe("transpileDocumentComponents & Pro Starter", () => {
  it("round-trips all 5 component groups in WathiqaThemeConfig and compiles cleanly on pdflatex without package clashes", () => {
    const cfg: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      documentKind: "report",
      callouts: {
        enabled: true,
        borderRadiusMm: 2,
        ruleWidthPt: 0.8,
        borderStyle: "framed",
      },
      components: {
        toc: {
          ...defaultTocComponent(),
          enabled: true,
          tocDepth: 2,
          secNumDepth: 3,
          dottedLeaders: false,
          customTocTitle: "Sommaire Général",
        },
        tables: {
          ...defaultTablesComponent(),
          enabled: true,
          rowStretch: 1.35,
          colSepPt: 8,
          topBottomRulePt: 1.1,
          midRulePt: 0.6,
          ruleColor: "#1E3A5F",
        },
        codeBlocks: {
          ...defaultCodeBlocksComponent(),
          enabled: true,
          backgroundColor: "#F8FAFC",
          borderColor: "#1E3A5F",
          frameStyle: "single",
          showLineNumbers: true,
        },
        quotesAndFootnotes: {
          ...defaultQuotesFootnotesComponent(),
          enabled: true,
          quoteStyle: "left-bar",
          quoteAccentColor: "#8B2635",
          abstractStyle: "framed",
          footnoteRuleWidthFraction: 0.5,
          footnoteRuleColor: "#64748B",
        },
        equationsAndBib: {
          ...defaultEquationsBibComponent(),
          enabled: true,
          equationNumbering: "by-chapter",
          displayMathSkipPt: 12,
          boxedKeyEquationColor: "#0F52BA",
          bibStyle: "alpha",
        },
      },
    };

    const parsed = parseThemeConfig(serializeThemeConfig(cfg));
    assert.equal(parsed.components?.toc?.customTocTitle, "Sommaire Général");
    assert.equal(parsed.components?.tables?.rowStretch, 1.35);
    assert.equal(parsed.components?.codeBlocks?.frameStyle, "single");
    assert.equal(parsed.components?.quotesAndFootnotes?.quoteStyle, "left-bar");
    assert.equal(parsed.components?.equationsAndBib?.equationNumbering, "by-chapter");

    const themeOut = transpileThemeToLatex(parsed);
    assert.match(themeOut.texBody, /\\setcounter\{tocdepth\}\{2\}/);
    assert.match(themeOut.texBody, /\\renewcommand\{\\arraystretch\}\{1\.35\}/);
    assert.match(themeOut.texBody, /\\lstset\{/);
    assert.match(themeOut.texBody, /\\renewenvironment\{quote\}/);
    assert.match(themeOut.texBody, /\\numberwithin\{equation\}\{chapter\}/);

    const starterTex = generateProLatexStarterDocument({
      docClass: "report",
      baseFontSizePt: 12,
      sidedness: "twoside",
      columns: "onecolumn",
      paper: "a4paper",
      lang: "fr",
      title: "Architecture Académique Complète",
      subtitle: "Validation de tous les composants LaTeX",
      author: "Nadhir",
      institution: "Université — Faculté des Sciences",
      includeVisualCover: false,
      includeAbstract: true,
      includeToc: true,
      includeLofLot: true,
      includeSampleStructure: true,
      includeSampleComponents: true,
      includeBibliography: true,
      includeAppendices: true,
    });

    const localCode = transpileLocalComponentSnippet({
      kind: "code",
      language: "Python",
      accentColor: "#8B2635",
      backgroundColor: "#FFFDF7",
    });
    const localEq = transpileLocalComponentSnippet({
      kind: "boxed-equation",
      accentColor: "#0F52BA",
    });

    const fullDoc = starterTex.replace(
      "\\end{document}",
      `${localCode.latex}\n\n${localEq.latex}\n\\end{document}`,
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-comp-test-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "wathiqa-theme.tex"), themeOut.texWithHeader, "utf8");
      fs.writeFileSync(path.join(tmpDir, "main.tex"), fullDoc, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      const stat = fs.statSync(path.join(tmpDir, "main.pdf"));
      assert.ok(stat.size > 10_000, "Compiled PDF should contain all components");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("evaluates non-blocking typographic contrast & margin advice accurately", () => {
    const lowContrast: WathiqaThemeConfig = {
      ...createThemePreset("latex-classic"),
      customMarginsEnabled: true,
      marginsCm: { top: 1.0, bottom: 1.0, left: 1.0, right: 1.0 },
      colorOverrides: {
        pageBackground: "#F1F5F9",
        bodyText: "#94A3B8",
      },
    };
    const advice = evaluateAcademicTypographyAdvice(lowContrast);
    assert.ok(advice.some((a) => a.id === "low-body-contrast"));
    assert.ok(advice.some((a) => a.id === "narrow-margins"));
  });
});
