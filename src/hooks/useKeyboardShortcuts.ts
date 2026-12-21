import { useEffect } from "react";
import { useUiStore } from "../stores/useUiStore.ts";

export interface UseKeyboardShortcutsParams {
  onSave: () => Promise<void>;
  onSaveAs?: () => Promise<void>;
  onOpenFile?: () => Promise<void>;
  onCompileFull: () => Promise<void>;
}

export function useKeyboardShortcuts({
  onSave,
  onSaveAs,
  onOpenFile,
  onCompileFull,
}: UseKeyboardShortcutsParams): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const keyLower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        ui.stepPageZoom(0.1);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === "-") {
        e.preventDefault();
        ui.stepPageZoom(-0.1);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === "0") {
        e.preventDefault();
        ui.resetPageZoom();
        ui.resetUiScale();
      } else if ((e.ctrlKey || e.metaKey) && keyLower === "k") {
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
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "f") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowProjectSearch((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "h") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowHistoryModal((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "c") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowCommentsPanel((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "g") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowGlossaryModal((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && keyLower === "o" && onOpenFile) {
        e.preventDefault();
        void onOpenFile();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "s" && onSaveAs) {
        e.preventDefault();
        void onSaveAs();
      } else if ((e.ctrlKey || e.metaKey) && keyLower === "s") {
        e.preventDefault();
        void onSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        ui.setShowPdfViewer(true);
        void onCompileFull();
      } else if (e.key === "F5") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        if (ui.uiMode !== "pro" || ui.workspaceView === "visual-word") {
          ui.setShowPdfViewer(true);
        }
        void onCompileFull();
      } else if (e.key === "F7") {
        e.preventDefault();
        ui.setShowWelcomeScreen(false);
        if (
          ui.uiMode === "pro" &&
          (ui.workspaceView === "code-split" ||
            ui.workspaceView === "pdf-full")
        ) {
          void onCompileFull();
        } else {
          const next = !ui.showPdfViewer;
          ui.setShowPdfViewer(next);
          if (next) {
            void onCompileFull();
          }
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
  }, [onCompileFull, onOpenFile, onSave, onSaveAs]);
}
