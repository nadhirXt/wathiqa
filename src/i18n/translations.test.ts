import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatUiMessage,
  getEditorPhrases,
  getUiDirection,
  UI_TRANSLATIONS,
} from "./translations.ts";

const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

describe("Traductions complètes FR / EN / AR et direction UI RTL (T2.6)", () => {
  it("assure une parité stricte à 100 % des clés et aucune chaîne vide entre FR, EN et AR", () => {
    const frKeys = Object.keys(UI_TRANSLATIONS.fr).sort();
    const enKeys = Object.keys(UI_TRANSLATIONS.en).sort();
    const arKeys = Object.keys(UI_TRANSLATIONS.ar).sort();

    assert.deepEqual(enKeys, frKeys, "Clés EN != FR");
    assert.deepEqual(arKeys, frKeys, "Clés AR != FR");

    for (const key of frKeys) {
      const k = key as keyof typeof UI_TRANSLATIONS.fr;
      assert.ok(UI_TRANSLATIONS.fr[k].trim().length > 0, `Clé FR vide : ${key}`);
      assert.ok(UI_TRANSLATIONS.en[k].trim().length > 0, `Clé EN vide : ${key}`);
      assert.ok(UI_TRANSLATIONS.ar[k].trim().length > 0, `Clé AR vide : ${key}`);
    }
  });

  it("contient bien des traductions arabes réelles (UI + panneau recherche CodeMirror)", () => {
    const arEntries = Object.entries(UI_TRANSLATIONS.ar);
    const arabicTranslatedCount = arEntries.filter(([, v]) =>
      HAS_ARABIC_RE.test(v),
    ).length;
    assert.ok(
      arabicTranslatedCount >= arEntries.length - 2,
      "Toutes les chaînes traduisibles AR doivent être en arabe",
    );

    const frPhrases = Object.keys(getEditorPhrases("fr")).sort();
    const enPhrases = Object.keys(getEditorPhrases("en")).sort();
    const arPhrases = getEditorPhrases("ar");
    assert.deepEqual(enPhrases, frPhrases);
    assert.deepEqual(Object.keys(arPhrases).sort(), frPhrases);

    for (const [k, val] of Object.entries(arPhrases)) {
      assert.ok(HAS_ARABIC_RE.test(val), `Phrase CodeMirror AR manquante : ${k}`);
    }
  });

  it("définit correctement la direction RTL pour l'arabe et formate les modèles", () => {
    assert.equal(getUiDirection("ar"), "rtl");
    assert.equal(getUiDirection("fr"), "ltr");
    assert.equal(getUiDirection("en"), "ltr");
    assert.equal(
      formatUiMessage(UI_TRANSLATIONS.ar.pageOf, { current: 2, total: 5 }),
      "صفحة 2 / 5",
    );
  });
});
