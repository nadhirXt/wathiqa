import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  centerElementBetweenTwo,
  createVisualPageTemplate,
  ensureVisualPageInputInDocument,
  fitSizeToAspectRatio,
  getPaperDimensionsMm,
  getVisualPageTexRelPath,
  LATEX_ORIGINAL_MAIN_FONT,
  normalizeRotationDeg,
  sanitizeVisualPageId,
  transpileVisualPageToLatex,
  type VisualBoxElement,
  type VisualImageElement,
  type VisualImageShape,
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
  IconImage,
  IconLayers,
  IconLock,
  IconMagnet,
  IconPlus,
  IconRotateCw,
  IconSave,
  IconTrash,
  IconUnlock,
} from "../components/UiIcons.tsx";
import {
  VisualPageCanvas,
  type VisualPageDropImagePayload,
} from "../components/VisualPageCanvas.tsx";
import {
  importProjectImage,
  importProjectImageBytes,
  isTauriRuntime,
  openTexDocument,
  saveTexDocument,
  type DirEntryItem,
} from "../fsClient.ts";
import {
  resolveFilePreview,
  resolveProjectImagePreview,
} from "../imagePreviewHelper.ts";
import {
  isPendingVisualImageSrc,
  persistPendingImagesInSpec,
  registerPendingVisualImage,
} from "../pendingVisualImages.ts";
import { verifyGeneratedLatex } from "../../packages/transpilers/hash/guard.ts";
import { CodeMirrorPane } from "../editor/CodeMirrorPane.tsx";
import { getUiDirection, type UiLang } from "../i18n/translations.ts";
import { useUiStore } from "../stores/useUiStore.ts";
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
  initialEphemeralPages?: Record<string, string>;
  initialEphemeralSpecs?: Record<string, VisualPageSpec>;
  onOpenCoverTexInTab?: (absPath: string) => void;
  onOpenCoverCodeTab?: () => void;
  onApplyDocumentTex: (
    nextTex: string,
    statusMessage: string,
    ephemeralPage?: { relPath: string; generatedLatex: string; spec: VisualPageSpec }
  ) => void;
  onClose: () => void;
}

function parentDirOf(path: string): string {
  const norm = path.replace(/\\/g, "/");
  const idx = norm.lastIndexOf("/");
  return idx > 0 ? norm.slice(0, idx) : ".";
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
  initialEphemeralPages,
  initialEphemeralSpecs,
  onOpenCoverTexInTab,
  onOpenCoverCodeTab,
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
  const [expertMode, setExpertMode] = useState<boolean>(false);
  const [customRawLatex, setCustomRawLatex] = useState<string>("");
  const [isCustomCover, setIsCustomCover] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [importPathInput, setImportPathInput] = useState<string>("");
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const pendingPickElementIdRef = useRef<string | null>(null);
  const coverPageDropPayload = useUiStore((s) => s.coverPageDropPayload);
  const setCoverPageDropPayload = useUiStore((s) => s.setCoverPageDropPayload);

  // Load saved pages when modal opens (merging in-memory specs so pending logos survive reopen)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg(null);
    setStatusMsg(null);
    void listProjectVisualPages(projectTexPath)
      .then((res) => {
        if (cancelled) return;
        const merged = [...res.pages];
        if (initialEphemeralSpecs) {
          for (const ephSpec of Object.values(initialEphemeralSpecs)) {
            const idx = merged.findIndex((p) => p.id === ephSpec.id);
            if (idx >= 0) {
              merged[idx] = ephSpec;
            } else {
              merged.push(ephSpec);
            }
          }
        }
        setPages(merged);
        const firstId = merged[0]?.id ?? "cover";
        setActivePageId(firstId);
        setSelectedId(merged[0]?.elements[0]?.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, projectTexPath, initialEphemeralSpecs]);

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

  // Load existing <stem>/<stem>-cover.tex (or legacy wathiqa-page-<id>.tex) to detect manual expert edits
  useEffect(() => {
    if (!isOpen || !activePage) return;
    let cancelled = false;
    const relPath = getVisualPageTexRelPath(activePage.id, projectTexPath);
    const legacyRelPath = getVisualPageTexRelPath(activePage.id);
    const eph = initialEphemeralPages?.[relPath] ?? initialEphemeralPages?.[legacyRelPath];

    const inspectContent = (raw: string) => {
      const check = verifyGeneratedLatex(raw);
      const isCustom =
        !check.isUntouched || raw.includes("% wathiqa-custom-cover");
      setIsCustomCover(isCustom);
      setCustomRawLatex(raw);
    };

    if (isTauriRuntime() && projectTexPath) {
      const absPath = `${parentDirOf(projectTexPath)}/${relPath}`;
      const legacyAbsPath = `${parentDirOf(projectTexPath)}/${legacyRelPath}`;
      void openTexDocument(absPath)
        .catch(() => openTexDocument(legacyAbsPath))
        .then((loaded) => {
          if (!cancelled) inspectContent(loaded.content);
        })
        .catch(() => {
          if (cancelled) return;
          if (eph) {
            inspectContent(eph);
          } else {
            setIsCustomCover(false);
            setCustomRawLatex(transpileVisualPageToLatex(activePage));
          }
        });
    } else if (eph) {
      inspectContent(eph);
    } else {
      setIsCustomCover(false);
      setCustomRawLatex(transpileVisualPageToLatex(activePage));
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, projectTexPath, activePage?.id, initialEphemeralPages]);

  const handleSaveCustomLatex = async () => {
    if (!activePage) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const relPath = getVisualPageTexRelPath(activePage.id, projectTexPath);
      const header = "% wathiqa-custom-cover (mode libre — non écrasé automatiquement par le Studio)\n";
      const finalLatex = customRawLatex.startsWith("% wathiqa-custom-cover")
        ? customRawLatex
        : `${header}${customRawLatex}`;

      if (isTauriRuntime() && projectTexPath && !isReadonlyCorpus) {
        const absPath = `${parentDirOf(projectTexPath)}/${relPath}`;
        await saveTexDocument({
          path: absPath,
          content: finalLatex,
          lineEnding: "LF",
          hasBom: false,
        });
      }

      const { tex, insertedInput } = ensureVisualPageInputInDocument(
        currentTexContent,
        activePage.id,
        activePage.role,
        projectTexPath,
      );
      setCustomRawLatex(finalLatex);
      setIsCustomCover(true);
      const msg = insertedInput
        ? `Page libre enregistrée & \\input{${relPath}} inséré`
        : `Code libre ${relPath} enregistré (protégé contre l'écrasement)`;
      onApplyDocumentTex(tex, msg, {
        relPath,
        generatedLatex: finalLatex,
        spec: activePage,
      });
      setStatusMsg(msg);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSaving(false);
    }
  };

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

  const handleDropImageAt = useCallback(
    async (payload: VisualPageDropImagePayload) => {
      if (!activePage) return;
      setErrorMsg(null);

      let resolvedSrc = "";
      let naturalWidth = 0;
      let naturalHeight = 0;
      let storedInMemory = false;
      const rawPath = payload.projectImagePath?.trim() ?? "";

      if (rawPath) {
        if (
          isTauriRuntime() &&
          projectTexPath &&
          !isReadonlyCorpus &&
          (rawPath.startsWith("/") || /^[A-Za-z]:\\/.test(rawPath))
        ) {
          try {
            const imported = await importProjectImage({
              projectTexPath,
              sourceImagePath: rawPath,
              copyToImagesDir: true,
            });
            resolvedSrc = imported.latexPath;
          } catch (err) {
            setErrorMsg(String(err));
            return;
          }
        } else {
          resolvedSrc = rawPath;
        }
        const probed = await resolveProjectImagePreview(projectTexPath, resolvedSrc);
        if (probed) {
          naturalWidth = probed.naturalWidth;
          naturalHeight = probed.naturalHeight;
          probed.revoke?.();
        }
      } else if (payload.file) {
        const fileWithPath = payload.file as File & { path?: string };
        const filePreview = await resolveFilePreview(payload.file);
        if (filePreview) {
          naturalWidth = filePreview.preview.naturalWidth;
          naturalHeight = filePreview.preview.naturalHeight;
        }

        if (isTauriRuntime() && projectTexPath && !isReadonlyCorpus) {
          try {
            if (fileWithPath.path) {
              const imported = await importProjectImage({
                projectTexPath,
                sourceImagePath: fileWithPath.path,
                copyToImagesDir: true,
              });
              resolvedSrc = imported.latexPath;
            } else if (filePreview) {
              const imported = await importProjectImageBytes({
                projectTexPath,
                fileName: payload.file.name,
                bytes: filePreview.bytes,
              });
              resolvedSrc = imported.latexPath;
            }
            filePreview?.preview.revoke?.();
          } catch (err) {
            filePreview?.preview.revoke?.();
            setErrorMsg(String(err));
            return;
          }
        } else if (filePreview) {
          const pending = registerPendingVisualImage({
            fileName: payload.file.name,
            bytes: filePreview.bytes,
            previewUrl: filePreview.preview.url,
            naturalWidth: filePreview.preview.naturalWidth,
            naturalHeight: filePreview.preview.naturalHeight,
            isPdf: filePreview.preview.isPdf,
          });
          resolvedSrc = pending.src;
          storedInMemory = true;
        }
      }

      if (!resolvedSrc) return;

      const naturalAspectRatio =
        naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : undefined;
      const svgNote = /\.svg$/i.test(rawPath || payload.file?.name || resolvedSrc)
        ? " (Astuce : sous pdflatex, préférez PNG/JPG/PDF)"
        : "";
      const memNote = storedInMemory
        ? " (en mémoire — sera copié dans images/ à l'enregistrement du .tex)"
        : "";
      const displayLabel =
        (rawPath || payload.file?.name || resolvedSrc).replace(/\\/g, "/").split("/").pop() ||
        "Logo";

      const paper = getPaperDimensionsMm(activePage.paperFormat);

      if (payload.targetElementId) {
        setPages((list) =>
          list.map((p) =>
            p.id === activePage.id
              ? {
                  ...p,
                  elements: p.elements.map((el) => {
                    if (el.id !== payload.targetElementId || el.type !== "image") {
                      return el;
                    }
                    if (naturalWidth > 0 && naturalHeight > 0) {
                      const cx = el.xMm + el.widthMm / 2;
                      const cy = el.yMm + el.heightMm / 2;
                      const maxSide = Math.max(el.widthMm, el.heightMm, 28);
                      const fitted = fitSizeToAspectRatio(
                        naturalWidth,
                        naturalHeight,
                        maxSide,
                        maxSide,
                      );
                      return {
                        ...el,
                        src: resolvedSrc,
                        label: displayLabel,
                        keepAspectRatio: true,
                        naturalAspectRatio,
                        widthMm: fitted.widthMm,
                        heightMm: fitted.heightMm,
                        xMm: Math.max(
                          0,
                          Math.min(
                            paper.widthMm - fitted.widthMm,
                            Math.round((cx - fitted.widthMm / 2) * 100) / 100,
                          ),
                        ),
                        yMm: Math.max(
                          0,
                          Math.min(
                            paper.heightMm - fitted.heightMm,
                            Math.round((cy - fitted.heightMm / 2) * 100) / 100,
                          ),
                        ),
                      };
                    }
                    return {
                      ...el,
                      src: resolvedSrc,
                      label: displayLabel,
                      naturalAspectRatio,
                    };
                  }),
                }
              : p,
          ),
        );
        setSelectedId(payload.targetElementId);
        setStatusMsg(`Logo mis à jour : ${displayLabel}${memNote}${svgNote}`);
        return;
      }

      const fitted = fitSizeToAspectRatio(naturalWidth, naturalHeight, 38, 38);
      const widthMm = fitted.widthMm;
      const heightMm = fitted.heightMm;
      const xMm = Math.max(
        0,
        Math.min(paper.widthMm - widthMm, Math.round((payload.xMm - widthMm / 2) * 10) / 10),
      );
      const yMm = Math.max(
        0,
        Math.min(paper.heightMm - heightMm, Math.round((payload.yMm - heightMm / 2) * 10) / 10),
      );
      const created: VisualImageElement = {
        id: makeElementId("image"),
        type: "image",
        label: displayLabel,
        xMm,
        yMm,
        widthMm,
        heightMm,
        src: resolvedSrc,
        keepAspectRatio: true,
        opacity: 1,
        rotationDeg: 0,
        shape: "rect",
        naturalAspectRatio,
      };
      setPages((list) =>
        list.map((p) =>
          p.id === activePage.id ? { ...p, elements: [...p.elements, created] } : p,
        ),
      );
      setSelectedId(created.id);
      setStatusMsg(`Logo ajouté sur la page de garde : ${displayLabel}${memNote}${svgNote}`);
    },
    [activePage, isReadonlyCorpus, projectTexPath],
  );

  useEffect(() => {
    if (!isOpen || !coverPageDropPayload || !activePage) return;
    const { paths, position } = coverPageDropPayload;
    setCoverPageDropPayload(null);
    if (!paths.length) return;

    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const pxPerMm = 2.85 * zoom;
    const sheetEl = sheetRef.current;

    let xMm = 24;
    let yMm = 20;
    let targetElementId: string | null = null;

    if (sheetEl && position) {
      const rect = sheetEl.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const inRect = (px: number, py: number) =>
        px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
      let clientX = position.x;
      let clientY = position.y;
      if (!inRect(clientX, clientY) && dpr > 1 && inRect(position.x / dpr, position.y / dpr)) {
        clientX = position.x / dpr;
        clientY = position.y / dpr;
      }
      xMm = Math.max(0, Math.min(paper.widthMm, (clientX - rect.left) / pxPerMm));
      yMm = Math.max(0, Math.min(paper.heightMm, (clientY - rect.top) / pxPerMm));
      for (let i = activePage.elements.length - 1; i >= 0; i--) {
        const el = activePage.elements[i]!;
        if (
          el.type === "image" &&
          xMm >= el.xMm &&
          xMm <= el.xMm + el.widthMm &&
          yMm >= el.yMm &&
          yMm <= el.yMm + el.heightMm
        ) {
          targetElementId = el.id;
          break;
        }
      }
    }

    void (async () => {
      for (let idx = 0; idx < paths.length; idx++) {
        await handleDropImageAt({
          projectImagePath: paths[idx]!,
          xMm: Math.min(paper.widthMm - 10, xMm + idx * 12),
          yMm: Math.min(paper.heightMm - 10, yMm + idx * 6),
          targetElementId: idx === 0 ? targetElementId : null,
        });
      }
    })();
  }, [
    activePage,
    coverPageDropPayload,
    handleDropImageAt,
    isOpen,
    setCoverPageDropPayload,
    zoom,
  ]);

  const handleImageNaturalSize = useCallback(
    (elementId: string, naturalWidth: number, naturalHeight: number) => {
      if (naturalWidth <= 0 || naturalHeight <= 0) return;
      const ratio = naturalWidth / naturalHeight;
      setPages((list) =>
        list.map((p) =>
          p.id === activePageId
            ? {
                ...p,
                elements: p.elements.map((el) =>
                  el.id === elementId && el.type === "image" && !el.naturalAspectRatio
                    ? { ...el, naturalAspectRatio: ratio }
                    : el,
                ),
              }
            : p,
        ),
      );
    },
    [activePageId],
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
    if (kind === "image") {
      pendingPickElementIdRef.current = null;
      filePickerRef.current?.click();
      return;
    }
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const id = makeElementId(kind);
    let created: VisualPageElement;

    if (kind === "text") {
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
    let resolvedSrc = trimmed;
    if (
      isTauriRuntime() &&
      projectTexPath &&
      !isReadonlyCorpus &&
      (trimmed.startsWith("/") || /^[A-Za-z]:\\/.test(trimmed))
    ) {
      try {
        const imported = await importProjectImage({
          projectTexPath,
          sourceImagePath: trimmed,
          copyToImagesDir: true,
        });
        resolvedSrc = imported.latexPath;
      } catch (err) {
        setErrorMsg(String(err));
        return;
      }
    }

    const probed = await resolveProjectImagePreview(projectTexPath, resolvedSrc);
    const naturalWidth = probed?.naturalWidth ?? 0;
    const naturalHeight = probed?.naturalHeight ?? 0;
    probed?.revoke?.();

    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const currentEl = activePage.elements.find((e) => e.id === elementId);
    const displayLabel = resolvedSrc.replace(/\\/g, "/").split("/").pop() || "Logo";

    if (currentEl && currentEl.type === "image" && naturalWidth > 0 && naturalHeight > 0) {
      const cx = currentEl.xMm + currentEl.widthMm / 2;
      const cy = currentEl.yMm + currentEl.heightMm / 2;
      const maxSide = Math.max(currentEl.widthMm, currentEl.heightMm, 28);
      const fitted = fitSizeToAspectRatio(naturalWidth, naturalHeight, maxSide, maxSide);
      handleUpdateElement(elementId, {
        src: resolvedSrc,
        label: displayLabel,
        keepAspectRatio: true,
        naturalAspectRatio: naturalWidth / naturalHeight,
        widthMm: fitted.widthMm,
        heightMm: fitted.heightMm,
        xMm: Math.max(
          0,
          Math.min(paper.widthMm - fitted.widthMm, Math.round((cx - fitted.widthMm / 2) * 100) / 100),
        ),
        yMm: Math.max(
          0,
          Math.min(paper.heightMm - fitted.heightMm, Math.round((cy - fitted.heightMm / 2) * 100) / 100),
        ),
      });
    } else {
      handleUpdateElement(elementId, {
        src: resolvedSrc,
        label: displayLabel,
        ...(naturalWidth > 0 && naturalHeight > 0
          ? { naturalAspectRatio: naturalWidth / naturalHeight }
          : {}),
      });
    }
    setImportPathInput("");
    setStatusMsg(`Image importée : ${resolvedSrc}`);
  };

  const handleResizeNumericDimension = (
    el: VisualPageElement,
    axis: "width" | "height",
    rawVal: number,
  ) => {
    if (!Number.isFinite(rawVal)) return;
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    if (el.type === "image" && el.keepAspectRatio && el.widthMm > 0 && el.heightMm > 0) {
      const ratio = el.widthMm / el.heightMm;
      if (axis === "width") {
        const w = Math.max(4, Math.min(paper.widthMm, rawVal));
        const h = Math.max(4, Math.round((w / ratio) * 100) / 100);
        handleUpdateElement(el.id, { widthMm: Math.round(w * 100) / 100, heightMm: h });
      } else {
        const h = Math.max(4, Math.min(paper.heightMm, rawVal));
        const w = Math.max(4, Math.round((h * ratio) * 100) / 100);
        handleUpdateElement(el.id, { widthMm: w, heightMm: Math.round(h * 100) / 100 });
      }
      return;
    }
    if (axis === "width") {
      handleUpdateElement(el.id, { widthMm: Math.max(2, rawVal) });
    } else {
      handleUpdateElement(el.id, { heightMm: Math.max(1, rawVal) });
    }
  };

  const handleScaleImageFromCenter = (imgEl: VisualImageElement, targetMaxSideMm: number) => {
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const clampedTarget = Math.max(8, Math.min(paper.widthMm - 8, targetMaxSideMm));
    const currentMax = Math.max(imgEl.widthMm, imgEl.heightMm, 1);
    const scale = clampedTarget / currentMax;
    const nextW = Math.max(4, Math.round(imgEl.widthMm * scale * 100) / 100);
    const nextH = Math.max(4, Math.round(imgEl.heightMm * scale * 100) / 100);
    const cx = imgEl.xMm + imgEl.widthMm / 2;
    const cy = imgEl.yMm + imgEl.heightMm / 2;
    handleUpdateElement(imgEl.id, {
      widthMm: nextW,
      heightMm: nextH,
      xMm: Math.max(0, Math.min(paper.widthMm - nextW, Math.round((cx - nextW / 2) * 100) / 100)),
      yMm: Math.max(0, Math.min(paper.heightMm - nextH, Math.round((cy - nextH / 2) * 100) / 100)),
    });
  };

  const handleResetImageNativeRatio = (imgEl: VisualImageElement) => {
    const ratio = imgEl.naturalAspectRatio;
    if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return;
    const paper = getPaperDimensionsMm(activePage.paperFormat);
    const cx = imgEl.xMm + imgEl.widthMm / 2;
    const cy = imgEl.yMm + imgEl.heightMm / 2;
    const maxSide = Math.max(imgEl.widthMm, imgEl.heightMm, 14);
    const fitted = fitSizeToAspectRatio(ratio, 1, maxSide, maxSide);
    handleUpdateElement(imgEl.id, {
      widthMm: fitted.widthMm,
      heightMm: fitted.heightMm,
      keepAspectRatio: true,
      xMm: Math.max(
        0,
        Math.min(paper.widthMm - fitted.widthMm, Math.round((cx - fitted.widthMm / 2) * 100) / 100),
      ),
      yMm: Math.max(
        0,
        Math.min(paper.heightMm - fitted.heightMm, Math.round((cy - fitted.heightMm / 2) * 100) / 100),
      ),
    });
  };

  const handleSaveAndInsert = async (forceOverwriteManual = false) => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const relPath = getVisualPageTexRelPath(activePage.id, projectTexPath);
      let pageToSave = activePage;
      if (isTauriRuntime() && projectTexPath && !isReadonlyCorpus) {
        const persisted = await persistPendingImagesInSpec(projectTexPath, activePage);
        if (persisted.persistedCount > 0) {
          pageToSave = persisted.spec;
          updateActivePage(() => pageToSave);
        }
      }
      let generatedLatex = transpileVisualPageToLatex(pageToSave);
      if (!isReadonlyCorpus) {
        const res = await saveProjectVisualPage({
          projectTexPath,
          spec: pageToSave,
          forceOverwriteManual,
        });
        generatedLatex = res.generatedLatex;
      }

      const { tex, insertedInput, addedPackages } = ensureVisualPageInputInDocument(
        currentTexContent,
        pageToSave.id,
        pageToSave.role,
        projectTexPath,
      );

      const pkgNote =
        addedPackages.length > 0 ? ` (+ ${addedPackages.join(", ")})` : "";
      const insertNote = insertedInput
        ? `\\input{${relPath}} inséré${pkgNote}`
        : `Page mise à jour (${relPath})${pkgNote}`;

      onApplyDocumentTex(tex, insertNote, { relPath, generatedLatex, spec: pageToSave });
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
            aria-pressed={expertMode}
            className={`wq-studio-btn${expertMode ? " is-active" : ""}`}
            onClick={() => {
              if (!expertMode && !customRawLatex && activePage) {
                setCustomRawLatex(transpileVisualPageToLatex(activePage));
              }
              setExpertMode((v) => !v);
            }}
          >
            <IconCode size={14} />
            <span>{expertMode ? "Éditeur Visuel" : "Code LaTeX libre"}</span>
          </button>

          {isCustomCover && (
            <span className="wq-modal-pill" title="Ce fichier a été modifié librement en LaTeX">
              Personnalisée
            </span>
          )}

          {(onOpenCoverCodeTab || (projectTexPath && onOpenCoverTexInTab)) && (
            <button
              type="button"
              className="wq-studio-btn"
              onClick={() => {
                if (onOpenCoverCodeTab) {
                  onOpenCoverCodeTab();
                  return;
                }
                if (projectTexPath && onOpenCoverTexInTab) {
                  const relPath = getVisualPageTexRelPath(activePage.id, projectTexPath);
                  onOpenCoverTexInTab(`${parentDirOf(projectTexPath)}/${relPath}`);
                }
              }}
              title="Éditer .wathiqa/wathiqa-page-cover.tex dans l'éditeur Code principal"
            >
              <IconFileText size={14} />
              <span>Éditer .tex</span>
            </button>
          )}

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
            onClick={() =>
              expertMode ? void handleSaveCustomLatex() : void handleSaveAndInsert(false)
            }
            className="wq-studio-btn is-primary"
          >
            <IconSave size={14} />
            <span>
              {saving
                ? "Enregistrement…"
                : expertMode
                  ? "Enregistrer Code libre"
                  : "Enregistrer & Insérer dans .tex"}
            </span>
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

      {/* Main 3-column Studio Body OR Full Expert LaTeX Editor */}
      {expertMode ? (
        <div className="wq-studio-expert-wrap">
          <div className="wq-studio-expert-bar">
            <span>
              <strong>{getVisualPageTexRelPath(activePage.id, projectTexPath)}</strong> — Mode Expert libre
              ({customRawLatex.split("\n").length} lignes)
            </span>
            <div className="wq-studio-topbar-group">
              <button
                type="button"
                className="wq-studio-btn is-sm"
                onClick={() => {
                  setCustomRawLatex(transpileVisualPageToLatex(activePage));
                  setStatusMsg("Code copié depuis la mise en page visuelle (non sauvegardé).");
                }}
              >
                Copier depuis le visuel
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-danger"
                onClick={() => {
                  setIsCustomCover(false);
                  setCustomRawLatex(transpileVisualPageToLatex(activePage));
                  void handleSaveAndInsert(true);
                }}
              >
                Réinitialiser vers le Studio visuel
              </button>
            </div>
          </div>
          <div
            className="wq-studio-code-editor"
            style={{ padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                e.stopPropagation();
                void handleSaveCustomLatex();
              }
            }}
          >
            <CodeMirrorPane
              docSessionId={activePage.id.length * 97 + 7}
              value={customRawLatex}
              mode="code"
              uiLang={uiLang}
              onChange={(next) => setCustomRawLatex(next)}
              onCursorChange={() => {}}
              onForwardSync={() => {}}
            />
          </div>
        </div>
      ) : (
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

          {/* Draggable Institution Logos / Project Images */}
          <div className="wq-studio-section">
            <div className="wq-studio-row-between">
              <strong className="wq-studio-section-title">Logos (glisser sur la page)</strong>
              <button
                type="button"
                className="wq-studio-btn is-xs"
                onClick={() => {
                  pendingPickElementIdRef.current =
                    selectedElement?.type === "image" ? selectedElement.id : null;
                  filePickerRef.current?.click();
                }}
              >
                + Fichier
              </button>
            </div>
            <input
              ref={filePickerRef}
              type="file"
              accept="image/*,.pdf,.eps"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                void handleDropImageAt({
                  file,
                  xMm: 28,
                  yMm: 24,
                  targetElementId: pendingPickElementIdRef.current,
                });
                pendingPickElementIdRef.current = null;
              }}
            />
            {folderImages.length > 0 ? (
              <div className="wq-studio-row">
                {folderImages.slice(0, 14).map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-wathiqa-image", item.path);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => {
                      const targetId =
                        selectedElement?.type === "image" ? selectedElement.id : null;
                      void handleDropImageAt({
                        projectImagePath: item.path,
                        xMm: 28,
                        yMm: 24,
                        targetElementId: targetId,
                      });
                    }}
                    className="wq-studio-btn is-xs"
                    title="Glisser sur la page de garde (ou cliquer pour insérer)"
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            ) : (
              <div className="wq-studio-empty">
                Glissez un logo PNG/JPG/PDF depuis votre dossier directement sur la page de garde.
              </div>
            )}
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
              sheetRef={sheetRef}
              onSelect={setSelectedId}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
              onDuplicateElement={handleDuplicateElement}
              onReorderElement={handleReorderElement}
              onImageNaturalSize={handleImageNaturalSize}
              onPickImageForElement={(elementId) => {
                pendingPickElementIdRef.current = elementId;
                filePickerRef.current?.click();
              }}
              onDropImageAt={(payload) => void handleDropImageAt(payload)}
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
                    <label className="wq-studio-label">
                      Largeur (mm)
                      {selectedElement.type === "image" && selectedElement.keepAspectRatio ? " 🔒" : ""}
                    </label>
                    <input
                      type="number"
                      min={2}
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.widthMm}
                      onChange={(e) =>
                        handleResizeNumericDimension(selectedElement, "width", Number(e.target.value))
                      }
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">
                      Hauteur (mm)
                      {selectedElement.type === "image" && selectedElement.keepAspectRatio ? " 🔒" : ""}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      className="wq-studio-input"
                      value={selectedElement.heightMm}
                      onChange={(e) =>
                        handleResizeNumericDimension(selectedElement, "height", Number(e.target.value))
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
                    const maxSideMm = Math.round(Math.max(imgEl.widthMm, imgEl.heightMm));
                    const rotDeg = normalizeRotationDeg(imgEl.rotationDeg);
                    const shape: VisualImageShape = imgEl.shape === "circle" ? "circle" : "rect";
                    const isSvg = /\.svg$/i.test(imgEl.src.trim());
                    const isPending = isPendingVisualImageSrc(imgEl.src);
                    return (
                      <div className="wq-studio-section">
                        {/* Primary Pick + Native Ratio Actions */}
                        <div className="wq-studio-grid-2">
                          <button
                            type="button"
                            className="wq-studio-btn is-sm is-primary"
                            onClick={() => {
                              pendingPickElementIdRef.current = imgEl.id;
                              filePickerRef.current?.click();
                            }}
                          >
                            <IconImage size={13} />
                            <span>{imgEl.src ? "Changer logo…" : "Choisir logo…"}</span>
                          </button>
                          <button
                            type="button"
                            className="wq-studio-btn is-sm"
                            disabled={!imgEl.naturalAspectRatio}
                            title="Restaurer les proportions originales du fichier"
                            onClick={() => handleResetImageNativeRatio(imgEl)}
                          >
                            <span>Ratio natif</span>
                          </button>
                        </div>

                        {isPending && (
                          <div className="wq-studio-notice-soft">
                            Logo affiché depuis la mémoire. Enregistrez votre document <code>.tex</code> pour le copier automatiquement dans <code>images/</code>.
                          </div>
                        )}
                        {isSvg && (
                          <div className="wq-studio-notice-soft">
                            Format <code>.svg</code> : aperçu OK ici, mais préférez <strong>PNG/JPG/PDF</strong> si vous compilez avec <code>pdflatex</code>.
                          </div>
                        )}

                        {/* Quick Scale (Agrandir / Minimiser) */}
                        <div>
                          <label className="wq-studio-label">
                            Taille du logo ({maxSideMm} mm · grand côté)
                          </label>
                          <div className="wq-studio-scale-row">
                            <button
                              type="button"
                              className="wq-studio-btn is-xs"
                              title="Minimiser (−10%)"
                              disabled={Boolean(imgEl.locked)}
                              onClick={() =>
                                handleScaleImageFromCenter(imgEl, Math.max(8, maxSideMm * 0.9))
                              }
                            >
                              −
                            </button>
                            <input
                              type="range"
                              min={10}
                              max={180}
                              step={1}
                              disabled={Boolean(imgEl.locked)}
                              value={Math.min(180, Math.max(10, maxSideMm))}
                              onChange={(e) =>
                                handleScaleImageFromCenter(imgEl, Number(e.target.value))
                              }
                              className="wq-studio-range"
                            />
                            <button
                              type="button"
                              className="wq-studio-btn is-xs"
                              title="Agrandir (+10%)"
                              disabled={Boolean(imgEl.locked)}
                              onClick={() =>
                                handleScaleImageFromCenter(imgEl, Math.min(190, maxSideMm * 1.1))
                              }
                            >
                              +
                            </button>
                          </div>
                          <div className="wq-studio-presets-row" style={{ marginTop: 6 }}>
                            {[20, 30, 45, 60].map((presetMm) => (
                              <button
                                key={presetMm}
                                type="button"
                                disabled={Boolean(imgEl.locked)}
                                className={`wq-studio-btn is-xs${Math.abs(maxSideMm - presetMm) <= 1 ? " is-active" : ""}`}
                                onClick={() => handleScaleImageFromCenter(imgEl, presetMm)}
                              >
                                {presetMm} mm
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Aspect Lock & Position Lock */}
                        <div className="wq-studio-grid-2">
                          <button
                            type="button"
                            aria-pressed={imgEl.keepAspectRatio}
                            className={`wq-studio-btn is-sm${imgEl.keepAspectRatio ? " is-active" : ""}`}
                            onClick={() =>
                              handleUpdateElement(imgEl.id, {
                                keepAspectRatio: !imgEl.keepAspectRatio,
                              })
                            }
                          >
                            {imgEl.keepAspectRatio ? <IconLock size={13} /> : <IconUnlock size={13} />}
                            <span>Ratio lié</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={Boolean(imgEl.locked)}
                            className={`wq-studio-btn is-sm${imgEl.locked ? " is-active" : ""}`}
                            onClick={() =>
                              handleUpdateElement(imgEl.id, { locked: !imgEl.locked })
                            }
                          >
                            {imgEl.locked ? <IconLock size={13} /> : <IconUnlock size={13} />}
                            <span>{imgEl.locked ? "Verrouillé" : "Libre"}</span>
                          </button>
                        </div>

                        {/* Rotation */}
                        <div>
                          <label className="wq-studio-label">Rotation ({rotDeg}°)</label>
                          <div className="wq-studio-row-tight">
                            <input
                              type="number"
                              min={-180}
                              max={180}
                              step={1}
                              disabled={Boolean(imgEl.locked)}
                              className="wq-studio-input"
                              value={rotDeg}
                              onChange={(e) =>
                                handleUpdateElement(imgEl.id, {
                                  rotationDeg: normalizeRotationDeg(Number(e.target.value)),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="wq-studio-btn is-xs"
                              disabled={Boolean(imgEl.locked)}
                              onClick={() =>
                                handleUpdateElement(imgEl.id, {
                                  rotationDeg: normalizeRotationDeg(rotDeg - 90),
                                })
                              }
                            >
                              −90°
                            </button>
                            <button
                              type="button"
                              className="wq-studio-btn is-xs"
                              disabled={Boolean(imgEl.locked) || rotDeg === 0}
                              onClick={() => handleUpdateElement(imgEl.id, { rotationDeg: 0 })}
                            >
                              0°
                            </button>
                            <button
                              type="button"
                              className="wq-studio-btn is-xs"
                              disabled={Boolean(imgEl.locked)}
                              onClick={() =>
                                handleUpdateElement(imgEl.id, {
                                  rotationDeg: normalizeRotationDeg(rotDeg + 90),
                                })
                              }
                            >
                              <IconRotateCw size={12} />
                            </button>
                          </div>
                        </div>

                        {/* Shape & Corner Radius */}
                        <div>
                          <label className="wq-studio-label">Forme &amp; découpe TikZ</label>
                          <div className="wq-studio-grid-2">
                            <button
                              type="button"
                              aria-pressed={shape === "rect"}
                              className={`wq-studio-btn is-sm${shape === "rect" ? " is-active" : ""}`}
                              onClick={() => handleUpdateElement(imgEl.id, { shape: "rect" })}
                            >
                              Rectangle
                            </button>
                            <button
                              type="button"
                              aria-pressed={shape === "circle"}
                              className={`wq-studio-btn is-sm${shape === "circle" ? " is-active" : ""}`}
                              onClick={() => handleUpdateElement(imgEl.id, { shape: "circle" })}
                            >
                              Cercle / Ovale
                            </button>
                          </div>
                        </div>

                        {shape === "rect" && (
                          <div>
                            <label className="wq-studio-label">
                              Coins arrondis ({(imgEl.cornerRadiusMm ?? 0).toFixed(1)} mm)
                            </label>
                            <input
                              type="range"
                              min={0}
                              max={20}
                              step={0.5}
                              value={imgEl.cornerRadiusMm ?? 0}
                              onChange={(e) =>
                                handleUpdateElement(imgEl.id, {
                                  cornerRadiusMm: Number(e.target.value),
                                })
                              }
                              className="wq-studio-range"
                            />
                          </div>
                        )}

                        {/* Border & Opacity */}
                        <div className="wq-studio-grid-2">
                          <div>
                            <label className="wq-studio-label">Bordure (pt)</label>
                            <input
                              type="number"
                              min={0}
                              max={8}
                              step={0.2}
                              className="wq-studio-input"
                              value={imgEl.borderWidthPt ?? 0}
                              onChange={(e) => {
                                const bw = Math.max(0, Number(e.target.value));
                                handleUpdateElement(imgEl.id, {
                                  borderWidthPt: bw,
                                  ...(bw > 0 && !imgEl.borderColor
                                    ? { borderColor: "#1E3A5F" }
                                    : {}),
                                });
                              }}
                            />
                          </div>
                          <div>
                            <label className="wq-studio-label">Couleur bordure</label>
                            <ColorPalettePicker
                              value={imgEl.borderColor ?? undefined}
                              fallbackColor="#1E3A5F"
                              compact
                              allowReset
                              resetLabel="Sans"
                              onChange={(hex) =>
                                handleUpdateElement(imgEl.id, {
                                  borderColor: hex ?? null,
                                  ...(hex && !(imgEl.borderWidthPt && imgEl.borderWidthPt > 0)
                                    ? { borderWidthPt: 1 }
                                    : !hex
                                      ? { borderWidthPt: 0 }
                                      : {}),
                                })
                              }
                            />
                          </div>
                        </div>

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

                        {/* Source path & Project images */}
                        <div>
                          <label className="wq-studio-label">
                            Chemin image LaTeX (ex. images/logo.png)
                          </label>
                          <input
                            dir="ltr"
                            className="wq-studio-input"
                            value={imgEl.src}
                            placeholder="images/logo-univ.png"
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
      )}
    </div>
  );
};
