import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  filterPaletteCommands,
  type PaletteCommand,
} from "./commandPaletteFilter.ts";

describe("Palette de commandes Ctrl+K (R3)", () => {
  const sample: PaletteCommand[] = [
    {
      id: "insert-table",
      label: "Éditeur visuel de Tableaux",
      category: "Insertion",
      keywords: ["table", "tableau", "booktabs", "جدول"],
      run: () => {},
    },
    {
      id: "compile-pdf",
      label: "Aperçu PDF",
      category: "Document",
      shortcut: "F7",
      keywords: ["pdf", "compile", "f7", "معاينة"],
      run: () => {},
    },
    {
      id: "toggle-ui-mode",
      label: "Simple / Pro",
      category: "Interface",
      keywords: ["simple", "pro", "بسيط", "احترافي"],
      run: () => {},
    },
  ];

  it("filtre les commandes en FR, EN et AR (mots-clés et raccourcis)", () => {
    assert.equal(filterPaletteCommands(sample, "").length, 3);
    assert.deepEqual(
      filterPaletteCommands(sample, "جدول").map((c) => c.id),
      ["insert-table"],
    );
    assert.deepEqual(
      filterPaletteCommands(sample, "f7").map((c) => c.id),
      ["compile-pdf"],
    );
    assert.deepEqual(
      filterPaletteCommands(sample, "simple").map((c) => c.id),
      ["toggle-ui-mode"],
    );
    assert.equal(filterPaletteCommands(sample, "inexistant-xyz").length, 0);
  });
});
