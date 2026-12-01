import { EditorState, type Extension, RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import {
  foldService,
  HighlightStyle,
  Language,
  LanguageSupport,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { computeLatexFoldSpan } from "./latexFolding.ts";
import { detectLatexLineDirection } from "./rtlLineDirection.ts";
import { latexLanguageData } from "./parser/latexNodeSet.ts";
import { wathiqaLatexParser } from "./parser/latexLezerParser.ts";

/**
 * Langage LaTeX officiel de Wathiqa (`T2.1`), adossé au parseur incrémental Lezer
 * sans perte (`WathiqaLatexParser`). Fournit un arbre syntaxique complet à la fois
 * au Mode Code (coloration, pliage) et au futur Mode Visuel (`T2.2`).
 */
export const wathiqaLatexLanguage = new Language(
  latexLanguageData,
  wathiqaLatexParser,
  [],
  "latex",
);

export const wathiqaHighlightStyle = HighlightStyle.define([
  { tag: tags.meta, color: "#0b6e4f", fontWeight: "600" },
  { tag: tags.comment, color: "#64748b", fontStyle: "italic" },
  { tag: tags.keyword, color: "#003a70", fontWeight: "700" },
  { tag: tags.heading, color: "#9a3412", fontWeight: "700" },
  { tag: tags.definition(tags.variableName), color: "#0f52ba" },
  { tag: tags.variableName, color: "#7c3aed", fontWeight: "600" },
  { tag: tags.atom, color: "#0369a1" },
  { tag: tags.number, color: "#0f766e" },
  { tag: tags.monospace, color: "#334155", backgroundColor: "#f1f5f9", borderRadius: "2px" },
  { tag: tags.bracket, color: "#b45309" },
  { tag: tags.operator, color: "#be185d" },
  { tag: tags.invalid, color: "#b91c1c", textDecoration: "underline wavy #dc2626" },
]);

/**
 * Service de pliage LaTeX (`\begin{...}...\end{...}` et `\section{...}`).
 */
export const latexFoldExtension: Extension = foldService.of((state, lineStart) => {
  const startLineObj = state.doc.lineAt(lineStart);
  const lines: string[] = [];
  for (let i = 1; i <= state.doc.lines; i++) {
    lines.push(state.doc.line(i).text);
  }
  const span = computeLatexFoldSpan(lines, startLineObj.number - 1);
  if (!span) {
    return null;
  }
  const endLineObj = state.doc.line(span.toLine + 1);
  if (endLineObj.to <= startLineObj.to) {
    return null;
  }
  return { from: startLineObj.to, to: endLineObj.to };
});

const rtlLineDeco = Decoration.line({
  attributes: { dir: "rtl", class: "cm-rtl-line" },
});

const ltrLineDeco = Decoration.line({
  attributes: { dir: "ltr", class: "cm-ltr-line" },
});

function buildDirectionDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let lastLinePos = -1;

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      if (line.from > lastLinePos) {
        const dir = detectLatexLineDirection(line.text);
        builder.add(line.from, line.from, dir === "rtl" ? rtlLineDeco : ltrLineDeco);
        lastLinePos = line.from;
      }
      if (line.to >= to) {
        break;
      }
      pos = line.to + 1;
    }
  }

  return builder.finish();
}

const perLineRtlPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDirectionDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDirectionDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  },
);

export const FRENCH_EDITOR_PHRASES: Record<string, string> = {
  "Find": "Rechercher",
  "Replace": "Remplacer",
  "next": "Suivant",
  "previous": "Précédent",
  "all": "Tout",
  "match case": "Casse",
  "by word": "Mot entier",
  "regexp": "Regex",
  "replace": "Remplacer",
  "replace all": "Tout remplacer",
  "close": "Fermer",
};

export function wathiqaLatexExtensions(): Extension[] {
  return [
    new LanguageSupport(wathiqaLatexLanguage, [latexFoldExtension]),
    syntaxHighlighting(wathiqaHighlightStyle),
    EditorView.perLineTextDirection.of(true),
    perLineRtlPlugin,
    EditorState.phrases.of(FRENCH_EDITOR_PHRASES),
  ];
}
