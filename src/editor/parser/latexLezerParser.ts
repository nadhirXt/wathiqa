import {
  type Input,
  type PartialParse,
  Parser,
  Tree,
  type TreeFragment,
} from "@lezer/common";
import {
  LatexNodeId,
  type LatexNodeIdValue,
  latexNodeSet,
  nodeTypeOf,
} from "./latexNodeSet.ts";

export interface LatexParseStats {
  reusedFragments: number;
  parsedBlocks: number;
}

const SECTION_COMMANDS = new Set([
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
]);

const INLINE_FORMAT_COMMANDS = new Set([
  "textbf",
  "textit",
  "emph",
  "texttt",
  "underline",
  "textsc",
  "textsf",
  "textrm",
  "textsuperscript",
  "textsubscript",
]);

const KNOWN_STRUCTURAL_COMMANDS = new Set([
  "documentclass",
  "usepackage",
  "RequirePackage",
  "usetikzlibrary",
  "tcbuselibrary",
  "input",
  "include",
  "bibliography",
  "bibliographystyle",
  "title",
  "subtitle",
  "author",
  "date",
  "institute",
  "maketitle",
  "tableofcontents",
  "listoffigures",
  "listoftables",
  "includegraphics",
  "graphicspath",
  "caption",
  "label",
  "ref",
  "eqref",
  "pageref",
  "cite",
  "footnote",
  "centering",
  "raggedright",
  "raggedleft",
  "hfill",
  "vfill",
  "newpage",
  "clearpage",
  "noindent",
  "par",
  "medskip",
  "bigskip",
  "smallskip",
  "vspace",
  "hspace",
  "quad",
  "qquad",
  "newcommand",
  "renewcommand",
  "providecommand",
  "DeclareMathOperator",
  "newenvironment",
  "renewenvironment",
  "newtheorem",
  "theoremstyle",
  "definecolor",
  "colorlet",
  "textcolor",
  "colorbox",
  "babelprovide",
  "babelfont",
  "setmainfont",
  "setsansfont",
  "setmonofont",
  "newfontfamily",
  "setmainlanguage",
  "setotherlanguage",
  "foreignlanguage",
  "textarabic",
  "textfrench",
  "pagestyle",
  "thispagestyle",
  "fancyhf",
  "fancyhead",
  "fancyfoot",
  "titleformat",
  "usetheme",
  "usecolortheme",
  "onslide",
  "only",
  "pause",
  "toprule",
  "midrule",
  "bottomrule",
  "cmidrule",
  "multicolumn",
  "multirow",
  "bibitem",
  "href",
  "url",
  "setlist",
  "setlength",
  "newlength",
  "onehalfspacing",
  "microtypesetup",
  "addto",
  "ifLuaTeX",
  "ifXeTeX",
  "ifPDFTeX",
  "else",
  "fi",
]);

const MATH_ENVIRONMENTS = new Set([
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "multline",
  "multline*",
  "flalign",
  "flalign*",
  "alignat",
  "alignat*",
  "eqnarray",
  "eqnarray*",
  "displaymath",
  "math",
]);

const VISUAL_RENDERABLE_ENVIRONMENTS = new Set([
  "document",
  "itemize",
  "enumerate",
  "description",
  "quote",
  "quotation",
  "abstract",
  "center",
  "flushleft",
  "flushright",
  "otherlanguage",
  "Arabic",
  "figure",
  "figure*",
  "subfigure",
  "table",
  "table*",
  "proof",
  "theoreme",
  "lemme",
  "definition",
  "frame",
  "block",
  "columns",
  "column",
]);

const VERBATIM_ENVIRONMENTS = new Set([
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
]);

interface ChildEntry {
  tree: Tree;
  pos: number;
}

function makeTree(
  id: LatexNodeIdValue,
  from: number,
  to: number,
  children: ChildEntry[] = [],
): Tree {
  const length = Math.max(0, to - from);
  if (children.length === 0) {
    return new Tree(nodeTypeOf(id), [], [], length);
  }
  const childTrees: Tree[] = [];
  const positions: number[] = [];
  for (const c of children) {
    const relPos = c.pos - from;
    if (relPos >= 0 && relPos + c.tree.length <= length) {
      childTrees.push(c.tree);
      positions.push(relPos);
    }
  }
  return new Tree(nodeTypeOf(id), childTrees, positions, length);
}

function isCommandChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 64 /* '@' */
  );
}

interface ReusableEntry {
  tree: Tree;
  start: number;
  end: number;
  fragFrom: number;
  fragTo: number;
  openStart: boolean;
  openEnd: boolean;
}

interface ReusableIndex {
  byStart: Map<number, ReusableEntry>;
}

/**
 * Parcourt les blocs de premier niveau de `node` en traversant les nœuds anonymes
 * (`NodeType.none`) générés par `Tree.balance()` afin que la réutilisation incrémentale
 * fonctionne même sur des documents longs (> 4 blocs).
 */
function collectTopLevelChildren(
  node: Tree,
  nodeTreeStart: number,
  frag: TreeFragment,
  byStart: Map<number, ReusableEntry>,
): void {
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const relPos = node.positions[i];
    if (!(child instanceof Tree) || relPos === undefined) {
      continue;
    }
    const childTreeStart = nodeTreeStart + relPos;
    if (child.type.isAnonymous) {
      collectTopLevelChildren(child, childTreeStart, frag, byStart);
      continue;
    }
    const docStart = childTreeStart - frag.offset;
    const docEnd = docStart + child.length;
    if (docEnd <= frag.from || docStart >= frag.to) {
      continue;
    }
    const safeStart =
      docStart >= frag.from && (!frag.openStart || docStart > frag.from);
    const safeEnd = docEnd <= frag.to && (!frag.openEnd || docEnd < frag.to);
    if (safeStart && safeEnd && docEnd > docStart && child.type.id !== LatexNodeId.Document) {
      if (!byStart.has(docStart)) {
        byStart.set(docStart, {
          tree: child,
          start: docStart,
          end: docEnd,
          fragFrom: frag.from,
          fragTo: frag.to,
          openStart: frag.openStart,
          openEnd: frag.openEnd,
        });
      }
    }
  }
}

/**
 * Indexe les nœuds enfants directs réutilisables (blocs de premier niveau intacts)
 * provenant des `TreeFragment` fournis par CodeMirror 6 lors d'une édition incrémentale.
 */
function indexReusableTopChildren(
  fragments: readonly TreeFragment[],
): ReusableIndex {
  const byStart = new Map<number, ReusableEntry>();

  for (const frag of fragments) {
    if (frag.from >= frag.to) {
      continue;
    }
    if (frag.tree.type.id === LatexNodeId.Document || frag.tree.type.isAnonymous) {
      collectTopLevelChildren(frag.tree, 0, frag, byStart);
    }
  }

  return { byStart };
}

function lastNamedChildId(tree: Tree): number | null {
  for (let i = tree.children.length - 1; i >= 0; i--) {
    const c = tree.children[i];
    if (c instanceof Tree) {
      if (c.type.isAnonymous) {
        const inner = lastNamedChildId(c);
        if (inner !== null) {
          return inner;
        }
      } else {
        return c.type.id;
      }
    }
  }
  return null;
}

function isParagraphBreakAt(src: string, pos: number, limitRel: number): boolean {
  if (pos >= limitRel) {
    return true;
  }
  const ch = src[pos];
  if (ch !== "\n" && !(ch === "\r" && src[pos + 1] === "\n")) {
    return false;
  }
  const nlLen = ch === "\r" ? 2 : 1;
  const nextLineStart = pos + nlLen;
  if (
    nextLineStart >= limitRel ||
    src[nextLineStart] === "\n" ||
    (src[nextLineStart] === "\r" && src[nextLineStart + 1] === "\n")
  ) {
    return true;
  }
  let probe = nextLineStart;
  while (probe < limitRel && (src[probe] === " " || src[probe] === "\t")) {
    probe++;
  }
  return isMajorBlockStart(src, probe);
}

/**
 * Vérifie que la réutilisation d'un nœud top-level produit un arbre strictement
 * identique à un parse complet à partir de `cached.start` (aucun faux positif sur
 * les lookaheads de paragraphe, d'arguments de commande ou d'environnements ouverts).
 */
function canSafelyReuseBlock(
  cached: ReusableEntry,
  src: string,
  rangeFrom: number,
  limitRel: number,
): boolean {
  const relEnd = cached.end - rangeFrom;
  if (relEnd > limitRel || relEnd < 0) {
    return false;
  }

  const id = cached.tree.type.id;

  // 1. Paragraphe : doit toujours se terminer sur une vraie frontière de paragraphe
  if (id === LatexNodeId.Paragraph) {
    return isParagraphBreakAt(src, relEnd, limitRel);
  }

  // 2. Environnement : réutilisable uniquement s'il était proprement fermé par `\end{...}`
  if (
    id === LatexNodeId.Environment ||
    id === LatexNodeId.MathEnvironment ||
    id === LatexNodeId.RawEnvironment
  ) {
    return lastNamedChildId(cached.tree) === LatexNodeId.EndTag;
  }

  // 3. DisplayMath : réutilisable uniquement s'il était proprement fermé (`$$` ou `\]`)
  if (id === LatexNodeId.DisplayMath) {
    const relStart = cached.start - rangeFrom;
    if (relEnd - relStart < 4) {
      return false;
    }
    const tail = src.slice(relEnd - 2, relEnd);
    return tail === "$$" || tail === "\\]";
  }

  // 4. Groupe `{...}` : réutilisable uniquement s'il est fermé par `}`
  if (id === LatexNodeId.BraceGroup) {
    return lastNamedChildId(cached.tree) === LatexNodeId.BraceDelim && cached.tree.length >= 2;
  }

  // 5. Commandes pouvant absorber un argument `[...]` ou `{...}` sur la même ligne
  if (
    id === LatexNodeId.SectionHeading ||
    id === LatexNodeId.InlineFormat ||
    id === LatexNodeId.ListItem ||
    id === LatexNodeId.KnownCommand ||
    id === LatexNodeId.RawMacro ||
    id === LatexNodeId.BeginTag
  ) {
    let probe = relEnd;
    while (probe < limitRel && (src[probe] === " " || src[probe] === "\t")) {
      probe++;
    }
    if (probe < limitRel && (src[probe] === "[" || src[probe] === "{")) {
      return false;
    }
    return true;
  }

  // 6. Commentaires, `\end{...}`, échappements, opérateurs : bornés par eux-mêmes ou `\n`
  if (
    id === LatexNodeId.Comment ||
    id === LatexNodeId.MagicComment ||
    id === LatexNodeId.EndTag ||
    id === LatexNodeId.EscapedChar ||
    id === LatexNodeId.MacroParam ||
    id === LatexNodeId.AlignOperator
  ) {
    return true;
  }

  return false;
}

/**
 * Scanner récursif tolérant aux erreurs et garanti sans perte :
 * chaque nœud créé pointe exactement sur ses offsets UTF-16 `[from, to]` dans `src`.
 */
class LatexScanner {
  readonly src: string;
  readonly len: number;
  readonly baseOffset: number;
  pos: number;

  constructor(src: string, baseOffset: number) {
    this.src = src;
    this.len = src.length;
    this.baseOffset = baseOffset;
    this.pos = 0;
  }

  abs(rel: number): number {
    return this.baseOffset + rel;
  }

  skipSpacesSameLine(): void {
    while (this.pos < this.len) {
      const ch = this.src[this.pos];
      if (ch === " " || ch === "\t") {
        this.pos++;
      } else {
        break;
      }
    }
  }

  skipWhitespace(): void {
    while (this.pos < this.len) {
      const ch = this.src[this.pos];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
        this.pos++;
      } else {
        break;
      }
    }
  }

  peekKeywordAt(offset: number, kw: string): boolean {
    return this.src.startsWith(kw, offset);
  }

  /**
   * Lit un commentaire `% ...` (ou `% !TEX ...` / `% wathiqa-hash:`) jusqu'à la fin de la ligne.
   */
  parseComment(): ChildEntry {
    const start = this.pos;
    let end = this.src.indexOf("\n", start);
    if (end === -1) {
      end = this.len;
    }
    // Exclure le `\r` éventuel pour ne pas englober la fin de ligne
    if (end > start && this.src[end - 1] === "\r") {
      end--;
    }
    this.pos = end;
    const raw = this.src.slice(start, end);
    const id =
      raw.includes("!TEX") || raw.includes("wathiqa-hash:")
        ? LatexNodeId.MagicComment
        : LatexNodeId.Comment;
    return { tree: makeTree(id, this.abs(start), this.abs(end)), pos: this.abs(start) };
  }

  /**
   * Lit `\verb|...|` ou `\verb*+...+` en respectant le délimiteur arbitraire.
   */
  parseVerbatimCommand(): ChildEntry {
    const start = this.pos;
    this.pos += 5; // `\verb`
    if (this.pos < this.len && this.src[this.pos] === "*") {
      this.pos++;
    }
    if (this.pos < this.len) {
      const delim = this.src[this.pos]!;
      this.pos++;
      while (this.pos < this.len && this.src[this.pos] !== delim && this.src[this.pos] !== "\n") {
        this.pos++;
      }
      if (this.pos < this.len && this.src[this.pos] === delim) {
        this.pos++;
      }
    }
    return {
      tree: makeTree(LatexNodeId.VerbatimCommand, this.abs(start), this.abs(this.pos)),
      pos: this.abs(start),
    };
  }

  /**
   * Lit une formule mathématique `$$...$$`, `$...$`, `\[...\]` ou `\(...\)`.
   * Tolérant si la fermeture manque (s'arrête sur ligne vide pour `$` ou fin de fichier).
   */
  parseMath(kind: "dollar" | "double_dollar" | "bracket" | "paren"): ChildEntry {
    const start = this.pos;
    const openLen = kind === "dollar" ? 1 : 2;
    const closeToken =
      kind === "dollar"
        ? "$"
        : kind === "double_dollar"
          ? "$$"
          : kind === "bracket"
            ? "\\]"
            : "\\)";
    const nodeId =
      kind === "double_dollar" || kind === "bracket"
        ? LatexNodeId.DisplayMath
        : LatexNodeId.InlineMath;

    const children: ChildEntry[] = [];
    this.pos += openLen;

    while (this.pos < this.len) {
      if (this.src.startsWith(closeToken, this.pos)) {
        this.pos += closeToken.length;
        break;
      }
      // En mode `$...$`, une double fin de ligne (paragraphe vide) borne un `$` oublié
      if (
        kind === "dollar" &&
        this.src[this.pos] === "\n" &&
        this.pos + 1 < this.len &&
        (this.src[this.pos + 1] === "\n" ||
          (this.src[this.pos + 1] === "\r" && this.src[this.pos + 2] === "\n"))
      ) {
        break;
      }
      const ch = this.src[this.pos]!;
      if (ch === "%") {
        children.push(this.parseComment());
        continue;
      }
      if (ch === "\\") {
        const cmdStart = this.pos;
        this.pos++;
        if (this.pos < this.len && isCommandChar(this.src[this.pos]!)) {
          while (this.pos < this.len && isCommandChar(this.src[this.pos]!)) {
            this.pos++;
          }
        } else if (this.pos < this.len) {
          this.pos++;
        }
        children.push({
          tree: makeTree(LatexNodeId.MathCommand, this.abs(cmdStart), this.abs(this.pos)),
          pos: this.abs(cmdStart),
        });
        continue;
      }
      this.pos++;
    }

    return {
      tree: makeTree(nodeId, this.abs(start), this.abs(this.pos), children),
      pos: this.abs(start),
    };
  }

  /**
   * Lit un groupe `{ ... }` ou un argument optionnel `[ ... ]` récursivement,
   * sans jamais boucler en cas d'accolade ou de crochet non fermé.
   */
  parseDelimitedGroup(openChar: "{" | "[", maxDepth: number): ChildEntry {
    const closeChar = openChar === "{" ? "}" : "]";
    const groupId = openChar === "{" ? LatexNodeId.BraceGroup : LatexNodeId.OptionalArg;
    const start = this.pos;
    const children: ChildEntry[] = [];

    // Délimiteur ouvrant
    children.push({
      tree: makeTree(LatexNodeId.BraceDelim, this.abs(start), this.abs(start + 1)),
      pos: this.abs(start),
    });
    this.pos++;

    let closed = false;
    while (this.pos < this.len) {
      const ch = this.src[this.pos]!;
      if (ch === closeChar) {
        children.push({
          tree: makeTree(LatexNodeId.BraceDelim, this.abs(this.pos), this.abs(this.pos + 1)),
          pos: this.abs(this.pos),
        });
        this.pos++;
        closed = true;
        break;
      }
      // Si un `[` optionnel n'est pas fermé avant un saut de ligne + nouvelle commande de bloc, on stoppe
      if (openChar === "[" && ch === "\n" && this.pos - start > 600) {
        break;
      }
      if (maxDepth > 0) {
        const prevPos = this.pos;
        const inner = this.parseInlineNode(maxDepth - 1, closeChar);
        if (inner) {
          children.push(inner);
        }
        if (this.pos === prevPos) {
          this.pos++;
        }
      } else {
        this.pos++;
      }
    }

    if (!closed) {
      children.push({
        tree: makeTree(LatexNodeId.ParseError, this.abs(this.pos), this.abs(this.pos)),
        pos: this.abs(this.pos),
      });
    }

    return {
      tree: makeTree(groupId, this.abs(start), this.abs(this.pos), children),
      pos: this.abs(start),
    };
  }

  /**
   * Lit `\begin{nom}` ou `\end{nom}` et retourne le nom de l'environnement.
   */
  parseEnvBoundaryTag(kind: "begin" | "end"): { entry: ChildEntry; envName: string } {
    const start = this.pos;
    const cmdLen = kind === "begin" ? 6 : 4; // `\begin` or `\end`
    const children: ChildEntry[] = [];
    children.push({
      tree: makeTree(LatexNodeId.CommandName, this.abs(start), this.abs(start + cmdLen)),
      pos: this.abs(start),
    });
    this.pos += cmdLen;
    this.skipSpacesSameLine();

    let envName = "";
    if (this.pos < this.len && this.src[this.pos] === "{") {
      const openPos = this.pos;
      children.push({
        tree: makeTree(LatexNodeId.BraceDelim, this.abs(openPos), this.abs(openPos + 1)),
        pos: this.abs(openPos),
      });
      this.pos++;
      const nameStart = this.pos;
      while (this.pos < this.len && this.src[this.pos] !== "}" && this.src[this.pos] !== "\n") {
        this.pos++;
      }
      const nameEnd = this.pos;
      envName = this.src.slice(nameStart, nameEnd).trim();
      if (nameEnd > nameStart) {
        children.push({
          tree: makeTree(LatexNodeId.EnvName, this.abs(nameStart), this.abs(nameEnd)),
          pos: this.abs(nameStart),
        });
      }
      if (this.pos < this.len && this.src[this.pos] === "}") {
        children.push({
          tree: makeTree(LatexNodeId.BraceDelim, this.abs(this.pos), this.abs(this.pos + 1)),
          pos: this.abs(this.pos),
        });
        this.pos++;
      }
    }

    // Sur `\begin{env}`, consommer aussi les options immédiates `[...]` ou `{...}` (ex. `\begin{tabular}{lll}`, `\begin{figure}[htbp]`)
    if (kind === "begin") {
      let argGuard = 0;
      while (argGuard < 4) {
        const saved = this.pos;
        this.skipSpacesSameLine();
        if (this.pos < this.len && this.src[this.pos] === "[") {
          children.push(this.parseDelimitedGroup("[", 6));
          argGuard++;
        } else if (
          this.pos < this.len &&
          this.src[this.pos] === "{" &&
          envName !== "document"
        ) {
          children.push(this.parseDelimitedGroup("{", 6));
          argGuard++;
        } else {
          this.pos = saved;
          break;
        }
      }
    }

    const tagId = kind === "begin" ? LatexNodeId.BeginTag : LatexNodeId.EndTag;
    return {
      entry: {
        tree: makeTree(tagId, this.abs(start), this.abs(this.pos), children),
        pos: this.abs(start),
      },
      envName,
    };
  }

  /**
   * Lit un environnement complet `\begin{X} ... \end{X}` en gérant l'imbrication.
   */
  parseEnvironment(maxDepth: number): ChildEntry {
    const start = this.pos;
    const { entry: beginTag, envName } = this.parseEnvBoundaryTag("begin");
    const children: ChildEntry[] = [beginTag];

    const isMathEnv = MATH_ENVIRONMENTS.has(envName);
    const isVerbatimEnv = VERBATIM_ENVIRONMENTS.has(envName);
    const envNodeId = isMathEnv
      ? LatexNodeId.MathEnvironment
      : VISUAL_RENDERABLE_ENVIRONMENTS.has(envName)
        ? LatexNodeId.Environment
        : LatexNodeId.RawEnvironment;

    // Cas verbatim : chercher strictement `\end{envName}` sans interpréter le contenu
    if (isVerbatimEnv && envName) {
      const endNeedle = `\\end{${envName}}`;
      const endIdx = this.src.indexOf(endNeedle, this.pos);
      if (endIdx !== -1) {
        this.pos = endIdx;
        children.push(this.parseEnvBoundaryTag("end").entry);
      } else {
        this.pos = this.len;
      }
      return {
        tree: makeTree(envNodeId, this.abs(start), this.abs(this.pos), children),
        pos: this.abs(start),
      };
    }

    while (this.pos < this.len) {
      // Vérifier `\end{...}` correspondant
      if (this.peekKeywordAt(this.pos, "\\end")) {
        const afterEnd = this.pos + 4;
        if (afterEnd < this.len && !isCommandChar(this.src[afterEnd]!)) {
          const probe = this.peekEnvNameAfter(afterEnd);
          if (probe === envName) {
            children.push(this.parseEnvBoundaryTag("end").entry);
            break;
          }
          // Si on rencontre `\end{document}` alors qu'un sous-environnement n'a pas été fermé,
          // on s'arrête AVANT `\end{document}` pour ne pas avaler la fin du fichier !
          if (probe === "document" && envName !== "document") {
            children.push({
              tree: makeTree(LatexNodeId.ParseError, this.abs(this.pos), this.abs(this.pos)),
              pos: this.abs(this.pos),
            });
            break;
          }
        }
      }

      if (isMathEnv) {
        const ch = this.src[this.pos]!;
        if (ch === "%") {
          children.push(this.parseComment());
          continue;
        }
        if (ch === "\\") {
          const cmdStart = this.pos;
          this.pos++;
          if (this.pos < this.len && isCommandChar(this.src[this.pos]!)) {
            while (this.pos < this.len && isCommandChar(this.src[this.pos]!)) {
              this.pos++;
            }
          } else if (this.pos < this.len) {
            this.pos++;
          }
          children.push({
            tree: makeTree(LatexNodeId.MathCommand, this.abs(cmdStart), this.abs(this.pos)),
            pos: this.abs(cmdStart),
          });
          continue;
        }
        this.pos++;
        continue;
      }

      const prevPos = this.pos;
      const node = this.parseInlineNode(maxDepth > 0 ? maxDepth - 1 : 0, null);
      if (node) {
        children.push(node);
      }
      if (this.pos === prevPos) {
        this.pos++;
      }
    }

    return {
      tree: makeTree(envNodeId, this.abs(start), this.abs(this.pos), children),
      pos: this.abs(start),
    };
  }

  peekEnvNameAfter(offset: number): string | null {
    let i = offset;
    while (i < this.len && (this.src[i] === " " || this.src[i] === "\t")) {
      i++;
    }
    if (i >= this.len || this.src[i] !== "{") {
      return null;
    }
    i++;
    const nameStart = i;
    while (i < this.len && this.src[i] !== "}" && this.src[i] !== "\n") {
      i++;
    }
    if (i >= this.len || this.src[i] !== "}") {
      return null;
    }
    return this.src.slice(nameStart, i).trim();
  }

  /**
   * Lit une commande `\nom` (section, mise en forme, `\item`, connue ou macro inconnue `RawMacro`).
   */
  parseCommand(maxDepth: number): ChildEntry {
    const start = this.pos;
    if (this.peekKeywordAt(start, "\\verb") && start + 5 < this.len && !isCommandChar(this.src[start + 5]!)) {
      return this.parseVerbatimCommand();
    }
    if (this.peekKeywordAt(start, "\\[")) {
      return this.parseMath("bracket");
    }
    if (this.peekKeywordAt(start, "\\(")) {
      return this.parseMath("paren");
    }
    if (this.peekKeywordAt(start, "\\begin")) {
      const nextIdx = start + 6;
      if (nextIdx >= this.len || !isCommandChar(this.src[nextIdx]!)) {
        return this.parseEnvironment(maxDepth);
      }
    }
    if (this.peekKeywordAt(start, "\\end")) {
      const nextIdx = start + 4;
      if (nextIdx >= this.len || !isCommandChar(this.src[nextIdx]!)) {
        return this.parseEnvBoundaryTag("end").entry;
      }
    }

    this.pos++; // passer `\`
    if (this.pos >= this.len || !isCommandChar(this.src[this.pos]!)) {
      // Séquence échappée (`\%`, `\\`, `\{`, `\,`, `\$`)
      if (this.pos < this.len) {
        this.pos++;
      }
      return {
        tree: makeTree(LatexNodeId.EscapedChar, this.abs(start), this.abs(this.pos)),
        pos: this.abs(start),
      };
    }

    const nameStart = this.pos;
    while (this.pos < this.len && isCommandChar(this.src[this.pos]!)) {
      this.pos++;
    }
    const baseName = this.src.slice(nameStart, this.pos);
    if (this.pos < this.len && this.src[this.pos] === "*") {
      this.pos++;
    }
    const cmdEnd = this.pos;

    // 1. Titre de section (`\section`, `\chapter`, `\subsection`...)
    if (SECTION_COMMANDS.has(baseName)) {
      const children: ChildEntry[] = [
        {
          tree: makeTree(LatexNodeId.HeadingCommand, this.abs(start), this.abs(cmdEnd)),
          pos: this.abs(start),
        },
      ];
      const savedAfterCmd = this.pos;
      this.skipSpacesSameLine();
      if (this.pos < this.len && this.src[this.pos] === "[") {
        children.push(this.parseDelimitedGroup("[", maxDepth));
        this.skipSpacesSameLine();
      }
      if (this.pos < this.len && this.src[this.pos] === "{") {
        children.push(this.parseDelimitedGroup("{", maxDepth));
      } else {
        this.pos = savedAfterCmd;
      }
      return {
        tree: makeTree(LatexNodeId.SectionHeading, this.abs(start), this.abs(this.pos), children),
        pos: this.abs(start),
      };
    }

    // 2. Mise en forme en ligne (`\textbf{...}`, `\textit{...}`, `\emph{...}`, `\texttt{...}`)
    if (INLINE_FORMAT_COMMANDS.has(baseName)) {
      const children: ChildEntry[] = [
        {
          tree: makeTree(LatexNodeId.FormatCommand, this.abs(start), this.abs(cmdEnd)),
          pos: this.abs(start),
        },
      ];
      const savedAfterCmd = this.pos;
      this.skipSpacesSameLine();
      if (this.pos < this.len && this.src[this.pos] === "{") {
        children.push(this.parseDelimitedGroup("{", maxDepth));
      } else {
        this.pos = savedAfterCmd;
      }
      return {
        tree: makeTree(LatexNodeId.InlineFormat, this.abs(start), this.abs(this.pos), children),
        pos: this.abs(start),
      };
    }

    // 3. Puce de liste `\item` (+ option `[label]` ou `<1->` Beamer)
    if (baseName === "item") {
      const children: ChildEntry[] = [
        {
          tree: makeTree(LatexNodeId.CommandName, this.abs(start), this.abs(cmdEnd)),
          pos: this.abs(start),
        },
      ];
      const savedAfterCmd = this.pos;
      this.skipSpacesSameLine();
      if (this.pos < this.len && this.src[this.pos] === "[") {
        children.push(this.parseDelimitedGroup("[", maxDepth));
      } else {
        this.pos = savedAfterCmd;
      }
      return {
        tree: makeTree(LatexNodeId.ListItem, this.abs(start), this.abs(this.pos), children),
        pos: this.abs(start),
      };
    }

    // 4. Commande LaTeX connue vs Macro personnalisée inconnue (`RawMacro`)
    const isKnown = KNOWN_STRUCTURAL_COMMANDS.has(baseName);
    const parentId = isKnown ? LatexNodeId.KnownCommand : LatexNodeId.RawMacro;
    const children: ChildEntry[] = [
      {
        tree: makeTree(LatexNodeId.CommandName, this.abs(start), this.abs(cmdEnd)),
        pos: this.abs(start),
      },
    ];

    // Consommer immédiatement les arguments attachés `[...]` et `{...}` (sans franchir de saut de ligne seul)
    let argCount = 0;
    while (argCount < 6 && maxDepth > 0) {
      const saved = this.pos;
      this.skipSpacesSameLine();
      if (this.pos < this.len && this.src[this.pos] === "[") {
        children.push(this.parseDelimitedGroup("[", maxDepth - 1));
        argCount++;
      } else if (this.pos < this.len && this.src[this.pos] === "{") {
        children.push(this.parseDelimitedGroup("{", maxDepth - 1));
        argCount++;
      } else {
        this.pos = saved;
        break;
      }
    }

    return {
      tree: makeTree(parentId, this.abs(start), this.abs(this.pos), children),
      pos: this.abs(start),
    };
  }

  parseInlineNode(maxDepth: number, stopChar: string | null): ChildEntry | null {
    if (this.pos >= this.len) {
      return null;
    }
    const ch = this.src[this.pos]!;
    if (stopChar !== null && ch === stopChar) {
      return null;
    }

    if (ch === "%") {
      return this.parseComment();
    }
    if (ch === "$") {
      return this.peekKeywordAt(this.pos, "$$")
        ? this.parseMath("double_dollar")
        : this.parseMath("dollar");
    }
    if (ch === "\\") {
      return this.parseCommand(maxDepth);
    }
    if (ch === "{") {
      return this.parseDelimitedGroup("{", maxDepth);
    }
    if (ch === "}") {
      // Accolade fermante orpheline -> tolérée via `ParseError` sans casser la suite
      const s = this.pos;
      this.pos++;
      return {
        tree: makeTree(LatexNodeId.ParseError, this.abs(s), this.abs(this.pos)),
        pos: this.abs(s),
      };
    }
    if (ch === "#" && this.pos + 1 < this.len && /[1-9]/.test(this.src[this.pos + 1]!)) {
      const s = this.pos;
      this.pos += 2;
      return {
        tree: makeTree(LatexNodeId.MacroParam, this.abs(s), this.abs(this.pos)),
        pos: this.abs(s),
      };
    }
    if (ch === "&" || ch === "~") {
      const s = this.pos;
      this.pos++;
      return {
        tree: makeTree(LatexNodeId.AlignOperator, this.abs(s), this.abs(this.pos)),
        pos: this.abs(s),
      };
    }

    // Texte courant jusqu'au prochain caractère syntaxique LaTeX ou saut de ligne
    const s = this.pos;
    if (ch === "\n" || ch === "\r") {
      this.pos++;
      return null;
    }
    while (this.pos < this.len) {
      const c = this.src[this.pos]!;
      if (
        c === "\\" ||
        c === "%" ||
        c === "$" ||
        c === "{" ||
        c === "}" ||
        c === "#" ||
        c === "&" ||
        c === "~" ||
        c === "\n" ||
        c === "\r" ||
        (stopChar !== null && c === stopChar)
      ) {
        break;
      }
      this.pos++;
    }
    if (this.pos > s) {
      return {
        tree: makeTree(LatexNodeId.Text, this.abs(s), this.abs(this.pos)),
        pos: this.abs(s),
      };
    }
    return null;
  }
}

/**
 * Parseur incrémental Lezer (`PartialParse`) découpant le document en blocs de premier niveau
 * (`Preamble`, `Comment`, `SectionHeading`, `Environment`, `RawEnvironment`, `MathEnvironment`, `Paragraph`)
 * et réutilisant en O(1) les blocs intacts issus des `TreeFragment` précédents.
 */
class LatexIncrementalParse implements PartialParse {
  private readonly input: Input;
  private readonly rangeFrom: number;
  private readonly rangeTo: number;
  private readonly reusable: ReusableIndex;
  private readonly topChildren: ChildEntry[] = [];
  private readonly onFinishStats?: (stats: LatexParseStats) => void;

  private fullText: string | null = null;
  private scanner: LatexScanner | null = null;
  private preambleChecked = false;
  private reusedCount = 0;
  private parsedCount = 0;

  parsedPos: number;
  stoppedAt: number | null = null;

  constructor(
    input: Input,
    fragments: readonly TreeFragment[],
    ranges: readonly { from: number; to: number }[],
    onFinishStats?: (stats: LatexParseStats) => void,
  ) {
    this.input = input;
    this.rangeFrom = ranges[0]?.from ?? 0;
    this.rangeTo = ranges[ranges.length - 1]?.to ?? input.length;
    this.parsedPos = this.rangeFrom;
    this.reusable = indexReusableTopChildren(fragments);
    this.onFinishStats = onFinishStats;
  }

  stopAt(pos: number): void {
    if (this.stoppedAt !== null && pos > this.stoppedAt) {
      throw new RangeError("Cannot move stoppedAt forward");
    }
    this.stoppedAt = pos;
  }

  private ensureInitialized(): LatexScanner {
    if (!this.scanner) {
      this.fullText = this.input.read(this.rangeFrom, this.rangeTo);
      this.scanner = new LatexScanner(this.fullText, this.rangeFrom);
    }
    return this.scanner;
  }

  advance(): Tree | null {
    const sc = this.ensureInitialized();
    const limitAbs =
      this.stoppedAt !== null ? Math.min(this.stoppedAt, this.rangeTo) : this.rangeTo;
    const limitRel = Math.max(0, limitAbs - this.rangeFrom);

    // 1. Préambule (tout ce qui précède `\begin{document}`), traité comme nœud `Preamble` dédié
    //    Réutilisé en O(1) dès que le préambule n'a pas été modifié lors d'une frappe dans le corps.
    if (!this.preambleChecked && sc.pos === 0) {
      this.preambleChecked = true;
      const beginDocRel = findUncommentedBeginDocument(sc.src);
      if (beginDocRel > 0 && beginDocRel <= limitRel) {
        const preambleEndAbs = this.rangeFrom + beginDocRel;
        const cachedPreamble = this.reusable.byStart.get(this.rangeFrom);
        if (
          cachedPreamble &&
          cachedPreamble.tree.type.id === LatexNodeId.Preamble &&
          cachedPreamble.end === preambleEndAbs
        ) {
          this.topChildren.push({ tree: cachedPreamble.tree, pos: this.rangeFrom });
          sc.pos = beginDocRel;
          this.parsedPos = preambleEndAbs;
          this.reusedCount++;
        } else {
          const preChildren: ChildEntry[] = [];
          const preScanner = new LatexScanner(sc.src.slice(0, beginDocRel), this.rangeFrom);
          while (preScanner.pos < preScanner.len) {
            const prev = preScanner.pos;
            const child = preScanner.parseInlineNode(12, null);
            if (child) {
              preChildren.push(child);
            }
            if (preScanner.pos === prev) {
              preScanner.pos++;
            }
          }
          this.topChildren.push({
            tree: makeTree(
              LatexNodeId.Preamble,
              this.rangeFrom,
              preambleEndAbs,
              preChildren,
            ),
            pos: this.rangeFrom,
          });
          sc.pos = beginDocRel;
          this.parsedPos = preambleEndAbs;
          this.parsedCount++;
        }
      }
    }

    // 2. Traiter un lot borné (~4096 caractères par appel `advance()`) pour garder l'UI fluide
    const budgetEndRel = Math.min(limitRel, sc.pos + 4096);

    while (sc.pos < budgetEndRel) {
      // Sauter les espaces / sauts de ligne entre blocs
      sc.skipWhitespace();
      if (sc.pos >= budgetEndRel) {
        break;
      }

      const absPos = sc.abs(sc.pos);

      // Tentative de réutilisation incrémentale O(1) d'un bloc enfant intact depuis `TreeFragment`
      const cached = this.reusable.byStart.get(absPos);
      if (
        cached &&
        cached.tree.type.id !== LatexNodeId.Preamble &&
        canSafelyReuseBlock(cached, sc.src, this.rangeFrom, limitRel)
      ) {
        this.topChildren.push({ tree: cached.tree, pos: cached.start });
        sc.pos = cached.end - this.rangeFrom;
        this.parsedPos = cached.end;
        this.reusedCount++;
        continue;
      }

      // Sinon parser le prochain bloc top-level
      const prevRel = sc.pos;
      const ch = sc.src[sc.pos]!;

      if (ch === "%") {
        this.topChildren.push(sc.parseComment());
        this.parsedCount++;
      } else if (sc.peekKeywordAt(sc.pos, "\\begin{document}")) {
        // Ouvrir `\begin{document}` comme balise de premier niveau pour que chaque section/bloc
        // du corps du document soit un enfant direct réutilisable incrémentalement !
        const { entry } = sc.parseEnvBoundaryTag("begin");
        this.topChildren.push(entry);
        this.parsedCount++;
      } else if (sc.peekKeywordAt(sc.pos, "\\end{document}")) {
        const { entry } = sc.parseEnvBoundaryTag("end");
        this.topChildren.push(entry);
        this.parsedCount++;
      } else if (
        sc.peekKeywordAt(sc.pos, "\\begin") &&
        (sc.pos + 6 >= sc.len || !isCommandChar(sc.src[sc.pos + 6]!))
      ) {
        this.topChildren.push(sc.parseEnvironment(14));
        this.parsedCount++;
      } else if (ch === "\\") {
        const parsed = sc.parseCommand(14);
        this.topChildren.push(parsed);
        this.parsedCount++;
      } else if (sc.peekKeywordAt(sc.pos, "$$")) {
        this.topChildren.push(sc.parseMath("double_dollar"));
        this.parsedCount++;
      } else {
        // Paragraphe de texte / macros en ligne jusqu'à une ligne vide ou un début de bloc majeur
        const paraStart = sc.pos;
        const paraChildren: ChildEntry[] = [];
        while (sc.pos < limitRel) {
          if (isParagraphBreakAt(sc.src, sc.pos, limitRel)) {
            break;
          }
          const innerPrev = sc.pos;
          const node = sc.parseInlineNode(12, null);
          if (node) {
            paraChildren.push(node);
          }
          if (sc.pos === innerPrev) {
            sc.pos++;
          }
        }
        if (sc.pos > paraStart) {
          this.topChildren.push({
            tree: makeTree(
              LatexNodeId.Paragraph,
              sc.abs(paraStart),
              sc.abs(sc.pos),
              paraChildren,
            ),
            pos: sc.abs(paraStart),
          });
          this.parsedCount++;
        }
      }

      if (sc.pos === prevRel) {
        sc.pos++;
      }
      this.parsedPos = sc.abs(sc.pos);
    }

    if (sc.pos >= limitRel) {
      const finalEnd = Math.max(limitAbs, sc.abs(sc.pos));
      this.parsedPos = finalEnd;
      this.onFinishStats?.({
        reusedFragments: this.reusedCount,
        parsedBlocks: this.parsedCount,
      });
      const root = makeTree(
        LatexNodeId.Document,
        this.rangeFrom,
        finalEnd,
        this.topChildren,
      );
      return root.balance();
    }

    return null;
  }
}

function findUncommentedBeginDocument(src: string): number {
  let pos = 0;
  while (pos < src.length) {
    const idx = src.indexOf("\\begin{document}", pos);
    if (idx === -1) {
      return -1;
    }
    // Vérifier qu'aucun `%` non échappé ne précède sur la même ligne
    const lineStart = src.lastIndexOf("\n", idx) + 1;
    const prefix = src.slice(lineStart, idx);
    let commented = false;
    for (let i = 0; i < prefix.length; i++) {
      if (prefix[i] === "%") {
        let bs = 0;
        let j = i - 1;
        while (j >= 0 && prefix[j] === "\\") {
          bs++;
          j--;
        }
        if (bs % 2 === 0) {
          commented = true;
          break;
        }
      }
    }
    if (!commented) {
      return idx;
    }
    pos = idx + 16;
  }
  return -1;
}

function isMajorBlockStart(src: string, pos: number): boolean {
  if (src.startsWith("$$", pos)) {
    return true;
  }
  if (src[pos] !== "\\") {
    return false;
  }
  if (
    src.startsWith("\\begin{", pos) ||
    src.startsWith("\\end{document}", pos) ||
    src.startsWith("\\[", pos)
  ) {
    return true;
  }
  let end = pos + 1;
  while (end < src.length && isCommandChar(src[end]!)) {
    end++;
  }
  return SECTION_COMMANDS.has(src.slice(pos + 1, end));
}

export interface LatexTreeValidationResult {
  valid: boolean;
  nodeCount: number;
  error: string | null;
}

/**
 * Vérifie les invariants « zéro perte » sur un arbre Lezer LaTeX :
 * 1. Bornes valides `0 <= from <= to <= source.length` pour chaque nœud ;
 * 2. Inclusion stricte parent/enfant (`parent.from <= child.from && child.to <= parent.to`) ;
 * 3. Monotonie stricte des frères (`prevSibling.to <= nextSibling.from`) ;
 * 4. La racine `Document` couvre exactement `[0, source.length]`.
 */
export function validateLatexTreeInvariants(
  tree: Tree,
  source: string,
): LatexTreeValidationResult {
  const top = tree.topNode;
  if (top.name !== "Document") {
    return { valid: false, nodeCount: 0, error: `Racine attendue Document, reçu ${top.name}` };
  }
  if (top.from !== 0 || top.to !== source.length) {
    return {
      valid: false,
      nodeCount: 1,
      error: `Couverture racine invalide [${top.from}, ${top.to}] != [0, ${source.length}]`,
    };
  }

  let nodeCount = 0;
  let error: string | null = null;

  const stack: Array<{ from: number; to: number; lastChildTo: number }> = [];
  tree.iterate({
    enter(node) {
      if (error !== null) {
        return false;
      }
      nodeCount++;
      if (node.from < 0 || node.to < node.from || node.to > source.length) {
        error = `Offsets hors limites sur ${node.name}: [${node.from}, ${node.to}] (len=${source.length})`;
        return false;
      }
      const parent = stack[stack.length - 1];
      if (parent) {
        if (node.from < parent.from || node.to > parent.to) {
          error = `Enfant ${node.name}[${node.from},${node.to}] sort du parent [${parent.from},${parent.to}]`;
          return false;
        }
        if (node.from < parent.lastChildTo) {
          error = `Chevauchement de frères sur ${node.name}[${node.from},${node.to}] après ${parent.lastChildTo}`;
          return false;
        }
        parent.lastChildTo = node.to;
      }
      stack.push({ from: node.from, to: node.to, lastChildTo: node.from });
    },
    leave() {
      stack.pop();
    },
  });

  return { valid: error === null, nodeCount, error };
}

/**
 * Parseur Lezer LaTeX incrémental officiel de Wathiqa (`T2.1`).
 */
export class WathiqaLatexParser extends Parser {
  lastStats: LatexParseStats = { reusedFragments: 0, parsedBlocks: 0 };

  createParse(
    input: Input,
    fragments: readonly TreeFragment[],
    ranges: readonly { from: number; to: number }[],
  ): PartialParse {
    return new LatexIncrementalParse(input, fragments, ranges, (stats) => {
      this.lastStats = stats;
    });
  }
}

export const wathiqaLatexParser = new WathiqaLatexParser();

export { latexNodeSet };
