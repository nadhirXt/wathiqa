/**
 * Transpileur pur d'algorithmes développeur (Mode Autonome tcolorbox 0 paquet extra,
 * Mode algorithm2e standard, Mode Code source listings).
 */

export type AlgorithmRenderMode = "standalone" | "algorithm2e" | "code";

export interface AlgorithmSpec {
  mode: AlgorithmRenderMode;
  title: string;
  label?: string;
  inputs?: string;
  outputs?: string;
  body: string;
  language?: string;
  numberedLines?: boolean;
}

export interface AlgorithmTranspileResult {
  latex: string;
  requiredPackages: string[];
}

export interface AlgorithmTemplateItem {
  id: "quicksort" | "binary-search" | "api-pipeline" | "blank";
  labelFr: string;
  labelEn: string;
  labelAr: string;
  titleFr: string;
  inputs: string;
  outputs: string;
  language: string;
  pseudoBody: string;
  codeBody: string;
}

export const ALGORITHM_TEMPLATES: readonly AlgorithmTemplateItem[] = [
  {
    id: "binary-search",
    labelFr: "Recherche binaire",
    labelEn: "Binary search",
    labelAr: "بحث ثنائي",
    titleFr: "Recherche binaire",
    inputs: "Tableau trié T[0..n-1], cible x",
    outputs: "Indice de x ou -1",
    language: "Python",
    pseudoBody: [
      "gauche <- 0, droite <- n - 1",
      "Tant que gauche <= droite Faire",
      "  milieu <- (gauche + droite) / 2",
      "  Si T[milieu] = x Alors",
      "    Retourner milieu",
      "  Sinon si T[milieu] < x Alors",
      "    gauche <- milieu + 1",
      "  Sinon",
      "    droite <- milieu - 1",
      "  Fin Si",
      "Fin Tant que",
      "Retourner -1",
    ].join("\n"),
    codeBody: [
      "def binary_search(arr, target):",
      "    left, right = 0, len(arr) - 1",
      "    while left <= right:",
      "        mid = (left + right) // 2",
      "        if arr[mid] == target:",
      "            return mid",
      "        if arr[mid] < target:",
      "            left = mid + 1",
      "        else:",
      "            right = mid - 1",
      "    return -1",
    ].join("\n"),
  },
  {
    id: "quicksort",
    labelFr: "Tri rapide",
    labelEn: "Quicksort",
    labelAr: "فرز سريع",
    titleFr: "Tri rapide (Quicksort)",
    inputs: "Tableau A, indices bas et haut",
    outputs: "Tableau A trié en place",
    language: "Python",
    pseudoBody: [
      "Fonction TriRapide(A, bas, haut)",
      "  Si bas < haut Alors",
      "    p <- Partitionner(A, bas, haut)",
      "    TriRapide(A, bas, p - 1)",
      "    TriRapide(A, p + 1, haut)",
      "  Fin Si",
      "Retourner A",
    ].join("\n"),
    codeBody: [
      "def quicksort(arr):",
      "    if len(arr) <= 1:",
      "        return arr",
      "    pivot = arr[len(arr) // 2]",
      "    left = [x for x in arr if x < pivot]",
      "    mid = [x for x in arr if x == pivot]",
      "    right = [x for x in arr if x > pivot]",
      "    return quicksort(left) + mid + quicksort(right)",
    ].join("\n"),
  },
  {
    id: "api-pipeline",
    labelFr: "Boucle API / Retry",
    labelEn: "API Retry Loop",
    labelAr: "حلقة API / إعادة المحاولة",
    titleFr: "Requête API avec reprise",
    inputs: "URL endpoint, max_essais",
    outputs: "Réponse JSON ou erreur",
    language: "TypeScript",
    pseudoBody: [
      "Pour essai <- 1 à max_essais Faire",
      "  resp <- EnvoyerRequete(endpoint)",
      "  Si resp.statut = 200 Alors",
      "    Retourner resp.json",
      "  Fin Si",
      "  Attendre(2^essai * 100 ms)",
      "Fin Pour",
      "Retourner ERREUR_TIMEOUT",
    ].join("\n"),
    codeBody: [
      "async function fetchWithRetry(url: string, maxRetries = 3) {",
      "  for (let attempt = 0; attempt < maxRetries; attempt++) {",
      "    const res = await fetch(url);",
      "    if (res.ok) return res.json();",
      "    await new Promise((r) => setTimeout(r, 2 ** attempt * 100));",
      "  }",
      "  throw new Error('Request timeout');",
      "}",
    ].join("\n"),
  },
  {
    id: "blank",
    labelFr: "Vide",
    labelEn: "Blank",
    labelAr: "فارغ",
    titleFr: "Mon algorithme",
    inputs: "",
    outputs: "",
    language: "Python",
    pseudoBody: "Initialiser resultat\nRetourner resultat",
    codeBody: "# Votre code ici\n",
  },
];

function escapeLatexTextPreservingMath(raw: string): string {
  const parts = raw.split(/(\$[^$]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith("$") && part.endsWith("$") && part.length >= 2) {
        return part;
      }
      return part
        .replace(/\\/g, "\\textbackslash{}")
        .replace(/([%$&#_{}])/g, "\\$1")
        .replace(/\^/g, "\\textasciicircum{}")
        .replace(/~/g, "\\textasciitilde{}")
        .replace(/<=/g, "$\\le$")
        .replace(/>=/g, "$\\ge$")
        .replace(/!=/g, "$\\ne$")
        .replace(/<-/g, "$\\leftarrow$");
    })
    .join("");
}

const KEYWORD_RE =
  /\b(Fin\s+Tant\s+que|Fin\s+Pour|Fin\s+Si|Sinon\s+si|Tant\s+que|Retourner|Fonction|Procédure|Alors|Sinon|Faire|Pour|Si|If|Then|Else|For|While|Return|Function|End)\b/g;

function highlightAlgorithmLine(raw: string): string {
  const escaped = escapeLatexTextPreservingMath(raw);
  return escaped.replace(KEYWORD_RE, "\\textbf{$1}");
}

function sanitizeLabel(raw?: string): string {
  const clean = (raw ?? "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9:_-]/g, "");
  return clean;
}

export function transpileAlgorithmLatex(spec: AlgorithmSpec): AlgorithmTranspileResult {
  const title = spec.title.trim() || "Algorithme";
  const label = sanitizeLabel(spec.label);
  const inputs = spec.inputs?.trim() ?? "";
  const outputs = spec.outputs?.trim() ?? "";
  const numbered = spec.numberedLines !== false;
  const rawLines = spec.body.replace(/\r\n/g, "\n").split("\n");

  if (spec.mode === "code") {
    const lang = (spec.language ?? "Python").trim() || "Python";
    const safeTitle = escapeLatexTextPreservingMath(title);
    const opts = [
      `language=${lang}`,
      `caption={${safeTitle}}`,
      ...(label ? [`label={${label}}`] : []),
      ...(numbered ? ["numbers=left"] : ["numbers=none"]),
      "frame=single",
      "breaklines=true",
      "basicstyle=\\ttfamily\\small",
    ];
    return {
      latex: [
        `% wathiqa:algorithm:code`,
        `\\begin{lstlisting}[${opts.join(", ")}]`,
        spec.body.replace(/\r\n/g, "\n").trimEnd(),
        "\\end{lstlisting}",
      ].join("\n"),
      requiredPackages: ["listings"],
    };
  }

  if (spec.mode === "algorithm2e") {
    const safeTitle = escapeLatexTextPreservingMath(title);
    const out: string[] = [
      "% wathiqa:algorithm:algorithm2e",
      "\\begin{algorithm}[H]",
      `  \\caption{${safeTitle}}`,
    ];
    if (label) out.push(`  \\label{${label}}`);
    if (inputs) out.push(`  \\KwIn{${escapeLatexTextPreservingMath(inputs)}}`);
    if (outputs) out.push(`  \\KwOut{${escapeLatexTextPreservingMath(outputs)}}`);
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("//")) {
        out.push(`  \\tcp{${escapeLatexTextPreservingMath(trimmed.slice(2).trim())}}`);
      } else {
        out.push(`  ${escapeLatexTextPreservingMath(trimmed)}\\;`);
      }
    }
    out.push("\\end{algorithm}");
    return {
      latex: out.join("\n"),
      requiredPackages: ["algorithm2e"],
    };
  }

  // Mode "standalone" (défaut) : tcolorbox 100 % autonome, compile sans algorithm2e.sty
  const safeTitle = escapeLatexTextPreservingMath(title);
  const out: string[] = [
    "% wathiqa:algorithm:standalone",
    `\\begin{tcolorbox}[colback=white, colframe=black!75, colbacktitle=black!85, coltitle=white, boxrule=0.6pt, arc=1.5mm, fonttitle=\\bfseries, title={Algorithme : ${safeTitle}}]`,
  ];
  if (label) {
    out.push(`  \\label{${label}}`);
  }
  if (inputs) {
    out.push(`  \\noindent\\textbf{Entrées :} ${escapeLatexTextPreservingMath(inputs)}\\\\`);
  }
  if (outputs) {
    out.push(`  \\noindent\\textbf{Sorties :} ${escapeLatexTextPreservingMath(outputs)}\\\\`);
  }
  if (inputs || outputs) {
    out.push("  \\vspace{0.3em}\\hrule\\vspace{0.4em}");
  }

  rawLines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push("  \\vspace{0.25em}");
      return;
    }
    const leadingSpaces = line.length - line.trimStart().length;
    const indentLevel = Math.min(8, Math.floor(leadingSpaces / 2));
    const indentCmd = indentLevel > 0 ? `\\hspace*{${(indentLevel * 1.1).toFixed(1)}em}` : "";
    const lnPrefix = numbered
      ? `{\\scriptsize\\color{gray}${idx + 1}}\\quad `
      : "";
    out.push(`  \\noindent${lnPrefix}${indentCmd}${highlightAlgorithmLine(trimmed)}\\\\`);
  });

  // Retirer le \\ final si présent sur la dernière ligne
  const lastIdx = out.length - 1;
  if (out[lastIdx]?.endsWith("\\\\")) {
    out[lastIdx] = out[lastIdx]!.slice(0, -2);
  }
  out.push("\\end{tcolorbox}");

  return {
    latex: out.join("\n"),
    requiredPackages: ["tcolorbox", "xcolor"],
  };
}
