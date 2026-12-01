import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clientClickToPdfPoint,
  computeCenteredPageScrollTop,
  pdfRectToCssBox,
} from "./synctexClient.ts";

describe("Conversions géométriques SyncTeX (T1.6)", () => {
  it("convertit fidèlement un double-clic écran en points PDF selon le zoom", () => {
    const pt = clientClickToPdfPoint(300, 450, 1.5);
    assert.deepEqual(pt, { xPt: 200, yPt: 300 });
  });

  it("calcule la boîte CSS de surlignage et le centrage vertical dans le PDF", () => {
    const css = pdfRectToCssBox(
      { page: 2, xPt: 70, yPt: 200, widthPt: 400, heightPt: 12 },
      1.25,
    );
    assert.equal(css.left, 85); // round(70 * 1.25) - 3 = 88 - 3
    assert.equal(css.top, 248); // round(200 * 1.25) - 2 = 250 - 2
    assert.equal(css.width, 506);

    const scrollTop = computeCenteredPageScrollTop(900, css.top, css.height, 600, 2600);
    // Centre = 900 + 248 + 9.5 = 1157.5 -> 1157.5 - 300 = 858
    assert.equal(scrollTop, 858);
  });
});
