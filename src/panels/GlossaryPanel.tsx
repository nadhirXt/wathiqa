import { useEffect, useMemo, useState } from "react";
import {
  countAcronymUsagesInLatex,
  formatAcronymUsageSnippet,
  parseAcronymsFromLatex,
  sanitizeAcronymKey,
  STARTER_ACRONYMS,
  upsertAcronymsInLatex,
  type AcronymEntry,
  type AcronymUsageKind,
} from "../../packages/transpilers/index.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";

export interface GlossaryPanelProps {
  docContent: string;
  isReadonlyCorpus: boolean;
  uiLang: UiLang;
  onApplyContent: (nextContent: string) => void;
  onInsertSnippet: (snippet: string) => void;
  onClose: () => void;
}

export function GlossaryPanel({
  docContent,
  isReadonlyCorpus,
  uiLang,
  onApplyContent,
  onInsertSnippet,
  onClose,
}: GlossaryPanelProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);

  const [entries, setEntries] = useState<AcronymEntry[]>(() =>
    parseAcronymsFromLatex(docContent),
  );
  const [search, setSearch] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [shortInput, setShortInput] = useState("");
  const [longInput, setLongInput] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [printOnlyUsed, setPrintOnlyUsed] = useState(true);
  const [sortAlphabetically, setSortAlphabetically] = useState(true);

  useEffect(() => {
    setEntries(parseAcronymsFromLatex(docContent));
  }, [docContent]);

  const usageCounts = useMemo(
    () => countAcronymUsagesInLatex(docContent),
    [docContent],
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        item.short.toLowerCase().includes(q) ||
        item.long.toLowerCase().includes(q),
    );
  }, [entries, search]);

  const resetForm = () => {
    setKeyInput("");
    setShortInput("");
    setLongInput("");
    setEditingKey(null);
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = sanitizeAcronymKey(keyInput);
    const cleanLong = longInput.trim();
    if (!cleanKey || !cleanLong) return;
    const cleanShort = shortInput.trim() || cleanKey;

    setEntries((prev) => {
      if (editingKey) {
        return prev.map((item) =>
          item.key === editingKey
            ? { ...item, key: cleanKey, short: cleanShort, long: cleanLong }
            : item,
        );
      }
      if (prev.some((item) => item.key === cleanKey)) {
        return prev.map((item) =>
          item.key === cleanKey
            ? { ...item, short: cleanShort, long: cleanLong }
            : item,
        );
      }
      return [...prev, { key: cleanKey, short: cleanShort, long: cleanLong }];
    });
    resetForm();
  };

  const handleEdit = (entry: AcronymEntry) => {
    setEditingKey(entry.key);
    setKeyInput(entry.key);
    setShortInput(entry.short);
    setLongInput(entry.long);
  };

  const handleDelete = (key: string) => {
    setEntries((prev) => prev.filter((item) => item.key !== key));
    if (editingKey === key) resetForm();
  };

  const handleAddStarterPack = () => {
    setEntries((prev) => {
      const existing = new Set(prev.map((item) => item.key));
      const missing = STARTER_ACRONYMS.filter((item) => !existing.has(item.key));
      if (missing.length === 0) return prev;
      return [...prev, ...missing];
    });
  };

  const handleInsert = (key: string, kind: AcronymUsageKind) => {
    const snippet = formatAcronymUsageSnippet(key, kind);
    if (!snippet) return;
    onInsertSnippet(snippet);
  };

  const handleApplyToDocument = () => {
    if (isReadonlyCorpus) return;
    const next = upsertAcronymsInLatex(docContent, entries, {
      sectionTitle: t.glossarySectionDefaultTitle,
      printOnlyUsed,
      sortAlphabetically,
    });
    onApplyContent(next);
    onClose();
  };

  return (
    <ModalDialogShell
      title={t.glossaryModalTitle}
      subtitle={t.glossaryModalSubtitle}
      closeLabel={t.close}
      size="lg"
      dir={dir}
      lang={uiLang}
      onClose={onClose}
      footerStart={
        <div className="wq-glossary-options">
          <label className="wq-check-label">
            <input
              type="checkbox"
              checked={printOnlyUsed}
              onChange={(e) => setPrintOnlyUsed(e.target.checked)}
            />
            <span>{t.glossaryPrintOnlyUsed}</span>
          </label>
          <label className="wq-check-label">
            <input
              type="checkbox"
              checked={sortAlphabetically}
              onChange={(e) => setSortAlphabetically(e.target.checked)}
            />
            <span>{t.glossarySortAlpha}</span>
          </label>
        </div>
      }
      footerEnd={
        <>
          <button type="button" className="wq-btn" onClick={onClose}>
            {t.tabCancel}
          </button>
          <button
            type="button"
            className="wq-btn wq-btn-primary"
            disabled={isReadonlyCorpus}
            onClick={handleApplyToDocument}
          >
            {t.glossaryApplyBtn} ({entries.length})
          </button>
        </>
      }
    >
      <div className="wq-glossary-body">
        <div className="wq-glossary-toolbar">
          <input
            type="search"
            className="wq-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.glossarySearchPlaceholder}
          />
          <button
            type="button"
            className="wq-btn wq-btn-subtle"
            onClick={handleAddStarterPack}
          >
            {t.glossaryStarterPackBtn}
          </button>
        </div>

        <form className="wq-glossary-form" onSubmit={handleSubmitEntry}>
          <input
            type="text"
            className="wq-input"
            dir="ltr"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={t.glossaryKeyPlaceholder}
          />
          <input
            type="text"
            className="wq-input"
            dir="ltr"
            value={shortInput}
            onChange={(e) => setShortInput(e.target.value)}
            placeholder={t.glossaryShortPlaceholder}
          />
          <input
            type="text"
            className="wq-input wq-glossary-long-input"
            value={longInput}
            onChange={(e) => setLongInput(e.target.value)}
            placeholder={t.glossaryLongPlaceholder}
          />
          <button type="submit" className="wq-btn wq-btn-primary">
            {editingKey ? t.glossarySaveEntryBtn : t.glossaryAddBtn}
          </button>
          {editingKey && (
            <button type="button" className="wq-btn" onClick={resetForm}>
              {t.tabCancel}
            </button>
          )}
        </form>

        {filteredEntries.length === 0 ? (
          <div className="wq-glossary-empty">{t.glossaryEmpty}</div>
        ) : (
          <ul className="wq-glossary-list">
            {filteredEntries.map((entry) => {
              const count = usageCounts[entry.key] ?? 0;
              return (
                <li key={entry.key} className="wq-glossary-row">
                  <div className="wq-glossary-info">
                    <span className="wq-glossary-key" dir="ltr">
                      {entry.key}
                    </span>
                    <strong className="wq-glossary-short" dir="ltr">
                      {entry.short}
                    </strong>
                    <span className="wq-glossary-long">{entry.long}</span>
                    <span
                      className={`wq-glossary-usage ${count > 0 ? "is-used" : ""}`}
                      dir="ltr"
                    >
                      {count}×
                    </span>
                  </div>
                  <div className="wq-glossary-actions">
                    <div className="wq-glossary-insert-group" dir="ltr">
                      {(["ac", "acs", "acl", "acf"] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          className="wq-btn wq-btn-xs"
                          title={`${t.glossaryInsertTooltip} \\${kind}{${entry.key}}`}
                          onClick={() => handleInsert(entry.key, kind)}
                        >
                          \{kind}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="wq-btn wq-btn-xs"
                      onClick={() => handleEdit(entry)}
                    >
                      {t.glossaryEditBtn}
                    </button>
                    <button
                      type="button"
                      className="wq-btn wq-btn-xs wq-btn-danger"
                      onClick={() => handleDelete(entry.key)}
                    >
                      {t.historyDeleteBtn}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalDialogShell>
  );
}
