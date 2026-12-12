import { useCallback, useMemo, useState } from "react";

export interface VectorPointCm {
  xCm: number;
  yCm: number;
}

export interface VectorDragSession {
  id: string;
  startClientX: number;
  startClientY: number;
  originXCm: number;
  originYCm: number;
}

export interface CanvasHistoryState<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
}

export interface UseVectorCanvasOptions<T> {
  initialState: T;
  gridStepCm?: number;
  snapToGrid?: boolean;
  maxHistory?: number;
  onChange?: (next: T) => void;
}

export interface UseVectorCanvasResult<T> {
  state: T;
  selectedIds: readonly string[];
  primarySelectedId: string | null;
  dragSession: VectorDragSession | null;
  canUndo: boolean;
  canRedo: boolean;
  selectOne: (id: string | null) => void;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  snapCm: (valueCm: number, bypassSnap?: boolean) => number;
  snapPoint: (xCm: number, yCm: number, bypassSnap?: boolean) => VectorPointCm;
  beginDrag: (session: VectorDragSession) => void;
  computeDraggedPositionCm: (
    clientX: number,
    clientY: number,
    pxPerCm: number,
    invertY?: boolean,
    bypassSnap?: boolean,
  ) => VectorPointCm | null;
  endDrag: () => void;
  commitState: (next: T) => void;
  undo: () => void;
  redo: () => void;
  resetHistory: (next: T) => void;
}

export function roundCanvasCm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function cmToMm(valueCm: number): number {
  return roundCanvasCm(valueCm * 10);
}

export function mmToCm(valueMm: number): number {
  return roundCanvasCm(valueMm / 10);
}

export function snapValueToGridCm(
  valueCm: number,
  gridStepCm: number,
  enabled: boolean,
): number {
  if (!enabled || gridStepCm <= 0) {
    return roundCanvasCm(valueCm);
  }
  return roundCanvasCm(Math.round(valueCm / gridStepCm) * gridStepCm);
}

export function snapPointCm(
  xCm: number,
  yCm: number,
  gridStepCm: number,
  enabled: boolean,
): VectorPointCm {
  return {
    xCm: snapValueToGridCm(xCm, gridStepCm, enabled),
    yCm: snapValueToGridCm(yCm, gridStepCm, enabled),
  };
}

export function clampCanvasBoundsCm(
  valueCm: number,
  minCm: number,
  maxCm: number,
): number {
  return roundCanvasCm(Math.max(minCm, Math.min(maxCm, valueCm)));
}

export function createCanvasHistory<T>(initialState: T): CanvasHistoryState<T> {
  return {
    past: [],
    present: initialState,
    future: [],
  };
}

export function pushCanvasHistory<T>(
  history: CanvasHistoryState<T>,
  nextState: T,
  maxHistory = 50,
): CanvasHistoryState<T> {
  const nextPast = [...history.past, history.present];
  const trimmedPast =
    nextPast.length > maxHistory
      ? nextPast.slice(nextPast.length - maxHistory)
      : nextPast;
  return {
    past: trimmedPast,
    present: nextState,
    future: [],
  };
}

export function undoCanvasHistory<T>(
  history: CanvasHistoryState<T>,
): CanvasHistoryState<T> {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoCanvasHistory<T>(
  history: CanvasHistoryState<T>,
): CanvasHistoryState<T> {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0]!;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * Cœur partagé des canvas vectoriels Wathiqa (`TikzSvgCanvas` & `VisualPageCanvas`) :
 * sélection simple/multiple, aimantation grille en cm, déplacement drag & drop,
 * et pile d'historique Annuler / Rétablir.
 */
export function useVectorCanvas<T>({
  initialState,
  gridStepCm = 0.5,
  snapToGrid = true,
  maxHistory = 50,
  onChange,
}: UseVectorCanvasOptions<T>): UseVectorCanvasResult<T> {
  const [history, setHistory] = useState<CanvasHistoryState<T>>(() =>
    createCanvasHistory(initialState),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragSession, setDragSession] = useState<VectorDragSession | null>(null);

  const primarySelectedId = useMemo(
    () => (selectedIds.length > 0 ? selectedIds[0]! : null),
    [selectedIds],
  );

  const selectOne = useCallback((id: string | null) => {
    setSelectedIds(id ? [id] : []);
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const snapCm = useCallback(
    (valueCm: number, bypassSnap = false) =>
      snapValueToGridCm(valueCm, gridStepCm, snapToGrid && !bypassSnap),
    [gridStepCm, snapToGrid],
  );

  const snapPoint = useCallback(
    (xCm: number, yCm: number, bypassSnap = false): VectorPointCm =>
      snapPointCm(xCm, yCm, gridStepCm, snapToGrid && !bypassSnap),
    [gridStepCm, snapToGrid],
  );

  const beginDrag = useCallback((session: VectorDragSession) => {
    setDragSession(session);
  }, []);

  const computeDraggedPositionCm = useCallback(
    (
      clientX: number,
      clientY: number,
      pxPerCm: number,
      invertY = false,
      bypassSnap = false,
    ): VectorPointCm | null => {
      if (!dragSession || pxPerCm <= 0) {
        return null;
      }
      const dxCm = (clientX - dragSession.startClientX) / pxPerCm;
      const dyCm = (clientY - dragSession.startClientY) / pxPerCm;
      const rawX = dragSession.originXCm + dxCm;
      const rawY = dragSession.originYCm + (invertY ? -dyCm : dyCm);
      return snapPoint(rawX, rawY, bypassSnap);
    },
    [dragSession, snapPoint],
  );

  const endDrag = useCallback(() => {
    setDragSession(null);
  }, []);

  const commitState = useCallback(
    (next: T) => {
      setHistory((prev) => pushCanvasHistory(prev, next, maxHistory));
      onChange?.(next);
    },
    [maxHistory, onChange],
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
      const next = undoCanvasHistory(prev);
      if (next !== prev) {
        onChange?.(next.present);
      }
      return next;
    });
  }, [onChange]);

  const redo = useCallback(() => {
    setHistory((prev) => {
      const next = redoCanvasHistory(prev);
      if (next !== prev) {
        onChange?.(next.present);
      }
      return next;
    });
  }, [onChange]);

  const resetHistory = useCallback((next: T) => {
    setHistory(createCanvasHistory(next));
  }, []);

  return {
    state: history.present,
    selectedIds,
    primarySelectedId,
    dragSession,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    selectOne,
    toggleSelect,
    clearSelection,
    snapCm,
    snapPoint,
    beginDrag,
    computeDraggedPositionCm,
    endDrag,
    commitState,
    undo,
    redo,
    resetHistory,
  };
}
