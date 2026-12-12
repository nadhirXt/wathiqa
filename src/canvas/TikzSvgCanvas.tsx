import React, { useEffect, useMemo, useRef, useState } from "react";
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
import {
  clampCanvasBoundsCm,
  roundCanvasCm,
  snapPointCm,
} from "./useVectorCanvas.ts";

export interface TikzSvgCanvasProps {
  spec: WathiqaFigureSpec;
  themePalette?: ThemePaletteConfig;
  themeFontFamily?: string;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  zoom: number;
  showGrid: boolean;
  snapToGrid: boolean;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onMoveNode: (id: string, xCm: number, yCm: number) => void;
  onResizeNode?: (id: string, widthCm: number, heightCm: number) => void;
  onRotateNode?: (id: string, rotateDeg: number) => void;
  onConnectEdge: (
    fromId: string,
    fromAnchor: TikzAnchor,
    toId: string,
    toAnchor: TikzAnchor,
  ) => void;
  onDeleteSelection: () => void;
}

const PX_PER_CM = 48;
const CANVAS_WIDTH_PX = 860;
const CANVAS_HEIGHT_PX = 560;
const ORIGIN_X_PX = 180;
const ORIGIN_Y_PX = 340;

function cmToSvg(xCm: number, yCm: number): { x: number; y: number } {
  return {
    x: ORIGIN_X_PX + xCm * PX_PER_CM,
    y: ORIGIN_Y_PX - yCm * PX_PER_CM,
  };
}

function svgToCm(xPx: number, yPx: number): { xCm: number; yCm: number } {
  return {
    xCm: (xPx - ORIGIN_X_PX) / PX_PER_CM,
    yCm: (ORIGIN_Y_PX - yPx) / PX_PER_CM,
  };
}

function round2(v: number): number {
  return roundCanvasCm(v);
}

function resolveVisualColor(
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

function getNodeBoxPx(node: TikzNodeSpec): { cx: number; cy: number; w: number; h: number } {
  const { x: cx, y: cy } = cmToSvg(node.xCm, node.yCm);
  const defaultW = node.shape === "circle" ? 1.2 : node.shape === "diamond" ? 2.2 : 2.5;
  const defaultH = node.shape === "circle" ? 1.2 : node.shape === "diamond" ? 1.4 : 0.95;
  const w = Math.max(36, (node.widthCm ?? defaultW) * PX_PER_CM);
  const h = Math.max(30, (node.heightCm ?? defaultH) * PX_PER_CM);
  return { cx, cy, w, h };
}

function getAnchorPointPx(
  node: TikzNodeSpec,
  anchor: TikzAnchor | undefined,
): { x: number; y: number } {
  const { cx, cy, w, h } = getNodeBoxPx(node);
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

function chooseAutoAnchors(
  fromNode: TikzNodeSpec,
  toNode: TikzNodeSpec,
  fromAnchor?: TikzAnchor,
  toAnchor?: TikzAnchor,
): { p1: { x: number; y: number }; p2: { x: number; y: number } } {
  const fBox = getNodeBoxPx(fromNode);
  const tBox = getNodeBoxPx(toNode);
  const dx = tBox.cx - fBox.cx;
  const dy = tBox.cy - fBox.cy;

  let resolvedFrom = fromAnchor;
  let resolvedTo = toAnchor;
  if (!resolvedFrom || resolvedFrom === "center") {
    resolvedFrom =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? "east"
          : "west"
        : dy >= 0
          ? "south"
          : "north";
  }
  if (!resolvedTo || resolvedTo === "center") {
    resolvedTo =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? "west"
          : "east"
        : dy >= 0
          ? "north"
          : "south";
  }
  return {
    p1: getAnchorPointPx(fromNode, resolvedFrom),
    p2: getAnchorPointPx(toNode, resolvedTo),
  };
}

/** Renders mixed plain text + inline `$...$` KaTeX math safely inside SVG foreignObject. */
const KatexInlineLabel: React.FC<{
  text: string;
  color: string;
  fontSizePx?: number;
  fontFamily?: string;
}> = ({ text, color, fontSizePx = 12, fontFamily }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = "";
    const lines = text.split("\n");
    lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) {
        el.appendChild(document.createElement("br"));
      }
      const parts = line.split(/(\$[^$]+\$)/g);
      for (const part of parts) {
        if (!part) continue;
        if (part.startsWith("$") && part.endsWith("$") && part.length >= 2) {
          const span = document.createElement("span");
          safeRenderMathIntoElement(span, part, false);
          el.appendChild(span);
        } else {
          el.appendChild(document.createTextNode(part));
        }
      }
    });
  }, [text]);

  return (
    <div
      ref={hostRef}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        color,
        fontSize: fontSizePx,
        fontFamily: fontFamily || '"Latin Modern Roman", Georgia, serif',
        lineHeight: 1.2,
        pointerEvents: "none",
        userSelect: "none",
        padding: "2px 4px",
        boxSizing: "border-box",
      }}
    />
  );
};

export const TikzSvgCanvas: React.FC<TikzSvgCanvasProps> = ({
  spec,
  themePalette,
  themeFontFamily,
  selectedNodeId,
  selectedEdgeId,
  zoom,
  showGrid,
  snapToGrid,
  onSelectNode,
  onSelectEdge,
  onMoveNode,
  onResizeNode,
  onRotateNode,
  onConnectEdge,
  onDeleteSelection,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [draggingNode, setDraggingNode] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    origXCm: number;
    origYCm: number;
  } | null>(null);
  const [resizingNode, setResizingNode] = useState<{
    id: string;
    axis: "se" | "e" | "s";
    startClientX: number;
    startClientY: number;
    origWCm: number;
    origHCm: number;
  } | null>(null);
  const [rotatingNode, setRotatingNode] = useState<{
    id: string;
    cx: number;
    cy: number;
  } | null>(null);
  const [connecting, setConnecting] = useState<{
    fromId: string;
    fromAnchor: TikzAnchor;
    x: number;
    y: number;
  } | null>(null);

  const nodesById = useMemo(
    () => new Map(spec.nodes.map((n) => [n.id, n])),
    [spec.nodes],
  );

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left) / zoom,
      y: (clientY - rect.top) / zoom,
    };
  };

  useEffect(() => {
    if (!draggingNode && !resizingNode && !rotatingNode && !connecting) return;

    const onMove = (ev: PointerEvent) => {
      if (draggingNode) {
        const dxCm = (ev.clientX - draggingNode.startClientX) / (PX_PER_CM * zoom);
        const dyCm = -(ev.clientY - draggingNode.startClientY) / (PX_PER_CM * zoom);
        const snapped = snapPointCm(
          draggingNode.origXCm + dxCm,
          draggingNode.origYCm + dyCm,
          spec.gridStepCm,
          snapToGrid && !ev.altKey,
        );
        onMoveNode(draggingNode.id, snapped.xCm, snapped.yCm);
      } else if (resizingNode && onResizeNode) {
        const dxCm = ((ev.clientX - resizingNode.startClientX) / (PX_PER_CM * zoom)) * 2;
        const dyCm = ((ev.clientY - resizingNode.startClientY) / (PX_PER_CM * zoom)) * 2;
        const rawW = resizingNode.axis === "s" ? resizingNode.origWCm : resizingNode.origWCm + dxCm;
        const rawH = resizingNode.axis === "e" ? resizingNode.origHCm : resizingNode.origHCm + dyCm;
        const snappedSize = snapPointCm(
          rawW,
          rawH,
          spec.gridStepCm,
          snapToGrid && !ev.altKey,
        );
        onResizeNode(
          resizingNode.id,
          clampCanvasBoundsCm(snappedSize.xCm, 0.4, 24),
          clampCanvasBoundsCm(snappedSize.yCm, 0.2, 20),
        );
      } else if (rotatingNode && onRotateNode) {
        const pt = clientToSvgPoint(ev.clientX, ev.clientY);
        const rad = Math.atan2(pt.y - rotatingNode.cy, pt.x - rotatingNode.cx);
        // Convert SVG angle (clockwise from +X, handle at top = -90deg) to TikZ CCW degrees
        let deg = -(rad * (180 / Math.PI) + 90);
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        if (!ev.altKey) {
          deg = Math.round(deg / 15) * 15;
        }
        onRotateNode(rotatingNode.id, Math.round(deg));
      } else if (connecting) {
        const pt = clientToSvgPoint(ev.clientX, ev.clientY);
        setConnecting((prev) => (prev ? { ...prev, x: pt.x, y: pt.y } : null));
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (connecting) {
        const pt = clientToSvgPoint(ev.clientX, ev.clientY);
        // Magnetic snap to closest anchor on another node within 24px
        let bestTarget: { nodeId: string; anchor: TikzAnchor; dist: number } | null = null;
        const anchors: TikzAnchor[] = ["north", "south", "east", "west"];
        for (const node of spec.nodes) {
          if (node.id === connecting.fromId) continue;
          for (const anc of anchors) {
            const ap = getAnchorPointPx(node, anc);
            const dist = Math.hypot(pt.x - ap.x, pt.y - ap.y);
            if (dist < 28 && (!bestTarget || dist < bestTarget.dist)) {
              bestTarget = { nodeId: node.id, anchor: anc, dist };
            }
          }
          // Fallback: dropped anywhere inside target node box
          const box = getNodeBoxPx(node);
          if (
            !bestTarget &&
            Math.abs(pt.x - box.cx) <= box.w / 2 &&
            Math.abs(pt.y - box.cy) <= box.h / 2
          ) {
            bestTarget = { nodeId: node.id, anchor: "center", dist: 20 };
          }
        }
        if (bestTarget) {
          onConnectEdge(
            connecting.fromId,
            connecting.fromAnchor,
            bestTarget.nodeId,
            bestTarget.anchor,
          );
        }
      }
      setDraggingNode(null);
      setResizingNode(null);
      setRotatingNode(null);
      setConnecting(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [
    connecting,
    draggingNode,
    resizingNode,
    rotatingNode,
    onConnectEdge,
    onMoveNode,
    onResizeNode,
    onRotateNode,
    snapToGrid,
    spec.gridStepCm,
    spec.nodes,
    zoom,
  ]);

  const strokeDash = (s?: string) =>
    s === "dashed" ? "6 4" : s === "dotted" ? "2 3" : undefined;

  const gridStepPx = Math.max(8, spec.gridStepCm * PX_PER_CM);

  const renderEdgePath = (edge: TikzEdgeSpec) => {
    const fromNode = nodesById.get(edge.from);
    const toNode = nodesById.get(edge.to);
    if (!fromNode || !toNode) return null;

    const { p1, p2 } = chooseAutoAnchors(fromNode, toNode, edge.fromAnchor, edge.toAnchor);
    let d = `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
    let midX = (p1.x + p2.x) / 2;
    let midY = (p1.y + p2.y) / 2;

    if (edge.routing === "hv") {
      d = `M ${p1.x} ${p1.y} L ${p2.x} ${p1.y} L ${p2.x} ${p2.y}`;
      midX = (p1.x + p2.x) / 2;
      midY = p1.y - 10;
    } else if (edge.routing === "vh") {
      d = `M ${p1.x} ${p1.y} L ${p1.x} ${p2.y} L ${p2.x} ${p2.y}`;
      midX = p1.x + 10;
      midY = (p1.y + p2.y) / 2;
    } else if (edge.routing === "bend-left" || edge.routing === "bend-right") {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const sign = edge.routing === "bend-left" ? -1 : 1;
      const bendScale = ((edge.bendDeg ?? 20) / 45) * 0.35 * len;
      const nx = (-dy / len) * bendScale * sign;
      const ny = (dx / len) * bendScale * sign;
      const cx = (p1.x + p2.x) / 2 + nx;
      const cy = (p1.y + p2.y) / 2 + ny;
      d = `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`;
      midX = 0.25 * p1.x + 0.5 * cx + 0.25 * p2.x;
      midY = 0.25 * p1.y + 0.5 * cy + 0.25 * p2.y;
    }

    const isSelected = edge.id === selectedEdgeId;
    const stroke = resolveVisualColor(edge.strokeColor, "#1e293b", themePalette);

    return (
      <g
        key={edge.id}
        style={{ cursor: "pointer" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelectNode(null);
          onSelectEdge(edge.id);
        }}
      >
        {/* Fat invisible hit target */}
        <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
        <path
          d={d}
          fill="none"
          stroke={isSelected ? "#2563eb" : stroke}
          strokeWidth={Math.max(1.4, (edge.strokeWidthPt ?? 0.8) * 1.6)}
          strokeDasharray={strokeDash(edge.strokeStyle)}
          markerEnd={edge.arrow !== "none" ? "url(#wq-tikz-arrow)" : undefined}
          markerStart={edge.arrow === "both" ? "url(#wq-tikz-arrow-rev)" : undefined}
        />
        {edge.label?.trim() && (
          <foreignObject x={midX - 58} y={midY - 22} width={116} height={24}>
            <KatexInlineLabel
              text={edge.label}
              color={isSelected ? "#1d4ed8" : "#0f172a"}
              fontSizePx={11}
              fontFamily={themeFontFamily}
            />
          </foreignObject>
        )}
      </g>
    );
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Delete" || e.key === "Backspace") {
          if (selectedNodeId || selectedEdgeId) {
            e.preventDefault();
            onDeleteSelection();
          }
        }
      }}
      style={{
        display: "inline-block",
        background: "#ffffff",
        borderRadius: 8,
        boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
        outline: "none",
        overflow: "hidden",
      }}
    >
      <svg
        ref={svgRef}
        width={CANVAS_WIDTH_PX * zoom}
        height={CANVAS_HEIGHT_PX * zoom}
        viewBox={`0 0 ${CANVAS_WIDTH_PX} ${CANVAS_HEIGHT_PX}`}
        onPointerDown={() => {
          onSelectNode(null);
          onSelectEdge(null);
        }}
        style={{ display: "block", userSelect: "none" }}
      >
        <defs>
          <marker
            id="wq-tikz-arrow"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 10 5 L 0 8.8 L 2.2 5 z" fill="context-stroke" />
          </marker>
          <marker
            id="wq-tikz-arrow-rev"
            viewBox="0 0 10 10"
            refX="1.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 10 1.2 L 0 5 L 10 8.8 L 7.8 5 z" fill="context-stroke" />
          </marker>
          <filter id="wq-tikz-shadow" x="-15%" y="-15%" width="135%" height="135%">
            <feDropShadow dx="2" dy="2.5" stdDeviation="2" floodColor="#0f172a" floodOpacity="0.22" />
          </filter>
          <pattern
            id="wq-tikz-grid"
            width={gridStepPx}
            height={gridStepPx}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${gridStepPx} 0 L 0 0 0 ${gridStepPx}`}
              fill="none"
              stroke="rgba(100, 116, 139, 0.16)"
              strokeWidth="0.7"
            />
          </pattern>
          {spec.nodes.map((n) => {
            if (!n.fillColor || !n.fillColor2 || !n.gradientAngle) return null;
            const c1 = resolveVisualColor(n.fillColor, "#FFFFFF", themePalette);
            const c2 = resolveVisualColor(n.fillColor2, "#EFF6FF", themePalette);
            return renderTikzGradientDef(`wq-canvas-grad-${n.id}`, c1, c2, n.gradientAngle);
          })}
        </defs>

        {/* Grid & Origin Axes */}
        {showGrid && (
          <>
            <rect width={CANVAS_WIDTH_PX} height={CANVAS_HEIGHT_PX} fill="url(#wq-tikz-grid)" />
            <line
              x1={0}
              y1={ORIGIN_Y_PX}
              x2={CANVAS_WIDTH_PX}
              y2={ORIGIN_Y_PX}
              stroke="rgba(59, 130, 246, 0.2)"
              strokeDasharray="4 4"
            />
            <line
              x1={ORIGIN_X_PX}
              y1={0}
              x2={ORIGIN_X_PX}
              y2={CANVAS_HEIGHT_PX}
              stroke="rgba(59, 130, 246, 0.2)"
              strokeDasharray="4 4"
            />
          </>
        )}

        {/* Background Fit Group Boxes */}
        {(spec.groups ?? []).map((grp) => {
          const members = grp.nodeIds
            .map((nid) => nodesById.get(nid))
            .filter((n): n is TikzNodeSpec => Boolean(n));
          if (members.length === 0) return null;
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const m of members) {
            const b = getNodeBoxPx(m);
            minX = Math.min(minX, b.cx - b.w / 2);
            minY = Math.min(minY, b.cy - b.h / 2);
            maxX = Math.max(maxX, b.cx + b.w / 2);
            maxY = Math.max(maxY, b.cy + b.h / 2);
          }
          const pad = (grp.paddingMm ?? 5) * 3.5;
          const fill = resolveVisualColor(grp.fillColor, "#f1f5f9", themePalette);
          const stroke = resolveVisualColor(grp.strokeColor, "#64748b", themePalette);
          return (
            <g key={grp.id}>
              <rect
                x={minX - pad}
                y={minY - pad}
                width={maxX - minX + pad * 2}
                height={maxY - minY + pad * 2}
                rx={7}
                fill={fill}
                fillOpacity={0.65}
                stroke={stroke}
                strokeWidth={1.3}
                strokeDasharray={strokeDash(grp.strokeStyle ?? "dashed")}
              />
              {grp.label && (
                <text
                  x={(minX + maxX) / 2}
                  y={minY - pad - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill={stroke}
                >
                  {grp.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Edges */}
        {spec.edges.map((edge) => renderEdgePath(edge))}

        {/* Live rubber-band arrow while connecting anchors */}
        {connecting && (() => {
          const fromNode = nodesById.get(connecting.fromId);
          if (!fromNode) return null;
          const p1 = getAnchorPointPx(fromNode, connecting.fromAnchor);
          return (
            <line
              x1={p1.x}
              y1={p1.y}
              x2={connecting.x}
              y2={connecting.y}
              stroke="#2563eb"
              strokeWidth={2}
              strokeDasharray="5 3"
              markerEnd="url(#wq-tikz-arrow)"
            />
          );
        })()}

        {/* Nodes */}
        {spec.nodes.map((node) => {
          const { cx, cy, w, h } = getNodeBoxPx(node);
          const x = cx - w / 2;
          const y = cy - h / 2;
          const isSelected = node.id === selectedNodeId;
          const isHovered = node.id === hoveredNodeId;
          const fill = resolveVisualColor(node.fillColor, "#ffffff", themePalette);
          const stroke = resolveVisualColor(node.strokeColor, "#1e3a5f", themePalette);
          const textColor = resolveVisualColor(node.textColor, "#0f172a", themePalette);
          const sw = Math.max(1.2, (node.strokeWidthPt ?? 0.8) * 1.6);
          const dash = strokeDash(node.strokeStyle);
          const filter = node.dropShadow ? "url(#wq-tikz-shadow)" : undefined;

          const showAnchors = isSelected || isHovered || Boolean(connecting);
          const anchorPorts: TikzAnchor[] = ["north", "south", "east", "west"];
          const hasGradient = Boolean(node.fillColor && node.fillColor2 && node.gradientAngle);
          const effectiveFill = hasGradient ? `url(#wq-canvas-grad-${node.id})` : fill;
          const nodeOpacity = typeof node.opacity === "number" ? Math.max(0.1, Math.min(1, node.opacity)) : 1;
          const rotateTransform =
            typeof node.rotateDeg === "number" && Math.abs(node.rotateDeg) > 0.5
              ? `rotate(${-node.rotateDeg} ${cx} ${cy})`
              : undefined;
          const labelText = node.uppercase ? node.label.toUpperCase() : node.label;
          const fSizePx = nodeFontSizePx(node.fontSize);
          const fFamily = nodeFontFamilyCss(node.fontFamily, themeFontFamily, node.customFontName);

          return (
            <g
              key={node.id}
              style={{ cursor: "move" }}
              onPointerEnter={() => setHoveredNodeId(node.id)}
              onPointerLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectEdge(null);
                onSelectNode(node.id);
                setDraggingNode({
                  id: node.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origXCm: node.xCm,
                  origYCm: node.yCm,
                });
              }}
            >
              <g opacity={nodeOpacity} transform={rotateTransform} filter={filter}>
                {renderTikzNodeShapeSvg({
                  node,
                  cx,
                  cy,
                  w,
                  h,
                  fill: effectiveFill,
                  stroke: isSelected ? "#3b6fd9" : stroke,
                  strokeWidth: isSelected ? sw + 0.8 : sw,
                  dash,
                  pxPerCm: PX_PER_CM,
                })}
                {node.shape === "text" && isSelected && (
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="none"
                    stroke="#3b6fd9"
                    strokeDasharray="3 3"
                  />
                )}

                {/* KaTeX-capable node label with full per-node typography */}
                <foreignObject x={x} y={y} width={w} height={h}>
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      fontWeight: node.fontBold ? 700 : 500,
                      fontStyle: node.fontItalic ? "italic" : "normal",
                      textAlign: node.textAlign ?? "center",
                    }}
                  >
                    <KatexInlineLabel
                      text={labelText}
                      color={textColor}
                      fontSizePx={fSizePx}
                      fontFamily={fFamily}
                    />
                  </div>
                </foreignObject>
              </g>

              {/* Direct Figma-style Resize & Rotation Handles on Selected Node */}
              {isSelected && onResizeNode && (
                <>
                  {/* SE corner resize */}
                  <rect
                    x={x + w - 4}
                    y={y + h - 4}
                    width={9}
                    height={9}
                    rx={2}
                    fill="#3b6fd9"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    style={{ cursor: "nwse-resize" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setResizingNode({
                        id: node.id,
                        axis: "se",
                        startClientX: ev.clientX,
                        startClientY: ev.clientY,
                        origWCm: node.widthCm ?? w / PX_PER_CM,
                        origHCm: node.heightCm ?? h / PX_PER_CM,
                      });
                    }}
                  >
                    <title>Glisser pour redimensionner largeur &amp; hauteur</title>
                  </rect>
                  {/* E right resize */}
                  <rect
                    x={x + w - 3}
                    y={cy - 10}
                    width={6}
                    height={20}
                    rx={2}
                    fill="#3b6fd9"
                    stroke="#ffffff"
                    strokeWidth={1.2}
                    style={{ cursor: "ew-resize" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setResizingNode({
                        id: node.id,
                        axis: "e",
                        startClientX: ev.clientX,
                        startClientY: ev.clientY,
                        origWCm: node.widthCm ?? w / PX_PER_CM,
                        origHCm: node.heightCm ?? h / PX_PER_CM,
                      });
                    }}
                  >
                    <title>Glisser pour ajuster la largeur</title>
                  </rect>
                  {/* S bottom resize */}
                  <rect
                    x={cx - 10}
                    y={y + h - 3}
                    width={20}
                    height={6}
                    rx={2}
                    fill="#3b6fd9"
                    stroke="#ffffff"
                    strokeWidth={1.2}
                    style={{ cursor: "ns-resize" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setResizingNode({
                        id: node.id,
                        axis: "s",
                        startClientX: ev.clientX,
                        startClientY: ev.clientY,
                        origWCm: node.widthCm ?? w / PX_PER_CM,
                        origHCm: node.heightCm ?? h / PX_PER_CM,
                      });
                    }}
                  >
                    <title>Glisser pour ajuster la hauteur</title>
                  </rect>
                </>
              )}

              {isSelected && onRotateNode && (
                <g>
                  <line
                    x1={cx}
                    y1={y}
                    x2={cx}
                    y2={y - 20}
                    stroke="#3b6fd9"
                    strokeWidth={1.2}
                  />
                  <circle
                    cx={cx}
                    cy={y - 22}
                    r={5.5}
                    fill="#ffffff"
                    stroke="#3b6fd9"
                    strokeWidth={2}
                    style={{ cursor: "grab" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setRotatingNode({ id: node.id, cx, cy });
                    }}
                  >
                    <title>Glisser pour faire pivoter (pas de 15°, Alt libre)</title>
                  </circle>
                </g>
              )}

              {/* Magnetic Anchor Ports (drag from any port to connect an edge!) */}
              {showAnchors &&
                anchorPorts.map((anc) => {
                  const pt = getAnchorPointPx(node, anc);
                  return (
                    <circle
                      key={anc}
                      cx={pt.x}
                      cy={pt.y}
                      r={4.5}
                      fill="#ffffff"
                      stroke="#3b6fd9"
                      strokeWidth={1.8}
                      style={{ cursor: "crosshair" }}
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        setConnecting({
                          fromId: node.id,
                          fromAnchor: anc,
                          x: pt.x,
                          y: pt.y,
                        });
                      }}
                    >
                      <title>Ancre {anc} — glisser vers un autre nœud pour relier</title>
                    </circle>
                  );
                })}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
