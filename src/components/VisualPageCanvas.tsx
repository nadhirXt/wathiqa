import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  computeSmartSnap,
  getPaperDimensionsMm,
  LATEX_ORIGINAL_MAIN_FONT,
  type SmartGuideLine,
  type VisualImageElement,
  type VisualPageElement,
  type VisualPageSpec,
} from "../../packages/transpilers/index.ts";
import { readProjectImageBlobUrl } from "../fsClient.ts";
import {
  cmToMm,
  mmToCm,
  roundCanvasCm,
  snapValueToGridCm,
} from "../canvas/useVectorCanvas.ts";

export interface VisualPageCanvasProps {
  spec: VisualPageSpec;
  projectTexPath: string | null;
  selectedId: string | null;
  zoom: number;
  showGrid: boolean;
  snapToGrid: boolean;
  snapToGuides: boolean;
  onSelect: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<VisualPageElement>) => void;
  onDeleteElement: (id: string) => void;
  onPickImageForElement?: (elementId: string) => void;
}

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface DragState {
  mode: "move" | "resize";
  elementId: string;
  handle?: ResizeHandle;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  keepAspect: boolean;
}

const RULER_SIZE_PX = 24;
const BASE_PX_PER_MM = 2.85;
const PT_TO_MM = 0.352778;

function resolveCanvasFontFamily(fontFamily: string): string {
  if (!fontFamily || fontFamily === LATEX_ORIGINAL_MAIN_FONT) {
    return '"Latin Modern Roman", "CMU Serif", "Computer Modern", Georgia, "Times New Roman", serif';
  }
  return `"${fontFamily}", "Latin Modern Roman", Georgia, serif`;
}

function roundMm(v: number): number {
  return roundCanvasCm(v);
}

export const VisualPageCanvas: React.FC<VisualPageCanvasProps> = ({
  spec,
  projectTexPath,
  selectedId,
  zoom,
  showGrid,
  snapToGrid,
  snapToGuides,
  onSelect,
  onUpdateElement,
  onDeleteElement,
  onPickImageForElement,
}) => {
  const paper = useMemo(() => getPaperDimensionsMm(spec.paperFormat), [spec.paperFormat]);
  const pxPerMm = BASE_PX_PER_MM * zoom;
  const pageWidthPx = Math.round(paper.widthMm * pxPerMm);
  const pageHeightPx = Math.round(paper.heightMm * pxPerMm);

  const [dragState, setDragState] = useState<DragState | null>(null);
  const [activeGuides, setActiveGuides] = useState<SmartGuideLine[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const loadedSrcRef = useRef<Record<string, string>>({});

  // Load real project image previews as blob URLs
  useEffect(() => {
    let cancelled = false;
    const imageSrcs = Array.from(
      new Set(
        spec.elements
          .filter((el): el is VisualImageElement => el.type === "image" && Boolean(el.src.trim()))
          .map((el) => el.src.trim())
      )
    );

    for (const src of imageSrcs) {
      if (loadedSrcRef.current[src]) continue;
      if (/^(data:|blob:|https?:)/i.test(src)) {
        loadedSrcRef.current[src] = src;
        setImageUrls((prev) => ({ ...prev, [src]: src }));
        continue;
      }
      void readProjectImageBlobUrl(projectTexPath, src).then((blobUrl) => {
        if (cancelled || !blobUrl) return;
        loadedSrcRef.current[src] = blobUrl;
        setImageUrls((prev) => ({ ...prev, [src]: blobUrl }));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [projectTexPath, spec.elements]);

  // Revoke blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of Object.values(loadedSrcRef.current)) {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      }
    };
  }, []);

  const selectedElement = useMemo(
    () => spec.elements.find((e) => e.id === selectedId) ?? null,
    [spec.elements, selectedId]
  );

  // Pointer move/up listeners during drag or resize
  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const dxMm = (ev.clientX - dragState.startClientX) / pxPerMm;
      const dyMm = (ev.clientY - dragState.startClientY) / pxPerMm;

      if (dragState.mode === "move") {
        const rawX = dragState.origX + dxMm;
        const rawY = dragState.origY + dyMm;
        const others = spec.elements.filter((e) => e.id !== dragState.elementId);
        const snapped = computeSmartSnap(
          {
            id: dragState.elementId,
            xMm: rawX,
            yMm: rawY,
            widthMm: dragState.origW,
            heightMm: dragState.origH,
          },
          others,
          paper,
          {
            snapToGrid: snapToGrid && !ev.altKey,
            gridStepMm: spec.gridStepMm,
            snapToGuides: snapToGuides && !ev.altKey,
            toleranceMm: 2.5,
          }
        );

        setActiveGuides(snapped.guides);
        onUpdateElement(dragState.elementId, {
          xMm: Math.max(-10, Math.min(paper.widthMm - 4, snapped.xMm)),
          yMm: Math.max(-10, Math.min(paper.heightMm - 4, snapped.yMm)),
        });
        return;
      }

      // Resize mode
      const h = dragState.handle ?? "se";
      let nextX = dragState.origX;
      let nextY = dragState.origY;
      let nextW = dragState.origW;
      let nextH = dragState.origH;

      if (h.includes("e")) nextW = Math.max(4, dragState.origW + dxMm);
      if (h.includes("s")) nextH = Math.max(2, dragState.origH + dyMm);
      if (h.includes("w")) {
        const clampedDx = Math.min(dxMm, dragState.origW - 4);
        nextX = dragState.origX + clampedDx;
        nextW = dragState.origW - clampedDx;
      }
      if (h.includes("n")) {
        const clampedDy = Math.min(dyMm, dragState.origH - 2);
        nextY = dragState.origY + clampedDy;
        nextH = dragState.origH - clampedDy;
      }

      if (dragState.keepAspect && (h.length === 2 || ev.shiftKey) && dragState.origH > 0) {
        const ratio = dragState.origW / dragState.origH;
        nextH = Math.max(4, nextW / ratio);
        if (h.includes("n")) {
          nextY = dragState.origY + (dragState.origH - nextH);
        }
      }

      if (snapToGrid && !ev.altKey && spec.gridStepMm > 0) {
        const stepCm = mmToCm(spec.gridStepMm);
        const snapMmVal = (v: number) => cmToMm(snapValueToGridCm(mmToCm(v), stepCm, true));
        nextW = Math.max(spec.gridStepMm, snapMmVal(nextW));
        nextH = Math.max(2, snapMmVal(nextH));
        if (h.includes("w")) nextX = snapMmVal(nextX);
        if (h.includes("n")) nextY = snapMmVal(nextY);
      }

      setActiveGuides([]);
      onUpdateElement(dragState.elementId, {
        xMm: roundMm(nextX),
        yMm: roundMm(nextY),
        widthMm: roundMm(nextW),
        heightMm: roundMm(nextH),
      });
    };

    const handlePointerUp = () => {
      setDragState(null);
      setActiveGuides([]);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragState, pxPerMm, spec.elements, spec.gridStepMm, paper, snapToGrid, snapToGuides, onUpdateElement]);

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (!selectedElement || editingTextId) return;
    if (ev.key === "Delete" || ev.key === "Backspace") {
      ev.preventDefault();
      onDeleteElement(selectedElement.id);
      return;
    }
    if (selectedElement.locked) return;
    const step = ev.shiftKey ? spec.gridStepMm : 1;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      onUpdateElement(selectedElement.id, { xMm: roundMm(selectedElement.xMm - step) });
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      onUpdateElement(selectedElement.id, { xMm: roundMm(selectedElement.xMm + step) });
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      onUpdateElement(selectedElement.id, { yMm: roundMm(selectedElement.yMm - step) });
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      onUpdateElement(selectedElement.id, { yMm: roundMm(selectedElement.yMm + step) });
    }
  };

  const startMove = (ev: React.PointerEvent, el: VisualPageElement) => {
    if (editingTextId === el.id) return;
    ev.stopPropagation();
    onSelect(el.id);
    if (el.locked) return;
    setDragState({
      mode: "move",
      elementId: el.id,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: el.xMm,
      origY: el.yMm,
      origW: el.widthMm,
      origH: el.heightMm,
      keepAspect: el.type === "image" ? el.keepAspectRatio : false,
    });
  };

  const startResize = (ev: React.PointerEvent, el: VisualPageElement, handle: ResizeHandle) => {
    ev.stopPropagation();
    if (el.locked) return;
    setDragState({
      mode: "resize",
      elementId: el.id,
      handle,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: el.xMm,
      origY: el.yMm,
      origW: el.widthMm,
      origH: el.heightMm,
      keepAspect: el.type === "image" ? el.keepAspectRatio : false,
    });
  };

  // Ruler ticks
  const hTicks = useMemo(() => {
    const out: number[] = [];
    for (let mm = 0; mm <= paper.widthMm; mm += 5) out.push(mm);
    return out;
  }, [paper.widthMm]);

  const vTicks = useMemo(() => {
    const out: number[] = [];
    for (let mm = 0; mm <= paper.heightMm; mm += 5) out.push(mm);
    return out;
  }, [paper.heightMm]);

  const gridLines = useMemo(() => {
    if (!showGrid || spec.gridStepMm <= 0) return null;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = spec.gridStepMm; x < paper.widthMm; x += spec.gridStepMm) xs.push(x);
    for (let y = spec.gridStepMm; y < paper.heightMm; y += spec.gridStepMm) ys.push(y);
    return { xs, ys };
  }, [showGrid, spec.gridStepMm, paper.widthMm, paper.heightMm]);

  const resizeHandles: Array<{ id: ResizeHandle; style: React.CSSProperties; cursor: string }> = [
    { id: "nw", style: { top: -5, left: -5 }, cursor: "nwse-resize" },
    { id: "n", style: { top: -5, left: "50%", transform: "translateX(-50%)" }, cursor: "ns-resize" },
    { id: "ne", style: { top: -5, right: -5 }, cursor: "nesw-resize" },
    { id: "e", style: { top: "50%", right: -5, transform: "translateY(-50%)" }, cursor: "ew-resize" },
    { id: "se", style: { bottom: -5, right: -5 }, cursor: "nwse-resize" },
    { id: "s", style: { bottom: -5, left: "50%", transform: "translateX(-50%)" }, cursor: "ns-resize" },
    { id: "sw", style: { bottom: -5, left: -5 }, cursor: "nesw-resize" },
    { id: "w", style: { top: "50%", left: -5, transform: "translateY(-50%)" }, cursor: "ew-resize" },
  ];

  return (
    <div
      className="visual-page-canvas-stage"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={() => {
        onSelect(null);
        setEditingTextId(null);
      }}
      style={{
        position: "relative",
        display: "inline-block",
        paddingLeft: RULER_SIZE_PX,
        paddingTop: RULER_SIZE_PX,
        outline: "none",
        userSelect: "none",
      }}
    >
      {/* Top-left mm badge */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: RULER_SIZE_PX,
          height: RULER_SIZE_PX,
          background: "#1e293b",
          color: "#94a3b8",
          fontSize: 9,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRight: "1px solid #334155",
          borderBottom: "1px solid #334155",
        }}
      >
        mm
      </div>

      {/* Horizontal millimeter ruler */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: RULER_SIZE_PX,
          width: pageWidthPx,
          height: RULER_SIZE_PX,
          background: "#1e293b",
          borderBottom: "1px solid #334155",
          overflow: "hidden",
        }}
      >
        {selectedElement && (
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: selectedElement.xMm * pxPerMm,
              width: selectedElement.widthMm * pxPerMm,
              background: "rgba(56, 189, 248, 0.25)",
            }}
          />
        )}
        {hTicks.map((mm) => {
          const isMajor = mm % 20 === 0;
          const isMid = mm % 10 === 0;
          return (
            <div
              key={mm}
              style={{
                position: "absolute",
                left: mm * pxPerMm,
                bottom: 0,
                height: isMajor ? 12 : isMid ? 8 : 5,
                borderLeft: `1px solid ${isMajor ? "#94a3b8" : "#475569"}`,
              }}
            >
              {isMajor && mm > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -10,
                    left: 2,
                    fontSize: 9,
                    color: "#cbd5e1",
                  }}
                >
                  {mm}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Vertical millimeter ruler */}
      <div
        style={{
          position: "absolute",
          top: RULER_SIZE_PX,
          left: 0,
          width: RULER_SIZE_PX,
          height: pageHeightPx,
          background: "#1e293b",
          borderRight: "1px solid #334155",
          overflow: "hidden",
        }}
      >
        {selectedElement && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: selectedElement.yMm * pxPerMm,
              height: selectedElement.heightMm * pxPerMm,
              background: "rgba(56, 189, 248, 0.25)",
            }}
          />
        )}
        {vTicks.map((mm) => {
          const isMajor = mm % 20 === 0;
          const isMid = mm % 10 === 0;
          return (
            <div
              key={mm}
              style={{
                position: "absolute",
                top: mm * pxPerMm,
                right: 0,
                width: isMajor ? 12 : isMid ? 8 : 5,
                borderTop: `1px solid ${isMajor ? "#94a3b8" : "#475569"}`,
              }}
            >
              {isMajor && mm > 0 && (
                <span
                  style={{
                    position: "absolute",
                    left: -11,
                    top: 1,
                    fontSize: 8.5,
                    color: "#cbd5e1",
                  }}
                >
                  {mm}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Actual A4 / Letter Page Sheet */}
      <div
        style={{
          position: "relative",
          width: pageWidthPx,
          height: pageHeightPx,
          background: spec.backgroundColor || "#FFFFFF",
          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.45)",
          overflow: "hidden",
        }}
      >
        {/* SVG Millimeter Grid + Academic Margin + Center Crosshair */}
        {gridLines && (
          <svg
            width={pageWidthPx}
            height={pageHeightPx}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 1,
            }}
          >
            {gridLines.xs.map((x) => {
              const isMajor = x % 20 === 0;
              return (
                <line
                  key={`gx-${x}`}
                  x1={x * pxPerMm}
                  y1={0}
                  x2={x * pxPerMm}
                  y2={pageHeightPx}
                  stroke={isMajor ? "rgba(30, 58, 95, 0.16)" : "rgba(100, 116, 139, 0.10)"}
                  strokeWidth={isMajor ? 1 : 0.6}
                />
              );
            })}
            {gridLines.ys.map((y) => {
              const isMajor = y % 20 === 0;
              return (
                <line
                  key={`gy-${y}`}
                  x1={0}
                  y1={y * pxPerMm}
                  x2={pageWidthPx}
                  y2={y * pxPerMm}
                  stroke={isMajor ? "rgba(30, 58, 95, 0.16)" : "rgba(100, 116, 139, 0.10)"}
                  strokeWidth={isMajor ? 1 : 0.6}
                />
              );
            })}
            {/* Academic safe margin guide (16mm) */}
            <rect
              x={16 * pxPerMm}
              y={16 * pxPerMm}
              width={(paper.widthMm - 32) * pxPerMm}
              height={(paper.heightMm - 32) * pxPerMm}
              fill="none"
              stroke="rgba(59, 130, 246, 0.22)"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
            {/* Page center subtle axis */}
            <line
              x1={(paper.widthMm / 2) * pxPerMm}
              y1={0}
              x2={(paper.widthMm / 2) * pxPerMm}
              y2={pageHeightPx}
              stroke="rgba(59, 130, 246, 0.18)"
              strokeDasharray="3 5"
              strokeWidth={1}
            />
          </svg>
        )}

        {/* Page Elements */}
        {spec.elements.map((el, idx) => {
          const isSelected = el.id === selectedId;
          const left = el.xMm * pxPerMm;
          const top = el.yMm * pxPerMm;
          const width = Math.max(4, el.widthMm * pxPerMm);
          const height = Math.max(2, el.heightMm * pxPerMm);

          return (
            <div
              key={el.id}
              onPointerDown={(ev) => startMove(ev, el)}
              onDoubleClick={(ev) => {
                ev.stopPropagation();
                if (el.type === "text") {
                  onSelect(el.id);
                  setEditingTextId(el.id);
                } else if (el.type === "image" && onPickImageForElement) {
                  onPickImageForElement(el.id);
                }
              }}
              style={{
                position: "absolute",
                left,
                top,
                width,
                height,
                zIndex: 10 + idx,
                cursor: el.locked ? "default" : "move",
                outline: isSelected ? "2px solid #2563eb" : "1px solid transparent",
                outlineOffset: 1,
                boxSizing: "border-box",
              }}
            >
              {/* BOX */}
              {el.type === "box" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    background: el.fillColor ?? "transparent",
                    opacity: el.fillOpacity ?? 1,
                    border:
                      el.borderColor && el.borderWidthPt > 0
                        ? `${Math.max(1, el.borderWidthPt * PT_TO_MM * pxPerMm)}px ${
                            el.borderStyle === "double" ? "double" : el.borderStyle
                          } ${el.borderColor}`
                        : "none",
                    borderRadius: (el.cornerRadiusMm ?? 0) * pxPerMm,
                    boxSizing: "border-box",
                  }}
                />
              )}

              {/* LINE */}
              {el.type === "line" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {el.orientation === "vertical" ? (
                    <div
                      style={{
                        height: "100%",
                        borderLeft: `${Math.max(1.2, el.thicknessPt * PT_TO_MM * pxPerMm)}px ${el.style} ${el.color}`,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        borderTop: `${Math.max(1.2, el.thicknessPt * PT_TO_MM * pxPerMm)}px ${el.style} ${el.color}`,
                      }}
                    />
                  )}
                </div>
              )}

              {/* IMAGE / LOGO */}
              {el.type === "image" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: el.opacity ?? 1,
                    border:
                      el.borderColor && (el.borderWidthPt ?? 0) > 0
                        ? `${Math.max(1, (el.borderWidthPt ?? 1) * PT_TO_MM * pxPerMm)}px solid ${el.borderColor}`
                        : el.src
                          ? "none"
                          : "1.5px dashed #64748b",
                    borderRadius: (el.cornerRadiusMm ?? 0) * pxPerMm,
                    background: el.src ? "transparent" : "rgba(241, 245, 249, 0.85)",
                    overflow: "hidden",
                    boxSizing: "border-box",
                  }}
                >
                  {el.src && imageUrls[el.src.trim()] ? (
                    <img
                      src={imageUrls[el.src.trim()]}
                      alt={el.label ?? "Logo"}
                      draggable={false}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: el.keepAspectRatio ? "contain" : "fill",
                        pointerEvents: "none",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        textAlign: "center",
                        padding: 4,
                        fontSize: Math.max(9, 3.2 * pxPerMm),
                        color: "#475569",
                        lineHeight: 1.25,
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>
                        {el.src ? el.src.split("/").pop() : "Logo / Photo"}
                      </div>
                      <div style={{ fontSize: Math.max(8, 2.5 * pxPerMm), opacity: 0.75 }}>
                        Double-clic pour choisir
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TEXT */}
              {el.type === "text" && (
                <div
                  dir={el.direction}
                  style={{
                    width: "100%",
                    height: "100%",
                    padding: `${(el.paddingMm ?? 1.5) * pxPerMm}px`,
                    background: el.backgroundColor ?? "transparent",
                    border:
                      el.borderColor && (el.borderWidthPt ?? 0) > 0
                        ? `${Math.max(1, (el.borderWidthPt ?? 0.8) * PT_TO_MM * pxPerMm)}px solid ${el.borderColor}`
                        : "none",
                    color: el.color,
                    fontFamily: resolveCanvasFontFamily(el.fontFamily),
                    fontSize: `${Math.max(7, el.fontSizePt * PT_TO_MM * pxPerMm)}px`,
                    lineHeight: el.lineHeightFactor ?? 1.25,
                    fontWeight: el.bold ? 700 : 400,
                    fontStyle: el.italic ? "italic" : "normal",
                    textTransform: el.uppercase ? "uppercase" : "none",
                    textAlign: el.align,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    overflow: "hidden",
                    boxSizing: "border-box",
                  }}
                >
                  {editingTextId === el.id ? (
                    <textarea
                      autoFocus
                      value={el.content}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateElement(el.id, { content: e.target.value })}
                      onBlur={() => setEditingTextId(null)}
                      style={{
                        width: "100%",
                        height: "100%",
                        border: "none",
                        outline: "none",
                        resize: "none",
                        background: "rgba(255,255,255,0.92)",
                        color: el.color,
                        font: "inherit",
                        textAlign: el.align,
                        direction: el.direction,
                      }}
                    />
                  ) : (
                    el.content
                  )}
                </div>
              )}

              {/* RAW LATEX */}
              {el.type === "rawLatex" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    padding: `${1 * pxPerMm}px`,
                    border: "1px dashed #6366f1",
                    background: "rgba(99, 102, 241, 0.06)",
                    color: el.color || "#1e1b4b",
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    fontSize: `${Math.max(8, el.fontSizePt * PT_TO_MM * pxPerMm * 0.85)}px`,
                    textAlign: el.align,
                    overflow: "hidden",
                    boxSizing: "border-box",
                  }}
                >
                  {el.latex}
                </div>
              )}

              {/* Selected dimension badge + 8 resize handles */}
              {isSelected && (
                <>
                  <div
                    style={{
                      position: "absolute",
                      top: -19,
                      left: 0,
                      background: "#1d4ed8",
                      color: "#fff",
                      fontSize: 10,
                      padding: "1px 6px",
                      borderRadius: 3,
                      whiteSpace: "nowrap",
                      pointerEvents: "none",
                      zIndex: 50,
                    }}
                  >
                    {el.xMm.toFixed(1)}, {el.yMm.toFixed(1)} mm · {el.widthMm.toFixed(1)}×{el.heightMm.toFixed(1)} mm
                  </div>
                  {!el.locked &&
                    resizeHandles.map((rh) => (
                      <div
                        key={rh.id}
                        onPointerDown={(ev) => startResize(ev, el, rh.id)}
                        style={{
                          position: "absolute",
                          width: 9,
                          height: 9,
                          background: "#ffffff",
                          border: "2px solid #2563eb",
                          borderRadius: 2,
                          cursor: rh.cursor,
                          zIndex: 60,
                          ...rh.style,
                        }}
                      />
                    ))}
                </>
              )}
            </div>
          );
        })}

        {/* Live Smart Magnetic Alignment Guides */}
        {activeGuides.length > 0 && (
          <svg
            width={pageWidthPx}
            height={pageHeightPx}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 90,
            }}
          >
            {activeGuides.map((g, i) => {
              const stroke =
                g.kind === "between-pair"
                  ? "#059669"
                  : g.kind === "page-center"
                    ? "#2563eb"
                    : "#db2777";
              if (g.axis === "x") {
                const x = g.positionMm * pxPerMm;
                return (
                  <g key={`guide-${i}`}>
                    <line
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={pageHeightPx}
                      stroke={stroke}
                      strokeWidth={g.kind === "between-pair" ? 1.8 : 1.2}
                      strokeDasharray={g.kind === "between-pair" ? "6 3" : "4 3"}
                    />
                    {g.kind === "between-pair" &&
                      g.spanStartMm !== undefined &&
                      g.spanEndMm !== undefined && (
                        <line
                          x1={g.spanStartMm * pxPerMm}
                          y1={24}
                          x2={g.spanEndMm * pxPerMm}
                          y2={24}
                          stroke="#059669"
                          strokeWidth={2}
                        />
                      )}
                    {g.label && (
                      <g transform={`translate(${Math.min(pageWidthPx - 110, Math.max(4, x + 4))}, 6)`}>
                        <rect width={108} height={16} rx={3} fill={stroke} />
                        <text x={54} y={11} textAnchor="middle" fill="#fff" fontSize={9.5} fontWeight={600}>
                          {g.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              }
              const y = g.positionMm * pxPerMm;
              return (
                <g key={`guide-${i}`}>
                  <line
                    x1={0}
                    y1={y}
                    x2={pageWidthPx}
                    y2={y}
                    stroke={stroke}
                    strokeWidth={1.2}
                    strokeDasharray="4 3"
                  />
                  {g.label && (
                    <g transform={`translate(6, ${Math.max(4, y - 18)})`}>
                      <rect width={78} height={16} rx={3} fill={stroke} />
                      <text x={39} y={11} textAnchor="middle" fill="#fff" fontSize={9.5} fontWeight={600}>
                        {g.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};
