import React, { useEffect, useMemo, useState } from "react";
import {
  computeAntiOverfullCalibration,
  DEFAULT_TEXTWIDTH_CM,
  estimateTikzWidthCm,
  getBuiltinTikzHeadingTemplates,
  mirrorTikzFigureSpecRtl,
  normalizeHexColor,
  resolveTikzDependencies,
  transpileTikzCalibrationProbe,
  transpileTikzDecorationBlock,
  transpileTikzToLatex,
  type CustomTikzHeadingsMap,
  type CustomTikzTocLevelsMap,
  type ThemePaletteConfig,
  type TikzAnchor,
  type TikzArrowKind,
  type TikzBadgeShape,
  type TikzDecorationAlignment,
  type TikzDecorationCategory,
  type TikzDecorationItem,
  type TikzEdgeRouting,
  type TikzEdgeSpec,
  type TikzEmbeddedPayload,
  type TikzGradientMode,
  type TikzHeadingLevel,
  type TikzNodeFontFamily,
  type TikzNodeFontSize,
  type TikzNodeShape,
  type TikzNodeSpec,
  type TikzNodeTextAlign,
  type TikzNumberingDecorationConfig,
  type TikzStrokeStyle,
  type TocTargetId,
  type WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import {
  compileTikzStandalone,
  type TikzStandaloneResult,
} from "../compilerClient.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import {
  IconAlignCenter,
  IconAlignCenterV,
  IconAlignLeft,
  IconAlignRight,
  IconBringFront,
  IconCheck,
  IconClose,
  IconCode,
  IconCopy,
  IconGrid,
  IconMagnet,
  IconPalette,
  IconPlay,
  IconPlus,
  IconRedo,
  IconSave,
  IconSendBack,
  IconTikz,
  IconTrash,
  IconUndo,
} from "../components/UiIcons.tsx";
import { isTauriRuntime } from "../fsClient.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import {
  deleteTikzDecorationFromLibrary,
  getAllTikzDecorations,
  loadSavedTikzDecorations,
  saveTikzDecorationToLibrary,
} from "./tikzDecorationLibrary.ts";
import { TikzSvgCanvas } from "./TikzSvgCanvas.tsx";

export interface TikzStudioModalProps {
  isOpen: boolean;
  themePalette?: ThemePaletteConfig;
  themeFontFamily?: string;
  availableFonts?: readonly string[];
  targetTextWidthCm?: number;
  uiLang?: UiLang;
  initialPayload?: TikzEmbeddedPayload | null;
  initialHeadingLevel?: TikzHeadingLevel | null;
  initialHeadingFigure?: WathiqaFigureSpec | null;
  initialTocTarget?: TocTargetId | null;
  initialTocFigure?: WathiqaFigureSpec | null;
  customTikzHeadings?: CustomTikzHeadingsMap;
  customTikzTocHeader?: WathiqaFigureSpec;
  customTikzTocLevels?: CustomTikzTocLevelsMap;
  onAssignTikzHeading?: (
    level: TikzHeadingLevel,
    figure: WathiqaFigureSpec | null,
  ) => void;
  onAssignTikzToc?: (
    target: TocTargetId,
    figure: WathiqaFigureSpec | null,
  ) => void;
  tikzNumbering?: TikzNumberingDecorationConfig;
  onUpdateTikzNumbering?: (next: TikzNumberingDecorationConfig) => void;
  onInsertTikzDiagram: (payload: {
    latexBlock: string;
    requiredPackages: string[];
    requiredTikzLibraries: string[];
    embeddedPayload: TikzEmbeddedPayload;
  }) => void;
  onClose: () => void;
}

function createStarterDiagram(
  kind: "flowchart" | "architecture" | "math",
  primaryHex: string,
  accentHex: string,
): WathiqaFigureSpec {
  if (kind === "math") {
    return {
      schemaVersion: 1,
      id: "graphe-math",
      title: "Graphe orienté mathématique",
      scale: 1,
      gridStepCm: 0.5,
      nodes: [
        {
          id: "A",
          shape: "circle",
          xCm: 0,
          yCm: 1,
          widthCm: 1.3,
          heightCm: 1.3,
          label: "$A$",
          fillColor: "#F8FAFC",
          strokeColor: primaryHex,
        },
        {
          id: "B",
          shape: "circle",
          xCm: 4.5,
          yCm: 1,
          widthCm: 1.3,
          heightCm: 1.3,
          label: "$B$",
          fillColor: "#ECFDF5",
          strokeColor: accentHex,
        },
      ],
      edges: [
        {
          id: "e1",
          from: "A",
          to: "B",
          arrow: "latex",
          routing: "bend-left",
          bendDeg: 25,
          label: "$f(x) = x^2$",
          labelPos: "above",
          strokeColor: primaryHex,
        },
        {
          id: "e2",
          from: "B",
          to: "A",
          arrow: "latex",
          routing: "bend-left",
          bendDeg: 25,
          label: "$f^{-1}$",
          labelPos: "below",
          strokeStyle: "dashed",
          strokeColor: accentHex,
        },
      ],
    };
  }

  if (kind === "architecture") {
    return {
      schemaVersion: 1,
      id: "architecture-systeme",
      title: "Architecture modulaire",
      scale: 1,
      gridStepCm: 0.5,
      nodes: [
        {
          id: "ui",
          shape: "rounded",
          xCm: 0,
          yCm: 1.5,
          widthCm: 2.6,
          heightCm: 1,
          label: "Interface\nUtilisateur",
          fillColor: "#EFF6FF",
          strokeColor: primaryHex,
          dropShadow: true,
        },
        {
          id: "core",
          shape: "rounded",
          xCm: 4.5,
          yCm: 1.5,
          widthCm: 2.6,
          heightCm: 1,
          label: "Moteur\nMétier",
          fillColor: "#F8FAFC",
          strokeColor: primaryHex,
        },
        {
          id: "db",
          shape: "cylinder",
          xCm: 9,
          yCm: 1.5,
          widthCm: 2.2,
          heightCm: 1.1,
          label: "Base",
          fillColor: "#ECFDF5",
          strokeColor: accentHex,
        },
      ],
      edges: [
        {
          id: "e1",
          from: "ui",
          fromAnchor: "east",
          to: "core",
          toAnchor: "west",
          arrow: "both",
          routing: "straight",
          label: "API",
          strokeColor: primaryHex,
        },
        {
          id: "e2",
          from: "core",
          fromAnchor: "east",
          to: "db",
          toAnchor: "west",
          arrow: "stealth",
          routing: "straight",
          label: "SQL",
          strokeColor: accentHex,
        },
      ],
      groups: [
        {
          id: "grpApp",
          nodeIds: ["ui", "core"],
          label: "Couche Applicative",
          fillColor: "#F1F5F9",
          strokeColor: "#64748B",
          strokeStyle: "dashed",
          paddingMm: 5,
        },
      ],
    };
  }

  return {
    schemaVersion: 1,
    id: "organigramme",
    title: "Organigramme scientifique",
    scale: 1,
    gridStepCm: 0.5,
    nodes: [
      {
        id: "in",
        shape: "rounded",
        xCm: 1,
        yCm: 3.5,
        widthCm: 2.6,
        heightCm: 0.9,
        label: "Données $X$",
        fillColor: "#F8FAFC",
        strokeColor: primaryHex,
      },
      {
        id: "cond",
        shape: "diamond",
        xCm: 1,
        yCm: 1,
        widthCm: 2.4,
        heightCm: 1.4,
        label: "$\\epsilon < 10^{-3}$ ?",
        fillColor: "#FFFBEB",
        strokeColor: accentHex,
      },
      {
        id: "out",
        shape: "rectangle",
        xCm: 5.5,
        yCm: 1,
        widthCm: 2.6,
        heightCm: 0.9,
        label: "Résultat final",
        fillColor: "#ECFDF5",
        strokeColor: primaryHex,
      },
    ],
    edges: [
      {
        id: "e1",
        from: "in",
        fromAnchor: "south",
        to: "cond",
        toAnchor: "north",
        arrow: "stealth",
        routing: "straight",
        strokeColor: primaryHex,
      },
      {
        id: "e2",
        from: "cond",
        fromAnchor: "east",
        to: "out",
        toAnchor: "west",
        arrow: "stealth",
        routing: "straight",
        label: "Oui",
        labelPos: "above",
        strokeColor: accentHex,
      },
    ],
  };
}

function createBlankDecoration(primaryHex: string): WathiqaFigureSpec {
  return {
    schemaVersion: 1,
    id: `deco-${Date.now().toString(36)}`,
    title: "Nouvelle décoration",
    scale: 1,
    gridStepCm: 0.25,
    nodes: [
      {
        id: "n1",
        shape: "circle",
        xCm: 1,
        yCm: 1,
        widthCm: 1.0,
        heightCm: 1.0,
        label: "1",
        fillColor: primaryHex,
        strokeColor: primaryHex,
        textColor: "#FFFFFF",
        strokeWidthPt: 1.2,
        dropShadow: true,
      },
    ],
    edges: [],
  };
}

export const TikzStudioModal: React.FC<TikzStudioModalProps> = ({
  isOpen,
  themePalette,
  themeFontFamily,
  availableFonts = [],
  targetTextWidthCm = DEFAULT_TEXTWIDTH_CM,
  uiLang = "fr",
  initialPayload = null,
  initialHeadingLevel = null,
  initialHeadingFigure = null,
  initialTocTarget = null,
  initialTocFigure = null,
  customTikzHeadings,
  customTikzTocHeader,
  customTikzTocLevels,
  onAssignTikzHeading,
  onAssignTikzToc,
  tikzNumbering,
  onUpdateTikzNumbering,
  onInsertTikzDiagram,
  onClose,
}) => {
  const dir = getUiDirection(uiLang);
  const t = UI_TRANSLATIONS[uiLang];
  const primaryHex = `#${normalizeHexColor(themePalette?.primary ?? "1E3A5F", "1E3A5F")}`;
  const accentHex = `#${normalizeHexColor(themePalette?.accent ?? "0F766E", "0F766E")}`;

  const [savedDecorations, setSavedDecorations] = useState<TikzDecorationItem[]>(() =>
    loadSavedTikzDecorations(),
  );
  const allDecorations = useMemo(
    () => getAllTikzDecorations(savedDecorations, primaryHex, accentHex),
    [savedDecorations, primaryHex, accentHex],
  );
  const headingTemplates = useMemo(
    () => getBuiltinTikzHeadingTemplates(primaryHex, accentHex),
    [primaryHex, accentHex],
  );

  const [studioMode, setStudioMode] = useState<"decoration" | "diagram">("decoration");
  const [activeLibraryId, setActiveLibraryId] = useState<string | undefined>(undefined);
  const [decorationName, setDecorationName] = useState<string>("Pastille Numéro Exercice");
  const [decorationCategory, setDecorationCategory] =
    useState<TikzDecorationCategory>("badge");
  const [alignment, setAlignment] = useState<TikzDecorationAlignment>("left");
  const [fitToLineWidth, setFitToLineWidth] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [spec, setSpec] = useState<WathiqaFigureSpec>(() => {
    const first = getAllTikzDecorations([], primaryHex, accentHex)[0];
    return first ? JSON.parse(JSON.stringify(first.figure)) : createBlankDecoration(primaryHex);
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => spec.nodes[0]?.id ?? null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [showCode, setShowCode] = useState<boolean>(false);
  const [isProbingPdf, setIsProbingPdf] = useState<boolean>(false);
  const [standaloneProbe, setStandaloneProbe] = useState<TikzStandaloneResult | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"style" | "typo" | "document">("style");
  const [historyPast, setHistoryPast] = useState<WathiqaFigureSpec[]>([]);
  const [historyFuture, setHistoryFuture] = useState<WathiqaFigureSpec[]>([]);

  const commitSpec = (updater: (prev: WathiqaFigureSpec) => WathiqaFigureSpec) => {
    setSpec((prev) => {
      const next = updater(prev);
      if (next !== prev) {
        setHistoryPast((past) => [...past.slice(-29), prev]);
        setHistoryFuture([]);
      }
      return next;
    });
  };

  const handleUndo = () => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1]!;
      setHistoryFuture((fut) => [spec, ...fut.slice(0, 29)]);
      setSpec(previous);
      return past.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0]!;
      setHistoryPast((past) => [...past.slice(-29), spec]);
      setSpec(next);
      return fut.slice(1);
    });
  };

  const handleResizeNode = (id: string, widthCm: number, heightCm: number) => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, widthCm, heightCm } : n)),
    }));
  };

  const handleRotateNode = (id: string, rotateDeg: number) => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, rotateDeg } : n)),
    }));
  };

  const handleReorderLayer = (direction: "front" | "back") => {
    if (!selectedNodeId) return;
    commitSpec((prev) => {
      const target = prev.nodes.find((n) => n.id === selectedNodeId);
      if (!target) return prev;
      const others = prev.nodes.filter((n) => n.id !== selectedNodeId);
      return {
        ...prev,
        nodes: direction === "front" ? [...others, target] : [target, ...others],
      };
    });
  };

  const handleAlignSelectedNode = (mode: "left" | "centerX" | "right" | "centerY") => {
    if (!selectedNodeId || spec.nodes.length < 2) return;
    commitSpec((prev) => {
      const target = prev.nodes.find((n) => n.id === selectedNodeId);
      if (!target) return prev;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of prev.nodes) {
        minX = Math.min(minX, n.xCm);
        maxX = Math.max(maxX, n.xCm);
        minY = Math.min(minY, n.yCm);
        maxY = Math.max(maxY, n.yCm);
      }
      const nextX =
        mode === "left"
          ? minX
          : mode === "right"
            ? maxX
            : mode === "centerX"
              ? Math.round(((minX + maxX) / 2) * 100) / 100
              : target.xCm;
      const nextY =
        mode === "centerY"
          ? Math.round(((minY + maxY) / 2) * 100) / 100
          : target.yCm;
      return {
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === selectedNodeId ? { ...n, xCm: nextX, yCm: nextY } : n,
        ),
      };
    });
  };

  // Clear stale standalone measurement whenever figure geometry changes
  useEffect(() => {
    setStandaloneProbe(null);
  }, [spec]);

  // Sync incoming payload when re-editing an existing TikZ block from the Word page
  useEffect(() => {
    if (!isOpen || !initialPayload) return;
    setStudioMode(initialPayload.kind);
    setDecorationName(initialPayload.name || initialPayload.figure.title);
    setAlignment(initialPayload.alignment);
    setFitToLineWidth(initialPayload.fitToLineWidth);
    setActiveLibraryId(undefined);
    const cloned = JSON.parse(JSON.stringify(initialPayload.figure)) as WathiqaFigureSpec;
    setSpec(cloned);
    setSelectedNodeId(cloned.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
  }, [isOpen, initialPayload]);

  // Auto-load a specific heading level (part..subparagraph) when opened from the Word heading bar or Decoration Builder
  useEffect(() => {
    if (!isOpen || !initialHeadingLevel || initialPayload) return;
    const assigned = customTikzHeadings?.[initialHeadingLevel];
    const tpl = headingTemplates.find((t) => t.level === initialHeadingLevel);
    const source = initialHeadingFigure ?? assigned ?? tpl?.figure;
    if (!source) return;
    const cloned = JSON.parse(JSON.stringify(source)) as WathiqaFigureSpec;
    setStudioMode("decoration");
    setSpec(cloned);
    setDecorationName(tpl?.name ?? `Style ${initialHeadingLevel}`);
    setAlignment("left");
    setFitToLineWidth(true);
    setActiveLibraryId(undefined);
    setSelectedNodeId(cloned.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
    setInspectorTab("document");
  }, [isOpen, initialHeadingLevel, initialHeadingFigure, initialPayload, customTikzHeadings, headingTemplates]);

  // Auto-load a specific TOC target (header or part..subparagraph) when opened from TocDecorationBuilder
  useEffect(() => {
    if (!isOpen || !initialTocTarget || initialPayload) return;
    const assigned =
      initialTocTarget === "header"
        ? customTikzTocHeader
        : customTikzTocLevels?.[initialTocTarget];
    const source = initialTocFigure ?? assigned;
    if (!source) return;
    const cloned = JSON.parse(JSON.stringify(source)) as WathiqaFigureSpec;
    setStudioMode("decoration");
    setSpec(cloned);
    setDecorationName(
      initialTocTarget === "header"
        ? "En-tête Table des matières"
        : `Ligne TDM \\${initialTocTarget}{}`,
    );
    setAlignment("left");
    setFitToLineWidth(true);
    setActiveLibraryId(undefined);
    setSelectedNodeId(cloned.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
    setInspectorTab("document");
  }, [
    isOpen,
    initialTocTarget,
    initialTocFigure,
    initialPayload,
    customTikzTocHeader,
    customTikzTocLevels,
  ]);

  const deps = useMemo(() => resolveTikzDependencies(spec), [spec]);
  const estimatedWidthCm = useMemo(() => estimateTikzWidthCm(spec), [spec]);
  const calibration = useMemo(
    () =>
      computeAntiOverfullCalibration(
        spec,
        targetTextWidthCm,
        standaloneProbe?.logText,
      ),
    [spec, targetTextWidthCm, standaloneProbe?.logText],
  );

  const handleRunStandaloneProbe = async () => {
    if (!isTauriRuntime()) {
      setSaveFeedback("Compilation standalone disponible dans l'app bureau Tauri.");
      window.setTimeout(() => setSaveFeedback(null), 2600);
      return;
    }
    setIsProbingPdf(true);
    try {
      const probeTex = transpileTikzCalibrationProbe(spec, targetTextWidthCm);
      const res = await compileTikzStandalone(probeTex);
      setStandaloneProbe(res);
      if (res.success) {
        setSaveFeedback(`Standalone OK en ${res.durationMs} ms`);
      } else {
        setSaveFeedback(res.errorSummary ?? "Erreur standalone pdflatex");
      }
      window.setTimeout(() => setSaveFeedback(null), 3000);
    } catch (err) {
      setSaveFeedback(`Échec standalone : ${String(err)}`);
      window.setTimeout(() => setSaveFeedback(null), 3000);
    } finally {
      setIsProbingPdf(false);
    }
  };

  const currentPayload = useMemo<TikzEmbeddedPayload>(
    () => ({
      v: 1,
      kind: studioMode,
      name: decorationName.trim() || spec.title || "Décoration TikZ",
      alignment,
      fitToLineWidth,
      figure: { ...spec, title: decorationName.trim() || spec.title },
    }),
    [studioMode, decorationName, alignment, fitToLineWidth, spec],
  );

  const transpiledBlock = useMemo(
    () => transpileTikzDecorationBlock(currentPayload),
    [currentPayload],
  );
  const transpiledRaw = useMemo(() => transpileTikzToLatex(spec), [spec]);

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

  if (!isOpen) return null;

  const selectedNode = spec.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdge = spec.edges.find((e) => e.id === selectedEdgeId) ?? null;

  const handleLoadDecoration = (item: TikzDecorationItem) => {
    const cloned = JSON.parse(JSON.stringify(item.figure)) as WathiqaFigureSpec;
    setStudioMode("decoration");
    setSpec(cloned);
    setDecorationName(item.name);
    setDecorationCategory(item.category);
    setAlignment(item.alignment);
    setFitToLineWidth(item.fitToLineWidth);
    setActiveLibraryId(item.builtin ? undefined : item.id);
    setSelectedNodeId(cloned.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
  };

  const handleSaveToLibrary = () => {
    const { items, saved } = saveTikzDecorationToLibrary(savedDecorations, {
      id: activeLibraryId,
      name: decorationName,
      category: decorationCategory,
      alignment,
      fitToLineWidth,
      figure: spec,
    });
    setSavedDecorations(items);
    setActiveLibraryId(saved.id);
    setSaveFeedback("Enregistré dans la bibliothèque !");
    window.setTimeout(() => setSaveFeedback(null), 2200);
  };

  const handleSaveAsNewCopy = () => {
    const { items, saved } = saveTikzDecorationToLibrary(savedDecorations, {
      name: `${decorationName.trim() || "Décoration"} (copie)`,
      category: decorationCategory,
      alignment,
      fitToLineWidth,
      figure: spec,
    });
    setSavedDecorations(items);
    setActiveLibraryId(saved.id);
    setDecorationName(saved.name);
    setSaveFeedback("Copie enregistrée !");
    window.setTimeout(() => setSaveFeedback(null), 2200);
  };

  const handleDeleteFromLibrary = (id: string) => {
    const next = deleteTikzDecorationFromLibrary(savedDecorations, id);
    setSavedDecorations(next);
    if (activeLibraryId === id) {
      setActiveLibraryId(undefined);
    }
  };

  const handleInsertLibraryItemDirectly = (item: TikzDecorationItem) => {
    const payload: TikzEmbeddedPayload = {
      v: 1,
      kind: "decoration",
      name: item.name,
      alignment: item.alignment,
      fitToLineWidth: item.fitToLineWidth,
      figure: JSON.parse(JSON.stringify(item.figure)) as WathiqaFigureSpec,
    };
    const res = transpileTikzDecorationBlock(payload);
    onInsertTikzDiagram({
      latexBlock: `${res.latexBlock}\n`,
      requiredPackages: res.dependencies.packages,
      requiredTikzLibraries: res.dependencies.tikzLibraries,
      embeddedPayload: payload,
    });
  };

  const handleAddNode = (shape: TikzNodeShape) => {
    const idx = spec.nodes.length + 1;
    const id = `n${idx}_${Math.random().toString(36).slice(2, 4)}`;
    const node: TikzNodeSpec = {
      id,
      shape,
      xCm: Math.round((1 + (idx % 4) * 2.2) * 4) / 4,
      yCm: Math.round((1.5 + Math.floor(idx / 4) * 1.25) * 4) / 4,
      widthCm: shape === "circle" ? 1.0 : 2.6,
      heightCm: shape === "circle" ? 1.0 : shape === "diamond" ? 1.2 : 0.85,
      label: shape === "circle" ? `${idx}` : `Élément ${idx}`,
      fillColor: shape === "circle" ? primaryHex : "#F8FAFC",
      strokeColor: primaryHex,
      textColor: shape === "circle" ? "#FFFFFF" : "#181A1F",
      strokeWidthPt: 1,
    };
    setSpec((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setSelectedEdgeId(null);
    setSelectedNodeId(id);
  };

  const handleDuplicateSelectedNode = () => {
    if (!selectedNode) return;
    const id = `n${spec.nodes.length + 1}_${Math.random().toString(36).slice(2, 4)}`;
    const copy: TikzNodeSpec = {
      ...selectedNode,
      id,
      xCm: Math.round((selectedNode.xCm + 0.75) * 100) / 100,
      yCm: Math.round((selectedNode.yCm - 0.5) * 100) / 100,
    };
    setSpec((prev) => ({ ...prev, nodes: [...prev.nodes, copy] }));
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const handleMoveNode = (id: string, xCm: number, yCm: number) => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, xCm, yCm } : n)),
    }));
  };

  const handleUpdateNode = (id: string, patch: Partial<TikzNodeSpec>) => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  };

  const handleUpdateEdge = (id: string, patch: Partial<TikzEdgeSpec>) => {
    setSpec((prev) => ({
      ...prev,
      edges: prev.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const handleConnectEdge = (
    fromId: string,
    fromAnchor: TikzAnchor,
    toId: string,
    toAnchor: TikzAnchor,
  ) => {
    const id = `e${spec.edges.length + 1}_${Math.random().toString(36).slice(2, 5)}`;
    const edge: TikzEdgeSpec = {
      id,
      from: fromId,
      to: toId,
      fromAnchor,
      toAnchor,
      arrow: studioMode === "decoration" ? "none" : "stealth",
      routing: "straight",
      strokeColor: primaryHex,
      strokeWidthPt: 1.2,
    };
    setSpec((prev) => ({ ...prev, edges: [...prev.edges, edge] }));
    setSelectedNodeId(null);
    setSelectedEdgeId(id);
  };

  const handleDeleteSelection = () => {
    if (selectedNodeId) {
      setSpec((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter(
          (e) => e.from !== selectedNodeId && e.to !== selectedNodeId,
        ),
        groups: prev.groups
          ?.map((g) => ({
            ...g,
            nodeIds: g.nodeIds.filter((nid) => nid !== selectedNodeId),
          }))
          .filter((g) => g.nodeIds.length > 0),
      }));
      setSelectedNodeId(null);
    } else if (selectedEdgeId) {
      setSpec((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
    }
  };

  const handleToggleRtlMirror = () => {
    commitSpec((prev) => ({
      ...mirrorTikzFigureSpecRtl(prev),
      rtlMirror: !prev.rtlMirror,
    }));
  };

  const handleSyncThemeColors = () => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n, i) => ({
        ...n,
        strokeColor: i % 2 === 0 ? primaryHex : accentHex,
        ...(n.textColor === "#FFFFFF"
          ? { fillColor: i % 2 === 0 ? primaryHex : accentHex }
          : {}),
      })),
      edges: prev.edges.map((e) => ({
        ...e,
        strokeColor: primaryHex,
      })),
    }));
  };

  const handleInsertIntoDoc = () => {
    onInsertTikzDiagram({
      latexBlock: `${transpiledBlock.latexBlock}\n`,
      requiredPackages: transpiledBlock.dependencies.packages,
      requiredTikzLibraries: transpiledBlock.dependencies.tikzLibraries,
      embeddedPayload: currentPayload,
    });
  };

  const userSavedList = allDecorations.filter((d) => !d.builtin);
  const builtinList = allDecorations.filter((d) => d.builtin);

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label="Atelier TikZ"
      className="wq-studio-backdrop"
    >
      {/* Header Toolbar */}
      <div className="wq-studio-topbar">
        <div className="wq-studio-topbar-group">
          <strong className="wq-studio-title">
            <IconTikz size={16} />
            <span>Atelier TikZ</span>
          </strong>
          <div className="wq-studio-segmented" role="group" aria-label="Mode de l'atelier TikZ">
            <button
              type="button"
              aria-pressed={studioMode === "decoration"}
              onClick={() => setStudioMode("decoration")}
              className={`wq-studio-seg-btn${studioMode === "decoration" ? " is-active" : ""}`}
            >
              Décorations
            </button>
            <button
              type="button"
              aria-pressed={studioMode === "diagram"}
              onClick={() => setStudioMode("diagram")}
              className={`wq-studio-seg-btn${studioMode === "diagram" ? " is-active" : ""}`}
            >
              Schémas
            </button>
          </div>
          <span className="wq-studio-meta-pill">
            {estimatedWidthCm.toFixed(1)} cm ·{" "}
            {deps.tikzLibraries.length > 0 ? deps.tikzLibraries.join(", ") : "TikZ pur"}
          </span>
        </div>

        <div className="wq-studio-topbar-group">
          <button
            type="button"
            aria-pressed={showGrid}
            className={`wq-studio-btn${showGrid ? " is-active" : ""}`}
            onClick={() => setShowGrid((v) => !v)}
          >
            <IconGrid size={14} />
            <span>Grille</span>
          </button>
          <select
            aria-label="Pas de grille"
            value={spec.gridStepCm}
            onChange={(e) =>
              setSpec((p) => ({ ...p, gridStepCm: Number(e.target.value) }))
            }
            className="wq-studio-select is-auto"
          >
            <option value={0.25}>0.25 cm</option>
            <option value={0.5}>0.5 cm</option>
            <option value={1}>1 cm</option>
          </select>
          <button
            type="button"
            aria-pressed={snapToGrid}
            className={`wq-studio-btn${snapToGrid ? " is-active" : ""}`}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            <IconMagnet size={14} />
            <span>Aimant</span>
          </button>
          <button
            type="button"
            aria-pressed={Boolean(spec.rtlMirror)}
            className={`wq-studio-btn${spec.rtlMirror ? " is-active" : ""}`}
            title={t.tikzRtlMirrorTitle}
            onClick={handleToggleRtlMirror}
          >
            <span aria-hidden="true">⇄</span>
            <span>{t.tikzRtlMirrorBtn}</span>
          </button>
          <button type="button" className="wq-studio-btn" onClick={handleSyncThemeColors}>
            <IconPalette size={14} />
            <span>Thème</span>
          </button>
          <select
            aria-label="Zoom du canvas"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="wq-studio-select is-auto"
          >
            <option value={0.8}>80%</option>
            <option value={1}>100%</option>
            <option value={1.2}>120%</option>
          </select>
          <button
            type="button"
            aria-pressed={showCode}
            className={`wq-studio-btn${showCode ? " is-active" : ""}`}
            onClick={() => setShowCode((v) => !v)}
          >
            <IconCode size={14} />
            <span>{showCode ? "Canvas SVG" : "Code TikZ"}</span>
          </button>
          <button
            type="button"
            className={`wq-studio-btn${
              standaloneProbe?.success === true
                ? " is-probe-ok"
                : standaloneProbe?.success === false
                  ? " is-probe-err"
                  : ""
            }`}
            disabled={isProbingPdf}
            onClick={() => void handleRunStandaloneProbe()}
            title="Compiler ce schéma isolément via standalone (< 1 s) et mesurer les Overfull \hbox"
          >
            <IconPlay size={13} />
            <span>
              {isProbingPdf
                ? "Test PDF…"
                : standaloneProbe?.success
                  ? `PDF OK (${standaloneProbe.durationMs} ms)`
                  : "Tester PDF (< 1 s)"}
            </span>
          </button>
          {studioMode === "decoration" && (
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="wq-studio-btn is-active"
            >
              <IconSave size={14} />
              <span>Sauvegarder</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleInsertIntoDoc}
            className="wq-studio-btn is-primary"
          >
            <IconCheck size={14} />
            <span>{initialPayload ? "Mettre à jour" : "Insérer"}</span>
          </button>
          <button
            type="button"
            className="wq-studio-btn"
            onClick={onClose}
            aria-label="Fermer l'atelier TikZ"
          >
            <IconClose size={14} />
            <span>Fermer</span>
          </button>
        </div>
      </div>

      {/* 3-Column Body */}
      <div className="wq-studio-body">
        {/* Left: Library / Starters & Node Palette */}
        <aside className="wq-studio-sidebar" aria-label="Bibliothèque et formes TikZ">
          {studioMode === "decoration" ? (
            <>
              <div className="wq-studio-section">
                <div className="wq-studio-row-between">
                  <strong className="wq-studio-section-title">
                    Ma Bibliothèque ({userSavedList.length})
                  </strong>
                  <button
                    type="button"
                    className="wq-studio-btn is-sm"
                    onClick={() => {
                      const blank = createBlankDecoration(primaryHex);
                      setSpec(blank);
                      setDecorationName("Ma décoration");
                      setActiveLibraryId(undefined);
                      setAlignment("left");
                      setFitToLineWidth(false);
                      setSelectedNodeId(blank.nodes[0]?.id ?? null);
                      setSelectedEdgeId(null);
                    }}
                  >
                    <IconPlus size={12} />
                    <span>Vierge</span>
                  </button>
                </div>

                {userSavedList.length === 0 ? (
                  <div className="wq-studio-empty">
                    Aucune décoration enregistrée. Modifie un modèle ci-dessous puis clique sur{" "}
                    <strong>Sauvegarder</strong>.
                  </div>
                ) : (
                  <div className="wq-studio-stack-sm">
                    {userSavedList.map((item) => (
                      <div
                        key={item.id}
                        className={`wq-studio-lib-card${activeLibraryId === item.id ? " is-active" : ""}`}
                      >
                        <div className="wq-studio-lib-title">{item.name}</div>
                        <div className="wq-studio-row-tight">
                          <button
                            type="button"
                            className="wq-studio-btn is-xs is-grow"
                            onClick={() => handleLoadDecoration(item)}
                          >
                            Éditer
                          </button>
                          <button
                            type="button"
                            className="wq-studio-btn is-xs is-primary"
                            onClick={() => handleInsertLibraryItemDirectly(item)}
                          >
                            Insérer
                          </button>
                          <button
                            type="button"
                            className="wq-studio-btn is-xs is-icon is-danger"
                            onClick={() => handleDeleteFromLibrary(item.id)}
                            title="Supprimer de la bibliothèque"
                            aria-label={`Supprimer ${item.name} de la bibliothèque`}
                          >
                            <IconTrash size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="wq-studio-section">
                <strong className="wq-studio-section-title">
                  Modèles Titres (Chapitre / Section / Paragraphe)
                </strong>
                <div className="wq-studio-stack-sm">
                  {headingTemplates.map((tpl) => {
                    const isAssigned = Boolean(customTikzHeadings?.[tpl.level]);
                    return (
                      <button
                        key={tpl.level}
                        type="button"
                        className={`wq-studio-tpl-btn${isAssigned ? " is-active" : ""}`}
                        onClick={() => {
                          const existingAssigned = customTikzHeadings?.[tpl.level];
                          const source = existingAssigned ?? tpl.figure;
                          const cloned = JSON.parse(JSON.stringify(source)) as WathiqaFigureSpec;
                          setStudioMode("decoration");
                          setSpec(cloned);
                          setDecorationName(tpl.name);
                          setActiveLibraryId(undefined);
                          setAlignment("left");
                          setFitToLineWidth(true);
                          setSelectedNodeId(cloned.nodes[0]?.id ?? null);
                          setSelectedEdgeId(null);
                        }}
                      >
                        <span className="wq-studio-tpl-head">
                          <span>{tpl.name}</span>
                          {isAssigned && <span className="wq-studio-tpl-badge">Actif</span>}
                        </span>
                        <span className="wq-studio-tpl-desc">{tpl.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="wq-studio-section">
                <strong className="wq-studio-section-title">
                  Modèles créatifs (TD / Cours)
                </strong>
                <div className="wq-studio-stack-sm">
                  {builtinList.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="wq-studio-tpl-btn"
                      onClick={() => handleLoadDecoration(item)}
                    >
                      <span className="wq-studio-tpl-head">
                        <span>{item.name}</span>
                      </span>
                      {item.description && (
                        <span className="wq-studio-tpl-desc">{item.description}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="wq-studio-section">
              <strong className="wq-studio-section-title">Modèles de schémas</strong>
              <div className="wq-studio-stack-sm">
                <button
                  type="button"
                  className="wq-studio-tpl-btn"
                  onClick={() => {
                    const s = createStarterDiagram("flowchart", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("in");
                    setSelectedEdgeId(null);
                  }}
                >
                  <span className="wq-studio-tpl-head">Organigramme décisionnel</span>
                </button>
                <button
                  type="button"
                  className="wq-studio-tpl-btn"
                  onClick={() => {
                    const s = createStarterDiagram("architecture", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("ui");
                    setSelectedEdgeId(null);
                  }}
                >
                  <span className="wq-studio-tpl-head">Architecture groupée</span>
                </button>
                <button
                  type="button"
                  className="wq-studio-tpl-btn"
                  onClick={() => {
                    const s = createStarterDiagram("math", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("A");
                    setSelectedEdgeId(null);
                  }}
                >
                  <span className="wq-studio-tpl-head">Graphe mathématique ($f(x)$)</span>
                </button>
              </div>
            </div>
          )}

          <div className="wq-studio-section">
            <strong className="wq-studio-section-title">Ajouter un nœud</strong>
            <div className="wq-studio-grid-2">
              {(
                [
                  ["rounded", "Arrondi"],
                  ["rectangle", "Rectangle"],
                  ["circle", "Cercle"],
                  ["ellipse", "Ellipse"],
                  ["diamond", "Losange"],
                  ["hexagon", "Hexagone"],
                  ["star", "Étoile"],
                  ["ribbon", "Ruban"],
                  ["chamfered", "Biseauté"],
                  ["banner", "Bannière"],
                  ["cylinder", "Cylindre"],
                  ["cloud", "Nuage"],
                  ["line", "Ligne / Barre"],
                  ["text", "Texte / $"],
                ] as Array<[TikzNodeShape, string]>
              ).map(([sh, lbl]) => (
                <button
                  key={sh}
                  type="button"
                  className="wq-studio-btn is-sm"
                  onClick={() => handleAddNode(sh)}
                >
                  <IconPlus size={12} />
                  <span>{lbl}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wq-studio-hint">
            <strong>Relier 2 nœuds :</strong> survole un nœud puis glisse depuis un point d&apos;ancre bleu vers un autre nœud.
          </div>
        </aside>

        {/* Center: Quick Figma Bar + SVG Canvas or TikZ Code */}
        <div className="wq-studio-stage">
          {/* Figma-style Quick Action Bar */}
          <div className="wq-studio-quickbar">
            <div className="wq-studio-row-tight">
              <button
                type="button"
                className="wq-studio-btn is-sm"
                disabled={historyPast.length === 0}
                onClick={handleUndo}
                title="Annuler"
              >
                <IconUndo size={13} />
                <span>Annuler</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                disabled={historyFuture.length === 0}
                onClick={handleRedo}
                title="Rétablir"
              >
                <IconRedo size={13} />
                <span>Rétablir</span>
              </button>
              <span className="wq-studio-divider" />
              <button
                type="button"
                className="wq-studio-btn is-sm"
                disabled={!selectedNode}
                onClick={() => handleReorderLayer("front")}
                title="Mettre au premier plan"
              >
                <IconBringFront size={13} />
                <span>Avant</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm"
                disabled={!selectedNode}
                onClick={() => handleReorderLayer("back")}
                title="Envoyer à l'arrière-plan"
              >
                <IconSendBack size={13} />
                <span>Arrière</span>
              </button>
              <span className="wq-studio-divider" />
              <button
                type="button"
                className="wq-studio-btn is-sm is-icon"
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("left")}
                title="Aligner à gauche"
                aria-label="Aligner à gauche"
              >
                <IconAlignLeft size={13} />
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-icon"
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("centerX")}
                title="Centrer horizontalement"
                aria-label="Centrer horizontalement"
              >
                <IconAlignCenter size={13} />
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-icon"
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("right")}
                title="Aligner à droite"
                aria-label="Aligner à droite"
              >
                <IconAlignRight size={13} />
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-icon"
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("centerY")}
                title="Centrer verticalement"
                aria-label="Centrer verticalement"
              >
                <IconAlignCenterV size={13} />
              </button>
            </div>
            <div className="wq-studio-row-tight">
              <button
                type="button"
                className="wq-studio-btn is-sm"
                disabled={!selectedNode}
                onClick={handleDuplicateSelectedNode}
              >
                <IconCopy size={13} />
                <span>Dupliquer</span>
              </button>
              <button
                type="button"
                className="wq-studio-btn is-sm is-danger"
                disabled={!selectedNode && !selectedEdge}
                onClick={handleDeleteSelection}
              >
                <IconTrash size={13} />
                <span>Supprimer</span>
              </button>
            </div>
          </div>

          {saveFeedback && (
            <div role="status" className="wq-studio-toast">
              {saveFeedback}
            </div>
          )}

          {calibration.status === "overfull" && !fitToLineWidth && (
            <div role="alert" className="wq-studio-overfull-alert">
              <span>
                <strong>
                  Overfull \hbox ({calibration.source === "measured" ? "mesuré TeX" : "estimé"}) :
                </strong>{" "}
                {calibration.widthCm.toFixed(1)} cm &gt; {calibration.targetTextWidthCm.toFixed(1)} cm (+{calibration.overflowCm.toFixed(1)} cm)
              </span>
              <div className="wq-studio-row">
                <button
                  type="button"
                  className="wq-studio-btn is-sm is-primary"
                  onClick={() =>
                    setSpec((prev) => ({ ...prev, scale: calibration.recommendedScale }))
                  }
                >
                  Calibrer à {calibration.recommendedScale}×
                </button>
                <button
                  type="button"
                  className="wq-studio-btn is-sm"
                  onClick={() => setFitToLineWidth(true)}
                >
                  Activer \resizebox
                </button>
              </div>
            </div>
          )}

          {showCode ? (
            <pre dir="ltr" className="wq-studio-code-pre">
              {transpiledRaw.texBody}
            </pre>
          ) : (
            <TikzSvgCanvas
              spec={spec}
              themePalette={themePalette}
              themeFontFamily={themeFontFamily}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              zoom={zoom}
              showGrid={showGrid}
              snapToGrid={snapToGrid}
              onSelectNode={setSelectedNodeId}
              onSelectEdge={setSelectedEdgeId}
              onMoveNode={handleMoveNode}
              onResizeNode={handleResizeNode}
              onRotateNode={handleRotateNode}
              onConnectEdge={handleConnectEdge}
              onDeleteSelection={handleDeleteSelection}
            />
          )}
        </div>

        {/* Right: Pro 3-Tab Inspector (Style · Typo · Document) */}
        <aside className="wq-studio-inspector" aria-label="Inspecteur de propriétés TikZ">
          <div className="wq-studio-inspector-tabs" role="tablist">
            {(
              [
                ["style", "Style"],
                ["typo", "Typo"],
                ["document", "Document"],
              ] as const
            ).map(([tabId, tabLabel]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tabId}
                onClick={() => setInspectorTab(tabId)}
                className={`wq-studio-inspector-tab${inspectorTab === tabId ? " is-active" : ""}`}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          <div className="wq-studio-inspector-scroll">
            {/* TAB 3: DOCUMENT (Nom, Alignement, 7 Niveaux de Titres & Numérotations) */}
            {inspectorTab === "document" && (
              <div className="wq-studio-section">
                <strong className="wq-studio-section-title">
                  {studioMode === "decoration" ? "Paramètres de la décoration" : "Paramètres du schéma"}
                </strong>
                <div>
                  <label className="wq-studio-label">Nom</label>
                  <input
                    className="wq-studio-input"
                    value={decorationName}
                    onChange={(e) => setDecorationName(e.target.value)}
                  />
                </div>
                <div className="wq-studio-grid-2">
                  <div>
                    <label className="wq-studio-label">Alignement</label>
                    <select
                      className="wq-studio-select"
                      value={alignment}
                      onChange={(e) => setAlignment(e.target.value as TikzDecorationAlignment)}
                    >
                      <option value="left">Gauche</option>
                      <option value="center">Centré</option>
                      <option value="right">Droite</option>
                    </select>
                  </div>
                  <div>
                    <label className="wq-studio-label">Échelle ({spec.scale}×)</label>
                    <input
                      type="number"
                      min={0.4}
                      max={2}
                      step={0.1}
                      className="wq-studio-input"
                      value={spec.scale}
                      onChange={(e) =>
                        setSpec((p) => ({
                          ...p,
                          scale: Math.max(0.4, Math.min(2, Number(e.target.value) || 1)),
                        }))
                      }
                    />
                  </div>
                </div>
                <label className="wq-studio-checkbox">
                  <input
                    type="checkbox"
                    checked={fitToLineWidth}
                    onChange={(e) => setFitToLineWidth(e.target.checked)}
                  />
                  <span>
                    Adapter à la largeur de page (<code>\linewidth</code>)
                  </span>
                </label>
                {studioMode === "decoration" && activeLibraryId && (
                  <button
                    type="button"
                    className="wq-studio-btn is-sm"
                    onClick={handleSaveAsNewCopy}
                  >
                    <IconCopy size={13} />
                    <span>Enregistrer comme nouvelle copie</span>
                  </button>
                )}
                {onAssignTikzHeading && (
                  <div className="wq-studio-subcard">
                    <strong className="wq-studio-section-title">
                      Appliquer ce dessin aux titres du document
                    </strong>
                    <span className="wq-studio-hint">
                      Utilise <code>{"{NUM}"}</code> et <code>{"{TITRE}"}</code> dans tes nœuds pour la numérotation et la table des matières automatiques.
                    </span>
                    <div className="wq-studio-grid-2">
                      {(
                        [
                          ["part", "Partie"],
                          ["chapter", "Chapitre"],
                          ["section", "Section"],
                          ["subsection", "Sous-section"],
                          ["subsubsection", "Sous-sous-sec."],
                          ["paragraph", "Paragraphe"],
                          ["subparagraph", "Sous-paragr."],
                        ] as Array<[TikzHeadingLevel, string]>
                      ).map(([lvl, label]) => {
                        const active = Boolean(customTikzHeadings?.[lvl]);
                        return (
                          <div key={lvl} className="wq-studio-row-tight">
                            <button
                              type="button"
                              aria-pressed={active}
                              className={`wq-studio-btn is-xs is-grow${active ? " is-primary" : ""}`}
                              onClick={() => {
                                onAssignTikzHeading(
                                  lvl,
                                  JSON.parse(JSON.stringify(spec)) as WathiqaFigureSpec,
                                );
                                setSaveFeedback(`Style TikZ assigné à \\${lvl}{}`);
                                window.setTimeout(() => setSaveFeedback(null), 2400);
                              }}
                            >
                              {active && <IconCheck size={11} />}
                              <span>{label}</span>
                            </button>
                            {active && (
                              <button
                                type="button"
                                className="wq-studio-btn is-xs is-icon is-danger"
                                title={`Réinitialiser \\${lvl} au style classique`}
                                aria-label={`Réinitialiser ${label}`}
                                onClick={() => {
                                  onAssignTikzHeading(lvl, null);
                                  setSaveFeedback(`Style \\${lvl}{} réinitialisé`);
                                  window.setTimeout(() => setSaveFeedback(null), 2000);
                                }}
                              >
                                <IconClose size={11} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onAssignTikzToc && (
                  <div className="wq-studio-subcard">
                    <strong className="wq-studio-section-title">
                      Appliquer ce dessin à la Table des matières
                    </strong>
                    <span className="wq-studio-hint">
                      Utilise <code>{"{TITRE}"}</code> pour l&apos;en-tête TDM, ou <code>{"{NUM}"}</code>, <code>{"{TITRE}"}</code> et <code>{"{PAGE}"}</code> pour chaque niveau (<code>part</code> → <code>subparagraph</code>).
                    </span>
                    <div className="wq-studio-grid-2">
                      {(
                        [
                          ["header", "En-tête TDM"],
                          ["part", "TDM · Partie"],
                          ["chapter", "TDM · Chapitre"],
                          ["section", "TDM · Section"],
                          ["subsection", "TDM · Sous-sec."],
                          ["subsubsection", "TDM · Sous-sous."],
                          ["paragraph", "TDM · Paragr."],
                          ["subparagraph", "TDM · Sous-par."],
                        ] as Array<[TocTargetId, string]>
                      ).map(([target, label]) => {
                        const active =
                          target === "header"
                            ? Boolean(customTikzTocHeader?.nodes.length)
                            : Boolean(customTikzTocLevels?.[target]?.nodes.length);
                        return (
                          <div key={target} className="wq-studio-row-tight">
                            <button
                              type="button"
                              aria-pressed={active}
                              className={`wq-studio-btn is-xs is-grow${active ? " is-primary" : ""}`}
                              onClick={() => {
                                onAssignTikzToc(
                                  target,
                                  JSON.parse(JSON.stringify(spec)) as WathiqaFigureSpec,
                                );
                                setSaveFeedback(
                                  target === "header"
                                    ? "En-tête TikZ TDM assigné"
                                    : `Style TikZ TDM assigné à \\${target}`,
                                );
                                window.setTimeout(() => setSaveFeedback(null), 2400);
                              }}
                            >
                              {active && <IconCheck size={11} />}
                              <span>{label}</span>
                            </button>
                            {active && (
                              <button
                                type="button"
                                className="wq-studio-btn is-xs is-icon is-danger"
                                title={`Réinitialiser ${label}`}
                                aria-label={`Réinitialiser ${label}`}
                                onClick={() => {
                                  onAssignTikzToc(target, null);
                                  setSaveFeedback(`${label} réinitialisé`);
                                  window.setTimeout(() => setSaveFeedback(null), 2000);
                                }}
                              >
                                <IconClose size={11} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onUpdateTikzNumbering && (
                  <div className="wq-studio-subcard">
                    <strong className="wq-studio-section-title">
                      Décoration TikZ des numérotations
                    </strong>
                    {(
                      [
                        ["enumerateBadge", "Listes numérotées (1, 2, 3)", primaryHex],
                        ["itemizeBadge", "Listes à puces (itemize)", accentHex],
                        ["descriptionBadge", "Listes définitions (description)", primaryHex],
                        ["pageNumberBadge", "Numéros de page (pied)", accentHex],
                        ["exerciseBadge", "Badges Exercices (\\wathiqaExercice)", primaryHex],
                      ] as const
                    ).map(([key, label, defColor]) => {
                      const cur = tikzNumbering?.[key];
                      const enabled = Boolean(cur?.enabled);
                      const shape: TikzBadgeShape = cur?.shape ?? "circle";
                      return (
                        <div key={key} className="wq-studio-row-between">
                          <label className="wq-studio-checkbox">
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) => {
                                const next: TikzNumberingDecorationConfig = {
                                  ...(tikzNumbering ?? {}),
                                  [key]: {
                                    enabled: e.target.checked,
                                    shape,
                                    fillColor: cur?.fillColor ?? defColor,
                                    strokeColor: cur?.strokeColor ?? defColor,
                                    textColor: cur?.textColor ?? "#FFFFFF",
                                    dropShadow: cur?.dropShadow ?? true,
                                  },
                                };
                                onUpdateTikzNumbering(next);
                              }}
                            />
                            <span>{label}</span>
                          </label>
                          {enabled && (
                            <select
                              value={shape}
                              onChange={(e) => {
                                const next: TikzNumberingDecorationConfig = {
                                  ...(tikzNumbering ?? {}),
                                  [key]: {
                                    enabled: true,
                                    shape: e.target.value as TikzBadgeShape,
                                    fillColor: cur?.fillColor ?? defColor,
                                    strokeColor: cur?.strokeColor ?? defColor,
                                    textColor: cur?.textColor ?? "#FFFFFF",
                                    dropShadow: cur?.dropShadow ?? true,
                                  },
                                };
                                onUpdateTikzNumbering(next);
                              }}
                              className="wq-studio-select is-compact"
                            >
                              <option value="circle">Cercle</option>
                              <option value="square">Carré</option>
                              <option value="rounded">Arrondi</option>
                              <option value="diamond">Losange</option>
                              <option value="pill">Pilule</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: TYPOGRAPHIE PAR NŒUD */}
            {inspectorTab === "typo" &&
              (selectedNode ? (
                <>
                  <div className="wq-studio-stack-xs">
                    <div className="wq-studio-row-between">
                      <label className="wq-studio-label wq-studio-label-inline">
                        Texte / Maths ($...$)
                      </label>
                      <div className="wq-studio-row-tight">
                        <button
                          type="button"
                          className="wq-studio-btn is-token"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              label: selectedNode.label ? `${selectedNode.label} {NUM}` : "{NUM}",
                            })
                          }
                        >
                          + {"{NUM}"}
                        </button>
                        <button
                          type="button"
                          className="wq-studio-btn is-token"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              label: selectedNode.label ? `${selectedNode.label} {TITRE}` : "{TITRE}",
                            })
                          }
                        >
                          + {"{TITRE}"}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      className="wq-studio-textarea"
                      value={selectedNode.label}
                      onChange={(e) => handleUpdateNode(selectedNode.id, { label: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="wq-studio-label">Police système réelle (\fontspec LuaLaTeX)</label>
                    <select
                      className="wq-studio-select"
                      value={selectedNode.customFontName ?? ""}
                      onChange={(e) =>
                        handleUpdateNode(selectedNode.id, {
                          customFontName: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">Par défaut (famille ci-dessous)</option>
                      {availableFonts.slice(0, 120).map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">Famille LaTeX</label>
                      <select
                        className="wq-studio-select"
                        value={selectedNode.fontFamily ?? "serif"}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            fontFamily: e.target.value as TikzNodeFontFamily,
                          })
                        }
                      >
                        <option value="serif">Serif (académique)</option>
                        <option value="sans">Sans-serif (moderne)</option>
                        <option value="mono">Monospace (code)</option>
                      </select>
                    </div>
                    <div>
                      <label className="wq-studio-label">Taille LaTeX</label>
                      <select
                        className="wq-studio-select"
                        value={selectedNode.fontSize ?? "small"}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            fontSize: e.target.value as TikzNodeFontSize,
                          })
                        }
                      >
                        <option value="tiny">Tiny (très petit)</option>
                        <option value="scriptsize">Scriptsize</option>
                        <option value="footnotesize">Footnotesize</option>
                        <option value="small">Small (défaut)</option>
                        <option value="normalsize">Normal</option>
                        <option value="large">Large</option>
                        <option value="Large">Très Large</option>
                        <option value="LARGE">Titre (LARGE)</option>
                        <option value="huge">Géant (Huge)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="wq-studio-label">Style du texte</label>
                    <div className="wq-studio-grid-3">
                      <button
                        type="button"
                        aria-pressed={Boolean(selectedNode.fontBold)}
                        className={`wq-studio-btn is-bold${selectedNode.fontBold ? " is-active" : ""}`}
                        onClick={() =>
                          handleUpdateNode(selectedNode.id, { fontBold: !selectedNode.fontBold })
                        }
                      >
                        Gras
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(selectedNode.fontItalic)}
                        className={`wq-studio-btn is-italic${selectedNode.fontItalic ? " is-active" : ""}`}
                        onClick={() =>
                          handleUpdateNode(selectedNode.id, { fontItalic: !selectedNode.fontItalic })
                        }
                      >
                        Italique
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(selectedNode.uppercase)}
                        className={`wq-studio-btn${selectedNode.uppercase ? " is-active" : ""}`}
                        onClick={() =>
                          handleUpdateNode(selectedNode.id, { uppercase: !selectedNode.uppercase })
                        }
                      >
                        MAJ
                      </button>
                    </div>
                  </div>

                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">Alignement texte</label>
                      <select
                        className="wq-studio-select"
                        value={selectedNode.textAlign ?? "center"}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            textAlign: e.target.value as TikzNodeTextAlign,
                          })
                        }
                      >
                        <option value="left">Gauche</option>
                        <option value="center">Centré</option>
                        <option value="right">Droite</option>
                      </select>
                    </div>
                    <div>
                      <label className="wq-studio-label">Couleur du texte</label>
                      <ColorPalettePicker
                        value={selectedNode.textColor}
                        fallbackColor="#181A1F"
                        compact
                        onChange={(hex) => handleUpdateNode(selectedNode.id, { textColor: hex })}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="wq-studio-empty">
                  Sélectionne un nœud sur le canvas pour personnaliser sa police, sa taille, sa graisse et ses jetons <code>{"{NUM}"}</code> / <code>{"{TITRE}"}</code>.
                </div>
              ))}

            {/* TAB 1: STYLE & FORME (14 formes, dégradés, opacité, arrondi, double bordure, rotation) */}
            {inspectorTab === "style" &&
              (selectedNode ? (
                <>
                  <div className="wq-studio-row-between">
                    <strong className="wq-studio-section-title">Nœud ({selectedNode.id})</strong>
                    <div className="wq-studio-row-tight">
                      <button
                        type="button"
                        className="wq-studio-btn is-xs"
                        onClick={handleDuplicateSelectedNode}
                        title="Dupliquer ce nœud"
                      >
                        <IconCopy size={12} />
                        <span>Dupliquer</span>
                      </button>
                      <button
                        type="button"
                        className="wq-studio-btn is-xs is-danger"
                        onClick={handleDeleteSelection}
                      >
                        <IconTrash size={12} />
                        <span>Suppr.</span>
                      </button>
                    </div>
                  </div>
                  <div className="wq-studio-stack-xs">
                    <div className="wq-studio-row-between">
                      <label className="wq-studio-label wq-studio-label-inline">
                        Texte / Maths ($...$)
                      </label>
                      <div className="wq-studio-row-tight">
                        <button
                          type="button"
                          className="wq-studio-btn is-token"
                          title="Insérer le jeton de numéro automatique"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              label: selectedNode.label
                                ? `${selectedNode.label} {NUM}`
                                : "{NUM}",
                            })
                          }
                        >
                          + {"{NUM}"}
                        </button>
                        <button
                          type="button"
                          className="wq-studio-btn is-token"
                          title="Insérer le jeton du titre du chapitre / section / paragraphe"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              label: selectedNode.label
                                ? `${selectedNode.label} {TITRE}`
                                : "{TITRE}",
                            })
                          }
                        >
                          + {"{TITRE}"}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      className="wq-studio-textarea"
                      value={selectedNode.label}
                      onChange={(e) => handleUpdateNode(selectedNode.id, { label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">Forme</label>
                    <select
                      className="wq-studio-select"
                      value={selectedNode.shape}
                      onChange={(e) =>
                        handleUpdateNode(selectedNode.id, {
                          shape: e.target.value as TikzNodeShape,
                        })
                      }
                    >
                      <option value="rounded">Rectangle arrondi</option>
                      <option value="rectangle">Rectangle</option>
                      <option value="circle">Cercle (pastille)</option>
                      <option value="ellipse">Ellipse</option>
                      <option value="diamond">Losange</option>
                      <option value="hexagon">Hexagone</option>
                      <option value="star">Étoile (5 branches)</option>
                      <option value="ribbon">Ruban fléché</option>
                      <option value="chamfered">Rectangle biseauté</option>
                      <option value="banner">Bannière trapèze</option>
                      <option value="cylinder">Cylindre</option>
                      <option value="cloud">Nuage</option>
                      <option value="line">Ligne / Barre accent</option>
                      <option value="text">Texte pur</option>
                    </select>
                  </div>
                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">X (cm)</label>
                      <input
                        type="number"
                        step={0.25}
                        className="wq-studio-input"
                        value={selectedNode.xCm}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { xCm: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">Y (cm)</label>
                      <input
                        type="number"
                        step={0.25}
                        className="wq-studio-input"
                        value={selectedNode.yCm}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { yCm: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">Largeur (cm)</label>
                      <input
                        type="number"
                        step={0.25}
                        min={0.25}
                        className="wq-studio-input"
                        value={selectedNode.widthCm ?? 2.2}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            widthCm: Math.max(0.25, Number(e.target.value) || 0.5),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">Hauteur (cm)</label>
                      <input
                        type="number"
                        step={0.15}
                        min={0.25}
                        className="wq-studio-input"
                        value={selectedNode.heightCm ?? 0.85}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            heightCm: Math.max(0.25, Number(e.target.value) || 0.5),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="wq-studio-grid-3">
                    <div>
                      <label className="wq-studio-label">Fond</label>
                      <ColorPalettePicker
                        value={selectedNode.fillColor}
                        fallbackColor="#F8FAFC"
                        compact
                        onChange={(hex) => handleUpdateNode(selectedNode.id, { fillColor: hex })}
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">Bordure</label>
                      <ColorPalettePicker
                        value={selectedNode.strokeColor}
                        fallbackColor={primaryHex}
                        compact
                        onChange={(hex) => handleUpdateNode(selectedNode.id, { strokeColor: hex })}
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">Texte</label>
                      <ColorPalettePicker
                        value={selectedNode.textColor}
                        fallbackColor="#181A1F"
                        compact
                        onChange={(hex) => handleUpdateNode(selectedNode.id, { textColor: hex })}
                      />
                    </div>
                  </div>
                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">Trait</label>
                      <select
                        className="wq-studio-select"
                        value={selectedNode.strokeStyle ?? "solid"}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            strokeStyle: e.target.value as TikzStrokeStyle,
                          })
                        }
                      >
                        <option value="solid">Plein</option>
                        <option value="dashed">Tirets</option>
                        <option value="dotted">Pointillés</option>
                      </select>
                    </div>
                    <div>
                      <label className="wq-studio-label">Épaisseur (pt)</label>
                      <input
                        type="number"
                        step={0.2}
                        min={0.2}
                        max={4}
                        className="wq-studio-input"
                        value={selectedNode.strokeWidthPt ?? 1}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, {
                            strokeWidthPt: Math.max(0.2, Number(e.target.value) || 1),
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Dégradé de remplissage */}
                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">Dégradé</label>
                      <select
                        className="wq-studio-select"
                        value={selectedNode.gradientAngle ?? ""}
                        onChange={(e) => {
                          const val = e.target.value as "" | TikzGradientMode;
                          handleUpdateNode(selectedNode.id, {
                            gradientAngle: val || undefined,
                            ...(val && !selectedNode.fillColor2 ? { fillColor2: accentHex } : {}),
                          });
                        }}
                      >
                        <option value="">Couleur unie</option>
                        <option value="vertical">Vertical (haut → bas)</option>
                        <option value="horizontal">Horizontal (G → D)</option>
                        <option value="radial">Radial (centre → bord)</option>
                      </select>
                    </div>
                    {selectedNode.gradientAngle && (
                      <div>
                        <label className="wq-studio-label">2e couleur dégradé</label>
                        <ColorPalettePicker
                          value={selectedNode.fillColor2}
                          fallbackColor={accentHex}
                          compact
                          onChange={(hex) => handleUpdateNode(selectedNode.id, { fillColor2: hex })}
                        />
                      </div>
                    )}
                  </div>

                  {/* Arrondi, Opacité, Rotation */}
                  <div className="wq-studio-grid-2">
                    <div>
                      <label className="wq-studio-label">
                        Arrondi ({selectedNode.cornerRadiusMm ?? (selectedNode.shape === "rounded" ? 1.5 : 0)} mm)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={selectedNode.cornerRadiusMm ?? (selectedNode.shape === "rounded" ? 1.5 : 0)}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { cornerRadiusMm: Number(e.target.value) })
                        }
                        className="wq-studio-range"
                      />
                    </div>
                    <div>
                      <label className="wq-studio-label">
                        Opacité ({Math.round((selectedNode.opacity ?? 1) * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0.15}
                        max={1}
                        step={0.05}
                        value={selectedNode.opacity ?? 1}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { opacity: Number(e.target.value) })
                        }
                        className="wq-studio-range"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="wq-studio-label">
                      Rotation ({selectedNode.rotateDeg ?? 0}°)
                    </label>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={selectedNode.rotateDeg ?? 0}
                      onChange={(e) =>
                        handleUpdateNode(selectedNode.id, { rotateDeg: Number(e.target.value) })
                      }
                      className="wq-studio-range"
                    />
                  </div>

                  <div className="wq-studio-row">
                    <label className="wq-studio-checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.dropShadow)}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { dropShadow: e.target.checked })
                        }
                      />
                      <span>Ombre portée</span>
                    </label>
                    <label className="wq-studio-checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.doubleBorder)}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { doubleBorder: e.target.checked })
                        }
                      />
                      <span>Double bordure</span>
                    </label>
                  </div>
                </>
              ) : selectedEdge ? (
                <>
                  <div className="wq-studio-row-between">
                    <strong className="wq-studio-section-title">
                      Lien ({selectedEdge.from} → {selectedEdge.to})
                    </strong>
                    <button
                      type="button"
                      className="wq-studio-btn is-xs is-danger"
                      onClick={handleDeleteSelection}
                    >
                      <IconTrash size={12} />
                      <span>Suppr.</span>
                    </button>
                  </div>
                  <div>
                    <label className="wq-studio-label">Label (supporte $...$)</label>
                    <input
                      className="wq-studio-input"
                      value={selectedEdge.label ?? ""}
                      onChange={(e) => handleUpdateEdge(selectedEdge.id, { label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="wq-studio-label">Routage</label>
                    <select
                      className="wq-studio-select"
                      value={selectedEdge.routing}
                      onChange={(e) =>
                        handleUpdateEdge(selectedEdge.id, {
                          routing: e.target.value as TikzEdgeRouting,
                        })
                      }
                    >
                      <option value="straight">Droit (--)</option>
                      <option value="hv">Orthogonal H→V (-|)</option>
                      <option value="vh">Orthogonal V→H (|-)</option>
                      <option value="bend-left">Courbe gauche</option>
                      <option value="bend-right">Courbe droite</option>
                    </select>
                  </div>
                  <div>
                    <label className="wq-studio-label">Pointe</label>
                    <select
                      className="wq-studio-select"
                      value={selectedEdge.arrow}
                      onChange={(e) =>
                        handleUpdateEdge(selectedEdge.id, {
                          arrow: e.target.value as TikzArrowKind,
                        })
                      }
                    >
                      <option value="none">Ligne simple</option>
                      <option value="stealth">Stealth (moderne)</option>
                      <option value="latex">LaTeX classique</option>
                      <option value="both">Bidirectionnelle</option>
                    </select>
                  </div>
                  <div>
                    <label className="wq-studio-label">Trait</label>
                    <select
                      className="wq-studio-select"
                      value={selectedEdge.strokeStyle ?? "solid"}
                      onChange={(e) =>
                        handleUpdateEdge(selectedEdge.id, {
                          strokeStyle: e.target.value as TikzStrokeStyle,
                        })
                      }
                    >
                      <option value="solid">Plein</option>
                      <option value="dashed">Tirets</option>
                      <option value="dotted">Pointillés</option>
                    </select>
                  </div>
                  <div>
                    <label className="wq-studio-label">Couleur</label>
                    <ColorPalettePicker
                      value={selectedEdge.strokeColor}
                      fallbackColor={primaryHex}
                      compact
                      onChange={(hex) => handleUpdateEdge(selectedEdge.id, { strokeColor: hex })}
                    />
                  </div>
                </>
              ) : (
                <div className="wq-studio-empty">
                  Clique sur un nœud ou un lien sur le canvas pour modifier sa forme, ses couleurs, ses dimensions ou son texte.
                </div>
              ))}
          </div>
        </aside>
      </div>
    </div>
  );
};
