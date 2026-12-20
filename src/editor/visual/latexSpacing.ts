/**
 * Utilitaires purs pour les espacements verticaux et horizontaux LaTeX
 * (`\vspace`, `\vspace*`, `\smallskip`, `\medskip`, `\bigskip`, `\vfill`,
 *  `\hspace`, `\hspace*`, `\quad`, `\qquad`, `\hfill`, `\enspace`, `\,`, `\;`).
 */

export type SpacingUnit = "cm" | "mm" | "pt" | "em" | "ex" | "in";

export type VerticalSpacingKind =
  | "vspace"
  | "smallskip"
  | "medskip"
  | "bigskip"
  | "vfill";

export interface VerticalSpacingSpec {
  kind: VerticalSpacingKind;
  amount?: number;
  unit?: SpacingUnit;
  starred?: boolean;
}

export type HorizontalSpacingKind =
  | "hspace"
  | "quad"
  | "qquad"
  | "hfill"
  | "enspace"
  | "thinspace";

export interface HorizontalSpacingSpec {
  kind: HorizontalSpacingKind;
  amount?: number;
  unit?: SpacingUnit;
  starred?: boolean;
}

const VALID_UNITS = new Set<SpacingUnit>(["cm", "mm", "pt", "em", "ex", "in"]);

const UNIT_TO_PX: Record<SpacingUnit, number> = {
  cm: 37.8,
  mm: 3.78,
  pt: 1.333,
  em: 15.5,
  ex: 7.5,
  in: 96,
};

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function normalizeAmount(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/\.?0+$/, "");
}

function parseLengthArg(rawLen: string): { amount: number; unit: SpacingUnit } | null {
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(cm|mm|pt|em|ex|in)$/i.exec(rawLen.trim());
  if (!m) return null;
  const amount = Number.parseFloat(m[1]!.replace(",", "."));
  const unit = m[2]!.toLowerCase() as SpacingUnit;
  if (!Number.isFinite(amount) || !VALID_UNITS.has(unit)) return null;
  return { amount, unit };
}

export function lengthToPx(amount: number, unit: SpacingUnit): number {
  const factor = UNIT_TO_PX[unit] ?? UNIT_TO_PX.cm;
  return Math.max(0, Math.abs(amount) * factor);
}

export function parseVerticalSpacingLatex(raw: string): VerticalSpacingSpec | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const vspaceMatch = /^\\vspace(\*)?\s*\{([^}]+)\}$/.exec(trimmed);
  if (vspaceMatch) {
    const parsed = parseLengthArg(vspaceMatch[2]!);
    if (!parsed) return null;
    return {
      kind: "vspace",
      amount: parsed.amount,
      unit: parsed.unit,
      starred: Boolean(vspaceMatch[1]),
    };
  }

  if (trimmed === "\\smallskip") return { kind: "smallskip" };
  if (trimmed === "\\medskip") return { kind: "medskip" };
  if (trimmed === "\\bigskip") return { kind: "bigskip" };
  if (trimmed === "\\vfill") return { kind: "vfill" };

  return null;
}

export function isVerticalSpacingDirective(raw: string): boolean {
  return parseVerticalSpacingLatex(raw) !== null;
}

export function formatVerticalSpacingLatex(spec: VerticalSpacingSpec): string {
  switch (spec.kind) {
    case "smallskip":
      return "\\smallskip";
    case "medskip":
      return "\\medskip";
    case "bigskip":
      return "\\bigskip";
    case "vfill":
      return "\\vfill";
    case "vspace": {
      const amount = Number.isFinite(spec.amount) ? spec.amount! : 1;
      const unit: SpacingUnit = spec.unit && VALID_UNITS.has(spec.unit) ? spec.unit : "cm";
      const star = spec.starred ? "*" : "";
      return `\\vspace${star}{${normalizeAmount(amount)}${unit}}`;
    }
  }
}

export function verticalSpacingToPreviewPx(spec: VerticalSpacingSpec): number {
  switch (spec.kind) {
    case "smallskip":
      return 24;
    case "medskip":
      return 32;
    case "bigskip":
      return 42;
    case "vfill":
      return 64;
    case "vspace": {
      const px = lengthToPx(spec.amount ?? 1, spec.unit ?? "cm");
      return Math.round(clampNumber(px, 24, 220));
    }
  }
}

export function formatVerticalSpacingLabel(spec: VerticalSpacingSpec): string {
  switch (spec.kind) {
    case "smallskip":
      return "smallskip (~3 pt)";
    case "medskip":
      return "medskip (~6 pt)";
    case "bigskip":
      return "bigskip (~12 pt)";
    case "vfill":
      return "\\vfill";
    case "vspace": {
      const amount = normalizeAmount(spec.amount ?? 1);
      const unit = spec.unit ?? "cm";
      const star = spec.starred ? "*" : "";
      return `${amount} ${unit}${star ? " *" : ""}`;
    }
  }
}

export function parseHorizontalSpacingLatex(raw: string): HorizontalSpacingSpec | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hspaceMatch = /^\\hspace(\*)?\s*\{([^}]+)\}$/.exec(trimmed);
  if (hspaceMatch) {
    const parsed = parseLengthArg(hspaceMatch[2]!);
    if (!parsed) return null;
    return {
      kind: "hspace",
      amount: parsed.amount,
      unit: parsed.unit,
      starred: Boolean(hspaceMatch[1]),
    };
  }

  if (trimmed === "\\quad") return { kind: "quad" };
  if (trimmed === "\\qquad") return { kind: "qquad" };
  if (trimmed === "\\hfill") return { kind: "hfill" };
  if (trimmed === "\\enspace") return { kind: "enspace" };
  if (trimmed === "\\," || trimmed === "\\;" || trimmed === "\\:") {
    return { kind: "thinspace" };
  }

  return null;
}

export function isHorizontalSpacingMacro(raw: string): boolean {
  return parseHorizontalSpacingLatex(raw) !== null;
}

export function formatHorizontalSpacingLatex(spec: HorizontalSpacingSpec): string {
  switch (spec.kind) {
    case "quad":
      return "\\quad";
    case "qquad":
      return "\\qquad";
    case "hfill":
      return "\\hfill";
    case "enspace":
      return "\\enspace";
    case "thinspace":
      return "\\,";
    case "hspace": {
      const amount = Number.isFinite(spec.amount) ? spec.amount! : 1;
      const unit: SpacingUnit = spec.unit && VALID_UNITS.has(spec.unit) ? spec.unit : "cm";
      const star = spec.starred ? "*" : "";
      return `\\hspace${star}{${normalizeAmount(amount)}${unit}}`;
    }
  }
}

export function horizontalSpacingToPreviewPx(spec: HorizontalSpacingSpec): number {
  switch (spec.kind) {
    case "thinspace":
      return 18;
    case "enspace":
      return 22;
    case "quad":
      return 28;
    case "qquad":
      return 44;
    case "hfill":
      return 72;
    case "hspace": {
      const px = lengthToPx(spec.amount ?? 1, spec.unit ?? "cm");
      return Math.round(clampNumber(px, 18, 180));
    }
  }
}

export function formatHorizontalSpacingLabel(spec: HorizontalSpacingSpec): string {
  switch (spec.kind) {
    case "thinspace":
      return "\\,";
    case "enspace":
      return "\\enspace";
    case "quad":
      return "\\quad";
    case "qquad":
      return "\\qquad";
    case "hfill":
      return "\\hfill";
    case "hspace": {
      const amount = normalizeAmount(spec.amount ?? 1);
      const unit = spec.unit ?? "cm";
      const star = spec.starred ? "*" : "";
      return `${amount} ${unit}${star ? " *" : ""}`;
    }
  }
}
