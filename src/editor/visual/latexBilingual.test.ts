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
  syncBilingualPreamble,
} from "./latexBilingual.ts";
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

    const manualDoc = `\\documentclass{article}
\\usepackage[french]{babel}
\\begin{document}
مرحبا
\\end{document}
`;
    assert.equal(
      syncBilingualPreamble(manualDoc, { mode: "auto", arabicFont: "Amiri" }),
      manualDoc,
    );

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
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
