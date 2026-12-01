import katex, { type KatexOptions } from "katex";

/**
 * Limites strictes AppSec pour le rendu KaTeX de fichiers `.tex` potentiellement non fiables :
 * - `trust: false` : bloque `\htmlClass`, `\htmlStyle`, `\htmlData`, `\href{javascript:...}`, `\url`, `\includegraphics`.
 * - `maxExpand: 200` : coupe toute bombe de macros récursives (`\def\a{\a}\a`).
 * - `maxSize: 20` : empêche les abus de mise en page CSS (`\rule{9999em}{9999em}`).
 * - `throwOnError: false` : aucune exception ne peut planter CodeMirror 6.
 */
export const MAX_MATH_INPUT_CHARS = 8_000;

export const HARDENED_KATEX_OPTIONS: Readonly<KatexOptions> = Object.freeze({
  throwOnError: false,
  strict: "ignore",
  trust: false,
  maxSize: 20,
  maxExpand: 200,
  errorColor: "#b91c1c",
  output: "htmlAndMathml",
});

const DANGEROUS_HTML_PATTERNS: readonly RegExp[] = [
  /<\s*script\b/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /<\s*form\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
];

export interface SafeMathRenderResult {
  ok: boolean;
  html: string;
  normalizedExpr: string;
  fallbackText: string;
  rejectedReason: string | null;
}

/**
 * Normalise une formule ou un environnement mathématique LaTeX (`$...$`, `$$...$$`,
 * `\(...\)`, `\[...\]`, `\begin{equation}...\end{equation}`, `\begin{align*}...`)
 * en expression directement compréhensible par KaTeX, sans jamais modifier le document source.
 */
export function normalizeLatexMathForKatex(raw: string): {
  expr: string;
  displayMode: boolean;
} {
  const trimmed = raw.trim();

  if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length >= 4) {
    return { expr: trimmed.slice(2, -2).trim(), displayMode: true };
  }
  if (trimmed.startsWith("\\[") && trimmed.endsWith("\\]") && trimmed.length >= 4) {
    return { expr: trimmed.slice(2, -2).trim(), displayMode: true };
  }
  if (trimmed.startsWith("\\(") && trimmed.endsWith("\\)") && trimmed.length >= 4) {
    return { expr: trimmed.slice(2, -2).trim(), displayMode: false };
  }
  if (trimmed.startsWith("$") && trimmed.endsWith("$") && trimmed.length >= 2) {
    return { expr: trimmed.slice(1, -1).trim(), displayMode: false };
  }

  // Environnements mathématiques (`equation`, `align`, `gather`, `multline`, etc.)
  const envMatch = /^\\begin\{([A-Za-z*]+)\}([\s\S]*?)\\end\{\1\}$/.exec(trimmed);
  if (envMatch) {
    const envName = envMatch[1] ?? "";
    // Retirer `\label{...}` qui n'a pas de rendu visuel dans KaTeX
    const cleanedBody = (envMatch[2] ?? "")
      .replace(/\\label\{[^{}]*\}/g, "")
      .trim();

    const baseEnv = envName.replace(/\*$/, "");
    if (baseEnv === "align" || baseEnv === "flalign" || baseEnv === "eqnarray") {
      return {
        expr: `\\begin{aligned}\n${cleanedBody}\n\\end{aligned}`,
        displayMode: true,
      };
    }
    if (baseEnv === "gather" || baseEnv === "multline") {
      return {
        expr: `\\begin{gathered}\n${cleanedBody}\n\\end{gathered}`,
        displayMode: true,
      };
    }
    if (baseEnv === "alignat") {
      // Retirer le premier argument `{n}` de `\begin{alignat}{2}`
      const withoutCols = cleanedBody.replace(/^\s*\{[^{}]*\}/, "").trim();
      return {
        expr: `\\begin{aligned}\n${withoutCols}\n\\end{aligned}`,
        displayMode: true,
      };
    }
    if (baseEnv === "math") {
      return { expr: cleanedBody, displayMode: false };
    }
    // `equation`, `equation*`, `displaymath`
    return { expr: cleanedBody, displayMode: true };
  }

  return { expr: trimmed, displayMode: false };
}

/**
 * Vérification en profondeur (defense-in-depth) qu'une chaîne HTML issue de KaTeX
 * ne contient aucun vecteur XSS actif (`<script>`, gestionnaires `on*`, `javascript:`).
 */
export function containsDangerousHtml(html: string): boolean {
  for (const pattern of DANGEROUS_HTML_PATTERNS) {
    if (pattern.test(html)) {
      return true;
    }
  }
  return false;
}

/**
 * Rend une formule LaTeX en HTML KaTeX durci (sans jamais lever d'exception).
 * En cas de dépassement de taille ou de motif dangereux détecté, bascule sur `ok: false`
 * afin que l'appelant affiche `fallbackText` via `textContent`.
 */
export function safeRenderMathHtml(
  rawLatex: string,
  forceDisplayMode?: boolean,
): SafeMathRenderResult {
  const fallbackText = rawLatex.trim();
  if (fallbackText.length === 0) {
    return {
      ok: false,
      html: "",
      normalizedExpr: "",
      fallbackText: "",
      rejectedReason: "empty",
    };
  }
  if (fallbackText.length > MAX_MATH_INPUT_CHARS) {
    return {
      ok: false,
      html: "",
      normalizedExpr: "",
      fallbackText: `${fallbackText.slice(0, 120)}…`,
      rejectedReason: "max_length_exceeded",
    };
  }

  const normalized = normalizeLatexMathForKatex(fallbackText);
  const displayMode = forceDisplayMode ?? normalized.displayMode;

  try {
    const html = katex.renderToString(normalized.expr, {
      ...HARDENED_KATEX_OPTIONS,
      displayMode,
    });
    if (containsDangerousHtml(html)) {
      return {
        ok: false,
        html: "",
        normalizedExpr: normalized.expr,
        fallbackText,
        rejectedReason: "dangerous_html_blocked",
      };
    }
    return {
      ok: true,
      html,
      normalizedExpr: normalized.expr,
      fallbackText,
      rejectedReason: null,
    };
  } catch {
    return {
      ok: false,
      html: "",
      normalizedExpr: normalized.expr,
      fallbackText,
      rejectedReason: "katex_exception",
    };
  }
}

/**
 * Rend une formule KaTeX directement dans un élément DOM en utilisant `katex.render()`
 * (construction DOM native sans `innerHTML`) avec repli sécurisé sur `textContent`.
 */
export function safeRenderMathIntoElement(
  container: HTMLElement,
  rawLatex: string,
  forceDisplayMode?: boolean,
): boolean {
  const fallbackText = rawLatex.trim();
  container.textContent = "";

  if (fallbackText.length === 0 || fallbackText.length > MAX_MATH_INPUT_CHARS) {
    const code = container.ownerDocument.createElement("code");
    code.className = "cm-vis-math-fallback";
    code.textContent = fallbackText.slice(0, 200);
    container.appendChild(code);
    return false;
  }

  const normalized = normalizeLatexMathForKatex(fallbackText);
  const displayMode = forceDisplayMode ?? normalized.displayMode;

  try {
    katex.render(normalized.expr, container, {
      ...HARDENED_KATEX_OPTIONS,
      displayMode,
    });
    // Audit DOM post-rendu : aucun lien javascript: ni balise active ne doit subsister
    const unsafeNodes = container.querySelectorAll("script, iframe, object, embed, form");
    if (unsafeNodes.length > 0 || containsDangerousHtml(container.innerHTML)) {
      container.textContent = "";
      const code = container.ownerDocument.createElement("code");
      code.className = "cm-vis-math-fallback";
      code.textContent = fallbackText;
      container.appendChild(code);
      return false;
    }
    return true;
  } catch {
    container.textContent = "";
    const code = container.ownerDocument.createElement("code");
    code.className = "cm-vis-math-fallback";
    code.textContent = fallbackText;
    container.appendChild(code);
    return false;
  }
}
