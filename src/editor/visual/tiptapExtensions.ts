import { Extension, Mark, Node, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { detectTextScriptDirection } from "./latexBilingual.ts";
import {
  FigureBlockView,
  InlineLatexRawView,
  InlineMathView,
  MathBlockView,
  RawLatexBlockView,
  SmartBlockView,
} from "./VisualNodeViews.tsx";

const PRESERVED_BLOCK_TYPES = [
  "heading",
  "paragraph",
  "bulletList",
  "orderedList",
  "descriptionList",
  "blockquote",
  "table",
  "mathBlock",
  "figureBlock",
  "smartBlock",
  "rawLatexBlock",
];

const LATEX_SIZE_CSS_MAP: Record<string, string> = {
  tiny: "0.7em",
  scriptsize: "0.78em",
  footnotesize: "0.85em",
  small: "0.92em",
  normalsize: "1em",
  large: "1.15em",
  Large: "1.32em",
  LARGE: "1.55em",
  huge: "1.82em",
  Huge: "2.1em",
};

export const SuperscriptMark = Mark.create({
  name: "superscript",
  parseHTML() {
    return [{ tag: "sup" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sup", mergeAttributes(HTMLAttributes), 0];
  },
});

export const SubscriptMark = Mark.create({
  name: "subscript",
  parseHTML() {
    return [{ tag: "sub" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sub", mergeAttributes(HTMLAttributes), 0];
  },
});

export const LatexTextStyleMark = Mark.create({
  name: "latexTextStyle",
  addAttributes() {
    return {
      fontFamily: { default: null },
      fontSize: { default: null },
      color: { default: null },
      highlight: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-wathiqa-text-style]" }];
  },
  renderHTML({ HTMLAttributes }) {
    const styles: string[] = [];
    const attrs: Record<string, string> = { "data-wathiqa-text-style": "1" };

    const ff = HTMLAttributes.fontFamily;
    if (ff === "serif") styles.push("font-family: var(--wq-doc-font-main, Georgia, serif)");
    else if (ff === "sans") styles.push("font-family: var(--wq-doc-font-sans, system-ui, sans-serif)");
    else if (ff === "mono") styles.push("font-family: var(--wq-doc-font-mono, ui-monospace, monospace)");
    else if (ff === "smallcaps") styles.push("font-variant: small-caps");
    else if (typeof ff === "string" && ff.trim()) {
      const safeFf = ff.replace(/["\\;{}\r\n]/g, "").trim();
      if (safeFf) {
        styles.push(`font-family: "${safeFf}", var(--wq-doc-font-main, Georgia, serif)`);
      }
    }

    const fsKey = String(HTMLAttributes.fontSize ?? "");
    if (fsKey && LATEX_SIZE_CSS_MAP[fsKey]) {
      styles.push(`font-size: ${LATEX_SIZE_CSS_MAP[fsKey]}`);
    }

    if (typeof HTMLAttributes.color === "string" && HTMLAttributes.color.trim()) {
      styles.push(`color: ${HTMLAttributes.color.trim()}`);
    }
    if (typeof HTMLAttributes.highlight === "string" && HTMLAttributes.highlight.trim()) {
      styles.push(
        `background-color: ${HTMLAttributes.highlight.trim()}; border-radius: 3px; padding: 0 2px`,
      );
    }

    if (styles.length > 0) {
      attrs.style = styles.join("; ");
    }
    return ["span", attrs, 0];
  },
});

/**
 * Conserve sur chaque bloc top-level les métadonnées de diff (`origRaw`, `leadingSep`,
 * `origFingerprint`, `sourceLine`), avec `keepOnSplit: false` pour éviter les collisions
 * lors d'un appui sur `Entrée`.
 */
export const WathiqaBlockPreserveExtension = Extension.create({
  name: "wathiqaBlockPreserve",

  addGlobalAttributes() {
    return [
      {
        types: PRESERVED_BLOCK_TYPES,
        attributes: {
          origRaw: {
            default: null,
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
          leadingSep: {
            default: null,
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
          origFingerprint: {
            default: null,
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
          sourceLine: {
            default: null,
            keepOnSplit: false,
            renderHTML: (attrs) =>
              typeof attrs.sourceLine === "number"
                ? { "data-source-line": String(attrs.sourceLine) }
                : {},
          },
        },
      },
      {
        types: ["paragraph", "heading", "blockquote"],
        attributes: {
          dir: {
            default: null,
            keepOnSplit: false,
            renderHTML: (attrs) => (attrs.dir ? { dir: String(attrs.dir) } : {}),
          },
          dirMode: {
            default: "auto",
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
        },
      },
      {
        types: ["heading"],
        attributes: {
          command: {
            default: null,
            keepOnSplit: false,
            renderHTML: (attrs) =>
              attrs.command ? { "data-latex-cmd": String(attrs.command) } : {},
          },
          starred: {
            default: false,
            keepOnSplit: false,
            renderHTML: (attrs) => (attrs.starred ? { "data-starred": "true" } : {}),
          },
          addToToc: {
            default: false,
            keepOnSplit: false,
            renderHTML: (attrs) => (attrs.addToToc ? { "data-add-to-toc": "true" } : {}),
          },
          shortTitle: {
            default: "",
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
          label: {
            default: "",
            keepOnSplit: false,
            renderHTML: () => ({}),
          },
        },
      },
      {
        types: ["blockquote"],
        attributes: {
          quoteEnv: {
            default: "quote",
            keepOnSplit: false,
            renderHTML: (attrs) => ({
              "data-quote-env": String(attrs.quoteEnv || "quote"),
            }),
          },
        },
      },
    ];
  },
});

export const WathiqaTableExtension = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tableStyle: {
        default: "booktabs",
        keepOnSplit: false,
        renderHTML: (attrs) => ({ "data-table-style": String(attrs.tableStyle || "booktabs") }),
      },
      wrapInTableEnv: {
        default: true,
        keepOnSplit: false,
        renderHTML: () => ({}),
      },
      placement: {
        default: "htbp",
        keepOnSplit: false,
        renderHTML: () => ({}),
      },
      caption: {
        default: "",
        keepOnSplit: false,
        renderHTML: () => ({}),
      },
      label: {
        default: "",
        keepOnSplit: false,
        renderHTML: () => ({}),
      },
      colAligns: {
        default: "",
        keepOnSplit: false,
        renderHTML: () => ({}),
      },
    };
  },
});

function stopInteractiveNodeViewEvent({ event }: { event: Event }): boolean {
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(
    target.closest(
      "input, textarea, select, button, label, math-field, [data-interactive-node='1']",
    ),
  );
}

export const InlineMathNode = Node.create({
  name: "inlineMath",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      rawLatex: {
        default: "$x$",
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-wathiqa-inline-math]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-wathiqa-inline-math": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

export const InlineLatexRawNode = Node.create({
  name: "inlineLatexRaw",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      rawLatex: {
        default: "",
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-wathiqa-inline-raw]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-wathiqa-inline-raw": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineLatexRawView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

export const MathBlockNode = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      rawLatex: {
        default: "\\begin{equation}\n  E = mc^2\n\\end{equation}",
      },
      envName: {
        default: "equation",
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-wathiqa-math-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-wathiqa-math-block": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

export const FigureBlockNode = Node.create({
  name: "figureBlock",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      imagePath: { default: "example-image-a" },
      widthFraction: { default: 0.75 },
      caption: { default: "" },
      label: { default: "" },
      placement: { default: "htbp" },
      layoutMode: { default: "fixed" },
      alignment: { default: "center" },
      wrapSide: { default: "r" },
      gridItemsJson: { default: "" },
      freeXCm: { default: 3 },
      freeYCm: { default: 5 },
      freeLayer: { default: "front" },
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-wathiqa-figure-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-wathiqa-figure-block": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FigureBlockView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

export const RawLatexBlockNode = Node.create({
  name: "rawLatexBlock",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      envName: { default: "" },
      rawLatex: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-wathiqa-raw-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-wathiqa-raw-block": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(RawLatexBlockView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

export const SmartBlockNode = Node.create({
  name: "smartBlock",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      kind: { default: "toc" },
      rawLatex: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-wathiqa-smart-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-wathiqa-smart-block": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SmartBlockView, {
      stopEvent: stopInteractiveNodeViewEvent,
    });
  },
});

const AUTO_BIDI_KEY = new PluginKey("wathiqaAutoBidiDirection");

/**
 * Détecte automatiquement `rtl` / `ltr` en direct à la frappe sur chaque paragraphe et titre
 * tant que son mode direction est `auto` (sans jamais polluer l'historique Ctrl+Z).
 */
export const AutoBidiDirectionExtension = Extension.create({
  name: "wathiqaAutoBidiDirection",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: AUTO_BIDI_KEY,
        appendTransaction(transactions, _oldState, newState) {
          const docSize = newState.doc.content.size;
          const visitedPositions = new Set<number>();
          let hasUserDocChange = false;

          for (let tIdx = 0; tIdx < transactions.length; tIdx++) {
            const tr = transactions[tIdx]!;
            if (!tr.docChanged || tr.getMeta("addToHistory") === false) {
              continue;
            }
            hasUserDocChange = true;
            for (let sIdx = 0; sIdx < tr.mapping.maps.length; sIdx++) {
              const stepMap = tr.mapping.maps[sIdx]!;
              stepMap.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
                let mappedFrom = newStart;
                let mappedTo = newEnd;
                for (let k = sIdx + 1; k < tr.mapping.maps.length; k++) {
                  mappedFrom = tr.mapping.maps[k]!.map(mappedFrom, -1);
                  mappedTo = tr.mapping.maps[k]!.map(mappedTo, 1);
                }
                for (let tNext = tIdx + 1; tNext < transactions.length; tNext++) {
                  const nextTr = transactions[tNext]!;
                  mappedFrom = nextTr.mapping.map(mappedFrom, -1);
                  mappedTo = nextTr.mapping.map(mappedTo, 1);
                }
                const safeFrom = Math.max(0, Math.min(docSize, mappedFrom));
                const safeTo = Math.max(safeFrom, Math.min(docSize, mappedTo));

                const $from = newState.doc.resolve(safeFrom);
                for (let d = $from.depth; d >= 1; d--) {
                  const anc = $from.node(d);
                  if (
                    anc.type.name === "paragraph" ||
                    anc.type.name === "heading"
                  ) {
                    visitedPositions.add($from.before(d));
                    break;
                  }
                }

                if (safeTo > safeFrom) {
                  newState.doc.nodesBetween(safeFrom, safeTo, (node, pos) => {
                    if (
                      node.type.name === "paragraph" ||
                      node.type.name === "heading"
                    ) {
                      visitedPositions.add(pos);
                      return false;
                    }
                    return true;
                  });
                }
              });
            }
          }

          if (!hasUserDocChange || visitedPositions.size === 0) {
            return null;
          }

          const outTr = newState.tr;
          let changed = false;

          for (const pos of visitedPositions) {
            const node = newState.doc.nodeAt(pos);
            if (
              !node ||
              (node.type.name !== "paragraph" && node.type.name !== "heading")
            ) {
              continue;
            }
            if (node.attrs.dirMode === "manual") {
              continue;
            }
            const trimmed = node.textContent.trim();
            const targetDir =
              trimmed.length > 0 ? detectTextScriptDirection(trimmed) : null;
            if ((node.attrs.dir ?? null) !== targetDir) {
              outTr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                dir: targetDir,
              });
              changed = true;
            }
          }

          if (!changed) {
            return null;
          }
          outTr.setMeta("addToHistory", false);
          return outTr;
        },
      }),
    ];
  },
});

export const DescriptionTermNode = Node.create({
  name: "descriptionTerm",
  content: "inline*",
  defining: true,
  parseHTML() {
    return [{ tag: "dt" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["dt", mergeAttributes(HTMLAttributes, { class: "wq-desc-term" }), 0];
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        const { $from } = state.selection;
        if ($from.parent.type.name !== "descriptionTerm") {
          return false;
        }
        const afterTermPos = $from.after();
        if (afterTermPos + 1 <= state.doc.content.size) {
          this.editor.commands.setTextSelection(afterTermPos + 1);
          view.focus();
          return true;
        }
        return false;
      },
    };
  },
});

export const DescriptionDetailsNode = Node.create({
  name: "descriptionDetails",
  content: "inline*",
  defining: true,
  parseHTML() {
    return [{ tag: "dd" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["dd", mergeAttributes(HTMLAttributes, { class: "wq-desc-details" }), 0];
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state } = this.editor;
        const { $from } = state.selection;
        if ($from.parent.type.name !== "descriptionDetails") {
          return false;
        }
        const itemDepth = $from.depth - 1;
        if (itemDepth < 1 || $from.node(itemDepth).type.name !== "descriptionItem") {
          return false;
        }
        const itemNode = $from.node(itemDepth);
        const listDepth = itemDepth - 1;
        const termEmpty = (itemNode.firstChild?.textContent.trim().length ?? 0) === 0;
        const detailsEmpty = $from.parent.textContent.trim().length === 0;

        if (termEmpty && detailsEmpty && listDepth >= 1) {
          const afterList = $from.after(listDepth);
          const itemStart = $from.before(itemDepth);
          const itemEnd = $from.after(itemDepth);
          const listNode = $from.node(listDepth);
          if (listNode.childCount <= 1) {
            return this.editor
              .chain()
              .deleteRange({ from: $from.before(listDepth), to: afterList })
              .insertContentAt($from.before(listDepth), { type: "paragraph" })
              .focus()
              .run();
          }
          return this.editor
            .chain()
            .deleteRange({ from: itemStart, to: itemEnd })
            .insertContentAt(afterList - (itemEnd - itemStart), { type: "paragraph" })
            .focus()
            .run();
        }

        const insertAt = $from.after(itemDepth);
        return this.editor
          .chain()
          .insertContentAt(insertAt, {
            type: "descriptionItem",
            content: [
              { type: "descriptionTerm" },
              { type: "descriptionDetails" },
            ],
          })
          .setTextSelection(insertAt + 2)
          .focus()
          .run();
      },
    };
  },
});

export const DescriptionItemNode = Node.create({
  name: "descriptionItem",
  content: "descriptionTerm descriptionDetails",
  defining: true,
  parseHTML() {
    return [{ tag: "div[data-wq-desc-item]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-wq-desc-item": "1", class: "wq-desc-item" }),
      0,
    ];
  },
});

export const DescriptionListNode = Node.create({
  name: "descriptionList",
  group: "block",
  content: "descriptionItem+",
  parseHTML() {
    return [{ tag: "dl" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["dl", mergeAttributes(HTMLAttributes, { class: "wq-desc-list" }), 0];
  },
});

export function createWathiqaTiptapExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      codeBlock: false,
      horizontalRule: false,
      link: { openOnClick: false },
    }),
    TextAlign.configure({
      types: ["heading", "paragraph"],
    }),
    WathiqaTableExtension.configure({
      resizable: true,
    }),
    TableRow,
    TableHeader,
    TableCell,
    SuperscriptMark,
    SubscriptMark,
    LatexTextStyleMark,
    WathiqaBlockPreserveExtension,
    AutoBidiDirectionExtension,
    DescriptionListNode,
    DescriptionItemNode,
    DescriptionTermNode,
    DescriptionDetailsNode,
    InlineMathNode,
    InlineLatexRawNode,
    MathBlockNode,
    FigureBlockNode,
    SmartBlockNode,
    RawLatexBlockNode,
  ];
}
