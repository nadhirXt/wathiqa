import React, { useEffect, useMemo, useState } from "react";
import {
  centerElementBetweenTwo,
  createVisualPageTemplate,
  ensureVisualPageInputInDocument,
  getPaperDimensionsMm,
  getVisualPageTexRelPath,
  LATEX_ORIGINAL_MAIN_FONT,
  sanitizeVisualPageId,
  transpileVisualPageToLatex,
  type VisualBoxElement,
  type VisualImageElement,
  type VisualLineElement,
  type VisualPageElement,
  type VisualPagePaperFormat,
  type VisualPageSpec,
  type VisualPageTemplateId,
  type VisualRawLatexElement,
  type VisualTextElement,
} from "../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import { FontPickerDropdown } from "../components/FontPickerDropdown.tsx";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconArrowDown,
  IconArrowUp,
  IconClose,
  IconCode,
  IconCopy,
  IconCoverPage,
  IconDistributeH,
  IconFileText,
  IconGrid,
  IconLayers,
  IconMagnet,
  IconPlus,
  IconSave,
  IconTrash,
} from "../components/UiIcons.tsx";
import { VisualPageCanvas } from "../components/VisualPageCanvas.tsx";
import {
  importProjectImage,
  isTauriRuntime,
  type DirEntryItem,
} from "../fsClient.ts";
import { getUiDirection, type UiLang } from "../i18n/translations.ts";
import {
  deleteProjectVisualPage,
  listProjectVisualPages,
  saveProjectVisualPage,
} from "../visualPageClient.ts";

export interface CoverPageStudioModalProps {
  isOpen: boolean;
  projectTexPath: string | null;
  currentTexContent: string;
  isReadonlyCorpus: boolean;
  folderImages: DirEntryItem[];
  installedFonts: readonly string[];
  arabicFonts: readonly string[];
  uiLang?: UiLang;
  onApplyDocumentTex: (
    nextTex: string,
    statusMessage: string,
    ephemeralPage?: { relPath: string; generatedLatex: string; spec: VisualPageSpec }
  ) => void;
  onClose: () => void;
}

function makeElementId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export const CoverPageStudioModal: React.FC<CoverPageStudioModalProps> = ({
  isOpen,
  projectTexPath,
  currentTexContent,
  isReadonlyCorpus,
  folderImages,
  installedFonts,
  arabicFonts,
  uiLang = "fr",
  onApplyDocumentTex,
  onClose,
}) => {
  const dir = getUiDirection(uiLang);

  const [pages, setPages] = useState<VisualPageSpec[]>(() => [
    createVisualPageTemplate("pfe-dual-logo"),
  ]);
  const [activePageId, setActivePageId] = useState<string>("cover");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(0.9);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [snapToGuides, setSnapToGuides] = useState<boolean>(true);
  const [showLatexPreview, setShowLatexPreview] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [importPathInput, setImportPathInput] = useState<string>("");

  // Load saved pages when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg(null);
    setStatusMsg(null);
    void listProjectVisualPages(projectTexPath)
      .then((res) => {
        if (cancelled) return;
        setPages(res.pages);
        const firstId = res.pages[0]?.id ?? "cover";
        setActivePageId(firstId);
        setSelectedId(res.pages[0]?.elements[0]?.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, projectTexPath]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0]!,
    [pages, activePageId]
  );

  const selectedElement = useMemo(
    () => activePage?.elements.find((e) => e.id === selectedId) ?? null,
    [activePage, selectedId]
  );

  const generatedLatexPreview = useMemo(
    () => (showLatexPreview && activePage ? transpileVisualPageToLatex(activePage) : ""),
    [showLatexPreview, activePage]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !activePage) return null;

  const updateActivePage = (updater: (prev: VisualPageSpec) => VisualPageSpec) => {
    setPages((list) =>
      list.map((p) => (p.id === activePage.id ? updater(p) : p))
    );
  };

  const handleUpdateElement = (id: string, patch: Partial<VisualPageElement>) => {
    updateActivePage((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        el.id === id ? ({ ...el, ...patch } as VisualPageElement) : el
      ),
    }));
  };

  const handleDeleteElement = (id: string) => {
    updateActivePage((prev) => ({
      ...prev,
      elements: prev.elements.filter((el) => el.id !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  };

  const handleDuplicateElement = (el: VisualPageElement) => {
    const copy: VisualPageElement = {
      ...el,
      id: makeElementId(el.type),
      xMm: Math.min(getPaperDimensionsMm(activePage.paperFormat).widthMm - 10, el.xMm + 6),
      yMm: Math.min(getPaperDimensionsMm(activePage.paperFormat).heightMm - 10, el.yMm + 6),
      label: el.label ? `${el.label} (copie)` : undefined,
    };
    updateActivePage((prev) => ({ ...prev, elements: [...prev.elements, copy] }));
    setSelectedId(copy.id);
  };

  const handleReorderElement = (id: string, delta: -1 | 1) => {
    updateActivePage((prev) => {
      const idx = prev.elements.findIndex((e) => e.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= prev.elements.length) return prev;
      const next = [...prev.elements];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved!);
      return { ...prev, elements: next };
    });
  };

  const handleAddElement = (kind: VisualPageElement["type"]) => {
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const id = makeElementId(kind);
    let created: VisualPageElement;

    if (kind === "image") {
      created = {
        id,
        type: "image",
        label: "Logo / Photo",
        xMm: 20,
        yMm: 20,
        widthMm: 30,
        heightMm: 30,
        src: folderImages[0]?.name ? `figures/${folderImages[0].name}` : "",
        keepAspectRatio: true,
        opacity: 1,
      };
    } else if (kind === "text") {
      created = {
        id,
        type: "text",
        label: "Bloc de texte",
        xMm: Math.round(paper.widthMm / 2 - 50),
        yMm: 60,
        widthMm: 100,
        heightMm: 24,
        content: "Nouveau texte de page de garde",
        fontFamily: LATEX_ORIGINAL_MAIN_FONT,
        fontSizePt: 13,
        lineHeightFactor: 1.35,
        bold: false,
        italic: false,
        color: "#111827",
        align: "center",
        direction: uiLang === "ar" ? "rtl" : "ltr",
      };
    } else if (kind === "line") {
      created = {
        id,
        type: "line",
        label: "Séparateur",
        xMm: 25,
        yMm: 100,
        widthMm: paper.widthMm - 50,
        heightMm: 2,
        orientation: "horizontal",
        color: "#1E3A5F",
        thicknessPt: 1.2,
        style: "solid",
      };
    } else if (kind === "box") {
      created = {
        id,
        type: "box",
        label: "Cadre académique",
        xMm: 20,
        yMm: 110,
        widthMm: paper.widthMm - 40,
        heightMm: 40,
        fillColor: "#F8FAFC",
        fillOpacity: 1,
        borderColor: "#1E3A5F",
        borderWidthPt: 1,
        cornerRadiusMm: 0,
        borderStyle: "solid",
      };
    } else {
      created = {
        id,
        type: "rawLatex",
        label: "Bloc LaTeX libre",
        xMm: 40,
        yMm: 150,
        widthMm: 130,
        heightMm: 18,
        latex: "\\today",
        align: "center",
        color: "#1E3A5F",
        fontSizePt: 12,
      };
    }

    updateActivePage((prev) => ({
      ...prev,
      elements: [...prev.elements, created],
    }));
    setSelectedId(created.id);
  };

  const handleApplyTemplate = (templateId: VisualPageTemplateId) => {
    const next = createVisualPageTemplate(templateId, {
      id: activePage.id,
      name: activePage.name,
      role: activePage.role,
      paperFormat: activePage.paperFormat,
    });
    updateActivePage(() => next);
    setSelectedId(next.elements[0]?.id ?? null);
    setStatusMsg("Modèle appliqué sur la page courante.");
  };

  const handleCreateFreePage = () => {
    const idx = pages.length + 1;
    const baseId = sanitizeVisualPageId(`page-libre-${idx}`);
    const newPage = createVisualPageTemplate("blank", {
      id: baseId,
      name: `Page libre ${idx}`,
      role: "free",
      paperFormat: activePage.paperFormat,
    });
    setPages((prev) => [...prev, newPage]);
    setActivePageId(newPage.id);
    setSelectedId(null);
  };

  const handleDeleteActivePage = async () => {
    if (pages.length <= 1) return;
    try {
      await deleteProjectVisualPage({ projectTexPath, pageId: activePage.id });
    } catch {
      // Ignore if not saved on disk yet
    }
    const remaining = pages.filter((p) => p.id !== activePage.id);
    setPages(remaining);
    setActivePageId(remaining[0]!.id);
    setSelectedId(null);
  };

  const handleCenterOnPage = (axis: "h" | "v") => {
    if (!selectedElement) return;
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    if (axis === "h") {
      handleUpdateElement(selectedElement.id, {
        xMm: Math.round(((paper.widthMm - selectedElement.widthMm) / 2) * 100) / 100,
      });
    } else {
      handleUpdateElement(selectedElement.id, {
        yMm: Math.round(((paper.heightMm - selectedElement.heightMm) / 2) * 100) / 100,
      });
    }
  };

  /**
   * 1-click "Center between 2 logos/elements" (exact user request!)
   */
  const handleCenterBetweenTwoElements = () => {
    if (!selectedElement) return;
    const others = activePage.elements.filter((e) => e.id !== selectedElement.id);
    // Prefer two images (logos) first; fallback to two elements in the same horizontal band
    const images = others.filter((e) => e.type === "image");
    let pair: [VisualPageElement, VisualPageElement] | null = null;
    if (images.length >= 2) {
      const sorted = [...images].sort((a, b) => a.xMm - b.xMm);
      pair = [sorted[0]!, sorted[sorted.length - 1]!];
    } else {
      const sameBand = others
        .filter((o) => Math.abs(o.yMm - selectedElement.yMm) < 40)
        .sort((a, b) => a.xMm - b.xMm);
      if (sameBand.length >= 2) {
        pair = [sameBand[0]!, sameBand[sameBand.length - 1]!];
      }
    }
    if (!pair) {
      setErrorMsg("Ajoutez au moins 2 logos (ou 2 éléments sur la même ligne) pour centrer entre eux.");
      return;
    }
    setErrorMsg(null);
    const updated = centerElementBetweenTwo(selectedElement, pair[0], pair[1], true);
    handleUpdateElement(selectedElement.id, {
      xMm: updated.xMm,
      yMm: updated.yMm,
      widthMm: updated.widthMm,
    });
    setStatusMsg("Élément centré exactement entre les 2 logos/éléments.");
  };

  const handleImportImagePath = async (elementId: string, sourcePath: string) => {
    const trimmed = sourcePath.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    if (isTauriRuntime() && projectTexPath && !isReadonlyCorpus && (trimmed.startsWith("/") || /^[A-Za-z]:\\/.test(trimmed))) {
      try {
        const imported = await importProjectImage({
          projectTexPath,
          sourceImagePath: trimmed,
          copyToImagesDir: true,
        });
        handleUpdateElement(elementId, { src: imported.latexPath });
        setImportPathInput("");
        setStatusMsg(`Image importée : ${imported.latexPath}`);
        return;
      } catch (err) {
        setErrorMsg(String(err));
        return;
      }
    }
    handleUpdateElement(elementId, { src: trimmed });
    setImportPathInput("");
  };

  const handleSaveAndInsert = async (forceOverwriteManual = false) => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const relPath = getVisualPageTexRelPath(activePage.id);
      let generatedLatex = transpileVisualPageToLatex(activePage);
      if (!isReadonlyCorpus) {
        const res = await saveProjectVisualPage({
          projectTexPath,
          spec: activePage,
          forceOverwriteManual,
        });
        generatedLatex = res.generatedLatex;
      }

      const { tex, insertedInput, addedPackages } = ensureVisualPageInputInDocument(
        currentTexContent,
        activePage.id,
        activePage.role
      );

      const pkgNote =
        addedPackages.length > 0 ? ` (+ ${addedPackages.join(", ")})` : "";
      const insertNote = insertedInput
        ? `\\input{${relPath}} inséré${pkgNote}`
        : `Page mise à jour (${relPath})${pkgNote}`;

      onApplyDocumentTex(tex, insertNote, { relPath, generatedLatex, spec: activePage });
      setStatusMsg(insertNote);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label="Atelier Page de Garde et Pages Visuelles"
      className="wq-studio-backdrop"
    >
      {/* Top Studio Header Bar */}
      <div className="wq-studio-topbar">
        <div className="wq-studio-topbar-group">
          <strong className="wq-studio-title">
            <IconCoverPage size={16} />
            <span>Atelier Page de Garde &amp; Pages Visuelles</span>
          </strong>
          <span className="wq-studio-subtitle">
            Grille mm · Guides magnétiques · TikZ 1:1
          </span>
        </div>

        {/* Grid / Snap / Zoom controls */}
        <div className="wq-studio-topbar-group">
          <button
            type="button"
            aria-pressed={showGrid}
            className={`wq-studio-btn${showGrid ? " is-active" : ""}`}
            onClick={() => setShowGrid((v) => !v)}
          >
            <IconGrid size={14} />
            <span>Grille {showGrid ? "ON" : "OFF"}</span>
          </button>

          <select
            aria-label="Pas de la grille"
            value={activePage.gridStepMm}
            onChange={(e) =>
              updateActivePage((p) => ({ ...p, gridStepMm: Number(e.target.value) }))
            }
            className="wq-studio-select is-auto"
            title="Pas de la grille"
          >
            <option value={2}>2 mm</option>
            <option value={5}>5 mm</option>
            <option value={10}>10 mm</option>
          </select>

          <button
            type="button"
            aria-pressed={snapToGrid}
            className={`wq-studio-btn${snapToGrid ? " is-active" : ""}`}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            <IconMagnet size={14} />
            <span>Aimant grille</span>
          </button>

          <button
            type="button"
            aria-pressed={snapToGuides}
            className={`wq-studio-btn${snapToGuides ? " is-active" : ""}`}
            onClick={() => setSnapToGuides((v) => !v)}
          >
            <IconDistributeH size={14} />
            <span>Guides auto</span>
          </button>

          <select
            aria-label="Format de papier"
            value={activePage.paperFormat}
            onChange={(e) =>
              updateActivePage((p) => ({
                ...p,
                paperFormat: e.target.value as VisualPagePaperFormat,
              }))
            }
            className="wq-studio-select is-auto"
          >
            <option value="a4">A4 (210×297 mm)</option>
            <option value="letter">Letter (216×279 mm)</option>
          </select>

          <select
            aria-label="Zoom canevas"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="wq-studio-select is-auto"
            title="Zoom canevas"
          >
            <option value={0.7}>70%</option>
            <option value={0.9}>90%</option>
            <option value={1.0}>100%</option>
            <option value={1.2}>120%</option>
          </select>

          <button
            type="button"
            aria-pressed={showLatexPreview}
            className={`wq-studio-btn${showLatexPreview ? " is-active" : ""}`}
            onClick={() => setShowLatexPreview((v) => !v)}
          >
            <IconCode size={14} />
            <span>{showLatexPreview ? "Masquer LaTeX" : "Voir LaTeX"}</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAndInsert(false)}
            className="wq-studio-btn is-primary"
          >
            <IconSave size={14} />
            <span>{saving ? "Enregistrement…" : "Enregistrer & Insérer dans .tex"}</span>
          </button>

          <button
            type="button"
            className="wq-studio-btn"
            onClick={onClose}
            aria-label="Fermer l'atelier page de garde"
          >
            <IconClose size={14} />
            <span>Fermer</span>
          </button>
        </div>
      </div>

      {/* Status / Error banner */}
      {(statusMsg || errorMsg) && (
        <div
          role={errorMsg ? "alert" : "status"}
          className={`wq-studio-banner ${errorMsg ? "is-error" : "is-success"}`}
        >
          <span>{errorMsg ?? statusMsg}</span>
          {errorMsg?.includes("wathiqa-hash") && (
            <button
              type="button"
              className="wq-studio-btn is-sm is-danger"
              onClick={() => void handleSaveAndInsert(true)}
            >
              Forcer le remplacement
            </button>
          )}
        </div>
      )}

      {/* Main 3-column Studio Body */}
      <div className="wq-studio-body">
        {/* LEFT COLUMN: Pages, Templates, Add Elements, Layers */}
        <aside className="wq-studio-sidebar" aria-label="Pages, modèles et calques">
          {/* Pages list */}
          <div className="wq-studio-section">
            <div className="wq-studio-row-between">
              <strong className="wq-studio-section-title">Pages du projet</strong>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={handleCreateFreePage}
              >
                <IconPlus size={12} />
                <span>Page libre</span>
              </button>
            </div>
            <div className="wq-studio-stack-xs">
              {pages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === activePage.id}
                  onClick={() => {
                    setActivePageId(p.id);
                    setSelectedId(null);
                  }}
                  className={`wq-studio-list-item${p.id === activePage.id ? " is-active" : ""}`}
                >
                  <span className="wq-studio-list-item-main">
                    {p.role === "cover" ? (
                      <IconCoverPage size={13} />
                    ) : (
                      <IconFileText size={13} />
                    )}
                    <span className="wq-studio-truncate">{p.name}</span>
                  </span>
                  <span className="wq-studio-item-tag">
                    {p.role === "cover" ? "garde" : "libre"}
                  </span>
                </button>
              ))}
            </div>
            {pages.length > 1 && (
              <button
                type="button"
                className="wq-studio-btn is-sm is-full is-danger"
                onClick={() => void handleDeleteActivePage()}
              >
                <IconTrash size={13} />
                <span>Supprimer cette page</span>
              </button>
            )}
          </div>

          {/* 4 Academic Templates */}
          <div className="wq-studio-section">
            <strong className="wq-studio-section-title">Modèles académiques</strong>
            <div className="wq-studio-grid-2">
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleApplyTemplate("pfe-dual-logo")}
              >
                PFE 2 logos
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleApplyTemplate("thesis-classic")}
              >
                Thèse
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleApplyTemplate("internship-report")}
              >
                Rapport
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleApplyTemplate("blank")}
              >
                Vierge
              </button>
            </div>
          </div>

          {/* Add Elements */}
          <div className="wq-studio-section">
            <strong className="wq-studio-section-title">Ajouter sur la grille</strong>
            <div className="wq-studio-grid-2">
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleAddElement("image")}
              >
                <IconPlus size={12} />
                <span>Logo / Photo</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleAddElement("text")}
              >
                <IconPlus size={12} />
                <span>Texte</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleAddElement("line")}
              >
                <IconPlus size={12} />
                <span>Ligne</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => handleAddElement("box")}
              >
                <IconPlus size={12} />
                <span>Cadre</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-span-2"
                onClick={() => handleAddElement("rawLatex")}
              >
                <IconPlus size={12} />
                <span>Bloc LaTeX libre</span>
              </button>
            </div>
          </div>

          {/* Layers List */}
          <div className="wq-studio-section wq-studio-section-grow">
            <strong className="wq-studio-section-title wq-studio-row-tight">
              <IconLayers size={13} />
              <span>Calques ({activePage.elements.length})</span>
            </strong>
            {activePage.elements.length === 0 ? (
              <div className="wq-studio-empty">
                Aucun élément sur cette page. Ajoutez un logo, un texte ou un cadre ci-dessus.
              </div>
            ) : (
              <div className="wq-studio-stack-xs">
                {[...activePage.elements].reverse().map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    aria-pressed={el.id === selectedId}
                    onClick={() => setSelectedId(el.id)}
                    className={`wq-studio-list-item${el.id === selectedId ? " is-active" : ""}`}
                  >
                    <span className="wq-studio-truncate">
                      {el.label ?? `${el.type} (${Math.round(el.xMm)},${Math.round(el.yMm)})`}
                    </span>
                    <span className="wq-studio-item-tag">{el.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: Interactive A4/Letter Grid Canvas or LaTeX Preview */}
        <div className="wq-studio-stage">
          {showLatexPreview ? (
            <pre dir="ltr" className="wq-studio-code-pre">
              {generatedLatexPreview}
            </pre>
          ) : (
            <VisualPageCanvas
              spec={activePage}
              projectTexPath={projectTexPath}
              selectedId={selectedId}
              zoom={zoom}
              showGrid={showGrid}
              snapToGrid={snapToGrid}
              snapToGuides={snapToGuides}
              onSelect={setSelectedId}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
            />
          )}
        </div>

        {/* RIGHT COLUMN: Precision Millimeter Inspector */}
        <aside className="wq-studio-inspector" aria-label="Inspecteur de page de garde">
          <div className="wq-studio-inspector-scroll">
            {/* Page-level settings when nothing selected */}
            {!selectedElement ? (
              <div className="wq-studio-section">
                <strong className="wq-studio-section-title">Paramètres de la page</strong>
                <div>
                  <label className="wq-studio-label">Nom de la page</label>
                  <input
                    className="wq-studio-input"
                    value={activePage.name}
                    onChange={(e) => updateActivePage((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="wq-studio-label">Rôle LaTeX</label>
                  <select
                    className="wq-studio-select"
                    value={activePage.role}
                    onChange={(e) =>
                      updateActivePage((p) => ({
                        ...p,
                        role: e.target.value as "cover" | "free",
                      }))
                    }
                  >
                    <option value="cover">Page de garde (titlepage)</option>
                    <option value="free">Page libre (clearpage)</option>
                  </select>
                </div>
                <div>
                  <label className="wq-studio-label">Couleur de fond de la page</label>
                  <ColorPalettePicker
                    value={activePage.backgroundColor}
                    fallbackColor="#FFFFFF"
                    onChange={(hex) =>
                      updateActivePage((p) => ({ ...p, backgroundColor: hex ?? "#FFFFFF" }))
                    }
                  />
                </div>
                <div className="wq-studio-hint">
                  Astuce : cliquez un élément sur la grille pour le déplacer, redimensionner ou centrer entre deux logos. Maintenez Alt pour déplacer sans aimantation.
                </div>
              </div>
            ) : (
              <>
                <div className="wq-studio-row-between">
                  <strong className="wq-studio-section-title">
                    Propriétés ({selectedElement.type})
                  </strong>
                  <div className="wq-studio-row-tight">
                    <button
                      type="button"
                      className="wq-studio-btn is-sm is-icon"
                      onClick={() => handleReorderElement(selectedElement.id, -1)}
                      title="Reculer d'un plan"
                      aria-label="Reculer d'un plan"
                    >
                      <IconArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="wq-studio-btn is-sm is-icon"
                      onClick={() => handleReorderElement(selectedElement.id, 1)}
                      title="Avancer d'un plan"
                      aria-label="Avancer d'un plan"
                    >
                      <IconArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="wq-studio-btn is-sm is-icon"
                      onClick={() => handleDuplicateElement(selectedElement)}
                      title="Dupliquer"
                      aria-label="Dupliquer l'élément"
                    >
                      <IconCopy size={13} />
                    </button>
                    <button
                      type="button"
                      className="wq-studio-btn is-sm is-icon is-danger"
                      onClick={() => handleDeleteElement(selectedElement.id)}
                      title="Supprimer"
                      aria-label="Supprimer l'élément"
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </div>

                {/* Exact mm position & size */}
                <div className="wq-studio-grid-2">
                  <div>
                    <label className="wq-studio-label">X (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.xMm}
                      onChange={(e) =>
                        handleUpdateElement(selectedElement.id, { xMm: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">Y (mm)</label>
                    <input
                      type="number"
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.yMm}
                      onChange={(e) =>
                        handleUpdateElement(selectedElement.id, { yMm: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">Largeur (mm)</label>
                    <input
                      type="number"
                      min={2}
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.widthMm}
                      onChange={(e) =>
                        handleUpdateElement(selectedElement.id, {
                          widthMm: Math.max(2, Number(e.target.value)),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">Hauteur (mm)</label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.heightMm}
                      onChange={(e) =>
                        handleUpdateElement(selectedElement.id, {
                          heightMm: Math.max(1, Number(e.target.value)),
                        })
                      }
                    />
                  </div>
                </div>

                {/* 1-click alignment actions */}
                <div className="wq-studio-grid-2">
                  <button
                    type="button"
                    className="wq-studio-btn is-sm"
                    onClick={() => handleCenterOnPage("h")}
                  >
                    Centrer page (H)
                  </button>
                  <button
                    type="button"
                    className="wq-studio-btn is-sm"
                    onClick={() => handleCenterOnPage("v")}
                  >
                    Centrer page (V)
                  </button>
                  <button
                    type="button"
                    className="wq-studio-btn is-sm is-span-2 is-success"
                    onClick={handleCenterBetweenTwoElements}
                  >
                    <IconDistributeH size={14} />
                    <span>Centrer entre 2 logos / éléments</span>
                  </button>
                </div>

                {/* IMAGE INSPECTOR */}
                {selectedElement.type === "image" &&
                  (() => {
                    const imgEl = selectedElement as VisualImageElement;
                    return (
                      <div className="wq-studio-section">
                        <div>
                          <label className="wq-studio-label">
                            Chemin image LaTeX (ex. figures/logo.png)
                          </label>
                          <input
                            dir="ltr"
                            className="wq-studio-input"
                            value={imgEl.src}
                            placeholder="figures/logo-univ.png"
                            onChange={(e) => handleUpdateElement(imgEl.id, { src: e.target.value })}
                          />
                        </div>
                        {folderImages.length > 0 && (
                          <div>
                            <label className="wq-studio-label">Images du projet</label>
                            <div className="wq-studio-row">
                              {folderImages.slice(0, 12).map((item) => (
                                <button
                                  key={item.path}
                                  type="button"
                                  className="wq-studio-btn is-xs"
                                  onClick={() => void handleImportImagePath(imgEl.id, item.path)}
                                >
                                  {item.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        <div>
                          <label className="wq-studio-label">
                            Importer un fichier externe (chemin absolu)
                          </label>
                          <div className="wq-studio-row-tight">
                            <input
                              dir="ltr"
                              className="wq-studio-input"
                              value={importPathInput}
                              placeholder="/chemin/vers/logo.png"
                              onChange={(e) => setImportPathInput(e.target.value)}
                            />
                            <button
                              type="button"
                              className="wq-studio-btn"
                              onClick={() => void handleImportImagePath(imgEl.id, importPathInput)}
                            >
                              Importer
                            </button>
                          </div>
                        </div>
                        <label className="wq-studio-checkbox">
                          <input
                            type="checkbox"
                            checked={imgEl.keepAspectRatio}
                            onChange={(e) =>
                              handleUpdateElement(imgEl.id, { keepAspectRatio: e.target.checked })
                            }
                          />
                          <span>Conserver les proportions (ratio)</span>
                        </label>
                        <div>
                          <label className="wq-studio-label">
                            Opacité ({Math.round((imgEl.opacity ?? 1) * 100)}%)
                          </label>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={imgEl.opacity ?? 1}
                            onChange={(e) =>
                              handleUpdateElement(imgEl.id, { opacity: Number(e.target.value) })
                            }
                            className="wq-studio-range"
                          />
                        </div>
                      </div>
                    );
                  })()}

                {/* TEXT INSPECTOR */}
                {selectedElement.type === "text" &&
                  (() => {
                    const txtEl = selectedElement as VisualTextElement;
                    return (
                      <div className="wq-studio-section">
                        <div>
                          <label className="wq-studio-label">
                            Texte (double-clic sur la page ou ici)
                          </label>
                          <textarea
                            rows={4}
                            dir={txtEl.direction}
                            className="wq-studio-textarea"
                            value={txtEl.content}
                            onChange={(e) =>
                              handleUpdateElement(txtEl.id, { content: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className="wq-studio-label">Police (LaTeX original en #1)</label>
                          <FontPickerDropdown
                            value={txtEl.fontFamily}
                            installedFonts={installedFonts}
                            arabicFonts={arabicFonts}
                            compact
                            onChange={(fontFamily) =>
                              handleUpdateElement(txtEl.id, { fontFamily })
                            }
                          />
                        </div>
                        <div className="wq-studio-grid-2">
                          <div>
                            <label className="wq-studio-label">Taille (pt)</label>
                            <input
                              type="number"
                              min={6}
                              max={72}
                              className="wq-studio-input"
                              value={txtEl.fontSizePt}
                              onChange={(e) =>
                                handleUpdateElement(txtEl.id, {
                                  fontSizePt: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className="wq-studio-label">Interligne</label>
                            <input
                              type="number"
                              min={0.9}
                              max={2.4}
                              step={0.05}
                              className="wq-studio-input"
                              value={txtEl.lineHeightFactor}
                              onChange={(e) =>
                                handleUpdateElement(txtEl.id, {
                                  lineHeightFactor: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                        </div>
                        <div className="wq-studio-row-tight">
                          <button
                            type="button"
                            aria-pressed={txtEl.bold}
                            title="Gras"
                            className={`wq-studio-btn is-sm is-icon is-bold${txtEl.bold ? " is-active" : ""}`}
                            onClick={() => handleUpdateElement(txtEl.id, { bold: !txtEl.bold })}
                          >
                            G
                          </button>
                          <button
                            type="button"
                            aria-pressed={txtEl.italic}
                            title="Italique"
                            className={`wq-studio-btn is-sm is-icon is-italic${txtEl.italic ? " is-active" : ""}`}
                            onClick={() => handleUpdateElement(txtEl.id, { italic: !txtEl.italic })}
                          >
                            I
                          </button>
                          {(["left", "center", "right"] as const).map((al) => (
                            <button
                              key={al}
                              type="button"
                              aria-pressed={txtEl.align === al}
                              title={`Aligner ${al === "left" ? "à gauche" : al === "center" ? "au centre" : "à droite"}`}
                              aria-label={`Aligner ${al}`}
                              className={`wq-studio-btn is-sm is-icon${txtEl.align === al ? " is-active" : ""}`}
                              onClick={() => handleUpdateElement(txtEl.id, { align: al })}
                            >
                              {al === "left" ? (
                                <IconAlignLeft size={13} />
                              ) : al === "center" ? (
                                <IconAlignCenter size={13} />
                              ) : (
                                <IconAlignRight size={13} />
                              )}
                            </button>
                          ))}
                          <button
                            type="button"
                            aria-pressed={txtEl.direction === "rtl"}
                            className={`wq-studio-btn is-sm${txtEl.direction === "rtl" ? " is-active" : ""}`}
                            onClick={() =>
                              handleUpdateElement(txtEl.id, {
                                direction: txtEl.direction === "rtl" ? "ltr" : "rtl",
                              })
                            }
                          >
                            {txtEl.direction === "rtl" ? "RTL (AR)" : "LTR"}
                          </button>
                        </div>
                        <div>
                          <label className="wq-studio-label">Couleur du texte</label>
                          <ColorPalettePicker
                            value={txtEl.color}
                            fallbackColor="#111827"
                            compact
                            onChange={(hex) =>
                              handleUpdateElement(txtEl.id, { color: hex ?? "#111827" })
                            }
                          />
                        </div>
                        <div>
                          <label className="wq-studio-label">Fond du bloc (optionnel)</label>
                          <ColorPalettePicker
                            value={txtEl.backgroundColor ?? undefined}
                            allowReset
                            resetLabel="Transparent"
                            compact
                            onChange={(hex) =>
                              handleUpdateElement(txtEl.id, { backgroundColor: hex ?? null })
                            }
                          />
                        </div>
                        <div>
                          <label className="wq-studio-label">Bordure du bloc (optionnel)</label>
                          <div className="wq-studio-row">
                            <ColorPalettePicker
                              value={txtEl.borderColor ?? undefined}
                              allowReset
                              resetLabel="Aucune"
                              compact
                              onChange={(hex) =>
                                handleUpdateElement(txtEl.id, {
                                  borderColor: hex ?? null,
                                  borderWidthPt: hex ? txtEl.borderWidthPt || 1 : 0,
                                })
                              }
                            />
                            <input
                              type="number"
                              min={0}
                              max={6}
                              step={0.2}
                              className="wq-studio-input is-narrow"
                              value={txtEl.borderWidthPt ?? 0}
                              onChange={(e) =>
                                handleUpdateElement(txtEl.id, {
                                  borderWidthPt: Number(e.target.value),
                                })
                              }
                              title="Épaisseur bordure (pt)"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {/* LINE INSPECTOR */}
                {selectedElement.type === "line" &&
                  (() => {
                    const lineEl = selectedElement as VisualLineElement;
                    return (
                      <div className="wq-studio-section">
                        <div>
                          <label className="wq-studio-label">Orientation</label>
                          <select
                            className="wq-studio-select"
                            value={lineEl.orientation}
                            onChange={(e) =>
                              handleUpdateElement(lineEl.id, {
                                orientation: e.target.value as "horizontal" | "vertical",
                              })
                            }
                          >
                            <option value="horizontal">Horizontale</option>
                            <option value="vertical">Verticale</option>
                          </select>
                        </div>
                        <div className="wq-studio-grid-2">
                          <div>
                            <label className="wq-studio-label">Épaisseur (pt)</label>
                            <input
                              type="number"
                              min={0.4}
                              max={10}
                              step={0.2}
                              className="wq-studio-input"
                              value={lineEl.thicknessPt}
                              onChange={(e) =>
                                handleUpdateElement(lineEl.id, {
                                  thicknessPt: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className="wq-studio-label">Style</label>
                            <select
                              className="wq-studio-select"
                              value={lineEl.style}
                              onChange={(e) =>
                                handleUpdateElement(lineEl.id, {
                                  style: e.target.value as VisualLineElement["style"],
                                })
                              }
                            >
                              <option value="solid">Plein</option>
                              <option value="dashed">Tirets</option>
                              <option value="dotted">Pointillés</option>
                              <option value="double">Double</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="wq-studio-label">Couleur</label>
                          <ColorPalettePicker
                            value={lineEl.color}
                            fallbackColor="#1E3A5F"
                            compact
                            onChange={(hex) =>
                              handleUpdateElement(lineEl.id, { color: hex ?? "#1E3A5F" })
                            }
                          />
                        </div>
                      </div>
                    );
                  })()}

                {/* BOX INSPECTOR */}
                {selectedElement.type === "box" &&
                  (() => {
                    const boxEl = selectedElement as VisualBoxElement;
                    return (
                      <div className="wq-studio-section">
                        <div>
                          <label className="wq-studio-label">Couleur de fond</label>
                          <ColorPalettePicker
                            value={boxEl.fillColor ?? undefined}
                            allowReset
                            resetLabel="Transparent"
                            compact
                            onChange={(hex) =>
                              handleUpdateElement(boxEl.id, { fillColor: hex ?? null })
                            }
                          />
                        </div>
                        <div>
                          <label className="wq-studio-label">Couleur de bordure</label>
                          <ColorPalettePicker
                            value={boxEl.borderColor ?? undefined}
                            allowReset
                            resetLabel="Aucune"
                            compact
                            onChange={(hex) =>
                              handleUpdateElement(boxEl.id, {
                                borderColor: hex ?? null,
                                borderWidthPt: hex ? boxEl.borderWidthPt || 1 : 0,
                              })
                            }
                          />
                        </div>
                        <div className="wq-studio-grid-2">
                          <div>
                            <label className="wq-studio-label">Bordure (pt)</label>
                            <input
                              type="number"
                              min={0}
                              max={8}
                              step={0.2}
                              className="wq-studio-input"
                              value={boxEl.borderWidthPt}
                              onChange={(e) =>
                                handleUpdateElement(boxEl.id, {
                                  borderWidthPt: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className="wq-studio-label">Coins (mm)</label>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              step={0.5}
                              className="wq-studio-input"
                              value={boxEl.cornerRadiusMm}
                              onChange={(e) =>
                                handleUpdateElement(boxEl.id, {
                                  cornerRadiusMm: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {/* RAW LATEX INSPECTOR */}
                {selectedElement.type === "rawLatex" &&
                  (() => {
                    const rawEl = selectedElement as VisualRawLatexElement;
                    return (
                      <div className="wq-studio-section">
                        <div>
                          <label className="wq-studio-label">Code LaTeX brut</label>
                          <textarea
                            rows={4}
                            dir="ltr"
                            className="wq-studio-textarea is-mono"
                            value={rawEl.latex}
                            onChange={(e) =>
                              handleUpdateElement(rawEl.id, { latex: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className="wq-studio-label">Taille (pt)</label>
                          <input
                            type="number"
                            min={6}
                            max={72}
                            className="wq-studio-input"
                            value={rawEl.fontSizePt}
                            onChange={(e) =>
                              handleUpdateElement(rawEl.id, {
                                fontSizePt: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                      </div>
                    );
                  })()}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
