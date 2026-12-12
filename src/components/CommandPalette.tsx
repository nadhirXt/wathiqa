import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import type { QuickGlobalPresetId } from "../panels/DocumentStyleCards.tsx";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

import {
  filterPaletteCommands,
  type PaletteCommand,
} from "./commandPaletteFilter.ts";

export { filterPaletteCommands, type PaletteCommand };

export interface CommandPaletteProps {
  onCompileFull: () => Promise<void>;
  onSave: () => Promise<void>;
  onInsertDisplayEquation: () => void;
  onApplyQuickPreset: (preset: QuickGlobalPresetId) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  onCompileFull,
  onSave,
  onInsertDisplayEquation,
  onApplyQuickPreset,
}) => {
  const isOpen = useUiStore((s) => s.showCommandPalette);
  const uiLang = useUiStore((s) => s.uiLang);
  const uiMode = useUiStore((s) => s.uiMode);
  const setShowCommandPalette = useUiStore((s) => s.setShowCommandPalette);
  const setShowWelcomeScreen = useUiStore((s) => s.setShowWelcomeScreen);
  const setShowTableEditor = useUiStore((s) => s.setShowTableEditor);
  const setShowImageTool = useUiStore((s) => s.setShowImageTool);
  const openTikzStudio = useUiStore((s) => s.openTikzStudio);
  const setShowCoverPageStudio = useUiStore((s) => s.setShowCoverPageStudio);
  const openDocumentStyleCard = useUiStore((s) => s.openDocumentStyleCard);
  const setUiMode = useUiStore((s) => s.setUiMode);
  const setUiLang = useUiStore((s) => s.setUiLang);
  const setShowPdfViewer = useUiStore((s) => s.setShowPdfViewer);
  const setShowMathSymbols = useUiStore((s) => s.setShowMathSymbols);
  const setShowCodeWindow = useUiStore((s) => s.setShowCodeWindow);
  const setShowTexEnvModal = useUiStore((s) => s.setShowTexEnvModal);
  const setDroppedImages = useDocumentStore((s) => s.setDroppedImages);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);

  const commands = useMemo<PaletteCommand[]>(() => {
    const catInsert = t.ribbonTabInsert;
    const catStyle = t.btnDocumentStyle;
    const catInterface = uiLang === "ar" ? "الواجهة" : uiLang === "en" ? "Interface" : "Interface";
    const catDoc = uiLang === "ar" ? "المستند" : uiLang === "en" ? "Document" : "Document";

    return [
      {
        id: "insert-table",
        label: t.tableModalTitle,
        category: catInsert,
        keywords: ["table", "tableau", "booktabs", "excel", "جدول"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowTableEditor(true);
        },
      },
      {
        id: "insert-image",
        label: t.imageModalTitle,
        category: catInsert,
        keywords: ["image", "figure", "photo", "png", "jpg", "صورة", "شكل"],
        run: () => {
          setShowWelcomeScreen(false);
          setDroppedImages([]);
          setShowImageTool(true);
        },
      },
      {
        id: "insert-equation",
        label: t.ribbonInsertDisplayMath,
        category: catInsert,
        keywords: ["equation", "math", "formule", "katex", "latex", "معادلة", "صيغة"],
        run: () => {
          setShowWelcomeScreen(false);
          onInsertDisplayEquation();
        },
      },
      {
        id: "open-math-symbols",
        label: t.mathPanelTitle,
        category: catInsert,
        shortcut: "Ctrl+Shift+M",
        keywords: ["math", "symboles", "symbols", "alpha", "integral", "fraction", "matrice", "رموز", "رياضيات"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowMathSymbols((v) => !v);
        },
      },
      {
        id: "insert-tikz",
        label: t.btnTikz,
        category: catInsert,
        keywords: ["tikz", "diagram", "schema", "schéma", "graph", "مخطط"],
        run: () => {
          setShowWelcomeScreen(false);
          openTikzStudio({ headingLevel: null, editTarget: null });
        },
      },
      {
        id: "open-cover",
        label: t.styleCardCoverBtn,
        category: catStyle,
        keywords: ["cover", "garde", "title", "page de garde", "غلاف"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowCoverPageStudio(true);
        },
      },
      {
        id: "style-academic",
        label: `${t.btnDocumentStyle} — ${t.stylePresetAcademic}`,
        category: catStyle,
        keywords: ["theme", "template", "academique", "academic", "modele", "أكاديمي", "قالب"],
        run: () => onApplyQuickPreset("academic"),
      },
      {
        id: "style-modern",
        label: `${t.btnDocumentStyle} — ${t.stylePresetModern}`,
        category: catStyle,
        keywords: ["theme", "moderne", "modern", "corporate", "عصري"],
        run: () => onApplyQuickPreset("modern"),
      },
      {
        id: "style-minimal",
        label: `${t.btnDocumentStyle} — ${t.stylePresetMinimal}`,
        category: catStyle,
        keywords: ["theme", "minimal", "minimaliste", "classic", "بسيط"],
        run: () => onApplyQuickPreset("minimal"),
      },
      {
        id: "style-arabic-rtl",
        label: `${t.btnDocumentStyle} — ${t.stylePresetArabicRtl}`,
        category: catStyle,
        keywords: ["arabic", "arabe", "rtl", "amiri", "عربي", "يمين"],
        run: () => onApplyQuickPreset("arabic-rtl"),
      },
      {
        id: "open-headings-style",
        label: t.styleCardHeadingsTitle,
        category: catStyle,
        keywords: ["headings", "titres", "numerotation", "chapters", "عناوين", "ترقيم"],
        run: () => openDocumentStyleCard("headings"),
      },
      {
        id: "toggle-ui-mode",
        label: `${t.uiModeSimple} / ${t.uiModePro} (${uiMode === "simple" ? "→ " + t.uiModePro : "→ " + t.uiModeSimple})`,
        category: catInterface,
        keywords: ["simple", "pro", "expert", "mode", "بسيط", "احترافي"],
        run: () => setUiMode(uiMode === "simple" ? "pro" : "simple"),
      },
      {
        id: "lang-fr",
        label: "Français (FR)",
        category: catInterface,
        keywords: ["fr", "french", "français", "langue", "فرنسية"],
        run: () => setUiLang("fr"),
      },
      {
        id: "lang-en",
        label: "English (EN)",
        category: catInterface,
        keywords: ["en", "english", "anglais", "language", "إنجليزية"],
        run: () => setUiLang("en"),
      },
      {
        id: "lang-ar",
        label: "العربية (AR · RTL)",
        category: catInterface,
        keywords: ["ar", "arabic", "arabe", "rtl", "عربي", "العربية"],
        run: () => setUiLang("ar"),
      },
      {
        id: "compile-pdf",
        label: t.btnPreviewPdf,
        category: catDoc,
        shortcut: "F7",
        keywords: ["pdf", "compile", "compiler", "preview", "aperçu", "f7", "معاينة", "ترجمة"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowPdfViewer(true);
          void onCompileFull();
        },
      },
      {
        id: "toggle-code",
        label: `${t.modeCode} LaTeX`,
        category: catDoc,
        shortcut: "Ctrl+Shift+E",
        keywords: ["code", "latex", "tex", "source", "codemirror", "شيفرة"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowCodeWindow((v) => !v);
        },
      },
      {
        id: "save-doc",
        label: t.btnSave,
        category: catDoc,
        shortcut: "Ctrl+S",
        keywords: ["save", "enregistrer", "sauvegarder", "حفظ"],
        run: () => {
          void onSave();
        },
      },
      {
        id: "welcome-screen",
        label: t.btnNew,
        category: catDoc,
        keywords: ["new", "nouveau", "welcome", "accueil", "template", "جديد"],
        run: () => setShowWelcomeScreen(true),
      },
      {
        id: "tex-env",
        label: t.texEnvModalTitle,
        category: catInterface,
        keywords: ["tex", "texlive", "miktex", "packages", "shell-escape", "بيئة"],
        run: () => setShowTexEnvModal(true),
      },
    ];
  }, [
    onApplyQuickPreset,
    onCompileFull,
    onInsertDisplayEquation,
    onSave,
    openDocumentStyleCard,
    openTikzStudio,
    setDroppedImages,
    setShowCodeWindow,
    setShowCoverPageStudio,
    setShowImageTool,
    setShowMathSymbols,
    setShowPdfViewer,
    setShowTableEditor,
    setShowTexEnvModal,
    setShowWelcomeScreen,
    setUiLang,
    setUiMode,
    t,
    uiLang,
    uiMode,
  ]);

  const filtered = useMemo(
    () => filterPaletteCommands(commands, query),
    [commands, query],
  );

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(0);
    }
  }, [filtered.length, selectedIndex]);

  if (!isOpen) {
    return null;
  }

  const executeCommand = (cmd: PaletteCommand) => {
    setShowCommandPalette(false);
    cmd.run();
  };

  return (
    <div
      className="wq-cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.btnCommandPalette}
      dir={dir}
      lang={uiLang}
      onClick={() => setShowCommandPalette(false)}
    >
      <div className="wq-cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="wq-cmd-input-row">
          <input
            ref={inputRef}
            type="text"
            className="wq-cmd-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((idx) =>
                  filtered.length === 0 ? 0 : (idx + 1) % filtered.length,
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((idx) =>
                  filtered.length === 0
                    ? 0
                    : (idx - 1 + filtered.length) % filtered.length,
                );
              } else if (e.key === "Enter" && filtered[selectedIndex]) {
                e.preventDefault();
                executeCommand(filtered[selectedIndex]!);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setShowCommandPalette(false);
              }
            }}
            placeholder={t.cmdPalettePlaceholder}
            aria-label={t.cmdPalettePlaceholder}
          />
          <kbd className="wq-kbd">Esc</kbd>
        </div>

        <ul className="wq-cmd-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="wq-cmd-empty">{t.cmdPaletteEmpty}</li>
          ) : (
            filtered.map((cmd, idx) => (
              <li key={cmd.id} role="option" aria-selected={idx === selectedIndex}>
                <button
                  type="button"
                  className={`wq-cmd-item ${idx === selectedIndex ? "is-selected" : ""}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeCommand(cmd)}
                >
                  <span className="wq-cmd-item-main">
                    <span className="wq-cmd-cat">{cmd.category}</span>
                    <span className="wq-cmd-label">{cmd.label}</span>
                  </span>
                  {cmd.shortcut && <kbd className="wq-kbd">{cmd.shortcut}</kbd>}
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="wq-cmd-footer">{t.cmdPaletteHint}</div>
      </div>
    </div>
  );
};
