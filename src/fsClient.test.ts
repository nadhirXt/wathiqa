import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parentDirectoryOf } from "./fsClient.ts";

describe("Utilitaires de chemins Frontend (T1.1)", () => {
  it("calcule proprement le dossier parent Unix et Windows", () => {
    assert.equal(parentDirectoryOf("/home/nadhir/projet/main.tex"), "/home/nadhir/projet");
    assert.equal(parentDirectoryOf("/home/nadhir/projet/"), "/home/nadhir");
    assert.equal(parentDirectoryOf("/racine"), "/");
    assert.equal(parentDirectoryOf("C:\\Users\\nadhir\\doc.tex"), "C:/Users/nadhir");
  });
});
