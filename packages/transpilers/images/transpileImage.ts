export type FigureAlignment = "center" | "left" | "right";
export type SubfigureVerticalAlign = "b" | "t" | "c";

export interface SingleImageFigureSpec {
  kind: "single";
  imagePath: string;
  /** Fraction de `\textwidth` entre `0.10` et `1.00` (ex. `0.75` -> `0.75\textwidth`). */
  widthFraction: number;
  /** Options de placement flottant (`htbp`, `h!`, `t`, `b`, `p`, `H`). */
  placement: string;
  alignment: FigureAlignment;
  caption: string;
  label: string;
}

export interface SubImageItemSpec {
  imagePath: string;
  /** Fraction de `\textwidth` pour la sous-figure (ex. `0.48`). */
  widthFraction: number;
  caption: string;
  label: string;
}

export interface SideBySideFigureSpec {
  kind: "side_by_side";
  left: SubImageItemSpec;
  right: SubImageItemSpec;
  subAlignment: SubfigureVerticalAlign;
  placement: string;
  caption: string;
  label: string;
}

export type ImageFigureSpec = SingleImageFigureSpec | SideBySideFigureSpec;

export interface TranspiledFigure {
  latex: string;
  requiredPackages: string[];
}

export interface DetectedFigureInSource {
  index: number;
  startLine: number;
  endLine: number;
  includeLine: number;
  imagePath: string;
  widthFraction: number;
  label: string | null;
}

export function clampWidthFraction(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.75;
  }
  const clamped = Math.min(1.0, Math.max(0.1, value));
  return Math.round(clamped * 100) / 100;
}

export function formatTextwidthOption(fraction: number): string {
  const clean = clampWidthFraction(fraction);
  if (clean >= 0.995) {
    return "width=\\textwidth";
  }
  const formatted = clean.toFixed(2).replace(/0$/, "");
  return `width=${formatted}\\textwidth`;
}

export function sanitizeLatexPath(rawPath: string): string {
  return rawPath.trim().replace(/\\/g, "/");
}

export function sanitizeLatexLabel(rawLabel: string): string {
  const trimmed = rawLabel.trim();
  if (!trimmed) {
    return "";
  }
  const cleaned = trimmed.replace(/[^A-Za-z0-9:_-]/g, "-");
  return cleaned.startsWith("fig:") ? cleaned : `fig:${cleaned}`;
}

export function suggestLabelFromImagePath(imagePath: string): string {
  const base = sanitizeLatexPath(imagePath)
    .split("/")
    .pop() ?? "image";
  const withoutExt = base.replace(/\.[A-Za-z0-9]+$/, "");
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `fig:${slug || "image"}`;
}

function normalizePlacement(raw: string): string {
  const filtered = raw.replace(/[^htbp!H]/g, "");
  return filtered || "htbp";
}

function alignmentCommand(alignment: FigureAlignment): string | null {
  switch (alignment) {
    case "center":
      return "  \\centering";
    case "left":
      return "  \\raggedright";
    case "right":
      return "  \\raggedleft";
  }
}

/**
 * Transpileur pur (zéro dépendance UI/Tauri) : génère du code LaTeX idiomatique
 * pour une figure simple (`figure` + `\includegraphics`) ou double (`subcaption`).
 */
export function transpileFigureLatex(spec: ImageFigureSpec): TranspiledFigure {
  const placement = normalizePlacement(spec.placement);
  const pkgs: string[] = ["graphicx"];
  if (placement.includes("H")) {
    pkgs.push("float");
  }

  if (spec.kind === "single") {
    const lines: string[] = [];
    lines.push(`\\begin{figure}[${placement}]`);
    const alignLine = alignmentCommand(spec.alignment);
    if (alignLine) {
      lines.push(alignLine);
    }
    const widthOpt = formatTextwidthOption(spec.widthFraction);
    const imgPath = sanitizeLatexPath(spec.imagePath) || "example-image-a";
    lines.push(`  \\includegraphics[${widthOpt}]{${imgPath}}`);

    const cap = spec.caption.trim();
    const lbl = sanitizeLatexLabel(spec.label);
    if (cap) {
      lines.push(`  \\caption{${cap}}`);
    }
    if (lbl) {
      lines.push(`  \\label{${lbl}}`);
    }
    lines.push("\\end{figure}");

    return {
      latex: `${lines.join("\n")}\n`,
      requiredPackages: pkgs,
    };
  }

  // Mode côte à côte (`subcaption`)
  pkgs.push("subcaption");
  const leftFrac = Math.min(0.85, clampWidthFraction(spec.left.widthFraction));
  const rightFrac = Math.min(
    Math.round((0.98 - leftFrac) * 100) / 100,
    clampWidthFraction(spec.right.widthFraction),
  );
  const subAlign = spec.subAlignment || "b";

  const lines: string[] = [];
  lines.push(`\\begin{figure}[${placement}]`);
  lines.push("  \\centering");

  // Sous-figure gauche
  const leftWidthStr = leftFrac.toFixed(2).replace(/0$/, "");
  lines.push(`  \\begin{subfigure}[${subAlign}]{${leftWidthStr}\\textwidth}`);
  lines.push("    \\centering");
  lines.push(
    `    \\includegraphics[width=\\textwidth]{${sanitizeLatexPath(spec.left.imagePath) || "example-image-a"}}`,
  );
  if (spec.left.caption.trim()) {
    lines.push(`    \\caption{${spec.left.caption.trim()}}`);
  }
  const leftLbl = sanitizeLatexLabel(spec.left.label);
  if (leftLbl) {
    lines.push(`    \\label{${leftLbl}}`);
  }
  lines.push("  \\end{subfigure}");
  lines.push("  \\hfill");

  // Sous-figure droite
  const rightWidthStr = rightFrac.toFixed(2).replace(/0$/, "");
  lines.push(`  \\begin{subfigure}[${subAlign}]{${rightWidthStr}\\textwidth}`);
  lines.push("    \\centering");
  lines.push(
    `    \\includegraphics[width=\\textwidth]{${sanitizeLatexPath(spec.right.imagePath) || "example-image-b"}}`,
  );
  if (spec.right.caption.trim()) {
    lines.push(`    \\caption{${spec.right.caption.trim()}}`);
  }
  const rightLbl = sanitizeLatexLabel(spec.right.label);
  if (rightLbl) {
    lines.push(`    \\label{${rightLbl}}`);
  }
  lines.push("  \\end{subfigure}");

  if (spec.caption.trim()) {
    lines.push(`  \\caption{${spec.caption.trim()}}`);
  }
  const mainLbl = sanitizeLatexLabel(spec.label);
  if (mainLbl) {
    lines.push(`  \\label{${mainLbl}}`);
  }
  lines.push("\\end{figure}");

  return {
    latex: `${lines.join("\n")}\n`,
    requiredPackages: pkgs,
  };
}

function isPackageLoadedInPreamble(preamble: string, pkg: string): boolean {
  const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `^[^%\\n]*\\\\usepackage(?:\\[[^\\]]*\\])?\\{[^}]*\\b${escaped}\\b[^}]*\\}`,
    "m",
  );
  return re.test(preamble);
}

/**
 * Ajoute chirurgicalement dans le préambule uniquement les `\usepackage{...}` manquants,
 * sans toucher au reste du fichier `.tex`.
 */
export function ensureLatexPackages(
  source: string,
  packages: readonly string[],
): string {
  const beginDocMatch = /^[^%\n]*\\begin\s*\{\s*document\s*\}/m.exec(source);
  if (!beginDocMatch || beginDocMatch.index === undefined) {
    return source;
  }

  const preamble = source.slice(0, beginDocMatch.index);
  const missing = packages.filter((pkg) => !isPackageLoadedInPreamble(preamble, pkg));
  if (missing.length === 0) {
    return source;
  }

  const additions = missing.map((pkg) => `\\usepackage{${pkg}}`).join("\n");
  const lineBreak = source.includes("\r\n") ? "\r\n" : "\n";
  const formattedAdditions = additions.replace(/\n/g, lineBreak) + lineBreak;

  return (
    source.slice(0, beginDocMatch.index) +
    formattedAdditions +
    source.slice(beginDocMatch.index)
  );
}

/**
 * Repère toutes les figures `\includegraphics` du document pour permettre leur sélection
 * et leur redimensionnement visuel sur le PDF sans réécrire le reste du bloc.
 */
export function parseFiguresInSource(source: string): DetectedFigureInSource[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const results: DetectedFigureInSource[] = [];

  let figStartLine: number | null = null;
  let currentLabel: string | null = null;
  let pendingInclude: {
    includeLine: number;
    imagePath: string;
    widthFraction: number;
  } | null = null;

  const includeRe = /\\includegraphics(?:\s*\[([^\]]*)\])?\s*\{([^}]+)\}/;
  const labelRe = /\\label\s*\{([^}]+)\}/;

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx]!;
    const clean = raw.replace(/(?<!\\)%.*$/, "");
    const lineNum = idx + 1;

    if (/\\begin\s*\{\s*figure\*?\s*\}/.test(clean)) {
      figStartLine = lineNum;
      currentLabel = null;
      pendingInclude = null;
    }

    const incMatch = includeRe.exec(clean);
    if (incMatch && !pendingInclude) {
      const opts = incMatch[1] ?? "";
      const imgPath = incMatch[2]?.trim() ?? "";
      const fracMatch = /width\s*=\s*([0-9]*\.?[0-9]+)?\s*\\(?:textwidth|linewidth|columnwidth)/.exec(
        opts,
      );
      let widthFraction = 0.75;
      if (fracMatch) {
        widthFraction = fracMatch[1] ? clampWidthFraction(parseFloat(fracMatch[1])) : 1.0;
      }
      pendingInclude = {
        includeLine: lineNum,
        imagePath: imgPath,
        widthFraction,
      };
    }

    const lblMatch = labelRe.exec(clean);
    if (lblMatch && figStartLine !== null) {
      currentLabel = lblMatch[1]?.trim() ?? null;
    }

    if (/\\end\s*\{\s*figure\*?\s*\}/.test(clean) && figStartLine !== null) {
      if (pendingInclude) {
        results.push({
          index: results.length + 1,
          startLine: figStartLine,
          endLine: lineNum,
          includeLine: pendingInclude.includeLine,
          imagePath: pendingInclude.imagePath,
          widthFraction: pendingInclude.widthFraction,
          label: currentLabel,
        });
      }
      figStartLine = null;
      pendingInclude = null;
      currentLabel = null;
    }
  }

  return results;
}

/**
 * Met à jour chirurgicalement l'option `width=...` sur la ligne `includeLine` (1-indexée)
 * sans toucher aux commentaires, légendes ou autres lignes de la figure.
 */
export function updateIncludegraphicsWidthAtLine(
  source: string,
  includeLine: number,
  newFraction: number,
): string {
  const hasCrlf = source.includes("\r\n");
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  if (includeLine < 1 || includeLine > lines.length) {
    return source;
  }

  const newOpt = formatTextwidthOption(newFraction);
  const line = lines[includeLine - 1]!;

  const withBracketsRe = /(\\includegraphics\s*\[)([^\]]*)(\]\s*\{[^}]+\})/;
  const noBracketsRe = /(\\includegraphics)(\s*\{[^}]+\})/;

  if (withBracketsRe.test(line)) {
    lines[includeLine - 1] = line.replace(
      withBracketsRe,
      (_full, prefix: string, opts: string, suffix: string) => {
        if (/width\s*=\s*[^,\]]+/.test(opts)) {
          const updatedOpts = opts.replace(/width\s*=\s*[^,\]]+/, newOpt);
          return `${prefix}${updatedOpts}${suffix}`;
        }
        const trimmedOpts = opts.trim();
        const combined = trimmedOpts ? `${newOpt}, ${trimmedOpts}` : newOpt;
        return `${prefix}${combined}${suffix}`;
      },
    );
  } else if (noBracketsRe.test(line)) {
    lines[includeLine - 1] = line.replace(noBracketsRe, `$1[${newOpt}]$2`);
  }

  return lines.join(hasCrlf ? "\r\n" : "\n");
}
