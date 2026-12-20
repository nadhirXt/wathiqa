import {
  verifyGeneratedLatex,
  wrapGeneratedLatex,
  type GeneratedHeaderCheck,
} from "../hash/guard.ts";

export type TikzNodeShape =
  | "rectangle"
  | "rounded"
  | "circle"
  | "ellipse"
  | "diamond"
  | "cylinder"
  | "cloud"
  | "text"
  | "hexagon"
  | "star"
  | "ribbon"
  | "chamfered"
  | "banner"
  | "line";

export type TikzGradientMode = "vertical" | "horizontal" | "radial";
export type TikzNodeFontSize =
  | "tiny"
  | "scriptsize"
  | "footnotesize"
  | "small"
  | "normalsize"
  | "large"
  | "Large"
  | "LARGE"
  | "huge";
export type TikzNodeFontFamily = "serif" | "sans" | "mono";
export type TikzNodeTextAlign = "left" | "center" | "right";

export type TikzAnchor =
  | "center"
  | "north"
  | "south"
  | "east"
  | "west"
  | "north east"
  | "north west"
  | "south east"
  | "south west";

export type TikzArrowKind = "stealth" | "latex" | "both" | "none";
export type TikzEdgeRouting = "straight" | "hv" | "vh" | "bend-left" | "bend-right";
export type TikzStrokeStyle = "solid" | "dashed" | "dotted";
export type TikzLabelPos = "above" | "below" | "left" | "right" | "midway";

export interface TikzNodeSpec {
  id: string;
  shape: TikzNodeShape;
  xCm: number;
  yCm: number;
  widthCm?: number;
  heightCm?: number;
  label: string;
  fillColor?: string;
  fillColor2?: string;
  gradientAngle?: TikzGradientMode;
  strokeColor?: string;
  textColor?: string;
  strokeWidthPt?: number;
  strokeStyle?: TikzStrokeStyle;
  dropShadow?: boolean;
  opacity?: number;
  cornerRadiusMm?: number;
  doubleBorder?: boolean;
  rotateDeg?: number;
  fontSize?: TikzNodeFontSize;
  fontBold?: boolean;
  fontItalic?: boolean;
  fontFamily?: TikzNodeFontFamily;
  /** Nom de police système réelle (ex. "Libertinus Serif", "Amiri", "Inter") appliquée via `\fontspec{...}` sous LuaLaTeX. */
  customFontName?: string;
  textAlign?: TikzNodeTextAlign;
  uppercase?: boolean;
}

export interface TikzEdgeSpec {
  id: string;
  from: string;
  to: string;
  fromAnchor?: TikzAnchor;
  toAnchor?: TikzAnchor;
  arrow: TikzArrowKind;
  routing: TikzEdgeRouting;
  bendDeg?: number;
  label?: string;
  labelPos?: TikzLabelPos;
  strokeColor?: string;
  strokeWidthPt?: number;
  strokeStyle?: TikzStrokeStyle;
}

export interface TikzGroupBoxSpec {
  id: string;
  nodeIds: string[];
  label?: string;
  fillColor?: string;
  strokeColor?: string;
  strokeStyle?: TikzStrokeStyle;
  paddingMm?: number;
}

export interface WathiqaFigureSpec {
  schemaVersion: 1;
  id: string;
  title: string;
  scale: number;
  gridStepCm: number;
  rtlMirror?: boolean;
  nodes: TikzNodeSpec[];
  edges: TikzEdgeSpec[];
  groups?: TikzGroupBoxSpec[];
}

function mirrorTikzAnchorHorizontal(anchor?: TikzAnchor): TikzAnchor | undefined {
  if (!anchor) return undefined;
  switch (anchor) {
    case "east":
      return "west";
    case "west":
      return "east";
    case "north east":
      return "north west";
    case "north west":
      return "north east";
    case "south east":
      return "south west";
    case "south west":
      return "south east";
    default:
      return anchor;
  }
}

export function mirrorTikzFigureSpecRtl(spec: WathiqaFigureSpec): WathiqaFigureSpec {
  if (spec.nodes.length === 0) {
    return { ...spec };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const n of spec.nodes) {
    if (n.xCm < minX) minX = n.xCm;
    if (n.xCm > maxX) maxX = n.xCm;
  }
  const sumX = minX + maxX;

  const nodes: TikzNodeSpec[] = spec.nodes.map((n) => {
    const nextAlign: TikzNodeTextAlign | undefined =
      n.textAlign === "left"
        ? "right"
        : n.textAlign === "right"
          ? "left"
          : n.textAlign;
    return {
      ...n,
      xCm: round2(sumX - n.xCm),
      ...(nextAlign !== undefined ? { textAlign: nextAlign } : {}),
      ...(typeof n.rotateDeg === "number" && n.rotateDeg !== 0
        ? { rotateDeg: -n.rotateDeg }
        : {}),
    };
  });

  const edges: TikzEdgeSpec[] = spec.edges.map((e) => {
    const nextRouting: TikzEdgeRouting =
      e.routing === "bend-left"
        ? "bend-right"
        : e.routing === "bend-right"
          ? "bend-left"
          : e.routing;
    const nextLabelPos: TikzLabelPos | undefined =
      e.labelPos === "left"
        ? "right"
        : e.labelPos === "right"
          ? "left"
          : e.labelPos;
    const fromAnchor = mirrorTikzAnchorHorizontal(e.fromAnchor);
    const toAnchor = mirrorTikzAnchorHorizontal(e.toAnchor);
    return {
      ...e,
      routing: nextRouting,
      ...(fromAnchor !== undefined ? { fromAnchor } : {}),
      ...(toAnchor !== undefined ? { toAnchor } : {}),
      ...(nextLabelPos !== undefined ? { labelPos: nextLabelPos } : {}),
    };
  });

  return {
    ...spec,
    nodes,
    edges,
  };
}

export interface TikzDependencies {
  packages: string[];
  tikzLibraries: string[];
}

export interface TranspiledTikzResult {
  texWithHeader: string;
  texBody: string;
  contentHash: string;
  dependencies: TikzDependencies;
}

export interface TikzProtectionReport {
  status: "missing" | "untouched" | "modified_manually" | "unmanaged_file";
  check: GeneratedHeaderCheck | null;
  canOverwriteSilently: boolean;
}

const VALID_SHAPES = new Set<TikzNodeShape>([
  "rectangle",
  "rounded",
  "circle",
  "ellipse",
  "diamond",
  "cylinder",
  "cloud",
  "text",
  "hexagon",
  "star",
  "ribbon",
  "chamfered",
  "banner",
  "line",
]);

const VALID_ANCHORS = new Set<TikzAnchor>([
  "center",
  "north",
  "south",
  "east",
  "west",
  "north east",
  "north west",
  "south east",
  "south west",
]);

const VALID_ARROWS = new Set<TikzArrowKind>(["stealth", "latex", "both", "none"]);
const VALID_ROUTINGS = new Set<TikzEdgeRouting>([
  "straight",
  "hv",
  "vh",
  "bend-left",
  "bend-right",
]);

const SEMANTIC_THEME_COLORS = new Set([
  "WathiqaPrimary",
  "WathiqaAccent",
  "WathiqaText",
  "WathiqaMuted",
  "WathiqaSurface",
  "WathiqaBorder",
  "black",
  "white",
  "gray",
  "blue",
  "red",
  "green",
  "teal",
  "orange",
]);

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function fmtNum(v: number): string {
  const r = round2(v);
  return Number.isInteger(r) ? `${r}` : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function clamp(v: number, min: number, max: number, fb: number): number {
  if (!Number.isFinite(v)) return fb;
  return Math.min(max, Math.max(min, v));
}

export function sanitizeTikzId(raw: string, fallback = "n1"): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, "");
  if (!cleaned) return fallback;
  return /^[A-Za-z]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

export function sanitizeFigureSlug(raw: string, fallback = "schema"): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
  return cleaned || fallback;
}

/**
 * Escapes plain text outside inline `$...$` math spans so formulas like
 * `$f(x) = x^2$` pass through intact while `%`, `&`, `_`, `#` outside math are safe.
 */
export function escapeTikzLabelPreservingMath(raw: string): string {
  const normalized = raw.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const escapedLines = lines.map((line) => {
    let out = "";
    let inMath = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === "$" && (i === 0 || line[i - 1] !== "\\")) {
        inMath = !inMath;
        out += "$";
        continue;
      }
      if (inMath) {
        out += ch;
        continue;
      }
      if (ch === "\\") out += "\\textbackslash{}";
      else if ("#%&_{}".includes(ch)) out += `\\${ch}`;
      else if (ch === "^") out += "\\textasciicircum{}";
      else if (ch === "~") out += "\\textasciitilde{}";
      else out += ch;
    }
    return out;
  });
  return escapedLines.join(" \\\\ ");
}

function parseHex6(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return clean
      .split("")
      .map((c) => `${c}${c}`)
      .join("")
      .toUpperCase();
  }
  return null;
}

/**
 * Computes the EXACT minimal set of LaTeX packages and `\usetikzlibrary{...}`
 * required by a `.wfig.json` specification.
 */
export function resolveTikzDependencies(spec: WathiqaFigureSpec): TikzDependencies {
  const packages = new Set<string>(["tikz"]);
  const libs = new Set<string>();

  const checkMathNeedsAms = (txt: string | undefined) => {
    if (!txt) return;
    if (/\\(?:frac|text|mathbb|mathcal|operatorname|sum|int)\b/.test(txt)) {
      packages.add("amsmath");
    }
  };

  const checkColorNeedsXcolor = (c: string | undefined) => {
    if (parseHex6(c)) {
      packages.add("xcolor");
    }
  };

  for (const node of spec.nodes) {
    if (
      node.shape === "diamond" ||
      node.shape === "ellipse" ||
      node.shape === "cylinder" ||
      node.shape === "hexagon" ||
      node.shape === "star" ||
      node.shape === "banner"
    ) {
      libs.add("shapes.geometric");
    }
    if (node.shape === "cloud" || node.shape === "ribbon") {
      libs.add("shapes.symbols");
    }
    if (node.shape === "chamfered") {
      libs.add("shapes.misc");
    }
    if (node.dropShadow) {
      libs.add("shadows");
    }
    checkMathNeedsAms(node.label);
    checkColorNeedsXcolor(node.fillColor);
    checkColorNeedsXcolor(node.fillColor2);
    checkColorNeedsXcolor(node.strokeColor);
    checkColorNeedsXcolor(node.textColor);
  }

  for (const edge of spec.edges) {
    if (edge.arrow !== "none") {
      libs.add("arrows.meta");
    }
    checkMathNeedsAms(edge.label);
    checkColorNeedsXcolor(edge.strokeColor);
  }

  if (spec.groups && spec.groups.length > 0) {
    libs.add("fit");
    libs.add("backgrounds");
    for (const grp of spec.groups) {
      checkMathNeedsAms(grp.label);
      checkColorNeedsXcolor(grp.fillColor);
      checkColorNeedsXcolor(grp.strokeColor);
    }
  }

  return {
    packages: Array.from(packages).sort(),
    tikzLibraries: Array.from(libs).sort(),
  };
}

export function checkTikzFileProtection(
  existingTexContent: string | null,
): TikzProtectionReport {
  if (existingTexContent === null) {
    return { status: "missing", check: null, canOverwriteSilently: true };
  }
  const check = verifyGeneratedLatex(existingTexContent);
  if (!check.hasHeader) {
    return { status: "unmanaged_file", check, canOverwriteSilently: false };
  }
  if (check.isUntouched) {
    return { status: "untouched", check, canOverwriteSilently: true };
  }
  return { status: "modified_manually", check, canOverwriteSilently: false };
}

/**
 * Pure deterministic transpiler: `.wfig.json` -> `figures/<id>.tex`
 * with minimal `\usetikzlibrary{...}` calculation and `wathiqa-hash` protection.
 */
export function transpileTikzToLatex(
  spec: WathiqaFigureSpec,
  sourcePath?: string,
): TranspiledTikzResult {
  const slug = sanitizeFigureSlug(spec.id);
  const srcPath = sourcePath?.trim() || `.wathiqa/figures/${slug}.wfig.json`;
  const deps = resolveTikzDependencies(spec);

  const colorMap = new Map<string, string>();
  const colorDefs: string[] = [];

  const resolveColorExpr = (raw: string | undefined): string | null => {
    if (!raw || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (SEMANTIC_THEME_COLORS.has(trimmed)) {
      return trimmed;
    }
    const hex6 = parseHex6(trimmed);
    if (!hex6) return null;
    const existing = colorMap.get(hex6);
    if (existing) return existing;
    const name = `wfigC${colorMap.size + 1}`;
    colorMap.set(hex6, name);
    colorDefs.push(`\\definecolor{${name}}{HTML}{${hex6}}`);
    return name;
  };

  // Pre-register colors deterministically in node -> edge -> group order
  const nodeColorRefs = spec.nodes.map((n) => ({
    fill: resolveColorExpr(n.fillColor),
    fill2: resolveColorExpr(n.fillColor2),
    stroke: resolveColorExpr(n.strokeColor),
    text: resolveColorExpr(n.textColor),
  }));
  const edgeColorRefs = spec.edges.map((e) => ({
    stroke: resolveColorExpr(e.strokeColor),
  }));
  const groupColorRefs = (spec.groups ?? []).map((g) => ({
    fill: resolveColorExpr(g.fillColor),
    stroke: resolveColorExpr(g.strokeColor),
  }));

  const lines: string[] = [];
  if (deps.tikzLibraries.length > 0) {
    lines.push(`% wathiqa-tikz-libraries: ${deps.tikzLibraries.join(",")}`);
  }
  if (colorDefs.length > 0) {
    lines.push("\\begingroup");
    lines.push(...colorDefs);
  }

  const picOpts: string[] = [];
  const scale = clamp(spec.scale, 0.2, 3, 1);
  if (Math.abs(scale - 1) > 0.001) {
    picOpts.push(`scale=${fmtNum(scale)}`);
    picOpts.push("transform shape");
  }
  picOpts.push("font=\\small");
  lines.push(`\\begin{tikzpicture}[${picOpts.join(", ")}]`);

  // Nodes
  spec.nodes.forEach((node, idx) => {
    const nid = sanitizeTikzId(node.id, `n${idx + 1}`);
    const refs = nodeColorRefs[idx]!;
    const opts: string[] = [];

    if (node.shape === "rounded") {
      const rMm =
        typeof node.cornerRadiusMm === "number" && node.cornerRadiusMm >= 0
          ? clamp(node.cornerRadiusMm, 0, 15, 1.5)
          : null;
      opts.push("rectangle", rMm !== null ? `rounded corners=${fmtNum(rMm)}mm` : "rounded corners=3pt");
    } else if (node.shape === "text") {
      opts.push("draw=none");
    } else if (node.shape === "cylinder") {
      opts.push("cylinder", "shape border rotate=90", "aspect=0.25");
    } else if (node.shape === "hexagon") {
      opts.push("regular polygon", "regular polygon sides=6");
    } else if (node.shape === "star") {
      opts.push("star", "star points=5", "star point ratio=2.2");
    } else if (node.shape === "ribbon") {
      opts.push("signal", "signal to=east");
    } else if (node.shape === "chamfered") {
      opts.push("chamfered rectangle");
    } else if (node.shape === "banner") {
      opts.push("trapezium", "trapezium left angle=70", "trapezium right angle=110");
    } else if (node.shape === "line") {
      opts.push("rectangle", "inner sep=0pt");
    } else {
      opts.push(node.shape);
      if (typeof node.cornerRadiusMm === "number" && node.cornerRadiusMm > 0) {
        opts.push(`rounded corners=${fmtNum(clamp(node.cornerRadiusMm, 0, 15, 0))}mm`);
      }
    }

    if (node.shape !== "text") {
      opts.push(refs.stroke ? `draw=${refs.stroke}` : "draw");
      if (refs.fill && refs.fill2 && node.gradientAngle) {
        if (node.gradientAngle === "horizontal") {
          opts.push(`left color=${refs.fill}`, `right color=${refs.fill2}`);
        } else if (node.gradientAngle === "radial") {
          opts.push(`inner color=${refs.fill}`, `outer color=${refs.fill2}`);
        } else {
          opts.push(`top color=${refs.fill}`, `bottom color=${refs.fill2}`);
        }
      } else if (refs.fill) {
        opts.push(`fill=${refs.fill}`);
      }
      const sw = clamp(node.strokeWidthPt ?? 0.8, 0.2, 6, 0.8);
      if (Math.abs(sw - 0.8) > 0.01) {
        opts.push(`line width=${fmtNum(sw)}pt`);
      }
      if (node.strokeStyle && node.strokeStyle !== "solid") {
        opts.push(node.strokeStyle);
      }
      if (node.doubleBorder) {
        opts.push("double", "double distance=1.5pt");
      }
      if (node.dropShadow) {
        opts.push("drop shadow");
      }
      if (typeof node.opacity === "number" && node.opacity < 0.995) {
        const op = fmtNum(clamp(node.opacity, 0.1, 1, 1));
        opts.push(`fill opacity=${op}`, `draw opacity=${op}`);
      }
    }

    if (refs.text) {
      opts.push(`text=${refs.text}`);
    }
    if (typeof node.rotateDeg === "number" && Math.abs(node.rotateDeg) > 0.5) {
      opts.push(`rotate=${Math.round(clamp(node.rotateDeg, -180, 180, 0))}`);
    }

    const fontCmds: string[] = [];
    const safeCustomFont = (node.customFontName ?? "")
      .replace(/[\\{}%$#&~^_\r\n]/g, "")
      .trim();
    if (safeCustomFont) {
      fontCmds.push(`\\ifdefined\\fontspec\\fontspec{${safeCustomFont}}\\fi`);
    } else if (node.fontFamily === "sans") {
      fontCmds.push("\\sffamily");
    } else if (node.fontFamily === "mono") {
      fontCmds.push("\\ttfamily");
    } else if (node.fontFamily === "serif") {
      fontCmds.push("\\rmfamily");
    }
    if (node.fontSize) fontCmds.push(`\\${node.fontSize}`);
    if (node.fontBold) fontCmds.push("\\bfseries");
    if (node.fontItalic) fontCmds.push("\\itshape");
    if (fontCmds.length > 0) {
      opts.push(`font=${fontCmds.join("")}`);
    }

    if (node.widthCm && node.widthCm > 0) {
      opts.push(`minimum width=${fmtNum(clamp(node.widthCm, 0.4, 25, 2))}cm`);
    }
    if (node.heightCm && node.heightCm > 0) {
      const minH = node.shape === "line" ? 0.08 : 0.4;
      opts.push(`minimum height=${fmtNum(clamp(node.heightCm, minH, 25, 1))}cm`);
    }
    if (node.textAlign) {
      opts.push(`align=${node.textAlign}`);
    } else if (node.label.includes("\n")) {
      opts.push("align=center");
    }

    const x = fmtNum(node.xCm);
    const y = fmtNum(node.yCm);
    const rawLabel = node.uppercase ? node.label.toUpperCase() : node.label;
    const lbl = escapeTikzLabelPreservingMath(rawLabel);
    lines.push(`  \\node[${opts.join(", ")}] (${nid}) at (${x}, ${y}) {${lbl}};`);
  });

  // Edges
  spec.edges.forEach((edge, idx) => {
    const refs = edgeColorRefs[idx]!;
    const opts: string[] = [];

    if (edge.arrow === "stealth") opts.push("-{Stealth[length=2.5mm]}");
    else if (edge.arrow === "latex") opts.push("-{Latex[length=2.5mm]}");
    else if (edge.arrow === "both") opts.push("{Stealth[length=2.5mm]}-{Stealth[length=2.5mm]}");

    if (refs.stroke) opts.push(`draw=${refs.stroke}`);
    const sw = clamp(edge.strokeWidthPt ?? 0.8, 0.2, 6, 0.8);
    if (Math.abs(sw - 0.8) > 0.01) opts.push(`line width=${fmtNum(sw)}pt`);
    if (edge.strokeStyle && edge.strokeStyle !== "solid") opts.push(edge.strokeStyle);

    const fromId = sanitizeTikzId(edge.from, "n1");
    const toId = sanitizeTikzId(edge.to, "n2");
    const fromRef =
      edge.fromAnchor && edge.fromAnchor !== "center" && VALID_ANCHORS.has(edge.fromAnchor)
        ? `${fromId}.${edge.fromAnchor}`
        : fromId;
    const toRef =
      edge.toAnchor && edge.toAnchor !== "center" && VALID_ANCHORS.has(edge.toAnchor)
        ? `${toId}.${edge.toAnchor}`
        : toId;

    const labelNode = edge.label?.trim()
      ? ` node[${edge.labelPos ?? "above"}, font=\\footnotesize] {${escapeTikzLabelPreservingMath(edge.label.trim())}}`
      : "";

    let pathExpr: string;
    if (edge.routing === "hv") {
      pathExpr = `(${fromRef}) -|${labelNode} (${toRef})`;
    } else if (edge.routing === "vh") {
      pathExpr = `(${fromRef}) |-${labelNode} (${toRef})`;
    } else if (edge.routing === "bend-left" || edge.routing === "bend-right") {
      const deg = Math.round(clamp(edge.bendDeg ?? 20, 5, 65, 20));
      const dir = edge.routing === "bend-left" ? "bend left" : "bend right";
      pathExpr = `(${fromRef}) to[${dir}=${deg}]${labelNode} (${toRef})`;
    } else {
      pathExpr = `(${fromRef}) --${labelNode} (${toRef})`;
    }

    const optPrefix = opts.length > 0 ? `[${opts.join(", ")}]` : "";
    lines.push(`  \\draw${optPrefix} ${pathExpr};`);
  });

  // Background group boxes (`fit` + `backgrounds`)
  if (spec.groups && spec.groups.length > 0) {
    lines.push("  \\begin{scope}[on background layer]");
    spec.groups.forEach((grp, idx) => {
      const refs = groupColorRefs[idx]!;
      const validIds = grp.nodeIds
        .map((nid) => `(${sanitizeTikzId(nid)})`)
        .join(" ");
      if (!validIds) return;
      const gid = sanitizeTikzId(grp.id, `g${idx + 1}`);
      const pad = fmtNum(clamp(grp.paddingMm ?? 4, 1, 20, 4));
      const opts: string[] = [
        `fit=${validIds}`,
        `inner sep=${pad}mm`,
        "rounded corners=4pt",
        refs.stroke ? `draw=${refs.stroke}` : "draw=gray",
      ];
      if (refs.fill) opts.push(`fill=${refs.fill}`);
      if (grp.strokeStyle && grp.strokeStyle !== "solid") opts.push(grp.strokeStyle);
      if (grp.label?.trim()) {
        opts.push(`label={[font=\\footnotesize\\bfseries]above:${escapeTikzLabelPreservingMath(grp.label.trim())}}`);
      }
      lines.push(`    \\node[${opts.join(", ")}] (${gid}) {};`);
    });
    lines.push("  \\end{scope}");
  }

  lines.push("\\end{tikzpicture}");
  if (colorDefs.length > 0) {
    lines.push("\\endgroup");
  }

  const texBody = `${lines.join("\n")}\n`;
  const texWithHeader = wrapGeneratedLatex(srcPath, texBody);
  const check = verifyGeneratedLatex(texWithHeader);

  return {
    texWithHeader,
    texBody,
    contentHash: check.actualHash,
    dependencies: deps,
  };
}

/**
 * Wraps a `.wfig.json` figure into a self-contained `standalone` LaTeX document
 * with the exact minimal `\usetikzlibrary{...}` for sub-second isolated preview compilation.
 */
export function transpileTikzStandaloneDocument(spec: WathiqaFigureSpec): string {
  const { texBody, dependencies } = transpileTikzToLatex(spec);
  const lines: string[] = [
    "\\documentclass[tikz,border=6pt]{standalone}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
  ];
  for (const pkg of dependencies.packages) {
    if (pkg === "tikz") continue;
    lines.push(`\\usepackage{${pkg}}`);
  }
  if (dependencies.tikzLibraries.length > 0) {
    lines.push(`\\usetikzlibrary{${dependencies.tikzLibraries.join(",")}}`);
  }
  lines.push("\\begin{document}");
  lines.push(texBody.trimEnd());
  lines.push("\\end{document}");
  return `${lines.join("\n")}\n`;
}

export function serializeWfigJson(spec: WathiqaFigureSpec): string {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

export function parseWfigJson(jsonText: string): WathiqaFigureSpec {
  const raw = JSON.parse(jsonText) as Partial<WathiqaFigureSpec>;
  if (!raw || typeof raw !== "object") {
    throw new Error("Fichier .wfig.json invalide.");
  }
  const id = sanitizeFigureSlug(typeof raw.id === "string" ? raw.id : "schema");
  const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : "Schéma TikZ";
  const scale = clamp(typeof raw.scale === "number" ? raw.scale : 1, 0.2, 3, 1);
  const gridStepCm =
    typeof raw.gridStepCm === "number" && [0.25, 0.5, 1].includes(raw.gridStepCm)
      ? raw.gridStepCm
      : 0.5;

  const nodes: TikzNodeSpec[] = Array.isArray(raw.nodes)
    ? raw.nodes.map((n, i) => ({
        id: sanitizeTikzId(typeof n?.id === "string" ? n.id : `n${i + 1}`, `n${i + 1}`),
        shape: VALID_SHAPES.has(n?.shape as TikzNodeShape) ? (n.shape as TikzNodeShape) : "rectangle",
        xCm: round2(Number(n?.xCm ?? 0)),
        yCm: round2(Number(n?.yCm ?? 0)),
        ...(typeof n?.widthCm === "number" ? { widthCm: round2(n.widthCm) } : {}),
        ...(typeof n?.heightCm === "number" ? { heightCm: round2(n.heightCm) } : {}),
        label: typeof n?.label === "string" ? n.label : "",
        ...(typeof n?.fillColor === "string" ? { fillColor: n.fillColor } : {}),
        ...(typeof n?.fillColor2 === "string" ? { fillColor2: n.fillColor2 } : {}),
        ...(n?.gradientAngle === "vertical" ||
        n?.gradientAngle === "horizontal" ||
        n?.gradientAngle === "radial"
          ? { gradientAngle: n.gradientAngle }
          : {}),
        ...(typeof n?.strokeColor === "string" ? { strokeColor: n.strokeColor } : {}),
        ...(typeof n?.textColor === "string" ? { textColor: n.textColor } : {}),
        ...(typeof n?.strokeWidthPt === "number" ? { strokeWidthPt: round2(n.strokeWidthPt) } : {}),
        ...(n?.strokeStyle === "dashed" || n?.strokeStyle === "dotted" || n?.strokeStyle === "solid"
          ? { strokeStyle: n.strokeStyle }
          : {}),
        ...(typeof n?.dropShadow === "boolean" ? { dropShadow: n.dropShadow } : {}),
        ...(typeof n?.opacity === "number" ? { opacity: round2(n.opacity) } : {}),
        ...(typeof n?.cornerRadiusMm === "number" ? { cornerRadiusMm: round2(n.cornerRadiusMm) } : {}),
        ...(typeof n?.doubleBorder === "boolean" ? { doubleBorder: n.doubleBorder } : {}),
        ...(typeof n?.rotateDeg === "number" ? { rotateDeg: Math.round(n.rotateDeg) } : {}),
        ...(typeof n?.fontSize === "string" ? { fontSize: n.fontSize as TikzNodeFontSize } : {}),
        ...(typeof n?.fontBold === "boolean" ? { fontBold: n.fontBold } : {}),
        ...(typeof n?.fontItalic === "boolean" ? { fontItalic: n.fontItalic } : {}),
        ...(n?.fontFamily === "serif" || n?.fontFamily === "sans" || n?.fontFamily === "mono"
          ? { fontFamily: n.fontFamily }
          : {}),
        ...(typeof n?.customFontName === "string" && n.customFontName.trim()
          ? { customFontName: n.customFontName.trim() }
          : {}),
        ...(n?.textAlign === "left" || n?.textAlign === "center" || n?.textAlign === "right"
          ? { textAlign: n.textAlign }
          : {}),
        ...(typeof n?.uppercase === "boolean" ? { uppercase: n.uppercase } : {}),
      }))
    : [];

  const edges: TikzEdgeSpec[] = Array.isArray(raw.edges)
    ? raw.edges.map((e, i) => ({
        id: sanitizeTikzId(typeof e?.id === "string" ? e.id : `e${i + 1}`, `e${i + 1}`),
        from: sanitizeTikzId(typeof e?.from === "string" ? e.from : "n1", "n1"),
        to: sanitizeTikzId(typeof e?.to === "string" ? e.to : "n2", "n2"),
        ...(VALID_ANCHORS.has(e?.fromAnchor as TikzAnchor) ? { fromAnchor: e.fromAnchor } : {}),
        ...(VALID_ANCHORS.has(e?.toAnchor as TikzAnchor) ? { toAnchor: e.toAnchor } : {}),
        arrow: VALID_ARROWS.has(e?.arrow as TikzArrowKind) ? (e.arrow as TikzArrowKind) : "stealth",
        routing: VALID_ROUTINGS.has(e?.routing as TikzEdgeRouting)
          ? (e.routing as TikzEdgeRouting)
          : "straight",
        ...(typeof e?.bendDeg === "number" ? { bendDeg: Math.round(e.bendDeg) } : {}),
        ...(typeof e?.label === "string" ? { label: e.label } : {}),
        ...(e?.labelPos ? { labelPos: e.labelPos } : {}),
        ...(typeof e?.strokeColor === "string" ? { strokeColor: e.strokeColor } : {}),
        ...(typeof e?.strokeWidthPt === "number" ? { strokeWidthPt: round2(e.strokeWidthPt) } : {}),
        ...(e?.strokeStyle === "dashed" || e?.strokeStyle === "dotted" || e?.strokeStyle === "solid"
          ? { strokeStyle: e.strokeStyle }
          : {}),
      }))
    : [];

  const groups: TikzGroupBoxSpec[] | undefined =
    Array.isArray(raw.groups) && raw.groups.length > 0
      ? raw.groups.map((g, i) => ({
          id: sanitizeTikzId(typeof g?.id === "string" ? g.id : `g${i + 1}`, `g${i + 1}`),
          nodeIds: Array.isArray(g?.nodeIds)
            ? g.nodeIds.map((nid) => sanitizeTikzId(String(nid)))
            : [],
          ...(typeof g?.label === "string" ? { label: g.label } : {}),
          ...(typeof g?.fillColor === "string" ? { fillColor: g.fillColor } : {}),
          ...(typeof g?.strokeColor === "string" ? { strokeColor: g.strokeColor } : {}),
          ...(g?.strokeStyle ? { strokeStyle: g.strokeStyle } : {}),
          ...(typeof g?.paddingMm === "number" ? { paddingMm: round2(g.paddingMm) } : {}),
        }))
      : undefined;

  return {
    schemaVersion: 1,
    id,
    title,
    scale,
    gridStepCm,
    ...(raw.rtlMirror === true ? { rtlMirror: true } : {}),
    nodes,
    edges,
    ...(groups ? { groups } : {}),
  };
}
