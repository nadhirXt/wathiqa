import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type DirEntryItem,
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
  type CompileResult,
  compileTexDocument,
  type EngineChoice,
  previewDetectedEngine,
} from "./compilerClient.ts";
import {
  type CodeMirrorHandle,
  CodeMirrorPane,
  type CursorStatus,
} from "./editor/CodeMirrorPane.tsx";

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
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [lastCompile, setLastCompile] = useState<CompileResult | null>(null);
  const [currentDir, setCurrentDir] = useState<string>("");
  const [entries, setEntries] = useState<DirEntryItem[]>([]);
  const [saveAsPath, setSaveAsPath] = useState<string>("");
  const [showSaveAs, setShowSaveAs] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("Prêt.");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleOpenFile = useCallback(async (filePath: string) => {
    setErrorMsg(null);
    try {
      const loaded = await openTexDocument(filePath);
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
          `Enregistré de manière atomique (${res.bytesWritten} octets · ${res.lineEnding})`,
        );
        await refreshDir(parentDirectoryOf(res.path));
      } catch (err) {
        setErrorMsg(String(err));
      }
    },
    [doc.content, doc.fileName, doc.hasBom, doc.lineEnding, refreshDir],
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

  const handleCompile = useCallback(async () => {
    if (!isTauriRuntime()) {
      setErrorMsg("La compilation latexmk nécessite la fenêtre bureau Tauri.");
      return;
    }
    setErrorMsg(null);
    setIsCompiling(true);
    const effectiveEngine = engineChoice === "auto" ? autoEngine : engineChoice;
    setStatusMsg(`Compilation latexmk (${effectiveEngine}) en cours…`);

    try {
      const res = await compileTexDocument({
        path: doc.path || null,
        content: doc.content,
        engineChoice,
      });
      // Ignorer silencieusement le retour d'un job annulé si un plus récent a pris le relais
      if (res.status === "cancelled") {
        setStatusMsg("Compilation précédente annulée.");
        return;
      }
      setLastCompile(res);
      if (res.status === "success") {
        setStatusMsg(
          `PDF compilé en ${(res.durationMs / 1000).toFixed(2)} s (${res.engine})`,
        );
      } else {
        setStatusMsg(
          `Échec de compilation (${res.engine} · ${(res.durationMs / 1000).toFixed(2)} s)`,
        );
      }
    } catch (err) {
      setErrorMsg(String(err));
      setStatusMsg("Erreur lors de l'appel à latexmk.");
    } finally {
      setIsCompiling(false);
    }
  }, [autoEngine, doc.content, doc.path, engineChoice]);

  const handleCancelCompile = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await cancelTexCompilation();
      setIsCompiling(false);
      setStatusMsg("Compilation arrêtée.");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }, []);

  const handleNewDocument = useCallback(() => {
    setErrorMsg(null);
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
        void handleCompile();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCompile, handleSave]);

  const toggleLineEnding = () => {
    const next: LineEnding = doc.lineEnding === "LF" ? "CRLF" : "LF";
    setDoc((prev) => ({ ...prev, lineEnding: next }));
    setStatusMsg(`Fin de ligne définie sur ${next} pour la prochaine sauvegarde.`);
  };

  return (
    <div className="wq-shell">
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
            onClick={() => void handleCompile()}
            title="Lancer ou relancer la compilation (Ctrl+Entrée)"
          >
            {isCompiling ? "Recompiler" : "Compiler (Ctrl+Entrée)"}
          </button>

          {isCompiling && (
            <button
              type="button"
              className="wq-btn wq-btn-danger"
              onClick={() => void handleCancelCompile()}
              title="Arrêter immédiatement le processus latexmk en cours"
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
          <button
            type="button"
            className="wq-btn"
            onClick={() => editorRef.current?.foldAllBlocks()}
            title="Replier tous les environnements et sections"
          >
            Tout plier
          </button>
          <button
            type="button"
            className="wq-btn"
            onClick={() => editorRef.current?.unfoldAllBlocks()}
            title="Déplier tout le document"
          >
            Tout déplier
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

      <main className="wq-workspace">
        <aside className="wq-sidebar" aria-label="Explorateur de fichiers">
          <div className="wq-sidebar-header">
            <span className="wq-sidebar-title">Fichiers .tex</span>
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
                  onClick={() =>
                    item.isDir
                      ? void refreshDir(item.path)
                      : void handleOpenFile(item.path)
                  }
                >
                  <span className="wq-item-kind">
                    {item.isDir ? "[Dossier]" : ".tex"}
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
            onChange={(nextContent) =>
              setDoc((prev) => ({ ...prev, content: nextContent }))
            }
            onCursorChange={setCursor}
          />
        </section>

        <section className="wq-preview-pane" aria-label="Compilation et Aperçu PDF">
          {isCompiling ? (
            <div className="wq-compile-card">
              <strong>Compilation en cours…</strong>
              <p>
                Moteur actif :{" "}
                <code>{engineChoice === "auto" ? autoEngine : engineChoice}</code>
              </p>
              <p className="wq-muted-note">
                Cliquer sur « Recompiler » annule automatiquement le job actuel.
              </p>
            </div>
          ) : lastCompile ? (
            <div className="wq-compile-card">
              <div className="wq-compile-header">
                <span
                  className={`wq-status-pill ${lastCompile.status === "success" ? "ok" : "err"}`}
                >
                  {lastCompile.status === "success" ? "PDF prêt" : "Erreur TeX"}
                </span>
                <span>
                  <code>{lastCompile.engine}</code> ·{" "}
                  {(lastCompile.durationMs / 1000).toFixed(2)} s
                </span>
              </div>

              {lastCompile.pdfPath && (
                <div className="wq-pdf-ready-box">
                  <p>
                    <strong>Fichier généré :</strong>{" "}
                    {Math.round((lastCompile.pdfSizeBytes ?? 0) / 1024)} Ko
                  </p>
                  <code className="wq-meta-path">{lastCompile.pdfPath}</code>
                  {lastCompile.synctexPath && (
                    <p className="wq-muted-note">SyncTeX généré (.synctex.gz)</p>
                  )}
                </div>
              )}

              <div className="wq-log-box">
                <div className="wq-log-title">Extrait du journal (.log)</div>
                <pre>{lastCompile.logExcerpt || "Aucune sortie."}</pre>
              </div>
            </div>
          ) : (
            <div className="wq-preview-placeholder">
              <h2>Prêt à compiler</h2>
              <p>
                Cliquez sur <strong>Compiler (Ctrl+Entrée)</strong> pour générer
                le PDF via <code>latexmk</code> (rendu visuel PDF.js en T1.4).
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="wq-statusbar">
        <span>{statusMsg}</span>
        <div className="wq-status-meta">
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
