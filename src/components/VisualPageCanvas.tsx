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

  const resizeHandleIds: ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

  return (
    <div
      className="visual-page-canvas-stage wq-vpage-stage"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={() => {
        onSelect(null);
        setEditingTextId(null);
      }}
    >
      {/* Top-left mm badge */}
      <div className="wq-vpage-corner">mm</div>

      {/* Horizontal millimeter ruler */}
      <div className="wq-vpage-ruler-h" style={{ width: pageWidthPx }}>
        {selectedElement && (
          <div
            className="wq-vpage-ruler-highlight-h"
            style={{
              left: selectedElement.xMm * pxPerMm,
              width: selectedElement.widthMm * pxPerMm,
            }}
          />
        )}
        {hTicks.map((mm) => {
          const isMajor = mm % 20 === 0;
          const isMid = mm % 10 === 0;
          return (
            <div
              key={mm}
              className={`wq-vpage-tick-h${isMajor ? " is-major" : ""}`}
              style={{
                left: mm * pxPerMm,
                height: isMajor ? 12 : isMid ? 8 : 5,
              }}
            >
              {isMajor && mm > 0 && (
                <span className="wq-vpage-tick-label-h">{mm}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Vertical millimeter ruler */}
      <div className="wq-vpage-ruler-v" style={{ height: pageHeightPx }}>
        {selectedElement && (
          <div
            className="wq-vpage-ruler-highlight-v"
            style={{
              top: selectedElement.yMm * pxPerMm,
              height: selectedElement.heightMm * pxPerMm,
            }}
          />
        )}
        {vTicks.map((mm) => {
          const isMajor = mm % 20 === 0;
          const isMid = mm % 10 === 0;
          return (
            <div
              key={mm}
              className={`wq-vpage-tick-v${isMajor ? " is-major" : ""}`}
              style={{
                top: mm * pxPerMm,
                width: isMajor ? 12 : isMid ? 8 : 5,
              }}
            >
              {isMajor && mm > 0 && (
                <span className="wq-vpage-tick-label-v">{mm}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Actual A4 / Letter Page Sheet */}
      <div
        className="wq-vpage-sheet"
        style={{
          width: pageWidthPx,
          height: pageHeightPx,
          background: spec.backgroundColor || "#FFFFFF",
        }}
      >
        {/* SVG Millimeter Grid + Academic Margin + Center Crosshair */}
        {gridLines && (
          <svg
            width={pageWidthPx}
            height={pageHeightPx}
            className="wq-vpage-grid-svg"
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
              className={`wq-vpage-el ${el.locked ? "is-locked" : "is-movable"}${isSelected ? " is-selected" : ""}`}
              style={{
                left,
                top,
                width,
                height,
                zIndex: 10 + idx,
              }}
            >
              {/* BOX */}
              {el.type === "box" && (
                <div
                  className="wq-vpage-box"
                  style={{
                    background: el.fillColor ?? "transparent",
                    opacity: el.fillOpacity ?? 1,
                    border:
                      el.borderColor && el.borderWidthPt > 0
                        ? `${Math.max(1, el.borderWidthPt * PT_TO_MM * pxPerMm)}px ${
                            el.borderStyle === "double" ? "double" : el.borderStyle
                          } ${el.borderColor}`
                        : "none",
                    borderRadius: (el.cornerRadiusMm ?? 0) * pxPerMm,
                  }}
                />
              )}

              {/* LINE */}
              {el.type === "line" && (
                <div className="wq-vpage-line-wrap">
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
                  className={`wq-vpage-img-wrap${!el.src ? " is-empty" : ""}`}
                  style={{
                    opacity: el.opacity ?? 1,
                    ...(el.borderColor && (el.borderWidthPt ?? 0) > 0
                      ? {
                          border: `${Math.max(1, (el.borderWidthPt ?? 1) * PT_TO_MM * pxPerMm)}px solid ${el.borderColor}`,
                        }
                      : {}),
                    borderRadius: (el.cornerRadiusMm ?? 0) * pxPerMm,
                  }}
                >
                  {el.src && imageUrls[el.src.trim()] ? (
                    <img
                      src={imageUrls[el.src.trim()]}
                      alt={el.label ?? "Logo"}
                      draggable={false}
                      className="wq-vpage-img"
                      style={{
                        objectFit: el.keepAspectRatio ? "contain" : "fill",
                      }}
                    />
                  ) : (
                    <div
                      className="wq-vpage-img-placeholder"
                      style={{ fontSize: Math.max(9, 3.2 * pxPerMm) }}
                    >
                      <div className="wq-vpage-img-placeholder-title">
                        {el.src ? el.src.split("/").pop() : "Logo / Photo"}
                      </div>
                      <div
                        className="wq-vpage-img-placeholder-sub"
                        style={{ fontSize: Math.max(8, 2.5 * pxPerMm) }}
                      >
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
                  className="wq-vpage-text"
                  style={{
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
                  }}
                >
                  {editingTextId === el.id ? (
                    <textarea
                      autoFocus
                      value={el.content}
                      className="wq-vpage-textarea-live"
                      onPointerDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setEditingTextId(null);
                        }
                      }}
                      onChange={(e) => onUpdateElement(el.id, { content: e.target.value })}
                      onBlur={() => setEditingTextId(null)}
                      style={{
                        color: el.color,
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
                  className="wq-vpage-raw"
                  style={{
                    padding: `${1 * pxPerMm}px`,
                    color: el.color || "#1e1b4b",
                    fontSize: `${Math.max(8, el.fontSizePt * PT_TO_MM * pxPerMm * 0.85)}px`,
                    textAlign: el.align,
                  }}
                >
                  {el.latex}
                </div>
              )}

              {/* Selected dimension badge + 8 resize handles */}
              {isSelected && (
                <>
                  <div className="wq-vpage-dim-badge">
                    {el.xMm.toFixed(1)}, {el.yMm.toFixed(1)} mm · {el.widthMm.toFixed(1)}×{el.heightMm.toFixed(1)} mm
                  </div>
                  {!el.locked &&
                    resizeHandleIds.map((hid) => (
                      <div
                        key={hid}
                        className={`wq-vpage-handle is-${hid}`}
                        onPointerDown={(ev) => startResize(ev, el, hid)}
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
            className="wq-vpage-guides-svg"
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
