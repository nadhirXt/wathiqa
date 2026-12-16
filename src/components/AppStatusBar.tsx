import type React from "react";
import { memo, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { analyzeDocumentLanguages } from "../editor/visual/latexBilingual.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import { formatDistroBadge } from "../texEnvClient.ts";

export const AppStatusBar: React.FC = memo(() => {
  const { doc, cursor, bilingualMode, toggleLineEnding } = useDocumentStore(
    useShallow((s) => ({
      doc: s.doc,
      cursor: s.cursor,
      bilingualMode: s.bilingualMode,
      toggleLineEnding: s.toggleLineEnding,
    })),
  );

  const { texEnvInfo, localPackageCount } = useCompilerStore(
    useShallow((s) => ({
      texEnvInfo: s.texEnvInfo,
      localPackageCount: s.localPackageIndex?.packages.length ?? null,
    })),
  );

  const { uiLang, statusMsg, workspaceView, setStatusMsg, setShowTexEnvModal } =
    useUiStore(
      useShallow((s) => ({
        uiLang: s.uiLang,
        statusMsg: s.statusMsg,
        workspaceView: s.workspaceView,
        setStatusMsg: s.setStatusMsg,
        setShowTexEnvModal: s.setShowTexEnvModal,
      })),
    );

  const t = UI_TRANSLATIONS[uiLang];

  const lineCount = useMemo(
    () => doc.content.split("\n").length,
    [doc.content],
  );
  const bilingualStats = useMemo(
    () => analyzeDocumentLanguages(doc.content),
    [doc.content],
  );
  const effectiveMainLang =
    bilingualMode === "auto" ? bilingualStats.effectiveMainLang : bilingualMode;

  const handleToggleLineEnding = () => {
    const next = toggleLineEnding();
    setStatusMsg(
      `Fin de ligne définie sur ${next} pour la prochaine sauvegarde.`,
    );
  };

  return (
    <footer className="wq-statusbar">
      <span>{statusMsg}</span>
      <div className="wq-status-meta">
        <button
          type="button"
          className="wq-btn-inline"
          onClick={() => setShowTexEnvModal(true)}
          title={t.texEnvBtnTitle}
        >
          {formatDistroBadge(texEnvInfo, localPackageCount)}
        </button>
        <span
          className="wq-status-bidi"
          title={`Langue active : ${effectiveMainLang} (${bilingualMode === "auto" ? "détection auto" : "verrouillée"})`}
        >
          {(bilingualStats.hasArabic && bilingualStats.latinChars > 0
            ? effectiveMainLang === "arabic"
              ? "AR+FR"
              : `${effectiveMainLang === "english" ? "EN" : "FR"}+AR`
            : effectiveMainLang === "arabic"
              ? "AR"
              : effectiveMainLang === "english"
                ? "EN"
                : "FR") + (bilingualMode === "auto" ? " · Auto" : "")}
        </span>
        <span className="wq-status-mode">
          {workspaceView === "code-split"
            ? t.viewCodePdf
            : workspaceView === "pdf-full"
              ? t.viewPdfFull
              : t.viewWordFull}
        </span>
        <span dir="ltr">
          L{cursor.line}, Col {cursor.column} ({cursor.direction.toUpperCase()})
        </span>
        <span>
          {lineCount} {t.linesUnit}
        </span>
        <span dir="ltr">{doc.hasBom ? t.utf8Bom : "UTF-8"}</span>
        <button
          type="button"
          dir="ltr"
          className="wq-btn-inline"
          onClick={handleToggleLineEnding}
          title="Basculer entre LF (Unix) et CRLF (Windows)"
        >
          {doc.lineEnding}
        </button>
        {doc.sha256 && <span dir="ltr">sha256:{doc.sha256.slice(0, 10)}</span>}
      </div>
    </footer>
  );
});
