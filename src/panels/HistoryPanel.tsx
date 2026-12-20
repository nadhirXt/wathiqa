import type React from "react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import {
  collapseUnchangedContext,
  computeLineDiff,
} from "../editor/project/textDiff.ts";
import {
  deleteHistorySnapshot,
  type HistorySnapshotMeta,
  listHistorySnapshots,
  readHistorySnapshot,
  saveHistorySnapshot,
  type SnapshotKind,
} from "../historyClient.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import { formatBytesCompact } from "./logFilter.ts";

export interface HistoryPanelProps {
  docPath: string;
  docFileName: string;
  isReadonlyCorpus: boolean;
  currentContent: string;
  autosaveEnabled: boolean;
  uiLang: UiLang;
  onToggleAutosave: (enabled: boolean) => void;
  onRestoreContent: (content: string) => Promise<void>;
  onClose: () => void;
}

function formatSnapshotTime(ms: number, lang: UiLang): string {
  try {
    const locale = lang === "ar" ? "ar" : lang === "en" ? "en-US" : "fr-FR";
    return new Date(ms).toLocaleString(locale, {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

export const HistoryPanel: React.FC<HistoryPanelProps> = memo(
  ({
    docPath,
    docFileName,
    isReadonlyCorpus,
    currentContent,
    autosaveEnabled,
    uiLang,
    onToggleAutosave,
    onRestoreContent,
    onClose,
  }) => {
    const t = UI_TRANSLATIONS[uiLang];
    const dir = getUiDirection(uiLang);

    const [snapshots, setSnapshots] = useState<HistorySnapshotMeta[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedContent, setSelectedContent] = useState<string | null>(null);
    const [milestoneLabel, setMilestoneLabel] = useState("");
    const [changesOnly, setChangesOnly] = useState(true);
    const [isBusy, setIsBusy] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const kindLabel = (kind: SnapshotKind): string => {
      switch (kind) {
        case "manual":
          return t.historyKindManual;
        case "save":
          return t.historyKindSave;
        case "pre_restore":
          return t.historyKindPreRestore;
        default:
          return t.historyKindAutosave;
      }
    };

    const reloadList = useCallback(
      async (keepId?: string | null) => {
        if (!docPath) {
          setSnapshots([]);
          setSelectedId(null);
          return;
        }
        try {
          setErrorMsg(null);
          const list = await listHistorySnapshots(docPath);
          setSnapshots(list);
          if (keepId && list.some((s) => s.id === keepId)) {
            setSelectedId(keepId);
          } else {
            setSelectedId(list[0]?.id ?? null);
          }
        } catch (err) {
          setErrorMsg(String(err));
        }
      },
      [docPath],
    );

    useEffect(() => {
      void reloadList();
    }, [reloadList]);

    useEffect(() => {
      if (!docPath || !selectedId) {
        setSelectedContent(null);
        return;
      }
      let cancelled = false;
      void readHistorySnapshot(docPath, selectedId)
        .then((txt) => {
          if (!cancelled) setSelectedContent(txt);
        })
        .catch((err) => {
          if (!cancelled) {
            setSelectedContent(null);
            setErrorMsg(String(err));
          }
        });
      return () => {
        cancelled = true;
      };
    }, [docPath, selectedId]);

    const diffResult = useMemo(() => {
      if (selectedContent === null) return null;
      return computeLineDiff(selectedContent, currentContent);
    }, [currentContent, selectedContent]);

    const visibleEntries = useMemo(() => {
      if (!diffResult) return [];
      if (changesOnly) {
        return collapseUnchangedContext(diffResult.lines, 3);
      }
      return diffResult.lines.map((line) => ({ kind: "line" as const, line }));
    }, [changesOnly, diffResult]);

    const handleCreateMilestone = async () => {
      if (!docPath || isReadonlyCorpus || isBusy) return;
      setIsBusy(true);
      try {
        setErrorMsg(null);
        const created = await saveHistorySnapshot({
          filePath: docPath,
          content: currentContent,
          kind: "manual",
          label: milestoneLabel.trim() || docFileName,
        });
        setMilestoneLabel("");
        await reloadList(created?.id ?? null);
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setIsBusy(false);
      }
    };

    const handleDelete = async (id: string) => {
      if (!docPath || isBusy) return;
      setIsBusy(true);
      try {
        await deleteHistorySnapshot(docPath, id);
        await reloadList(selectedId === id ? null : selectedId);
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setIsBusy(false);
      }
    };

    const handleRestore = async () => {
      if (selectedContent === null || isBusy) return;
      setIsBusy(true);
      try {
        await onRestoreContent(selectedContent);
        onClose();
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setIsBusy(false);
      }
    };

    return (
      <ModalDialogShell
        title={`${t.historyModalTitle} — ${docFileName}`}
        subtitle={t.historyModalSubtitle}
        closeLabel={t.close}
        size="xl"
        dir={dir}
        lang={uiLang}
        onClose={onClose}
        headerExtra={
          <label className="wq-history-autosave-toggle">
            <input
              type="checkbox"
              checked={autosaveEnabled}
              onChange={(e) => onToggleAutosave(e.target.checked)}
            />
            <span>{t.autosaveToggleLabel}</span>
          </label>
        }
        footerStart={
          diffResult ? (
            <span className="wq-history-diff-stats" dir="ltr">
              <span className="is-add">+{diffResult.addedCount}</span>
              <span className="is-rem">-{diffResult.removedCount}</span>
              <span>· {diffResult.unchangedCount} =</span>
            </span>
          ) : null
        }
        footerEnd={
          <>
            <button type="button" className="wq-btn" onClick={onClose}>
              {t.tabCancel}
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              disabled={selectedContent === null || isBusy}
              onClick={() => void handleRestore()}
            >
              {t.historyRestoreBtn}
            </button>
          </>
        }
      >
        <div className="wq-history-layout">
          <div className="wq-history-sidebar">
            {docPath && !isReadonlyCorpus && (
              <div className="wq-history-milestone-form">
                <input
                  type="text"
                  className="wq-history-milestone-input"
                  value={milestoneLabel}
                  onChange={(e) => setMilestoneLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateMilestone();
                    }
                  }}
                  placeholder={t.historyMilestonePlaceholder}
                />
                <button
                  type="button"
                  className="wq-btn wq-btn-primary"
                  disabled={isBusy}
                  onClick={() => void handleCreateMilestone()}
                >
                  {t.historyCreateMilestoneBtn}
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="wq-history-error" role="alert">
                {errorMsg}
              </div>
            )}

            <div className="wq-history-list">
              {snapshots.length === 0 ? (
                <div className="wq-history-empty">{t.historyEmpty}</div>
              ) : (
                snapshots.map((snap) => {
                  const active = snap.id === selectedId;
                  return (
                    <div
                      key={snap.id}
                      className={`wq-history-item ${active ? "active" : ""}`}
                    >
                      <button
                        type="button"
                        className="wq-history-item-main"
                        onClick={() => setSelectedId(snap.id)}
                      >
                        <div className="wq-history-item-top">
                          <span
                            className={`wq-history-kind is-${snap.kind}`}
                          >
                            {kindLabel(snap.kind)}
                          </span>
                          <span className="wq-history-time" dir="ltr">
                            {formatSnapshotTime(snap.createdAtMs, uiLang)}
                          </span>
                        </div>
                        {snap.label && (
                          <div className="wq-history-label">{snap.label}</div>
                        )}
                        <div className="wq-history-meta" dir="ltr">
                          {snap.lineCount} l. · {formatBytesCompact(snap.bytes)}
                        </div>
                      </button>
                      <button
                        type="button"
                        className="wq-tab-close-btn"
                        title={t.historyDeleteBtn}
                        aria-label={t.historyDeleteBtn}
                        onClick={() => void handleDelete(snap.id)}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="wq-history-diff-pane">
            <div className="wq-history-diff-toolbar">
              <label className="wq-history-autosave-toggle">
                <input
                  type="checkbox"
                  checked={changesOnly}
                  onChange={(e) => setChangesOnly(e.target.checked)}
                />
                <span>{t.historyChangesOnlyToggle}</span>
              </label>
            </div>
            <div className="wq-diff-view" dir="ltr">
              {selectedContent === null ? (
                <div className="wq-history-empty">
                  {t.historySelectSnapshotHint}
                </div>
              ) : diffResult &&
                diffResult.addedCount === 0 &&
                diffResult.removedCount === 0 ? (
                <div className="wq-history-empty">
                  {t.historyDiffNoChanges}
                </div>
              ) : (
                visibleEntries.map((entry, idx) => {
                  if (entry.kind === "separator") {
                    return (
                      <div key={`sep-${idx}`} className="wq-diff-separator">
                        ⋯ {entry.skippedCount} line(s) unchanged ⋯
                      </div>
                    );
                  }
                  const l = entry.line;
                  const sign =
                    l.type === "added" ? "+" : l.type === "removed" ? "-" : " ";
                  return (
                    <div
                      key={`ln-${idx}`}
                      className={`wq-diff-line is-${l.type}`}
                    >
                      <span className="wq-diff-ln">{l.oldLine ?? ""}</span>
                      <span className="wq-diff-ln">{l.newLine ?? ""}</span>
                      <span className="wq-diff-sign">{sign}</span>
                      <span className="wq-diff-text">{l.text || " "}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </ModalDialogShell>
    );
  },
);
