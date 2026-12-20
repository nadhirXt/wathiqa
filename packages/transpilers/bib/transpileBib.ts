/**
 * Moteur BibTeX pur TypeScript (T3.10 — .bib, DOI/ISBN, Zotero, APA/IEEE/ISO 690).
 * Zéro dépendance externe, déterministe, compatible Node 24 / Navigateur / Tauri 2.
 */

export type BibEntryType =
  | "article"
  | "book"
  | "inproceedings"
  | "phdthesis"
  | "mastersthesis"
  | "techreport"
  | "online"
  | "misc";

export type BibStyleId = "apa" | "ieee" | "iso690" | "plain";

export interface BibEntry {
  key: string;
  type: BibEntryType;
  title: string;
  author: string;
  year: string;
  journal?: string;
  booktitle?: string;
  publisher?: string;
  volume?: string;
  number?: string;
  pages?: string;
  doi?: string;
  isbn?: string;
  url?: string;
}

const VALID_BIB_TYPES = new Set<BibEntryType>([
  "article",
  "book",
  "inproceedings",
  "phdthesis",
  "mastersthesis",
  "techreport",
  "online",
  "misc",
]);

function normalizeBibType(raw: string): BibEntryType {
  const low = raw.trim().toLowerCase();
  if (VALID_BIB_TYPES.has(low as BibEntryType)) {
    return low as BibEntryType;
  }
  if (low === "incollection" || low === "conference") return "inproceedings";
  if (low === "electronic" || low === "webpage") return "online";
  return "misc";
}

function sanitizeBibKey(raw: string): string {
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9:_-]/g, "");
  return clean || "ref";
}

/**
 * Génère une clé BibTeX propre et unique (ex. `knuth1984texbook`).
 */
export function generateBibKey(
  author: string,
  year: string,
  title: string,
  existingKeys: ReadonlySet<string> = new Set(),
): string {
  const firstAuthor = author.split(/\band\b|;/i)[0]?.trim() ?? "";
  const lastName = firstAuthor.includes(",")
    ? (firstAuthor.split(",")[0] ?? "")
    : (firstAuthor.split(/\s+/).pop() ?? "");
  const cleanAuthor = sanitizeBibKey(lastName).toLowerCase().slice(0, 14) || "ref";
  const cleanYear = (year.match(/\d{4}/)?.[0] ?? "").slice(0, 4);
  const firstWord =
    title
      .split(/\s+/)
      .map((w) => sanitizeBibKey(w).toLowerCase())
      .find((w) => w.length >= 4) ?? "";
  const base = `${cleanAuthor}${cleanYear}${firstWord.slice(0, 10)}` || "ref";

  if (!existingKeys.has(base)) return base;
  for (let i = 0; i < 26; i++) {
    const cand = `${base}${String.fromCharCode(97 + i)}`;
    if (!existingKeys.has(cand)) return cand;
  }
  return `${base}${Date.now().toString().slice(-4)}`;
}

function cleanBibFieldValue(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Parse un fichier `.bib` (BibTeX / BibLaTeX / export Zotero) en liste de `BibEntry`.
 */
export function parseBibtexEntries(rawBib: string): BibEntry[] {
  const text = rawBib.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const entries: BibEntry[] = [];
  const seenKeys = new Set<string>();
  const len = text.length;
  let i = 0;

  while (i < len) {
    const at = text.indexOf("@", i);
    if (at === -1) break;
    i = at + 1;

    // Lire le type d'entrée
    const typeStart = i;
    while (i < len && /[a-zA-Z]/.test(text[i] ?? "")) i++;
    const rawType = text.slice(typeStart, i).trim().toLowerCase();
    while (i < len && /\s/.test(text[i] ?? "")) i++;

    const openCh = text[i];
    if (openCh !== "{" && openCh !== "(") continue;
    const closeCh = openCh === "{" ? "}" : ")";
    i++;

    // Ignorer @comment, @preamble, @string
    if (rawType === "comment" || rawType === "preamble" || rawType === "string") {
      let depth = 1;
      while (i < len && depth > 0) {
        if (text[i] === openCh) depth++;
        else if (text[i] === closeCh) depth--;
        i++;
      }
      continue;
    }

    // Extraire le bloc complet de l'entrée en respectant l'imbrication
    const blockStart = i;
    let depth = 1;
    while (i < len && depth > 0) {
      const ch = text[i];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (closeCh === ")" && ch === ")" && depth === 1) depth = 0;
      i++;
    }
    const block = text.slice(blockStart, i - 1);
    const commaIdx = block.indexOf(",");
    if (commaIdx === -1) continue;

    const key = sanitizeBibKey(block.slice(0, commaIdx).trim());
    if (!key || seenKeys.has(key)) continue;

    const fields: Record<string, string> = {};
    let p = commaIdx + 1;
    const blen = block.length;

    while (p < blen) {
      while (p < blen && /[\s,]/.test(block[p] ?? "")) p++;
      if (p >= blen) break;

      const nameStart = p;
      while (p < blen && /[a-zA-Z0-9_-]/.test(block[p] ?? "")) p++;
      const fieldName = block.slice(nameStart, p).trim().toLowerCase();
      while (p < blen && /\s/.test(block[p] ?? "")) p++;
      if (block[p] !== "=") {
        while (p < blen && block[p] !== ",") p++;
        continue;
      }
      p++; // skip '='
      while (p < blen && /\s/.test(block[p] ?? "")) p++;

      let val = "";
      if (block[p] === "{") {
        p++;
        const vStart = p;
        let d = 1;
        while (p < blen && d > 0) {
          if (block[p] === "{") d++;
          else if (block[p] === "}") d--;
          p++;
        }
        val = block.slice(vStart, p - 1);
      } else if (block[p] === '"') {
        p++;
        const vStart = p;
        while (p < blen && !(block[p] === '"' && block[p - 1] !== "\\")) p++;
        val = block.slice(vStart, p);
        if (block[p] === '"') p++;
      } else {
        const vStart = p;
        while (p < blen && block[p] !== ",") p++;
        val = block.slice(vStart, p);
      }

      if (fieldName) {
        fields[fieldName] = cleanBibFieldValue(val);
      }
    }

    seenKeys.add(key);
    entries.push({
      key,
      type: normalizeBibType(rawType),
      title: fields.title ?? "",
      author: fields.author ?? fields.editor ?? "",
      year: fields.year ?? (fields.date?.slice(0, 4) ?? ""),
      ...(fields.journal || fields.journaltitle
        ? { journal: fields.journal ?? fields.journaltitle }
        : {}),
      ...(fields.booktitle ? { booktitle: fields.booktitle } : {}),
      ...(fields.publisher ? { publisher: fields.publisher } : {}),
      ...(fields.volume ? { volume: fields.volume } : {}),
      ...(fields.number ? { number: fields.number } : {}),
      ...(fields.pages ? { pages: fields.pages } : {}),
      ...(fields.doi ? { doi: fields.doi } : {}),
      ...(fields.isbn ? { isbn: fields.isbn } : {}),
      ...(fields.url ? { url: fields.url } : {}),
    });
  }

  return entries;
}

function escapeBibValue(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(/(?<!\\)&/g, "\\&")
    .replace(/(?<!\\)%/g, "\\%")
    .trim();
}

/**
 * Sérialise une liste d'entrées `BibEntry` en fichier `.bib` propre et déterministe.
 */
export function serializeBibtexEntries(entries: readonly BibEntry[]): string {
  const blocks: string[] = [];
  for (const e of entries) {
    const key = sanitizeBibKey(e.key);
    const lines: string[] = [`@${e.type}{${key},`];
    const pushField = (name: string, val: string | undefined) => {
      if (val && val.trim()) {
        lines.push(`  ${name} = {${escapeBibValue(val)}},`);
      }
    };
    pushField("author", e.author);
    pushField("title", e.title);
    pushField("year", e.year);
    pushField("journal", e.journal);
    pushField("booktitle", e.booktitle);
    pushField("publisher", e.publisher);
    pushField("volume", e.volume);
    pushField("number", e.number);
    pushField("pages", e.pages);
    pushField("doi", e.doi);
    pushField("isbn", e.isbn);
    pushField("url", e.url);
    lines.push("}");
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n") + (blocks.length > 0 ? "\n" : "");
}

/**
 * Convertit un objet Crossref / CSL-JSON en `BibEntry` (100 % testable hors ligne).
 */
export function cslJsonToBibEntry(
  data: Record<string, unknown>,
  existingKeys: ReadonlySet<string> = new Set(),
): BibEntry {
  const rawAuthors = Array.isArray(data.author) ? data.author : [];
  const authors = rawAuthors
    .map((a) => {
      if (typeof a !== "object" || a === null) return "";
      const rec = a as Record<string, unknown>;
      const family = typeof rec.family === "string" ? rec.family.trim() : "";
      const given = typeof rec.given === "string" ? rec.given.trim() : "";
      if (family && given) return `${family}, ${given}`;
      return family || given || (typeof rec.name === "string" ? rec.name.trim() : "");
    })
    .filter(Boolean)
    .join(" and ");

  const titleRaw = Array.isArray(data.title) ? data.title[0] : data.title;
  const title = typeof titleRaw === "string" ? titleRaw.trim() : "";

  const containerRaw = Array.isArray(data["container-title"])
    ? data["container-title"][0]
    : data["container-title"];
  const container = typeof containerRaw === "string" ? containerRaw.trim() : "";

  let year = "";
  const issued = data.issued as { "date-parts"?: number[][] } | undefined;
  const published = data.published as { "date-parts"?: number[][] } | undefined;
  const dp = issued?.["date-parts"]?.[0]?.[0] ?? published?.["date-parts"]?.[0]?.[0];
  if (typeof dp === "number" && Number.isFinite(dp)) {
    year = String(dp);
  }

  const rawType = typeof data.type === "string" ? data.type.toLowerCase() : "";
  const type: BibEntryType = rawType.includes("book")
    ? "book"
    : rawType.includes("proceedings") || rawType.includes("paper-conference")
      ? "inproceedings"
      : rawType.includes("thesis")
        ? "phdthesis"
        : rawType.includes("report")
          ? "techreport"
          : "article";

  const doi = typeof data.DOI === "string" ? data.DOI.trim() : undefined;
  const publisher = typeof data.publisher === "string" ? data.publisher.trim() : undefined;
  const volume = typeof data.volume === "string" ? data.volume.trim() : undefined;
  const issue = typeof data.issue === "string" ? data.issue.trim() : undefined;
  const page = typeof data.page === "string" ? data.page.trim() : undefined;
  const url = typeof data.URL === "string" ? data.URL.trim() : undefined;

  return {
    key: generateBibKey(authors, year, title, existingKeys),
    type,
    title: title || "Sans titre",
    author: authors || "Auteur inconnu",
    year: year || String(new Date().getFullYear()),
    ...(type === "inproceedings" && container ? { booktitle: container } : {}),
    ...(type === "article" && container ? { journal: container } : {}),
    ...(publisher ? { publisher } : {}),
    ...(volume ? { volume } : {}),
    ...(issue ? { number: issue } : {}),
    ...(page ? { pages: page } : {}),
    ...(doi ? { doi } : {}),
    ...(url ? { url } : {}),
  };
}

/**
 * Convertit un objet OpenLibrary Books API (ISBN) en `@book` `BibEntry`.
 */
export function openLibraryToBibEntry(
  isbn: string,
  bookData: Record<string, unknown>,
  existingKeys: ReadonlySet<string> = new Set(),
): BibEntry {
  const title = typeof bookData.title === "string" ? bookData.title.trim() : "Ouvrage";
  const rawAuthors = Array.isArray(bookData.authors) ? bookData.authors : [];
  const authors = rawAuthors
    .map((a) =>
      typeof a === "object" && a !== null && typeof (a as { name?: unknown }).name === "string"
        ? (a as { name: string }).name.trim()
        : "",
    )
    .filter(Boolean)
    .join(" and ");
  const pubDate = typeof bookData.publish_date === "string" ? bookData.publish_date : "";
  const year = pubDate.match(/\d{4}/)?.[0] ?? String(new Date().getFullYear());
  const rawPubs = Array.isArray(bookData.publishers) ? bookData.publishers : [];
  const publisher =
    rawPubs[0] && typeof (rawPubs[0] as { name?: unknown }).name === "string"
      ? (rawPubs[0] as { name: string }).name.trim()
      : undefined;

  return {
    key: generateBibKey(authors, year, title, existingKeys),
    type: "book",
    title,
    author: authors || "Auteur inconnu",
    year,
    ...(publisher ? { publisher } : {}),
    isbn: isbn.replace(/[^0-9Xx-]/g, ""),
  };
}

/**
 * Détecte si une chaîne est un DOI ou un ISBN.
 */
export function detectBibIdentifier(
  raw: string,
): { kind: "doi"; value: string } | { kind: "isbn"; value: string } | null {
  const trimmed = raw.trim();
  const doiMatch = trimmed.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s]+)/i);
  if (doiMatch?.[1]) {
    return { kind: "doi", value: doiMatch[1].replace(/[.,;)]+$/, "") };
  }
  const digits = trimmed.replace(/^(?:isbn[-:\s]*)/i, "").replace(/[-\s]/g, "");
  if (/^(?:\d{9}[\dXx]|\d{13})$/.test(digits)) {
    return { kind: "isbn", value: digits.toUpperCase() };
  }
  return null;
}

/**
 * Recherche en ligne (si réseau disponible) une référence par DOI (Crossref) ou ISBN (OpenLibrary).
 */
export async function lookupBibByIdentifier(
  rawInput: string,
  existingKeys: ReadonlySet<string> = new Set(),
): Promise<BibEntry> {
  const detected = detectBibIdentifier(rawInput);
  if (!detected) {
    throw new Error("Identifiant non reconnu. Entrez un DOI (ex. 10.1145/...) ou un ISBN (10 ou 13 chiffres).");
  }

  if (detected.kind === "doi") {
    const resp = await fetch(
      `https://api.crossref.org/works/${encodeURIComponent(detected.value)}`,
      { headers: { Accept: "application/json" } },
    );
    if (!resp.ok) {
      throw new Error(`DOI introuvable (${resp.status}).`);
    }
    const json = (await resp.json()) as { message?: Record<string, unknown> };
    if (!json.message) {
      throw new Error("Réponse Crossref vide.");
    }
    return cslJsonToBibEntry(json.message, existingKeys);
  }

  const resp = await fetch(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(detected.value)}&format=json&jscmd=data`,
    { headers: { Accept: "application/json" } },
  );
  if (!resp.ok) {
    throw new Error(`ISBN introuvable (${resp.status}).`);
  }
  const json = (await resp.json()) as Record<string, Record<string, unknown>>;
  const book = json[`ISBN:${detected.value}`];
  if (!book) {
    throw new Error(`Aucun livre trouvé pour l'ISBN ${detected.value}.`);
  }
  return openLibraryToBibEntry(detected.value, book, existingKeys);
}

export interface BibliographyBlockSpec {
  style: BibStyleId;
  bibBaseName: string;
  includeUncited: boolean;
}

/**
 * Retourne le style BibTeX standard correspondant au preset académique choisi.
 */
export function resolveBibStyleName(style: BibStyleId): string {
  switch (style) {
    case "apa":
      return "apalike";
    case "ieee":
      return "ieeetr";
    case "iso690":
      return "alpha";
    case "plain":
    default:
      return "plain";
  }
}

export function resolveBibStyleIdFromName(rawName: string): BibStyleId {
  const low = rawName.trim().toLowerCase();
  if (low === "apalike" || low === "apa" || low === "apalike-fr") return "apa";
  if (low === "ieeetr" || low === "ieee" || low === "unsrt") return "ieee";
  if (low === "alpha" || low === "iso690" || low === "alpha-fr") return "iso690";
  return "plain";
}

export function buildBibliographyBlock(spec: BibliographyBlockSpec): string {
  const styleName = resolveBibStyleName(spec.style);
  const cleanBase =
    spec.bibBaseName.replace(/\.bib$/i, "").replace(/[^a-zA-Z0-9._-]/g, "") ||
    "references";
  const lines: string[] = [];
  if (spec.includeUncited) {
    lines.push("\\nocite{*}");
  }
  lines.push(`\\bibliographystyle{${styleName}}`);
  lines.push(`\\bibliography{${cleanBase}}`);
  return lines.join("\n");
}

export function parseBibliographyBlock(rawLatex: string): BibliographyBlockSpec {
  const styleMatch = /\\bibliographystyle\s*\{([^}]+)\}/.exec(rawLatex);
  const bibMatch = /\\bibliography\s*\{([^}]+)\}/.exec(rawLatex);
  const includeUncited = /\\nocite\s*\{\s*\*\s*\}/.test(rawLatex);
  const rawBase = bibMatch?.[1]?.split(",")[0]?.trim() || "references";
  return {
    style: styleMatch?.[1] ? resolveBibStyleIdFromName(styleMatch[1]) : "apa",
    bibBaseName: rawBase.replace(/\.bib$/i, "") || "references",
    includeUncited,
  };
}

/**
 * Construit une commande `\cite{...}` propre pour une ou plusieurs clés.
 */
export function buildCiteCommand(keys: readonly string[]): string {
  const clean = keys.map(sanitizeBibKey).filter(Boolean);
  if (clean.length === 0) return "";
  return `\\cite{${clean.join(",")}}`;
}

/**
 * Injecte ou met à jour `\nocite{*}`, `\bibliographystyle{...}` et `\bibliography{references}`
 * juste avant `\end{document}` (idempotent). Remplace un `\printbibliography` orphelin
 * lorsque `biblatex` n'est pas chargé.
 */
export function ensureBibliographyInSource(
  texSource: string,
  style: BibStyleId,
  bibBaseName = "references",
  opts?: { includeUncited?: boolean },
): string {
  const styleName = resolveBibStyleName(style);
  const cleanBase =
    bibBaseName.replace(/\.bib$/i, "").replace(/[^a-zA-Z0-9._-]/g, "") ||
    "references";
  const nl = texSource.includes("\r\n") ? "\r\n" : "\n";
  let out = texSource;
  const hasBiblatex = /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bbiblatex\b[^}]*\}/.test(out);

  if (!hasBiblatex && /\\printbibliography(?:\s*\[[^\]]*\])?/.test(out)) {
    const replacement = buildBibliographyBlock({
      style,
      bibBaseName: cleanBase,
      includeUncited: Boolean(opts?.includeUncited),
    }).replace(/\n/g, nl);
    out = out.replace(/\\printbibliography(?:\s*\[[^\]]*\])?/, replacement);
    return out;
  }

  if (opts?.includeUncited === false) {
    out = out.replace(/^[ \t]*\\nocite\s*\{\s*\*\s*\}[ \t]*(?:\r?\n)?/gm, "");
  }

  if (/\\bibliographystyle\{[^}]*\}/.test(out)) {
    out = out.replace(
      /\\bibliographystyle\{[^}]*\}/,
      `\\bibliographystyle{${styleName}}`,
    );
  }
  if (/\\bibliography\{[^}]*\}/.test(out)) {
    if (!/\\bibliographystyle\{[^}]*\}/.test(out)) {
      out = out.replace(
        /\\bibliography\{[^}]*\}/,
        `\\bibliographystyle{${styleName}}${nl}\\bibliography{${cleanBase}}`,
      );
    }
    if (opts?.includeUncited === true && !/\\nocite\s*\{\s*\*\s*\}/.test(out)) {
      out = out.replace(
        /\\bibliographystyle\{[^}]*\}/,
        `\\nocite{*}${nl}\\bibliographystyle{${styleName}}`,
      );
    }
    return out;
  }

  const endIdx = out.lastIndexOf("\\end{document}");
  const blockContent = buildBibliographyBlock({
    style,
    bibBaseName: cleanBase,
    includeUncited: Boolean(opts?.includeUncited),
  }).replace(/\n/g, nl);
  const block = `${nl}${blockContent}${nl}`;
  if (endIdx !== -1) {
    return `${out.slice(0, endIdx)}${block}${nl}${out.slice(endIdx)}`;
  }
  return `${out}${block}`;
}
