import type React from "react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  loadProjectComments,
  loadSavedReviewerAuthor,
  saveProjectComments,
  saveReviewerAuthor,
} from "../commentsClient.ts";
import { IconClose } from "../components/UiIcons.tsx";
import {
  addCommentReply,
  type CommentStatusFilter,
  countOpenComments,
  createReviewComment,
  deleteReviewComment,
  filterReviewComments,
  resolveCommentLine,
  type ReviewComment,
  toggleCommentResolved,
} from "../editor/project/reviewComments.ts";
import {
  dirnameOf,
  normalizeFsPath,
  relativePathWithinDir,
} from "../editor/project/texRootResolver.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface CommentsPanelProps {
  projectTexPath: string;
  activeDocPath: string;
  activeDocFileName: string;
  activeDocContent: string;
  cursorLine: number;
  isReadonlyCorpus: boolean;
  uiLang: UiLang;
  onJumpToMatch: (filePath: string, line: number) => Promise<void>;
  onClose: () => void;
}

export const CommentsPanel: React.FC<CommentsPanelProps> = memo(
  ({
    projectTexPath,
    activeDocPath,
    activeDocFileName,
    activeDocContent,
    cursorLine,
    isReadonlyCorpus,
    uiLang,
    onJumpToMatch,
    onClose,
  }) => {
    const t = UI_TRANSLATIONS[uiLang];
    const dir = getUiDirection(uiLang);

    const [comments, setComments] = useState<ReviewComment[]>([]);
    const [statusFilter, setStatusFilter] =
      useState<CommentStatusFilter>("open");
    const [scopeAllFiles, setScopeAllFiles] = useState<boolean>(true);
    const [author, setAuthor] = useState<string>(() =>
      loadSavedReviewerAuthor(),
    );
    const [newBody, setNewBody] = useState("");
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const projectDir = projectTexPath ? dirnameOf(projectTexPath) : "";
    const activeRelFile =
      projectDir && activeDocPath
        ? relativePathWithinDir(projectDir, activeDocPath) ?? activeDocFileName
        : activeDocFileName;

    useEffect(() => {
      let cancelled = false;
      if (!projectTexPath) {
        setComments([]);
        return;
      }
      void loadProjectComments(projectTexPath)
        .then((list) => {
          if (!cancelled) setComments(list);
        })
        .catch((err) => {
          if (!cancelled) setErrorMsg(String(err));
        });
      return () => {
        cancelled = true;
      };
    }, [projectTexPath]);

    const persist = useCallback(
      async (next: ReviewComment[]) => {
        setComments(next);
        if (!projectTexPath || isReadonlyCorpus) return;
        try {
          setErrorMsg(null);
          await saveProjectComments(projectTexPath, next);
        } catch (err) {
          setErrorMsg(String(err));
        }
      },
      [isReadonlyCorpus, projectTexPath],
    );

    const visibleComments = useMemo(
      () =>
        filterReviewComments(comments, {
          status: statusFilter,
          relativeFile: scopeAllFiles ? null : activeRelFile,
        }),
      [activeRelFile, comments, scopeAllFiles, statusFilter],
    );

    const openTotal = useMemo(() => countOpenComments(comments), [comments]);

    const handleAdd = async () => {
      if (!newBody.trim() || isReadonlyCorpus) return;
      saveReviewerAuthor(author);
      const lines = activeDocContent.replace(/\r\n/g, "\n").split("\n");
      const quote = (lines[Math.max(0, cursorLine - 1)] ?? "").trim();
      const created = createReviewComment({
        relativeFile: activeRelFile,
        line: cursorLine,
        quote,
        author,
        body: newBody,
      });
      setNewBody("");
      await persist([...comments, created]);
    };

    const handleReply = async (commentId: string) => {
      const text = (replyDrafts[commentId] ?? "").trim();
      if (!text || isReadonlyCorpus) return;
      saveReviewerAuthor(author);
      setReplyDrafts((prev) => ({ ...prev, [commentId]: "" }));
      await persist(addCommentReply(comments, commentId, { author, body: text }));
    };

    const handleJump = async (comment: ReviewComment) => {
      const targetPath =
        projectDir && comment.relativeFile
          ? normalizeFsPath(`${projectDir}/${comment.relativeFile}`)
          : activeDocPath;
      const resolvedLine =
        comment.relativeFile === activeRelFile
          ? resolveCommentLine(comment, activeDocContent)
          : comment.line;
      if (targetPath) {
        await onJumpToMatch(targetPath, resolvedLine);
      }
    };

    return (
      <aside
        className="wq-comments-panel"
        aria-label={t.commentsPanelTitle}
        dir={dir}
        lang={uiLang}
      >
        <div className="wq-projsearch-header">
          <strong className="wq-projsearch-title">
            <span>{t.commentsPanelTitle}</span>
            {openTotal > 0 && <span className="wq-tab-count">{openTotal}</span>}
          </strong>
          <button
            type="button"
            className="wq-modal-close-btn"
            aria-label={t.close}
            title={t.close}
            onClick={onClose}
          >
            <IconClose size={14} />
          </button>
        </div>

        <div className="wq-comments-filters">
          <div className="wq-diag-filter-chips" role="group">
            {(
              [
                ["open", t.commentsFilterOpen],
                ["resolved", t.commentsFilterResolved],
                ["all", t.commentsFilterAll],
              ] as const
            ).map(([st, lbl]) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                className={`wq-btn-inline ${statusFilter === st ? "active" : ""}`}
                onClick={() => setStatusFilter(st)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="wq-diag-filter-chips" role="group">
            <button
              type="button"
              aria-pressed={!scopeAllFiles}
              className={`wq-btn-inline ${!scopeAllFiles ? "active" : ""}`}
              onClick={() => setScopeAllFiles(false)}
            >
              {t.commentsScopeFile}
            </button>
            <button
              type="button"
              aria-pressed={scopeAllFiles}
              className={`wq-btn-inline ${scopeAllFiles ? "active" : ""}`}
              onClick={() => setScopeAllFiles(true)}
            >
              {t.commentsScopeProject}
            </button>
          </div>
        </div>

        {isReadonlyCorpus ? (
          <div className="wq-projsearch-notice">{t.commentsReadonlyCorpus}</div>
        ) : (
          <div className="wq-comments-composer">
            <div className="wq-comments-composer-top">
              <input
                type="text"
                className="wq-comments-author"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder={t.commentsAuthorPlaceholder}
              />
              <span className="wq-comments-anchor" dir="ltr">
                {activeRelFile}:L{cursorLine}
              </span>
            </div>
            <textarea
              className="wq-comments-textarea"
              rows={2}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              placeholder={t.commentsBodyPlaceholder}
            />
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              disabled={!newBody.trim()}
              onClick={() => void handleAdd()}
            >
              {t.commentsAddBtn}
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="wq-history-error" role="alert">
            {errorMsg}
          </div>
        )}

        <div className="wq-comments-list">
          {visibleComments.length === 0 ? (
            <div className="wq-projsearch-empty">{t.commentsEmpty}</div>
          ) : (
            visibleComments.map((c) => {
              const effectiveLine =
                c.relativeFile === activeRelFile
                  ? resolveCommentLine(c, activeDocContent)
                  : c.line;
              return (
                <article
                  key={c.id}
                  className={`wq-comment-card ${c.resolved ? "is-resolved" : ""}`}
                >
                  <div className="wq-comment-head">
                    <strong>{c.author}</strong>
                    <button
                      type="button"
                      className="wq-diag-line-btn"
                      dir="ltr"
                      onClick={() => void handleJump(c)}
                    >
                      {c.relativeFile}:L{effectiveLine}
                    </button>
                  </div>
                  {c.quote && (
                    <div className="wq-comment-quote" dir="ltr">
                      « {c.quote} »
                    </div>
                  )}
                  <p className="wq-comment-body">{c.body}</p>

                  {c.replies.length > 0 && (
                    <div className="wq-comment-replies">
                      {c.replies.map((r) => (
                        <div key={r.id} className="wq-comment-reply">
                          <strong>{r.author} :</strong> {r.body}
                        </div>
                      ))}
                    </div>
                  )}

                  {!isReadonlyCorpus && (
                    <div className="wq-comment-reply-row">
                      <input
                        type="text"
                        className="wq-comments-author"
                        value={replyDrafts[c.id] ?? ""}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [c.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleReply(c.id);
                          }
                        }}
                        placeholder={t.commentsReplyPlaceholder}
                      />
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() => void handleReply(c.id)}
                      >
                        {t.commentsReplyBtn}
                      </button>
                    </div>
                  )}

                  {!isReadonlyCorpus && (
                    <div className="wq-comment-actions">
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() =>
                          void persist(toggleCommentResolved(comments, c.id))
                        }
                      >
                        {c.resolved ? t.commentsReopenBtn : t.commentsResolveBtn}
                      </button>
                      <button
                        type="button"
                        className="wq-btn-inline"
                        onClick={() =>
                          void persist(deleteReviewComment(comments, c.id))
                        }
                      >
                        {t.historyDeleteBtn}
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
    );
  },
);
