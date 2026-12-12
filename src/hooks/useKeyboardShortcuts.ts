import { useEffect } from "react";
import { useUiStore } from "../stores/useUiStore.ts";

export interface UseKeyboardShortcutsParams {
  onSave: () => Promise<void>;
  onCompileFull: () => Promise<void>;
}

export function useKeyboardShortcuts({
  onSave,
  onCompileFull,
}: UseKeyboardShortcutsParams): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const keyLower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && keyLower === "k") {
        e.preventDefault();
        ui.setShowCommandPalette((prev) => !prev);
      } else if (e.key === "Escape" && ui.showCommandPalette) {
        e.preventDefault();
        ui.setShowCommandPalette(false);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "e") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowCodeWindow((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "m") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowMathSymbols((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && keyLower === "s") {
        e.preventDefault();
        void onSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowPdfViewer(true);
        void onCompileFull();
      } else if (e.key === "F7") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        const next = !ui.showPdfViewer;
        ui.setShowPdfViewer(next);
        if (next) {
          void onCompileFull();
        }
      } else if (
        e.key === "Escape" &&
        ui.showPdfViewer &&
        ui.pdfViewerFullscreen
      ) {
        e.preventDefault();
        ui.setPdfViewerFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCompileFull, onSave]);
}
