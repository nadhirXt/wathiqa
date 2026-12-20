import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  computeSmartSnap,
  fitSizeToAspectRatio,
  getPaperDimensionsMm,
  LATEX_ORIGINAL_MAIN_FONT,
  normalizeRotationDeg,
  type SmartGuideLine,
  type VisualImageElement,
  type VisualPageElement,
  type VisualPageSpec,
} from "../../packages/transpilers/index.ts";
import {
  resolveProjectImagePreview,
  type ResolvedVisualImagePreview,
} from "../imagePreviewHelper.ts";
import {
  cmToMm,
  mmToCm,
  roundCanvasCm,
  snapValueToGridCm,
} from "../canvas/useVectorCanvas.ts";
import {
  IconArrowDown,
  IconArrowUp,
  IconCopy,
  IconImage,
  IconLock,
  IconRotateCw,
  IconTrash,
  IconUnlock,
} from "./UiIcons.tsx";

export interface VisualPageDropImagePayload {
  projectImagePath?: string;
  file?: File;
  xMm: number;
  yMm: number;
  targetElementId: string | null;
}

export interface VisualPageCanvasProps {
  spec: VisualPageSpec;
  projectTexPath: string | null;
  selectedId: string | null;
  zoom: number;
  showGrid: boolean;
  snapToGrid: boolean;
  snapToGuides: boolean;
  sheetRef?: React.RefObject<HTMLDivElement | null>;
  onSelect: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<VisualPageElement>) => void;
  onDeleteElement: (id: string) => void;
  onDuplicateElement?: (el: VisualPageElement) => void;
  onReorderElement?: (id: string, delta: -1 | 1) => void;
  onPickImageForElement?: (elementId: string) => void;
  onDropImageAt?: (payload: VisualPageDropImagePayload) => void;
  onImageNaturalSize?: (elementId: string, naturalWidth: number, naturalHeight: number) => void;
}

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface DragState {
  mode: "move" | "resize" | "rotate";
  elementId: string;
  elementType: VisualPageElement["type"];
  handle?: ResizeHandle;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  origRotationDeg: number;
  keepAspect: boolean;
  centerClientX?: number;
  centerClientY?: number;
  startPointerAngleDeg?: number;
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

function makePreviewKey(projectTexPath: string | null, src: string): string {
  return `${projectTexPath ?? ""}::${src.trim()}`;
}

export const VisualPageCanvas: React.FC<VisualPageCanvasProps> = ({
  spec,
  projectTexPath,
  selectedId,
  zoom,
  showGrid,
  snapToGrid,
  snapToGuides,
  sheetRef,
  onSelect,
  onUpdateElement,
  onDeleteElement,
  onDuplicateElement,
  onReorderElement,
  onPickImageForElement,
  onDropImageAt,
  onImageNaturalSize,
}) => {
  const paper = useMemo(() => getPaperDimensionsMm(spec.paperFormat), [spec.paperFormat]);
  const pxPerMm = BASE_PX_PER_MM * zoom;
  const pageWidthPx = Math.round(paper.widthMm * pxPerMm);
  const pageHeightPx = Math.round(paper.heightMm * pxPerMm);

  const localSheetRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [activeGuides, setActiveGuides] = useState<SmartGuideLine[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [isSheetDragOver, setIsSheetDragOver] = useState(false);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [imagePreviews, setImagePreviews] = useState<Record<string, ResolvedVisualImagePreview>>({});
  const [failedImageKeys, setFailedImageKeys] = useState<Record<string, boolean>>({});
  const loadedPreviewsRef = useRef<Record<string, ResolvedVisualImagePreview>>({});
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const reportedNaturalRef = useRef<Set<string>>(new Set());

  // Load real project image previews (PNG/JPG/WebP/GIF/SVG/PDF + pending memory logos)
  const imageElementsSignature = useMemo(
    () =>
      spec.elements
        .filter((el): el is VisualImageElement => el.type === "image" && Boolean(el.src.trim()))
        .map((el) => `${el.id}:${el.src.trim()}`)
        .join("|"),
    [spec.elements],
  );

  useEffect(() => {
    let cancelled = false;
    const imageElements = spec.elements.filter(
      (el): el is VisualImageElement => el.type === "image" && Boolean(el.src.trim()),
    );
    const uniqueSrcs = Array.from(new Set(imageElements.map((el) => el.src.trim())));

    for (const src of uniqueSrcs) {
      const cacheKey = makePreviewKey(projectTexPath, src);
      const cached = loadedPreviewsRef.current[cacheKey];
      if (cached) {
        setFailedImageKeys((prev) => {
          if (!prev[cacheKey]) return prev;
          const next = { ...prev };
          delete next[cacheKey];
          return next;
        });
        if (onImageNaturalSize && cached.naturalWidth > 0 && cached.naturalHeight > 0) {
          for (const el of imageElements) {
            if (el.src.trim() === src && !el.naturalAspectRatio) {
              const reportKey = `${el.id}::${src}`;
              if (!reportedNaturalRef.current.has(reportKey)) {
                reportedNaturalRef.current.add(reportKey);
                onImageNaturalSize(el.id, cached.naturalWidth, cached.naturalHeight);
              }
            }
          }
        }
        continue;
      }
      if (inFlightKeysRef.current.has(cacheKey)) continue;
      inFlightKeysRef.current.add(cacheKey);
      setFailedImageKeys((prev) => {
        if (!prev[cacheKey]) return prev;
        const next = { ...prev };
        delete next[cacheKey];
        return next;
      });

      void resolveProjectImagePreview(projectTexPath, src)
        .then((preview) => {
          inFlightKeysRef.current.delete(cacheKey);
          if (cancelled) {
            preview?.revoke?.();
            return;
          }
          if (!preview) {
            setFailedImageKeys((prev) => ({ ...prev, [cacheKey]: true }));
            return;
          }
          loadedPreviewsRef.current[cacheKey] = preview;
          setFailedImageKeys((prev) => {
            if (!prev[cacheKey]) return prev;
            const next = { ...prev };
            delete next[cacheKey];
            return next;
          });
          setImagePreviews((prev) => ({ ...prev, [cacheKey]: preview }));

          if (onImageNaturalSize && preview.naturalWidth > 0 && preview.naturalHeight > 0) {
            for (const el of imageElements) {
              if (el.src.trim() === src && !el.naturalAspectRatio) {
                const reportKey = `${el.id}::${src}`;
                if (!reportedNaturalRef.current.has(reportKey)) {
                  reportedNaturalRef.current.add(reportKey);
                  onImageNaturalSize(el.id, preview.naturalWidth, preview.naturalHeight);
                }
              }
            }
          }
        })
        .catch(() => {
          inFlightKeysRef.current.delete(cacheKey);
          if (!cancelled) {
            setFailedImageKeys((prev) => ({ ...prev, [cacheKey]: true }));
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [projectTexPath, imageElementsSignature, onImageNaturalSize]);

  // Revoke blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const preview of Object.values(loadedPreviewsRef.current)) {
        preview.revoke?.();
      }
      loadedPreviewsRef.current = {};
    };
  }, []);

  const selectedElement = useMemo(
    () => spec.elements.find((e) => e.id === selectedId) ?? null,
    [spec.elements, selectedId],
  );

  // Pointer move/up listeners during move, resize, or rotate
  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (ev: PointerEvent) => {
      if (dragState.mode === "rotate") {
        const cx = dragState.centerClientX ?? dragState.startClientX;
        const cy = dragState.centerClientY ?? dragState.startClientY;
        const curAngleDeg = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI;
        const deltaDeg = curAngleDeg - (dragState.startPointerAngleDeg ?? curAngleDeg);
        let nextDeg = dragState.origRotationDeg + deltaDeg;
        if (ev.shiftKey) {
          nextDeg = Math.round(nextDeg / 15) * 15;
        } else {
          const normalized = normalizeRotationDeg(nextDeg);
          for (const cardinal of [-180, -90, 0, 90, 180]) {
            if (Math.abs(normalized - cardinal) <= 2.2) {
              nextDeg = cardinal;
              break;
            }
          }
        }
        onUpdateElement(dragState.elementId, {
          rotationDeg: normalizeRotationDeg(nextDeg),
        });
        return;
      }

      const rawDxMm = (ev.clientX - dragState.startClientX) / pxPerMm;
      const rawDyMm = (ev.clientY - dragState.startClientY) / pxPerMm;

      if (dragState.mode === "move") {
        const rawX = dragState.origX + rawDxMm;
        const rawY = dragState.origY + rawDyMm;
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
          },
        );

        setActiveGuides(snapped.guides);
        onUpdateElement(dragState.elementId, {
          xMm: Math.max(-10, Math.min(paper.widthMm - 4, snapped.xMm)),
          yMm: Math.max(-10, Math.min(paper.heightMm - 4, snapped.yMm)),
        });
        return;
      }

      // Resize mode (Figma/Canva fluid resize, rotation-aware, Alt = center, Shift = toggle ratio)
      const h = dragState.handle ?? "se";
      const rotRad = (dragState.origRotationDeg * Math.PI) / 180;
      const dxMm = rawDxMm * Math.cos(rotRad) + rawDyMm * Math.sin(rotRad);
      const dyMm = -rawDxMm * Math.sin(rotRad) + rawDyMm * Math.cos(rotRad);

      const minW = 4;
      const minH = dragState.elementType === "line" ? 1.5 : 4;
      const origCx = dragState.origX + dragState.origW / 2;
      const origCy = dragState.origY + dragState.origH / 2;
      const fromCenter = ev.altKey;

      const lockAspect =
        dragState.elementType === "image"
          ? dragState.keepAspect
            ? !ev.shiftKey
            : ev.shiftKey
          : ev.shiftKey && h.length === 2;

      let nextX = dragState.origX;
      let nextY = dragState.origY;
      let nextW = dragState.origW;
      let nextH = dragState.origH;

      if (lockAspect && dragState.origH > 0 && dragState.origW > 0) {
        const ratio = dragState.origW / dragState.origH;
        const mult = fromCenter ? 2 : 1;

        if (h === "e" || h === "w") {
          const sign = h === "e" ? 1 : -1;
          nextW = Math.max(minW, dragState.origW + mult * sign * dxMm);
          nextH = Math.max(minH, nextW / ratio);
          nextW = nextH * ratio;
          nextX = fromCenter
            ? origCx - nextW / 2
            : h === "w"
              ? dragState.origX + (dragState.origW - nextW)
              : dragState.origX;
          nextY = origCy - nextH / 2;
        } else if (h === "n" || h === "s") {
          const sign = h === "s" ? 1 : -1;
          nextH = Math.max(minH, dragState.origH + mult * sign * dyMm);
          nextW = Math.max(minW, nextH * ratio);
          nextH = nextW / ratio;
          nextY = fromCenter
            ? origCy - nextH / 2
            : h === "n"
              ? dragState.origY + (dragState.origH - nextH)
              : dragState.origY;
          nextX = origCx - nextW / 2;
        } else {
          const sx = h.includes("e") ? 1 : -1;
          const sy = h.includes("s") ? 1 : -1;
          const candW = Math.max(minW, dragState.origW + mult * sx * dxMm);
          const candH = Math.max(minH, dragState.origH + mult * sy * dyMm);
          const scaleW = candW / dragState.origW;
          const scaleH = candH / dragState.origH;
          const minScale = Math.max(minW / dragState.origW, minH / dragState.origH);
          const chosenScale = Math.max(
            minScale,
            Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH,
          );
          nextW = dragState.origW * chosenScale;
          nextH = dragState.origH * chosenScale;
          if (fromCenter) {
            nextX = origCx - nextW / 2;
            nextY = origCy - nextH / 2;
          } else {
            nextX = h.includes("w") ? dragState.origX + (dragState.origW - nextW) : dragState.origX;
            nextY = h.includes("n") ? dragState.origY + (dragState.origH - nextH) : dragState.origY;
          }
        }
      } else {
        if (fromCenter) {
          if (h.includes("e")) nextW = Math.max(minW, dragState.origW + 2 * dxMm);
          if (h.includes("w")) nextW = Math.max(minW, dragState.origW - 2 * dxMm);
          if (h.includes("s")) nextH = Math.max(minH, dragState.origH + 2 * dyMm);
          if (h.includes("n")) nextH = Math.max(minH, dragState.origH - 2 * dyMm);
          nextX = origCx - nextW / 2;
          nextY = origCy - nextH / 2;
        } else {
          if (h.includes("e")) nextW = Math.max(minW, dragState.origW + dxMm);
          if (h.includes("s")) nextH = Math.max(minH, dragState.origH + dyMm);
          if (h.includes("w")) {
            const clampedDx = Math.min(dxMm, dragState.origW - minW);
            nextX = dragState.origX + clampedDx;
            nextW = dragState.origW - clampedDx;
          }
          if (h.includes("n")) {
            const clampedDy = Math.min(dyMm, dragState.origH - minH);
            nextY = dragState.origY + clampedDy;
            nextH = dragState.origH - clampedDy;
          }
        }

        if (snapToGrid && !ev.altKey && spec.gridStepMm > 0 && dragState.origRotationDeg === 0) {
          const stepCm = mmToCm(spec.gridStepMm);
          const snapMmVal = (v: number) => cmToMm(snapValueToGridCm(mmToCm(v), stepCm, true));
          nextW = Math.max(spec.gridStepMm, snapMmVal(nextW));
          nextH = Math.max(minH, snapMmVal(nextH));
          if (h.includes("w")) nextX = snapMmVal(nextX);
          if (h.includes("n")) nextY = snapMmVal(nextY);
        }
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
  }, [
    dragState,
    pxPerMm,
    spec.elements,
    spec.gridStepMm,
    paper,
    snapToGrid,
    snapToGuides,
    onUpdateElement,
  ]);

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
      elementType: el.type,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: el.xMm,
      origY: el.yMm,
      origW: el.widthMm,
      origH: el.heightMm,
      origRotationDeg: el.type === "image" ? normalizeRotationDeg(el.rotationDeg) : 0,
      keepAspect: el.type === "image" ? el.keepAspectRatio : false,
    });
  };

  const startResize = (ev: React.PointerEvent, el: VisualPageElement, handle: ResizeHandle) => {
    ev.stopPropagation();
    if (el.locked) return;
    setDragState({
      mode: "resize",
      elementId: el.id,
      elementType: el.type,
      handle,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: el.xMm,
      origY: el.yMm,
      origW: el.widthMm,
      origH: el.heightMm,
      origRotationDeg: el.type === "image" ? normalizeRotationDeg(el.rotationDeg) : 0,
      keepAspect: el.type === "image" ? el.keepAspectRatio : false,
    });
  };

  const startRotate = (ev: React.PointerEvent, el: VisualImageElement) => {
    ev.stopPropagation();
    if (el.locked) return;
    const hostEl = ev.currentTarget.closest(".wq-vpage-el");
    const rect = hostEl?.getBoundingClientRect();
    const centerClientX = rect ? rect.left + rect.width / 2 : ev.clientX;
    const centerClientY = rect ? rect.top + rect.height / 2 : ev.clientY;
    const startPointerAngleDeg =
      (Math.atan2(ev.clientY - centerClientY, ev.clientX - centerClientX) * 180) / Math.PI;
    setDragState({
      mode: "rotate",
      elementId: el.id,
      elementType: el.type,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: el.xMm,
      origY: el.yMm,
      origW: el.widthMm,
      origH: el.heightMm,
      origRotationDeg: normalizeRotationDeg(el.rotationDeg),
      keepAspect: el.keepAspectRatio,
      centerClientX,
      centerClientY,
      startPointerAngleDeg,
    });
  };

  const handleResetNativeRatio = (el: VisualImageElement) => {
    const cacheKey = makePreviewKey(projectTexPath, el.src);
    const preview = imagePreviews[cacheKey];
    const ratio =
      preview && preview.naturalWidth > 0 && preview.naturalHeight > 0
        ? preview.naturalWidth / preview.naturalHeight
        : el.naturalAspectRatio;
    if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return;

    const cx = el.xMm + el.widthMm / 2;
    const cy = el.yMm + el.heightMm / 2;
    const maxSide = Math.max(el.widthMm, el.heightMm, 12);
    const fitted = fitSizeToAspectRatio(ratio, 1, maxSide, maxSide);
    onUpdateElement(el.id, {
      xMm: roundMm(Math.max(0, Math.min(paper.widthMm - fitted.widthMm, cx - fitted.widthMm / 2))),
      yMm: roundMm(Math.max(0, Math.min(paper.heightMm - fitted.heightMm, cy - fitted.heightMm / 2))),
      widthMm: fitted.widthMm,
      heightMm: fitted.heightMm,
      keepAspectRatio: true,
      naturalAspectRatio: ratio,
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

  const resolveSheetDropCoords = (clientX: number, clientY: number) => {
    const sheetEl = sheetRef?.current ?? localSheetRef.current;
    if (!sheetEl) {
      return { xMm: 20, yMm: 20, targetElementId: null as string | null };
    }
    const rect = sheetEl.getBoundingClientRect();
    let xMm = Math.max(0, Math.min(paper.widthMm, (clientX - rect.left) / pxPerMm));
    let yMm = Math.max(0, Math.min(paper.heightMm, (clientY - rect.top) / pxPerMm));
    if (snapToGrid && spec.gridStepMm > 0) {
      const stepCm = mmToCm(spec.gridStepMm);
      xMm = cmToMm(snapValueToGridCm(mmToCm(xMm), stepCm, true));
      yMm = cmToMm(snapValueToGridCm(mmToCm(yMm), stepCm, true));
    }
    let targetElementId: string | null = null;
    for (let i = spec.elements.length - 1; i >= 0; i--) {
      const el = spec.elements[i]!;
      if (
        el.type === "image" &&
        xMm >= el.xMm &&
        xMm <= el.xMm + el.widthMm &&
        yMm >= el.yMm &&
        yMm <= el.yMm + el.heightMm
      ) {
        targetElementId = el.id;
        break;
      }
    }
    return { xMm: roundMm(xMm), yMm: roundMm(yMm), targetElementId };
  };

  const acceptsImageDrag = (dt: DataTransfer | null): boolean => {
    if (!dt) return false;
    return (
      dt.types.includes("application/x-wathiqa-image") ||
      dt.types.includes("Files")
    );
  };

  // Floating mini-toolbar geometry for selected image
  const selectedImage =
    selectedElement?.type === "image" ? (selectedElement as VisualImageElement) : null;
  const selectedImageToolbarStyle = useMemo(() => {
    if (!selectedImage) return null;
    const centerX = (selectedImage.xMm + selectedImage.widthMm / 2) * pxPerMm;
    const topPx = selectedImage.yMm * pxPerMm;
    const bottomPx = (selectedImage.yMm + selectedImage.heightMm) * pxPerMm;
    const placeBelow = topPx < 62;
    const rawTop = placeBelow ? bottomPx + 14 : topPx - 58;
    const clampedTop = Math.max(6, Math.min(pageHeightPx - 36, rawTop));
    const approxWidth = 244;
    const clampedLeft = Math.max(
      6,
      Math.min(pageWidthPx - approxWidth - 6, centerX - approxWidth / 2),
    );
    return { left: clampedLeft, top: clampedTop };
  }, [selectedImage, pxPerMm, pageHeightPx, pageWidthPx]);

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
        ref={(el) => {
          localSheetRef.current = el;
          if (sheetRef) {
            sheetRef.current = el;
          }
        }}
        className={`wq-vpage-sheet${isSheetDragOver ? " is-drag-over" : ""}`}
        style={{
          width: pageWidthPx,
          height: pageHeightPx,
          background: spec.backgroundColor || "#FFFFFF",
        }}
        onDragOver={(ev) => {
          if (!onDropImageAt || !acceptsImageDrag(ev.dataTransfer)) return;
          ev.preventDefault();
          ev.dataTransfer.dropEffect = "copy";
          setIsSheetDragOver(true);
          const { targetElementId } = resolveSheetDropCoords(ev.clientX, ev.clientY);
          setDropTargetId(targetElementId);
        }}
        onDragLeave={(ev) => {
          if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) {
            setIsSheetDragOver(false);
            setDropTargetId(null);
          }
        }}
        onDrop={(ev) => {
          if (!onDropImageAt || !acceptsImageDrag(ev.dataTransfer)) return;
          ev.preventDefault();
          ev.stopPropagation();
          setIsSheetDragOver(false);
          setDropTargetId(null);
          const { xMm, yMm, targetElementId } = resolveSheetDropCoords(ev.clientX, ev.clientY);
          const projectImagePath = ev.dataTransfer.getData("application/x-wathiqa-image");
          if (projectImagePath) {
            onDropImageAt({ projectImagePath, xMm, yMm, targetElementId });
            return;
          }
          const files = Array.from(ev.dataTransfer.files ?? []).filter((f) =>
            f.type.startsWith("image/") || /\.(png|jpe?g|pdf|eps|webp|svg|gif)$/i.test(f.name),
          );
          files.forEach((file, idx) => {
            onDropImageAt({
              file,
              xMm: roundMm(Math.min(paper.widthMm - 10, xMm + idx * 10)),
              yMm: roundMm(Math.min(paper.heightMm - 10, yMm + idx * 6)),
              targetElementId: idx === 0 ? targetElementId : null,
            });
          });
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
          const imageEl = el.type === "image" ? el : null;
          const rotDeg = imageEl ? normalizeRotationDeg(imageEl.rotationDeg) : 0;
          const previewKey = imageEl && imageEl.src.trim()
            ? makePreviewKey(projectTexPath, imageEl.src)
            : "";
          const preview = previewKey ? imagePreviews[previewKey] : undefined;
          const previewFailed = previewKey ? Boolean(failedImageKeys[previewKey]) : false;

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
              className={`wq-vpage-el ${el.locked ? "is-locked" : "is-movable"}${isSelected ? " is-selected" : ""}${dropTargetId === el.id ? " is-drop-target" : ""}`}
              style={{
                left,
                top,
                width,
                height,
                zIndex: isSelected ? 70 : 10 + idx,
                transform: rotDeg !== 0 ? `rotate(${rotDeg}deg)` : undefined,
                transformOrigin: "center center",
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
              {imageEl && (
                <div
                  className={`wq-vpage-img-wrap${!imageEl.src || !preview ? " is-empty" : ""}`}
                  style={{
                    opacity: imageEl.opacity ?? 1,
                    ...(imageEl.borderColor && (imageEl.borderWidthPt ?? 0) > 0
                      ? {
                          border: `${Math.max(1, (imageEl.borderWidthPt ?? 1) * PT_TO_MM * pxPerMm)}px solid ${imageEl.borderColor}`,
                        }
                      : {}),
                    borderRadius:
                      imageEl.shape === "circle"
                        ? "50%"
                        : `${(imageEl.cornerRadiusMm ?? 0) * pxPerMm}px`,
                  }}
                >
                  {imageEl.src && preview?.url ? (
                    <img
                      src={preview.url}
                      alt={imageEl.label ?? "Logo"}
                      draggable={false}
                      className="wq-vpage-img"
                      style={{
                        objectFit: imageEl.keepAspectRatio ? "contain" : "fill",
                      }}
                    />
                  ) : (
                    <div
                      className="wq-vpage-img-placeholder"
                      style={{ fontSize: Math.max(9, 3.1 * pxPerMm) }}
                    >
                      <div className="wq-vpage-img-placeholder-title">
                        {imageEl.src
                          ? imageEl.src.split("/").pop()
                          : "Logo / Photo"}
                      </div>
                      <div
                        className="wq-vpage-img-placeholder-sub"
                        style={{ fontSize: Math.max(8, 2.4 * pxPerMm) }}
                      >
                        {imageEl.src && !previewFailed
                          ? "Chargement…"
                          : imageEl.src && previewFailed
                            ? "Introuvable · double-clic"
                            : "Double-clic pour choisir"}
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

              {/* Selected dimension badge + 8 resize handles + rotation handle */}
              {isSelected && (
                <>
                  <div className="wq-vpage-dim-badge">
                    {el.xMm.toFixed(1)}, {el.yMm.toFixed(1)} mm · {el.widthMm.toFixed(1)}×{el.heightMm.toFixed(1)} mm
                    {rotDeg !== 0 ? ` · ${rotDeg}°` : ""}
                  </div>
                  {!el.locked && (
                    <>
                      {imageEl && (
                        <>
                          <div className="wq-vpage-rotate-stem" />
                          <div
                            className="wq-vpage-rotate-handle"
                            title="Faire pivoter (Shift : pas de 15°)"
                            onPointerDown={(ev) => startRotate(ev, imageEl)}
                          />
                        </>
                      )}
                      {resizeHandleIds.map((hid) => (
                        <div
                          key={hid}
                          className={`wq-vpage-handle is-${hid}`}
                          onPointerDown={(ev) => startResize(ev, el, hid)}
                        />
                      ))}
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}

        {/* Floating Quick Mini-Toolbar for Selected Logo/Image */}
        {selectedImage && selectedImageToolbarStyle && !dragState && (
          <div
            className="wq-vpage-mini-toolbar"
            style={selectedImageToolbarStyle}
            onPointerDown={(ev) => ev.stopPropagation()}
          >
            {onPickImageForElement && (
              <button
                type="button"
                className="wq-vpage-mini-btn"
                title="Changer l'image / le logo"
                onClick={() => onPickImageForElement(selectedImage.id)}
              >
                <IconImage size={13} />
              </button>
            )}
            <button
              type="button"
              className="wq-vpage-mini-btn is-text"
              title="Restaurer le ratio natif du logo"
              disabled={
                !selectedImage.naturalAspectRatio &&
                !(
                  imagePreviews[makePreviewKey(projectTexPath, selectedImage.src)]
                    ?.naturalWidth
                )
              }
              onClick={() => handleResetNativeRatio(selectedImage)}
            >
              1:1
            </button>
            <button
              type="button"
              className="wq-vpage-mini-btn"
              title="Pivoter de +90°"
              disabled={Boolean(selectedImage.locked)}
              onClick={() =>
                onUpdateElement(selectedImage.id, {
                  rotationDeg: normalizeRotationDeg((selectedImage.rotationDeg ?? 0) + 90),
                })
              }
            >
              <IconRotateCw size={13} />
            </button>
            {onDuplicateElement && (
              <button
                type="button"
                className="wq-vpage-mini-btn"
                title="Dupliquer"
                onClick={() => onDuplicateElement(selectedImage)}
              >
                <IconCopy size={13} />
              </button>
            )}
            <button
              type="button"
              className={`wq-vpage-mini-btn${selectedImage.locked ? " is-active" : ""}`}
              title={selectedImage.locked ? "Déverrouiller" : "Verrouiller la position"}
              onClick={() =>
                onUpdateElement(selectedImage.id, { locked: !selectedImage.locked })
              }
            >
              {selectedImage.locked ? <IconLock size={13} /> : <IconUnlock size={13} />}
            </button>
            {onReorderElement && (
              <>
                <button
                  type="button"
                  className="wq-vpage-mini-btn"
                  title="Avancer d'un plan"
                  onClick={() => onReorderElement(selectedImage.id, 1)}
                >
                  <IconArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="wq-vpage-mini-btn"
                  title="Reculer d'un plan"
                  onClick={() => onReorderElement(selectedImage.id, -1)}
                >
                  <IconArrowDown size={13} />
                </button>
              </>
            )}
            <button
              type="button"
              className="wq-vpage-mini-btn is-danger"
              title="Supprimer le logo"
              onClick={() => onDeleteElement(selectedImage.id)}
            >
              <IconTrash size={13} />
            </button>
          </div>
        )}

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
