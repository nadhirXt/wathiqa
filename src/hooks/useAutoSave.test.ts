import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateAutoSaveEligibility,
  hasExternalDiskConflict,
  MAX_LOCAL_DRAFT_BYTES,
} from "./useAutoSave.ts";

describe("Autosave silencieux (P0.1 — gardes corpus, conflit disque et brouillon local)", () => {
  it("refuse absolument l'autosave sur corpus/ ou si désactivé ou propre", () => {
    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: true,
        isDirty: true,
        isReadonlyCorpus: true,
        docPath: "/corpus/01.tex",
        contentByteLength: 200,
        isTauri: true,
      }),
      { action: "skip", reason: "readonly-corpus" },
    );

    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: false,
        isDirty: true,
        isReadonlyCorpus: false,
        docPath: "/proj/main.tex",
        contentByteLength: 200,
        isTauri: true,
      }),
      { action: "skip", reason: "disabled" },
    );

    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: true,
        isDirty: false,
        isReadonlyCorpus: false,
        docPath: "/proj/main.tex",
        contentByteLength: 200,
        isTauri: true,
      }),
      { action: "skip", reason: "clean" },
    );
  });

  it("sauvegarde sur disque en Tauri pour un fichier ouvert et en brouillon local pour un nouveau doc", () => {
    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: true,
        isDirty: true,
        isReadonlyCorpus: false,
        docPath: "/proj/main.tex",
        contentByteLength: 1024,
        isTauri: true,
      }),
      { action: "save-disk" },
    );

    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: true,
        isDirty: true,
        isReadonlyCorpus: false,
        docPath: "",
        contentByteLength: 1024,
        isTauri: true,
      }),
      { action: "save-local-draft" },
    );

    assert.deepEqual(
      evaluateAutoSaveEligibility({
        autosaveEnabled: true,
        isDirty: true,
        isReadonlyCorpus: false,
        docPath: "",
        contentByteLength: MAX_LOCAL_DRAFT_BYTES + 1,
        isTauri: true,
      }),
      { action: "skip", reason: "too-large" },
    );
  });

  it("détecte les conflits de modification externe sur disque via SHA-256", () => {
    assert.equal(hasExternalDiskConflict("abc123", "ABC123"), false);
    assert.equal(hasExternalDiskConflict("abc123", "def456"), true);
    assert.equal(hasExternalDiskConflict("", "def456"), false);
    assert.equal(hasExternalDiskConflict("abc123", null), false);
  });
});
