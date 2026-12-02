import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ensureLatexPackages,
  parseFiguresInSource,
  updateIncludegraphicsWidthAtLine,
} from "../packages/transpilers/index.ts";
import {
  type DirEntryItem,
  isSupportedGraphicPath,
  isTauriRuntime,
  type LineEnding,
  listDirectory,
  openTexDocument,
  parentDirectoryOf,
  saveTexDocument,
  type TexDocument,
} from "./fsClient.ts";
import {
  cancelTexCompilation,
  type CompileMode,
  type CompileResult,
  compileTexDocument,
  type EngineChoice,
  formatAccelerationLabel,
  LIVE_DEBOUNCE_MS,
  previewDetectedEngine,
} from "./compilerClient.ts";
import {
  type CodeMirrorHandle,
  CodeMirrorPane,
  type CursorStatus,
} from "./editor/CodeMirrorPane.tsx";
import type { EditorMode } from "./editor/visual/visualModeExtension.ts";
import {
  type PdfPreviewHandle,
  PdfPreviewPane,
} from "./preview/PdfPreviewPane.tsx";
import { synctexBackward, synctexForward } from "./synctexClient.ts";
import {
  applyQuickFixToSource,
  type QuickFix,
} from "./diagnosticsClient.ts";
import { ImageToolPanel } from "./panels/ImageToolPanel.tsx";
import { TableEditorPanel } from "./panels/TableEditorPanel.tsx";
import { ThemeStudioPanel } from "./panels/ThemeStudioPanel.tsx";

const DEFAULT_TEMPLATE = `% !TEX program = lualatex
\\documentclass[12pt,a4paper]{article}

\\usepackage{amsmath}
\\usepackage[margin=2.5cm]{geometry}

\\title{Nouveau document Wathiqa}
\\author{}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Écrivez votre contenu ici.

\\end{document}
`;

export function App() {
  const editorRef = useRef<CodeMirrorHandle | null>(null);
  const pdfPreviewRef = useRef<PdfPreviewHandle | null>(null);
  const compileReqSeqRef = useRef<number>(0);
  const cursorLineRef = useRef<number>(1);
  const cursorColRef = useRef<number>(1);
  const skipNextLiveDebounceRef = useRef<boolean>(true);

  const [docSessionId, setDocSessionId] = useState<number>(1);
  const [doc, setDoc] = useState<TexDocument>({
    path: "",
    fileName: "sans-titre.tex",
    content: DEFAULT_TEMPLATE,
    lineEnding: "LF",
    hasBom: false,
    sha256: "",
    hasWathiqaDir: false,
    wathiqaDir: null,
    isReadonlyCorpus: false,
  });
  const [savedContent, setSavedContent] = useState<string>(DEFAULT_TEMPLATE);
  const [cursor, setCursor] = useState<CursorStatus>({
    line: 1,
    column: 1,
    direction: "ltr",
  });
  const [engineChoice, setEngineChoice] = useState<EngineChoice>("auto");
  const [editorMode, setEditorMode] = useState<EditorMode>("code");
  const [livePreviewEnabled, setLivePreviewEnabled] = useState<boolean>(true);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [lastCompile, setLastCompile] = useState<CompileResult | null>(null);
  const [currentDir, setCurrentDir] = useState<string>("");
  const [entries, setEntries] = useState<DirEntryItem[]>([]);
  const [saveAsPath, setSaveAsPath] = useState<string>("");
  const [showSaveAs, setShowSaveAs] = useState<boolean>(false);
  const [showImageTool, setShowImageTool] = useState<boolean>(false);
  const [showTableEditor, setShowTableEditor] = useState<boolean>(false);
  const [showThemeStudio, setShowThemeStudio] = useState<boolean>(false);
  const [droppedImages, setDroppedImages] = useState<string[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("Prêt.");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  cursorLineRef.current = cursor.line;
  cursorColRef.current = cursor.column;

  const isDirty = useMemo(
    () => doc.path === "" || doc.content !== savedContent,
    [doc.path, doc.content, savedContent],
  );

  const lineCount = useMemo(
    () => doc.content.split("\n").length,
    [doc.content],
  );

  const autoEngine = useMemo(
    () => previewDetectedEngine(doc.content),
    [doc.content],
  );

  const detectedFigures = useMemo(
    () => parseFiguresInSource(doc.content),
    [doc.content],
  );

  const folderImages = useMemo(
    () => entries.filter((e) => e.isImage),
    [entries],
  );

  const refreshDir = useCallback(async (targetDir?: string) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const [resolved, list] = await listDirectory(targetDir);
      setCurrentDir(resolved);
      setEntries(list);
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  useEffect(() => {
    void refreshDir();
  }, [refreshDir]);

  const runCompilation = useCallback(
    async (
      mode: CompileMode,
      overrideDoc?: { path: string; content: string },
    ) => {
      if (!isTauriRuntime()) {
        if (mode === "full") {
          setErrorMsg("La compilation nécessite la fenêtre bureau Tauri.");
        }
        return;
      }
      const reqSeq = ++compileReqSeqRef.current;
      const targetPath = overrideDoc ? overrideDoc.path : doc.path;
      const targetContent = overrideDoc ? overrideDoc.content : doc.content;
      const effectiveEngine =
        engineChoice === "auto"
          ? previewDetectedEngine(targetContent)
          : engineChoice;

      setErrorMsg(null);
      setIsCompiling(true);
      setStatusMsg(
        mode === "live"
          ? `Aperçu direct (${effectiveEngine})…`
          : `Compilation complète (${effectiveEngine})…`,
      );

      try {
        const res = await compileTexDocument({
          path: targetPath || null,
          content: targetContent,
          engineChoice,
          mode,
          cursorLine: cursorLineRef.current,
        });

        if (reqSeq !== compileReqSeqRef.current || res.status === "cancelled") {
          return;
        }

        setLastCompile(res);
        if (res.status === "success") {
          setStatusMsg(
            `${formatAccelerationLabel(res)} prêt en ${(res.durationMs / 1000).toFixed(2)} s (${res.engine})`,
          );
        } else {
          setStatusMsg(
            `Erreur TeX (${res.engine} · ${(res.durationMs / 1000).toFixed(2)} s)`,
          );
        }
      } catch (err) {
        if (reqSeq === compileReqSeqRef.current) {
          setErrorMsg(String(err));
          setStatusMsg("Erreur lors de l'exécution du compilateur.");
        }
      } finally {
        if (reqSeq === compileReqSeqRef.current) {
          setIsCompiling(false);
        }
      }
    },
    [doc.content, doc.path, engineChoice],
  );

  useEffect(() => {
    if (skipNextLiveDebounceRef.current) {
      skipNextLiveDebounceRef.current = false;
      return;
    }
    if (!livePreviewEnabled || !isTauriRuntime()) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runCompilation("live");
    }, LIVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [doc.content, livePreviewEnabled, runCompilation]);

  const handleOpenFile = useCallback(async (filePath: string) => {
    setErrorMsg(null);
    try {
      const loaded = await openTexDocument(filePath);
      skipNextLiveDebounceRef.current = true;
      setDoc(loaded);
      setSavedContent(loaded.content);
      setDocSessionId((n) => n + 1);
      setLastCompile(null);
      setShowSaveAs(false);
      setStatusMsg(
        loaded.isReadonlyCorpus
          ? `Ouvert en lecture seule (corpus protégé) : ${loaded.fileName}`
          : `Ouvert : ${loaded.fileName} (${loaded.lineEnding})`,
      );
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  // Glisser-déposer natif Tauri 2 d'images (.png/.jpg/.pdf/.eps) ou de fichiers .tex
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | null = null;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter") {
          setIsDraggingFiles(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingFiles(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingFiles(false);
          const paths = event.payload.paths;
          const texFile = paths.find((p) => /\.tex$/i.test(p));
          if (texFile) {
            void handleOpenFile(texFile);
            return;
          }
          const graphicPaths = paths.filter(isSupportedGraphicPath);
          if (graphicPaths.length > 0) {
            setDroppedImages(graphicPaths);
            setShowImageTool(true);
            setStatusMsg(
              graphicPaths.length >= 2
                ? `${graphicPaths.length} images déposées — mode Côte à côte prêt.`
                : `Image déposée : ${graphicPaths[0]!.split("/").pop()}`,
            );
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [handleOpenFile]);

  const handleSaveToPath = useCallback(
    async (targetPath: string) => {
      setErrorMsg(null);
      try {
        const res = await saveTexDocument({
          path: targetPath,
          content: doc.content,
          lineEnding: doc.lineEnding,
          hasBom: doc.hasBom,
        });
        const fileName =
          res.path.replace(/\\/g, "/").split("/").pop() ?? doc.fileName;
        setDoc((prev) => ({
          ...prev,
          path: res.path,
          fileName,
          sha256: res.sha256,
          isReadonlyCorpus: false,
        }));
        setSavedContent(doc.content);
        setShowSaveAs(false);
        setStatusMsg(
          `Enregistré (${res.bytesWritten} octets · ${res.lineEnding}) — compilation complète…`,
        );
        await refreshDir(parentDirectoryOf(res.path));
        await runCompilation("full", { path: res.path, content: doc.content });
      } catch (err) {
        setErrorMsg(String(err));
      }
    },
    [doc.content, doc.fileName, doc.hasBom, doc.lineEnding, refreshDir, runCompilation],
  );

  const handleSave = useCallback(async () => {
    if (!doc.path || doc.isReadonlyCorpus) {
      const baseDir = currentDir || "/tmp";
      setSaveAsPath(`${baseDir}/${doc.fileName}`);
      setShowSaveAs(true);
      return;
    }
    await handleSaveToPath(doc.path);
  }, [currentDir, doc.fileName, doc.isReadonlyCorpus, doc.path, handleSaveToPath]);

  const handleCancelCompile = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      compileReqSeqRef.current++;
      await cancelTexCompilation();
      setIsCompiling(false);
      setStatusMsg("Compilation arrêtée.");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  const handleForwardSyncLine = useCallback(
    async (targetLine?: number) => {
      const synctexPath = lastCompile?.synctexPath;
      if (!synctexPath) {
        if (targetLine === undefined) {
          setStatusMsg("Compilez d'abord le document pour utiliser SyncTeX (F7).");
        }
        return;
      }
      const ln = targetLine ?? cursorLineRef.current;
      try {
        const rect = await synctexForward({
          synctexPath,
          line: ln,
          column: targetLine ? 1 : cursorColRef.current,
        });
        pdfPreviewRef.current?.highlightAndCenterRect(rect);
        setStatusMsg(`SyncTeX : L${ln} → PDF page ${rect.page}`);
      } catch (err) {
        setStatusMsg(String(err));
      }
    },
    [lastCompile?.synctexPath],
  );

  const handleBackwardSync = useCallback(
    async (page: number, xPt: number, yPt: number) => {
      const synctexPath = lastCompile?.synctexPath;
      if (!synctexPath) {
        return;
      }
      try {
        const loc = await synctexBackward({
          synctexPath,
          userTexPath: doc.path || null,
          page,
          xPt,
          yPt,
        });
        if (!loc.isCurrentDocument && loc.filePath) {
          await handleOpenFile(loc.filePath);
          window.setTimeout(() => {
            editorRef.current?.jumpToLine(loc.line, true);
          }, 40);
        } else {
          editorRef.current?.jumpToLine(loc.line, true);
        }
        setStatusMsg(`SyncTeX : PDF page ${page} → ligne ${loc.line}`);
      } catch (err) {
        setStatusMsg(String(err));
      }
    },
    [doc.path, handleOpenFile, lastCompile?.synctexPath],
  );

  const handleApplyDiagnosticFix = useCallback(
    (fix: QuickFix, targetLine: number | null) => {
      const updated = applyQuickFixToSource(doc.content, fix);
      skipNextLiveDebounceRef.current = true;
      setDoc((prev) => ({ ...prev, content: updated }));
      if (targetLine !== null) {
        window.setTimeout(() => {
          editorRef.current?.jumpToLine(targetLine, true);
        }, 20);
      }
      setStatusMsg("Correctif appliqué — recompilation de vérification…");
      void runCompilation("full", { path: doc.path, content: updated });
    },
    [doc.content, doc.path, runCompilation],
  );

  const handleInsertFigureFromTool = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      setShowImageTool(false);
      // 1. Insérer d'abord le bloc figure à la position exacte du curseur dans CodeMirror
      editorRef.current?.insertBlockAtCursor(latexBlock.trimEnd());
      // 2. S'assurer que `\usepackage{graphicx}` / `\usepackage{subcaption}` sont dans le préambule
      window.setTimeout(() => {
        setDoc((prev) => {
          const withPkgs = ensureLatexPackages(prev.content, requiredPackages);
          return { ...prev, content: withPkgs };
        });
        setStatusMsg("Figure LaTeX insérée — compilation de l'aperçu…");
        if (doc.path) {
          void refreshDir(parentDirectoryOf(doc.path));
        }
      }, 15);
    },
    [doc.path, refreshDir],
  );

  const handleInsertTableFromEditor = useCallback(
    (latexBlock: string, requiredPackages: string[]) => {
      setShowTableEditor(false);
      editorRef.current?.insertBlockAtCursor(latexBlock.trimEnd());
      window.setTimeout(() => {
        setDoc((prev) => {
          const withPkgs = ensureLatexPackages(prev.content, requiredPackages);
          return { ...prev, content: withPkgs };
        });
        setStatusMsg("Tableau LaTeX (booktabs) inséré — compilation de l'aperçu…");
      }, 15);
    },
    [],
  );

  const handleResizeFigureOnPdf = useCallback(
    (includeLine: number, newFraction: number) => {
      const updated = updateIncludegraphicsWidthAtLine(
        doc.content,
        includeLine,
        newFraction,
      );
      skipNextLiveDebounceRef.current = true;
      setDoc((prev) => ({ ...prev, content: updated }));
      editorRef.current?.jumpToLine(includeLine, true);
      setStatusMsg(
        `Figure calibrée à ${Math.round(newFraction * 100)} % de \\textwidth — recompilation…`,
      );
      void runCompilation("live", { path: doc.path, content: updated });
    },
    [doc.content, doc.path, runCompilation],
  );

  const handleAppliedTheme = useCallback(
    (nextDocContent: string, summaryMsg: string) => {
      setShowThemeStudio(false);
      skipNextLiveDebounceRef.current = true;
      setDoc((prev) => ({
        ...prev,
        content: nextDocContent,
        hasWathiqaDir: true,
        wathiqaDir: prev.path
          ? `${parentDirectoryOf(prev.path)}/.wathiqa`
          : prev.wathiqaDir,
      }));
      setStatusMsg(summaryMsg);
      if (doc.path) {
        void refreshDir(parentDirectoryOf(doc.path));
      }
      void runCompilation("full", { path: doc.path, content: nextDocContent });
    },
    [doc.path, refreshDir, runCompilation],
  );

  const handleNewDocument = useCallback(() => {
    setErrorMsg(null);
    skipNextLiveDebounceRef.current = true;
    setDoc({
      path: "",
      fileName: "nouveau.tex",
      content: DEFAULT_TEMPLATE,
      lineEnding: "LF",
      hasBom: false,
      sha256: "",
      hasWathiqaDir: false,
      wathiqaDir: null,
      isReadonlyCorpus: false,
    });
    setSavedContent("");
    setLastCompile(null);
    setDocSessionId((n) => n + 1);
    setStatusMsg("Nouveau document prêt.");
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runCompilation("full");
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "m"
      ) {
        e.preventDefault();
        setEditorMode((prev) => (prev === "code" ? "visual" : "code"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, runCompilation]);

  const toggleLineEnding = () => {
    const next: LineEnding = doc.lineEnding === "LF" ? "CRLF" : "LF";
    setDoc((prev) => ({ ...prev, lineEnding: next }));
    setStatusMsg(`Fin de ligne définie sur ${next} pour la prochaine sauvegarde.`);
  };

  return (
    <div className={`wq-shell ${isDraggingFiles ? "is-dragging" : ""}`}>
      <header className="wq-topbar">
        <div className="wq-brand">
          <span className="wq-brand-mark" aria-hidden="true" />
          <strong>Wathiqa</strong>
          <span className="wq-file-pill">
            {doc.fileName}
            {isDirty ? " *" : ""}
          </span>
          {doc.isReadonlyCorpus && (
            <span className="wq-badge wq-badge-warn">
              LECTURE SEULE (corpus/)
            </span>
          )}
          {doc.hasWathiqaDir && (
            <span className="wq-badge wq-badge-info">.wathiqa actif</span>
          )}
        </div>

        <div className="wq-actions">
          <div
            className="wq-mode-switch"
            role="group"
            aria-label="Mode d'édition Code ou Visuel"
            title="Basculer entre Mode Code et Mode Visuel (Ctrl+Maj+M)"
          >
            <button
              type="button"
              className={`wq-mode-btn ${editorMode === "code" ? "active" : ""}`}
              aria-pressed={editorMode === "code"}
              onClick={() => setEditorMode("code")}
            >
              Code
            </button>
            <button
              type="button"
              className={`wq-mode-btn ${editorMode === "visual" ? "active" : ""}`}
              aria-pressed={editorMode === "visual"}
              onClick={() => setEditorMode("visual")}
            >
              Visuel
            </button>
          </div>

          <button
            type="button"
            className="wq-btn wq-btn-accent"
            onClick={() => {
              setDroppedImages([]);
              setShowImageTool(true);
            }}
            title="Insérer une image ou 2 images côte à côte (ou glisser-déposer une image)"
          >
            + Image
          </button>

          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowTableEditor(true)}
            title="Créer un tableau booktabs / multirow ou coller depuis Excel / LibreOffice / CSV"
          >
            + Tableau
          </button>

          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowThemeStudio(true)}
            title="Configurer les polices, marges, couleurs et profil Impression N&B (Studio de Thèmes)"
          >
            Thème
          </button>

          <button
            type="button"
            className={`wq-btn ${livePreviewEnabled ? "wq-btn-live-on" : ""}`}
            onClick={() => setLivePreviewEnabled((v) => !v)}
            title="Activer ou couper la recompilation automatique pendant la frappe"
          >
            {livePreviewEnabled ? "Direct : ON" : "Direct : OFF"}
          </button>

          <select
            className="wq-select"
            aria-label="Moteur LaTeX"
            value={engineChoice}
            onChange={(e) => setEngineChoice(e.target.value as EngineChoice)}
          >
            <option value="auto">Auto ({autoEngine})</option>
            <option value="pdflatex">pdfLaTeX</option>
            <option value="lualatex">LuaLaTeX</option>
            <option value="xelatex">XeLaTeX</option>
          </select>

          <button
            type="button"
            className="wq-btn wq-btn-compile"
            onClick={() => void runCompilation("full")}
            title="Compiler le document complet avec latexmk (Ctrl+Entrée)"
          >
            Compiler tout
          </button>

          <button
            type="button"
            className="wq-btn"
            onClick={() => void handleForwardSyncLine()}
            disabled={!lastCompile?.synctexPath}
            title="Centrer et surligner dans le PDF la ligne actuelle du curseur (F7 ou Ctrl+Maj+J)"
          >
            Sync PDF (F7)
          </button>

          {isCompiling && (
            <button
              type="button"
              className="wq-btn wq-btn-danger"
              onClick={() => void handleCancelCompile()}
              title="Arrêter immédiatement le processus TeX en cours"
            >
              Arrêter
            </button>
          )}

          <button
            type="button"
            className="wq-btn"
            onClick={() => editorRef.current?.openSearch()}
            title="Rechercher et remplacer dans le document (Ctrl+F)"
          >
            Rechercher
          </button>
          <button type="button" className="wq-btn" onClick={handleNewDocument}>
            Nouveau
          </button>
          <button
            type="button"
            className="wq-btn wq-btn-primary"
            onClick={() => void handleSave()}
          >
            {doc.isReadonlyCorpus || !doc.path
              ? "Enregistrer sous…"
              : "Enregistrer"}
          </button>
        </div>
      </header>

      {isDraggingFiles && (
        <div className="wq-drop-banner">
          Déposez 1 image (figure simple), 2 images (côte à côte{" "}
          <code>subcaption</code>) ou un fichier <code>.tex</code>
        </div>
      )}

      {errorMsg && (
        <div className="wq-banner-error" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={() => setErrorMsg(null)}
          >
            Fermer
          </button>
        </div>
      )}

      {showSaveAs && (
        <form
          className="wq-saveas-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (saveAsPath.trim()) {
              void handleSaveToPath(saveAsPath.trim());
            }
          }}
        >
          <label htmlFor="saveas-input">Chemin de destination :</label>
          <input
            id="saveas-input"
            type="text"
            value={saveAsPath}
            onChange={(e) => setSaveAsPath(e.target.value)}
            placeholder="/chemin/vers/mon-document.tex"
          />
          <button type="submit" className="wq-btn wq-btn-primary">
            Valider
          </button>
          <button
            type="button"
            className="wq-btn"
            onClick={() => setShowSaveAs(false)}
          >
            Annuler
          </button>
        </form>
      )}

      {showImageTool && (
        <ImageToolPanel
          projectTexPath={doc.path || null}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          folderImages={folderImages}
          initialPaths={droppedImages}
          onInsertFigure={handleInsertFigureFromTool}
          onClose={() => setShowImageTool(false)}
        />
      )}

      {showTableEditor && (
        <TableEditorPanel
          onInsertTable={handleInsertTableFromEditor}
          onClose={() => setShowTableEditor(false)}
        />
      )}

      {showThemeStudio && (
        <ThemeStudioPanel
          projectTexPath={doc.path || null}
          isReadonlyCorpus={doc.isReadonlyCorpus}
          docContent={doc.content}
          onAppliedTheme={handleAppliedTheme}
          onOpenRawThemeFile={(themeTexPath) => {
            setShowThemeStudio(false);
            void handleOpenFile(themeTexPath);
          }}
          onClose={() => setShowThemeStudio(false)}
        />
      )}

      <main className="wq-workspace">
        <aside className="wq-sidebar" aria-label="Explorateur de fichiers">
          <div className="wq-sidebar-header">
            <span className="wq-sidebar-title">Projet &amp; Images</span>
            {currentDir && (
              <button
                type="button"
                className="wq-btn-inline"
                title="Dossier parent"
                onClick={() => void refreshDir(parentDirectoryOf(currentDir))}
              >
                ↑ Parent
              </button>
            )}
          </div>
          <div className="wq-current-dir" title={currentDir}>
            {currentDir || "Mode navigateur hors Tauri"}
          </div>
          <ul className="wq-file-list">
            {entries.map((item) => (
              <li key={item.path}>
                <button
                  type="button"
                  className={`wq-file-item ${doc.path === item.path ? "active" : ""}`}
                  onClick={() => {
                    if (item.isDir) {
                      void refreshDir(item.path);
                    } else if (item.isImage) {
                      setDroppedImages([item.path]);
                      setShowImageTool(true);
                    } else {
                      void handleOpenFile(item.path);
                    }
                  }}
                >
                  <span className="wq-item-kind">
                    {item.isDir ? "[Dossier]" : item.isImage ? "[Img]" : ".tex"}
                  </span>
                  <span className="wq-item-name">{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="wq-editor-pane" aria-label="Éditeur LaTeX CodeMirror 6">
          <CodeMirrorPane
            ref={editorRef}
            docSessionId={docSessionId}
            value={doc.content}
            mode={editorMode}
            onChange={(nextContent) =>
              setDoc((prev) => ({ ...prev, content: nextContent }))
            }
            onCursorChange={setCursor}
            onForwardSync={() => void handleForwardSyncLine()}
          />
        </section>

        <section className="wq-preview-pane" aria-label="Compilation et Aperçu PDF">
          <PdfPreviewPane
            ref={pdfPreviewRef}
            isCompiling={isCompiling}
            compileResult={lastCompile}
            figures={detectedFigures}
            onCompileFull={() => void runCompilation("full")}
            onBackwardSyncClick={(page, xPt, yPt) =>
              void handleBackwardSync(page, xPt, yPt)
            }
            onJumpToLine={(ln) => {
              editorRef.current?.jumpToLine(ln, true);
              void handleForwardSyncLine(ln);
            }}
            onApplyDiagnosticFix={handleApplyDiagnosticFix}
            onResizeFigureWidth={handleResizeFigureOnPdf}
          />
        </section>
      </main>

      <footer className="wq-statusbar">
        <span>{statusMsg}</span>
        <div className="wq-status-meta">
          <span className="wq-status-mode">
            {editorMode === "visual" ? "Mode Visuel" : "Mode Code"}
          </span>
          <span>
            L{cursor.line}, Col {cursor.column} ({cursor.direction.toUpperCase()})
          </span>
          <span>{lineCount} lignes</span>
          <span>{doc.hasBom ? "UTF-8 avec BOM" : "UTF-8"}</span>
          <button
            type="button"
            className="wq-btn-inline"
            onClick={toggleLineEnding}
            title="Basculer entre LF (Unix) et CRLF (Windows)"
          >
            {doc.lineEnding}
          </button>
          {doc.sha256 && <span>sha256:{doc.sha256.slice(0, 10)}</span>}
        </div>
      </footer>
    </div>
  );
}
