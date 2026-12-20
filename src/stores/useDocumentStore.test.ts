import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createInitialTexDocument,
  DEFAULT_DOCUMENT_TEMPLATE,
  useDocumentStore,
} from "./useDocumentStore.ts";
import type { TexDocument } from "../fsClient.ts";

function makeFileDoc(path: string, content: string): TexDocument {
  const fileName = path.split("/").pop() ?? "doc.tex";
  return {
    ...createInitialTexDocument(fileName, content),
    path,
    fileName,
    sha256: `sha-${fileName}`,
  };
}

function resetStore() {
  const initial = createInitialTexDocument();
  useDocumentStore.setState({
    docSessionId: 1,
    openTabs: [
      {
        id: "tab-reset",
        doc: initial,
        savedContent: DEFAULT_DOCUMENT_TEMPLATE,
        isDirty: true,
        outline: useDocumentStore.getState().outline,
        cursor: { line: 1, column: 1, direction: "ltr" },
        bilingualMode: "auto",
        arabicDigits: "western",
        ephemeralVisualPages: {},
        ephemeralVisualSpecs: {},
      },
    ],
    activeTabId: "tab-reset",
    pinnedRootPath: null,
    doc: initial,
    savedContent: DEFAULT_DOCUMENT_TEMPLATE,
    isDirty: true,
  });
}

describe("useDocumentStore multi-onglets (Lot P1)", () => {
  beforeEach(resetStore);

  it("remplace l'onglet vierge initial à la première ouverture de fichier", () => {
    const store = useDocumentStore.getState();
    const res = store.openOrFocusTab(
      makeFileDoc("/proj/main.tex", "\\documentclass{report}\n\\chapter{A}"),
    );
    const after = useDocumentStore.getState();
    assert.equal(res.alreadyOpen, false);
    assert.equal(after.openTabs.length, 1);
    assert.equal(after.doc.path, "/proj/main.tex");
    assert.equal(after.isDirty, false);
  });

  it("ouvre 3 onglets, isole contenu/dirty/cursor/outline et synchronise la racine", () => {
    const store = useDocumentStore.getState();
    const t1 = store.openOrFocusTab(
      makeFileDoc("/proj/main.tex", "\\documentclass{report}\n\\chapter{Un}"),
    );
    const t2 = store.openOrFocusTab(
      makeFileDoc("/proj/chapters/ch1.tex", "% !TEX root = ../main.tex\n\\section{S1}"),
    );
    const t3 = store.openOrFocusTab(
      makeFileDoc("/proj/chapters/ch2.tex", "\\section{S2}"),
    );

    assert.equal(useDocumentStore.getState().openTabs.length, 3);
    assert.equal(useDocumentStore.getState().activeTabId, t3.tabId);

    // Modifier t3 et déplacer le curseur
    store.setDoc((prev) => ({ ...prev, content: "\\section{S2 modifié}" }));
    store.setCursor({ line: 12, column: 4, direction: "ltr" });
    assert.equal(useDocumentStore.getState().isDirty, true);

    // Revenir sur t1
    store.switchTab(t1.tabId);
    const onT1 = useDocumentStore.getState();
    assert.equal(onT1.doc.path, "/proj/main.tex");
    assert.equal(onT1.isDirty, false);
    assert.equal(onT1.cursor.line, 1);
    assert.equal(onT1.outline.headings[0]?.title, "Un");

    // Refocus sur t3 déjà ouvert et sale -> ne doit PAS écraser les modifications
    const refocus = store.openOrFocusTab(
      makeFileDoc("/proj/chapters/ch2.tex", "\\section{Disque ancien}"),
    );
    assert.equal(refocus.alreadyOpen, true);
    assert.equal(refocus.tabId, t3.tabId);
    assert.equal(useDocumentStore.getState().doc.content, "\\section{S2 modifié}");
    assert.equal(useDocumentStore.getState().cursor.line, 12);
    assert.equal(useDocumentStore.getState().isDirty, true);

    // Vérifier que t2 est resté intact
    store.switchTab(t2.tabId);
    assert.equal(useDocumentStore.getState().doc.fileName, "ch1.tex");
    assert.equal(useDocumentStore.getState().isDirty, false);
  });

  it("gère fermeture d'onglet inactif, actif, et recrée un onglet vierge si dernier fermé", () => {
    const store = useDocumentStore.getState();
    const t1 = store.openOrFocusTab(
      makeFileDoc("/proj/a.tex", "\\section{A}"),
    );
    const t2 = store.openOrFocusTab(
      makeFileDoc("/proj/b.tex", "\\section{B}"),
    );
    const t3 = store.openOrFocusTab(
      makeFileDoc("/proj/c.tex", "\\section{C}"),
    );

    // Fermer onglet inactif t1 -> actif reste t3
    const c1 = store.closeTab(t1.tabId);
    assert.equal(c1.closed, true);
    assert.equal(c1.nextActiveTabId, t3.tabId);
    assert.equal(useDocumentStore.getState().openTabs.length, 2);

    // Fermer onglet actif t3 -> bascule sur t2
    const c3 = store.closeTab(t3.tabId);
    assert.equal(c3.closed, true);
    assert.equal(c3.nextActiveTabId, t2.tabId);
    assert.equal(useDocumentStore.getState().doc.path, "/proj/b.tex");

    // Fermer le dernier onglet t2 -> recrée un onglet vierge
    const c2 = store.closeTab(t2.tabId);
    assert.equal(c2.closed, true);
    assert.equal(useDocumentStore.getState().openTabs.length, 1);
    assert.equal(useDocumentStore.getState().doc.path, "");
    assert.equal(useDocumentStore.getState().doc.fileName, "sans-titre.tex");
  });

  it("met à jour un onglet sauvegardé en arrière-plan ou actif et gère pinnedRootPath", () => {
    const store = useDocumentStore.getState();
    const t1 = store.openOrFocusTab(
      makeFileDoc("/proj/main.tex", "\\documentclass{report}"),
    );
    store.setDoc((prev) => ({ ...prev, content: "\\documentclass{report}\n% edit" }));
    assert.equal(useDocumentStore.getState().isDirty, true);

    const t2 = store.openOrFocusTab(
      makeFileDoc("/proj/ch1.tex", "\\chapter{1}"),
    );

    // Sauvegarde de t1 en arrière-plan
    store.updateTabAfterSave(t1.tabId, {
      path: "/proj/main.tex",
      fileName: "main.tex",
      sha256: "new-sha",
      savedContent: "\\documentclass{report}\n% edit",
    });

    const savedT1 = useDocumentStore
      .getState()
      .openTabs.find((t) => t.id === t1.tabId)!;
    assert.equal(savedT1.isDirty, false);
    assert.equal(savedT1.doc.sha256, "new-sha");
    // L'onglet actif reste t2
    assert.equal(useDocumentStore.getState().activeTabId, t2.tabId);

    store.setPinnedRootPath("/proj/main.tex");
    assert.equal(useDocumentStore.getState().pinnedRootPath, "/proj/main.tex");
    store.setPinnedRootPath(null);
    assert.equal(useDocumentStore.getState().pinnedRootPath, null);
  });
});
