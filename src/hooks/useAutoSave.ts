import { useEffect, useRef } from "react";
import {
  getFileSha256,
  isTauriRuntime,
  saveTexDocument,
} from "../fsClient.ts";
import { saveRecoveryDraft } from "../historyClient.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

export const AUTOSAVE_DISK_DEBOUNCE_MS = 1500;
export const MAX_LOCAL_DRAFT_BYTES = 2 * 1024 * 1024; // 2 Mo

export type AutoSaveDecision =
  | { action: "skip"; reason: "disabled" | "readonly-corpus" | "clean" | "too-large" }
  | { action: "save-disk" }
  | { action: "save-local-draft" };

/**
 * Décision pure et déterministe pour l'autosave (testable en Node 24 sans DOM).
 */
export function evaluateAutoSaveEligibility(params: {
  autosaveEnabled: boolean;
  isDirty: boolean;
  isReadonlyCorpus: boolean;
  docPath: string;
  contentByteLength: number;
  isTauri: boolean;
}): AutoSaveDecision {
  if (!params.autosaveEnabled) {
    return { action: "skip", reason: "disabled" };
  }
  if (params.isReadonlyCorpus) {
    return { action: "skip", reason: "readonly-corpus" };
  }
  if (!params.isDirty) {
    return { action: "skip", reason: "clean" };
  }
  if (params.docPath && params.isTauri) {
    return { action: "save-disk" };
  }
  if (params.contentByteLength > MAX_LOCAL_DRAFT_BYTES) {
    return { action: "skip", reason: "too-large" };
  }
  return { action: "save-local-draft" };
}

/**
 * Vérifie si le fichier sur disque a été modifié en externe depuis la dernière lecture/écriture.
 */
export function hasExternalDiskConflict(
  knownSha256: string,
  currentDiskSha256: string | null,
): boolean {
  if (!knownSha256 || !currentDiskSha256) return false;
  return knownSha256.toLowerCase() !== currentDiskSha256.toLowerCase();
}

/**
 * Hook d'autosave silencieux (1,5 s) sur disque (Tauri) + brouillon local (nouveaux docs).
 * - Ne sauvegarde JAMAIS dans `corpus/`.
 * - Vérifie le SHA-256 disque avant écriture pour éviter tout écrasement de modif externe/Git.
 * - Met à jour `savedContent` + `sha256` sans muter `doc.content` (zéro double compilation).
 */
export function useAutoSave(): void {
  const autosaveEnabled = useUiStore((s) => s.autosaveEnabled);
  const docPath = useDocumentStore((s) => s.doc.path);
  const docContent = useDocumentStore((s) => s.doc.content);
  const docFileName = useDocumentStore((s) => s.doc.fileName);
  const isDirty = useDocumentStore((s) => s.isDirty);
  const isReadonlyCorpus = useDocumentStore((s) => s.doc.isReadonlyCorpus);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const ui = useUiStore.getState();
    const contentByteLength = new TextEncoder().encode(docContent).byteLength;
    const decision = evaluateAutoSaveEligibility({
      autosaveEnabled,
      isDirty,
      isReadonlyCorpus,
      docPath,
      contentByteLength,
      isTauri: isTauriRuntime(),
    });

    if (decision.action === "skip") {
      if (decision.reason === "clean" && docPath && autosaveEnabled && !isReadonlyCorpus) {
        ui.setAutoSaveState("saved");
      } else if (decision.reason === "disabled" || decision.reason === "readonly-corpus") {
        ui.setAutoSaveState("idle");
      }
      return;
    }

    const timer = window.setTimeout(() => {
      if (inFlightRef.current) return;

      if (decision.action === "save-local-draft") {
        try {
          saveRecoveryDraft({
            path: docPath,
            fileName: docFileName,
            content: docContent,
          });
          useUiStore.getState().setAutoSaveState("draft");
        } catch {
          // Quota localStorage plein — ignoré silencieusement
        }
        return;
      }

      // Écriture silencieuse sur disque (Tauri)
      inFlightRef.current = true;
      useUiStore.getState().setAutoSaveState("saving");

      void (async () => {
        try {
          const store = useDocumentStore.getState();
          const current = store.doc;
          if (
            !current.path ||
            current.isReadonlyCorpus ||
            !store.isDirty ||
            current.path !== docPath
          ) {
            return;
          }

          // Garde anti-écrasement externe (Git / éditeur externe)
          const diskSha = await getFileSha256(current.path);
          if (hasExternalDiskConflict(current.sha256, diskSha)) {
            if (diskSha) {
              store.setExternalConflict(current.path, diskSha);
            }
            useUiStore.getState().setAutoSaveState("paused-conflict");
            return;
          }

          const snapshotContent = current.content;
          const saved = await saveTexDocument({
            path: current.path,
            content: snapshotContent,
            lineEnding: current.lineEnding,
            hasBom: current.hasBom,
          });

          const latest = useDocumentStore.getState();
          if (latest.doc.path === current.path) {
            latest.markActiveTabSynced(snapshotContent, saved.sha256);
          }
          useUiStore.getState().setAutoSaveState("saved");
        } catch {
          useUiStore.getState().setAutoSaveState("paused-conflict");
        } finally {
          inFlightRef.current = false;
        }
      })();
    }, AUTOSAVE_DISK_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [autosaveEnabled, docContent, docFileName, docPath, isDirty, isReadonlyCorpus]);
}
