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

  const labelStyle: React.CSSProperties = {
    fontSize: 11,
    color: "var(--text-secondary)",
    display: "block",
    marginBottom: 4,
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "5px 7px",
    borderRadius: 5,
    border: "1px solid var(--border-solid)",
    background: "var(--bg-panel)",
    color: "var(--text-light)",
    fontSize: 12,
    boxSizing: "border-box",
  };

  const btnStyle: React.CSSProperties = {
    padding: "5px 9px",
    borderRadius: 5,
    border: "1px solid var(--border-solid)",
    background: "var(--bg-surface)",
    color: "var(--text-light)",
    fontSize: 12,
    cursor: "pointer",
  };

  return (
    <div
      dir={dir}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(2, 6, 23, 0.82)",
        display: "flex",
        flexDirection: "column",
        color: "var(--text-light)",
        fontFamily: "var(--font-ui)",
      }}
    >
      {/* Top Studio Header Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "8px 14px",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--bg-surface)",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <strong style={{ fontSize: 14, color: "var(--text-light)" }}>
            Atelier Page de Garde &amp; Pages Visuelles
          </strong>
          <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
            Grille mm · Guides magnétiques · TikZ 1:1
          </span>
        </div>

        {/* Grid / Snap / Zoom controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            style={{
              ...btnStyle,
              background: showGrid ? "var(--accent-primary)" : "var(--bg-surface)",
              borderColor: showGrid ? "#3b82f6" : "var(--border-solid)",
            }}
            onClick={() => setShowGrid((v) => !v)}
          >
            Grille {showGrid ? "ON" : "OFF"}
          </button>

          <select
            value={activePage.gridStepMm}
            onChange={(e) =>
              updateActivePage((p) => ({ ...p, gridStepMm: Number(e.target.value) }))
            }
            style={{ ...inputStyle, width: "auto" }}
            title="Pas de la grille"
          >
            <option value={2}>2 mm</option>
            <option value={5}>5 mm</option>
            <option value={10}>10 mm</option>
          </select>

          <button
            type="button"
            style={{
              ...btnStyle,
              background: snapToGrid ? "var(--accent-primary)" : "var(--bg-surface)",
            }}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            Aimant grille
          </button>

          <button
            type="button"
            style={{
              ...btnStyle,
              background: snapToGuides ? "var(--accent-primary)" : "var(--bg-surface)",
            }}
            onClick={() => setSnapToGuides((v) => !v)}
          >
            Guides auto
          </button>

          <select
            value={activePage.paperFormat}
            onChange={(e) =>
              updateActivePage((p) => ({
                ...p,
                paperFormat: e.target.value as VisualPagePaperFormat,
              }))
            }
            style={{ ...inputStyle, width: "auto" }}
          >
            <option value="a4">A4 (210×297 mm)</option>
            <option value="letter">Letter (216×279 mm)</option>
          </select>

          <select
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ ...inputStyle, width: "auto" }}
            title="Zoom canevas"
          >
            <option value={0.7}>70%</option>
            <option value={0.9}>90%</option>
            <option value={1.0}>100%</option>
            <option value={1.2}>120%</option>
          </select>

          <button
            type="button"
            style={btnStyle}
            onClick={() => setShowLatexPreview((v) => !v)}
          >
            {showLatexPreview ? "Masquer LaTeX" : "Voir LaTeX"}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAndInsert(false)}
            style={{
              ...btnStyle,
              background: "var(--accent-primary)",
              borderColor: "var(--accent-primary)",
              color: "#ffffff",
              fontWeight: 600,
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? "Enregistrement..." : "Enregistrer & Insérer dans .tex"}
          </button>

          <button type="button" style={btnStyle} onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>

      {/* Status / Error banner */}
      {(statusMsg || errorMsg) && (
        <div
          style={{
            padding: "6px 14px",
            fontSize: 12,
            background: errorMsg ? "#450a0a" : "#052e16",
            color: errorMsg ? "#fecaca" : "#bbf7d0",
            borderBottom: "1px solid var(--bg-surface)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>{errorMsg ?? statusMsg}</span>
          {errorMsg?.includes("wathiqa-hash") && (
            <button
              type="button"
              style={{ ...btnStyle, background: "#b91c1c" }}
              onClick={() => void handleSaveAndInsert(true)}
            >
              Forcer le remplacement
            </button>
          )}
        </div>
      )}

      {/* Main 3-column Studio Body */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        {/* LEFT COLUMN: Pages, Templates, Add Elements, Layers */}
        <div
          style={{
            width: 235,
            background: "var(--bg-panel)",
            borderRight: "1px solid var(--bg-surface)",
            padding: 12,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Pages list */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <strong style={{ fontSize: 12 }}>Pages du projet</strong>
              <button type="button" style={{ ...btnStyle, padding: "2px 7px", fontSize: 11 }} onClick={handleCreateFreePage}>
                + Page libre
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {pages.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    setActivePageId(p.id);
                    setSelectedId(null);
                  }}
                  style={{
                    padding: "6px 8px",
                    borderRadius: 5,
                    cursor: "pointer",
                    background: p.id === activePage.id ? "var(--accent-primary)" : "var(--bg-surface)",
                    fontSize: 12,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.role === "cover" ? "★ " : "□ "}
                    {p.name}
                  </span>
                </div>
              ))}
            </div>
            {pages.length > 1 && (
              <button
                type="button"
                style={{ ...btnStyle, marginTop: 6, width: "100%", fontSize: 11, color: "var(--danger-soft)" }}
                onClick={() => void handleDeleteActivePage()}
              >
                Supprimer cette page
              </button>
            )}
          </div>

          {/* 4 Academic Templates */}
          <div>
            <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
              Modèles académiques
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleApplyTemplate("pfe-dual-logo")}>
                PFE 2 logos
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleApplyTemplate("thesis-classic")}>
                Thèse
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleApplyTemplate("internship-report")}>
                Rapport
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleApplyTemplate("blank")}>
                Vierge
              </button>
            </div>
          </div>

          {/* Add Elements */}
          <div>
            <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
              Ajouter sur la grille
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleAddElement("image")}>
                + Logo / Photo
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleAddElement("text")}>
                + Texte
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleAddElement("line")}>
                + Ligne
              </button>
              <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleAddElement("box")}>
                + Cadre
              </button>
              <button
                type="button"
                style={{ ...btnStyle, fontSize: 11, gridColumn: "span 2" }}
                onClick={() => handleAddElement("rawLatex")}
              >
                + Bloc LaTeX libre
              </button>
            </div>
          </div>

          {/* Layers List */}
          <div style={{ flex: 1, minHeight: 0 }}>
            <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
              Calques ({activePage.elements.length})
            </strong>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {[...activePage.elements].reverse().map((el) => (
                <div
                  key={el.id}
                  onClick={() => setSelectedId(el.id)}
                  style={{
                    padding: "4px 7px",
                    borderRadius: 4,
                    fontSize: 11.5,
                    cursor: "pointer",
                    background: el.id === selectedId ? "#1e40af" : "var(--bg-surface)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {el.label ?? `${el.type} (${Math.round(el.xMm)},${Math.round(el.yMm)})`}
                  </span>
                  <span style={{ fontSize: 10, opacity: 0.7 }}>{el.type}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: Interactive A4/Letter Grid Canvas or LaTeX Preview */}
        <div
          style={{
            flex: 1,
            background: "var(--bg-app)",
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: 20,
          }}
        >
          {showLatexPreview ? (
            <pre
              style={{
                width: "100%",
                maxWidth: 820,
                background: "var(--bg-panel)",
                border: "1px solid var(--border-solid)",
                borderRadius: 8,
                padding: 16,
                fontSize: 12,
                color: "var(--text-light)",
                overflow: "auto",
                whiteSpace: "pre-wrap",
              }}
            >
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
        <div
          style={{
            width: 300,
            background: "var(--bg-panel)",
            borderLeft: "1px solid var(--bg-surface)",
            padding: 12,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {/* Page-level settings when nothing selected */}
          {!selectedElement ? (
            <>
              <strong style={{ fontSize: 13 }}>Paramètres de la page</strong>
              <div>
                <label style={labelStyle}>Nom de la page</label>
                <input
                  style={inputStyle}
                  value={activePage.name}
                  onChange={(e) => updateActivePage((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div>
                <label style={labelStyle}>Rôle LaTeX</label>
                <select
                  style={inputStyle}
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
                <label style={labelStyle}>Couleur de fond de la page</label>
                <ColorPalettePicker
                  value={activePage.backgroundColor}
                  fallbackColor="#FFFFFF"
                  onChange={(hex) =>
                    updateActivePage((p) => ({ ...p, backgroundColor: hex ?? "#FFFFFF" }))
                  }
                />
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                Astuce : cliquez un élément sur la grille pour le déplacer, redimensionner ou centrer entre deux logos. Maintenez Alt pour déplacer sans aimantation.
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13 }}>Propriétés ({selectedElement.type})</strong>
                <div style={{ display: "flex", gap: 4 }}>
                  <button type="button" style={{ ...btnStyle, padding: "2px 6px", fontSize: 11 }} onClick={() => handleReorderElement(selectedElement.id, -1)} title="Reculer">
                    ↓
                  </button>
                  <button type="button" style={{ ...btnStyle, padding: "2px 6px", fontSize: 11 }} onClick={() => handleReorderElement(selectedElement.id, 1)} title="Avancer">
                    ↑
                  </button>
                  <button type="button" style={{ ...btnStyle, padding: "2px 6px", fontSize: 11 }} onClick={() => handleDuplicateElement(selectedElement)} title="Dupliquer">
                    ⧉
                  </button>
                  <button
                    type="button"
                    style={{ ...btnStyle, padding: "2px 6px", fontSize: 11, color: "var(--danger-soft)" }}
                    onClick={() => handleDeleteElement(selectedElement.id)}
                    title="Supprimer"
                  >
                    
                  </button>
                </div>
              </div>

              {/* Exact mm position & size */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>X (mm)</label>
                  <input
                    type="number"
                    step={0.5}
                    style={inputStyle}
                    value={selectedElement.xMm}
                    onChange={(e) => handleUpdateElement(selectedElement.id, { xMm: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Y (mm)</label>
                  <input
                    type="number"
                    step={0.5}
                    style={inputStyle}
                    value={selectedElement.yMm}
                    onChange={(e) => handleUpdateElement(selectedElement.id, { yMm: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Largeur (mm)</label>
                  <input
                    type="number"
                    min={2}
                    step={0.5}
                    style={inputStyle}
                    value={selectedElement.widthMm}
                    onChange={(e) => handleUpdateElement(selectedElement.id, { widthMm: Math.max(2, Number(e.target.value)) })}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Hauteur (mm)</label>
                  <input
                    type="number"
                    min={1}
                    step={0.5}
                    style={inputStyle}
                    value={selectedElement.heightMm}
                    onChange={(e) => handleUpdateElement(selectedElement.id, { heightMm: Math.max(1, Number(e.target.value)) })}
                  />
                </div>
              </div>

              {/* 1-click alignment actions */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleCenterOnPage("h")}>
                  Centrer page (H)
                </button>
                <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => handleCenterOnPage("v")}>
                  Centrer page (V)
                </button>
                <button
                  type="button"
                  style={{
                    ...btnStyle,
                    gridColumn: "span 2",
                    fontSize: 11.5,
                    background: "#065f46",
                    borderColor: "#10b981",
                    color: "#ecfdf5",
                    fontWeight: 600,
                  }}
                  onClick={handleCenterBetweenTwoElements}
                >
                  ↔ Centrer entre 2 logos / éléments
                </button>
              </div>

              {/* IMAGE INSPECTOR */}
              {selectedElement.type === "image" && (() => {
                const imgEl = selectedElement as VisualImageElement;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Chemin image LaTeX (ex. figures/logo.png)</label>
                      <input
                        style={inputStyle}
                        value={imgEl.src}
                        placeholder="figures/logo-univ.png"
                        onChange={(e) => handleUpdateElement(imgEl.id, { src: e.target.value })}
                      />
                    </div>
                    {folderImages.length > 0 && (
                      <div>
                        <label style={labelStyle}>Images du projet</label>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {folderImages.slice(0, 12).map((item) => (
                            <button
                              key={item.path}
                              type="button"
                              style={{ ...btnStyle, fontSize: 10.5, padding: "3px 6px" }}
                              onClick={() => void handleImportImagePath(imgEl.id, item.path)}
                            >
                              {item.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <label style={labelStyle}>Importer un fichier externe (chemin absolu)</label>
                      <div style={{ display: "flex", gap: 4 }}>
                        <input
                          style={inputStyle}
                          value={importPathInput}
                          placeholder="/chemin/vers/logo.png"
                          onChange={(e) => setImportPathInput(e.target.value)}
                        />
                        <button
                          type="button"
                          style={btnStyle}
                          onClick={() => void handleImportImagePath(imgEl.id, importPathInput)}
                        >
                          Importer
                        </button>
                      </div>
                    </div>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={imgEl.keepAspectRatio}
                        onChange={(e) => handleUpdateElement(imgEl.id, { keepAspectRatio: e.target.checked })}
                      />
                      Conserver les proportions (ratio)
                    </label>
                    <div>
                      <label style={labelStyle}>Opacité ({Math.round((imgEl.opacity ?? 1) * 100)}%)</label>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={imgEl.opacity ?? 1}
                        onChange={(e) => handleUpdateElement(imgEl.id, { opacity: Number(e.target.value) })}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* TEXT INSPECTOR */}
              {selectedElement.type === "text" && (() => {
                const txtEl = selectedElement as VisualTextElement;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Texte (double-clic sur la page ou ici)</label>
                      <textarea
                        rows={4}
                        dir={txtEl.direction}
                        style={{ ...inputStyle, resize: "vertical" }}
                        value={txtEl.content}
                        onChange={(e) => handleUpdateElement(txtEl.id, { content: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Police (LaTeX original en #1)</label>
                      <FontPickerDropdown
                        value={txtEl.fontFamily}
                        installedFonts={installedFonts}
                        arabicFonts={arabicFonts}
                        compact
                        onChange={(fontFamily) => handleUpdateElement(txtEl.id, { fontFamily })}
                      />
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <div>
                        <label style={labelStyle}>Taille (pt)</label>
                        <input
                          type="number"
                          min={6}
                          max={72}
                          style={inputStyle}
                          value={txtEl.fontSizePt}
                          onChange={(e) => handleUpdateElement(txtEl.id, { fontSizePt: Number(e.target.value) })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Interligne</label>
                        <input
                          type="number"
                          min={0.9}
                          max={2.4}
                          step={0.05}
                          style={inputStyle}
                          value={txtEl.lineHeightFactor}
                          onChange={(e) => handleUpdateElement(txtEl.id, { lineHeightFactor: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        style={{ ...btnStyle, fontWeight: 700, background: txtEl.bold ? "var(--accent-primary)" : "var(--bg-surface)" }}
                        onClick={() => handleUpdateElement(txtEl.id, { bold: !txtEl.bold })}
                      >
                        G
                      </button>
                      <button
                        type="button"
                        style={{ ...btnStyle, fontStyle: "italic", background: txtEl.italic ? "var(--accent-primary)" : "var(--bg-surface)" }}
                        onClick={() => handleUpdateElement(txtEl.id, { italic: !txtEl.italic })}
                      >
                        I
                      </button>
                      {(["left", "center", "right"] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          style={{ ...btnStyle, background: txtEl.align === al ? "var(--accent-primary)" : "var(--bg-surface)" }}
                          onClick={() => handleUpdateElement(txtEl.id, { align: al })}
                        >
                          {al === "left" ? "⫷" : al === "center" ? "≡" : "⫸"}
                        </button>
                      ))}
                      <button
                        type="button"
                        style={{ ...btnStyle, background: txtEl.direction === "rtl" ? "var(--accent-primary)" : "var(--bg-surface)" }}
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
                      <label style={labelStyle}>Couleur du texte</label>
                      <ColorPalettePicker
                        value={txtEl.color}
                        fallbackColor="#111827"
                        compact
                        onChange={(hex) => handleUpdateElement(txtEl.id, { color: hex ?? "#111827" })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Fond du bloc (optionnel)</label>
                      <ColorPalettePicker
                        value={txtEl.backgroundColor ?? undefined}
                        allowReset
                        resetLabel="Transparent"
                        compact
                        onChange={(hex) => handleUpdateElement(txtEl.id, { backgroundColor: hex ?? null })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Bordure du bloc (optionnel)</label>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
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
                          style={{ ...inputStyle, width: 65 }}
                          value={txtEl.borderWidthPt ?? 0}
                          onChange={(e) => handleUpdateElement(txtEl.id, { borderWidthPt: Number(e.target.value) })}
                          title="Épaisseur bordure (pt)"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* LINE INSPECTOR */}
              {selectedElement.type === "line" && (() => {
                const lineEl = selectedElement as VisualLineElement;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Orientation</label>
                      <select
                        style={inputStyle}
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
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <div>
                        <label style={labelStyle}>Épaisseur (pt)</label>
                        <input
                          type="number"
                          min={0.4}
                          max={10}
                          step={0.2}
                          style={inputStyle}
                          value={lineEl.thicknessPt}
                          onChange={(e) => handleUpdateElement(lineEl.id, { thicknessPt: Number(e.target.value) })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Style</label>
                        <select
                          style={inputStyle}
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
                      <label style={labelStyle}>Couleur</label>
                      <ColorPalettePicker
                        value={lineEl.color}
                        fallbackColor="#1E3A5F"
                        compact
                        onChange={(hex) => handleUpdateElement(lineEl.id, { color: hex ?? "#1E3A5F" })}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* BOX INSPECTOR */}
              {selectedElement.type === "box" && (() => {
                const boxEl = selectedElement as VisualBoxElement;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Couleur de fond</label>
                      <ColorPalettePicker
                        value={boxEl.fillColor ?? undefined}
                        allowReset
                        resetLabel="Transparent"
                        compact
                        onChange={(hex) => handleUpdateElement(boxEl.id, { fillColor: hex ?? null })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Couleur de bordure</label>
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
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <div>
                        <label style={labelStyle}>Bordure (pt)</label>
                        <input
                          type="number"
                          min={0}
                          max={8}
                          step={0.2}
                          style={inputStyle}
                          value={boxEl.borderWidthPt}
                          onChange={(e) => handleUpdateElement(boxEl.id, { borderWidthPt: Number(e.target.value) })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Coins (mm)</label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step={0.5}
                          style={inputStyle}
                          value={boxEl.cornerRadiusMm}
                          onChange={(e) => handleUpdateElement(boxEl.id, { cornerRadiusMm: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* RAW LATEX INSPECTOR */}
              {selectedElement.type === "rawLatex" && (() => {
                const rawEl = selectedElement as VisualRawLatexElement;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Code LaTeX brut</label>
                      <textarea
                        rows={4}
                        style={{ ...inputStyle, fontFamily: "ui-monospace, monospace" }}
                        value={rawEl.latex}
                        onChange={(e) => handleUpdateElement(rawEl.id, { latex: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Taille (pt)</label>
                      <input
                        type="number"
                        min={6}
                        max={72}
                        style={inputStyle}
                        value={rawEl.fontSizePt}
                        onChange={(e) => handleUpdateElement(rawEl.id, { fontSizePt: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
