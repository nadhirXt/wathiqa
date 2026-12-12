import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampCanvasBoundsCm,
  cmToMm,
  createCanvasHistory,
  mmToCm,
  pushCanvasHistory,
  redoCanvasHistory,
  roundCanvasCm,
  snapPointCm,
  snapValueToGridCm,
  undoCanvasHistory,
} from "./useVectorCanvas.ts";

describe("Cœur partagé de Canvas vectoriel (useVectorCanvas — R2)", () => {
  it("aimante proprement les coordonnées en cm et convertit cm <-> mm sans dérive", () => {
    assert.equal(snapValueToGridCm(1.74, 0.5, true), 1.5);
    assert.equal(snapValueToGridCm(1.76, 0.5, true), 2);
    assert.equal(snapValueToGridCm(1.746, 0.5, false), 1.75);
    assert.deepEqual(snapPointCm(2.38, -1.24, 0.5, true), { xCm: 2.5, yCm: -1 });
    assert.equal(cmToMm(2.5), 25);
    assert.equal(mmToCm(25), 2.5);
    assert.equal(clampCanvasBoundsCm(30, 0.4, 24), 24);
    assert.equal(roundCanvasCm(1.236), 1.24);
  });

  it("gère la pile undo/redo bornée et vide le futur après une nouvelle édition", () => {
    let h = createCanvasHistory({ x: 0 });
    h = pushCanvasHistory(h, { x: 1 }, 2);
    h = pushCanvasHistory(h, { x: 2 }, 2);
    h = pushCanvasHistory(h, { x: 3 }, 2);
    assert.equal(h.past.length, 2);
    assert.deepEqual(h.present, { x: 3 });

    h = undoCanvasHistory(h);
    assert.deepEqual(h.present, { x: 2 });
    assert.equal(h.future.length, 1);

    h = redoCanvasHistory(h);
    assert.deepEqual(h.present, { x: 3 });
    assert.equal(h.future.length, 0);

    h = undoCanvasHistory(h);
    h = pushCanvasHistory(h, { x: 99 }, 2);
    assert.deepEqual(h.present, { x: 99 });
    assert.equal(h.future.length, 0);
  });
});
