import React, { useEffect, useMemo, useState } from "react";
import {
  computeAntiOverfullCalibration,
  DEFAULT_TEXTWIDTH_CM,
  estimateTikzWidthCm,
  getBuiltinTikzHeadingTemplates,
  normalizeHexColor,
  resolveTikzDependencies,
  transpileTikzCalibrationProbe,
  transpileTikzDecorationBlock,
  transpileTikzToLatex,
  type CustomTikzHeadingsMap,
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
  type WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";
import {
  compileTikzStandalone,
  type TikzStandaloneResult,
} from "../compilerClient.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import { isTauriRuntime } from "../fsClient.ts";
import { getUiDirection, type UiLang } from "../i18n/translations.ts";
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
  customTikzHeadings?: CustomTikzHeadingsMap;
  onAssignTikzHeading?: (
    level: TikzHeadingLevel,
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
  customTikzHeadings,
  onAssignTikzHeading,
  tikzNumbering,
  onUpdateTikzNumbering,
  onInsertTikzDiagram,
  onClose,
}) => {
  const dir = getUiDirection(uiLang);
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
      textColor: shape === "circle" ? "#FFFFFF" : "#0F172A",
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

  const btnStyle: React.CSSProperties = {
    padding: "5px 9px",
    borderRadius: 5,
    border: "1px solid var(--border-solid)",
    background: "var(--bg-surface)",
    color: "var(--text-light)",
    fontSize: 11.5,
    cursor: "pointer",
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "5px 7px",
    borderRadius: 5,
    border: "1px solid var(--border-solid)",
    background: "var(--bg-app)",
    color: "var(--text-light)",
    fontSize: 12,
    boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 11,
    color: "var(--text-secondary)",
    display: "block",
    marginBottom: 3,
  };

  const userSavedList = allDecorations.filter((d) => !d.builtin);
  const builtinList = allDecorations.filter((d) => d.builtin);

  return (
    <div
      dir={dir}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1220,
        background: "rgba(10, 11, 13, 0.78)",
        display: "flex",
        flexDirection: "column",
        color: "var(--text-light)",
        fontFamily: "var(--font-ui)",
      }}
    >
      {/* Header Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 14px",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--bg-surface)",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 14, color: "var(--text-light)" }}>
            Atelier TikZ
          </strong>
          <div
            style={{
              display: "inline-flex",
              borderRadius: 6,
              border: "1px solid var(--border-solid)",
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              onClick={() => setStudioMode("decoration")}
              style={{
                ...btnStyle,
                border: "none",
                borderRadius: 0,
                background: studioMode === "decoration" ? "var(--accent-primary)" : "var(--bg-panel)",
                color: studioMode === "decoration" ? "#fff" : "var(--text-secondary)",
                fontWeight: studioMode === "decoration" ? 700 : 500,
              }}
            >
              Décorations
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("diagram")}
              style={{
                ...btnStyle,
                border: "none",
                borderRadius: 0,
                background: studioMode === "diagram" ? "var(--accent-primary)" : "var(--bg-panel)",
                color: studioMode === "diagram" ? "#fff" : "var(--text-secondary)",
                fontWeight: studioMode === "diagram" ? 700 : 500,
              }}
            >
              Schémas
            </button>
          </div>
          <span
            style={{
              fontSize: 11,
              color: "#a9c1f2",
              background: "rgba(30, 58, 138, 0.35)",
              padding: "2px 8px",
              borderRadius: 4,
            }}
          >
            {estimatedWidthCm.toFixed(1)} cm ·{" "}
            {deps.tikzLibraries.length > 0 ? deps.tikzLibraries.join(", ") : "TikZ pur"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            style={{ ...btnStyle, background: showGrid ? "var(--accent-primary)" : "var(--bg-surface)" }}
            onClick={() => setShowGrid((v) => !v)}
          >
            Grille
          </button>
          <select
            value={spec.gridStepCm}
            onChange={(e) =>
              setSpec((p) => ({ ...p, gridStepCm: Number(e.target.value) }))
            }
            style={{ ...inputStyle, width: "auto" }}
          >
            <option value={0.25}>0.25 cm</option>
            <option value={0.5}>0.5 cm</option>
            <option value={1}>1 cm</option>
          </select>
          <button
            type="button"
            style={{ ...btnStyle, background: snapToGrid ? "var(--accent-primary)" : "var(--bg-surface)" }}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            Aimant
          </button>
          <button type="button" style={btnStyle} onClick={handleSyncThemeColors}>
            Thème
          </button>
          <select
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ ...inputStyle, width: "auto" }}
          >
            <option value={0.8}>80%</option>
            <option value={1}>100%</option>
            <option value={1.2}>120%</option>
          </select>
          <button type="button" style={btnStyle} onClick={() => setShowCode((v) => !v)}>
            {showCode ? "Canvas SVG" : "Code TikZ"}
          </button>
          <button
            type="button"
            style={{
              ...btnStyle,
              borderColor:
                standaloneProbe?.success === true
                  ? "var(--accent-primary)"
                  : standaloneProbe?.success === false
                    ? "var(--danger-soft)"
                    : "var(--border-solid)",
            }}
            disabled={isProbingPdf}
            onClick={() => void handleRunStandaloneProbe()}
            title="Compiler ce schéma isolément via standalone (< 1 s) et mesurer les Overfull \hbox"
          >
            {isProbingPdf
              ? "Test PDF…"
              : standaloneProbe?.success
                ? `PDF OK (${standaloneProbe.durationMs} ms)`
                : "Tester PDF (< 1 s)"}
          </button>
          {studioMode === "decoration" && (
            <button
              type="button"
              onClick={handleSaveToLibrary}
              style={{
                ...btnStyle,
                background: "var(--accent-primary)",
                borderColor: "var(--accent-primary)",
                color: "#fff",
                fontWeight: 600,
              }}
            >
              Sauvegarder
            </button>
          )}
          <button
            type="button"
            onClick={handleInsertIntoDoc}
            style={{
              ...btnStyle,
              background: "var(--accent-primary)",
              borderColor: "var(--accent-primary)",
              color: "#fff",
              fontWeight: 700,
            }}
          >
            {initialPayload ? "Mettre à jour" : "Insérer"}
          </button>
          <button type="button" style={btnStyle} onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>

      {/* 3-Column Body */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        {/* Left: Library / Starters & Node Palette */}
        <div
          style={{
            width: 260,
            background: "var(--bg-panel)",
            borderRight: "1px solid var(--bg-surface)",
            padding: 12,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {studioMode === "decoration" ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 12 }}>Ma Bibliothèque ({userSavedList.length})</strong>
                <button
                  type="button"
                  style={{ ...btnStyle, padding: "3px 7px", fontSize: 11 }}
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
                  + Vierge
                </button>
              </div>

              {userSavedList.length === 0 ? (
                <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.4 }}>
                  Aucune décoration enregistrée. Modifie un modèle ci-dessous puis clique sur{" "}
                  <strong>Sauvegarder</strong>.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {userSavedList.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        border:
                          activeLibraryId === item.id
                            ? "1px solid var(--accent-primary)"
                            : "1px solid var(--bg-surface)",
                        borderRadius: 6,
                        padding: "6px 8px",
                        background: "var(--bg-surface)",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "var(--text-light)",
                          marginBottom: 5,
                        }}
                      >
                        {item.name}
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          style={{ ...btnStyle, padding: "3px 6px", fontSize: 10.5, flex: 1 }}
                          onClick={() => handleLoadDecoration(item)}
                        >
                          Éditer
                        </button>
                        <button
                          type="button"
                          style={{
                            ...btnStyle,
                            padding: "3px 6px",
                            fontSize: 10.5,
                            background: "var(--accent-primary)",
                            borderColor: "var(--accent-primary)",
                          }}
                          onClick={() => handleInsertLibraryItemDirectly(item)}
                        >
                          Insérer
                        </button>
                        <button
                          type="button"
                          style={{ ...btnStyle, padding: "3px 6px", fontSize: 10.5, color: "var(--danger-soft)" }}
                          onClick={() => handleDeleteFromLibrary(item.id)}
                          title="Supprimer de la bibliothèque"
                        >
                          
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
                  Modèles Titres (Chapitre / Section / Paragraphe)
                </strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {headingTemplates.map((tpl) => {
                    const isAssigned = Boolean(customTikzHeadings?.[tpl.level]);
                    return (
                      <button
                        key={tpl.level}
                        type="button"
                        style={{
                          ...btnStyle,
                          textAlign: "left",
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          borderColor: isAssigned ? "var(--accent-primary)" : "var(--border-solid)",
                        }}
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
                        <span style={{ fontWeight: 600, color: "var(--text-light)", display: "flex", justifyContent: "space-between" }}>
                          <span>{tpl.name}</span>
                          {isAssigned && <span style={{ color: "#a9c1f2", fontSize: 10.5 }}>Actif</span>}
                        </span>
                        <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                          {tpl.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
                  Modèles créatifs (TD / Cours)
                </strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {builtinList.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      style={{
                        ...btnStyle,
                        textAlign: "left",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                      onClick={() => handleLoadDecoration(item)}
                    >
                      <span style={{ fontWeight: 600, color: "var(--text-light)" }}>{item.name}</span>
                      {item.description && (
                        <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                          {item.description}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div>
              <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
                Modèles de schémas
              </strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <button
                  type="button"
                  style={btnStyle}
                  onClick={() => {
                    const s = createStarterDiagram("flowchart", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("in");
                    setSelectedEdgeId(null);
                  }}
                >
                  Organigramme décisionnel
                </button>
                <button
                  type="button"
                  style={btnStyle}
                  onClick={() => {
                    const s = createStarterDiagram("architecture", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("ui");
                    setSelectedEdgeId(null);
                  }}
                >
                  Architecture groupée
                </button>
                <button
                  type="button"
                  style={btnStyle}
                  onClick={() => {
                    const s = createStarterDiagram("math", primaryHex, accentHex);
                    setSpec(s);
                    setDecorationName(s.title);
                    setAlignment("center");
                    setSelectedNodeId("A");
                    setSelectedEdgeId(null);
                  }}
                >
                  Graphe mathématique ($f(x)$)
                </button>
              </div>
            </div>
          )}

          <div>
            <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
              Ajouter un nœud
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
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
                  style={btnStyle}
                  onClick={() => handleAddNode(sh)}
                >
                  + {lbl}
                </button>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.45 }}>
            <strong>Relier 2 nœuds :</strong> survole un nœud puis glisse depuis un point d&apos;ancre bleu vers un autre nœud.
          </div>
        </div>

        {/* Center: Quick Figma Bar + SVG Canvas or TikZ Code */}
        <div
          style={{
            flex: 1,
            background: "var(--bg-app)",
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-start",
            padding: 14,
            gap: 10,
            position: "relative",
          }}
        >
          {/* Figma-style Quick Action Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              flexWrap: "wrap",
              padding: "5px 10px",
              borderRadius: 8,
              background: "var(--bg-panel)",
              border: "1px solid var(--border-subtle)",
              width: "100%",
              maxWidth: 860,
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", opacity: historyPast.length ? 1 : 0.45 }}
                disabled={historyPast.length === 0}
                onClick={handleUndo}
                title="Annuler"
              >
                ↶ Annuler
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", opacity: historyFuture.length ? 1 : 0.45 }}
                disabled={historyFuture.length === 0}
                onClick={handleRedo}
                title="Rétablir"
              >
                ↷ Rétablir
              </button>
              <span style={{ width: 1, height: 16, background: "var(--border-subtle)", margin: "0 2px" }} />
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", opacity: selectedNode ? 1 : 0.45 }}
                disabled={!selectedNode}
                onClick={() => handleReorderLayer("front")}
                title="Mettre au premier plan"
              >
                Avant
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", opacity: selectedNode ? 1 : 0.45 }}
                disabled={!selectedNode}
                onClick={() => handleReorderLayer("back")}
                title="Envoyer à l'arrière-plan"
              >
                Arrière
              </button>
              <span style={{ width: 1, height: 16, background: "var(--border-subtle)", margin: "0 2px" }} />
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 6px", opacity: selectedNode && spec.nodes.length > 1 ? 1 : 0.45 }}
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("left")}
                title="Aligner à gauche"
              >
                ⫷
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 6px", opacity: selectedNode && spec.nodes.length > 1 ? 1 : 0.45 }}
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("centerX")}
                title="Centrer horizontalement"
              >
                ≡
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 6px", opacity: selectedNode && spec.nodes.length > 1 ? 1 : 0.45 }}
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("right")}
                title="Aligner à droite"
              >
                ⫸
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 6px", opacity: selectedNode && spec.nodes.length > 1 ? 1 : 0.45 }}
                disabled={!selectedNode || spec.nodes.length < 2}
                onClick={() => handleAlignSelectedNode("centerY")}
                title="Centrer verticalement"
              >
                ↕
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", opacity: selectedNode ? 1 : 0.45 }}
                disabled={!selectedNode}
                onClick={handleDuplicateSelectedNode}
              >
                Dupliquer
              </button>
              <button
                type="button"
                style={{ ...btnStyle, padding: "3px 7px", color: "var(--danger-soft)", opacity: selectedNode || selectedEdge ? 1 : 0.45 }}
                disabled={!selectedNode && !selectedEdge}
                onClick={handleDeleteSelection}
              >
                Supprimer
              </button>
            </div>
          </div>
          {saveFeedback && (
            <div
              style={{
                position: "absolute",
                top: 12,
                right: 16,
                background: "var(--accent-primary)",
                color: "#fff",
                padding: "6px 12px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
                zIndex: 10,
              }}
            >
              {saveFeedback}
            </div>
          )}

          {calibration.status === "overfull" && !fitToLineWidth && (
            <div
              role="alert"
              style={{
                position: "absolute",
                top: 12,
                left: 16,
                right: saveFeedback ? 230 : 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                padding: "7px 12px",
                borderRadius: 6,
                background: "#2a1717",
                border: "1px solid rgba(242, 169, 169, 0.35)",
                color: "var(--danger-soft)",
                fontSize: 11.5,
                zIndex: 9,
              }}
            >
              <span>
                <strong>
                  Overfull \hbox ({calibration.source === "measured" ? "mesuré TeX" : "estimé"}) :
                </strong>{" "}
                {calibration.widthCm.toFixed(1)} cm &gt; {calibration.targetTextWidthCm.toFixed(1)} cm (+{calibration.overflowCm.toFixed(1)} cm)
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  style={{
                    ...btnStyle,
                    background: "var(--accent-primary)",
                    borderColor: "var(--accent-primary)",
                    color: "#fff",
                    padding: "3px 8px",
                    fontSize: 11,
                  }}
                  onClick={() =>
                    setSpec((prev) => ({ ...prev, scale: calibration.recommendedScale }))
                  }
                >
                  Calibrer à {calibration.recommendedScale}×
                </button>
                <button
                  type="button"
                  style={{ ...btnStyle, padding: "3px 8px", fontSize: 11 }}
                  onClick={() => setFitToLineWidth(true)}
                >
                  Activer \resizebox
                </button>
              </div>
            </div>
          )}

          {showCode ? (
            <pre
              style={{
                width: "100%",
                maxWidth: 780,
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
        <div
          style={{
            width: 310,
            background: "var(--bg-panel)",
            borderLeft: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              borderBottom: "1px solid var(--border-subtle)",
              background: "var(--bg-app)",
            }}
          >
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
                onClick={() => setInspectorTab(tabId)}
                style={{
                  padding: "8px 6px",
                  border: "none",
                  borderBottom:
                    inspectorTab === tabId
                      ? "2px solid var(--accent-primary)"
                      : "2px solid transparent",
                  background: inspectorTab === tabId ? "var(--bg-panel)" : "transparent",
                  color: inspectorTab === tabId ? "var(--text-light)" : "var(--text-secondary)",
                  fontSize: 12,
                  fontWeight: inspectorTab === tabId ? 600 : 500,
                  cursor: "pointer",
                }}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          <div
            style={{
              flex: 1,
              padding: 12,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
          {/* TAB 3: DOCUMENT (Nom, Alignement, 7 Niveaux de Titres & Numérotations) */}
          {inspectorTab === "document" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 12.5 }}>
              {studioMode === "decoration" ? "Paramètres de la décoration" : "Paramètres du schéma"}
            </strong>
            <div>
              <label style={labelStyle}>Nom</label>
              <input
                style={inputStyle}
                value={decorationName}
                onChange={(e) => setDecorationName(e.target.value)}
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <div>
                <label style={labelStyle}>Alignement</label>
                <select
                  style={inputStyle}
                  value={alignment}
                  onChange={(e) => setAlignment(e.target.value as TikzDecorationAlignment)}
                >
                  <option value="left">Gauche</option>
                  <option value="center">Centré</option>
                  <option value="right">Droite</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Échelle ({spec.scale}×)</label>
                <input
                  type="number"
                  min={0.4}
                  max={2}
                  step={0.1}
                  style={inputStyle}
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
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
              <input
                type="checkbox"
                checked={fitToLineWidth}
                onChange={(e) => setFitToLineWidth(e.target.checked)}
              />
              Adapter à la largeur de page (<code>\linewidth</code>)
            </label>
            {studioMode === "decoration" && activeLibraryId && (
              <button
                type="button"
                style={{ ...btnStyle, fontSize: 11 }}
                onClick={handleSaveAsNewCopy}
              >
                + Enregistrer comme nouvelle copie
              </button>
            )}
            {onAssignTikzHeading && (
              <div
                style={{
                  marginTop: 4,
                  padding: 8,
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: 11.5, color: "var(--text-light)" }}>
                  Appliquer ce dessin aux titres du document
                </strong>
                <span style={{ fontSize: 10.5, color: "var(--text-secondary)", lineHeight: 1.35 }}>
                  Utilise <code>{"{NUM}"}</code> et <code>{"{TITRE}"}</code> dans tes nœuds pour la numérotation et la table des matières automatiques.
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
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
                      <div key={lvl} style={{ display: "flex", gap: 2 }}>
                        <button
                          type="button"
                          style={{
                            ...btnStyle,
                            flex: 1,
                            padding: "4px 6px",
                            fontSize: 11,
                            background: active ? "var(--accent-primary)" : "var(--bg-surface)",
                            borderColor: active ? "var(--accent-primary)" : "var(--border-solid)",
                            color: "#fff",
                          }}
                          onClick={() => {
                            onAssignTikzHeading(
                              lvl,
                              JSON.parse(JSON.stringify(spec)) as WathiqaFigureSpec,
                            );
                            setSaveFeedback(`Style TikZ assigné à \\${lvl}{}`);
                            window.setTimeout(() => setSaveFeedback(null), 2400);
                          }}
                        >
                          {active ? "✓ " : ""}
                          {label}
                        </button>
                        {active && (
                          <button
                            type="button"
                            style={{
                              ...btnStyle,
                              padding: "4px 5px",
                              fontSize: 10.5,
                              color: "var(--danger-soft)",
                            }}
                            title={`Réinitialiser \\${lvl} au style classique`}
                            onClick={() => {
                              onAssignTikzHeading(lvl, null);
                              setSaveFeedback(`Style \\${lvl}{} réinitialisé`);
                              window.setTimeout(() => setSaveFeedback(null), 2000);
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {onUpdateTikzNumbering && (
              <div
                style={{
                  marginTop: 4,
                  padding: 8,
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: 11.5, color: "var(--text-light)" }}>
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
                    <div
                      key={key}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--text-light)" }}>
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
                          style={{ ...inputStyle, width: 78, padding: "2px 4px", fontSize: 10.5 }}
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
          {inspectorTab === "typo" && (
            selectedNode ? (
              <>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ ...labelStyle, marginBottom: 0 }}>
                      Texte / Maths ($...$)
                    </label>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        type="button"
                        style={{ ...btnStyle, padding: "1px 6px", fontSize: 10.5, color: "#a9c1f2" }}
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
                        style={{ ...btnStyle, padding: "1px 6px", fontSize: 10.5, color: "#a9c1f2" }}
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
                    style={inputStyle}
                    value={selectedNode.label}
                    onChange={(e) => handleUpdateNode(selectedNode.id, { label: e.target.value })}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Police système réelle (\fontspec LuaLaTeX)</label>
                  <select
                    style={inputStyle}
                    value={selectedNode.customFontName ?? ""}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, {
                        customFontName: e.target.value || undefined,
                      })
                    }
                  >
                    <option value="">Par défaut (famille ci-dessous)</option>
                    {availableFonts.slice(0, 120).map((f) => (
                      <option key={f} value={f} style={{ fontFamily: `"${f}", sans-serif` }}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={labelStyle}>Famille LaTeX</label>
                    <select
                      style={inputStyle}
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
                    <label style={labelStyle}>Taille LaTeX</label>
                    <select
                      style={inputStyle}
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
                  <label style={labelStyle}>Style du texte</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
                    <button
                      type="button"
                      style={{
                        ...btnStyle,
                        fontWeight: 700,
                        background: selectedNode.fontBold ? "var(--accent-primary)" : "var(--bg-surface)",
                        color: "#fff",
                      }}
                      onClick={() =>
                        handleUpdateNode(selectedNode.id, { fontBold: !selectedNode.fontBold })
                      }
                    >
                      Gras
                    </button>
                    <button
                      type="button"
                      style={{
                        ...btnStyle,
                        fontStyle: "italic",
                        background: selectedNode.fontItalic ? "var(--accent-primary)" : "var(--bg-surface)",
                        color: "#fff",
                      }}
                      onClick={() =>
                        handleUpdateNode(selectedNode.id, { fontItalic: !selectedNode.fontItalic })
                      }
                    >
                      Italique
                    </button>
                    <button
                      type="button"
                      style={{
                        ...btnStyle,
                        background: selectedNode.uppercase ? "var(--accent-primary)" : "var(--bg-surface)",
                        color: "#fff",
                      }}
                      onClick={() =>
                        handleUpdateNode(selectedNode.id, { uppercase: !selectedNode.uppercase })
                      }
                    >
                      MAJ
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={labelStyle}>Alignement texte</label>
                    <select
                      style={inputStyle}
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
                    <label style={labelStyle}>Couleur du texte</label>
                    <ColorPalettePicker
                      value={selectedNode.textColor}
                      fallbackColor="#0F172A"
                      compact
                      onChange={(hex) => handleUpdateNode(selectedNode.id, { textColor: hex })}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                Sélectionne un nœud sur le canvas pour personnaliser sa police, sa taille, sa graisse et ses jetons <code>{"{NUM}"}</code> / <code>{"{TITRE}"}</code>.
              </div>
            )
          )}

          {/* TAB 1: STYLE & FORME (14 formes, dégradés, opacité, arrondi, double bordure, rotation) */}
          {inspectorTab === "style" && (
          selectedNode ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                <strong style={{ fontSize: 12.5 }}>Nœud ({selectedNode.id})</strong>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    style={{ ...btnStyle, padding: "3px 6px", fontSize: 11 }}
                    onClick={handleDuplicateSelectedNode}
                    title="Dupliquer ce nœud"
                  >
                    Dupliquer
                  </button>
                  <button
                    type="button"
                    style={{ ...btnStyle, padding: "3px 6px", fontSize: 11, color: "var(--danger-soft)" }}
                    onClick={handleDeleteSelection}
                  >
                    Suppr.
                  </button>
                </div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>
                    Texte / Maths ($...$)
                  </label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      style={{ ...btnStyle, padding: "1px 6px", fontSize: 10.5, color: "#a9c1f2" }}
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
                      style={{ ...btnStyle, padding: "1px 6px", fontSize: 10.5, color: "#a9c1f2" }}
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
                  style={inputStyle}
                  value={selectedNode.label}
                  onChange={(e) => handleUpdateNode(selectedNode.id, { label: e.target.value })}
                />
              </div>
              <div>
                <label style={labelStyle}>Forme</label>
                <select
                  style={inputStyle}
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
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>X (cm)</label>
                  <input
                    type="number"
                    step={0.25}
                    style={inputStyle}
                    value={selectedNode.xCm}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, { xCm: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label style={labelStyle}>Y (cm)</label>
                  <input
                    type="number"
                    step={0.25}
                    style={inputStyle}
                    value={selectedNode.yCm}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, { yCm: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label style={labelStyle}>Largeur (cm)</label>
                  <input
                    type="number"
                    step={0.25}
                    min={0.25}
                    style={inputStyle}
                    value={selectedNode.widthCm ?? 2.2}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, {
                        widthCm: Math.max(0.25, Number(e.target.value) || 0.5),
                      })
                    }
                  />
                </div>
                <div>
                  <label style={labelStyle}>Hauteur (cm)</label>
                  <input
                    type="number"
                    step={0.15}
                    min={0.25}
                    style={inputStyle}
                    value={selectedNode.heightCm ?? 0.85}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, {
                        heightCm: Math.max(0.25, Number(e.target.value) || 0.5),
                      })
                    }
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>Fond</label>
                  <ColorPalettePicker
                    value={selectedNode.fillColor}
                    fallbackColor="#F8FAFC"
                    compact
                    onChange={(hex) => handleUpdateNode(selectedNode.id, { fillColor: hex })}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Bordure</label>
                  <ColorPalettePicker
                    value={selectedNode.strokeColor}
                    fallbackColor={primaryHex}
                    compact
                    onChange={(hex) => handleUpdateNode(selectedNode.id, { strokeColor: hex })}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Texte</label>
                  <ColorPalettePicker
                    value={selectedNode.textColor}
                    fallbackColor="#0F172A"
                    compact
                    onChange={(hex) => handleUpdateNode(selectedNode.id, { textColor: hex })}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>Trait</label>
                  <select
                    style={inputStyle}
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
                  <label style={labelStyle}>Épaisseur (pt)</label>
                  <input
                    type="number"
                    step={0.2}
                    min={0.2}
                    max={4}
                    style={inputStyle}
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
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>Dégradé</label>
                  <select
                    style={inputStyle}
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
                    <label style={labelStyle}>2e couleur dégradé</label>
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
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <div>
                  <label style={labelStyle}>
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
                    style={{ width: "100%" }}
                  />
                </div>
                <div>
                  <label style={labelStyle}>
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
                    style={{ width: "100%" }}
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>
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
                  style={{ width: "100%" }}
                />
              </div>

              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.dropShadow)}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, { dropShadow: e.target.checked })
                    }
                  />
                  Ombre portée
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.doubleBorder)}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, { doubleBorder: e.target.checked })
                    }
                  />
                  Double bordure
                </label>
              </div>
            </>
          ) : selectedEdge ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 12.5 }}>
                  Lien ({selectedEdge.from} → {selectedEdge.to})
                </strong>
                <button
                  type="button"
                  style={{ ...btnStyle, padding: "3px 6px", fontSize: 11, color: "var(--danger-soft)" }}
                  onClick={handleDeleteSelection}
                >
                  Suppr.
                </button>
              </div>
              <div>
                <label style={labelStyle}>Label (supporte $...$)</label>
                <input
                  style={inputStyle}
                  value={selectedEdge.label ?? ""}
                  onChange={(e) => handleUpdateEdge(selectedEdge.id, { label: e.target.value })}
                />
              </div>
              <div>
                <label style={labelStyle}>Routage</label>
                <select
                  style={inputStyle}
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
                <label style={labelStyle}>Pointe</label>
                <select
                  style={inputStyle}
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
                <label style={labelStyle}>Trait</label>
                <select
                  style={inputStyle}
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
                <label style={labelStyle}>Couleur</label>
                <ColorPalettePicker
                  value={selectedEdge.strokeColor}
                  fallbackColor={primaryHex}
                  compact
                  onChange={(hex) => handleUpdateEdge(selectedEdge.id, { strokeColor: hex })}
                />
              </div>
            </>
          ) : (
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
              Clique sur un nœud ou un lien sur le canvas pour modifier sa forme, ses couleurs, ses dimensions ou son texte.
            </div>
          ))}
          </div>
        </div>
      </div>
    </div>
  );
};
