import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  groupProjectSearchMatches,
  searchOpenTabsFallback,
} from "./projectSearchFallback.ts";

describe("projectSearchFallback (Lot P3)", () => {
  const tabs = [
    {
      doc: {
        path: "/proj/main.tex",
        fileName: "main.tex",
        content: "\\documentclass{report}\n\\label{sec:root}\n\\input{ch1}\n",
      },
    },
    {
      doc: {
        path: "/proj/chapters/ch1.tex",
        fileName: "ch1.tex",
        content: "\\chapter{Un}\n\\label{sec:ch1}\nVoir \\ref{sec:root}\n",
      },
    },
  ];

  it("trouve les occurrences insensibles/sensibles à la casse et groupe par fichier", () => {
    const res = searchOpenTabsFallback(tabs, "\\LABEL{", false);
    assert.equal(res.filesScanned, 2);
    assert.equal(res.matches.length, 2);
    assert.equal(res.truncated, false);

    const grouped = groupProjectSearchMatches(res.matches);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0]!.relativePath, "main.tex");
    assert.equal(grouped[1]!.matches[0]!.line, 2);

    const cs = searchOpenTabsFallback(tabs, "\\LABEL{", true);
    assert.equal(cs.matches.length, 0);
  });

  it("plafonne à 500 résultats et marque truncated", () => {
    const big = [
      {
        doc: {
          path: "/proj/big.tex",
          fileName: "big.tex",
          content: "match\n".repeat(600),
        },
      },
    ];
    const res = searchOpenTabsFallback(big, "match", false);
    assert.equal(res.matches.length, 500);
    assert.equal(res.truncated, true);
  });
});
