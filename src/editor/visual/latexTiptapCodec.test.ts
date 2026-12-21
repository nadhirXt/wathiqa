import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureLatexPackages } from "../../../packages/transpilers/index.ts";
import {
  escapeLatexPlainText,
  latexToTiptapDoc,
  serializeVisualPlainText,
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

  it("gère en aller-retour itemize, enumerate et description (\\item[Terme]) sans perte", () => {
    const src = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{description}",
      "  \\item[LaTeX] Système de composition typographique.",
      "  \\item[\\textbf{TikZ}] Langage de dessin vectoriel $2D$.",
      "\\end{description}",
      "\\begin{enumerate}",
      "  \\item Première étape",
      "  \\item Deuxième étape",
      "\\end{enumerate}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(src);
    const descNode = (parsed.doc.content ?? []).find((n) => n.type === "descriptionList");
    assert.ok(descNode, "description environment must parse as descriptionList");
    assert.equal(descNode.content?.length, 2);

    // 1. Aller-retour sans modification strictement identique
    assert.equal(tiptapDocToLatex(parsed.doc, parsed.envelope), src);

    // 2. Édition d'un terme et ajout d'un item dans descriptionList
    const editedDoc = structuredClone(parsed.doc);
    const editedDesc = (editedDoc.content ?? []).find((n) => n.type === "descriptionList")!;
    editedDesc.content!.push({
      type: "descriptionItem",
      content: [
        { type: "descriptionTerm", content: [{ type: "text", text: "Wathiqa" }] },
        {
          type: "descriptionDetails",
          content: [{ type: "text", text: "Studio académique visuel." }],
        },
      ],
    });

    const out = tiptapDocToLatex(editedDoc, parsed.envelope);
    assert.ok(out.includes("\\begin{description}"));
    assert.ok(out.includes("  \\item[LaTeX] Système de composition typographique."));
    assert.ok(out.includes("  \\item[\\textbf{TikZ}] Langage de dessin vectoriel $2D$."));
    assert.ok(out.includes("  \\item[Wathiqa] Studio académique visuel."));
    assert.ok(out.includes("\\end{description}"));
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

  it("gère le changement de police sur sélection locale via {\\fontspec{...} ...}", () => {
    const src = [
      "\\documentclass{article}",
      "\\usepackage{fontspec}",
      "\\begin{document}",
      "Mot normal et {\\fontspec{TeX Gyre Pagella} mot en \\textbf{Pagella}}.",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(src);
    const para = parsed.doc.content!.find((b) => b.type === "paragraph");
    assert.ok(para?.content);

    const pagellaNode = para.content.find((n) => n.text === "mot en ");
    assert.ok(pagellaNode);
    const styleMark = pagellaNode.marks?.find((m) => m.type === "latexTextStyle");
    assert.equal(styleMark?.attrs?.fontFamily, "TeX Gyre Pagella");

    // Modifier un autre mot et ajouter un span avec police custom
    const editedDoc: TiptapJsonNode = {
      ...parsed.doc,
      content: parsed.doc.content!.map((b) =>
        b === para
          ? {
              ...b,
              content: [
                ...(b.content ?? []),
                {
                  type: "text",
                  text: " Extrait Termes.",
                  marks: [
                    {
                      type: "latexTextStyle",
                      attrs: { fontFamily: "TeX Gyre Termes", color: "#1E3A5F" },
                    },
                  ],
                },
              ],
            }
          : b,
      ),
    };

    const reserialized = tiptapDocToLatex(editedDoc, parsed.envelope);
    assert.ok(reserialized.includes("{\\fontspec{TeX Gyre Pagella} mot en }"));
    assert.ok(
      reserialized.includes(
        "\\textcolor[HTML]{1E3A5F}{{\\fontspec{TeX Gyre Termes}  Extrait Termes.}}",
      ),
    );
  });

  it("utilise les couleurs nommées centralisées (WathiqaPrimary) et gère les 4 modes d'image Word en aller-retour", () => {
    const src = [
      "\\documentclass{article}",
      "\\input{wathiqa-theme.tex}",
      "\\begin{document}",
      "\\textcolor{WathiqaPrimary}{Titre coloré propre}",
      "",
      "\\begin{wrapfigure}{l}{0.4\\textwidth}",
      "  \\centering",
      "  \\includegraphics[width=\\linewidth]{example-image-a}",
      "  \\caption{Figure habillée}",
      "\\end{wrapfigure}",
      "",
      "\\begin{tikzpicture}[remember picture, overlay] % wathiqa-free-figure",
      "  \\node[anchor=north west, inner sep=0pt] at ([xshift=4.5cm, yshift=-6.2cm]current page.north west) {%",
      "    \\begin{minipage}{0.35\\textwidth}",
      "      \\centering",
      "      \\includegraphics[width=\\linewidth]{example-image-b}",
      "    \\end{minipage}%",
      "  };",
      "\\end{tikzpicture}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(src, {
      nameToHex: { WathiqaPrimary: "#1E3A5F", wathiqaprimary: "#1E3A5F" },
    });

    const wrapNode = parsed.doc.content!.find(
      (n) => n.type === "figureBlock" && n.attrs?.layoutMode === "wrap",
    );
    assert.ok(wrapNode);
    assert.equal(wrapNode.attrs?.wrapSide, "l");

    const freeNode = parsed.doc.content!.find(
      (n) => n.type === "figureBlock" && n.attrs?.layoutMode === "free",
    );
    assert.ok(freeNode);
    assert.equal(freeNode.attrs?.freeXCm, 4.5);
    assert.equal(freeNode.attrs?.freeYCm, 6.2);

    // Modifier le texte coloré -> doit réémettre \textcolor{WathiqaPrimary}{...} sans [HTML]
    const edited: TiptapJsonNode = {
      ...parsed.doc,
      content: parsed.doc.content!.map((b) =>
        b.type === "paragraph"
          ? {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Nouveau texte sémantique",
                  marks: [{ type: "latexTextStyle", attrs: { color: "#1E3A5F" } }],
                },
              ],
            }
          : b,
      ),
    };

    const out = tiptapDocToLatex(edited, parsed.envelope, {
      hexToNamedColor: { "1E3A5F": "WathiqaPrimary" },
    });
    assert.ok(out.includes("\\textcolor{WathiqaPrimary}{Nouveau texte sémantique}"));
    assert.equal(out.includes("\\textcolor[HTML]"), false);
  });

  it("n'échappe jamais \\ en \\textbackslash\\{\\}, conserve \\LaTeX en mode hybride, gère \\part.. \\subparagraph* + \\addcontentsline et compile avec pdflatex", () => {
    assert.equal(escapeLatexPlainText("\\"), "\\textbackslash{}");
    assert.equal(escapeLatexPlainText("a\\b"), "a\\textbackslash{}b");

    assert.equal(
      serializeVisualPlainText("Document écrit en \\LaTeX avec 50% de succès"),
      "Document écrit en \\LaTeX{} avec 50\\% de succès",
    );
    assert.equal(
      serializeVisualPlainText("Texte \\textbf{gras} et \\today."),
      "Texte \\textbf{gras} et \\today.",
    );

    const starter = [
      "\\documentclass[12pt,a4paper]{article}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\begin{document}",
      "\\tableofcontents",
      "\\part*{Préface}",
      "\\addcontentsline{toc}{part}{Préface}",
      "\\section*{Remerciements}",
      "\\addcontentsline{toc}{section}{Remerciements}",
      "\\subparagraph*{Note finale}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(starter);
    assert.equal(tiptapDocToLatex(parsed.doc, parsed.envelope), starter);

    const headings = (parsed.doc.content ?? []).filter((n) => n.type === "heading");
    assert.equal(headings.length, 3);
    assert.equal(headings[0]!.attrs?.command, "part");
    assert.equal(headings[0]!.attrs?.starred, true);
    assert.equal(headings[0]!.attrs?.addToToc, true);
    assert.equal(headings[1]!.attrs?.command, "section");
    assert.equal(headings[1]!.attrs?.addToToc, true);
    assert.equal(headings[2]!.attrs?.command, "subparagraph");
    assert.equal(headings[2]!.attrs?.starred, true);
    assert.equal(headings[2]!.attrs?.addToToc, undefined);

    // Édition visuelle avec \LaTeX tapé directement, code inline, et bloc TikZ libre
    const editedDoc: TiptapJsonNode = {
      type: "doc",
      content: [
        ...parsed.doc.content!,
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Rédigé avec \\LaTeX et " },
            { type: "text", text: "\\LaTeX", marks: [{ type: "code" }] },
            { type: "text", text: " en code." },
          ],
        },
        {
          type: "rawLatexBlock",
          attrs: {
            envName: "tikzpicture",
            rawLatex: [
              "% wathiqa:free-raw-tikz-begin x=12 y=6 layer=front",
              "\\AddToShipoutPictureFG*{%",
              "  \\AtPageUpperLeft{%",
              "    \\put(\\LenToUnit{12cm},\\LenToUnit{-6cm}){%",
              "      \\raisebox{-\\height}{%",
              "\\begin{tikzpicture}",
              "  \\draw[thick, blue] (0,0) rectangle (2,1);",
              "\\end{tikzpicture}",
              "      }%",
              "    }%",
              "  }%",
              "}",
              "% wathiqa:free-raw-tikz-end",
            ].join("\n"),
          },
        },
      ],
    };

    const compiledTex = ensureLatexPackages(
      tiptapDocToLatex(editedDoc, parsed.envelope),
      ["tikz", "eso-pic"],
    );
    assert.ok(compiledTex.includes("Rédigé avec \\LaTeX{} et \\texttt{\\textbackslash{}LaTeX} en code."));
    assert.equal(compiledTex.includes("\\{}LaTeX"), false);

    // Aller-retour du bloc free-raw-tikz
    const reparsed = latexToTiptapDoc(compiledTex);
    const rawTikzNode = (reparsed.doc.content ?? []).find(
      (n) => n.type === "rawLatexBlock" && n.attrs?.envName === "tikzpicture",
    );
    assert.ok(rawTikzNode);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-codec-pdflatex-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "main.tex"), compiledTex, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "main.pdf")).size > 5_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("préserve en round-trip sans diff \\vspace, \\vfill, \\hspace/\\quad/\\hfill et les directives bibliographiques groupées", () => {
    const sample = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\vspace{1cm}",
      "",
      "Un\\hspace{1cm}texte\\quad avec\\hfill espacement.",
      "",
      "\\vfill",
      "",
      "\\nocite{*}",
      "\\bibliographystyle{apalike}",
      "\\bibliography{references}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(sample);
    const blocks = parsed.doc.content ?? [];
    assert.ok(blocks.some((b) => b.type === "smartBlock" && b.attrs?.kind === "vspace" && b.attrs?.rawLatex === "\\vspace{1cm}"));
    assert.ok(blocks.some((b) => b.type === "smartBlock" && b.attrs?.kind === "vspace" && b.attrs?.rawLatex === "\\vfill"));
    const bibNode = blocks.find((b) => b.type === "smartBlock" && b.attrs?.kind === "bibliography");
    assert.ok(bibNode);
    assert.equal(
      bibNode.attrs?.rawLatex,
      "\\nocite{*}\n\\bibliographystyle{apalike}\n\\bibliography{references}",
    );

    const rebuilt = tiptapDocToLatex(parsed.doc, parsed.envelope);
    assert.equal(rebuilt, sample);
  });

  it("préserve en round-trip \\pagenumbering groupé avec \\setcounter{page} sans toucher secnumdepth", () => {
    const sample = [
      "\\documentclass{report}",
      "\\begin{document}",
      "\\pagenumbering{roman}",
      "\\setcounter{page}{2}",
      "",
      "\\setcounter{secnumdepth}{3}",
      "",
      "\\pagenumbering{arabic}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsed = latexToTiptapDoc(sample);
    const blocks = parsed.doc.content ?? [];
    assert.ok(
      blocks.some(
        (b) =>
          b.type === "smartBlock" &&
          b.attrs?.kind === "pagenumbering" &&
          b.attrs?.rawLatex === "\\pagenumbering{roman}\n\\setcounter{page}{2}",
      ),
    );
    assert.ok(
      blocks.some(
        (b) =>
          b.type === "rawLatexBlock" &&
          b.attrs?.rawLatex === "\\setcounter{secnumdepth}{3}",
      ),
    );
    assert.equal(tiptapDocToLatex(parsed.doc, parsed.envelope), sample);
  });

  it("émet \\phantomsection avant \\addcontentsline uniquement lorsque hyperref est chargé", () => {
    const withHyperref = [
      "\\documentclass[12pt,a4paper]{report}",
      "\\usepackage[utf8]{inputenc}",
      "\\usepackage[T1]{fontenc}",
      "\\usepackage{hyperref}",
      "\\begin{document}",
      "\\tableofcontents",
      "\\part*{Avant-propos}",
      "\\chapter*{Introduction générale}",
      "\\section*{Remerciements}",
      "\\subparagraph*{Note finale}",
      "\\end{document}",
      "",
    ].join("\n");

    const parsedWith = latexToTiptapDoc(withHyperref);
    const editedWith: TiptapJsonNode = {
      type: "doc",
      content: (parsedWith.doc.content ?? []).map((b) =>
        b.type === "heading"
          ? { ...b, attrs: { ...b.attrs, addToToc: true } }
          : b,
      ),
    };
    const outWith = tiptapDocToLatex(editedWith, parsedWith.envelope);
    assert.ok(outWith.includes("\\part*{Avant-propos}\n\\phantomsection\n\\addcontentsline{toc}{part}{Avant-propos}"));
    assert.ok(outWith.includes("\\chapter*{Introduction générale}\n\\phantomsection\n\\addcontentsline{toc}{chapter}{Introduction générale}"));
    assert.ok(outWith.includes("\\section*{Remerciements}\n\\phantomsection\n\\addcontentsline{toc}{section}{Remerciements}"));
    assert.ok(outWith.includes("\\subparagraph*{Note finale}\n\\phantomsection\n\\addcontentsline{toc}{subparagraph}{Note finale}"));

    const withoutHyperref = withHyperref.replace("\\usepackage{hyperref}\n", "% \\usepackage{hyperref}\n");
    const parsedWithout = latexToTiptapDoc(withoutHyperref);
    const editedWithout: TiptapJsonNode = {
      type: "doc",
      content: (parsedWithout.doc.content ?? []).map((b) =>
        b.type === "heading"
          ? { ...b, attrs: { ...b.attrs, addToToc: true } }
          : b,
      ),
    };
    const outWithout = tiptapDocToLatex(editedWithout, parsedWithout.envelope);
    assert.equal(outWithout.includes("\\phantomsection"), false);
    assert.ok(outWithout.includes("\\section*{Remerciements}\n\\addcontentsline{toc}{section}{Remerciements}"));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-phantom-pdflatex-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "main.tex"), outWith, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "main.pdf")).size > 5_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("évite tout \\\\ sur ligne vide (leading/sole/consecutive/trailing hardBreak) et compile sous pdflatex", () => {
    const baseSrc = "\\documentclass{article}\n\\begin{document}\nBonjour\n\\end{document}\n";
    const parsed = latexToTiptapDoc(baseSrc);
    const editedDoc = {
      ...parsed.doc,
      content: [
        {
          type: "paragraph",
          content: [{ type: "hardBreak" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "hardBreak" },
            { type: "text", text: "Ligne 1" },
            { type: "hardBreak" },
            { type: "hardBreak" },
            { type: "text", text: "Ligne 2" },
            { type: "hardBreak" },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A" },
            { type: "hardBreak" },
            { type: "text", text: "B" },
          ],
        },
      ],
    };
    const out = tiptapDocToLatex(editedDoc, parsed.envelope);
    assert.ok(out.includes("A\\\\\nB"));
    assert.ok(out.includes("\\par\\vspace{0.6em}\n"));
    assert.equal(out.includes("Ligne 2\\\\"), false);
    assert.equal(/^\s*\\\\/m.test(out), false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wathiqa-hardbreak-pdflatex-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "main.tex"), out, "utf8");
      execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "main.tex"], {
        cwd: tmpDir,
        stdio: "pipe",
      });
      assert.ok(fs.statSync(path.join(tmpDir, "main.pdf")).size > 3_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
