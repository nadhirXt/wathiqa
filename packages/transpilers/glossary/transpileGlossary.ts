export interface AcronymEntry {
  key: string;
  short: string;
  long: string;
  plural?: string;
}

export type AcronymUsageKind = "ac" | "acs" | "acl" | "acf" | "acp";

export interface UpsertAcronymsOptions {
  sectionTitle?: string;
  printOnlyUsed?: boolean;
  sortAlphabetically?: boolean;
}

export const ACRONYMS_BLOCK_BEGIN = "% BEGIN WATHIQA ACRONYMS";
export const ACRONYMS_BLOCK_END = "% END WATHIQA ACRONYMS";

export const STARTER_ACRONYMS: readonly AcronymEntry[] = [
  { key: "IA", short: "IA", long: "Intelligence Artificielle" },
  { key: "API", short: "API", long: "Application Programming Interface" },
  { key: "PFE", short: "PFE", long: "Projet de Fin d'Études" },
  { key: "PDF", short: "PDF", long: "Portable Document Format" },
  { key: "GPU", short: "GPU", long: "Graphics Processing Unit" },
  { key: "ML", short: "ML", long: "Machine Learning" },
  { key: "REST", short: "REST", long: "Representational State Transfer" },
  { key: "SQL", short: "SQL", long: "Structured Query Language" },
];

export function sanitizeAcronymKey(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_-]/g, "");
}

export function escapeLatexAcronymValue(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "%" || ch === "&" || ch === "#" || ch === "_" || ch === "$") {
      // Count preceding backslashes to avoid double escaping
      let bs = 0;
      for (let j = i - 1; j >= 0 && raw[j] === "\\"; j--) bs++;
      out += bs % 2 === 1 ? ch : `\\${ch}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function readBalancedDelimited(
  src: string,
  start: number,
  openChar: string,
  closeChar: string,
): { value: string; nextIndex: number } | null {
  if (src[start] !== openChar) return null;
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return { value: src.slice(start + 1, i), nextIndex: i + 1 };
      }
    }
    i++;
  }
  return null;
}

function skipWhitespace(src: string, start: number): number {
  let i = start;
  while (i < src.length && /\s/.test(src[i] ?? "")) i++;
  return i;
}

function stripLatexComments(src: string): string {
  return src
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*%/.test(line)) return "";
      let out = "";
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "%") {
          let bs = 0;
          for (let j = i - 1; j >= 0 && line[j] === "\\"; j--) bs++;
          if (bs % 2 === 0) break;
        }
        out += line[i];
      }
      return out;
    })
    .join("\n");
}

function normalizeEntry(entry: AcronymEntry): AcronymEntry | null {
  const key = sanitizeAcronymKey(entry.key);
  if (!key) return null;
  const short = (entry.short || key).trim();
  const long = (entry.long || short).trim();
  const plural = entry.plural?.trim() || undefined;
  return plural ? { key, short, long, plural } : { key, short, long };
}

export function parseAcronymsFromLatex(tex: string): AcronymEntry[] {
  const cleaned = stripLatexComments(tex);
  const byKey = new Map<string, AcronymEntry>();
  const order: string[] = [];

  const acroRegex = /\\acro(plural)?(?![A-Za-z])/g;
  let match: RegExpExecArray | null;
  while ((match = acroRegex.exec(cleaned)) !== null) {
    const isPlural = Boolean(match[1]);
    let pos = skipWhitespace(cleaned, match.index + match[0].length);
    const keyPart = readBalancedDelimited(cleaned, pos, "{", "}");
    if (!keyPart) continue;
    const key = sanitizeAcronymKey(keyPart.value);
    if (!key) continue;

    pos = skipWhitespace(cleaned, keyPart.nextIndex);
    let shortVal: string | null = null;
    if (cleaned[pos] === "[") {
      const optPart = readBalancedDelimited(cleaned, pos, "[", "]");
      if (!optPart) continue;
      shortVal = optPart.value.trim();
      pos = skipWhitespace(cleaned, optPart.nextIndex);
    }

    const longPart = readBalancedDelimited(cleaned, pos, "{", "}");
    if (!longPart) continue;
    const longVal = longPart.value.trim();

    if (isPlural) {
      const existing = byKey.get(key);
      if (existing) {
        existing.plural = longVal;
      } else {
        byKey.set(key, {
          key,
          short: shortVal || key,
          long: key,
          plural: longVal,
        });
        order.push(key);
      }
      continue;
    }

    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        short: shortVal || key,
        long: longVal,
      });
      order.push(key);
    }
  }

  return order.map((k) => byKey.get(k)!);
}

export function countAcronymUsagesInLatex(tex: string): Record<string, number> {
  const cleaned = stripLatexComments(tex);
  const bodyIdx = cleaned.indexOf("\\begin{document}");
  const body = bodyIdx >= 0 ? cleaned.slice(bodyIdx + "\\begin{document}".length) : cleaned;

  const counts: Record<string, number> = {};
  const usageRegex = /\\(?:ac|acs|acl|acf|acp|Ac|Acs|Acl|Acf|Acp)\*?\s*\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = usageRegex.exec(body)) !== null) {
    const key = sanitizeAcronymKey(match[1] ?? "");
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function formatAcronymUsageSnippet(
  key: string,
  kind: AcronymUsageKind = "ac",
): string {
  const cleanKey = sanitizeAcronymKey(key);
  if (!cleanKey) return "";
  return `\\${kind}{${cleanKey}}`;
}

export function serializeAcronymBlock(
  entries: readonly AcronymEntry[],
  options: UpsertAcronymsOptions = {},
): string {
  const seen = new Set<string>();
  const normalized: AcronymEntry[] = [];
  for (const raw of entries) {
    const item = normalizeEntry(raw);
    if (!item || seen.has(item.key)) continue;
    seen.add(item.key);
    normalized.push(item);
  }

  if (normalized.length === 0) return "";

  if (options.sortAlphabetically) {
    normalized.sort((a, b) => a.short.localeCompare(b.short, undefined, { sensitivity: "base" }));
  }

  let longest = normalized[0]!.short;
  for (const item of normalized) {
    if (item.short.length > longest.length) {
      longest = item.short;
    }
  }

  const sectionTitle = (options.sectionTitle ?? "Liste des acronymes").trim();
  const lines: string[] = [ACRONYMS_BLOCK_BEGIN];
  if (sectionTitle) {
    lines.push(`\\section*{${escapeLatexAcronymValue(sectionTitle)}}`);
  }
  lines.push(`\\begin{acronym}[${escapeLatexAcronymValue(longest)}]`);
  for (const item of normalized) {
    const escShort = escapeLatexAcronymValue(item.short);
    const escLong = escapeLatexAcronymValue(item.long);
    lines.push(`  \\acro{${item.key}}[${escShort}]{${escLong}}`);
    if (item.plural) {
      lines.push(`  \\acroplural{${item.key}}{${escapeLatexAcronymValue(item.plural)}}`);
    }
  }
  lines.push("\\end{acronym}");
  lines.push(ACRONYMS_BLOCK_END);
  return lines.join("\n");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ensureAcronymPackage(tex: string, printOnlyUsed: boolean): string {
  const desired = printOnlyUsed
    ? "\\usepackage[printonlyused]{acronym}"
    : "\\usepackage{acronym}";

  const beginDocIdx = tex.indexOf("\\begin{document}");
  if (beginDocIdx < 0) {
    return tex;
  }

  const preamble = tex.slice(0, beginDocIdx);
  const rest = tex.slice(beginDocIdx);
  const pkgRegex = /\\usepackage(?:\[[^\]]*\])?\{acronym\}/;

  if (pkgRegex.test(preamble)) {
    const nextPreamble = preamble.replace(pkgRegex, desired);
    return nextPreamble + rest;
  }

  const trimmedPreamble = preamble.replace(/\s*$/, "");
  return `${trimmedPreamble}\n${desired}\n\n${rest}`;
}

export function upsertAcronymsInLatex(
  tex: string,
  entries: readonly AcronymEntry[],
  options: UpsertAcronymsOptions = {},
): string {
  const block = serializeAcronymBlock(entries, options);
  const managedBlockRegex = new RegExp(
    `${escapeRegExp(ACRONYMS_BLOCK_BEGIN)}[\\s\\S]*?${escapeRegExp(ACRONYMS_BLOCK_END)}`,
  );

  if (!block) {
    if (managedBlockRegex.test(tex)) {
      return tex.replace(managedBlockRegex, "").replace(/\n{3,}/g, "\n\n");
    }
    return tex;
  }

  const printOnlyUsed = options.printOnlyUsed ?? true;
  const withPkg = ensureAcronymPackage(tex, printOnlyUsed);

  // 1) Replace existing managed block in place
  if (managedBlockRegex.test(withPkg)) {
    return withPkg.replace(managedBlockRegex, () => block);
  }

  // 2) Replace existing unmanaged \begin{acronym}...\end{acronym} block in place
  const rawAcronymRegex = /\\begin\{acronym\}(?:\[[^\]]*\])?[\s\S]*?\\end\{acronym\}/;
  if (rawAcronymRegex.test(withPkg)) {
    return withPkg.replace(rawAcronymRegex, () => block);
  }

  // 3) Insert after \tableofcontents, else \maketitle, else \begin{document}
  const anchors = [
    /\\tableofcontents\b/,
    /\\maketitle\b/,
    /\\begin\{document\}/,
  ];
  for (const anchor of anchors) {
    const m = anchor.exec(withPkg);
    if (m) {
      const insertAt = m.index + m[0].length;
      const before = withPkg.slice(0, insertAt);
      const after = withPkg.slice(insertAt).replace(/^\r?\n*/, "");
      return `${before}\n\n${block}\n\n${after}`;
    }
  }

  return `${withPkg.trimEnd()}\n\n${block}\n`;
}
