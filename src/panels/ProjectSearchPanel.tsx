import type React from "react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconClose, IconFileText, IconSearch } from "../components/UiIcons.tsx";
import {
  isTauriRuntime,
  type ProjectSearchResult,
  searchProjectFiles,
} from "../fsClient.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import {
  groupProjectSearchMatches,
  searchOpenTabsFallback,
} from "./projectSearchFallback.ts";

export interface ProjectSearchPanelProps {
  projectDir: string;
  uiLang: UiLang;
  onJumpToMatch: (filePath: string, line: number) => Promise<void>;
  onClose: () => void;
}

export const ProjectSearchPanel: React.FC<ProjectSearchPanelProps> = memo(
  ({ projectDir, uiLang, onJumpToMatch, onClose }) => {
    const t = UI_TRANSLATIONS[uiLang];
    const dir = getUiDirection(uiLang);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const reqSeqRef = useRef(0);

    const [query, setQuery] = useState("");
    const [caseSensitive, setCaseSensitive] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [usedFallback, setUsedFallback] = useState(false);
    const [result, setResult] = useState<ProjectSearchResult>({
      matches: [],
      truncated: false,
      filesScanned: 0,
    });

    useEffect(() => {
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }, []);

    const runSearch = useCallback(
      async (rawQuery: string, sensitive: boolean) => {
        const trimmed = rawQuery.trim();
        const seq = ++reqSeqRef.current;
        if (!trimmed) {
          setResult({ matches: [], truncated: false, filesScanned: 0 });
          setUsedFallback(false);
          setIsSearching(false);
          return;
        }

        if (isTauriRuntime() && projectDir) {
          setIsSearching(true);
          setUsedFallback(false);
          try {
            const res = await searchProjectFiles({
              dir: projectDir,
              query: rawQuery,
              caseSensitive: sensitive,
            });
            if (seq === reqSeqRef.current) {
              setResult(res);
            }
          } catch {
            if (seq === reqSeqRef.current) {
              const fallback = searchOpenTabsFallback(
                useDocumentStore.getState().openTabs,
                rawQuery,
                sensitive,
              );
              setResult(fallback);
              setUsedFallback(true);
            }
          } finally {
            if (seq === reqSeqRef.current) {
              setIsSearching(false);
            }
          }
          return;
        }

        const fallback = searchOpenTabsFallback(
          useDocumentStore.getState().openTabs,
          rawQuery,
          sensitive,
        );
        if (seq === reqSeqRef.current) {
          setResult(fallback);
          setUsedFallback(true);
          setIsSearching(false);
        }
      },
      [projectDir],
    );

    useEffect(() => {
      const timer = window.setTimeout(() => {
        void runSearch(query, caseSensitive);
      }, 200);
      return () => window.clearTimeout(timer);
    }, [caseSensitive, query, runSearch]);

    const grouped = useMemo(
      () => groupProjectSearchMatches(result.matches),
      [result.matches],
    );

    return (
      <aside
        className="wq-projsearch-panel"
        aria-label={t.projectSearchTitle}
        dir={dir}
        lang={uiLang}
      >
        <div className="wq-projsearch-header">
          <strong className="wq-projsearch-title">
            <IconSearch size={14} />
            <span>{t.projectSearchTitle}</span>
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

        <div className="wq-projsearch-controls">
          <input
            ref={inputRef}
            type="search"
            className="wq-projsearch-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runSearch(query, caseSensitive);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder={t.projectSearchPlaceholder}
            aria-label={t.projectSearchPlaceholder}
          />
          <button
            type="button"
            className={`wq-btn-inline ${caseSensitive ? "active" : ""}`}
            aria-pressed={caseSensitive}
            title={t.projectSearchCaseSensitive}
            onClick={() => setCaseSensitive((v) => !v)}
          >
            Aa
          </button>
        </div>

        {usedFallback && query.trim() && (
          <div className="wq-projsearch-notice">
            {t.projectSearchMemoryFallback}
          </div>
        )}

        {result.truncated && (
          <div className="wq-projsearch-notice">{t.projectSearchTruncated}</div>
        )}

        <div className="wq-projsearch-meta" dir="ltr">
          {query.trim() && !isSearching
            ? `${result.matches.length} · ${grouped.length} file(s)`
            : isSearching
              ? "…"
              : ""}
        </div>

        <div className="wq-projsearch-results">
          {!query.trim() ? (
            <div className="wq-projsearch-empty">{t.projectSearchEmpty}</div>
          ) : !isSearching && result.matches.length === 0 ? (
            <div className="wq-projsearch-empty">{t.projectSearchNoResults}</div>
          ) : (
            grouped.map((group) => (
              <div key={group.filePath} className="wq-projsearch-group">
                <div className="wq-projsearch-file" title={group.filePath}>
                  <IconFileText size={12} />
                  <span className="wq-projsearch-file-name" dir="ltr">
                    {group.relativePath}
                  </span>
                  <span className="wq-tab-count">{group.matches.length}</span>
                </div>
                <ul className="wq-projsearch-list">
                  {group.matches.map((m, idx) => (
                    <li key={`${m.filePath}:${m.line}:${idx}`}>
                      <button
                        type="button"
                        className="wq-projsearch-match"
                        onClick={() => void onJumpToMatch(m.filePath, m.line)}
                      >
                        <span className="wq-projsearch-line" dir="ltr">
                          L{m.line}
                        </span>
                        <span className="wq-projsearch-snippet" dir="ltr">
                          {m.lineText}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </aside>
    );
  },
);
