import { Extension, Mark, Node, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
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
            keepOnSplit: true,
            renderHTML: (attrs) => (attrs.dir ? { dir: String(attrs.dir) } : {}),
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
    return ReactNodeViewRenderer(InlineMathView);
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
    return ReactNodeViewRenderer(InlineLatexRawView);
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
    return ReactNodeViewRenderer(MathBlockView);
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
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-wathiqa-figure-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-wathiqa-figure-block": "1" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FigureBlockView);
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
    return ReactNodeViewRenderer(RawLatexBlockView);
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
    return ReactNodeViewRenderer(SmartBlockView);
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
    InlineMathNode,
    InlineLatexRawNode,
    MathBlockNode,
    FigureBlockNode,
    SmartBlockNode,
    RawLatexBlockNode,
  ];
}
