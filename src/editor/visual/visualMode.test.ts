import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Compartment, EditorState } from "@codemirror/state";
import { wathiqaLatexLanguage } from "../latexLanguage.ts";
import {
  containsDangerousHtml,
  normalizeLatexMathForKatex,
  safeRenderMathHtml,
} from "./safeKatex.ts";
import {
  buildVisualDecorations,
  wathiqaVisualModeExtension,
} from "./visualModeExtension.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const CORPUS_DIR = path.join(REPO_ROOT, "corpus");

interface ManifestEntry {
  file: string;
  sha256: string;
  compilable: boolean;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

test("T2.2 — Aller-retour 10 bascules Code/Visuel strictement identique octet par octet sur les 20 fichiers de corpus/", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(CORPUS_DIR, "manifest.json"), "utf8"),
  ) as { files: ManifestEntry[] };
  assert.equal(manifest.files.length, 20, "Le corpus doit contenir exactement 20 fichiers");

  for (const entry of manifest.files) {
    const rawBytes = fs.readFileSync(path.join(CORPUS_DIR, entry.file));
    const originalHash = sha256Hex(rawBytes);
    assert.equal(
      originalHash,
      entry.sha256,
      `Empreinte initiale inattendue sur ${entry.file}`,
    );

    const hasBom =
      rawBytes.length >= 3 &&
      rawBytes[0] === 0xef &&
      rawBytes[1] === 0xbb &&
      rawBytes[2] === 0xbf;
    const rawText = rawBytes.subarray(hasBom ? 3 : 0).toString("utf8");
    const hasCrlf = rawText.includes("\r\n");
    const normalizedForEditor = rawText.replace(/\r\n/g, "\n");

    const visualCompartment = new Compartment();
    let state = EditorState.create({
      doc: normalizedForEditor,
      extensions: [wathiqaLatexLanguage, visualCompartment.of([])],
    });

    // 10 cycles complets Code -> Visuel -> Code (20 reconfigurations Compartment)
    for (let cycle = 0; cycle < 10; cycle++) {
      const toVisual = state.update({
        effects: visualCompartment.reconfigure(wathiqaVisualModeExtension()),
      });
      assert.equal(
        toVisual.docChanged,
        false,
        `${entry.file}: passage en Mode Visuel ne doit jamais muter doc`,
      );
      state = toVisual.state;

      // Forcer la construction effective des décorations visuelles
      const { decorations } = buildVisualDecorations(state);
      assert.ok(decorations !== null, `${entry.file}: DecorationSet invalide`);

      // Simuler un clic/déplacement curseur au milieu du document puis retour à 0
      const midPos = Math.floor(state.doc.length / 2);
      state = state.update({ selection: { anchor: midPos } }).state;
      buildVisualDecorations(state);
      state = state.update({ selection: { anchor: 0 } }).state;

      const toCode = state.update({
        effects: visualCompartment.reconfigure([]),
      });
      assert.equal(
        toCode.docChanged,
        false,
        `${entry.file}: retour en Mode Code ne doit jamais muter doc`,
      );
      state = toCode.state;
    }

    // Reconstruire exactement les octets tels que `saveTexDocument` (T1.1) les écrit
    const editorText = state.doc.toString();
    const withLineEndings = hasCrlf
      ? editorText.replace(/\n/g, "\r\n")
      : editorText;
    const savedBytes = hasBom
      ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(withLineEndings, "utf8")])
      : Buffer.from(withLineEndings, "utf8");

    assert.equal(
      Buffer.compare(savedBytes, rawBytes),
      0,
      `Dérive binaire après 10 bascules Code/Visuel sur ${entry.file}`,
    );
    assert.equal(sha256Hex(savedBytes), originalHash);
  }
});

test("T2.2 — Couverture visuelle complète : titres, gras/italique, listes, citations, KaTeX et blocs bruts gris éditables au clic", () => {
  // 1. Corpus 11 : macros personnalisées brutes + encadrePerso + équation + gras/italique
  const src11 = fs.readFileSync(
    path.join(CORPUS_DIR, "11-macros-personnalisees-brutes.tex"),
    "utf8",
  );
  let state11 = EditorState.create({
    doc: src11,
    extensions: [wathiqaLatexLanguage, wathiqaVisualModeExtension()],
  });

  const vis11 = buildVisualDecorations(state11).stats;
  assert.equal(vis11.preamblePills, 1, "Le préambule doit être replié en 1 pilule");
  assert.ok(vis11.headings >= 1, "Le titre \\section doit être décoré");
  assert.ok(vis11.inlineFormats >= 2, "\\textbf et \\textit doivent être décorés");
  assert.ok(vis11.rawMacroChips >= 1, "\\badgeStatut doit être une puce grise brute");
  assert.ok(vis11.rawBlocks >= 1, "encadrePerso doit être un bloc brut gris");
  assert.ok(vis11.katexDisplay >= 1, "\\begin{equation} doit rendre via KaTeX");

  // Simuler un clic utilisateur dans `\badgeStatut{blue}{VALIDÉ}` (dans le corps) -> la puce grise s'ouvre en code brut éditable
  const badgeOffset = src11.indexOf("\\badgeStatut{blue}");
  assert.ok(badgeOffset > 0);
  state11 = state11.update({ selection: { anchor: badgeOffset + 2 } }).state;
  const vis11Editing = buildVisualDecorations(state11).stats;
  assert.equal(
    vis11Editing.rawMacroChips,
    vis11.rawMacroChips - 1,
    "Cliquer dans la macro brute doit l'ouvrir en édition directe",
  );

  // Simuler un clic dans le préambule -> la pilule du préambule se déplie en code brut
  const preOffset = src11.indexOf("\\newcommand{\\norme}");
  state11 = state11.update({ selection: { anchor: preOffset + 2 } }).state;
  const vis11PreEditing = buildVisualDecorations(state11).stats;
  assert.equal(
    vis11PreEditing.preamblePills,
    0,
    "Cliquer dans le préambule doit déplier le préambule brut",
  );

  // Simuler un clic dans `\begin{encadrePerso}` -> le bloc brut gris s'ouvre en édition
  const envOffset = src11.indexOf("\\begin{encadrePerso}");
  state11 = state11.update({ selection: { anchor: envOffset + 5 } }).state;
  const vis11EnvEditing = buildVisualDecorations(state11).stats;
  assert.equal(
    vis11EnvEditing.rawBlocks,
    vis11.rawBlocks - 1,
    "Cliquer dans un bloc brut gris doit l'ouvrir en source brute éditable",
  );

  // 2. Document riche : listes itemize/enumerate/description + citations quote/abstract + imbrications
  const richDoc = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\section{Titre avec \\textbf{gras} et $x^2$}",
    "\\begin{abstract}",
    "Résumé du document.",
    "\\end{abstract}",
    "\\begin{quote}",
    "Une citation inspirante en \\textit{italique}.",
    "\\end{quote}",
    "\\begin{enumerate}",
    "  \\item Premier point",
    "  \\item Deuxième point",
    "\\end{enumerate}",
    "\\begin{description}",
    "  \\item[Clé] Définition complète",
    "\\end{description}",
    "Formule bloc :",
    "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$",
    "\\end{document}",
    "",
  ].join("\n");

  const richState = EditorState.create({
    doc: richDoc,
    extensions: [wathiqaLatexLanguage, wathiqaVisualModeExtension()],
  });
  const richStats = buildVisualDecorations(richState).stats;
  assert.equal(richStats.preamblePills, 1);
  assert.equal(richStats.headings, 1);
  assert.ok(richStats.inlineFormats >= 2);
  assert.equal(richStats.listItems, 3);
  assert.ok(richStats.quoteLines >= 2);
  assert.equal(richStats.katexInline, 1);
  assert.equal(richStats.katexDisplay, 1);
});

test("T2.2 (AppSec) — Durcissement KaTeX : blocage XSS, trust:false, anti-DoS maxExpand et normalisation maths", () => {
  // 1. Rendu normal des formules et environnements LaTeX réels
  const eq = safeRenderMathHtml(
    "\\begin{equation}\\label{eq:1}\n  E = m c^2\n\\end{equation}",
  );
  assert.equal(eq.ok, true);
  assert.ok(eq.html.includes("katex"), "L'équation doit produire du HTML KaTeX valide");

  const alignNorm = normalizeLatexMathForKatex(
    "\\begin{align*} a &= b \\\\ c &= d \\end{align*}",
  );
  assert.equal(alignNorm.displayMode, true);
  assert.ok(alignNorm.expr.startsWith("\\begin{aligned}"));
  assert.equal(safeRenderMathHtml("\\begin{align*} a &= b \\\\ c &= d \\end{align*}").ok, true);

  // 2. Tentative XSS via `\href{javascript:...}` bloquée par `trust: false`
  const xssHref = safeRenderMathHtml("$\\href{javascript:alert(1)}{cliquez}$");
  assert.equal(
    xssHref.html.toLowerCase().includes("javascript:"),
    false,
    "Aucun lien javascript: ne doit apparaître dans la sortie KaTeX",
  );
  assert.equal(
    xssHref.html.toLowerCase().includes("<a "),
    false,
    "trust:false doit empêcher la génération de balises <a> arbitraires",
  );

  // 3. Tentative XSS via `\htmlClass` / `\htmlData` / balise `<script>`
  const xssHtml = safeRenderMathHtml(
    "$\\htmlData{onclick=alert(1)}{<script>alert(1)</script>}$",
  );
  assert.equal(containsDangerousHtml(xssHtml.html), false);
  assert.equal(xssHtml.html.toLowerCase().includes("<script"), false);

  // 4. Bombe DoS récursive `\def\a{\a}\a` stoppée rapidement par `maxExpand: 200`
  const t0 = performance.now();
  const dos = safeRenderMathHtml("$\\def\\a{\\a}\\a$");
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 200, `La bombe de macros doit être stoppée en < 200 ms (reçu ${elapsedMs.toFixed(1)} ms)`);
  assert.equal(containsDangerousHtml(dos.html), false);

  // 5. Rejet des blocs démesurés (> 8000 car.)
  const huge = safeRenderMathHtml(`$${"x+".repeat(5000)}1$`);
  assert.equal(huge.ok, false);
  assert.equal(huge.rejectedReason, "max_length_exceeded");

  // 6. Détecteur en profondeur `containsDangerousHtml`
  assert.equal(containsDangerousHtml("<script>alert(1)</script>"), true);
  assert.equal(containsDangerousHtml('<span onclick="x()">hi</span>'), true);
  assert.equal(containsDangerousHtml('<a href="javascript:void(0)">x</a>'), true);
  assert.equal(containsDangerousHtml('<iframe src="x"></iframe>'), true);
  assert.equal(containsDangerousHtml('<span class="katex">x</span>'), false);
});
