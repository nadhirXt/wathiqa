import type React from "react";
import { memo, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { countLatexWords, formatWordCount } from "../editor/project/wordCount.ts";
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

  const { texEnvInfo, localPackageCount, isCompiling, lastCompile } = useCompilerStore(
    useShallow((s) => ({
      texEnvInfo: s.texEnvInfo,
      localPackageCount: s.localPackageIndex?.packages.length ?? null,
      isCompiling: s.isCompiling,
      lastCompile: s.lastCompile,
    })),
  );

  const {
    uiLang,
    uiMode,
    statusMsg,
    workspaceView,
    autosaveEnabled,
    autoSaveState,
    showPdfViewer,
    pageZoom,
    uiScale,
    setStatusMsg,
    setShowTexEnvModal,
    setAutosaveEnabled,
    stepPageZoom,
    resetPageZoom,
    stepUiScale,
    resetUiScale,
  } = useUiStore(
    useShallow((s) => ({
      uiLang: s.uiLang,
      uiMode: s.uiMode,
      statusMsg: s.statusMsg,
      workspaceView: s.workspaceView,
      autosaveEnabled: s.autosaveEnabled,
      autoSaveState: s.autoSaveState,
      showPdfViewer: s.showPdfViewer,
      pageZoom: s.pageZoom,
      uiScale: s.uiScale,
      setStatusMsg: s.setStatusMsg,
      setShowTexEnvModal: s.setShowTexEnvModal,
      setAutosaveEnabled: s.setAutosaveEnabled,
      stepPageZoom: s.stepPageZoom,
      resetPageZoom: s.resetPageZoom,
      stepUiScale: s.stepUiScale,
      resetUiScale: s.resetUiScale,
    })),
  );

  const t = UI_TRANSLATIONS[uiLang];

  const lineCount = useMemo(
    () => doc.content.split("\n").length,
    [doc.content],
  );
  const wordStats = useMemo(
    () => countLatexWords(doc.content),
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

  const isAr = uiLang === "ar";
  const isEn = uiLang === "en";
  const isSavedDot =
    autoSaveState === "saved" ||
    autoSaveState === "draft" ||
    (autoSaveState === "idle" && autosaveEnabled);
  const autoSaveBadgeText =
    autoSaveState === "saving"
      ? isAr ? "جارٍ الحفظ…" : isEn ? "Saving…" : "Enregistrement…"
      : autoSaveState === "saved"
        ? isAr ? "تم الحفظ" : isEn ? "Saved" : "Enregistré"
        : autoSaveState === "draft"
          ? isAr ? "مسودة محلية" : isEn ? "Local draft" : "Brouillon local"
          : autoSaveState === "paused-conflict"
            ? isAr ? "تعارض خارجي" : isEn ? "Disk conflict" : "Conflit disque"
            : autosaveEnabled
              ? isAr ? "حفظ تلقائي" : isEn ? "Auto-save" : "Auto-save"
              : isAr ? "حفظ يدوي" : isEn ? "Manual save" : "Auto-save OFF";

  const langLabel =
    bilingualStats.hasArabic && bilingualStats.latinChars > 0
      ? effectiveMainLang === "arabic"
        ? "AR+FR"
        : `${effectiveMainLang === "english" ? "EN" : "FR"}+AR`
      : effectiveMainLang === "arabic"
        ? "AR"
        : effectiveMainLang === "english"
          ? "EN"
          : "FR";

  const zoomControls = (
    <div className="wq-status-zoom" dir="ltr">
      <button
        type="button"
        className="wq-btn-inline"
        onClick={() => stepPageZoom(-0.1)}
        title={t.statusZoomOut}
        aria-label={t.statusZoomOut}
      >
        −
      </button>
      <button
        type="button"
        className="wq-btn-inline wq-status-zoom-val"
        onClick={() => resetPageZoom()}
        title={t.statusZoomReset}
      >
        {Math.round(pageZoom * 100)}%
      </button>
      <button
        type="button"
        className="wq-btn-inline"
        onClick={() => stepPageZoom(0.1)}
        title={t.statusZoomIn}
        aria-label={t.statusZoomIn}
      >
        +
      </button>
      <span className="wq-status-zoom-sep" aria-hidden="true">|</span>
      <button
        type="button"
        className="wq-btn-inline"
        onClick={() => stepUiScale(-0.05)}
        title={`${t.statusUiScaleTitle} (${Math.round(uiScale * 100)}%)`}
        aria-label={`${t.statusUiScaleTitle} -`}
      >
        A-
      </button>
      <button
        type="button"
        className="wq-btn-inline wq-status-zoom-val"
        onClick={() => resetUiScale()}
        title={t.statusUiScaleTitle}
      >
        {Math.round(uiScale * 100)}%
      </button>
      <button
        type="button"
        className="wq-btn-inline"
        onClick={() => stepUiScale(0.05)}
        title={`${t.statusUiScaleTitle} (${Math.round(uiScale * 100)}%)`}
        aria-label={`${t.statusUiScaleTitle} +`}
      >
        A+
      </button>
    </div>
  );

  if (uiMode === "simple") {
    return (
      <footer className="wq-statusbar is-simple">
        <span className={`wq-status-autosave is-${autoSaveState}`}>
          {isSavedDot && <span className="wq-status-dot" aria-hidden="true" />}
          <span>{autoSaveBadgeText}</span>
        </span>
        <div className="wq-status-meta">
          {zoomControls}
          <span>{formatWordCount(wordStats.words, uiLang)}</span>
          <span className="wq-status-bidi"><bdi dir="ltr">{langLabel}</bdi></span>
          {(showPdfViewer || isCompiling) && (
            <span className="wq-status-pdf-state">
              {isCompiling ? (
                isAr ? "تحديث PDF…" : isEn ? "Updating PDF…" : "Mise à jour du PDF…"
              ) : lastCompile?.pdfPath ? (
                <>
                  <span
                    className={`wq-status-dot ${lastCompile.status === "partial" ? "is-warn" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {lastCompile.status === "partial"
                      ? isAr
                        ? `PDF مع ${lastCompile.diagnostics.length} تنبيه`
                        : isEn
                          ? `PDF · ${lastCompile.diagnostics.length} warning(s)`
                          : `PDF · ${lastCompile.diagnostics.length} avertissement(s)`
                      : isAr
                        ? "PDF محدث"
                        : isEn
                          ? "PDF up to date"
                          : "PDF à jour"}
                  </span>
                </>
              ) : null}
            </span>
          )}
        </div>
      </footer>
    );
  }

  return (
    <footer className="wq-statusbar">
      <span>{statusMsg}</span>
      <div className="wq-status-meta">
        <button
          type="button"
          className={`wq-btn-inline wq-status-autosave is-${autoSaveState}`}
          aria-pressed={autosaveEnabled}
          onClick={() => setAutosaveEnabled(!autosaveEnabled)}
          title={
            autosaveEnabled
              ? "Auto-save actif (1,5 s) — cliquer pour désactiver"
              : "Auto-save désactivé — cliquer pour activer"
          }
        >
          {isSavedDot && <span className="wq-status-dot" aria-hidden="true" />}
          <span>{autoSaveBadgeText}</span>
        </button>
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
          <bdi dir="ltr">{langLabel}</bdi>{bilingualMode === "auto" ? " · Auto" : ""}
        </span>
        <span className="wq-status-mode">
          {workspaceView === "code-split"
            ? t.viewCodePdf
            : workspaceView === "pdf-full"
              ? t.viewPdfFull
              : t.viewWordFull}
        </span>
        <bdi dir="ltr">
          L{cursor.line}, Col {cursor.column} ({cursor.direction.toUpperCase()})
        </bdi>
        <span>
          {lineCount} {t.linesUnit}
        </span>
        <span
          title={`${t.wordCountTooltip} · ${wordStats.mathBlocks} math · ${wordStats.characters} car.`}
        >
          {formatWordCount(wordStats.words, uiLang)}
        </span>
        {zoomControls}
        <bdi dir="ltr">{doc.hasBom ? t.utf8Bom : "UTF-8"}</bdi>
        <button
          type="button"
          dir="ltr"
          className="wq-btn-inline"
          onClick={handleToggleLineEnding}
          title="Basculer entre LF (Unix) et CRLF (Windows)"
        >
          {doc.lineEnding}
        </button>
        {doc.sha256 && <bdi dir="ltr">sha256:{doc.sha256.slice(0, 10)}</bdi>}
      </div>
    </footer>
  );
});
