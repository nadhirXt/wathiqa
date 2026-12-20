export interface EssentialPackageSpec {
  pkg: string;
  options?: string;
}

export const ESSENTIAL_ACADEMIC_PACKAGES: readonly EssentialPackageSpec[] = [
  { pkg: "xcolor" },
  { pkg: "amsmath" },
  { pkg: "amssymb" },
  { pkg: "amsthm" },
  { pkg: "mathtools" },
  { pkg: "graphicx" },
  { pkg: "float" },
  { pkg: "caption" },
  { pkg: "subcaption" },
  { pkg: "wrapfig" },
  { pkg: "eso-pic" },
  { pkg: "booktabs" },
  { pkg: "multirow" },
  { pkg: "array" },
  { pkg: "tabularx" },
  { pkg: "enumitem" },
  { pkg: "microtype", options: "expansion=false" },
  { pkg: "setspace" },
  { pkg: "ulem", options: "normalem" },
  { pkg: "tcolorbox" },
  { pkg: "listings" },
  { pkg: "tikz" },
  { pkg: "hyperref" },
];

export const ESSENTIAL_BEAMER_PACKAGES: readonly EssentialPackageSpec[] = [
  { pkg: "mathtools" },
  { pkg: "booktabs" },
  { pkg: "multirow" },
  { pkg: "array" },
  { pkg: "tabularx" },
  { pkg: "microtype", options: "expansion=false" },
  { pkg: "ulem", options: "normalem" },
  { pkg: "tcolorbox" },
  { pkg: "listings" },
  { pkg: "tikz" },
  { pkg: "eso-pic" },
];

function formatUsepackageLine(spec: EssentialPackageSpec): string {
  return spec.options
    ? `\\usepackage[${spec.options}]{${spec.pkg}}`
    : `\\usepackage{${spec.pkg}}`;
}

/**
 * Génère les lignes `\usepackage{...}` du pack académique complet (ou du
 * sous-ensemble sûr pour `beamer`) dans l'ordre canonique sans conflit.
 */
export function buildEssentialAcademicPackagesBlock(opts?: {
  isBeamer?: boolean;
  includeHyperref?: boolean;
}): string[] {
  const isBeamer = Boolean(opts?.isBeamer);
  const includeHyperref = opts?.includeHyperref !== false && !isBeamer;
  const list = isBeamer ? ESSENTIAL_BEAMER_PACKAGES : ESSENTIAL_ACADEMIC_PACKAGES;
  return list
    .filter((item) => includeHyperref || item.pkg !== "hyperref")
    .map(formatUsepackageLine);
}

export interface AutoPackageResolveOptions {
  /**
   * Extra packages already loaded by an external included file (e.g.
   * `.wathiqa/wathiqa-theme.tex`) so we never emit duplicate/clashing `\usepackage`.
   */
  alreadyLoadedPackages?: readonly string[];
  /**
   * Extra TikZ libraries already loaded by an external included file.
   */
  alreadyLoadedTikzLibraries?: readonly string[];
}

export interface AutoPackageResolveResult {
  nextSource: string;
  addedPackages: string[];
  addedTikzLibraries: string[];
  changed: boolean;
}

interface PackageRule {
  pkg: string;
  options?: string;
  postLine?: string;
  priority: number; // Lower = loaded earlier; hyperref = 999 (always last)
  patterns: RegExp[];
}

const PACKAGE_RULES: readonly PackageRule[] = [
  // Core color & math foundations first
  {
    pkg: "xcolor",
    priority: 10,
    patterns: [
      /\\textcolor(?:\[[^\]]*\])?\{/,
      /\\colorbox(?:\[[^\]]*\])?\{/,
      /\\fcolorbox(?:\[[^\]]*\])?\{/,
      /\\definecolor\{/,
      /\\pagecolor(?:\[[^\]]*\])?\{/,
      /\\color(?:\[[^\]]*\])?\{/,
    ],
  },
  {
    pkg: "amsmath",
    priority: 15,
    patterns: [
      /\\begin\{(?:align|align\*|gather|gather\*|multline|multline\*|flalign|flalign\*|split|cases|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix)\}/,
      /\\(?:dfrac|tfrac|text|operatorname|eqref|substack|binom|dbinom|tbinom|iint|iiint|idotsint)\b/,
    ],
  },
  {
    pkg: "amssymb",
    priority: 20,
    patterns: [
      /\\(?:mathbb|mathfrak|therefore|because|leqslant|geqslant|varnothing|blacksquare|square|nexists|nsubseteq|varsubsetneq|checkmark|gtrless|lessgtr|lesssim|gtrsim)\b/,
    ],
  },
  {
    pkg: "mathtools",
    priority: 25,
    patterns: [
      /\\(?:coloneqq|eqqcolon|DeclarePairedDelimiter|xhookrightarrow|xhookleftarrow|dcases|rcases|prescript|mathclap|smashoperator)\b/,
    ],
  },
  {
    pkg: "amsthm",
    priority: 28,
    patterns: [
      /\\begin\{(?:proof|theorem|lemma|proposition|corollary|definition|example|remark)\}/,
      /\\theoremstyle\{/,
    ],
  },
  {
    pkg: "cancel",
    priority: 30,
    patterns: [/\\(?:cancel|bcancel|xcancel|cancelto)\{/],
  },
  {
    pkg: "bm",
    priority: 32,
    patterns: [/\\bm\{/],
  },
  // Graphics, figures & exact placement
  {
    pkg: "graphicx",
    priority: 35,
    patterns: [
      /\\includegraphics(?:\[[^\]]*\])?\{/,
      /\\resizebox\{/,
      /\\rotatebox(?:\[[^\]]*\])?\{/,
      /\\scalebox\{/,
    ],
  },
  {
    pkg: "float",
    priority: 40,
    patterns: [/\\begin\{(?:figure|table)\}\[H\]/],
  },
  {
    pkg: "wrapfig",
    priority: 42,
    patterns: [/\\begin\{(?:wrapfigure|wraptable)\}/],
  },
  {
    pkg: "subcaption",
    priority: 44,
    patterns: [/\\begin\{(?:subfigure|subtable)\}/, /\\subcaptionbox\b/],
  },
  {
    pkg: "eso-pic",
    priority: 46,
    patterns: [
      /\\AddToShipoutPicture(?:FG|BG)\*?\{/,
      /\\AtPageUpperLeft\{/,
      /\\AtPageLowerLeft\{/,
    ],
  },
  {
    pkg: "caption",
    priority: 48,
    patterns: [/\\captionof\{/],
  },
  // Tables
  {
    pkg: "booktabs",
    priority: 50,
    patterns: [/\\(?:toprule|midrule|bottomrule|cmidrule|addlinespace)\b/],
  },
  {
    pkg: "multirow",
    priority: 52,
    patterns: [/\\multirow\b/],
  },
  {
    pkg: "tabularx",
    priority: 54,
    patterns: [/\\begin\{tabularx\}/],
  },
  {
    pkg: "longtable",
    priority: 56,
    patterns: [/\\begin\{longtable\}/],
  },
  {
    pkg: "colortbl",
    priority: 58,
    patterns: [/\\(?:cellcolor|rowcolor|columncolor)(?:\[[^\]]*\])?\{/],
  },
  // Text formatting & lists
  {
    pkg: "ulem",
    options: "normalem",
    priority: 62,
    patterns: [/\\(?:sout|uwave|xout|dashuline|dotuline)\{/],
  },
  {
    pkg: "soul",
    priority: 64,
    patterns: [/\\hl\{/],
  },
  {
    pkg: "enumitem",
    priority: 66,
    patterns: [
      /\\begin\{(?:itemize|enumerate|description)\}\[(?:label|leftmargin|itemsep|nosep|topsep|start|resume)/,
      /\\setlist\b/,
    ],
  },
  {
    pkg: "multicol",
    priority: 68,
    patterns: [/\\begin\{multicols\}/],
  },
  // Boxes & code
  {
    pkg: "tcolorbox",
    priority: 72,
    patterns: [/\\begin\{tcolorbox\}/, /\\newtcolorbox\b/, /\\tcbox\b/],
  },
  {
    pkg: "listings",
    priority: 74,
    patterns: [/\\begin\{lstlisting\}/, /\\lstinline\b/, /\\lstset\{/],
  },
  // TikZ & PGFPlots
  {
    pkg: "tikz",
    priority: 80,
    patterns: [/\\begin\{tikzpicture\}/, /\\tikz(?:\[|\{|\s)/],
  },
  {
    pkg: "pgfplots",
    priority: 82,
    postLine: "\\pgfplotsset{compat=1.18}",
    patterns: [/\\begin\{axis\}/, /\\addplot\b/],
  },
  // Sciences & algorithms
  {
    pkg: "siunitx",
    priority: 86,
    patterns: [/\\(?:SI|si|qty|unit|num|ang)\{/],
  },
  {
    pkg: "mhchem",
    priority: 88,
    patterns: [/\\ce\{/],
  },
  {
    pkg: "algorithm2e",
    priority: 90,
    patterns: [/\\begin\{algorithm\}/, /\\(?:KwIn|KwOut|SetKw|KwData|KwResult)\b/],
  },
  // Always LAST!
  {
    pkg: "hyperref",
    priority: 999,
    patterns: [/\\href\{/, /\\url\{/, /\\hyperref\[/],
  },
];

const TIKZ_LIB_RULES: ReadonlyArray<{ lib: string; pattern: RegExp }> = [
  { lib: "arrows.meta", pattern: /-(?:\{?Stealth|\{?Latex)|\bStealth\b/ },
  { lib: "shapes.geometric", pattern: /\b(?:diamond|ellipse|cylinder|trapezium|regular polygon)\b/ },
  { lib: "shapes.symbols", pattern: /\b(?:cloud|starburst|signal)\b/ },
  { lib: "shadows", pattern: /\bdrop shadow\b/ },
  { lib: "fit", pattern: /\bfit=\(/ },
  { lib: "positioning", pattern: /\b(?:right|left|above|below)\s+of=/ },
  { lib: "calc", pattern: /\(\$/ },
  { lib: "backgrounds", pattern: /\\begin\{pgfonlayer\}\{background\}/ },
  { lib: "decorations.pathmorphing", pattern: /\bdecorate\b.*\bsnake\b|\bzigzag\b/ },
];

const BEAMER_BUILTIN_PACKAGES = new Set([
  "xcolor",
  "hyperref",
  "graphicx",
  "amsmath",
  "amssymb",
  "amsthm",
]);

function stripComments(tex: string): string {
  return tex
    .split("\n")
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "%") {
          let bs = 0;
          let j = i - 1;
          while (j >= 0 && line[j] === "\\") {
            bs++;
            j--;
          }
          if (bs % 2 === 0) {
            return line.slice(0, i);
          }
        }
      }
      return line;
    })
    .join("\n");
}

function stripVerbatimBodies(body: string): string {
  return body
    .replace(/\\begin\{verbatim\}[\s\S]*?\\end\{verbatim\}/g, "")
    .replace(/\\begin\{lstlisting\}(?:\[[^\]]*\])?[\s\S]*?\\end\{lstlisting\}/g, "\\begin{lstlisting}\\end{lstlisting}")
    .replace(/\\begin\{minted\}(?:\[[^\]]*\])?\{[^}]*\}[\s\S]*?\\end\{minted\}/g, "");
}

function parseLoadedPackages(preambleNoComments: string): Set<string> {
  const loaded = new Set<string>();
  const re = /\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(preambleNoComments)) !== null) {
    const names = m[1]!.split(",");
    for (const raw of names) {
      const clean = raw.trim();
      if (clean) loaded.add(clean);
    }
  }
  return loaded;
}

function parseLoadedTikzLibraries(preambleNoComments: string): Set<string> {
  const libs = new Set<string>();
  const re = /\\usetikzlibrary\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(preambleNoComments)) !== null) {
    const names = m[1]!.split(",");
    for (const raw of names) {
      const clean = raw.trim();
      if (clean) libs.add(clean);
    }
  }
  return libs;
}

/**
 * Automatically detects every LaTeX package and `\usetikzlibrary{...}` required
 * by the document body and injects only the missing ones into the preamble in
 * canonical conflict-free order (`hyperref` always last, Beamer & theme aware).
 */
export function resolveAndInjectAutoPackages(
  source: string,
  options: AutoPackageResolveOptions = {},
): AutoPackageResolveResult {
  const hasCrlf = source.includes("\r\n");
  const normalized = source.replace(/\r\n/g, "\n");

  const beginDocMatch = /^[^%\n]*\\begin\s*\{\s*document\s*\}/m.exec(normalized);
  if (!beginDocMatch || beginDocMatch.index === undefined) {
    return {
      nextSource: source,
      addedPackages: [],
      addedTikzLibraries: [],
      changed: false,
    };
  }

  const beginIdx = beginDocMatch.index;
  const preamble = normalized.slice(0, beginIdx);
  const body = normalized.slice(beginIdx);

  const preambleClean = stripComments(preamble);
  const bodyClean = stripVerbatimBodies(stripComments(body));

  const isBeamer = /\\documentclass(?:\[[^\]]*\])?\{\s*beamer\s*\}/.test(preambleClean);
  const loadedPkgs = parseLoadedPackages(preambleClean);
  for (const p of options.alreadyLoadedPackages ?? []) {
    loadedPkgs.add(p);
  }
  if (isBeamer) {
    for (const bp of BEAMER_BUILTIN_PACKAGES) {
      loadedPkgs.add(bp);
    }
  }

  const loadedLibs = parseLoadedTikzLibraries(preambleClean);
  for (const l of options.alreadyLoadedTikzLibraries ?? []) {
    loadedLibs.add(l);
  }

  // Detect needed packages
  const neededRules: PackageRule[] = [];
  const neededPkgNames = new Set<string>();

  for (const rule of PACKAGE_RULES) {
    if (loadedPkgs.has(rule.pkg)) continue;
    if (rule.patterns.some((pat) => pat.test(bodyClean))) {
      neededRules.push(rule);
      neededPkgNames.add(rule.pkg);
    }
  }

  // Implicit transitive dependencies: colortbl / tcolorbox / tikz benefit from xcolor; pgfplots needs tikz
  if (
    (neededPkgNames.has("colortbl") ||
      neededPkgNames.has("tcolorbox") ||
      neededPkgNames.has("tikz")) &&
    !loadedPkgs.has("xcolor") &&
    !neededPkgNames.has("xcolor")
  ) {
    const xcolorRule = PACKAGE_RULES.find((r) => r.pkg === "xcolor")!;
    neededRules.push(xcolorRule);
    neededPkgNames.add("xcolor");
  }
  if (
    neededPkgNames.has("pgfplots") &&
    !loadedPkgs.has("tikz") &&
    !neededPkgNames.has("tikz")
  ) {
    const tikzRule = PACKAGE_RULES.find((r) => r.pkg === "tikz")!;
    neededRules.push(tikzRule);
    neededPkgNames.add("tikz");
  }

  // Detect needed TikZ libraries (only if tikz is loaded or being added)
  const missingLibs: string[] = [];
  if (loadedPkgs.has("tikz") || neededPkgNames.has("tikz")) {
    const tikzChunks = bodyClean.match(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g) ?? [];
    const tikzCombined = tikzChunks.join("\n");
    if (tikzCombined) {
      for (const libRule of TIKZ_LIB_RULES) {
        if (!loadedLibs.has(libRule.lib) && libRule.pattern.test(tikzCombined)) {
          missingLibs.push(libRule.lib);
        }
      }
    }
  }

  if (neededRules.length === 0 && missingLibs.length === 0) {
    return {
      nextSource: source,
      addedPackages: [],
      addedTikzLibraries: [],
      changed: false,
    };
  }

  neededRules.sort((a, b) => a.priority - b.priority);

  const regularLines: string[] = [];
  const hyperrefLines: string[] = [];

  for (const rule of neededRules) {
    const line = rule.options
      ? `\\usepackage[${rule.options}]{${rule.pkg}}`
      : `\\usepackage{${rule.pkg}}`;
    if (rule.pkg === "hyperref") {
      hyperrefLines.push(line);
    } else {
      regularLines.push(line);
      if (rule.postLine && !preambleClean.includes(rule.postLine.split("{")[0]!)) {
        regularLines.push(rule.postLine);
      }
    }
  }

  if (missingLibs.length > 0) {
    regularLines.push(`\\usetikzlibrary{${missingLibs.join(",")}}`);
  }

  // Insert regular packages before `\usepackage{hyperref}` if hyperref is already present;
  // otherwise insert everything cleanly right before `\begin{document}`.
  let nextPreamble = preamble;
  const existingHyperrefMatch = /^[^%\n]*\\usepackage(?:\[[^\]]*\])?\{[^}]*\bhyperref\b[^}]*\}/m.exec(
    nextPreamble,
  );

  if (regularLines.length > 0) {
    const regularBlock = `${regularLines.join("\n")}\n`;
    if (existingHyperrefMatch && existingHyperrefMatch.index !== undefined) {
      nextPreamble =
        nextPreamble.slice(0, existingHyperrefMatch.index) +
        regularBlock +
        nextPreamble.slice(existingHyperrefMatch.index);
    } else {
      const sep = nextPreamble.endsWith("\n") ? "" : "\n";
      nextPreamble = `${nextPreamble}${sep}${regularBlock}`;
    }
  }

  if (hyperrefLines.length > 0) {
    const sep = nextPreamble.endsWith("\n") ? "" : "\n";
    nextPreamble = `${nextPreamble}${sep}${hyperrefLines.join("\n")}\n`;
  }

  const combined = `${nextPreamble}${body}`;
  const nextSource = hasCrlf ? combined.replace(/\n/g, "\r\n") : combined;

  return {
    nextSource,
    addedPackages: neededRules.map((r) => r.pkg),
    addedTikzLibraries: missingLibs,
    changed: nextSource !== source,
  };
}

/**
 * Injecte dans un document existant tous les packages académiques essentiels
 * manquants (ou le sous-ensemble sûr Beamer), en gardant `hyperref` toujours en dernier.
 */
export function injectEssentialAcademicPackages(
  source: string,
  options: AutoPackageResolveOptions = {},
): AutoPackageResolveResult {
  const hasCrlf = source.includes("\r\n");
  const normalized = source.replace(/\r\n/g, "\n");

  const beginDocMatch = /^[^%\n]*\\begin\s*\{\s*document\s*\}/m.exec(normalized);
  if (!beginDocMatch || beginDocMatch.index === undefined) {
    return {
      nextSource: source,
      addedPackages: [],
      addedTikzLibraries: [],
      changed: false,
    };
  }

  const beginIdx = beginDocMatch.index;
  const preamble = normalized.slice(0, beginIdx);
  const body = normalized.slice(beginIdx);
  const preambleClean = stripComments(preamble);

  const isBeamer = /\\documentclass(?:\[[^\]]*\])?\{\s*beamer\s*\}/.test(preambleClean);
  const loadedPkgs = parseLoadedPackages(preambleClean);
  for (const p of options.alreadyLoadedPackages ?? []) {
    loadedPkgs.add(p);
  }
  if (isBeamer) {
    for (const bp of BEAMER_BUILTIN_PACKAGES) {
      loadedPkgs.add(bp);
    }
  }

  const catalog = isBeamer ? ESSENTIAL_BEAMER_PACKAGES : ESSENTIAL_ACADEMIC_PACKAGES;
  const missing = catalog.filter((item) => !loadedPkgs.has(item.pkg));

  if (missing.length === 0) {
    return {
      nextSource: source,
      addedPackages: [],
      addedTikzLibraries: [],
      changed: false,
    };
  }

  const regularLines = missing
    .filter((item) => item.pkg !== "hyperref")
    .map(formatUsepackageLine);
  const hyperrefLines = missing
    .filter((item) => item.pkg === "hyperref")
    .map(formatUsepackageLine);

  let nextPreamble = preamble;
  const existingHyperrefMatch = /^[^%\n]*\\usepackage(?:\[[^\]]*\])?\{[^}]*\bhyperref\b[^}]*\}/m.exec(
    nextPreamble,
  );

  if (regularLines.length > 0) {
    const regularBlock = `${regularLines.join("\n")}\n`;
    if (existingHyperrefMatch && existingHyperrefMatch.index !== undefined) {
      nextPreamble =
        nextPreamble.slice(0, existingHyperrefMatch.index) +
        regularBlock +
        nextPreamble.slice(existingHyperrefMatch.index);
    } else {
      const sep = nextPreamble.endsWith("\n") ? "" : "\n";
      nextPreamble = `${nextPreamble}${sep}${regularBlock}`;
    }
  }

  if (hyperrefLines.length > 0) {
    const sep = nextPreamble.endsWith("\n") ? "" : "\n";
    nextPreamble = `${nextPreamble}${sep}${hyperrefLines.join("\n")}\n`;
  }

  const combined = `${nextPreamble}${body}`;
  const nextSource = hasCrlf ? combined.replace(/\n/g, "\r\n") : combined;

  return {
    nextSource,
    addedPackages: missing.map((item) => item.pkg),
    addedTikzLibraries: [],
    changed: nextSource !== source,
  };
}

export type AcademicTheoremKind =
  | "theorem"
  | "lemma"
  | "proposition"
  | "corollary"
  | "definition"
  | "example"
  | "remark";

const THEOREM_LABELS: Record<"fr" | "en" | "ar", Record<AcademicTheoremKind, string>> = {
  fr: {
    theorem: "Théorème",
    lemma: "Lemme",
    proposition: "Proposition",
    corollary: "Corollaire",
    definition: "Définition",
    example: "Exemple",
    remark: "Remarque",
  },
  en: {
    theorem: "Theorem",
    lemma: "Lemma",
    proposition: "Proposition",
    corollary: "Corollary",
    definition: "Definition",
    example: "Example",
    remark: "Remark",
  },
  ar: {
    theorem: "مبرهنة",
    lemma: "تمهيدية",
    proposition: "قضية",
    corollary: "نتيجة",
    definition: "تعريف",
    example: "مثال",
    remark: "ملاحظة",
  },
};

const THEOREM_ENV_ORDER: readonly AcademicTheoremKind[] = [
  "theorem",
  "lemma",
  "proposition",
  "corollary",
  "definition",
  "example",
  "remark",
];

/**
 * Injecte de manière idempotente et sûre (`\@ifundefined`) `\usepackage{amsthm}`
 * et les déclarations `\newtheorem` manquantes pour tous les environnements
 * académiques utilisés dans le corps du document (hors Beamer).
 */
export function ensureTheoremDefinitionsInSource(
  source: string,
  lang: "fr" | "en" | "ar" = "fr",
): string {
  const hasCrlf = source.includes("\r\n");
  const normalized = hasCrlf ? source.replace(/\r\n/g, "\n") : source;
  const beginIdx = normalized.indexOf("\\begin{document}");
  if (beginIdx === -1) return source;

  const preamble = normalized.slice(0, beginIdx);
  const body = normalized.slice(beginIdx);
  const preambleClean = stripComments(preamble);
  const bodyClean = stripComments(body);

  if (/\\documentclass(?:\[[^\]]*\])?\{\s*beamer\s*\}/.test(preambleClean)) {
    return source;
  }

  const used = THEOREM_ENV_ORDER.filter((env) =>
    new RegExp(`\\\\begin\\{${env}\\}`).test(bodyClean),
  );
  if (used.length === 0) return source;

  const missing = used.filter((env) => {
    const defRe = new RegExp(
      `\\\\(?:newtheorem\\*?|newtcolorbox(?:\\[[^\\]]*\\])?|declaretheorem(?:\\[[^\\]]*\\])?)\\s*\\{\\s*${env}\\s*\\}`,
    );
    return !defRe.test(preambleClean);
  });
  if (missing.length === 0) return source;

  const labels = THEOREM_LABELS[lang] ?? THEOREM_LABELS.fr;
  const lines: string[] = [];
  if (!parseLoadedPackages(preambleClean).has("amsthm")) {
    lines.push("\\usepackage{amsthm}");
  }
  lines.push("% Wathiqa — définitions automatiques des théorèmes");
  lines.push("\\makeatletter");

  const needPlain = missing.filter(
    (e) => e === "theorem" || e === "lemma" || e === "proposition" || e === "corollary",
  );
  const needDef = missing.filter((e) => e === "definition" || e === "example");
  const needRem = missing.filter((e) => e === "remark");

  const theoremExistsInPreamble = /\\newtheorem\*?\s*\{\s*theorem\s*\}/.test(preambleClean);
  const useSharedCounter = theoremExistsInPreamble || missing.includes("theorem");

  if (needPlain.length > 0) {
    lines.push("\\theoremstyle{plain}");
    for (const env of needPlain) {
      if (env === "theorem") {
        lines.push(`\\@ifundefined{theorem}{\\newtheorem{theorem}{${labels.theorem}}}{}`);
      } else {
        const counter = useSharedCounter ? "[theorem]" : "";
        lines.push(`\\@ifundefined{${env}}{\\newtheorem{${env}}${counter}{${labels[env]}}}{}`);
      }
    }
  }
  if (needDef.length > 0) {
    lines.push("\\theoremstyle{definition}");
    for (const env of needDef) {
      const counter = useSharedCounter ? "[theorem]" : "";
      lines.push(`\\@ifundefined{${env}}{\\newtheorem{${env}}${counter}{${labels[env]}}}{}`);
    }
  }
  if (needRem.length > 0) {
    lines.push("\\theoremstyle{remark}");
    for (const env of needRem) {
      lines.push(`\\@ifundefined{${env}}{\\newtheorem*{${env}}{${labels[env]}}}{}`);
    }
  }
  lines.push("\\makeatother");

  const sep = preamble.endsWith("\n") ? "" : "\n";
  const next = `${preamble}${sep}${lines.join("\n")}\n${body}`;
  return hasCrlf ? next.replace(/\n/g, "\r\n") : next;
}
