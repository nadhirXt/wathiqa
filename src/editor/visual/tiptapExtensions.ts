import { Extension, Node, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import {
  FigureBlockView,
  InlineLatexRawView,
  InlineMathView,
  MathBlockView,
  RawLatexBlockView,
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
  "rawLatexBlock",
];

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
    WathiqaBlockPreserveExtension,
    InlineMathNode,
    InlineLatexRawNode,
    MathBlockNode,
    FigureBlockNode,
    RawLatexBlockNode,
  ];
}
