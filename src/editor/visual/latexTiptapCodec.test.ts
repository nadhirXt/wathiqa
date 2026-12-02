import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  escapeLatexPlainText,
  latexToTiptapDoc,
  tiptapDocToLatex,
  type TiptapJsonNode,
} from "./latexTiptapCodec.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS_DIR = path.resolve(__dirname, "../../../corpus");

interface ManifestEntry {
  file: string;
  sha256: string;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

describe("Codec bidirectionnel sans perte LaTeX ↔ TipTap (T2.10)", () => {
  it("réussit 10 allers-retours strictement identiques octet par octet sur les 20 fichiers de corpus/", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(CORPUS_DIR, "manifest.json"), "utf8"),
    ) as { files: ManifestEntry[] };
    assert.equal(manifest.files.length, 20);

    for (const entry of manifest.files) {
      const rawBytes = fs.readFileSync(path.join(CORPUS_DIR, entry.file));
      assert.equal(sha256Hex(rawBytes), entry.sha256);

      const hasBom =
        rawBytes.length >= 3 &&
        rawBytes[0] === 0xef &&
        rawBytes[1] === 0xbb &&
        rawBytes[2] === 0xbf;
      const originalStr = hasBom
        ? `\uFEFF${rawBytes.subarray(3).toString("utf8")}`
        : rawBytes.toString("utf8");

      let current = originalStr;
      for (let cycle = 0; cycle < 10; cycle++) {
        const parsed = latexToTiptapDoc(current);
        assert.ok(parsed.doc.content && parsed.doc.content.length >= 1, entry.file);
        current = tiptapDocToLatex(parsed.doc, parsed.envelope);
      }

      const rebuiltBytes = Buffer.from(current, "utf8");
      assert.equal(
        Buffer.compare(rebuiltBytes, rawBytes),
        0,
        `Dérive d'octets après 10 cycles TipTap sur ${entry.file}`,
      );
      assert.equal(sha256Hex(rebuiltBytes), entry.sha256);
    }
  });

  it("préserve octet par octet les blocs complexes lors d'une édition chirurgicale sur corpus/11 et corpus/04", () => {
    const src11 = fs.readFileSync(
      path.join(CORPUS_DIR, "11-macros-personnalisees-brutes.tex"),
      "utf8",
    );
    const parsed11 = latexToTiptapDoc(src11);
    const blocks = parsed11.doc.content!;

    const paraIdx = blocks.findIndex((b) => b.type === "paragraph");
    assert.ok(paraIdx !== -1);

    // Modifier uniquement le premier nœud texte du paragraphe (en conservant `\textbf`, `\badgeStatut`, `encadrePerso`, `equation`)
    const editedPara: TiptapJsonNode = structuredClone(blocks[paraIdx]!);
    const firstText = editedPara.content?.find((n) => n.type === "text");
    assert.ok(firstText);
    firstText.text = "Paragraphe révisé en Mode Visuel Word contenant du ";

    const nextDoc: TiptapJsonNode = {
      ...parsed11.doc,
      content: blocks.map((b, idx) => (idx === paraIdx ? editedPara : b)),
    };
    const out11 = tiptapDocToLatex(nextDoc, parsed11.envelope);

    assert.ok(out11.includes("Paragraphe révisé en Mode Visuel Word contenant du \\textbf{gras}"));
    assert.ok(out11.includes("\\badgeStatut{blue}{VALIDÉ}"));
    assert.ok(out11.includes("\\begin{encadrePerso}{Hypothèse H1}"));
    assert.ok(out11.includes("\\DeclareMathOperator*{\\argmin}{arg\\,min}"));
    assert.ok(out11.includes("u^\\star = \\argmin"));

    // Vérifier aussi corpus/04 (tableaux multirow/tabularx)
    const src04 = fs.readFileSync(
      path.join(CORPUS_DIR, "04-tableaux-booktabs-multirow.tex"),
      "utf8",
    );
    const parsed04 = latexToTiptapDoc(src04);
    const titleIdx = parsed04.doc.content!.findIndex((b) => b.type === "heading");
    assert.ok(titleIdx !== -1);
    const editedHeading: TiptapJsonNode = {
      ...parsed04.doc.content![titleIdx]!,
      content: [{ type: "text", text: "Synthèse financière Q4" }],
    };
    const out04 = tiptapDocToLatex(
      {
        ...parsed04.doc,
        content: parsed04.doc.content!.map((b, i) =>
          i === titleIdx ? editedHeading : b,
        ),
      },
      parsed04.envelope,
    );
    assert.ok(out04.includes("\\section{Synthèse financière Q4}"));
    assert.ok(out04.includes("\\multirow{2}{*}{Segment}"));
    assert.ok(out04.includes("\\begin{tabularx}{\\textwidth}{l X r}"));
  });

  it("resérialise proprement tableaux Word -> booktabs, figures, listes, maths et échappements", () => {
    assert.equal(escapeLatexPlainText("50% & 100$ #1_a"), "50\\% \\& 100\\$ \\#1\\_a");

    const starter = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\section{Initial}",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToTiptapDoc(starter);

    const editedDoc: TiptapJsonNode = {
      type: "doc",
      content: [
        ...parsed.doc.content!,
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Résultat à 95% en " },
            { type: "text", text: "gras", marks: [{ type: "bold" }] },
            { type: "text", text: " avec " },
            { type: "inlineMath", attrs: { rawLatex: "$x^2$" } },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Point A" }] }],
            },
          ],
        },
        {
          type: "table",
          attrs: {
            tableStyle: "booktabs",
            wrapInTableEnv: true,
            placement: "htbp",
            caption: "Mesures",
            label: "tab:mesures",
            colAligns: "lr",
          },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Métrique", marks: [{ type: "bold" }] }],
                    },
                  ],
                },
                {
                  type: "tableHeader",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Score", marks: [{ type: "bold" }] }],
                    },
                  ],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Précision" }] }],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "98%" }] }],
                },
              ],
            },
          ],
        },
        {
          type: "figureBlock",
          attrs: {
            imagePath: "images/courbe.png",
            widthFraction: 0.8,
            caption: "Courbe de convergence",
            label: "fig:conv",
            placement: "htbp",
          },
        },
      ],
    };

    const output = tiptapDocToLatex(editedDoc, parsed.envelope);
    assert.ok(output.includes("Résultat à 95\\% en \\textbf{gras} avec $x^2$"));
    assert.ok(output.includes("\\begin{itemize}\n  \\item Point A\n\\end{itemize}"));
    assert.ok(output.includes("\\toprule"));
    assert.ok(output.includes("\\caption{Mesures}"));
    assert.ok(output.includes("98\\%"));
    assert.ok(output.includes("\\includegraphics[width=0.8\\textwidth]{images/courbe.png}"));
    assert.ok(output.includes("\\caption{Courbe de convergence}"));
  });

  it("gère \\chapter, \\part, couleurs HTML, surlignage, tailles, exposant/indice et smartBlock", () => {
    const rich = [
      "\\documentclass{report}",
      "\\begin{document}",
      "\\maketitle",
      "\\tableofcontents",
      "\\listoffigures",
      "\\listoftables",
      "\\part{Fondations}",
      "\\chapter{Chapitre Un}",
      "\\section{Détails}",
      "Texte avec \\textcolor[HTML]{DC2626}{rouge}, \\colorbox[HTML]{FEF08A}{surligné}, {\\large grand}, \\textsf{sans}, x\\textsuperscript{2} et H\\textsubscript{2}O.",
      "\\newpage",
      "\\appendix",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(rich);
    const types = parsed.doc.content!.map((b) =>
      b.type === "smartBlock" ? `smart:${b.attrs?.kind}` : `${b.type}:${b.attrs?.command ?? ""}`,
    );
    assert.ok(types.includes("smart:maketitle"));
    assert.ok(types.includes("smart:toc"));
    assert.ok(types.includes("smart:lof"));
    assert.ok(types.includes("smart:lot"));
    assert.ok(types.includes("smart:pagebreak"));
    assert.ok(types.includes("smart:appendix"));
    assert.ok(types.includes("heading:part"));
    assert.ok(types.includes("heading:chapter"));
    assert.ok(types.includes("heading:section"));

    // Vérifier qu'une édition d'un seul mot dans le paragraphe conserve toutes les marques
    const paraIdx = parsed.doc.content!.findIndex((b) => b.type === "paragraph");
    assert.ok(paraIdx !== -1);
    const modifiedDoc: TiptapJsonNode = {
      ...parsed.doc,
      content: parsed.doc.content!.map((b, idx) =>
        idx === paraIdx
          ? {
              ...b,
              content: [
                ...(b.content ?? []),
                {
                  type: "text",
                  text: " Ajout bleu.",
                  marks: [{ type: "latexTextStyle", attrs: { color: "#0f52ba", fontSize: "Large" } }],
                },
              ],
            }
          : b,
      ),
    };

    const reserialized = tiptapDocToLatex(modifiedDoc, parsed.envelope);
    assert.ok(reserialized.includes("\\textcolor[HTML]{DC2626}{rouge}"));
    assert.ok(reserialized.includes("\\colorbox[HTML]{FEF08A}{surligné}"));
    assert.ok(reserialized.includes("{\\large grand}"));
    assert.ok(reserialized.includes("\\textsf{sans}"));
    assert.ok(reserialized.includes("\\textsuperscript{2}"));
    assert.ok(reserialized.includes("\\textsubscript{2}"));
    assert.ok(reserialized.includes("{\\Large \\textcolor[HTML]{0F52BA}{ Ajout bleu.}}"));
    assert.ok(reserialized.includes("\\chapter{Chapitre Un}"));
  });
});
