import type React from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { getUiDirection, UI_TRANSLATIONS } from "../i18n/index.ts";
import type { QuickGlobalPresetId } from "../panels/DocumentStyleCards.tsx";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore, type WorkspaceViewMode } from "../stores/useUiStore.ts";
import { IconSearch } from "./UiIcons.tsx";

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
  onImportDocx?: () => void;
  onExportDocx?: () => void;
  onInjectEssentialPackages?: () => void;
  onCleanAux?: () => Promise<void>;
  onSwitchWorkspaceView?: (view: WorkspaceViewMode) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = memo(({
  onCompileFull,
  onSave,
  onInsertDisplayEquation,
  onApplyQuickPreset,
  onImportDocx,
  onExportDocx,
  onInjectEssentialPackages,
  onCleanAux,
  onSwitchWorkspaceView,
}) => {
  const {
    isOpen,
    uiLang,
    uiMode,
    setShowCommandPalette,
    setShowWelcomeScreen,
    setShowNewDocWizard,
    setShowTableEditor,
    setShowImageTool,
    openTikzStudio,
    setShowCoverPageStudio,
    openDocumentStyleCard,
    setUiMode,
    setUiLang,
    setShowPdfViewer,
    setShowMathSymbols,
    setShowProjectSearch,
    setShowHistoryModal,
    setShowCommentsPanel,
    setShowExportBundleModal,
    setShowGlossaryModal,
    setShowCodeWindow,
    setShowTexEnvModal,
    setShowBibManager,
  } = useUiStore(
    useShallow((s) => ({
      isOpen: s.showCommandPalette,
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      setShowCommandPalette: s.setShowCommandPalette,
      setShowWelcomeScreen: s.setShowWelcomeScreen,
      setShowNewDocWizard: s.setShowNewDocWizard,
      setShowTableEditor: s.setShowTableEditor,
      setShowImageTool: s.setShowImageTool,
      openTikzStudio: s.openTikzStudio,
      setShowCoverPageStudio: s.setShowCoverPageStudio,
      openDocumentStyleCard: s.openDocumentStyleCard,
      setUiMode: s.setUiMode,
      setUiLang: s.setUiLang,
      setShowPdfViewer: s.setShowPdfViewer,
      setShowMathSymbols: s.setShowMathSymbols,
      setShowProjectSearch: s.setShowProjectSearch,
      setShowHistoryModal: s.setShowHistoryModal,
      setShowCommentsPanel: s.setShowCommentsPanel,
      setShowExportBundleModal: s.setShowExportBundleModal,
      setShowGlossaryModal: s.setShowGlossaryModal,
      setShowCodeWindow: s.setShowCodeWindow,
      setShowTexEnvModal: s.setShowTexEnvModal,
      setShowBibManager: s.setShowBibManager,
    })),
  );
  const setDroppedImages = useDocumentStore((s) => s.setDroppedImages);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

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
        id: "open-bib-manager",
        label: uiLang === "ar" ? "مدير المراجع (.bib / DOI / ISBN / Zotero)" : uiLang === "en" ? "Bibliography Manager (.bib / DOI / ISBN / Zotero)" : "Gestionnaire de bibliographie (.bib / DOI / ISBN / Zotero)",
        category: catInsert,
        keywords: ["bib", "bibtex", "bibliography", "bibliographie", "cite", "citation", "doi", "isbn", "zotero", "apa", "ieee", "مراجع", "اقتباس"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowBibManager(true);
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
        label: t.compileAndViewF5,
        category: catDoc,
        shortcut: "F5 / F7",
        keywords: ["pdf", "compile", "compiler", "preview", "aperçu", "f5", "f7", "معاينة", "ترجمة"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowPdfViewer(true);
          void onCompileFull();
        },
      },
      {
        id: "view-word",
        label: t.viewWordFull,
        category: catInterface,
        keywords: ["word", "visuel", "visual", "full", "بصري"],
        run: () => {
          setShowWelcomeScreen(false);
          setUiMode("pro");
          onSwitchWorkspaceView?.("visual-word");
        },
      },
      {
        id: "view-code-split",
        label: `${t.viewCodePdf} (50/50)`,
        category: catInterface,
        keywords: ["split", "code", "pdf", "texstudio", "50/50", "تقسيم"],
        run: () => {
          setShowWelcomeScreen(false);
          setUiMode("pro");
          onSwitchWorkspaceView?.("code-split");
        },
      },
      {
        id: "view-pdf-full",
        label: t.viewPdfFull,
        category: catInterface,
        keywords: ["pdf", "full", "plein", "كامل"],
        run: () => {
          setShowWelcomeScreen(false);
          setUiMode("pro");
          onSwitchWorkspaceView?.("pdf-full");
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
        id: "import-docx",
        label: t.welcomeImportDocxBtn,
        category: catDoc,
        keywords: ["docx", "word", "import", "importer", "convert", "استيراد", "وورد"],
        run: () => {
          onImportDocx?.();
        },
      },
      {
        id: "export-docx",
        label: t.exportDocxTitle,
        category: catDoc,
        keywords: ["docx", "word", "export", "exporter", "convert", "تصدير", "وورد"],
        run: () => {
          onExportDocx?.();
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
        id: "inject-essential-packages",
        label: t.ribbonEssentialPackagesBtn,
        category: catDoc,
        keywords: [
          "package",
          "packages",
          "usepackage",
          "academique",
          "academic",
          "préambule",
          "حزم",
        ],
        run: () => {
          onInjectEssentialPackages?.();
        },
      },
      {
        id: "project-search",
        label: t.projectSearchTitle,
        category: catDoc,
        shortcut: "Ctrl+Shift+F",
        keywords: ["search", "find", "rechercher", "grep", "projet", "label", "بحث"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowProjectSearch((v) => !v);
        },
      },
      {
        id: "open-comments",
        label: t.commentsPanelTitle,
        category: catDoc,
        shortcut: "Ctrl+Shift+C",
        keywords: ["comments", "commentaires", "review", "relecture", "notes", "تعليقات"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowCommentsPanel((v) => !v);
        },
      },
      {
        id: "export-bundle-zip",
        label: t.exportZipModalTitle,
        category: catDoc,
        keywords: ["zip", "export", "overleaf", "arxiv", "bundle", "archive", "تصدير"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowExportBundleModal(true);
        },
      },
      {
        id: "open-history",
        label: t.historyModalTitle,
        category: catDoc,
        shortcut: "Ctrl+Shift+H",
        keywords: ["history", "historique", "version", "diff", "snapshot", "autosave", "سجل"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowHistoryModal(true);
        },
      },
      {
        id: "open-glossary",
        label: t.glossaryModalTitle,
        category: catDoc,
        shortcut: "Ctrl+Shift+G",
        keywords: ["glossary", "glossaire", "acronym", "acronyme", "sigle", "acro", "مختصرات"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowGlossaryModal(true);
        },
      },
      {
        id: "open-academic-templates",
        label: t.welcomeAllTemplatesBtn,
        category: catDoc,
        keywords: ["ieee", "springer", "lncs", "elsevier", "acm", "pfe", "template", "modèle", "قالب"],
        run: () => {
          setShowWelcomeScreen(false);
          setShowNewDocWizard(true);
        },
      },
      {
        id: "clean-aux-files",
        label: t.cleanAuxBtn,
        category: catDoc,
        keywords: [
          "clean",
          "aux",
          "nettoyer",
          "auxiliaires",
          "purge",
          "log",
          "toc",
          "bbl",
          "تنظيف",
        ],
        run: () => {
          void onCleanAux?.();
        },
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
    onCleanAux,
    onCompileFull,
    onExportDocx,
    onImportDocx,
    onInjectEssentialPackages,
    onInsertDisplayEquation,
    onSave,
    onSwitchWorkspaceView,
    openDocumentStyleCard,
    openTikzStudio,
    setDroppedImages,
    setShowBibManager,
    setShowCodeWindow,
    setShowCommentsPanel,
    setShowCoverPageStudio,
    setShowExportBundleModal,
    setShowGlossaryModal,
    setShowHistoryModal,
    setShowImageTool,
    setShowMathSymbols,
    setShowNewDocWizard,
    setShowPdfViewer,
    setShowProjectSearch,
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

  // Regroupement par catégorie tout en conservant l'index global pour la navigation clavier
  const grouped = useMemo(() => {
    const groups: Array<{
      category: string;
      items: Array<{ cmd: PaletteCommand; flatIndex: number }>;
    }> = [];
    const byCat = new Map<string, Array<{ cmd: PaletteCommand; flatIndex: number }>>();
    filtered.forEach((cmd, flatIndex) => {
      let bucket = byCat.get(cmd.category);
      if (!bucket) {
        bucket = [];
        byCat.set(cmd.category, bucket);
        groups.push({ category: cmd.category, items: bucket });
      }
      bucket.push({ cmd, flatIndex });
    });
    return groups;
  }, [filtered]);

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

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-cmd-index="${selectedIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [isOpen, selectedIndex]);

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
          <span className="wq-cmd-search-icon" aria-hidden="true">
            <IconSearch size={16} />
          </span>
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
          <span className="wq-cmd-count">{filtered.length}</span>
          <kbd className="wq-kbd">Esc</kbd>
        </div>

        <div className="wq-cmd-list" ref={listRef} role="listbox">
          {filtered.length === 0 ? (
            <div className="wq-cmd-empty">{t.cmdPaletteEmpty}</div>
          ) : (
            grouped.map((group) => (
              <div key={group.category} className="wq-cmd-group">
                <div className="wq-cmd-group-heading">{group.category}</div>
                {group.items.map(({ cmd, flatIndex }) => (
                  <button
                    key={cmd.id}
                    type="button"
                    role="option"
                    aria-selected={flatIndex === selectedIndex}
                    data-cmd-index={flatIndex}
                    className={`wq-cmd-item ${flatIndex === selectedIndex ? "is-selected" : ""}`}
                    onMouseEnter={() => setSelectedIndex(flatIndex)}
                    onClick={() => executeCommand(cmd)}
                  >
                    <span className="wq-cmd-item-main">
                      <span className="wq-cmd-label">{cmd.label}</span>
                    </span>
                    {cmd.shortcut && (
                      <span className="wq-cmd-shortcut-keys" dir="ltr">
                        {cmd.shortcut.split("+").map((keyPart) => (
                          <kbd key={keyPart} className="wq-kbd">
                            {keyPart}
                          </kbd>
                        ))}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="wq-cmd-footer">
          <span>{t.cmdPaletteHint}</span>
          <span className="wq-cmd-footer-keys" dir="ltr">
            <kbd className="wq-kbd">↑↓</kbd>
            <kbd className="wq-kbd">↵</kbd>
            <kbd className="wq-kbd">Esc</kbd>
          </span>
        </div>
      </div>
    </div>
  );
});
