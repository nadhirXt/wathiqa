import {
  parseWfigJson,
  transpileTikzToLatex,
  type TikzDependencies,
  type WathiqaFigureSpec,
} from "./transpileTikz.ts";

export type TikzDecorationCategory =
  | "badge"
  | "header"
  | "banner"
  | "callout"
  | "divider"
  | "custom";

export type TikzDecorationAlignment = "left" | "center" | "right";
export type TikzPlacementMode = "flow" | "free";
export type TikzLayerOrder = "front" | "behind";
export type TikzHeadingLevel =
  | "part"
  | "chapter"
  | "section"
  | "subsection"
  | "subsubsection"
  | "paragraph"
  | "subparagraph";
export type CustomTikzHeadingsMap = Partial<Record<TikzHeadingLevel, WathiqaFigureSpec>>;

export const ALL_TIKZ_HEADING_LEVELS: readonly TikzHeadingLevel[] = [
  "part",
  "chapter",
  "section",
  "subsection",
  "subsubsection",
  "paragraph",
  "subparagraph",
];

export type TikzBadgeShape = "circle" | "square" | "rounded" | "diamond" | "pill";

export interface TikzNumberBadgeSpec {
  enabled: boolean;
  shape: TikzBadgeShape;
  fillColor: string;
  strokeColor: string;
  textColor: string;
  dropShadow?: boolean;
}

export interface TikzNumberingDecorationConfig {
  enumerateBadge?: TikzNumberBadgeSpec;
  itemizeBadge?: TikzNumberBadgeSpec;
  descriptionBadge?: TikzNumberBadgeSpec;
  pageNumberBadge?: TikzNumberBadgeSpec;
  exerciseBadge?: TikzNumberBadgeSpec;
}

export interface TikzHeadingTemplateItem {
  level: TikzHeadingLevel;
  name: string;
  description: string;
  figure: WathiqaFigureSpec;
}

export interface TikzDecorationItem {
  id: string;
  name: string;
  category: TikzDecorationCategory;
  description?: string;
  alignment: TikzDecorationAlignment;
  fitToLineWidth: boolean;
  placementMode?: TikzPlacementMode;
  freeXCm?: number;
  freeYCm?: number;
  layer?: TikzLayerOrder;
  figure: WathiqaFigureSpec;
  builtin?: boolean;
  updatedAt?: string;
}

export interface TikzEmbeddedPayload {
  v: 1;
  kind: "decoration" | "diagram";
  name: string;
  alignment: TikzDecorationAlignment;
  fitToLineWidth: boolean;
  placementMode?: TikzPlacementMode;
  freeXCm?: number;
  freeYCm?: number;
  layer?: TikzLayerOrder;
  figure: WathiqaFigureSpec;
}

export interface TranspiledTikzBlockResult {
  latexBlock: string;
  dependencies: TikzDependencies;
}

const BEGIN_PREFIX = "% wathiqa:tikz-begin ";
const END_MARKER = "% wathiqa:tikz-end";

function cleanHex(raw: string | undefined, fallback: string): string {
  const s = (raw ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toUpperCase()}`;
  return fallback;
}

/**
 * Computes the horizontal span (in cm) of a TikZ figure to estimate whether
 * `\resizebox{\linewidth}{!}` is needed to guarantee zero Overfull \hbox.
 */
export function estimateTikzWidthCm(spec: WathiqaFigureSpec): number {
  if (spec.nodes.length === 0) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const n of spec.nodes) {
    const w = n.widthCm ?? (n.shape === "circle" ? 1.2 : 2.2);
    minX = Math.min(minX, n.xCm - w / 2);
    maxX = Math.max(maxX, n.xCm + w / 2);
  }
  const span = Math.max(0, maxX - minX);
  return Math.round(span * (spec.scale || 1) * 100) / 100;
}

/**
 * Transpiles a TikZ decoration or diagram into a self-contained, reliable
 * LaTeX block with embedded JSON comments so Wathiqa can render it as SVG
 * directly on the Word canvas and reopen it losslessly in the TikZ Studio.
 */
export function transpileTikzDecorationBlock(
  payload: TikzEmbeddedPayload,
): TranspiledTikzBlockResult {
  const { texBody, dependencies } = transpileTikzToLatex(payload.figure);
  const packages = new Set(dependencies.packages);

  const placementMode: TikzPlacementMode =
    payload.placementMode === "free" ? "free" : "flow";
  const layer: TikzLayerOrder = payload.layer === "behind" ? "behind" : "front";
  const freeXCm = Math.max(
    0,
    Math.min(21.6, Math.round((Number(payload.freeXCm ?? 2) || 0) * 100) / 100),
  );
  const freeYCm = Math.max(
    0,
    Math.min(29.7, Math.round((Number(payload.freeYCm ?? 2) || 0) * 100) / 100),
  );

  const estimatedWidth = estimateTikzWidthCm(payload.figure);
  const needsResize =
    placementMode === "flow" && (payload.fitToLineWidth || estimatedWidth > 15.5);
  if (needsResize) {
    packages.add("graphicx");
  }
  if (placementMode === "free") {
    packages.add("eso-pic");
  }

  const trimmedTikz = texBody.trim();
  const renderedBody = needsResize
    ? `\\resizebox{\\linewidth}{!}{%\n${trimmedTikz}%\n}`
    : trimmedTikz;

  let wrappedBody: string;
  if (placementMode === "free") {
    const shipoutCmd =
      layer === "behind" ? "\\AddToShipoutPictureBG*" : "\\AddToShipoutPictureFG*";
    wrappedBody = [
      `${shipoutCmd}{%`,
      "  \\AtPageUpperLeft{%",
      `    \\put(\\LenToUnit{${freeXCm}cm},\\LenToUnit{-${freeYCm}cm}){%`,
      "      \\raisebox{-\\height}{%",
      renderedBody,
      "      }%",
      "    }%",
      "  }%",
      "}",
    ].join("\n");
  } else if (payload.alignment === "center") {
    wrappedBody = `\\begin{center}\n${renderedBody}\n\\end{center}`;
  } else if (payload.alignment === "right") {
    wrappedBody = `\\begin{flushright}\n${renderedBody}\n\\end{flushright}`;
  } else {
    wrappedBody = `\\noindent ${renderedBody}`;
  }

  const compactMeta = JSON.stringify({
    v: 1,
    kind: payload.kind,
    name: payload.name,
    alignment: payload.alignment,
    fitToLineWidth: payload.fitToLineWidth,
    placementMode,
    ...(placementMode === "free" ? { freeXCm, freeYCm, layer } : {}),
    figure: payload.figure,
  });

  const latexBlock = [
    `${BEGIN_PREFIX}${compactMeta}`,
    wrappedBody,
    END_MARKER,
  ].join("\n");

  return {
    latexBlock,
    dependencies: {
      packages: Array.from(packages),
      tikzLibraries: dependencies.tikzLibraries,
    },
  };
}

/**
 * Parses an embedded `% wathiqa:tikz-begin {json}` marker line back into a
 * validated `TikzEmbeddedPayload`. Returns `null` if invalid.
 */
export function parseTikzEmbeddedMarker(line: string): TikzEmbeddedPayload | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith(BEGIN_PREFIX)) return null;
  const jsonPart = trimmed.slice(BEGIN_PREFIX.length).trim();
  if (!jsonPart) return null;
  try {
    const raw = JSON.parse(jsonPart) as Partial<TikzEmbeddedPayload>;
    if (!raw || typeof raw !== "object" || !raw.figure) return null;
    const figure = parseWfigJson(JSON.stringify(raw.figure));
    const alignment: TikzDecorationAlignment =
      raw.alignment === "left" || raw.alignment === "right" || raw.alignment === "center"
        ? raw.alignment
        : "center";
    const placementMode: TikzPlacementMode =
      raw.placementMode === "free" ? "free" : "flow";
    const layer: TikzLayerOrder = raw.layer === "behind" ? "behind" : "front";
    const freeXCm =
      typeof raw.freeXCm === "number" && Number.isFinite(raw.freeXCm)
        ? Math.max(0, Math.min(21.6, Math.round(raw.freeXCm * 100) / 100))
        : 2;
    const freeYCm =
      typeof raw.freeYCm === "number" && Number.isFinite(raw.freeYCm)
        ? Math.max(0, Math.min(29.7, Math.round(raw.freeYCm * 100) / 100))
        : 2;
    return {
      v: 1,
      kind: raw.kind === "decoration" ? "decoration" : "diagram",
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : figure.title,
      alignment,
      fitToLineWidth: Boolean(raw.fitToLineWidth),
      placementMode,
      freeXCm,
      freeYCm,
      layer,
      figure,
    };
  } catch {
    return null;
  }
}

export function isTikzBlockEndMarker(line: string): boolean {
  return line.trim() === END_MARKER;
}

/**
 * Built-in creative TikZ decoration presets ready to use or customize for
 * organized TD sheets, exams, and structured academic documents.
 */
export function getBuiltinTikzDecorations(
  primaryHexRaw?: string,
  accentHexRaw?: string,
): TikzDecorationItem[] {
  const primary = cleanHex(primaryHexRaw, "#1E3A8A");
  const accent = cleanHex(accentHexRaw, "#0F766E");

  return [
    {
      id: "builtin-td-badge-num",
      name: "Pastille Numéro Exercice",
      category: "badge",
      description: "Nœud circulaire numéroté avec ombre pour structurer une question ou un exercice.",
      alignment: "left",
      fitToLineWidth: false,
      builtin: true,
      figure: {
        schemaVersion: 1,
        id: "pastille-numero",
        title: "Pastille Numéro",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "num",
            shape: "circle",
            xCm: 0.75,
            yCm: 0.75,
            widthCm: 0.9,
            heightCm: 0.9,
            label: "1",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1.2,
            dropShadow: true,
          },
          {
            id: "tag",
            shape: "rounded",
            xCm: 3.1,
            yCm: 0.75,
            widthCm: 3.2,
            heightCm: 0.75,
            label: "Question de cours",
            fillColor: "#F8FAFC",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 0.9,
          },
        ],
        edges: [
          {
            id: "link",
            from: "num",
            fromAnchor: "east",
            to: "tag",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: accent,
            strokeWidthPt: 1.5,
          },
        ],
      },
    },
    {
      id: "builtin-td-exercise-ribbon",
      name: "Ruban Exercice TD + Barème",
      category: "header",
      description: "Badge Exercice 1 + titre principal + pastille de points alignée à droite.",
      alignment: "left",
      fitToLineWidth: true,
      builtin: true,
      figure: {
        schemaVersion: 1,
        id: "ruban-exercice-td",
        title: "Ruban Exercice TD",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "exBadge",
            shape: "rounded",
            xCm: 1.5,
            yCm: 0.75,
            widthCm: 2.6,
            heightCm: 0.85,
            label: "Exercice 1",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1.1,
            dropShadow: true,
          },
          {
            id: "exTitle",
            shape: "rounded",
            xCm: 7.25,
            yCm: 0.75,
            widthCm: 8.2,
            heightCm: 0.85,
            label: "Espaces vectoriels et applications linéaires",
            fillColor: "#F8FAFC",
            strokeColor: primary,
            textColor: "#0F172A",
            strokeWidthPt: 0.9,
          },
          {
            id: "exPts",
            shape: "rounded",
            xCm: 12.75,
            yCm: 0.75,
            widthCm: 2.1,
            heightCm: 0.85,
            label: "4 pts",
            fillColor: "#ECFDF5",
            strokeColor: accent,
            textColor: accent,
            strokeWidthPt: 1.1,
          },
        ],
        edges: [
          {
            id: "e1",
            from: "exBadge",
            fromAnchor: "east",
            to: "exTitle",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: primary,
            strokeWidthPt: 1.4,
          },
          {
            id: "e2",
            from: "exTitle",
            fromAnchor: "east",
            to: "exPts",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: accent,
            strokeWidthPt: 1.2,
            strokeStyle: "dashed",
          },
        ],
      },
    },
    {
      id: "builtin-td-sheet-banner",
      name: "Bandeau En-tête Fiche de TD",
      category: "banner",
      description: "En-tête complet de fiche de TD ou d'examen avec titre, module et badge numéro.",
      alignment: "center",
      fitToLineWidth: true,
      builtin: true,
      figure: {
        schemaVersion: 1,
        id: "bandeau-fiche-td",
        title: "Bandeau Fiche de TD",
        scale: 1,
        gridStepCm: 0.5,
        nodes: [
          {
            id: "bannerMain",
            shape: "rounded",
            xCm: 6.5,
            yCm: 1.5,
            widthCm: 13.0,
            heightCm: 2.1,
            label: "FICHE DE TRAVAUX DIRIGÉS\nAnalyse Mathématique — Semestre 1",
            fillColor: "#EFF6FF",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 1.3,
            dropShadow: true,
          },
          {
            id: "tdNum",
            shape: "rounded",
            xCm: 1.5,
            yCm: 2.6,
            widthCm: 2.4,
            heightCm: 0.75,
            label: "TD n° 01",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1,
          },
          {
            id: "tdYear",
            shape: "rounded",
            xCm: 11.5,
            yCm: 2.6,
            widthCm: 2.6,
            heightCm: 0.75,
            label: "2025 – 2026",
            fillColor: accent,
            strokeColor: accent,
            textColor: "#FFFFFF",
            strokeWidthPt: 1,
          },
        ],
        edges: [],
      },
    },
    {
      id: "builtin-td-callout-tip",
      name: "Encadré Méthode / Astuce",
      category: "callout",
      description: "Boîte décorative avec onglet supérieur coloré pour un rappel ou une méthode clé.",
      alignment: "center",
      fitToLineWidth: true,
      builtin: true,
      figure: {
        schemaVersion: 1,
        id: "encadre-methode",
        title: "Encadré Méthode",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "body",
            shape: "rounded",
            xCm: 6.0,
            yCm: 1.25,
            widthCm: 12.0,
            heightCm: 1.7,
            label: "Vérifier d'abord les hypothèses de continuité avant d'appliquer le théorème.",
            fillColor: "#F0FDFA",
            strokeColor: accent,
            textColor: "#0F172A",
            strokeWidthPt: 1.1,
            dropShadow: true,
          },
          {
            id: "pill",
            shape: "rounded",
            xCm: 1.75,
            yCm: 2.15,
            widthCm: 2.7,
            heightCm: 0.65,
            label: "Méthode clé",
            fillColor: accent,
            strokeColor: accent,
            textColor: "#FFFFFF",
            strokeWidthPt: 1,
          },
        ],
        edges: [],
      },
    },
    {
      id: "builtin-td-divider",
      name: "Séparateur Décoratif Losange",
      category: "divider",
      description: "Ligne de séparation élégante avec nœud central pour aérer deux parties de TD.",
      alignment: "center",
      fitToLineWidth: true,
      builtin: true,
      figure: {
        schemaVersion: 1,
        id: "separateur-decoratif",
        title: "Séparateur Décoratif",
        scale: 1,
        gridStepCm: 0.5,
        nodes: [
          {
            id: "leftEnd",
            shape: "circle",
            xCm: 0.5,
            yCm: 0.5,
            widthCm: 0.25,
            heightCm: 0.25,
            label: "",
            fillColor: accent,
            strokeColor: accent,
          },
          {
            id: "centerGem",
            shape: "diamond",
            xCm: 6.0,
            yCm: 0.5,
            widthCm: 1.6,
            heightCm: 0.85,
            label: "Partie II",
            fillColor: "#EFF6FF",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 1.1,
          },
          {
            id: "rightEnd",
            shape: "circle",
            xCm: 11.5,
            yCm: 0.5,
            widthCm: 0.25,
            heightCm: 0.25,
            label: "",
            fillColor: accent,
            strokeColor: accent,
          },
        ],
        edges: [
          {
            id: "l1",
            from: "leftEnd",
            fromAnchor: "east",
            to: "centerGem",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: primary,
            strokeWidthPt: 1.1,
          },
          {
            id: "l2",
            from: "centerGem",
            fromAnchor: "east",
            to: "rightEnd",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: primary,
            strokeWidthPt: 1.1,
          },
        ],
      },
    },
  ];
}

/**
 * 3 pre-wired TikZ heading templates using `{NUM}` and `{TITRE}` tokens,
 * ready to customize in the TikZ Studio and assign to `\chapter`, `\section`,
 * `\subsection`, or `\paragraph`.
 */
export function getBuiltinTikzHeadingTemplates(
  primaryHexRaw?: string,
  accentHexRaw?: string,
): TikzHeadingTemplateItem[] {
  const primary = cleanHex(primaryHexRaw, "#1E3A8A");
  const accent = cleanHex(accentHexRaw, "#0F766E");

  return [
    {
      level: "part",
      name: "Modèle Partie TikZ",
      description: "Grand bandeau de Partie {NUM} centré avec cadre décoratif {TITRE}.",
      figure: {
        schemaVersion: 1,
        id: "heading-part-tikz",
        title: "Style Partie TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "partFrame",
            shape: "rounded",
            xCm: 7.0,
            yCm: 1.5,
            widthCm: 14.0,
            heightCm: 2.4,
            label: "{TITRE}",
            fillColor: "#F8FAFC",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 1.6,
            dropShadow: true,
          },
          {
            id: "partPill",
            shape: "rounded",
            xCm: 7.0,
            yCm: 2.8,
            widthCm: 4.0,
            heightCm: 0.8,
            label: "PARTIE {NUM}",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1,
          },
        ],
        edges: [],
      },
    },
    {
      level: "chapter",
      name: "Modèle Chapitre TikZ",
      description: "Bandeau de chapitre avec pastille {NUM} et titre {TITRE} encadré.",
      figure: {
        schemaVersion: 1,
        id: "heading-chapter-tikz",
        title: "Style Chapitre TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "chapBox",
            shape: "rounded",
            xCm: 7.0,
            yCm: 1.25,
            widthCm: 14.0,
            heightCm: 2.0,
            label: "{TITRE}",
            fillColor: "#EFF6FF",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 1.4,
            dropShadow: true,
          },
          {
            id: "chapNum",
            shape: "rounded",
            xCm: 2.0,
            yCm: 2.35,
            widthCm: 3.2,
            heightCm: 0.75,
            label: "Chapitre {NUM}",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1,
          },
        ],
        edges: [],
      },
    },
    {
      level: "section",
      name: "Modèle Section TikZ",
      description: "Pastille circulaire {NUM} reliée à un ruban élégant {TITRE}.",
      figure: {
        schemaVersion: 1,
        id: "heading-section-tikz",
        title: "Style Section TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "secNum",
            shape: "circle",
            xCm: 0.75,
            yCm: 0.75,
            widthCm: 0.95,
            heightCm: 0.95,
            label: "{NUM}",
            fillColor: primary,
            strokeColor: primary,
            textColor: "#FFFFFF",
            strokeWidthPt: 1.2,
            dropShadow: true,
          },
          {
            id: "secTitle",
            shape: "rounded",
            xCm: 7.25,
            yCm: 0.75,
            widthCm: 11.4,
            heightCm: 0.85,
            label: "{TITRE}",
            fillColor: "#F8FAFC",
            strokeColor: primary,
            textColor: "#0F172A",
            strokeWidthPt: 1.0,
          },
        ],
        edges: [
          {
            id: "secLink",
            from: "secNum",
            fromAnchor: "east",
            to: "secTitle",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: accent,
            strokeWidthPt: 1.8,
          },
        ],
      },
    },
    {
      level: "subsection",
      name: "Modèle Sous-section TikZ",
      description: "Badge arrondi {NUM} suivi d'un cartouche léger {TITRE}.",
      figure: {
        schemaVersion: 1,
        id: "heading-subsection-tikz",
        title: "Style Sous-section TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "subNum",
            shape: "rounded",
            xCm: 1.1,
            yCm: 0.65,
            widthCm: 1.6,
            heightCm: 0.7,
            label: "{NUM}",
            fillColor: accent,
            strokeColor: accent,
            textColor: "#FFFFFF",
            strokeWidthPt: 1.0,
          },
          {
            id: "subTitle",
            shape: "rounded",
            xCm: 7.1,
            yCm: 0.65,
            widthCm: 9.8,
            heightCm: 0.7,
            label: "{TITRE}",
            fillColor: "#F8FAFC",
            strokeColor: accent,
            textColor: "#0F172A",
            strokeWidthPt: 0.8,
          },
        ],
        edges: [
          {
            id: "subLink",
            from: "subNum",
            fromAnchor: "east",
            to: "subTitle",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: accent,
            strokeWidthPt: 1.4,
          },
        ],
      },
    },
    {
      level: "subsubsection",
      name: "Modèle Sous-sous-section TikZ",
      description: "Pastille fine {NUM} et titre {TITRE} épuré pour le niveau 3.",
      figure: {
        schemaVersion: 1,
        id: "heading-subsubsection-tikz",
        title: "Style Sous-sous-section TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "ssNum",
            shape: "rounded",
            xCm: 1.2,
            yCm: 0.55,
            widthCm: 1.8,
            heightCm: 0.6,
            label: "{NUM}",
            fillColor: "#EFF6FF",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 0.9,
          },
          {
            id: "ssTitle",
            shape: "text",
            xCm: 6.4,
            yCm: 0.55,
            widthCm: 8.2,
            heightCm: 0.6,
            label: "{TITRE}",
            textColor: primary,
          },
        ],
        edges: [],
      },
    },
    {
      level: "paragraph",
      name: "Modèle Paragraphe TikZ",
      description: "Badge compact {TITRE} avec accent pour mettre en valeur chaque \\paragraph{}.",
      figure: {
        schemaVersion: 1,
        id: "heading-paragraph-tikz",
        title: "Style Paragraphe TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "parDot",
            shape: "diamond",
            xCm: 0.5,
            yCm: 0.5,
            widthCm: 0.55,
            heightCm: 0.55,
            label: "",
            fillColor: accent,
            strokeColor: accent,
            strokeWidthPt: 0.8,
          },
          {
            id: "parTitle",
            shape: "rounded",
            xCm: 4.1,
            yCm: 0.5,
            widthCm: 6.2,
            heightCm: 0.65,
            label: "{TITRE}",
            fillColor: "#F0FDFA",
            strokeColor: accent,
            textColor: accent,
            strokeWidthPt: 0.9,
          },
        ],
        edges: [
          {
            id: "parLink",
            from: "parDot",
            fromAnchor: "east",
            to: "parTitle",
            toAnchor: "west",
            arrow: "none",
            routing: "straight",
            strokeColor: accent,
            strokeWidthPt: 1.2,
          },
        ],
      },
    },
    {
      level: "subparagraph",
      name: "Modèle Sous-paragraphe TikZ",
      description: "Étiquette discrète {TITRE} pour mettre en relief un sous-paragraphe.",
      figure: {
        schemaVersion: 1,
        id: "heading-subparagraph-tikz",
        title: "Style Sous-paragraphe TikZ",
        scale: 1,
        gridStepCm: 0.25,
        nodes: [
          {
            id: "spTag",
            shape: "rounded",
            xCm: 3.1,
            yCm: 0.45,
            widthCm: 5.8,
            heightCm: 0.55,
            label: "{TITRE}",
            fillColor: "#F8FAFC",
            strokeColor: primary,
            textColor: primary,
            strokeWidthPt: 0.7,
            strokeStyle: "dashed",
          },
        ],
        edges: [],
      },
    },
  ];
}

const HEADING_MACRO_SUFFIX: Record<TikzHeadingLevel, string> = {
  part: "Part",
  chapter: "Chapter",
  section: "Section",
  subsection: "Subsection",
  subsubsection: "Subsubsection",
  paragraph: "Paragraph",
  subparagraph: "Subparagraph",
};

/**
 * Compiles user-assigned TikZ heading drawings (`{NUM}` + `{TITRE}`) across all
 * 7 LaTeX structural levels (`\part` through `\subparagraph`) into standard
 * `titlesec` `\titleformat` macros (preserving `\tableofcontents`, numbering,
 * and starred `*` variants).
 */
export function transpileCustomTikzHeadingsLatex(
  headings: CustomTikzHeadingsMap | undefined,
  supportsChapters: boolean,
  explicitSecnumdepth?: number,
): { latexLines: string[]; packages: string[]; tikzLibraries: string[] } {
  if (!headings) {
    return { latexLines: [], packages: [], tikzLibraries: [] };
  }
  const orderedLevels: TikzHeadingLevel[] = [
    "part",
    ...(supportsChapters ? (["chapter"] as const) : []),
    "section",
    "subsection",
    "subsubsection",
    "paragraph",
    "subparagraph",
  ];
  const activeEntries = orderedLevels
    .map((lvl) => ({ level: lvl, spec: headings[lvl] }))
    .filter((entry): entry is { level: TikzHeadingLevel; spec: WathiqaFigureSpec } =>
      Boolean(entry.spec && entry.spec.nodes.length > 0),
    );

  if (activeEntries.length === 0) {
    return { latexLines: [], packages: [], tikzLibraries: [] };
  }

  const packages = new Set<string>(["tikz", "xcolor", "graphicx"]);
  const libs = new Set<string>();
  const latexLines: string[] = [
    "% --- Styles de titres personnalisés TikZ (7 niveaux · Wathiqa Atelier TikZ) ---",
  ];

  // Auto-enable numbering for paragraph/subparagraph if the user placed {NUM} in them
  const needsDeepNum = activeEntries.some(
    ({ level, spec }) =>
      (level === "paragraph" || level === "subparagraph") &&
      spec.nodes.some((n) => n.label.includes("{NUM}")),
  );
  if (needsDeepNum && explicitSecnumdepth === undefined) {
    latexLines.push("\\setcounter{secnumdepth}{5}");
  }

  const allowParagraphNum =
    needsDeepNum || (explicitSecnumdepth !== undefined && explicitSecnumdepth >= 4);
  const allowSubparagraphNum =
    needsDeepNum || (explicitSecnumdepth !== undefined && explicitSecnumdepth >= 5);

  for (const { level, spec } of activeEntries) {
    const { texBody, dependencies } = transpileTikzToLatex(spec);
    for (const p of dependencies.packages) packages.add(p);
    for (const l of dependencies.tikzLibraries) libs.add(l);

    const bodyWithArgs = texBody
      .trim()
      .replace(/\\\{NUM\\\}/g, "#1")
      .replace(/\\\{TITRE\\\}/g, "#2");

    const estWidth = estimateTikzWidthCm(spec);
    const wrappedTikz =
      estWidth > 14.5
        ? `\\resizebox{\\linewidth}{!}{%\n${bodyWithArgs}%\n}`
        : bodyWithArgs;

    const macroName = `\\wathiqaTikzHeading${HEADING_MACRO_SUFFIX[level]}`;
    const numExpr =
      level === "part"
        ? "\\thepart"
        : level === "chapter"
          ? "\\thechapter"
          : level === "section"
            ? "\\thesection"
            : level === "subsection"
              ? "\\thesubsection"
              : level === "subsubsection"
                ? "\\thesubsubsection"
                : level === "paragraph"
                  ? allowParagraphNum
                    ? "\\theparagraph"
                    : ""
                  : allowSubparagraphNum
                    ? "\\thesubparagraph"
                    : "";

    latexLines.push(`\\newcommand{${macroName}}[2]{%`);
    latexLines.push(`\\noindent ${wrappedTikz}%`);
    latexLines.push("}");
    latexLines.push(
      `\\titleformat{\\${level}}[block]{\\normalfont}{}{0pt}{${macroName}{${numExpr}}}`,
    );
    latexLines.push(
      `\\titleformat{name=\\${level},numberless}[block]{\\normalfont}{}{0pt}{${macroName}{}}`,
    );
    if (level === "paragraph" || level === "subparagraph") {
      const beforeEx = level === "paragraph" ? "1.5ex" : "1.2ex";
      const afterEx = level === "paragraph" ? "0.8ex" : "0.6ex";
      latexLines.push(`\\titlespacing*{\\${level}}{0pt}{${beforeEx}}{${afterEx}}`);
    }
  }

  return {
    latexLines,
    packages: Array.from(packages),
    tikzLibraries: Array.from(libs),
  };
}

function buildTikzBadgeMacro(
  macroName: string,
  colorPrefix: string,
  badge: TikzNumberBadgeSpec,
  libs: Set<string>,
): string[] {
  const fillHex = cleanHex(badge.fillColor, "#1E3A8A").replace(/^#/, "");
  const strokeHex = cleanHex(badge.strokeColor, "#1E3A8A").replace(/^#/, "");
  const textHex = cleanHex(badge.textColor, "#FFFFFF").replace(/^#/, "");

  const opts: string[] = [
    `draw=${colorPrefix}Stroke`,
    `fill=${colorPrefix}Fill`,
    `text=${colorPrefix}Text`,
    "font=\\sffamily\\bfseries\\scriptsize",
    "inner sep=2.2pt",
    "minimum size=1.45em",
    "align=center",
  ];
  if (badge.shape === "circle") {
    opts.push("circle");
  } else if (badge.shape === "square") {
    opts.push("rectangle", "rounded corners=0pt");
  } else if (badge.shape === "diamond") {
    libs.add("shapes.geometric");
    opts.push("diamond", "inner sep=1.5pt");
  } else if (badge.shape === "pill") {
    opts.push("rounded corners=6pt", "inner xsep=5pt");
  } else {
    opts.push("rounded corners=3pt");
  }
  if (badge.dropShadow) {
    libs.add("shadows");
    opts.push("drop shadow={opacity=0.22}");
  }

  return [
    `\\definecolor{${colorPrefix}Fill}{HTML}{${fillHex}}`,
    `\\definecolor{${colorPrefix}Stroke}{HTML}{${strokeHex}}`,
    `\\definecolor{${colorPrefix}Text}{HTML}{${textHex}}`,
    `\\DeclareRobustCommand{${macroName}}[1]{%`,
    `  \\tikz[baseline=(char.base)]{\\node[${opts.join(", ")}] (char) {#1};}%`,
    "}",
  ];
}

function buildTikzBulletMacro(
  macroName: string,
  colorPrefix: string,
  badge: TikzNumberBadgeSpec,
  libs: Set<string>,
): string[] {
  const fillHex = cleanHex(badge.fillColor, "#0F766E").replace(/^#/, "");
  const strokeHex = cleanHex(badge.strokeColor, "#0F766E").replace(/^#/, "");

  const opts: string[] = [
    `draw=${colorPrefix}Stroke`,
    `fill=${colorPrefix}Fill`,
    "inner sep=0pt",
  ];
  if (badge.shape === "circle") {
    opts.push("circle", "minimum size=5.5pt");
  } else if (badge.shape === "square") {
    opts.push("rectangle", "rounded corners=0pt", "minimum size=5.5pt");
  } else if (badge.shape === "diamond") {
    libs.add("shapes.geometric");
    opts.push("diamond", "minimum size=6.5pt");
  } else if (badge.shape === "pill") {
    opts.push("rectangle", "rounded corners=2.4pt", "minimum width=9pt", "minimum height=4.6pt");
  } else {
    opts.push("rectangle", "rounded corners=1.4pt", "minimum size=5.8pt");
  }
  if (badge.dropShadow) {
    libs.add("shadows");
    opts.push("drop shadow={opacity=0.22}");
  }

  return [
    `\\definecolor{${colorPrefix}Fill}{HTML}{${fillHex}}`,
    `\\definecolor{${colorPrefix}Stroke}{HTML}{${strokeHex}}`,
    `\\DeclareRobustCommand{${macroName}}{%`,
    `  \\tikz[baseline=-0.55ex]{\\node[${opts.join(", ")}] {};}%`,
    "}",
  ];
}

function buildTikzDescriptionTagMacro(
  macroName: string,
  colorPrefix: string,
  badge: TikzNumberBadgeSpec,
  libs: Set<string>,
): string[] {
  const fillHex = cleanHex(badge.fillColor, "#1E3A8A").replace(/^#/, "");
  const strokeHex = cleanHex(badge.strokeColor, "#1E3A8A").replace(/^#/, "");
  const textHex = cleanHex(badge.textColor, "#FFFFFF").replace(/^#/, "");

  const opts: string[] = [
    `draw=${colorPrefix}Stroke`,
    `fill=${colorPrefix}Fill`,
    `text=${colorPrefix}Text`,
    "font=\\sffamily\\bfseries\\footnotesize",
    "inner xsep=5pt",
    "inner ysep=1.8pt",
  ];
  if (badge.shape === "circle" || badge.shape === "pill") {
    opts.push("rectangle", "rounded corners=7pt", "inner xsep=6.5pt");
  } else if (badge.shape === "square") {
    opts.push("rectangle", "rounded corners=0pt");
  } else if (badge.shape === "diamond") {
    libs.add("shapes.misc");
    opts.push("chamfered rectangle", "chamfered rectangle xsep=3pt");
  } else {
    opts.push("rectangle", "rounded corners=3pt");
  }
  if (badge.dropShadow) {
    libs.add("shadows");
    opts.push("drop shadow={opacity=0.2}");
  }

  return [
    `\\definecolor{${colorPrefix}Fill}{HTML}{${fillHex}}`,
    `\\definecolor{${colorPrefix}Stroke}{HTML}{${strokeHex}}`,
    `\\definecolor{${colorPrefix}Text}{HTML}{${textHex}}`,
    `\\DeclareRobustCommand{${macroName}}[1]{%`,
    `  \\tikz[baseline=(char.base)]{\\node[${opts.join(", ")}] (char) {#1};}%`,
    "}",
  ];
}

/**
 * Compiles custom TikZ numbering decorations (ordered/bulleted/description lists
 * via `enumitem`, page numbers via `fancyhdr`, and auto-numbered exercise badges)
 * into conflict-free LaTeX macros for `wathiqa-theme.tex`.
 */
export function transpileTikzNumberingLatex(
  numbering: TikzNumberingDecorationConfig | undefined,
): { latexLines: string[]; packages: string[]; tikzLibraries: string[] } {
  if (!numbering) {
    return { latexLines: [], packages: [], tikzLibraries: [] };
  }
  const hasEnum = Boolean(numbering.enumerateBadge?.enabled);
  const hasItemize = Boolean(numbering.itemizeBadge?.enabled);
  const hasDesc = Boolean(numbering.descriptionBadge?.enabled);
  const hasPage = Boolean(numbering.pageNumberBadge?.enabled);
  const hasExo = Boolean(numbering.exerciseBadge?.enabled);
  if (!hasEnum && !hasItemize && !hasDesc && !hasPage && !hasExo) {
    return { latexLines: [], packages: [], tikzLibraries: [] };
  }

  const packages = new Set<string>(["tikz", "xcolor"]);
  const libs = new Set<string>();
  const latexLines: string[] = [
    "% --- Décoration TikZ des numérotations (Wathiqa T3.5) ---",
  ];

  if (hasEnum && numbering.enumerateBadge) {
    packages.add("enumitem");
    latexLines.push(
      ...buildTikzBadgeMacro(
        "\\wathiqaTikzEnumBadge",
        "WathiqaEnumNum",
        numbering.enumerateBadge,
        libs,
      ),
    );
    latexLines.push(
      "\\setlist[enumerate,1]{label=\\wathiqaTikzEnumBadge{\\arabic*}, ref=\\arabic*, leftmargin=*, itemsep=0.35em}",
    );
  }

  if (hasItemize && numbering.itemizeBadge) {
    packages.add("enumitem");
    latexLines.push(
      ...buildTikzBulletMacro(
        "\\wathiqaTikzItemBullet",
        "WathiqaItemBullet",
        numbering.itemizeBadge,
        libs,
      ),
    );
    latexLines.push(
      "\\setlist[itemize,1]{label=\\wathiqaTikzItemBullet, leftmargin=*, itemsep=0.3em}",
    );
  }

  if (hasDesc && numbering.descriptionBadge) {
    packages.add("enumitem");
    latexLines.push(
      ...buildTikzDescriptionTagMacro(
        "\\wathiqaTikzDescBadge",
        "WathiqaDescTag",
        numbering.descriptionBadge,
        libs,
      ),
    );
    latexLines.push(
      "\\setlist[description]{format=\\normalfont\\wathiqaTikzDescBadge, leftmargin=1.6em, labelsep=0.6em, itemsep=0.35em}",
    );
  }

  if (hasPage && numbering.pageNumberBadge) {
    packages.add("fancyhdr");
    latexLines.push(
      ...buildTikzBadgeMacro(
        "\\wathiqaTikzPageBadge",
        "WathiqaPageNum",
        numbering.pageNumberBadge,
        libs,
      ),
    );
    latexLines.push("\\pagestyle{fancy}");
    latexLines.push("\\fancyfoot[C]{\\wathiqaTikzPageBadge{\\thepage}}");
  }

  if (hasExo && numbering.exerciseBadge) {
    latexLines.push(
      ...buildTikzBadgeMacro(
        "\\wathiqaTikzExoBadge",
        "WathiqaExoNum",
        numbering.exerciseBadge,
        libs,
      ),
    );
    latexLines.push("\\newcounter{wathiqaexo}");
    latexLines.push(
      "\\newcommand{\\wathiqaExercice}[1]{\\par\\medskip\\noindent\\refstepcounter{wathiqaexo}\\wathiqaTikzExoBadge{Ex.~\\arabic{wathiqaexo}}\\hspace{0.6em}\\textbf{#1}\\par\\smallskip}",
    );
  }

  return {
    latexLines,
    packages: Array.from(packages),
    tikzLibraries: Array.from(libs),
  };
}
