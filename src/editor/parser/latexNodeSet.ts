import { NodeSet, NodeType } from "@lezer/common";
import { styleTags, tags } from "@lezer/highlight";
import { defineLanguageFacet, languageDataProp } from "@codemirror/language";

export const latexLanguageData = defineLanguageFacet({
  commentTokens: { line: "%" },
  closeBrackets: { brackets: ["{", "[", "(", "$"], before: ")]}:;.,>" },
});

/**
 * Identifiants numériques stables des nœuds de l'arbre syntaxique Lezer LaTeX.
 * L'ID 0 est réservé à `NodeType.none` par `@lezer/common`.
 */
export const LatexNodeId = {
  None: 0,
  Document: 1,
  Preamble: 2,
  MagicComment: 3,
  Comment: 4,
  SectionHeading: 5,
  HeadingCommand: 6,
  Environment: 7,
  MathEnvironment: 8,
  RawEnvironment: 9,
  BeginTag: 10,
  EndTag: 11,
  EnvName: 12,
  DisplayMath: 13,
  InlineMath: 14,
  MathCommand: 15,
  InlineFormat: 16,
  FormatCommand: 17,
  ListItem: 18,
  KnownCommand: 19,
  RawMacro: 20,
  CommandName: 21,
  VerbatimCommand: 22,
  BraceGroup: 23,
  OptionalArg: 24,
  BraceDelim: 25,
  EscapedChar: 26,
  MacroParam: 27,
  AlignOperator: 28,
  Paragraph: 29,
  Text: 30,
  ParseError: 31,
} as const;

export type LatexNodeIdValue = (typeof LatexNodeId)[keyof typeof LatexNodeId];

const rawNodeTypes: NodeType[] = [
  NodeType.none,
  NodeType.define({
    id: LatexNodeId.Document,
    name: "Document",
    top: true,
    props: [[languageDataProp, latexLanguageData]],
  }),
  NodeType.define({ id: LatexNodeId.Preamble, name: "Preamble" }),
  NodeType.define({ id: LatexNodeId.MagicComment, name: "MagicComment" }),
  NodeType.define({ id: LatexNodeId.Comment, name: "Comment" }),
  NodeType.define({ id: LatexNodeId.SectionHeading, name: "SectionHeading" }),
  NodeType.define({ id: LatexNodeId.HeadingCommand, name: "HeadingCommand" }),
  NodeType.define({ id: LatexNodeId.Environment, name: "Environment" }),
  NodeType.define({ id: LatexNodeId.MathEnvironment, name: "MathEnvironment" }),
  NodeType.define({ id: LatexNodeId.RawEnvironment, name: "RawEnvironment" }),
  NodeType.define({ id: LatexNodeId.BeginTag, name: "BeginTag" }),
  NodeType.define({ id: LatexNodeId.EndTag, name: "EndTag" }),
  NodeType.define({ id: LatexNodeId.EnvName, name: "EnvName" }),
  NodeType.define({ id: LatexNodeId.DisplayMath, name: "DisplayMath" }),
  NodeType.define({ id: LatexNodeId.InlineMath, name: "InlineMath" }),
  NodeType.define({ id: LatexNodeId.MathCommand, name: "MathCommand" }),
  NodeType.define({ id: LatexNodeId.InlineFormat, name: "InlineFormat" }),
  NodeType.define({ id: LatexNodeId.FormatCommand, name: "FormatCommand" }),
  NodeType.define({ id: LatexNodeId.ListItem, name: "ListItem" }),
  NodeType.define({ id: LatexNodeId.KnownCommand, name: "KnownCommand" }),
  NodeType.define({ id: LatexNodeId.RawMacro, name: "RawMacro" }),
  NodeType.define({ id: LatexNodeId.CommandName, name: "CommandName" }),
  NodeType.define({ id: LatexNodeId.VerbatimCommand, name: "VerbatimCommand" }),
  NodeType.define({ id: LatexNodeId.BraceGroup, name: "BraceGroup" }),
  NodeType.define({ id: LatexNodeId.OptionalArg, name: "OptionalArg" }),
  NodeType.define({ id: LatexNodeId.BraceDelim, name: "BraceDelim" }),
  NodeType.define({ id: LatexNodeId.EscapedChar, name: "EscapedChar" }),
  NodeType.define({ id: LatexNodeId.MacroParam, name: "MacroParam" }),
  NodeType.define({ id: LatexNodeId.AlignOperator, name: "AlignOperator" }),
  NodeType.define({ id: LatexNodeId.Paragraph, name: "Paragraph" }),
  NodeType.define({ id: LatexNodeId.Text, name: "Text" }),
  NodeType.define({
    id: LatexNodeId.ParseError,
    name: "ParseError",
    error: true,
  }),
];

/**
 * `NodeSet` officiel Lezer avec mappage des balises de coloration (`styleTags`).
 * Sert à la fois au Mode Code (coloration syntaxique) et au Mode Visuel (`T2.2`).
 */
export const latexNodeSet: NodeSet = new NodeSet(rawNodeTypes).extend(
  styleTags({
    MagicComment: tags.meta,
    Comment: tags.comment,
    HeadingCommand: tags.heading,
    "BeginTag/CommandName EndTag/CommandName": tags.keyword,
    EnvName: tags.keyword,
    "ListItem/CommandName": tags.keyword,
    "KnownCommand/CommandName": tags.keyword,
    FormatCommand: tags.definition(tags.variableName),
    "RawMacro/CommandName": tags.definition(tags.variableName),
    VerbatimCommand: tags.monospace,
    DisplayMath: tags.number,
    InlineMath: tags.number,
    MathEnvironment: tags.number,
    MathCommand: tags.atom,
    BraceDelim: tags.bracket,
    EscapedChar: tags.operator,
    AlignOperator: tags.operator,
    MacroParam: tags.variableName,
    ParseError: tags.invalid,
  }),
);

export function nodeTypeOf(id: LatexNodeIdValue): NodeType {
  return latexNodeSet.types[id]!;
}
