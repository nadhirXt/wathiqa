import { readZipEntries } from "./zipReader.ts";

export interface ExtractedDocxImage {
  fileName: string;
  latexPath: string;
  bytes: Uint8Array;
}

export interface DocxImportStats {
  headings: number;
  paragraphs: number;
  lists: number;
  tables: number;
  images: number;
  footnotes: number;
  hasArabic: boolean;
}

export interface DocxImportOptions {
  /** Classe LaTeX cible (par défaut "article", ou "report" si useChapters=true) */
  documentClass?: "article" | "report";
  /** Nom de fichier source (pour suggérer le titre si absent) */
  sourceFileName?: string;
}

export interface DocxImportResult {
  texContent: string;
  extractedImages: ExtractedDocxImage[];
  requiredPackages: string[];
  stats: DocxImportStats;
  suggestedFileName: string;
}

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: Array<XmlNode | string>;
}

const XML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (_m, ent: string) => {
    if (ent.startsWith("#x") || ent.startsWith("#X")) {
      const code = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    if (ent.startsWith("#")) {
      const code = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return XML_ENTITY_MAP[ent] ?? `&${ent};`;
  });
}

/**
 * Parseur XML minimaliste pur TypeScript (compatible Node + Browser sans DOMParser).
 */
function parseSimpleXml(xml: string): XmlNode {
  const root: XmlNode = { tag: "#root", attrs: {}, children: [] };
  const stack: XmlNode[] = [root];
  const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    const [, cdata, closingSlash, tagName, attrRaw, selfCloseSlash, textContent] =
      match;
    const parent = stack[stack.length - 1];
    if (!parent) continue;
    if (cdata !== undefined) {
      parent.children.push(cdata);
    } else if (textContent !== undefined) {
      if (textContent.length > 0) {
        parent.children.push(decodeXmlEntities(textContent));
      }
    } else if (tagName !== undefined) {
      if (closingSlash === "/") {
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i]?.tag === tagName) {
            stack.length = i;
            break;
          }
        }
      } else {
        const attrs: Record<string, string> = {};
        const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am: RegExpExecArray | null;
        while ((am = attrRe.exec(attrRaw ?? "")) !== null) {
          const key = am[1];
          if (key) {
            attrs[key] = decodeXmlEntities(am[2] ?? am[3] ?? "");
          }
        }
        const node: XmlNode = { tag: tagName, attrs, children: [] };
        parent.children.push(node);
        if (selfCloseSlash !== "/") {
          stack.push(node);
        }
      }
    }
  }
  return root;
}

function localName(tag: string): string {
  const idx = tag.indexOf(":");
  return idx === -1 ? tag : tag.slice(idx + 1);
}

function getAttr(node: XmlNode, localKey: string): string | undefined {
  for (const [k, v] of Object.entries(node.attrs)) {
    if (k === localKey || localName(k) === localKey) {
      return v;
    }
  }
  return undefined;
}

function findChild(node: XmlNode, name: string): XmlNode | undefined {
  for (const child of node.children) {
    if (typeof child !== "string" && localName(child.tag) === name) {
      return child;
    }
  }
  return undefined;
}

function findChildren(node: XmlNode, name: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of node.children) {
    if (typeof child !== "string" && localName(child.tag) === name) {
      out.push(child);
    }
  }
  return out;
}

function findDescendants(node: XmlNode, name: string): XmlNode[] {
  const out: XmlNode[] = [];
  const visit = (n: XmlNode) => {
    for (const child of n.children) {
      if (typeof child !== "string") {
        if (localName(child.tag) === name) {
          out.push(child);
        }
        visit(child);
      }
    }
  };
  visit(node);
  return out;
}

function collectPlainText(node: XmlNode): string {
  let out = "";
  for (const child of node.children) {
    if (typeof child === "string") {
      out += child;
    } else if (localName(child.tag) === "tab") {
      out += " ";
    } else if (localName(child.tag) === "br") {
      out += " ";
    } else {
      out += collectPlainText(child);
    }
  }
  return out;
}

/**
 * Échappe proprement les caractères spéciaux LaTeX dans un texte brut Word.
 */
export function escapeLatexTextFromDocx(raw: string): string {
  return raw
    .replace(/\u00A0/g, "~")
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([#$%&_{}])/g, "\\$1")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\u2014/g, "---")
    .replace(/\u2013/g, "--");
}

function sanitizeImageFileName(rawPath: string, index: number): string {
  const base = rawPath.split("/").pop() || `image-${index}.png`;
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, "_");
  return clean || `image-${index}.png`;
}

function parseNumberingFormats(xml: string | undefined): Map<string, "itemize" | "enumerate"> {
  const map = new Map<string, "itemize" | "enumerate">();
  if (!xml) return map;
  const root = parseSimpleXml(xml);
  const abstractKind = new Map<string, Map<number, "itemize" | "enumerate">>();

  for (const abs of findDescendants(root, "abstractNum")) {
    const absId = getAttr(abs, "abstractNumId");
    if (!absId) continue;
    const lvlMap = new Map<number, "itemize" | "enumerate">();
    for (const lvl of findChildren(abs, "lvl")) {
      const ilvl = Number(getAttr(lvl, "ilvl") ?? "0");
      const numFmt = getAttr(findChild(lvl, "numFmt") ?? { tag: "", attrs: {}, children: [] }, "val") ?? "bullet";
      const kind: "itemize" | "enumerate" =
        numFmt === "bullet" || numFmt === "none" ? "itemize" : "enumerate";
      lvlMap.set(ilvl, kind);
    }
    abstractKind.set(absId, lvlMap);
  }

  for (const num of findDescendants(root, "num")) {
    const numId = getAttr(num, "numId");
    const absRef = findChild(num, "abstractNumId");
    const absId = absRef ? getAttr(absRef, "val") : undefined;
    if (!numId || !absId) continue;
    const lvlMap = abstractKind.get(absId);
    if (!lvlMap) continue;
    for (const [ilvl, kind] of lvlMap.entries()) {
      map.set(`${numId}:${ilvl}`, kind);
    }
  }
  return map;
}

function parseRelsMap(xml: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!xml) return map;
  const root = parseSimpleXml(xml);
  for (const rel of findDescendants(root, "Relationship")) {
    const id = getAttr(rel, "Id");
    const target = getAttr(rel, "Target");
    if (id && target) {
      map.set(id, target);
    }
  }
  return map;
}

function parseFootnotesMap(xml: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!xml) return map;
  const root = parseSimpleXml(xml);
  for (const fn of findDescendants(root, "footnote")) {
    const id = getAttr(fn, "id");
    const type = getAttr(fn, "type");
    if (!id || type === "separator" || type === "continuationSeparator") {
      continue;
    }
    const text = findChildren(fn, "p")
      .map((p) => collectPlainText(p).trim())
      .filter(Boolean)
      .join(" ");
    if (text) {
      map.set(id, escapeLatexTextFromDocx(text));
    }
  }
  return map;
}

function detectHeadingLevel(styleVal: string | undefined): "title" | 1 | 2 | 3 | 4 | 5 | null {
  if (!styleVal) return null;
  const norm = styleVal.trim().toLowerCase().replace(/\s+/g, "");
  if (norm === "title" || norm === "titre") return "title";
  const m = norm.match(/^(?:heading|titre|überschrift|encabezado|عنوان)([1-6])$/);
  if (m) {
    const n = Number(m[1]);
    return (n >= 5 ? 5 : n) as 1 | 2 | 3 | 4 | 5;
  }
  return null;
}

function isMonospaceFont(fontName: string | undefined): boolean {
  if (!fontName) return false;
  return /courier|consolas|mono|menlo|fira code|source code/i.test(fontName);
}

/**
 * Convertit un fichier `.docx` (Uint8Array) en document `.tex` compilable + images extraites.
 */
export async function importDocxToLatex(
  docxBytes: Uint8Array,
  options: DocxImportOptions = {},
): Promise<DocxImportResult> {
  const entries = await readZipEntries(docxBytes);
  const decoder = new TextDecoder("utf-8");

  const docXmlBytes = entries.get("word/document.xml");
  if (!docXmlBytes) {
    throw new Error("Fichier word/document.xml introuvable dans l'archive .docx.");
  }

  const documentXml = decoder.decode(docXmlBytes);
  const numberingXml = entries.get("word/numbering.xml")
    ? decoder.decode(entries.get("word/numbering.xml")!)
    : undefined;
  const footnotesXml = entries.get("word/footnotes.xml")
    ? decoder.decode(entries.get("word/footnotes.xml")!)
    : undefined;
  const relsXml = entries.get("word/_rels/document.xml.rels")
    ? decoder.decode(entries.get("word/_rels/document.xml.rels")!)
    : undefined;

  const numberingMap = parseNumberingFormats(numberingXml);
  const footnotesMap = parseFootnotesMap(footnotesXml);
  const relsMap = parseRelsMap(relsXml);

  const root = parseSimpleXml(documentXml);
  const body = findDescendants(root, "body")[0];
  if (!body) {
    throw new Error("Corps <w:body> introuvable dans word/document.xml.");
  }

  const requiredPackages = new Set<string>();
  const extractedImages: ExtractedDocxImage[] = [];
  const extractedByRel = new Map<string, ExtractedDocxImage>();

  const stats: DocxImportStats = {
    headings: 0,
    paragraphs: 0,
    lists: 0,
    tables: 0,
    images: 0,
    footnotes: 0,
    hasArabic: false,
  };

  let docTitle: string | null = null;
  const bodyChunks: string[] = [];
  const listStack: Array<"itemize" | "enumerate"> = [];

  const closeListsTo = (targetDepth: number) => {
    while (listStack.length > targetDepth) {
      const kind = listStack.pop()!;
      const indent = "  ".repeat(listStack.length);
      bodyChunks.push(`${indent}\\end{${kind}}`);
    }
  };

  const renderRun = (run: XmlNode, inlineImagesOut: ExtractedDocxImage[]): string => {
    const rPr = findChild(run, "rPr");
    const isBold = Boolean(rPr && findChild(rPr, "b") && getAttr(findChild(rPr, "b")!, "val") !== "0" && getAttr(findChild(rPr, "b")!, "val") !== "false");
    const isItalic = Boolean(rPr && findChild(rPr, "i") && getAttr(findChild(rPr, "i")!, "val") !== "0" && getAttr(findChild(rPr, "i")!, "val") !== "false");
    const isUnderline = Boolean(rPr && findChild(rPr, "u") && getAttr(findChild(rPr, "u")!, "val") !== "none");
    const isStrike = Boolean(rPr && findChild(rPr, "strike") && getAttr(findChild(rPr, "strike")!, "val") !== "0");
    const vertAlign = rPr && findChild(rPr, "vertAlign") ? getAttr(findChild(rPr, "vertAlign")!, "val") : undefined;
    const rFonts = rPr ? findChild(rPr, "rFonts") : undefined;
    const isMono = isMonospaceFont(rFonts ? (getAttr(rFonts, "ascii") ?? getAttr(rFonts, "hAnsi")) : undefined);

    let out = "";
    for (const child of run.children) {
      if (typeof child === "string") continue;
      const ln = localName(child.tag);
      if (ln === "t") {
        const raw = collectPlainText(child);
        if (/[\u0600-\u06FF]/.test(raw)) {
          stats.hasArabic = true;
        }
        out += escapeLatexTextFromDocx(raw);
      } else if (ln === "tab") {
        out += " ";
      } else if (ln === "br") {
        out += " \\\\\n";
      } else if (ln === "footnoteReference") {
        const fnId = getAttr(child, "id");
        if (fnId && footnotesMap.has(fnId)) {
          stats.footnotes++;
          out += `\\footnote{${footnotesMap.get(fnId)!}}`;
        }
      } else if (ln === "drawing" || ln === "pict") {
        const blips = findDescendants(child, "blip");
        for (const blip of blips) {
          const rId = getAttr(blip, "embed") ?? getAttr(blip, "link");
          if (!rId) continue;
          let img = extractedByRel.get(rId);
          if (!img) {
            const target = relsMap.get(rId);
            if (!target) continue;
            const zipKey = target.startsWith("/")
              ? target.slice(1)
              : target.startsWith("word/")
                ? target
                : `word/${target.replace(/^\.\//, "")}`;
            const imgBytes = entries.get(zipKey);
            if (!imgBytes) continue;
            const fileName = sanitizeImageFileName(zipKey, extractedImages.length + 1);
            img = {
              fileName,
              latexPath: `images/${fileName}`,
              bytes: imgBytes,
            };
            extractedByRel.set(rId, img);
            extractedImages.push(img);
          }
          inlineImagesOut.push(img);
        }
      }
    }

    if (!out) return "";

    if (isMono) out = `\\texttt{${out}}`;
    if (isBold) out = `\\textbf{${out}}`;
    if (isItalic) out = `\\textit{${out}}`;
    if (isUnderline) out = `\\underline{${out}}`;
    if (isStrike) {
      requiredPackages.add("ulem");
      out = `\\sout{${out}}`;
    }
    if (vertAlign === "superscript") out = `\\textsuperscript{${out}}`;
    if (vertAlign === "subscript") out = `\\textsubscript{${out}}`;
    return out;
  };

  const renderParagraphInline = (p: XmlNode, inlineImagesOut: ExtractedDocxImage[]): string => {
    let text = "";
    for (const child of p.children) {
      if (typeof child === "string") continue;
      const ln = localName(child.tag);
      if (ln === "r") {
        text += renderRun(child, inlineImagesOut);
      } else if (ln === "hyperlink") {
        for (const hRun of findChildren(child, "r")) {
          text += renderRun(hRun, inlineImagesOut);
        }
      }
    }
    return text.trim();
  };

  const docClass = options.documentClass ?? "article";
  const headingCmdFor = (level: 1 | 2 | 3 | 4 | 5): string => {
    const reportMap: Record<1 | 2 | 3 | 4 | 5, string> = {
      1: "chapter",
      2: "section",
      3: "subsection",
      4: "subsubsection",
      5: "paragraph",
    };
    const articleMap: Record<1 | 2 | 3 | 4 | 5, string> = {
      1: "section",
      2: "subsection",
      3: "subsubsection",
      4: "paragraph",
      5: "subparagraph",
    };
    return docClass === "report" ? reportMap[level] : articleMap[level];
  };

  for (const child of body.children) {
    if (typeof child === "string") continue;
    const ln = localName(child.tag);

    if (ln === "p") {
      const pPr = findChild(child, "pPr");
      const pStyle = pPr ? findChild(pPr, "pStyle") : undefined;
      const styleVal = pStyle ? getAttr(pStyle, "val") : undefined;
      const numPr = pPr ? findChild(pPr, "numPr") : undefined;

      const inlineImages: ExtractedDocxImage[] = [];
      const text = renderParagraphInline(child, inlineImages);
      const heading = detectHeadingLevel(styleVal);

      if (heading === "title") {
        if (text) {
          closeListsTo(0);
          docTitle = text;
        }
        continue;
      }

      if (heading !== null && text) {
        closeListsTo(0);
        stats.headings++;
        bodyChunks.push("");
        bodyChunks.push(`\\${headingCmdFor(heading)}{${text}}`);
        continue;
      }

      if (numPr && text) {
        const ilvlNode = findChild(numPr, "ilvl");
        const numIdNode = findChild(numPr, "numId");
        const ilvl = Math.max(0, Math.min(3, Number(ilvlNode ? getAttr(ilvlNode, "val") : "0") || 0));
        const numId = numIdNode ? getAttr(numIdNode, "val") ?? "1" : "1";
        const listKind = numberingMap.get(`${numId}:${ilvl}`) ?? "itemize";
        const targetDepth = ilvl + 1;

        if (listStack.length > targetDepth) {
          closeListsTo(targetDepth);
        }
        if (listStack.length === targetDepth && listStack[targetDepth - 1] !== listKind) {
          closeListsTo(targetDepth - 1);
        }
        while (listStack.length < targetDepth) {
          const indent = "  ".repeat(listStack.length);
          if (listStack.length === 0) {
            bodyChunks.push("");
            stats.lists++;
          }
          bodyChunks.push(`${indent}\\begin{${listKind}}`);
          listStack.push(listKind);
        }
        const itemIndent = "  ".repeat(listStack.length);
        bodyChunks.push(`${itemIndent}\\item ${text}`);
        continue;
      }

      closeListsTo(0);

      if (text) {
        stats.paragraphs++;
        bodyChunks.push("");
        bodyChunks.push(text);
      }

      for (const img of inlineImages) {
        stats.images++;
        requiredPackages.add("graphicx");
        requiredPackages.add("float");
        bodyChunks.push("");
        bodyChunks.push("\\begin{figure}[H]");
        bodyChunks.push("  \\centering");
        bodyChunks.push(`  \\includegraphics[width=0.75\\textwidth]{${img.latexPath}}`);
        bodyChunks.push(`  \\caption{${escapeLatexTextFromDocx(img.fileName.replace(/\.[^.]+$/, ""))}}`);
        bodyChunks.push("\\end{figure}");
      }
    } else if (ln === "tbl") {
      closeListsTo(0);
      const rows = findChildren(child, "tr");
      if (rows.length === 0) continue;

      let maxCols = 0;
      const parsedRows: Array<Array<{ text: string; span: number }>> = [];
      for (const tr of rows) {
        const cells: Array<{ text: string; span: number }> = [];
        let rowColCount = 0;
        for (const tc of findChildren(tr, "tc")) {
          const tcPr = findChild(tc, "tcPr");
          const gridSpanNode = tcPr ? findChild(tcPr, "gridSpan") : undefined;
          const span = Math.max(1, Number(gridSpanNode ? getAttr(gridSpanNode, "val") : "1") || 1);
          const cellImages: ExtractedDocxImage[] = [];
          const cellText = findChildren(tc, "p")
            .map((p) => renderParagraphInline(p, cellImages))
            .filter(Boolean)
            .join(" ");
          cells.push({ text: cellText, span });
          rowColCount += span;
        }
        maxCols = Math.max(maxCols, rowColCount);
        parsedRows.push(cells);
      }
      if (maxCols === 0) continue;

      stats.tables++;
      requiredPackages.add("booktabs");
      const colSpec = "l".repeat(maxCols);
      bodyChunks.push("");
      bodyChunks.push("\\begin{table}[htbp]");
      bodyChunks.push("  \\centering");
      bodyChunks.push(`  \\begin{tabular}{${colSpec}}`);
      bodyChunks.push("    \\toprule");

      parsedRows.forEach((row, rIdx) => {
        const rendered = row
          .map((cell) => {
            const inner = rIdx === 0 && cell.text ? `\\textbf{${cell.text}}` : cell.text;
            return cell.span > 1 ? `\\multicolumn{${cell.span}}{l}{${inner}}` : inner;
          })
          .join(" & ");
        bodyChunks.push(`    ${rendered} \\\\`);
        if (rIdx === 0 && parsedRows.length > 1) {
          bodyChunks.push("    \\midrule");
        }
      });

      bodyChunks.push("    \\bottomrule");
      bodyChunks.push("  \\end{tabular}");
      bodyChunks.push("\\end{table}");
    }
  }

  closeListsTo(0);

  const preamble: string[] = [];
  if (stats.hasArabic) {
    preamble.push("% !TEX program = lualatex");
    preamble.push(`\\documentclass[11pt,a4paper]{${docClass}}`);
    preamble.push("\\usepackage{fontspec}");
    preamble.push("\\usepackage[french, bidi=basic, provide=*]{babel}");
    preamble.push("\\babelprovide[import, onchar=ids fonts]{arabic}");
    preamble.push("\\babelfont[arabic]{rm}[Renderer=HarfBuzz]{Amiri}");
    requiredPackages.add("fontspec");
    requiredPackages.add("babel");
  } else {
    preamble.push(`\\documentclass[11pt,a4paper]{${docClass}}`);
    preamble.push("\\usepackage[utf8]{inputenc}");
    preamble.push("\\usepackage[T1]{fontenc}");
    preamble.push("\\usepackage{lmodern}");
  }

  if (requiredPackages.has("graphicx")) preamble.push("\\usepackage{graphicx}");
  if (requiredPackages.has("float")) preamble.push("\\usepackage{float}");
  if (requiredPackages.has("booktabs")) preamble.push("\\usepackage{booktabs}");
  if (requiredPackages.has("ulem")) preamble.push("\\usepackage[normalem]{ulem}");

  if (docTitle) {
    preamble.push("");
    preamble.push(`\\title{${docTitle}}`);
    preamble.push("\\author{}");
    preamble.push("\\date{\\today}");
  }

  const lines: string[] = [
    ...preamble,
    "",
    "\\begin{document}",
    ...(docTitle ? ["\\maketitle"] : []),
    ...bodyChunks,
    "",
    "\\end{document}",
    "",
  ];

  const baseName = (options.sourceFileName ?? "document-importe.docx")
    .replace(/\.docx$/i, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-");

  return {
    texContent: lines.join("\n"),
    extractedImages,
    requiredPackages: Array.from(requiredPackages),
    stats,
    suggestedFileName: `${baseName || "document-importe"}.tex`,
  };
}
