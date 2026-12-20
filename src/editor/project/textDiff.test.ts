import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collapseUnchangedContext, computeLineDiff } from "./textDiff.ts";

describe("textDiff (Lot F1 — Historique & diff visuel)", () => {
  it("gère textes vides et textes identiques", () => {
    const empty = computeLineDiff("", "");
    assert.equal(empty.lines.length, 0);
    assert.equal(empty.addedCount, 0);
    assert.equal(empty.removedCount, 0);

    const same = computeLineDiff("a\nb\nc", "a\nb\nc");
    assert.equal(same.addedCount, 0);
    assert.equal(same.removedCount, 0);
    assert.equal(same.unchangedCount, 3);
    assert.deepEqual(collapseUnchangedContext(same.lines, 2), []);
  });

  it("détecte ajouts, suppressions et modifications au milieu avec numéros de lignes", () => {
    const oldTxt = "L1\nL2\nL3\nL4\nL5";
    const newTxt = "L1\nL2 mod\nL3\nL3bis\nL4\nL5";
    const diff = computeLineDiff(oldTxt, newTxt);
    assert.equal(diff.removedCount, 1);
    assert.equal(diff.addedCount, 2);
    assert.equal(diff.unchangedCount, 4);

    assert.ok(
      diff.lines.some(
        (l) => l.type === "removed" && l.oldLine === 2 && l.text === "L2",
      ),
    );
    assert.ok(
      diff.lines.some(
        (l) => l.type === "added" && l.newLine === 2 && l.text === "L2 mod",
      ),
    );
    assert.ok(
      diff.lines.some(
        (l) => l.type === "added" && l.newLine === 4 && l.text === "L3bis",
      ),
    );
  });

  it("replie les grandes zones inchangées avec séparateurs skippedCount", () => {
    const oldArr = Array.from({ length: 20 }, (_, i) => `row-${i + 1}`);
    const newArr = [...oldArr];
    newArr[10] = "row-11-edited";
    const diff = computeLineDiff(oldArr.join("\n"), newArr.join("\n"));
    const collapsed = collapseUnchangedContext(diff.lines, 2);

    assert.equal(collapsed[0]?.kind, "separator");
    assert.equal(
      collapsed[collapsed.length - 1]?.kind,
      "separator",
    );
    const totalSkipped = collapsed
      .filter((e) => e.kind === "separator")
      .reduce((acc, e) => acc + e.skippedCount, 0);
    assert.ok(totalSkipped > 10);
  });
});
