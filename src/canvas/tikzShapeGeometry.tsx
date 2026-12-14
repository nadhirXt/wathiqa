import React from "react";
import type { TikzNodeFontSize, TikzNodeSpec } from "../../packages/transpilers/index.ts";

export function nodeFontSizePx(sz?: TikzNodeFontSize): number {
  switch (sz) {
    case "tiny":
      return 8.5;
    case "scriptsize":
      return 9.5;
    case "footnotesize":
      return 10.5;
    case "small":
      return 11.5;
    case "normalsize":
      return 13;
    case "large":
      return 15;
    case "Large":
      return 17.5;
    case "LARGE":
      return 20;
    case "huge":
      return 24;
    default:
      return 12.5;
  }
}

export function nodeFontFamilyCss(
  family: TikzNodeSpec["fontFamily"],
  fallback?: string,
  customFontName?: string,
): string {
  const cleanCustom = (customFontName ?? "").replace(/["\\;{}\r\n]/g, "").trim();
  if (cleanCustom) {
    return `"${cleanCustom}", ${fallback || "Georgia, serif"}`;
  }
  if (family === "sans") return "Inter, system-ui, -apple-system, sans-serif";
  if (family === "mono") return "'JetBrains Mono', ui-monospace, Menlo, monospace";
  if (family === "serif") return "'Source Serif 4', Georgia, serif";
  return fallback || "Georgia, serif";
}

function regularPolygonPoints(cx: number, cy: number, rx: number, ry: number, sides: number): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (Math.PI * 2 * i) / sides - Math.PI / 2;
    pts.push(`${(cx + rx * Math.cos(angle)).toFixed(1)},${(cy + ry * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function starPolygonPoints(cx: number, cy: number, rx: number, ry: number, points = 5): string {
  const pts: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const scale = i % 2 === 0 ? 1 : 0.44;
    pts.push(
      `${(cx + rx * scale * Math.cos(angle)).toFixed(1)},${(cy + ry * scale * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return pts.join(" ");
}

export function renderTikzGradientDef(
  gradId: string,
  fill1: string,
  fill2: string,
  mode: "vertical" | "horizontal" | "radial",
): React.ReactElement {
  if (mode === "radial") {
    return (
      <radialGradient key={gradId} id={gradId} cx="50%" cy="50%" r="60%">
        <stop offset="0%" stopColor={fill1} />
        <stop offset="100%" stopColor={fill2} />
      </radialGradient>
    );
  }
  if (mode === "horizontal") {
    return (
      <linearGradient key={gradId} id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor={fill1} />
        <stop offset="100%" stopColor={fill2} />
      </linearGradient>
    );
  }
  return (
    <linearGradient key={gradId} id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor={fill1} />
      <stop offset="100%" stopColor={fill2} />
    </linearGradient>
  );
}

export function renderTikzNodeShapeSvg(params: {
  node: TikzNodeSpec;
  cx: number;
  cy: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  pxPerCm: number;
}): React.ReactElement | null {
  const { node, cx, cy, w, h, fill, stroke, strokeWidth, dash, pxPerCm } = params;
  const x = cx - w / 2;
  const y = cy - h / 2;

  if (node.shape === "text") return null;

  const rxPx =
    typeof node.cornerRadiusMm === "number"
      ? Math.max(0, (node.cornerRadiusMm / 10) * pxPerCm)
      : node.shape === "rounded"
        ? 8
        : 1;

  const renderPrimary = (sw: number, st: string, fl: string): React.ReactElement => {
    switch (node.shape) {
      case "circle":
        return (
          <circle
            cx={cx}
            cy={cy}
            r={Math.max(w, h) / 2}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      case "ellipse":
        return (
          <ellipse
            cx={cx}
            cy={cy}
            rx={w / 2}
            ry={h / 2}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      case "diamond":
        return (
          <polygon
            points={`${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      case "hexagon":
        return (
          <polygon
            points={regularPolygonPoints(cx, cy, w / 2, h / 2, 6)}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      case "star":
        return (
          <polygon
            points={starPolygonPoints(cx, cy, w / 2, h / 2, 5)}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      case "ribbon": {
        const tip = Math.min(w * 0.22, h * 0.55);
        return (
          <polygon
            points={`${x},${y} ${x + w - tip},${y} ${x + w},${cy} ${x + w - tip},${y + h} ${x},${y + h}`}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      }
      case "chamfered": {
        const cut = Math.min(10, w * 0.16, h * 0.28);
        return (
          <polygon
            points={`${x + cut},${y} ${x + w - cut},${y} ${x + w},${y + cut} ${x + w},${y + h - cut} ${x + w - cut},${y + h} ${x + cut},${y + h} ${x},${y + h - cut} ${x},${y + cut}`}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      }
      case "banner": {
        const slant = Math.min(18, w * 0.14);
        return (
          <polygon
            points={`${x + slant},${y} ${x + w},${y} ${x + w - slant},${y + h} ${x},${y + h}`}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
      }
      case "cylinder":
        return (
          <>
            <path
              d={`M ${x} ${y + 9} A ${w / 2} 9 0 0 1 ${x + w} ${y + 9} L ${x + w} ${y + h - 9} A ${w / 2} 9 0 0 1 ${x} ${y + h - 9} Z`}
              fill={fl}
              stroke={st}
              strokeWidth={sw}
            />
            <ellipse
              cx={cx}
              cy={y + 9}
              rx={w / 2}
              ry={9}
              fill={fl}
              stroke={st}
              strokeWidth={sw}
            />
          </>
        );
      case "cloud":
        return (
          <path
            d={`M ${x + w * 0.25} ${y + h * 0.78} C ${x} ${y + h * 0.78}, ${x} ${y + h * 0.32}, ${x + w * 0.24} ${y + h * 0.3} C ${x + w * 0.3} ${y + h * 0.05}, ${x + w * 0.7} ${y + h * 0.05}, ${x + w * 0.76} ${y + h * 0.3} C ${x + w} ${y + h * 0.32}, ${x + w} ${y + h * 0.78}, ${x + w * 0.75} ${y + h * 0.78} Z`}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
          />
        );
      case "line":
        return (
          <rect
            x={x}
            y={cy - Math.max(2, h / 2)}
            width={w}
            height={Math.max(4, h)}
            rx={2}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
          />
        );
      default:
        return (
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={rxPx}
            fill={fl}
            stroke={st}
            strokeWidth={sw}
            strokeDasharray={dash}
          />
        );
    }
  };

  if (node.doubleBorder) {
    return (
      <>
        {renderPrimary(strokeWidth + 3.2, stroke, fill)}
        {renderPrimary(1.2, "#FFFFFF", "none")}
      </>
    );
  }
  return renderPrimary(strokeWidth, stroke, fill);
}
