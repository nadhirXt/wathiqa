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
  StreamLanguage,
  type StringStream,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { computeLatexFoldSpan } from "./latexFolding.ts";
import { detectLatexLineDirection } from "./rtlLineDirection.ts";

interface LatexStreamState {
  inMath: "none" | "inline" | "display" | "paren" | "bracket";
}

const SECTION_COMMANDS = new Set([
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
  "title",
  "subtitle",
]);

const KEYWORD_COMMANDS = new Set([
  "documentclass",
  "usepackage",
  "RequirePackage",
  "usetikzlibrary",
  "tcbuselibrary",
  "begin",
  "end",
  "input",
  "include",
  "newcommand",
  "renewcommand",
  "providecommand",
  "DeclareMathOperator",
  "newenvironment",
  "renewenvironment",
  "definecolor",
  "colorlet",
  "babelprovide",
  "babelfont",
  "setmainfont",
  "setsansfont",
  "setmonofont",
  "newfontfamily",
  "setmainlanguage",
  "setotherlanguage",
]);

export const latexStreamLanguage = StreamLanguage.define<LatexStreamState>({
  name: "latex",
  startState(): LatexStreamState {
    return { inMath: "none" };
  },
  copyState(state: LatexStreamState): LatexStreamState {
    return { inMath: state.inMath };
  },
  token(stream: StringStream, state: LatexStreamState): string | null {
    // 1. Commentaires et directives magiques `% !TEX ...` / `% wathiqa-hash:`
    if (stream.peek() === "%") {
      const rest = stream.string.slice(stream.pos);
      stream.skipToEnd();
      if (rest.includes("!TEX") || rest.includes("wathiqa-hash:")) {
        return "meta";
      }
      return "comment";
    }

    // 2. Modes mathématiques en cours
    if (state.inMath !== "none") {
      if (state.inMath === "display" && stream.match("$$")) {
        state.inMath = "none";
        return "number";
      }
      if (state.inMath === "inline" && stream.match("$")) {
        state.inMath = "none";
        return "number";
      }
      if (state.inMath === "paren" && stream.match("\\)")) {
        state.inMath = "none";
        return "number";
      }
      if (state.inMath === "bracket" && stream.match("\\]")) {
        state.inMath = "none";
        return "number";
      }
      if (stream.match(/^\\[A-Za-z@]+/)) {
        return "atom";
      }
      if (stream.match(/^\\./)) {
        return "atom";
      }
      stream.next();
      return "number";
    }

    // 3. Entrée en mode mathématique
    if (stream.match("$$")) {
      state.inMath = "display";
      return "number";
    }
    if (stream.match("$")) {
      state.inMath = "inline";
      return "number";
    }
    if (stream.match("\\(")) {
      state.inMath = "paren";
      return "number";
    }
    if (stream.match("\\[")) {
      state.inMath = "bracket";
      return "number";
    }

    // 4. Commandes LaTeX `\commande`
    if (stream.peek() === "\\") {
      stream.next();
      if (stream.match(/^[A-Za-z@]+\*?/)) {
        const raw = stream.current().slice(1).replace(/\*$/, "");
        if (SECTION_COMMANDS.has(raw)) {
          return "heading";
        }
        if (KEYWORD_COMMANDS.has(raw)) {
          return "keyword";
        }
        return "def";
      }
      // Caractère échappé (`\%`, `\{`, `\,`, `\\`)
      stream.next();
      return "operator";
    }

    // 5. Paramètres de macros `#1`..`#9`
    if (stream.match(/^#[1-9]/)) {
      return "variableName";
    }

    // 6. Délimiteurs `{}` `[]` et alignement `&`
    if (stream.match(/^[{}[\]]/)) {
      return "bracket";
    }
    if (stream.peek() === "&" || stream.peek() === "~") {
      stream.next();
      return "operator";
    }

    // 7. Texte courant : avancer jusqu'au prochain caractère spécial LaTeX
    stream.eatWhile(/[^\\$%{}[\]&#~]/);
    return null;
  },
  languageData: {
    commentTokens: { line: "%" },
  },
});

export const wathiqaHighlightStyle = HighlightStyle.define([
  { tag: tags.meta, color: "#0b6e4f", fontWeight: "600" },
  { tag: tags.comment, color: "#64748b", fontStyle: "italic" },
  { tag: tags.keyword, color: "#003a70", fontWeight: "700" },
  { tag: tags.heading, color: "#9a3412", fontWeight: "700" },
  { tag: tags.definition(tags.variableName), color: "#0f52ba" },
  { tag: tags.variableName, color: "#7c3aed", fontWeight: "600" },
  { tag: tags.atom, color: "#0369a1" },
  { tag: tags.number, color: "#0f766e" },
  { tag: tags.bracket, color: "#b45309" },
  { tag: tags.operator, color: "#be185d" },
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
    latexStreamLanguage,
    syntaxHighlighting(wathiqaHighlightStyle),
    latexFoldExtension,
    EditorView.perLineTextDirection.of(true),
    perLineRtlPlugin,
    EditorState.phrases.of(FRENCH_EDITOR_PHRASES),
  ];
}
