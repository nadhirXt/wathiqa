import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeRenderMathHtml } from "../visual/safeKatex.ts";
import {
  filterMathSymbols,
  getMathSymbolById,
  isMathStructureTemplate,
  MATH_SYMBOL_CATEGORIES,
  MATH_SYMBOLS_CATALOG,
  MAX_RECENT_MATH_SYMBOLS,
  recordRecentMathSymbolId,
  resolveMathCursorOffset,
} from "./mathSymbolsCatalog.ts";

describe("Catalogue de Symboles Mathématiques (Lot 4)", () => {
  it("expose un catalogue riche (~250 entrées), 8 catégories non vides, IDs uniques et libellés FR/EN/AR", () => {
    assert.ok(
      MATH_SYMBOLS_CATALOG.length >= 240,
      `Catalogue trop petit : ${MATH_SYMBOLS_CATALOG.length}`,
    );
    assert.equal(MATH_SYMBOL_CATEGORIES.length, 8);

    const seenIds = new Set<string>();
    for (const entry of MATH_SYMBOLS_CATALOG) {
      assert.equal(seenIds.has(entry.id), false, `ID dupliqué : ${entry.id}`);
      seenIds.add(entry.id);
      assert.ok(entry.latex.length > 0, `latex vide sur ${entry.id}`);
      assert.ok(entry.preview.length > 0, `preview vide sur ${entry.id}`);
      assert.ok(entry.labelFr.trim().length > 0, `labelFr vide sur ${entry.id}`);
      assert.ok(entry.labelEn.trim().length > 0, `labelEn vide sur ${entry.id}`);
      assert.ok(entry.labelAr.trim().length > 0, `labelAr vide sur ${entry.id}`);
    }

    for (const cat of MATH_SYMBOL_CATEGORIES) {
      const items = filterMathSymbols("", cat.id);
      assert.ok(items.length >= 15, `Catégorie ${cat.id} insuffisante (${items.length})`);
    }
  });

  it("rend 100 % des aperçus du catalogue via KaTeX durci sans erreur ni HTML dangereux", () => {
    for (const entry of MATH_SYMBOLS_CATALOG) {
      const res = safeRenderMathHtml(entry.preview, false);
      assert.equal(
        res.ok,
        true,
        `Échec rendu KaTeX pour ${entry.id} (${entry.preview}) : ${res.rejectedReason}`,
      );
      assert.ok(res.html.includes("katex"), `HTML KaTeX invalide pour ${entry.id}`);
    }
  });

  it("filtre efficacement en français, anglais, arabe et commande LaTeX", () => {
    const frHits = filterMathSymbols("fraction", "greek");
    assert.ok(frHits.some((e) => e.id === "frac"));

    const enHits = filterMathSymbols("infinity", "structures");
    assert.ok(enHits.some((e) => e.id === "infty"));

    const arHits = filterMathSymbols("تكامل", "greek");
    assert.ok(arHits.some((e) => e.id === "int"));

    const texHits = filterMathSymbols("\\varepsilon", "operators");
    assert.ok(texHits.some((e) => e.id === "varepsilon"));
  });

  it("place le curseur dans le premier emplacement {} des structures et gère les 12 récents", () => {
    const frac = getMathSymbolById("frac")!;
    assert.equal(resolveMathCursorOffset(frac.latex, frac.cursorOffset), 6); // \frac{|}{}
    assert.equal(isMathStructureTemplate(frac), true);

    const sqrt = getMathSymbolById("sqrt")!;
    assert.equal(resolveMathCursorOffset(sqrt.latex, sqrt.cursorOffset), 6); // \sqrt{|}
    assert.equal(isMathStructureTemplate(sqrt), true);

    const alpha = getMathSymbolById("alpha")!;
    assert.equal(resolveMathCursorOffset(alpha.latex, alpha.cursorOffset), alpha.latex.length);
    assert.equal(isMathStructureTemplate(alpha), false);

    let recent: string[] = [];
    for (const sym of MATH_SYMBOLS_CATALOG.slice(0, 20)) {
      recent = recordRecentMathSymbolId(recent, sym.id);
    }
    assert.equal(recent.length, MAX_RECENT_MATH_SYMBOLS);
    assert.equal(recent[0], MATH_SYMBOLS_CATALOG[19]!.id);

    // Réutiliser un symbole déjà présent le remonte en tête sans doublon
    recent = recordRecentMathSymbolId(recent, MATH_SYMBOLS_CATALOG[10]!.id);
    assert.equal(recent[0], MATH_SYMBOLS_CATALOG[10]!.id);
    assert.equal(new Set(recent).size, recent.length);
  });
});