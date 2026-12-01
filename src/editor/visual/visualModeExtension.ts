import {
  type EditorState,
  type Extension,
  type Range,
  StateField,
  type Text,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { safeRenderMathIntoElement } from "./safeKatex.ts";

export type EditorMode = "code" | "visual";

export interface VisualDecorationStats {
  preamblePills: number;
  headings: number;
  inlineFormats: number;
  listItems: number;
  quoteLines: number;
  katexInline: number;
  katexDisplay: number;
  rawBlocks: number;
  rawMacroChips: number;
}

const HEADING_LEVEL_CLASS: Record<string, string> = {
  part: "cm-vis-h1",
  chapter: "cm-vis-h1",
  section: "cm-vis-h1",
  subsection: "cm-vis-h2",
  subsubsection: "cm-vis-h3",
  paragraph: "cm-vis-h4",
  subparagraph: "cm-vis-h4",
};

const FORMAT_CLASS: Record<string, string> = {
  textbf: "cm-vis-bold",
  textit: "cm-vis-italic",
  emph: "cm-vis-italic",
  underline: "cm-vis-underline",
  texttt: "cm-vis-code",
  textsc: "cm-vis-smallcaps",
  textsf: "cm-vis-sans",
  textrm: "cm-vis-serif",
  textsuperscript: "cm-vis-sup",
  textsubscript: "cm-vis-sub",
};

const LIST_ENVS = new Set(["itemize", "enumerate", "description"]);
const QUOTE_ENVS = new Set(["quote", "quotation", "abstract"]);

function focusAtPos(view: EditorView, pos: number): void {
  const clamped = Math.max(0, Math.min(pos, view.state.doc.length));
  view.dispatch({
    selection: { anchor: clamped },
    scrollIntoView: true,
  });
  view.focus();
}

/**
 * Pilule repliée représentant le préambule LaTeX en Mode Visuel.
 * Tout texte est injecté exclusivement via `textContent` (zéro `innerHTML`).
 */
class PreamblePillWidget extends WidgetType {
  readonly lineCount: number;
  readonly editPos: number;

  constructor(lineCount: number, editPos: number) {
    super();
    this.lineCount = lineCount;
    this.editPos = editPos;
  }

  override eq(other: PreamblePillWidget): boolean {
    return this.lineCount === other.lineCount && this.editPos === other.editPos;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-vis-preamble-pill";
    wrap.setAttribute("dir", "ltr");
    wrap.setAttribute("role", "button");
    wrap.setAttribute("tabindex", "0");
    wrap.title = "Cliquer pour déplier et modifier le préambule LaTeX";

    const badge = document.createElement("span");
    badge.className = "cm-vis-preamble-badge";
    badge.textContent = "Préambule LaTeX";

    const meta = document.createElement("span");
    meta.className = "cm-vis-preamble-meta";
    meta.textContent = `${this.lineCount} ligne${this.lineCount > 1 ? "s" : ""} · cliquer pour éditer`;

    wrap.appendChild(badge);
    wrap.appendChild(meta);

    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        focusAtPos(view, this.editPos);
      }
    });

    return wrap;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

/**
 * Séparateur discret pour les balises structurelles (`\begin{document}`, `\end{document}`, `quote`, `abstract`).
 */
class StructuralTagWidget extends WidgetType {
  readonly label: string;
  readonly editPos: number;
  readonly subtle: boolean;

  constructor(label: string, editPos: number, subtle = true) {
    super();
    this.label = label;
    this.editPos = editPos;
    this.subtle = subtle;
  }

  override eq(other: StructuralTagWidget): boolean {
    return (
      this.label === other.label &&
      this.editPos === other.editPos &&
      this.subtle === other.subtle
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("div");
    el.className = this.subtle
      ? "cm-vis-struct-divider"
      : "cm-vis-struct-header";
    el.setAttribute("dir", "ltr");
    el.textContent = this.label;
    el.title = "Cliquer pour modifier la balise LaTeX brute";
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    return el;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

/**
 * Puce visuelle remplaçant `\item` ou `\item[Étiquette]` dans `itemize` / `enumerate` / `description`.
 */
class ListBulletWidget extends WidgetType {
  readonly marker: string;
  readonly isLabel: boolean;
  readonly editPos: number;

  constructor(marker: string, isLabel: boolean, editPos: number) {
    super();
    this.marker = marker;
    this.isLabel = isLabel;
    this.editPos = editPos;
  }

  override eq(other: ListBulletWidget): boolean {
    return (
      this.marker === other.marker &&
      this.isLabel === other.isLabel &&
      this.editPos === other.editPos
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = this.isLabel ? "cm-vis-list-label" : "cm-vis-list-bullet";
    span.textContent = this.marker;
    span.title = "Cliquer pour éditer \\item";
    span.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    return span;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

/**
 * Widget mathématique KaTeX durci (`trust: false`, `maxExpand: 200`, `maxSize: 20`).
 * Isole `dir="ltr"` pour que les formules restent lisibles au milieu d'un paragraphe arabe RTL.
 */
class KatexMathWidget extends WidgetType {
  readonly rawLatex: string;
  readonly displayMode: boolean;
  readonly editPos: number;

  constructor(rawLatex: string, displayMode: boolean, editPos: number) {
    super();
    this.rawLatex = rawLatex;
    this.displayMode = displayMode;
    this.editPos = editPos;
  }

  override eq(other: KatexMathWidget): boolean {
    return (
      this.rawLatex === other.rawLatex &&
      this.displayMode === other.displayMode &&
      this.editPos === other.editPos
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const host: HTMLElement = this.displayMode
      ? document.createElement("div")
      : document.createElement("span");
    host.className = this.displayMode
      ? "cm-vis-math-display"
      : "cm-vis-math-inline";
    host.setAttribute("dir", "ltr");
    host.setAttribute("role", "button");
    host.setAttribute("tabindex", "0");
    host.title = "Cliquer pour éditer la formule LaTeX brute";

    safeRenderMathIntoElement(host, this.rawLatex, this.displayMode);

    host.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    host.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        focusAtPos(view, this.editPos);
      }
    });

    return host;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

/**
 * Bloc brut gris éditable au clic pour tout environnement inconnu ou complexe
 * (`tikzpicture`, `tcolorbox`, `tabular`, `encadrePerso`, `verbatim`, etc.).
 * Zéro `innerHTML` : tout aperçu est rendu via `textContent`.
 */
class RawBlockWidget extends WidgetType {
  readonly envName: string;
  readonly previewLines: string;
  readonly totalLines: number;
  readonly editPos: number;

  constructor(
    envName: string,
    previewLines: string,
    totalLines: number,
    editPos: number,
  ) {
    super();
    this.envName = envName;
    this.previewLines = previewLines;
    this.totalLines = totalLines;
    this.editPos = editPos;
  }

  override eq(other: RawBlockWidget): boolean {
    return (
      this.envName === other.envName &&
      this.previewLines === other.previewLines &&
      this.totalLines === other.totalLines &&
      this.editPos === other.editPos
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const card = document.createElement("div");
    card.className = "cm-vis-raw-block";
    card.setAttribute("dir", "ltr");
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.title = "Bloc LaTeX brut préservé sans modification — cliquer pour éditer";

    const header = document.createElement("div");
    header.className = "cm-vis-raw-block-header";

    const tag = document.createElement("span");
    tag.className = "cm-vis-raw-block-tag";
    tag.textContent = `Code brut · \\begin{${this.envName || "environnement"}}`;

    const hint = document.createElement("span");
    hint.className = "cm-vis-raw-block-hint";
    hint.textContent = `${this.totalLines} ligne${this.totalLines > 1 ? "s" : ""} · cliquer pour éditer`;

    header.appendChild(tag);
    header.appendChild(hint);

    const pre = document.createElement("pre");
    pre.className = "cm-vis-raw-block-preview";
    pre.textContent = this.previewLines;

    card.appendChild(header);
    card.appendChild(pre);

    card.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        focusAtPos(view, this.editPos);
      }
    });

    return card;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

/**
 * Puce grise compacte en ligne pour une macro utilisateur inconnue (`\badgeStatut{...}`, `\norme{u}`, etc.).
 */
class RawMacroChipWidget extends WidgetType {
  readonly rawText: string;
  readonly editPos: number;

  constructor(rawText: string, editPos: number) {
    super();
    this.rawText = rawText;
    this.editPos = editPos;
  }

  override eq(other: RawMacroChipWidget): boolean {
    return this.rawText === other.rawText && this.editPos === other.editPos;
  }

  override toDOM(view: EditorView): HTMLElement {
    const chip = document.createElement("span");
    chip.className = "cm-vis-raw-chip";
    chip.setAttribute("dir", "ltr");
    chip.setAttribute("role", "button");
    chip.setAttribute("tabindex", "0");
    chip.title = "Macro LaTeX brute préservée — cliquer pour éditer";
    chip.textContent =
      this.rawText.length > 64 ? `${this.rawText.slice(0, 61)}…` : this.rawText;

    chip.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusAtPos(view, this.editPos);
    });
    chip.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        focusAtPos(view, this.editPos);
      }
    });

    return chip;
  }

  override ignoreEvent(event: Event): boolean {
    return event.type === "mousedown";
  }
}

function selectionTouches(
  state: EditorState,
  from: number,
  to: number,
  ignoreZeroAnchor = false,
): boolean {
  for (const range of state.selection.ranges) {
    if (ignoreZeroAnchor && range.empty && range.head === 0) {
      continue;
    }
    if (range.from <= to && range.to >= from) {
      return true;
    }
  }
  return false;
}

function isFullLineSpan(doc: Text, from: number, to: number): boolean {
  if (from < 0 || to > doc.length || to <= from) {
    return false;
  }
  const startLine = doc.lineAt(from);
  const endLine = doc.lineAt(to);
  const before = startLine.text.slice(0, from - startLine.from);
  const after = endLine.text.slice(to - endLine.from);
  return before.trim().length === 0 && after.trim().length === 0;
}

function getEnvNameFromNode(doc: Text, envNode: SyntaxNode): string {
  const beginTag = envNode.getChild("BeginTag");
  const nameNode = beginTag?.getChild("EnvName");
  if (!nameNode) {
    return "";
  }
  return doc.sliceString(nameNode.from, nameNode.to).trim();
}

function getEnvNameFromTag(doc: Text, tagNode: SyntaxNode): string {
  const nameNode = tagNode.getChild("EnvName");
  if (!nameNode) {
    return "";
  }
  return doc.sliceString(nameNode.from, nameNode.to).trim();
}

function isClosedBraceGroup(node: SyntaxNode): boolean {
  const first = node.firstChild;
  const last = node.lastChild;
  return (
    first !== null &&
    last !== null &&
    first.name === "BraceDelim" &&
    last.name === "BraceDelim" &&
    last.from > first.from &&
    node.getChild("ParseError") === null
  );
}

function buildPreviewExcerpt(raw: string): { preview: string; totalLines: number } {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const maxLines = 4;
  if (lines.length <= maxLines) {
    return { preview: lines.join("\n"), totalLines: lines.length };
  }
  const head = lines.slice(0, maxLines).join("\n");
  return {
    preview: `${head}\n… (+${lines.length - maxLines} ligne${lines.length - maxLines > 1 ? "s" : ""})`,
    totalLines: lines.length,
  };
}

/**
 * Calcule l'ensemble des décorations du Mode Visuel à partir de l'arbre Lezer (`T2.1`).
 * Garantie stricte : lecture seule sur `state.doc`, zéro chevauchement de `Decoration.replace`.
 */
export function buildVisualDecorations(state: EditorState): {
  decorations: DecorationSet;
  stats: VisualDecorationStats;
} {
  const doc = state.doc;
  const tree = ensureSyntaxTree(state, doc.length, 60) ?? syntaxTree(state);
  const ranges: Range<Decoration>[] = [];
  const replacedSpans: Array<{ from: number; to: number }> = [];

  const stats: VisualDecorationStats = {
    preamblePills: 0,
    headings: 0,
    inlineFormats: 0,
    listItems: 0,
    quoteLines: 0,
    katexInline: 0,
    katexDisplay: 0,
    rawBlocks: 0,
    rawMacroChips: 0,
  };

  const canClaimReplace = (from: number, to: number): boolean => {
    if (from < 0 || to < from || to > doc.length) {
      return false;
    }
    for (const s of replacedSpans) {
      if (from < s.to && to > s.from) {
        return false;
      }
      if (from === s.from && to === s.to) {
        return false;
      }
    }
    return true;
  };

  const claimReplace = (from: number, to: number, deco: Decoration): boolean => {
    if (!canClaimReplace(from, to)) {
      return false;
    }
    replacedSpans.push({ from, to });
    ranges.push(deco.range(from, to));
    return true;
  };

  const listStack: Array<{ kind: "itemize" | "enumerate" | "description"; count: number }> = [];

  tree.iterate({
    enter(nodeRef) {
      const { name, from, to } = nodeRef;
      const node = nodeRef.node;

      // 1. Préambule repliable (ignorant la position 0 par défaut à l'ouverture)
      if (name === "Preamble") {
        // Rogner les retours à la ligne finaux avant `\begin{document}`
        let trimmedTo = to;
        while (trimmedTo > from) {
          const ch = doc.sliceString(trimmedTo - 1, trimmedTo);
          if (ch === "\n" || ch === "\r" || ch === " " || ch === "\t") {
            trimmedTo--;
          } else {
            break;
          }
        }
        if (trimmedTo > from) {
          const editingPreamble = selectionTouches(state, from, trimmedTo, true);
          if (!editingPreamble && isFullLineSpan(doc, from, trimmedTo)) {
            const startLine = doc.lineAt(from);
            const endLine = doc.lineAt(trimmedTo);
            const lineCount = endLine.number - startLine.number + 1;
            const editPos = Math.min(from + 1, trimmedTo);
            if (
              claimReplace(
                startLine.from,
                endLine.to,
                Decoration.replace({
                  widget: new PreamblePillWidget(lineCount, editPos),
                  block: true,
                }),
              )
            ) {
              stats.preamblePills++;
              return false;
            }
          }
          // Si le préambule est ouvert en cours d'édition, encadrer ses lignes sans décorations visuelles internes
          const startLine = doc.lineAt(from).number;
          const endLine = doc.lineAt(trimmedTo).number;
          for (let ln = startLine; ln <= endLine; ln++) {
            const lineObj = doc.line(ln);
            ranges.push(
              Decoration.line({ class: "cm-vis-raw-editing-line" }).range(lineObj.from),
            );
          }
        }
        return false;
      }

      // 2. Balises `\begin{document}` / `\end{document}` discrètes
      if (name === "BeginTag" || name === "EndTag") {
        const envName = getEnvNameFromTag(doc, node);
        if (
          envName === "document" ||
          LIST_ENVS.has(envName) ||
          QUOTE_ENVS.has(envName)
        ) {
          if (!selectionTouches(state, from, to) && isFullLineSpan(doc, from, to)) {
            const lineFrom = doc.lineAt(from);
            const lineTo = doc.lineAt(to);
            const label =
              envName === "document"
                ? name === "BeginTag"
                  ? "Début du document"
                  : "Fin du document"
                : envName === "abstract"
                  ? name === "BeginTag"
                    ? "Résumé"
                    : "Fin du résumé"
                  : envName === "quote" || envName === "quotation"
                    ? name === "BeginTag"
                      ? "Citation"
                      : ""
                    : "";
            if (label) {
              claimReplace(
                lineFrom.from,
                lineTo.to,
                Decoration.replace({
                  widget: new StructuralTagWidget(
                    label,
                    Math.min(from + 1, to),
                    envName === "document",
                  ),
                  block: true,
                }),
              );
            } else {
              claimReplace(
                lineFrom.from,
                lineTo.to,
                Decoration.replace({
                  widget: new StructuralTagWidget(
                    name === "BeginTag" ? `Liste (${envName})` : `Fin (${envName})`,
                    Math.min(from + 1, to),
                    true,
                  ),
                  block: true,
                }),
              );
            }
            return false;
          }
        }
        return undefined;
      }

      // 3. Environnements de listes & citations (`Environment`)
      if (name === "Environment") {
        const envName = getEnvNameFromNode(doc, node);
        if (LIST_ENVS.has(envName)) {
          listStack.push({
            kind: envName as "itemize" | "enumerate" | "description",
            count: 0,
          });
          const beginTag = node.getChild("BeginTag");
          const endTag = node.getChild("EndTag");
          const firstBodyLine = beginTag ? doc.lineAt(beginTag.to).number + 1 : doc.lineAt(from).number + 1;
          const lastBodyLine = endTag ? doc.lineAt(endTag.from).number - 1 : doc.lineAt(to).number;
          for (let ln = firstBodyLine; ln <= lastBodyLine; ln++) {
            const lineObj = doc.line(ln);
            ranges.push(
              Decoration.line({ class: "cm-vis-list-line" }).range(lineObj.from),
            );
          }
          return undefined;
        }
        if (QUOTE_ENVS.has(envName)) {
          const beginTag = node.getChild("BeginTag");
          const endTag = node.getChild("EndTag");
          const firstBodyLine = beginTag ? doc.lineAt(beginTag.to).number + 1 : doc.lineAt(from).number + 1;
          const lastBodyLine = endTag ? doc.lineAt(endTag.from).number - 1 : doc.lineAt(to).number;
          const lineCls =
            envName === "abstract" ? "cm-vis-abstract-line" : "cm-vis-quote-line";
          for (let ln = firstBodyLine; ln <= lastBodyLine; ln++) {
            const lineObj = doc.line(ln);
            ranges.push(Decoration.line({ class: lineCls }).range(lineObj.from));
            stats.quoteLines++;
          }
          return undefined;
        }
        return undefined;
      }

      // 4. Puces de liste (`\item` / `\item[Label]`)
      if (name === "ListItem") {
        const topList = listStack[listStack.length - 1];
        let marker = "•";
        let isLabel = false;
        const optArg = node.getChild("OptionalArg");
        if (optArg && optArg.to - optArg.from >= 2) {
          marker = doc.sliceString(optArg.from + 1, optArg.to - 1).trim() || "•";
          isLabel = true;
        } else if (topList?.kind === "enumerate") {
          topList.count++;
          marker = `${topList.count}.`;
        }
        if (!selectionTouches(state, from, to)) {
          if (
            claimReplace(
              from,
              to,
              Decoration.replace({
                widget: new ListBulletWidget(marker, isLabel, Math.min(from + 1, to)),
              }),
            )
          ) {
            stats.listItems++;
            return false;
          }
        }
        return false;
      }

      // 5. Titres de sections (`\section{...}`, `\subsection{...}`, etc.)
      if (name === "SectionHeading") {
        const cmdNode = node.getChild("HeadingCommand");
        const braceGroup = node.getChild("BraceGroup");
        if (!cmdNode || !braceGroup || !isClosedBraceGroup(braceGroup)) {
          return undefined;
        }
        const cmdName = doc
          .sliceString(cmdNode.from, cmdNode.to)
          .replace(/^\\/, "")
          .replace(/\*$/, "");
        const levelClass = HEADING_LEVEL_CLASS[cmdName] ?? "cm-vis-h2";

        if (!selectionTouches(state, from, to)) {
          const contentFrom = braceGroup.from + 1;
          const contentTo = braceGroup.to - 1;
          if (
            contentTo >= contentFrom &&
            canClaimReplace(from, contentFrom) &&
            canClaimReplace(contentTo, braceGroup.to)
          ) {
            ranges.push(
              Decoration.line({
                class: `cm-vis-heading-line ${levelClass}-line`,
              }).range(doc.lineAt(from).from),
            );
            claimReplace(from, contentFrom, Decoration.replace({}));
            claimReplace(contentTo, braceGroup.to, Decoration.replace({}));
            if (contentTo > contentFrom) {
              ranges.push(
                Decoration.mark({
                  class: `cm-vis-heading ${levelClass}`,
                }).range(contentFrom, contentTo),
              );
            }
            stats.headings++;
          }
        }
        return undefined;
      }

      // 6. Mise en forme en ligne (`\textbf`, `\textit`, `\emph`, `\underline`, `\texttt`, ...)
      if (name === "InlineFormat") {
        const cmdNode = node.getChild("FormatCommand");
        const braceGroup = node.getChild("BraceGroup");
        if (!cmdNode || !braceGroup || !isClosedBraceGroup(braceGroup)) {
          return undefined;
        }
        const cmdName = doc.sliceString(cmdNode.from, cmdNode.to).replace(/^\\/, "");
        const formatClass = FORMAT_CLASS[cmdName];
        if (!formatClass) {
          return undefined;
        }

        if (!selectionTouches(state, from, to)) {
          const contentFrom = braceGroup.from + 1;
          const contentTo = braceGroup.to - 1;
          if (
            contentTo > contentFrom &&
            canClaimReplace(from, contentFrom) &&
            canClaimReplace(contentTo, braceGroup.to)
          ) {
            claimReplace(from, contentFrom, Decoration.replace({}));
            claimReplace(contentTo, braceGroup.to, Decoration.replace({}));
            ranges.push(
              Decoration.mark({ class: formatClass }).range(contentFrom, contentTo),
            );
            stats.inlineFormats++;
          }
        }
        return undefined;
      }

      // 7. Équations KaTeX en ligne (`$...$`, `\(...\)`)
      if (name === "InlineMath") {
        if (!selectionTouches(state, from, to) && to - from >= 2) {
          const raw = doc.sliceString(from, to);
          const isClosed =
            (raw.startsWith("$") && raw.endsWith("$") && raw.length >= 2) ||
            (raw.startsWith("\\(") && raw.endsWith("\\)") && raw.length >= 4);
          if (isClosed) {
            if (
              claimReplace(
                from,
                to,
                Decoration.replace({
                  widget: new KatexMathWidget(raw, false, Math.min(from + 1, to)),
                }),
              )
            ) {
              stats.katexInline++;
              return false;
            }
          }
        }
        return false;
      }

      // 8. Équations KaTeX en bloc (`$$...$$`, `\[...\]`, `\begin{equation}`, `align`, ...)
      if (name === "DisplayMath" || name === "MathEnvironment") {
        if (!selectionTouches(state, from, to) && to - from >= 4) {
          const raw = doc.sliceString(from, to);
          const fullLine = isFullLineSpan(doc, from, to);
          const targetFrom = fullLine ? doc.lineAt(from).from : from;
          const targetTo = fullLine ? doc.lineAt(to).to : to;
          if (
            claimReplace(
              targetFrom,
              targetTo,
              Decoration.replace({
                widget: new KatexMathWidget(raw, true, Math.min(from + 1, to)),
                block: fullLine,
              }),
            )
          ) {
            stats.katexDisplay++;
            return false;
          }
        } else {
          // Formule en cours d'édition : encadrer subtilement ses lignes
          const startLine = doc.lineAt(from).number;
          const endLine = doc.lineAt(to).number;
          for (let ln = startLine; ln <= endLine; ln++) {
            ranges.push(
              Decoration.line({ class: "cm-vis-math-editing-line" }).range(
                doc.line(ln).from,
              ),
            );
          }
        }
        return false;
      }

      // 9. Blocs bruts gris éditables au clic (`RawEnvironment` : tikzpicture, tcolorbox, tabular, encadrePerso, verbatim...)
      if (name === "RawEnvironment") {
        const envName = getEnvNameFromNode(doc, node);
        if (!selectionTouches(state, from, to)) {
          const raw = doc.sliceString(from, to);
          const { preview, totalLines } = buildPreviewExcerpt(raw);
          const fullLine = isFullLineSpan(doc, from, to);
          const targetFrom = fullLine ? doc.lineAt(from).from : from;
          const targetTo = fullLine ? doc.lineAt(to).to : to;
          if (
            claimReplace(
              targetFrom,
              targetTo,
              Decoration.replace({
                widget: new RawBlockWidget(
                  envName,
                  preview,
                  totalLines,
                  Math.min(from + 1, to),
                ),
                block: fullLine,
              }),
            )
          ) {
            stats.rawBlocks++;
            return false;
          }
        } else {
          const startLine = doc.lineAt(from).number;
          const endLine = doc.lineAt(to).number;
          for (let ln = startLine; ln <= endLine; ln++) {
            ranges.push(
              Decoration.line({ class: "cm-vis-raw-editing-line" }).range(
                doc.line(ln).from,
              ),
            );
          }
        }
        return false;
      }

      // 10. Macros personnalisées inconnues (`RawMacro`) -> puce grise éditable au clic
      if (name === "RawMacro") {
        if (!selectionTouches(state, from, to) && to > from) {
          const raw = doc.sliceString(from, to);
          if (
            claimReplace(
              from,
              to,
              Decoration.replace({
                widget: new RawMacroChipWidget(raw, Math.min(from + 1, to)),
              }),
            )
          ) {
            stats.rawMacroChips++;
            return false;
          }
        }
        return false;
      }

      // 11. Commande `\verb|...|` -> style code inline discret
      if (name === "VerbatimCommand" && !selectionTouches(state, from, to)) {
        ranges.push(Decoration.mark({ class: "cm-vis-code" }).range(from, to));
        return false;
      }

      // 12. Commentaires adoucis en Mode Visuel
      if (name === "Comment" || name === "MagicComment") {
        ranges.push(Decoration.mark({ class: "cm-vis-comment" }).range(from, to));
        return false;
      }

      return undefined;
    },
    leave(nodeRef) {
      if (nodeRef.name === "Environment") {
        const envName = getEnvNameFromNode(doc, nodeRef.node);
        if (LIST_ENVS.has(envName)) {
          listStack.pop();
        }
      }
    },
  });

  return {
    decorations: Decoration.set(ranges, true),
    stats,
  };
}

/**
 * Champ d'état CodeMirror 6 portant les décorations (y compris les blocs multi-lignes `block: true`).
 * Ne modifie JAMAIS `state.doc`.
 */
export const visualDecorationsField = StateField.define<DecorationSet>({
  create(state) {
    return buildVisualDecorations(state).decorations;
  },
  update(value, tr) {
    if (
      tr.docChanged ||
      tr.selection != null ||
      syntaxTree(tr.state) !== syntaxTree(tr.startState)
    ) {
      return buildVisualDecorations(tr.state).decorations;
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/**
 * Extension complète du Mode Visuel Wathiqa (`T2.2`).
 */
export function wathiqaVisualModeExtension(): Extension {
  return [
    visualDecorationsField,
    EditorView.editorAttributes.of({ class: "cm-wathiqa-visual" }),
  ];
}
