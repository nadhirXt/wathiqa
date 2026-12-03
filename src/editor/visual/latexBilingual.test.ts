import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createThemePreset,
  transpileThemeToLatex,
} from "../../../packages/transpilers/index.ts";
import {
  analyzeDocumentLanguages,
  detectTextScriptDirection,
  stripManagedBilingualPreamble,
  syncBilingualPreamble,
} from "./latexBilingual.ts";
import { prepareDocumentForTheme } from "../../themeClient.ts";
import {
  latexToTiptapDoc,
  tiptapDocToLatex,
  type TiptapJsonNode,
} from "./latexTiptapCodec.ts";

describe("Détection et rédaction bilingue FR/EN/AR (T2.12)", () => {
  it("détecte la direction par premier caractère fort en ignorant ponctuation et commandes", () => {
    assert.equal(detectTextScriptDirection("مرحبا بالعالم"), "rtl");
    assert.equal(detectTextScriptDirection("Bonjour le monde"), "ltr");
    assert.equal(detectTextScriptDirection("12. — مرحبا بكم"), "rtl");
    assert.equal(detectTextScriptDirection("\\textbf{مرحبا}"), "rtl");
    assert.equal(detectTextScriptDirection("\\emph{Le mot} مرحبا"), "ltr");
    assert.equal(detectTextScriptDirection("مرحبا hello world"), "rtl");
    assert.equal(detectTextScriptDirection("   12345   "), "ltr");
  });

  it("analyse les proportions FR/EN/AR, le bloc géré et les configurations manuelles", () => {
    const frMain = `\\documentclass{article}
\\begin{document}
Voici une longue introduction en français pour tester la langue dominante avec le mot مرحبا.
\\end{document}
`;
    const statsFr = analyzeDocumentLanguages(frMain);
    assert.equal(statsFr.hasArabic, true);
    assert.equal(statsFr.dominantLang, "french");
    assert.equal(statsFr.effectiveMainLang, "french");
    assert.equal(statsFr.hasManagedBlock, false);
    assert.equal(statsFr.usesThemeInput, false);

    const arMain = `\\documentclass{article}
\\begin{document}
هذا نص عربي طويل يوضح أن اللغة العربية هي اللغة الأساسية في هذا المستند العلمي المميز مع كلمة France.
\\end{document}
`;
    const statsAr = analyzeDocumentLanguages(arMain);
    assert.equal(statsAr.hasArabic, true);
    assert.equal(statsAr.dominantLang, "arabic");

    const frIntroPlusLongArabic = `\\documentclass{article}
\\title{Nouveau document Wathiqa}
\\begin{document}
\\section{Introduction}
Écrivez votre contenu ici. سشيشسيسشييسشييسشيسشيسشيسشيسشيسشيسشسشيسشيسشيسشيسشي سشيشسيسشييسشي
\\end{document}
`;
    const statsFrIntro = analyzeDocumentLanguages(frIntroPlusLongArabic);
    assert.equal(statsFrIntro.hasArabic, true);
    assert.equal(statsFrIntro.dominantLang, "french");

    const arTitled = `\\documentclass{article}
\\title{تقرير علمي}
\\begin{document}
\\section{مقدمة}
هذا نص عربي رئيسي مع كلمة France.
\\end{document}
`;
    assert.equal(analyzeDocumentLanguages(arTitled).dominantLang, "arabic");

    const commentedOnly = `\\documentclass{article}
% تعليق باللغة العربية فقط
\\begin{document}
Texte français sans arabe actif.
\\end{document}
`;
    assert.equal(analyzeDocumentLanguages(commentedOnly).hasArabic, false);

    const themed = `\\documentclass{article}
\\input{wathiqa-theme.tex}
\\begin{document}
مرحبا
\\end{document}
`;
    assert.equal(analyzeDocumentLanguages(themed).usesThemeInput, true);

    const manualBabel = `\\documentclass{article}
\\usepackage[french,bidi=basic]{babel}
\\begin{document}
مرحبا
\\end{document}
`;
    assert.equal(analyzeDocumentLanguages(manualBabel).hasCustomLangSetup, true);
  });

  it("injecte le préambule LuaLaTeX onchar=ids fonts de manière idempotente et respecte BOM/CRLF", () => {
    const baseCrlf =
      "\uFEFF\\documentclass{article}\r\n" +
      "\\begin{document}\r\n" +
      "Introduction française avec une citation عربية قصيرة.\r\n" +
      "\\end{document}\r\n";

    const synced1 = syncBilingualPreamble(baseCrlf, {
      mode: "auto",
      arabicFont: "Amiri",
      latinFont: "FreeSerif",
      digits: "western",
    });
    assert.equal(synced1.startsWith("\uFEFF"), true);
    assert.equal(synced1.includes("\r\n"), true);
    assert.equal(synced1.includes("% [wathiqa-lang:start]"), true);
    assert.equal(synced1.includes("% [wathiqa-lang:end]"), true);
    assert.equal(synced1.includes("onchar=ids fonts"), true);
    assert.equal(synced1.includes("Renderer=HarfBuzz"), true);
    assert.equal(synced1.includes("{Amiri}"), true);
    assert.equal(synced1.includes("\\babelprovide[import, main, onchar=ids fonts]{french}"), true);
    assert.equal(synced1.includes("\\babelprovide[import, onchar=ids fonts]{arabic}"), true);

    const synced2 = syncBilingualPreamble(synced1, {
      mode: "auto",
      arabicFont: "Amiri",
      latinFont: "FreeSerif",
      digits: "western",
    });
    assert.equal(synced2, synced1);

    const forcedArabicEastern = syncBilingualPreamble(synced1, {
      mode: "arabic",
      arabicFont: "Noto Naskh Arabic",
      digits: "eastern",
    });
    assert.equal(
      forcedArabicEastern.includes(
        "\\babelprovide[import, main, onchar=ids fonts, maparabic]{arabic}",
      ),
      true,
    );
    assert.equal(
      forcedArabicEastern.includes("{Noto Naskh Arabic}"),
      true,
    );

    const manualPolyglossia = `\\documentclass{article}
\\usepackage{polyglossia}
\\setmainlanguage{french}
\\setotherlanguage{arabic}
\\begin{document}
مرحبا
\\end{document}
`;
    assert.equal(
      syncBilingualPreamble(manualPolyglossia, { mode: "auto", arabicFont: "Amiri" }),
      manualPolyglossia,
    );

    const existingFrenchBabel = `\\documentclass[12pt]{article}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[french]{babel}
\\begin{document}
Bonjour مرحبا
\\end{document}
`;
    const enriched1 = syncBilingualPreamble(existingFrenchBabel, {
      mode: "auto",
      arabicFont: "Amiri",
    });
    assert.equal(
      enriched1.includes("\\PassOptionsToPackage{bidi=basic, provide=*}{babel}"),
      true,
    );
    assert.equal(
      enriched1.includes("\\babelprovide[import, onchar=ids fonts]{arabic}"),
      true,
    );
    assert.equal(
      (enriched1.match(/\\usepackage[^\n]*\{babel\}/g) ?? []).length,
      1,
    );
    assert.equal(
      syncBilingualPreamble(enriched1, { mode: "auto", arabicFont: "Amiri" }),
      enriched1,
    );

    const themedPrepared = prepareDocumentForTheme(synced1, {
      injectInput: true,
      documentKind: "article",
    });
    assert.equal(themedPrepared.includes("[wathiqa-lang:start]"), false);
    assert.equal(themedPrepared.includes("\\input{wathiqa-theme.tex}"), true);
    assert.equal(stripManagedBilingualPreamble(enriched1).includes("[wathiqa-lang:pass]"), false);

    const themedDoc = `\\documentclass{article}
\\input{wathiqa-theme.tex}
\\begin{document}
مرحبا
\\end{document}
`;
    assert.equal(
      syncBilingualPreamble(themedDoc, { mode: "auto", arabicFont: "Amiri" }),
      themedDoc,
    );
  });

  it("gère nativement otherlanguage et préserve le texte mixte UTF-8 sans \\ar{} dans le codec TipTap", () => {
    const src = `\\documentclass{article}
% [wathiqa-lang:start]
\\usepackage[bidi=basic]{babel}
\\babelprovide[import, main, onchar=ids fonts]{french}
\\babelprovide[import, onchar=ids fonts]{arabic}
% [wathiqa-lang:end]
\\begin{document}
Premier paragraphe intact en français avec \\alpha + 1.

\\begin{otherlanguage}{arabic}
مرحبا بالعالم
\\end{otherlanguage}
\\end{document}
`;
    const parsed = latexToTiptapDoc(src);
    assert.equal(parsed.envelope.supportsBabelBidi, true);
    const blocks = parsed.doc.content ?? [];
    assert.equal(blocks.length, 2);
    assert.equal(blocks[0]?.type, "paragraph");
    assert.equal(blocks[1]?.type, "paragraph");
    assert.equal(blocks[1]?.attrs?.dir, "rtl");
    assert.equal(blocks[1]?.attrs?.blockLang, "arabic");

    // Sans modification : aller-retour identique octet par octet
    assert.equal(tiptapDocToLatex(parsed.doc, parsed.envelope), src);

    // Modification uniquement du 2e bloc : le 1er bloc intact garde son origRaw exact
    const editedArabic: TiptapJsonNode = {
      type: "doc",
      content: [
        blocks[0]!,
        {
          ...blocks[1]!,
          attrs: { ...(blocks[1]!.attrs ?? {}), dir: "rtl" },
          content: [{ type: "text", text: "مرحبا من جديد" }],
        },
      ],
    };
    const outEdited = tiptapDocToLatex(editedArabic, parsed.envelope);
    assert.equal(
      outEdited.includes("Premier paragraphe intact en français avec \\alpha + 1."),
      true,
    );
    assert.equal(
      outEdited.includes("\\begin{otherlanguage}{arabic}\nمرحبا من جديد\n\\end{otherlanguage}"),
      true,
    );

    // Phrase mixte FR+AR : reste en UTF-8 propre sans balise \ar{}
    const mixedAdded: TiptapJsonNode = {
      type: "doc",
      content: [
        blocks[0]!,
        {
          type: "paragraph",
          attrs: { dir: "ltr" },
          content: [{ type: "text", text: "Le terme مرحبا est arabe." }],
        },
      ],
    };
    const outMixed = tiptapDocToLatex(mixedAdded, parsed.envelope, {
      mainDocumentLang: "french",
    });
    assert.equal(outMixed.includes("Le terme مرحبا est arabe."), true);
    assert.equal(outMixed.includes("\\ar{"), false);
    assert.equal(outMixed.includes("\\foreignlanguage"), false);

    // Document français neuf : l'ajout d'un paragraphe arabe enveloppe directement en otherlanguage
    const freshFr = `\\documentclass{article}
\\begin{document}
Texte français initial.
\\end{document}
`;
    const parsedFresh = latexToTiptapDoc(freshFr);
    assert.equal(parsedFresh.envelope.supportsBabelBidi, true);
    const withNewArabic: TiptapJsonNode = {
      type: "doc",
      content: [
        parsedFresh.doc.content![0]!,
        {
          type: "paragraph",
          attrs: { dir: "rtl" },
          content: [{ type: "text", text: "فقرة عربية جديدة" }],
        },
      ],
    };
    const outFresh = tiptapDocToLatex(withNewArabic, parsedFresh.envelope, {
      mainDocumentLang: "french",
    });
    assert.equal(outFresh.includes("Texte français initial."), true);
    assert.equal(
      outFresh.includes("\\begin{otherlanguage}{arabic}\nفقرة عربية جديدة\n\\end{otherlanguage}"),
      true,
    );
  });

  it("génère onchar=ids fonts et maparabic dans transpileThemeToLatex quand autoScriptDetect est activé", () => {
    const base = createThemePreset("academic");
    const tr = transpileThemeToLatex({
      ...base,
      languages: {
        main: "french",
        secondary: ["arabic"],
        autoScriptDetect: true,
        arabicDigits: "eastern",
      },
    });
    assert.equal(tr.texWithHeader.includes("onchar=ids fonts"), true);
    assert.equal(tr.texWithHeader.includes("maparabic"), true);
    assert.equal(tr.texWithHeader.includes("Renderer=HarfBuzz"), true);
  });

  it("compile réellement un document mixte FR+AR généré via LuaLaTeX (onchar=ids fonts)", (t) => {
    const hasLua = spawnSync("lualatex", ["--version"], { encoding: "utf8" });
    if (hasLua.status !== 0) {
      t.skip("lualatex indisponible sur cette machine");
      return;
    }

    const baseDoc = `\\documentclass[12pt,a4paper]{article}
\\begin{document}
Introduction française sans arabe pour le moment.
\\end{document}
`;
    const parsed = latexToTiptapDoc(baseDoc);
    const updatedDoc: TiptapJsonNode = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { dir: "ltr" },
          content: [{ type: "text", text: "Le mot مرحبا est détecté dans la même phrase." }],
        },
        {
          type: "paragraph",
          attrs: { dir: "rtl" },
          content: [{ type: "text", text: "هذا سطر عربي كامل داخل الوثيقة." }],
        },
      ],
    };
    const bodyTex = tiptapDocToLatex(updatedDoc, parsed.envelope, {
      mainDocumentLang: "french",
    });
    const finalTex = syncBilingualPreamble(bodyTex, {
      mode: "auto",
      arabicFont: "Amiri",
      latinFont: "FreeSerif",
      digits: "western",
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-bidi-"));
    try {
      const texPath = path.join(tmpDir, "bilingual_test.tex");
      fs.writeFileSync(texPath, finalTex, "utf8");
      const res = spawnSync(
        "lualatex",
        ["-interaction=nonstopmode", "-halt-on-error", "bilingual_test.tex"],
        { cwd: tmpDir, encoding: "utf8", timeout: 60_000 },
      );
      assert.equal(
        res.status,
        0,
        `lualatex a échoué (status=${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
      const pdfBytes = fs.readFileSync(path.join(tmpDir, "bilingual_test.pdf"));
      assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-");
      const logContent = fs.readFileSync(path.join(tmpDir, "bilingual_test.log"), "utf8");
      assert.equal(logContent.includes("Missing character:"), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("laisse un paragraphe mixte FR+AR en LTR dans TipTap et compile un .tex [french]{babel} existant avec arabe via LuaLaTeX", (t) => {
    const mixedSrc = `\\documentclass{article}
\\begin{document}
Écrivez votre contenu ici. مرحبا بكم
\\end{document}
`;
    const parsedMixed = latexToTiptapDoc(mixedSrc);
    const pNode = parsedMixed.doc.content?.[0];
    assert.equal(pNode?.type, "paragraph");
    assert.notEqual(pNode?.attrs?.dir, "rtl");

    const hasLua = spawnSync("lualatex", ["--version"], { encoding: "utf8" });
    if (hasLua.status !== 0) {
      t.skip("lualatex indisponible sur cette machine");
      return;
    }

    const legacyFrBabel = `\\documentclass[12pt,a4paper]{article}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[french]{babel}
\\begin{document}
\\section{Introduction}
Voici une phrase française avec مرحبا au milieu.
\\end{document}
`;
    const enriched = syncBilingualPreamble(legacyFrBabel, {
      mode: "auto",
      arabicFont: "Amiri",
      latinFont: "FreeSerif",
      digits: "western",
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-legacy-fr-"));
    try {
      const texPath = path.join(tmpDir, "legacy_fr.tex");
      fs.writeFileSync(texPath, enriched, "utf8");
      const res = spawnSync(
        "lualatex",
        ["-interaction=nonstopmode", "-halt-on-error", "legacy_fr.tex"],
        { cwd: tmpDir, encoding: "utf8", timeout: 60_000 },
      );
      assert.equal(
        res.status,
        0,
        `lualatex sur legacy_fr.tex a échoué:\n${res.stdout}\n${res.stderr}`,
      );
      const pdfPath = path.join(tmpDir, "legacy_fr.pdf");
      assert.equal(fs.readFileSync(pdfPath).subarray(0, 5).toString("ascii"), "%PDF-");
      const logTxt = fs.readFileSync(path.join(tmpDir, "legacy_fr.log"), "utf8");
      assert.equal(logTxt.includes("Missing character:"), false);
      const pdftxt = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
      if (pdftxt.status === 0) {
        assert.equal(/[\u0600-\u06FF]/.test(pdftxt.stdout), true);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
