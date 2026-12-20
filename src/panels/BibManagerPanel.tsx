import type React from "react";
import { useMemo, useRef, useState } from "react";
import {
  type BibEntry,
  type BibEntryType,
  type BibStyleId,
  buildCiteCommand,
  generateBibKey,
  lookupBibByIdentifier,
  parseBibtexEntries,
  serializeBibtexEntries,
} from "../../packages/transpilers/index.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import {
  IconCheck,
  IconFileText,
  IconPlus,
  IconSearch,
  IconTrash,
} from "../components/UiIcons.tsx";
import { getUiDirection, type UiLang } from "../i18n/index.ts";
import type { BibEntrySummary } from "../texEnvClient.ts";

export interface BibManagerPanelProps {
  uiLang: UiLang;
  initialBibEntries: readonly BibEntrySummary[];
  initialRawBib?: string;
  hasCitationsInDoc?: boolean;
  onSaveBibEntries: (
    entries: BibEntry[],
    serializedBib: string,
    style: BibStyleId,
    applyStyleToDoc: boolean,
    includeUncited?: boolean,
  ) => Promise<void>;
  onInsertCitation: (citeLatex: string) => void;
  onClose: () => void;
}

function toFullEntries(
  summaries: readonly BibEntrySummary[],
  rawBib?: string,
): BibEntry[] {
  if (rawBib && rawBib.trim()) {
    const parsed = parseBibtexEntries(rawBib);
    if (parsed.length > 0) return parsed;
  }
  return summaries.map((s) => ({
    key: s.key,
    type: "article" as BibEntryType,
    title: s.title || s.key,
    author: s.author || "",
    year: s.year || "",
  }));
}

export const BibManagerPanel: React.FC<BibManagerPanelProps> = ({
  uiLang,
  initialBibEntries,
  initialRawBib,
  hasCitationsInDoc = false,
  onSaveBibEntries,
  onInsertCitation,
  onClose,
}) => {
  const [entries, setEntries] = useState<BibEntry[]>(() =>
    toFullEntries(initialBibEntries, initialRawBib),
  );
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [idInput, setIdInput] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [bibStyle, setBibStyle] = useState<BibStyleId>("apa");
  const [includeUncited, setIncludeUncited] = useState<boolean>(!hasCitationsInDoc);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualType, setManualType] = useState<BibEntryType>("article");
  const [manualAuthor, setManualAuthor] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualYear, setManualYear] = useState(String(new Date().getFullYear()));
  const [manualVenue, setManualVenue] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAr = uiLang === "ar";
  const isEn = uiLang === "en";

  const labels = {
    title: isAr
      ? "مدير المراجع الببليوغرافية (.bib)"
      : isEn
        ? "Bibliography Manager (.bib)"
        : "Gestionnaire de bibliographie (.bib)",
    lookupPlaceholder: isAr
      ? "أدخل DOI (10.xxxx/...) أو ISBN (978-...)"
      : isEn
        ? "Enter DOI (10.xxxx/...) or ISBN (978-...)"
        : "Entrez un DOI (10.xxxx/...) ou ISBN (978-...)",
    lookupBtn: isAr ? "إضافة" : isEn ? "Fetch" : "Rechercher",
    importBibBtn: isAr
      ? "استيراد .bib / Zotero"
      : isEn
        ? "Import .bib / Zotero"
        : "Importer .bib / Zotero",
    manualBtn: isAr ? "إدخال يدوي" : isEn ? "Manual entry" : "Ajout manuel",
    searchPlaceholder: isAr
      ? "تصفية المراجع (مؤلف، عنوان، سنة، مفتاح)…"
      : isEn
        ? "Filter references (author, title, year, key)…"
        : "Filtrer les références (auteur, titre, année, clé)…",
    styleLabel: isAr ? "نمط الاقتباس" : isEn ? "Citation style" : "Style bibliographique",
    citeSelected: isAr ? "اقتباس المحدد" : isEn ? "Cite selected" : "Citer la sélection",
    citeOne: isAr ? "اقتباس" : isEn ? "Cite" : "Citer",
    saveApply: isAr
      ? "حفظ references.bib وتطبيق النمط"
      : isEn
        ? "Save references.bib & apply style"
        : "Enregistrer references.bib & appliquer",
    cancel: isAr ? "إغلاق" : isEn ? "Close" : "Fermer",
    empty: isAr
      ? "لا توجد مراجع بعد. أضف عبر DOI/ISBN أو استورد ملف .bib من Zotero."
      : isEn
        ? "No references yet. Add by DOI/ISBN or import a .bib file from Zotero."
        : "Aucune référence pour le moment. Ajoutez par DOI/ISBN ou importez un fichier .bib / Zotero.",
  };

  const existingKeys = useMemo(() => new Set(entries.map((e) => e.key)), [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      `${e.key} ${e.author} ${e.title} ${e.year} ${e.journal ?? ""} ${e.booktitle ?? ""} ${e.doi ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [entries, searchQuery]);

  const persistList = async (next: BibEntry[], applyStyle = false) => {
    const serialized = serializeBibtexEntries(next);
    await onSaveBibEntries(next, serialized, bibStyle, applyStyle, includeUncited);
  };

  const handleLookup = async () => {
    if (!idInput.trim() || isLookingUp) return;
    setIsLookingUp(true);
    setErrorText(null);
    setFeedback(null);
    try {
      const entry = await lookupBibByIdentifier(idInput.trim(), existingKeys);
      const next = [entry, ...entries];
      setEntries(next);
      setIdInput("");
      setFeedback(`Référence ajoutée : @${entry.type}{${entry.key}}`);
      await persistList(next, false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleImportBibFile = async (file: File) => {
    setErrorText(null);
    setFeedback(null);
    try {
      const text = await file.text();
      const imported = parseBibtexEntries(text);
      if (imported.length === 0) {
        setErrorText("Aucune entrée BibTeX valide trouvée dans ce fichier.");
        return;
      }
      const mergedMap = new Map<string, BibEntry>();
      for (const e of entries) mergedMap.set(e.key, e);
      let addedCount = 0;
      for (const e of imported) {
        if (!mergedMap.has(e.key)) {
          mergedMap.set(e.key, e);
          addedCount++;
        }
      }
      const next = Array.from(mergedMap.values());
      setEntries(next);
      setFeedback(`${addedCount} nouvelle(s) référence(s) importée(s) depuis ${file.name}.`);
      await persistList(next, false);
    } catch (err) {
      setErrorText(`Erreur lecture .bib : ${String(err)}`);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    const key = generateBibKey(manualAuthor, manualYear, manualTitle, existingKeys);
    const entry: BibEntry = {
      key,
      type: manualType,
      title: manualTitle.trim(),
      author: manualAuthor.trim() || "Auteur",
      year: manualYear.trim() || String(new Date().getFullYear()),
      ...(manualType === "article" && manualVenue.trim()
        ? { journal: manualVenue.trim() }
        : manualType === "inproceedings" && manualVenue.trim()
          ? { booktitle: manualVenue.trim() }
          : manualVenue.trim()
            ? { publisher: manualVenue.trim() }
            : {}),
    };
    const next = [entry, ...entries];
    setEntries(next);
    setManualAuthor("");
    setManualTitle("");
    setManualVenue("");
    setShowManualForm(false);
    setFeedback(`Référence ajoutée : ${entry.key}`);
    await persistList(next, false);
  };

  const handleDelete = async (key: string) => {
    const next = entries.filter((e) => e.key !== key);
    setEntries(next);
    setSelectedKeys((prev) => {
      const copy = new Set(prev);
      copy.delete(key);
      return copy;
    });
    await persistList(next, false);
  };

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const copy = new Set(prev);
      if (copy.has(key)) copy.delete(key);
      else copy.add(key);
      return copy;
    });
  };

  const handleCiteKeys = (keys: string[]) => {
    const cmd = buildCiteCommand(keys);
    if (!cmd) return;
    onInsertCitation(cmd);
    onClose();
  };

  return (
    <ModalDialogShell
      title={labels.title}
      icon={<IconFileText size={16} />}
      headerExtra={<span className="wq-modal-pill">{entries.length} .bib</span>}
      size="lg"
      closeLabel={labels.cancel}
      dir={getUiDirection(uiLang)}
      lang={uiLang}
      onClose={onClose}
      footerStart={
        <div className="wq-bib-style-row">
          <label htmlFor="wq-bib-style-select">{labels.styleLabel}</label>
          <select
            id="wq-bib-style-select"
            className="wq-modal-select"
            value={bibStyle}
            onChange={(e) => setBibStyle(e.target.value as BibStyleId)}
          >
            <option value="apa">APA (apalike)</option>
            <option value="ieee">IEEE (ieeetr)</option>
            <option value="iso690">ISO 690 (alpha)</option>
            <option value="plain">Classique (plain)</option>
          </select>
          <label className="wq-smart-bib-nocite" title="\nocite{*}">
            <input
              type="checkbox"
              checked={includeUncited}
              onChange={(e) => setIncludeUncited(e.target.checked)}
            />
            <span>
              {isAr
                ? "إظهار الكل (\\nocite{*})"
                : isEn
                  ? "Show all (\\nocite{*})"
                  : "Tout afficher (\\nocite{*})"}
            </span>
          </label>
        </div>
      }
      footerEnd={
        <>
          {selectedKeys.size > 0 && (
            <button
              type="button"
              className="wq-modal-btn"
              onClick={() => handleCiteKeys(Array.from(selectedKeys))}
            >
              <span>
                {labels.citeSelected} ({selectedKeys.size})
              </span>
            </button>
          )}
          <button type="button" className="wq-modal-btn" onClick={onClose}>
            {labels.cancel}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-primary"
            onClick={async () => {
              await persistList(entries, true);
              onClose();
            }}
          >
            <IconCheck size={14} />
            <span>{labels.saveApply}</span>
          </button>
        </>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".bib,.bibtex,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleImportBibFile(f);
        }}
      />

      {/* Barre d'ajout rapide DOI / ISBN + Import .bib Zotero + Ajout manuel */}
      <div className="wq-bib-toolbar">
        <div className="wq-bib-lookup-group">
          <input
            type="text"
            dir="ltr"
            className="wq-modal-input"
            value={idInput}
            placeholder={labels.lookupPlaceholder}
            onChange={(e) => setIdInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleLookup();
              }
            }}
          />
          <button
            type="button"
            className="wq-modal-btn is-primary"
            disabled={isLookingUp || !idInput.trim()}
            onClick={() => void handleLookup()}
          >
            <IconSearch size={14} />
            <span>{isLookingUp ? "…" : labels.lookupBtn}</span>
          </button>
        </div>

        <div className="wq-bib-actions-group">
          <button
            type="button"
            className="wq-modal-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <IconFileText size={14} />
            <span>{labels.importBibBtn}</span>
          </button>
          <button
            type="button"
            className="wq-modal-btn"
            aria-pressed={showManualForm}
            onClick={() => setShowManualForm((v) => !v)}
          >
            <IconPlus size={14} />
            <span>{labels.manualBtn}</span>
          </button>
        </div>
      </div>

      {errorText && (
        <div className="wq-modal-alert is-danger" role="alert">
          {errorText}
        </div>
      )}
      {feedback && (
        <div className="wq-modal-alert is-info" role="status">
          {feedback}
        </div>
      )}

      {/* Formulaire d'ajout manuel rapide */}
      {showManualForm && (
        <form className="wq-bib-manual-form" onSubmit={(e) => void handleAddManual(e)}>
          <select
            className="wq-modal-select"
            value={manualType}
            onChange={(e) => setManualType(e.target.value as BibEntryType)}
          >
            <option value="article">@article</option>
            <option value="book">@book</option>
            <option value="inproceedings">@inproceedings</option>
            <option value="phdthesis">@phdthesis</option>
            <option value="online">@online</option>
            <option value="misc">@misc</option>
          </select>
          <input
            type="text"
            className="wq-modal-input"
            placeholder="Auteur(s) — ex. Knuth, Donald E."
            value={manualAuthor}
            onChange={(e) => setManualAuthor(e.target.value)}
          />
          <input
            type="text"
            className="wq-modal-input"
            placeholder="Titre *"
            required
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
          />
          <input
            type="text"
            dir="ltr"
            className="wq-modal-input"
            placeholder="Année (2026)"
            value={manualYear}
            onChange={(e) => setManualYear(e.target.value)}
          />
          <input
            type="text"
            className="wq-modal-input"
            placeholder="Revue / Conférence / Éditeur"
            value={manualVenue}
            onChange={(e) => setManualVenue(e.target.value)}
          />
          <button type="submit" className="wq-modal-btn is-primary">
            <IconPlus size={14} />
            <span>Ajouter</span>
          </button>
        </form>
      )}

      {/* Recherche dans la bibliothèque locale */}
      <div className="wq-bib-search-row">
        <IconSearch size={14} />
        <input
          type="search"
          className="wq-modal-input"
          placeholder={labels.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Liste des références */}
      {filteredEntries.length === 0 ? (
        <div className="wq-modal-empty">{labels.empty}</div>
      ) : (
        <ul className="wq-bib-list">
          {filteredEntries.map((entry) => {
            const isSelected = selectedKeys.has(entry.key);
            return (
              <li
                key={entry.key}
                className={`wq-bib-item ${isSelected ? "is-selected" : ""}`}
              >
                <label className="wq-bib-item-check">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(entry.key)}
                  />
                </label>
                <div className="wq-bib-item-body">
                  <div className="wq-bib-item-head">
                    <strong className="wq-bib-item-title">
                      {entry.title || entry.key}
                    </strong>
                    <span className="wq-bib-key-pill" dir="ltr">
                      {entry.key}
                    </span>
                  </div>
                  <div className="wq-bib-item-meta">
                    <span>{entry.author || "—"}</span>
                    {entry.year && <span>· {entry.year}</span>}
                    {(entry.journal || entry.booktitle || entry.publisher) && (
                      <span>
                        · {entry.journal ?? entry.booktitle ?? entry.publisher}
                      </span>
                    )}
                  </div>
                </div>
                <div className="wq-bib-item-actions">
                  <button
                    type="button"
                    className="wq-modal-btn is-sm is-primary"
                    onClick={() => handleCiteKeys([entry.key])}
                  >
                    {labels.citeOne}
                  </button>
                  <button
                    type="button"
                    className="wq-modal-btn is-sm"
                    aria-label={`Supprimer ${entry.key}`}
                    onClick={() => void handleDelete(entry.key)}
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </ModalDialogShell>
  );
};
