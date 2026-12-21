import React, { useEffect, useRef, useState } from "react";
import { IconClose, IconCode, IconCoverPage, IconSave, IconSearch } from "../components/UiIcons.tsx";
import {
  CodeMirrorPane,
  type CodeMirrorHandle,
  type CursorStatus,
} from "../editor/CodeMirrorPane.tsx";
import type { LatexCompletionProviderData } from "../editor/intellisense/latexCompletionExtension.ts";
import type { UiLang } from "../i18n/translations.ts";

export type CodeWindowLayoutMode = "drawer" | "floating" | "embedded";
export type CodeWindowActiveTab = "document" | "cover" | "theme";

export interface LatexCodeWindowProps {
  editorRef: React.RefObject<CodeMirrorHandle | null>;
  docSessionId: number;
  docFileName: string;
  docContent: string;
  themeTexContent: string;
  coverTexContent?: string;
  coverIsCustom?: boolean;
  activeTab?: CodeWindowActiveTab;
  uiLang: UiLang;
  layoutMode: CodeWindowLayoutMode;
  completionData: Omit<LatexCompletionProviderData, "uiLang">;
  onChangeActiveTab?: (tab: CodeWindowActiveTab) => void;
  onChangeLayoutMode: (mode: CodeWindowLayoutMode) => void;
  onChangeDocContent: (nextContent: string) => void;
  onChangeCoverContent?: (nextLatex: string) => void;
  onSaveCoverContent?: () => void;
  onOpenCoverStudio?: () => void;
  onResetCoverToStudio?: () => void;
  onCursorChange: (status: CursorStatus) => void;
  onForwardSync: () => void;
  onClose: () => void;
}

const DEFAULT_COVER_STARTER = `% wathiqa-custom-cover
\\begin{titlepage}
  \\centering
  \\vspace*{2cm}
  {\\Huge \\bfseries Titre du document \\par}
  \\vspace{1cm}
  {\\Large Sous-titre \\par}
  \\vfill
  {\\large Auteur \\par}
  {\\large \\today \\par}
\\end{titlepage}
`;

export const LatexCodeWindow: React.FC<LatexCodeWindowProps> = ({
  editorRef,
  docSessionId,
  docFileName,
  docContent,
  themeTexContent,
  coverTexContent,
  coverIsCustom = false,
  activeTab: controlledTab,
  uiLang,
  layoutMode,
  completionData,
  onChangeActiveTab,
  onChangeLayoutMode,
  onChangeDocContent,
  onChangeCoverContent,
  onSaveCoverContent,
  onOpenCoverStudio,
  onResetCoverToStudio,
  onCursorChange,
  onForwardSync,
  onClose,
}) => {
  const [internalTab, setInternalTab] = useState<CodeWindowActiveTab>("document");
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: CodeWindowActiveTab) => {
    setInternalTab(tab);
    onChangeActiveTab?.(tab);
  };
  const coverEditorRef = useRef<CodeMirrorHandle | null>(null);
  const [drawerWidth, setDrawerWidth] = useState<number>(520);
  const [floatRect, setFloatRect] = useState({ x: 140, y: 76, w: 680, h: 540 });
  const dragRef = useRef<{
    kind: "drawer-resize" | "float-move" | "float-resize";
    startX: number;
    startY: number;
    origW: number;
    origH: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.kind === "drawer-resize") {
        setDrawerWidth(Math.max(320, Math.min(920, d.origW - dx)));
      } else if (d.kind === "float-move") {
        setFloatRect((prev) => ({
          ...prev,
          x: Math.max(8, Math.min(window.innerWidth - 160, d.origX + dx)),
          y: Math.max(44, Math.min(window.innerHeight - 80, d.origY + dy)),
        }));
      } else if (d.kind === "float-resize") {
        setFloatRect((prev) => ({
          ...prev,
          w: Math.max(360, Math.min(window.innerWidth - 40, d.origW + dx)),
          h: Math.max(260, Math.min(window.innerHeight - 60, d.origH + dy)),
        }));
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const effectiveCoverText =
    coverTexContent && coverTexContent.length > 0
      ? coverTexContent
      : DEFAULT_COVER_STARTER;

  const headerBar = (
    <div
      className={`wq-codewin-header${layoutMode === "floating" ? " is-floating" : ""}`}
      dir="ltr"
      onPointerDown={(e) => {
        if (layoutMode !== "floating") return;
        if ((e.target as HTMLElement).closest("button")) return;
        dragRef.current = {
          kind: "float-move",
          startX: e.clientX,
          startY: e.clientY,
          origW: floatRect.w,
          origH: floatRect.h,
          origX: floatRect.x,
          origY: floatRect.y,
        };
      }}
    >
      <div className="wq-codewin-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "document"}
          className={`wq-codewin-tab ${activeTab === "document" ? "active" : ""}`}
          onClick={() => setActiveTab("document")}
        >
          <IconCode size={13} />
          <span>{docFileName || "document.tex"}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "cover"}
          className={`wq-codewin-tab ${activeTab === "cover" ? "active" : ""}`}
          onClick={() => setActiveTab("cover")}
          title=".wathiqa/wathiqa-page-cover.tex"
        >
          <IconCoverPage size={13} />
          <span>wathiqa-page-cover.tex</span>
          {coverIsCustom && (
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: "var(--brand-gold, #d4a23a)",
                display: "inline-block",
                marginInlineStart: 4,
              }}
              title={
                uiLang === "ar"
                  ? "معدّل يدوياً"
                  : uiLang === "en"
                    ? "Custom LaTeX"
                    : "Personnalisée"
              }
            />
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "theme"}
          className={`wq-codewin-tab ${activeTab === "theme" ? "active" : ""}`}
          onClick={() => setActiveTab("theme")}
        >
          <span>wathiqa-theme.tex</span>
        </button>
      </div>

      <div className="wq-codewin-actions">
        {(activeTab === "document" || activeTab === "cover") && (
          <button
            type="button"
            className="wq-codewin-btn is-icon"
            onClick={() =>
              activeTab === "cover"
                ? coverEditorRef.current?.openSearch()
                : editorRef.current?.openSearch()
            }
            title="Rechercher dans le code (Ctrl+F)"
            aria-label="Rechercher dans le code"
          >
            <IconSearch size={13} />
          </button>
        )}
        {layoutMode !== "embedded" && (
          <>
            <button
              type="button"
              className="wq-codewin-btn"
              onClick={() =>
                onChangeLayoutMode(
                  layoutMode === "drawer" ? "floating" : "drawer",
                )
              }
              title={
                layoutMode === "drawer"
                  ? "Détacher en fenêtre flottante"
                  : "Ancrer en panneau latéral droit"
              }
            >
              {layoutMode === "drawer" ? "Détacher" : "Ancrer"}
            </button>
            <button
              type="button"
              className="wq-codewin-btn is-icon"
              onClick={onClose}
              title="Fermer la fenêtre Code LaTeX"
              aria-label="Fermer la fenêtre Code LaTeX"
            >
              <IconClose size={13} />
            </button>
          </>
        )}
      </div>
    </div>
  );

  const coverSaveLabel =
    uiLang === "ar"
      ? "حفظ وتجميع"
      : uiLang === "en"
        ? "Save & Compile"
        : "Enregistrer & Compiler";
  const coverStudioLabel =
    uiLang === "ar"
      ? "الاستوديو المرئي"
      : uiLang === "en"
        ? "Visual Studio"
        : "Atelier visuel";
  const coverResetLabel =
    uiLang === "ar"
      ? "إعادة الضبط من المرئي"
      : uiLang === "en"
        ? "Reset from visual"
        : "Réinitialiser";

  const bodyContent = (
    <div className="wq-codewin-body">
      {activeTab === "document" ? (
        <CodeMirrorPane
          ref={editorRef}
          docSessionId={docSessionId}
          value={docContent}
          mode="code"
          uiLang={uiLang}
          completionData={completionData}
          onChange={onChangeDocContent}
          onCursorChange={onCursorChange}
          onForwardSync={onForwardSync}
        />
      ) : activeTab === "cover" ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
          }}
        >
          <div
            className="wq-codewin-theme-note"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span dir="ltr" style={{ fontSize: 11.5 }}>
              <code>.wathiqa/wathiqa-page-cover.tex</code>
              {coverIsCustom ? " · custom" : ""}
            </span>
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              {onSaveCoverContent && (
                <button
                  type="button"
                  className="wq-codewin-btn is-primary"
                  onClick={onSaveCoverContent}
                >
                  <IconSave size={12} />
                  <span>{coverSaveLabel}</span>
                </button>
              )}
              {onOpenCoverStudio && (
                <button
                  type="button"
                  className="wq-codewin-btn"
                  onClick={onOpenCoverStudio}
                >
                  <IconCoverPage size={12} />
                  <span>{coverStudioLabel}</span>
                </button>
              )}
              {onResetCoverToStudio && (
                <button
                  type="button"
                  className="wq-codewin-btn"
                  onClick={onResetCoverToStudio}
                  title={coverResetLabel}
                >
                  {coverResetLabel}
                </button>
              )}
            </div>
          </div>
          <div
            style={{ flex: 1, minHeight: 0 }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && onSaveCoverContent) {
                e.preventDefault();
                e.stopPropagation();
                onSaveCoverContent();
              }
            }}
          >
            <CodeMirrorPane
              ref={coverEditorRef}
              docSessionId={docSessionId * 1000 + 99}
              value={effectiveCoverText}
              mode="code"
              uiLang={uiLang}
              completionData={completionData}
              onChange={(next) => onChangeCoverContent?.(next)}
              onCursorChange={() => {}}
              onForwardSync={onForwardSync}
            />
          </div>
        </div>
      ) : (
        <div className="wq-codewin-theme-readonly" dir="ltr">
          <div className="wq-codewin-theme-note">
            Fichier de présentation généré automatiquement (`.wathiqa/wathiqa-theme.tex`) — séparation stricte Contenu / Style.
          </div>
          <pre className="wq-codewin-theme-pre">{themeTexContent}</pre>
        </div>
      )}
    </div>
  );

  if (layoutMode === "embedded") {
    return (
      <section className="wq-codewin-embedded" aria-label="Code LaTeX">
        {headerBar}
        {bodyContent}
      </section>
    );
  }

  if (layoutMode === "floating") {
    return (
      <section
        className="wq-codewin-floating"
        aria-label="Fenêtre flottante Code LaTeX"
        style={{
          left: floatRect.x,
          top: floatRect.y,
          width: floatRect.w,
          height: floatRect.h,
        }}
      >
        {headerBar}
        {bodyContent}
        <div
          className="wq-codewin-float-resizer"
          onPointerDown={(e) => {
            e.stopPropagation();
            dragRef.current = {
              kind: "float-resize",
              startX: e.clientX,
              startY: e.clientY,
              origW: floatRect.w,
              origH: floatRect.h,
              origX: floatRect.x,
              origY: floatRect.y,
            };
          }}
        />
      </section>
    );
  }

  return (
    <aside
      className="wq-codewin-drawer"
      aria-label="Panneau latéral Code LaTeX"
      style={{ width: drawerWidth }}
    >
      <div
        className="wq-codewin-drawer-handle"
        title="Glisser pour redimensionner"
        onPointerDown={(e) => {
          e.preventDefault();
          dragRef.current = {
            kind: "drawer-resize",
            startX: e.clientX,
            startY: e.clientY,
            origW: drawerWidth,
            origH: 0,
            origX: 0,
            origY: 0,
          };
        }}
      />
      {headerBar}
      {bodyContent}
    </aside>
  );
};
