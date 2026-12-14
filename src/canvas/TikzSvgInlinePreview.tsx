import React, { useEffect, useMemo, useRef } from "react";
import {
  normalizeHexColor,
  type ThemePaletteConfig,
  type TikzAnchor,
  type TikzEdgeSpec,
  type TikzNodeSpec,
  type WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import { safeRenderMathIntoElement } from "../editor/visual/safeKatex.ts";
import {
  nodeFontFamilyCss,
  nodeFontSizePx,
  renderTikzGradientDef,
  renderTikzNodeShapeSvg,
} from "./tikzShapeGeometry.tsx";

export interface TikzSvgInlinePreviewProps {
  spec: WathiqaFigureSpec;
  themePalette?: ThemePaletteConfig;
  themeFontFamily?: string;
  fitToLineWidth?: boolean;
}

const PX_PER_CM = 42;

function resolveColor(
  raw: string | undefined,
  fallback: string,
  palette?: ThemePaletteConfig,
): string {
  if (!raw || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  if (palette) {
    if (trimmed === "WathiqaPrimary") return `#${normalizeHexColor(palette.primary, "1E3A5F")}`;
    if (trimmed === "WathiqaAccent") return `#${normalizeHexColor(palette.accent, "0F766E")}`;
    if (trimmed === "WathiqaText") return `#${normalizeHexColor(palette.text, "0F172A")}`;
    if (trimmed === "WathiqaMuted") return `#${normalizeHexColor(palette.muted, "64748B")}`;
    if (trimmed === "WathiqaSurface") return `#${normalizeHexColor(palette.surface, "F8FAFC")}`;
    if (trimmed === "WathiqaBorder") return `#${normalizeHexColor(palette.border, "CBD5E1")}`;
  }
  if (/^#?[0-9a-fA-F]{3,6}$/.test(trimmed)) {
    return `#${normalizeHexColor(trimmed, "1E3A5F")}`;
  }
  return trimmed;
}

function nodeBox(node: TikzNodeSpec): { cx: number; cy: number; w: number; h: number } {
  const cx = node.xCm * PX_PER_CM;
  const cy = -node.yCm * PX_PER_CM;
  const defaultW = node.shape === "circle" ? 1.2 : node.shape === "diamond" ? 2.2 : 2.5;
  const defaultH = node.shape === "circle" ? 1.2 : node.shape === "diamond" ? 1.4 : 0.95;
  const w = Math.max(12, (node.widthCm ?? defaultW) * PX_PER_CM);
  const h = Math.max(12, (node.heightCm ?? defaultH) * PX_PER_CM);
  return { cx, cy, w, h };
}

function anchorPoint(node: TikzNodeSpec, anchor: TikzAnchor | undefined): { x: number; y: number } {
  const { cx, cy, w, h } = nodeBox(node);
  const hw = w / 2;
  const hh = h / 2;
  switch (anchor) {
    case "north":
      return { x: cx, y: cy - hh };
    case "south":
      return { x: cx, y: cy + hh };
    case "east":
      return { x: cx + hw, y: cy };
    case "west":
      return { x: cx - hw, y: cy };
    case "north east":
      return { x: cx + hw, y: cy - hh };
    case "north west":
      return { x: cx - hw, y: cy - hh };
    case "south east":
      return { x: cx + hw, y: cy + hh };
    case "south west":
      return { x: cx - hw, y: cy + hh };
    default:
      return { x: cx, y: cy };
  }
}

function edgePath(
  edge: TikzEdgeSpec,
  fromNode: TikzNodeSpec,
  toNode: TikzNodeSpec,
): { d: string; midX: number; midY: number } {
  const p1 = anchorPoint(fromNode, edge.fromAnchor);
  const p2 = anchorPoint(toNode, edge.toAnchor);

  if (edge.routing === "hv") {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p1.y} L ${p2.x} ${p2.y}`,
      midX: (p1.x + p2.x) / 2,
      midY: p1.y,
    };
  }
  if (edge.routing === "vh") {
    return {
      d: `M ${p1.x} ${p1.y} L ${p1.x} ${p2.y} L ${p2.x} ${p2.y}`,
      midX: p1.x,
      midY: (p1.y + p2.y) / 2,
    };
  }
  if (edge.routing === "bend-left" || edge.routing === "bend-right") {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const bendFactor = ((edge.bendDeg ?? 22) / 90) * 0.45 * dist;
    const sign = edge.routing === "bend-left" ? -1 : 1;
    const nx = (-dy / dist) * bendFactor * sign;
    const ny = (dx / dist) * bendFactor * sign;
    const cx = (p1.x + p2.x) / 2 + nx;
    const cy = (p1.y + p2.y) / 2 + ny;
    return {
      d: `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`,
      midX: (p1.x + 2 * cx + p2.x) / 4,
      midY: (p1.y + 2 * cy + p2.y) / 4,
    };
  }
  return {
    d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
    midX: (p1.x + p2.x) / 2,
    midY: (p1.y + p2.y) / 2,
  };
}

const InlineRichLabel: React.FC<{
  text: string;
  color: string;
  fontFamily?: string;
}> = ({ text, color, fontFamily }) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = "";
    const lines = text.split("\n");
    lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) el.appendChild(document.createElement("br"));
      const parts = line.split(/(\$[^$]+\$)/g);
      for (const part of parts) {
        if (!part) continue;
        if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
          const span = document.createElement("span");
          safeRenderMathIntoElement(span, part.slice(1, -1), false);
          el.appendChild(span);
        } else {
          el.appendChild(document.createTextNode(part));
        }
      }
    });
  }, [text]);

  return (
    <div
      ref={ref}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        color,
        fontFamily: fontFamily || "Georgia, serif",
        fontSize: "12px",
        lineHeight: 1.25,
        fontWeight: 600,
        padding: "2px 6px",
        boxSizing: "border-box",
        pointerEvents: "none",
        userSelect: "none",
        overflow: "hidden",
      }}
    />
  );
};

export const TikzSvgInlinePreview: React.FC<TikzSvgInlinePreviewProps> = ({
  spec,
  themePalette,
  themeFontFamily,
  fitToLineWidth = false,
}) => {
  const nodeMap = useMemo(() => {
    const m = new Map<string, TikzNodeSpec>();
    for (const n of spec.nodes) m.set(n.id, n);
    return m;
  }, [spec.nodes]);

  const bounds = useMemo(() => {
    if (spec.nodes.length === 0) {
      return { minX: 0, minY: 0, width: 120, height: 48 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of spec.nodes) {
      const b = nodeBox(n);
      minX = Math.min(minX, b.cx - b.w / 2);
      maxX = Math.max(maxX, b.cx + b.w / 2);
      minY = Math.min(minY, b.cy - b.h / 2);
      maxY = Math.max(maxY, b.cy + b.h / 2);
    }
    const pad = 16;
    return {
      minX: minX - pad,
      minY: minY - pad,
      width: Math.max(40, maxX - minX + pad * 2),
      height: Math.max(30, maxY - minY + pad * 2),
    };
  }, [spec.nodes]);

  const uid = useMemo(() => `wq-tikz-${Math.random().toString(36).slice(2, 8)}`, []);
  const primaryColor = resolveColor("WathiqaPrimary", "#1E3A5F", themePalette);
  const textColorDefault = resolveColor("WathiqaText", "#0F172A", themePalette);

  const scaledW = Math.round(bounds.width * (spec.scale || 1));
  const scaledH = Math.round(bounds.height * (spec.scale || 1));

  return (
    <svg
      viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
      width={fitToLineWidth ? "100%" : scaledW}
      height={fitToLineWidth ? undefined : scaledH}
      style={{
        display: "block",
        maxWidth: "100%",
        height: "auto",
        overflow: "visible",
      }}
    >
      <defs>
        <marker
          id={`${uid}-arrow`}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 1 L 8 4 L 0 7 L 2 4 z" fill={primaryColor} />
        </marker>
        <marker
          id={`${uid}-arrow-start`}
          markerWidth="8"
          markerHeight="8"
          refX="1"
          refY="4"
          orient="auto"
        >
          <path d="M 8 1 L 0 4 L 8 7 L 6 4 z" fill={primaryColor} />
        </marker>
        <filter id={`${uid}-shadow`} x="-15%" y="-15%" width="135%" height="135%">
          <feDropShadow dx="1.5" dy="2" stdDeviation="2" floodColor="#0F172A" floodOpacity="0.2" />
        </filter>
        {spec.nodes.map((n) => {
          if (!n.fillColor || !n.fillColor2 || !n.gradientAngle) return null;
          const c1 = resolveColor(n.fillColor, "#FFFFFF", themePalette);
          const c2 = resolveColor(n.fillColor2, "#EFF6FF", themePalette);
          return renderTikzGradientDef(`${uid}-grad-${n.id}`, c1, c2, n.gradientAngle);
        })}
      </defs>

      {/* Group boxes */}
      {(spec.groups ?? []).map((grp) => {
        const members = grp.nodeIds
          .map((id) => nodeMap.get(id))
          .filter((n): n is TikzNodeSpec => Boolean(n));
        if (members.length === 0) return null;
        let gx1 = Infinity;
        let gy1 = Infinity;
        let gx2 = -Infinity;
        let gy2 = -Infinity;
        for (const m of members) {
          const b = nodeBox(m);
          gx1 = Math.min(gx1, b.cx - b.w / 2);
          gy1 = Math.min(gy1, b.cy - b.h / 2);
          gx2 = Math.max(gx2, b.cx + b.w / 2);
          gy2 = Math.max(gy2, b.cy + b.h / 2);
        }
        const pad = Math.max(10, ((grp.paddingMm ?? 5) / 10) * PX_PER_CM);
        const fill = resolveColor(grp.fillColor, "#F1F5F9", themePalette);
        const stroke = resolveColor(grp.strokeColor, "#64748B", themePalette);
        return (
          <g key={grp.id}>
            <rect
              x={gx1 - pad}
              y={gy1 - pad}
              width={gx2 - gx1 + pad * 2}
              height={gy2 - gy1 + pad * 2}
              rx={7}
              fill={fill}
              fillOpacity={0.55}
              stroke={stroke}
              strokeWidth={1.2}
              strokeDasharray={
                grp.strokeStyle === "dashed"
                  ? "6 4"
                  : grp.strokeStyle === "dotted"
                    ? "2 3"
                    : undefined
              }
            />
            {grp.label && (
              <text
                x={gx1 - pad + 8}
                y={gy1 - pad - 5}
                fontSize={10.5}
                fontWeight={600}
                fill={stroke}
              >
                {grp.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Edges */}
      {spec.edges.map((edge) => {
        const fromNode = nodeMap.get(edge.from);
        const toNode = nodeMap.get(edge.to);
        if (!fromNode || !toNode) return null;
        const { d, midX, midY } = edgePath(edge, fromNode, toNode);
        const stroke = resolveColor(edge.strokeColor, primaryColor, themePalette);
        const dash =
          edge.strokeStyle === "dashed"
            ? "6 4"
            : edge.strokeStyle === "dotted"
              ? "2 3"
              : undefined;
        return (
          <g key={edge.id}>
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={edge.strokeWidthPt ?? 1.4}
              strokeDasharray={dash}
              markerEnd={edge.arrow !== "none" ? `url(#${uid}-arrow)` : undefined}
              markerStart={edge.arrow === "both" ? `url(#${uid}-arrow-start)` : undefined}
            />
            {edge.label && (
              <foreignObject x={midX - 55} y={midY - 22} width={110} height={24}>
                <InlineRichLabel
                  text={edge.label}
                  color={stroke}
                  fontFamily={themeFontFamily}
                />
              </foreignObject>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {spec.nodes.map((node) => {
        const { cx, cy, w, h } = nodeBox(node);
        const x = cx - w / 2;
        const y = cy - h / 2;
        const fill = resolveColor(node.fillColor, "#FFFFFF", themePalette);
        const stroke = resolveColor(node.strokeColor, primaryColor, themePalette);
        const textColor = resolveColor(node.textColor, textColorDefault, themePalette);
        const sw = node.strokeWidthPt ?? 1.2;
        const dash =
          node.strokeStyle === "dashed"
            ? "6 4"
            : node.strokeStyle === "dotted"
              ? "2 3"
              : undefined;
        const filterAttr = node.dropShadow ? `url(#${uid}-shadow)` : undefined;
        const hasGradient = Boolean(node.fillColor && node.fillColor2 && node.gradientAngle);
        const effectiveFill = hasGradient ? `url(#${uid}-grad-${node.id})` : fill;
        const nodeOpacity = typeof node.opacity === "number" ? Math.max(0.1, Math.min(1, node.opacity)) : 1;
        const rotateTransform =
          typeof node.rotateDeg === "number" && Math.abs(node.rotateDeg) > 0.5
            ? `rotate(${-node.rotateDeg} ${cx} ${cy})`
            : undefined;
        const labelText = node.uppercase ? node.label.toUpperCase() : node.label;

        return (
          <g key={node.id} opacity={nodeOpacity} transform={rotateTransform} filter={filterAttr}>
            {renderTikzNodeShapeSvg({
              node,
              cx,
              cy,
              w,
              h,
              fill: effectiveFill,
              stroke,
              strokeWidth: sw,
              dash,
              pxPerCm: PX_PER_CM,
            })}

            {labelText && (
              <foreignObject x={x + 2} y={y + 2} width={Math.max(8, w - 4)} height={Math.max(8, h - 4)}>
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    fontSize: `${nodeFontSizePx(node.fontSize)}px`,
                    fontWeight: node.fontBold ? 700 : 500,
                    fontStyle: node.fontItalic ? "italic" : "normal",
                    textAlign: node.textAlign ?? "center",
                  }}
                >
                  <InlineRichLabel
                    text={labelText}
                    color={textColor}
                    fontFamily={nodeFontFamilyCss(node.fontFamily, themeFontFamily, node.customFontName)}
                  />
                </div>
              </foreignObject>
            )}
          </g>
        );
      })}
    </svg>
  );
};
