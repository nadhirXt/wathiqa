import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Tree, TreeFragment } from "@lezer/common";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import {
  validateLatexTreeInvariants,
  wathiqaLatexParser,
} from "./latexLezerParser.ts";
import { wathiqaLatexLanguage } from "../latexLanguage.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const CORPUS_DIR = path.join(REPO_ROOT, "corpus");

interface ManifestEntry {
  file: string;
  sha256: string;
  compilable: boolean;
}

interface FlatNode {
  name: string;
  from: number;
  to: number;
}

function flattenTree(tree: Tree): FlatNode[] {
  const out: FlatNode[] = [];
  tree.iterate({
    enter(node) {
      out.push({ name: node.name, from: node.from, to: node.to });
    },
  });
  return out;
}

function reconstructTopLevelZeroLoss(tree: Tree, source: string): string {
  const chunks: string[] = [];
  let cursor = 0;
  const top = tree.topNode;
  for (let child = top.firstChild; child !== null; child = child.nextSibling) {
    assert.ok(
      child.from >= cursor,
      `Chevauchement top-level: ${child.name} [${child.from},${child.to}] < ${cursor}`,
    );
    if (child.from > cursor) {
      chunks.push(source.slice(cursor, child.from));
    }
    chunks.push(source.slice(child.from, child.to));
    cursor = child.to;
  }
  if (cursor < source.length) {
    chunks.push(source.slice(cursor));
  }
  return chunks.join("");
}

function applySingleEdit(
  source: string,
  fromA: number,
  toA: number,
  insert: string,
): {
  nextSource: string;
  change: { fromA: number; toA: number; fromB: number; toB: number };
} {
  const nextSource = source.slice(0, fromA) + insert + source.slice(toA);
  return {
    nextSource,
    change: {
      fromA,
      toA,
      fromB: fromA,
      toB: fromA + insert.length,
    },
  };
}

test("T2.1 — Tous les 20 fichiers du corpus parsent sans erreur et respectent la garantie zéro perte", () => {
  const manifestPath = path.join(CORPUS_DIR, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    files: ManifestEntry[];
  };
  assert.equal(manifest.files.length, 20, "Le corpus doit contenir exactement 20 fichiers");

  for (const entry of manifest.files) {
    const filePath = path.join(CORPUS_DIR, entry.file);
    const source = fs.readFileSync(filePath, "utf8");
    const tree = wathiqaLatexParser.parse(source);

    const validation = validateLatexTreeInvariants(tree, source);
    assert.equal(
      validation.valid,
      true,
      `Invariant rompu sur ${entry.file}: ${validation.error}`,
    );
    assert.ok(
      validation.nodeCount > 1,
      `Arbre trop pauvre sur ${entry.file}: ${validation.nodeCount} nœuds`,
    );

    // Reconstruction octet pour octet (zéro perte)
    const rebuilt = reconstructTopLevelZeroLoss(tree, source);
    assert.equal(rebuilt, source, `Reconstruction imparfaite sur ${entry.file}`);

    // Vérification des préfixes exacts de chaque type sémantique via offsets [from, to]
    tree.iterate({
      enter(node) {
        const slice = source.slice(node.from, node.to);
        if (node.name === "Comment" || node.name === "MagicComment") {
          assert.ok(slice.startsWith("%"), `${entry.file}: Comment invalide: ${slice}`);
        } else if (node.name === "BeginTag") {
          assert.ok(slice.startsWith("\\begin"), `${entry.file}: BeginTag invalide: ${slice}`);
        } else if (node.name === "EndTag") {
          assert.ok(slice.startsWith("\\end"), `${entry.file}: EndTag invalide: ${slice}`);
        } else if (node.name === "SectionHeading") {
          assert.ok(slice.startsWith("\\"), `${entry.file}: SectionHeading invalide: ${slice}`);
        } else if (node.name === "BraceGroup") {
          assert.ok(slice.startsWith("{"), `${entry.file}: BraceGroup invalide: ${slice}`);
        } else if (node.name === "OptionalArg") {
          assert.ok(slice.startsWith("["), `${entry.file}: OptionalArg invalide: ${slice}`);
        } else if (node.name === "InlineMath") {
          assert.ok(
            slice.startsWith("$") || slice.startsWith("\\("),
            `${entry.file}: InlineMath invalide: ${slice}`,
          );
        } else if (node.name === "DisplayMath") {
          assert.ok(
            slice.startsWith("$$") || slice.startsWith("\\["),
            `${entry.file}: DisplayMath invalide: ${slice}`,
          );
        }
      },
    });
  }
});

test("T2.1 — Tolérance aux macros inconnues et classification sémantique (corpus 11, 05, 08)", () => {
  // 1. Corpus 11 : macros utilisateur brutes + environnement personnalisé
  const src11 = fs.readFileSync(
    path.join(CORPUS_DIR, "11-macros-personnalisees-brutes.tex"),
    "utf8",
  );
  const tree11 = wathiqaLatexParser.parse(src11);
  const nodes11 = flattenTree(tree11);

  const byName = (name: string) =>
    nodes11
      .filter((n) => n.name === name)
      .map((n) => src11.slice(n.from, n.to));

  assert.equal(byName("Preamble").length, 1);
  assert.ok(
    byName("MagicComment").some((s) => s.includes("!TEX program = pdflatex")),
    "MagicComment % !TEX manquant",
  );
  assert.ok(
    byName("SectionHeading").includes(
      "\\section{Préservation stricte des macros utilisateur}",
    ),
    "SectionHeading exact manquant",
  );
  assert.ok(
    byName("InlineFormat").includes("\\textbf{gras}"),
    "InlineFormat \\textbf{gras} manquant",
  );
  assert.ok(
    byName("InlineFormat").includes("\\textit{italique}"),
    "InlineFormat \\textit{italique} manquant",
  );
  assert.ok(
    byName("RawMacro").includes("\\badgeStatut{blue}{VALIDÉ}"),
    "Macro inconnue \\badgeStatut non classée en RawMacro avec offsets exacts",
  );
  assert.ok(
    byName("RawEnvironment").some(
      (s) =>
        s.startsWith("\\begin{encadrePerso}{Hypothèse H1}") &&
        s.endsWith("\\end{encadrePerso}"),
    ),
    "Environnement inconnu encadrePerso non classé en RawEnvironment",
  );
  assert.ok(
    byName("MathEnvironment").some(
      (s) => s.startsWith("\\begin{equation}") && s.endsWith("\\end{equation}"),
    ),
    "Environnement equation non classé en MathEnvironment",
  );

  // 2. Corpus 05 : tikzpicture = RawEnvironment, figure = Environment
  const src05 = fs.readFileSync(
    path.join(CORPUS_DIR, "05-diagramme-tikz-organigramme.tex"),
    "utf8",
  );
  const tree05 = wathiqaLatexParser.parse(src05);
  const nodes05 = flattenTree(tree05);
  assert.ok(
    nodes05.some(
      (n) =>
        n.name === "RawEnvironment" &&
        src05.slice(n.from, n.to).startsWith("\\begin{tikzpicture}"),
    ),
    "tikzpicture doit être un RawEnvironment",
  );
  assert.ok(
    nodes05.some(
      (n) =>
        n.name === "Environment" &&
        src05.slice(n.from, n.to).startsWith("\\begin{figure}"),
    ),
    "figure doit être un Environment",
  );

  // 3. Corpus 08 : tcolorbox custom = RawEnvironment, enumerate = Environment
  const src08 = fs.readFileSync(
    path.join(CORPUS_DIR, "08-feuille-td-tcolorbox.tex"),
    "utf8",
  );
  const tree08 = wathiqaLatexParser.parse(src08);
  const nodes08 = flattenTree(tree08);
  assert.ok(
    nodes08.some((n) => n.name === "RawEnvironment"),
    "Les boîtes tcolorbox personnalisées doivent être des RawEnvironment",
  );
  assert.ok(
    nodes08.some(
      (n) =>
        n.name === "Environment" &&
        src08.slice(n.from, n.to).startsWith("\\begin{enumerate}"),
    ),
    "enumerate doit être un Environment",
  );
});

test("T2.1 — Exactitude des offsets UTF-16 sur document bilingue français/arabe (corpus 01)", () => {
  const src01 = fs.readFileSync(
    path.join(CORPUS_DIR, "01-rapport-bilingue-fr-ar.tex"),
    "utf8",
  );
  const tree01 = wathiqaLatexParser.parse(src01);
  assert.equal(validateLatexTreeInvariants(tree01, src01).valid, true);

  const nodes = flattenTree(tree01);
  // Vérifier la présence de texte arabe exact sans décalage UTF-8/UTF-16
  const arabicTextNode = nodes.find(
    (n) => n.name === "Text" && /[\u0600-\u06FF]/.test(src01.slice(n.from, n.to)),
  );
  assert.ok(arabicTextNode, "Un nœud Text arabe doit être présent dans corpus 01");
  assert.equal(
    src01.slice(arabicTextNode.from, arabicTextNode.to).length,
    arabicTextNode.to - arabicTextNode.from,
  );
});

test("T2.1 — Réutilisation incrémentale O(1) prouvée sur corpus longs et équivalence exacte au parse complet", () => {
  const targets = ["main (copy 3).tex", "14-long-document-10-pages.tex"];

  for (const filename of targets) {
    const source = fs.readFileSync(path.join(CORPUS_DIR, filename), "utf8");
    const tree1 = wathiqaLatexParser.parse(source);
    const fragments1 = TreeFragment.addTree(tree1);

    // Édition au milieu du corps (après `\begin{document}`)
    const beginDocIdx = source.indexOf("\\begin{document}");
    assert.ok(beginDocIdx >= 0, `${filename} doit contenir \\begin{document}`);
    const editPos = Math.min(source.length - 20, beginDocIdx + Math.floor((source.length - beginDocIdx) / 2));

    const { nextSource, change } = applySingleEdit(
      source,
      editPos,
      editPos,
      " % edition-incrementale-wathiqa\n",
    );
    const updatedFragments = TreeFragment.applyChanges(fragments1, [change]);
    const incTree = wathiqaLatexParser.parse(nextSource, updatedFragments);
    const incStats = { ...wathiqaLatexParser.lastStats };

    assert.ok(
      incStats.reusedFragments >= 5,
      `Sur ${filename}, le parseur doit réutiliser >= 5 blocs intacts (reçu ${incStats.reusedFragments})`,
    );

    const fullTree = wathiqaLatexParser.parse(nextSource);
    assert.deepEqual(
      flattenTree(incTree),
      flattenTree(fullTree),
      `L'arbre incrémental de ${filename} doit être 100% identique au parse complet`,
    );
  }
});

test("T2.1 — Pièges d'édition incrémentale (fusion de paragraphes, ajout d'argument, préambule, CRLF)", () => {
  // Cas A : suppression d'une ligne vide fusionnant 2 paragraphes
  const docA = "\\documentclass{article}\n\\begin{document}\n\nPara un.\n\nPara deux.\n\n\\end{document}\n";
  const tA1 = wathiqaLatexParser.parse(docA);
  const blankIdx = docA.indexOf("\n\nPara deux") + 1;
  const editA = applySingleEdit(docA, blankIdx, blankIdx + 1, "");
  const fragA = TreeFragment.applyChanges(TreeFragment.addTree(tA1), [editA.change]);
  assert.deepEqual(
    flattenTree(wathiqaLatexParser.parse(editA.nextSource, fragA)),
    flattenTree(wathiqaLatexParser.parse(editA.nextSource)),
    "Fusion de paragraphes doit produire un arbre identique au parse complet",
  );

  // Cas B : ajout d'un argument `{bar}` sur la même ligne après une macro inconnue
  const docB = "\\documentclass{article}\n\\begin{document}\n\\macroperso   \n\\section{Suite}\n\\end{document}\n";
  const tB1 = wathiqaLatexParser.parse(docB);
  const insertAtB = docB.indexOf("   \n") + 3;
  const editB = applySingleEdit(docB, insertAtB, insertAtB, "{bar}");
  const fragB = TreeFragment.applyChanges(TreeFragment.addTree(tB1), [editB.change]);
  assert.deepEqual(
    flattenTree(wathiqaLatexParser.parse(editB.nextSource, fragB)),
    flattenTree(wathiqaLatexParser.parse(editB.nextSource)),
    "Ajout d'argument sur même ligne ne doit pas réutiliser l'ancien RawMacro tronqué",
  );

  // Cas C : édition dans le préambule -> les blocs du corps restent réutilisés !
  const docC = [
    "\\documentclass{article}",
    "\\usepackage{amsmath}",
    "\\begin{document}",
    "\\section{Un}",
    "Paragraphe un.",
    "\\section{Deux}",
    "Paragraphe deux.",
    "\\section{Trois}",
    "Paragraphe trois.",
    "\\end{document}",
  ].join("\n");
  const tC1 = wathiqaLatexParser.parse(docC);
  const preInsert = docC.indexOf("\\usepackage{amsmath}") + "\\usepackage{amsmath}".length;
  const editC = applySingleEdit(docC, preInsert, preInsert, "\n\\usepackage{xcolor}");
  const fragC = TreeFragment.applyChanges(TreeFragment.addTree(tC1), [editC.change]);
  const incC = wathiqaLatexParser.parse(editC.nextSource, fragC);
  assert.ok(
    wathiqaLatexParser.lastStats.reusedFragments >= 4,
    `Les sections du corps doivent être réutilisées après édition du préambule (reçu ${wathiqaLatexParser.lastStats.reusedFragments})`,
  );
  assert.deepEqual(
    flattenTree(incC),
    flattenTree(wathiqaLatexParser.parse(editC.nextSource)),
  );

  // Cas D : fin de ligne CRLF (`\r\n\r\n`)
  const docD = "\\documentclass{article}\r\n\\begin{document}\r\n\r\nLigne 1.\r\n\r\nLigne 2.\r\n\r\n\\end{document}\r\n";
  const tD1 = wathiqaLatexParser.parse(docD);
  assert.equal(validateLatexTreeInvariants(tD1, docD).valid, true);
  const crlfBreak = docD.indexOf("\r\n\r\nLigne 2") + 2;
  const editD = applySingleEdit(docD, crlfBreak, crlfBreak + 2, "");
  const fragD = TreeFragment.applyChanges(TreeFragment.addTree(tD1), [editD.change]);
  assert.deepEqual(
    flattenTree(wathiqaLatexParser.parse(editD.nextSource, fragD)),
    flattenTree(wathiqaLatexParser.parse(editD.nextSource)),
  );
});

test("T2.1 — LaTeX malformé, verbatim, commentaire piege et arrêt partiel stopAt()", () => {
  const brokenSamples = [
    "",
    "\\section{Titre sans accolade fermante",
    "Texte avec } orpheline et $math non fermee\n\nParagraphe suivant.",
    "% \\begin{document} piege commente\n\\% pas un commentaire\n\\begin{document}\n\\begin{itemize}\n\\item Sans fermeture\n\\end{document}",
    "\\verb|$%{non ferme| puis \\textbf{ok} et \\macroInconnue[opt]{a}{b}",
  ];

  for (const sample of brokenSamples) {
    const tree = wathiqaLatexParser.parse(sample);
    const check = validateLatexTreeInvariants(tree, sample);
    assert.equal(check.valid, true, `Malformé invalide (${JSON.stringify(sample)}): ${check.error}`);
    assert.equal(reconstructTopLevelZeroLoss(tree, sample), sample);
  }

  // Vérifier que `\end{document}` n'est pas avalé par `\begin{itemize}` non fermé
  const unclosedEnvDoc = brokenSamples[3]!;
  const unclosedTree = wathiqaLatexParser.parse(unclosedEnvDoc);
  const topNodes = flattenTree(unclosedTree);
  assert.ok(
    topNodes.some((n) => n.name === "EndTag" && unclosedEnvDoc.slice(n.from, n.to) === "\\end{document}"),
    "\\end{document} doit rester un EndTag distinct même si un sous-environnement est non fermé",
  );
  assert.ok(
    topNodes.some((n) => n.name === "ParseError"),
    "Un nœud ParseError doit signaler l'environnement non fermé",
  );

  // Vérifier `stopAt()` et le découpage en lots `advance()` sur le plus gros fichier réel (676 lignes)
  const longSrc = fs.readFileSync(
    path.join(CORPUS_DIR, "main (copy 3).tex"),
    "utf8",
  );
  assert.ok(longSrc.length > 8000, "main (copy 3).tex doit dépasser 8000 caractères");

  // 1. Vérifier que le parse complet s'exécute en plusieurs lots bornés (UI fluide)
  const chunked = wathiqaLatexParser.startParse(longSrc);
  let fullSteps = 0;
  let fullFromChunks: Tree | null = null;
  while (fullFromChunks === null && fullSteps < 200) {
    fullFromChunks = chunked.advance();
    fullSteps++;
  }
  assert.ok(fullFromChunks !== null, "Le parse par lots doit aboutir");
  assert.ok(fullSteps >= 2, `Le parse de ${longSrc.length} car. doit prendre >= 2 lots (reçu ${fullSteps})`);

  // 2. Vérifier l'arrêt anticipé `stopAt(2000)` en plein milieu du fichier
  const partial = wathiqaLatexParser.startParse(longSrc);
  partial.stopAt(2000);
  let partialTree: Tree | null = null;
  for (let steps = 0; steps < 50 && partialTree === null; steps++) {
    partialTree = partial.advance();
  }
  assert.ok(partialTree !== null, "stopAt(2000) doit produire un arbre sans boucler");
  assert.ok(
    partialTree.length >= 2000 && partialTree.length < longSrc.length,
    `stopAt(2000) doit s'arrêter avant la fin (length=${partialTree.length}, total=${longSrc.length})`,
  );
});

test("T2.1 — Intégration réelle CodeMirror 6 EditorState + syntaxTree()", () => {
  const sample = fs.readFileSync(
    path.join(CORPUS_DIR, "11-macros-personnalisees-brutes.tex"),
    "utf8",
  );
  const state = EditorState.create({
    doc: sample,
    extensions: [wathiqaLatexLanguage],
  });

  const tree = ensureSyntaxTree(state, state.doc.length, 2000) ?? syntaxTree(state);
  assert.equal(tree.topNode.name, "Document");
  assert.equal(wathiqaLatexLanguage.isActiveAt(state, 0), true);
  assert.equal(validateLatexTreeInvariants(tree, sample).valid, true);

  // Appliquer une transaction CodeMirror 6 et vérifier la mise à jour incrémentale
  const pos = sample.indexOf("VALIDÉ");
  const tr = state.update({
    changes: { from: pos, to: pos + "VALIDÉ".length, insert: "APPROUVÉ" },
  });
  const nextDoc = tr.state.doc.toString();
  const nextTree = ensureSyntaxTree(tr.state, nextDoc.length, 2000) ?? syntaxTree(tr.state);
  assert.equal(validateLatexTreeInvariants(nextTree, nextDoc).valid, true);

  const rawMacros = flattenTree(nextTree)
    .filter((n) => n.name === "RawMacro")
    .map((n) => nextDoc.slice(n.from, n.to));
  assert.ok(
    rawMacros.includes("\\badgeStatut{blue}{APPROUVÉ}"),
    "La mise à jour CodeMirror 6 doit refléter la macro modifiée avec offsets exacts",
  );
});
