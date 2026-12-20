/**
 * Générateur pur de blocs Résumé / Abstract (mono, bilingue FR+EN, AR+EN, trilingue).
 * Compatible article/report (`\begin{abstract}`) et book (`\chapter*{...}`).
 */

import type { TiptapJsonNode } from "./latexTiptapCodec.ts";

export type AbstractPresetMode = "fr" | "en" | "ar" | "fr-en" | "ar-en" | "fr-en-ar";

interface AbstractSectionContent {
  title: string;
  body: string;
  keywordsLabel: string;
  keywordsText: string;
  dir: "ltr" | "rtl";
}

const ABSTRACT_TEXTS: Record<"fr" | "en" | "ar", AbstractSectionContent> = {
  fr: {
    title: "Résumé",
    body: "Rédigez ici le résumé en français de votre document (contexte, objectif, méthode et principaux résultats).",
    keywordsLabel: "Mots-clés :",
    keywordsText: "mot-clé 1, mot-clé 2, mot-clé 3.",
    dir: "ltr",
  },
  en: {
    title: "Abstract",
    body: "Write the English abstract of your document here (context, objective, methodology, and key results).",
    keywordsLabel: "Keywords:",
    keywordsText: "keyword 1, keyword 2, keyword 3.",
    dir: "ltr",
  },
  ar: {
    title: "ملخص",
    body: "اكتب هنا ملخص المستند باللغة العربية (السياق، الهدف، المنهجية وأهم النتائج).",
    keywordsLabel: "الكلمات المفتاحية:",
    keywordsText: "كلمة 1، كلمة 2، كلمة 3.",
    dir: "rtl",
  },
};

export function resolveAbstractLanguages(mode: AbstractPresetMode): Array<"fr" | "en" | "ar"> {
  switch (mode) {
    case "fr":
      return ["fr"];
    case "en":
      return ["en"];
    case "ar":
      return ["ar"];
    case "fr-en":
      return ["fr", "en"];
    case "ar-en":
      return ["ar", "en"];
    case "fr-en-ar":
      return ["fr", "en", "ar"];
  }
}

export function buildAbstractNodes(
  mode: AbstractPresetMode,
  opts: { includeKeywords: boolean; isBookClass: boolean },
): TiptapJsonNode[] {
  const langs = resolveAbstractLanguages(mode);
  const nodes: TiptapJsonNode[] = [];

  for (let i = 0; i < langs.length; i++) {
    const lang = langs[i]!;
    const spec = ABSTRACT_TEXTS[lang];
    const bodyParagraph: TiptapJsonNode = {
      type: "paragraph",
      attrs: { dir: spec.dir, dirMode: "explicit" },
      content: [{ type: "text", text: spec.body }],
    };
    const kwParagraph: TiptapJsonNode | null = opts.includeKeywords
      ? {
          type: "paragraph",
          attrs: { dir: spec.dir, dirMode: "explicit" },
          content: [
            { type: "text", text: spec.keywordsLabel, marks: [{ type: "bold" }] },
            { type: "text", text: ` ${spec.keywordsText}` },
          ],
        }
      : null;

    if (opts.isBookClass) {
      nodes.push({
        type: "heading",
        attrs: { level: 1, command: "chapter", starred: true, addToToc: false, dir: spec.dir },
        content: [{ type: "text", text: spec.title }],
      });
      nodes.push(bodyParagraph);
      if (kwParagraph) nodes.push(kwParagraph);
    } else {
      if (i > 0 || langs.length > 1) {
        nodes.push({
          type: "rawLatexBlock",
          attrs: {
            envName: "directive",
            rawLatex: `\\renewcommand{\\abstractname}{${spec.title}}`,
          },
        });
      }
      nodes.push({
        type: "blockquote",
        attrs: { quoteEnv: "abstract", dir: spec.dir },
        content: kwParagraph ? [bodyParagraph, kwParagraph] : [bodyParagraph],
      });
    }
  }

  return nodes;
}
