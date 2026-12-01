import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampZoom,
  computeFitWidthScale,
  computeReloadedScrollPosition,
  computeZoomedScrollPosition,
  type ScrollSnapshot,
} from "./scrollAnchor.ts";

describe("Conservation du zoom et du défilement PDF (T1.4)", () => {
  it("borne proprement le niveau de zoom entre 40 % et 300 %", () => {
    assert.equal(clampZoom(0.1), 0.4);
    assert.equal(clampZoom(1.256), 1.26);
    assert.equal(clampZoom(5.0), 3.0);
  });

  it("calcule l'échelle Ajuster à la largeur", () => {
    // 632px disponibles - 32px marges = 600px / page A4 595pt ≈ 1.01
    assert.equal(computeFitWidthScale(632, 595, 32), 1.01);
  });

  it("conserve au pixel près la position de défilement lors d'une recompilation", () => {
    const snap: ScrollSnapshot = {
      scrollTop: 1480,
      scrollLeft: 24,
      scrollHeight: 4200,
      scrollWidth: 900,
      clientHeight: 800,
      clientWidth: 620,
    };

    // Même hauteur de document -> conservation stricte au pixel près
    const same = computeReloadedScrollPosition(snap, 4200, 900);
    assert.deepEqual(same, { scrollTop: 1480, scrollLeft: 24 });

    // Si le document raccourcit, borne proprement sans remonter à 0
    const shorter = computeReloadedScrollPosition(snap, 2000, 620);
    assert.deepEqual(shorter, { scrollTop: 1200, scrollLeft: 0 });
  });

  it("garde le centre de lecture stable lors d'un zoom avant ou arrière", () => {
    const snap: ScrollSnapshot = {
      scrollTop: 600,
      scrollLeft: 0,
      scrollHeight: 2000,
      scrollWidth: 600,
      clientHeight: 800,
      clientWidth: 600,
    };
    // Centre initial Y = 600 + 400 = 1000 ; à zoom x1.5 -> centre = 1500 -> scrollTop = 1100
    const zoomed = computeZoomedScrollPosition(snap, 1.0, 1.5, 3000, 900);
    assert.equal(zoomed.scrollTop, 1100);
  });
});
