import React, { useEffect, useState } from "react";
import {
  createThemePreset,
  createVisualPageTemplate,
  defaultCodeBlocksComponent,
  defaultEquationsBibComponent,
  defaultHeadingLevelStyle,
  defaultQuotesFootnotesComponent,
  defaultTablesComponent,
  defaultTocComponent,
  generateProLatexStarterDocument,
  generatePublishTemplate,
  getVisualPageTexRelPath,
  LATEX_ORIGINAL_MAIN_FONT,
  parseThemeConfig,
  PUBLISH_TEMPLATES_CATALOG,
  serializeThemeConfig,
  transpileThemeToLatex,
  transpileVisualPageToLatex,
  type AcademicChapterVisualStyle,
  type ProStarterDocumentSpec,
  type PublishTemplateCategory,
  type PublishTemplateId,
  type QuoteVisualStyle,
  type ThemeProfileId,
  type VisualPageSpec,
  type VisualPageTemplateId,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import { FontPickerDropdown } from "../components/FontPickerDropdown.tsx";
import { IconClose, IconFileText, IconPlus } from "../components/UiIcons.tsx";
import { getUiDirection, type UiLang } from "../i18n/translations.ts";
import { listUserThemes, type SavedUserThemeItem } from "../themeClient.ts";

export interface CreatedProDocumentPayload {
  texContent: string;
  themeConfig: WathiqaThemeConfig;
  themeJson: string;
  themeTex: string;
  coverPage?: {
    relPath: string;
    generatedLatex: string;
    spec: VisualPageSpec;
  };
}

export interface NewDocumentWizardModalProps {
  isOpen: boolean;
  installedFonts: readonly string[];
  arabicFonts: readonly string[];
  uiLang?: UiLang;
  onCreateProDocument: (payload: CreatedProDocumentPayload) => void;
  onCreateMinimalBlank: () => void;
  onClose: () => void;
}

export const NewDocumentWizardModal: React.FC<NewDocumentWizardModalProps> = ({
  isOpen,
  installedFonts,
  arabicFonts,
  uiLang = "fr",
  onCreateProDocument,
  onCreateMinimalBlank,
  onClose,
}) => {
  const dir = getUiDirection(uiLang);

  const [docClass, setDocClass] = useState<"article" | "report" | "book">("report");
  const [baseFontSizePt, setBaseFontSizePt] = useState<10 | 11 | 12>(12);
  const [sidedness, setSidedness] = useState<"oneside" | "twoside">("oneside");
  const [columns, setColumns] = useState<"onecolumn" | "twocolumn">("onecolumn");
  const [paper, setPaper] = useState<"a4paper" | "letterpaper" | "b5paper">("a4paper");

  const [title, setTitle] = useState<string>("Mémoire de Recherche Académique");
  const [subtitle, setSubtitle] = useState<string>("Étude théorique et expérimentale");
  const [author, setAuthor] = useState<string>("Prénom NOM");
  const [institution, setInstitution] = useState<string>(
    "Université — Faculté des Sciences",
  );

  // Structure blocks
  const [includeVisualCover, setIncludeVisualCover] = useState<boolean>(true);
  const [coverTemplate, setCoverTemplate] = useState<VisualPageTemplateId>("pfe-dual-logo");
  const [includeAbstract, setIncludeAbstract] = useState<boolean>(true);
  const [includeToc, setIncludeToc] = useState<boolean>(true);
  const [includeLofLot, setIncludeLofLot] = useState<boolean>(false);
  const [includeSampleStructure, setIncludeSampleStructure] = useState<boolean>(true);
  const [includeSampleComponents, setIncludeSampleComponents] = useState<boolean>(true);
  const [includeBibliography, setIncludeBibliography] = useState<boolean>(true);
  const [includeAppendices, setIncludeAppendices] = useState<boolean>(false);

  // Full component styling from second 0
  const [baseProfile, setBaseProfile] = useState<ThemeProfileId>("latex-classic");
  const [selectedUserThemeId, setSelectedUserThemeId] = useState<string>("");
  const [userThemes, setUserThemes] = useState<SavedUserThemeItem[]>([]);

  const [mainFont, setMainFont] = useState<string>(LATEX_ORIGINAL_MAIN_FONT);
  const [primaryColor, setPrimaryColor] = useState<string>("#1E3A5F");
  const [accentColor, setAccentColor] = useState<string>("#0F766E");
  const [chapterVisualStyle, setChapterVisualStyle] =
    useState<AcademicChapterVisualStyle>("giant-number");
  const [paragraphMode, setParagraphMode] = useState<"indent" | "parskip">("indent");
  const [indentFirst, setIndentFirst] = useState<boolean>(true);
  const [enableProTables, setEnableProTables] = useState<boolean>(true);
  const [enableProCode, setEnableProCode] = useState<boolean>(true);
  const [quoteStyle, setQuoteStyle] = useState<QuoteVisualStyle>("left-bar");
  const [tplCategory, setTplCategory] = useState<"all" | PublishTemplateCategory>("all");

  useEffect(() => {
    if (!isOpen) return;
    void listUserThemes()
      .then((items) => setUserThemes(items))
      .catch(() => setUserThemes([]));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApplyProfileDefaults = (pid: ThemeProfileId) => {
    setBaseProfile(pid);
    setSelectedUserThemeId("");
    const preset = createThemePreset(pid);
    setMainFont(preset.fonts.main);
    setPrimaryColor(preset.palette.primary);
    setAccentColor(preset.palette.accent);
    if (pid === "ieee-acm") {
      setDocClass("article");
      setColumns("twocolumn");
      setBaseFontSizePt(10);
      setIncludeVisualCover(false);
    } else if (pid === "book-academic") {
      setDocClass("book");
      setSidedness("twoside");
      setColumns("onecolumn");
    } else if (pid === "thesis") {
      setDocClass("report");
      setColumns("onecolumn");
      setBaseFontSizePt(12);
    }
  };

  const handleBuildAndCreate = () => {
    let cfg: WathiqaThemeConfig;
    if (selectedUserThemeId) {
      const found = userThemes.find((u) => u.id === selectedUserThemeId);
      cfg = found ? parseThemeConfig(found.themeJson) : createThemePreset(baseProfile);
    } else {
      cfg = createThemePreset(baseProfile);
    }

    const mappedKind =
      docClass === "book" ? "book" : docClass === "report" ? "report" : "article";

    const finalConfig: WathiqaThemeConfig = {
      ...cfg,
      documentKind: mappedKind,
      paper: paper === "letterpaper" ? "letterpaper" : "a4paper",
      fonts: {
        ...cfg.fonts,
        main: mainFont,
      },
      palette: {
        ...cfg.palette,
        primary: primaryColor,
        accent: accentColor,
      },
      headingsGranular: {
        mode: "granular",
        levels: {
          ...(cfg.headingsGranular?.levels ?? {}),
          part: {
            ...defaultHeadingLevelStyle("part"),
            visualStyle: "double-rule",
            prefixLabel: "Partie",
            numberColor: accentColor,
          },
          chapter: {
            ...defaultHeadingLevelStyle("chapter"),
            visualStyle: chapterVisualStyle,
            prefixLabel: "Chapitre",
            numberColor: primaryColor,
          },
        },
      },
      typography: {
        ...(cfg.typography ?? { paragraphMode }),
        paragraphMode,
        indentFirst,
        parIndentEm: paragraphMode === "indent" ? 1.5 : 0,
        parSkipPt: paragraphMode === "parskip" ? 6 : 2,
      },
      components: {
        toc: {
          ...defaultTocComponent(),
          enabled: includeToc,
          tocDepth: 3,
          secNumDepth: 3,
          dottedLeaders: true,
        },
        tables: {
          ...defaultTablesComponent(),
          enabled: enableProTables,
          rowStretch: 1.28,
          ruleColor: primaryColor,
        },
        codeBlocks: {
          ...defaultCodeBlocksComponent(),
          enabled: enableProCode,
          keywordColor: primaryColor,
          stringColor: accentColor,
        },
        quotesAndFootnotes: {
          ...defaultQuotesFootnotesComponent(),
          enabled: true,
          quoteStyle,
          quoteAccentColor: primaryColor,
          abstractStyle: includeAbstract ? "centered-rules" : "classic",
        },
        equationsAndBib: {
          ...defaultEquationsBibComponent(),
          enabled: true,
          equationNumbering: docClass === "article" ? "by-section" : "by-chapter",
        },
      },
    };

    const starterSpec: ProStarterDocumentSpec = {
      docClass,
      baseFontSizePt,
      sidedness,
      columns,
      paper,
      lang: uiLang,
      title,
      subtitle,
      author,
      institution,
      includeVisualCover,
      includeAbstract,
      includeToc,
      includeLofLot,
      includeSampleStructure,
      includeSampleComponents,
      includeBibliography,
      includeAppendices,
    };

    const texContent = generateProLatexStarterDocument(starterSpec);
    const themeJson = serializeThemeConfig(finalConfig);
    const themeRes = transpileThemeToLatex(finalConfig);

    let coverPage:
      | { relPath: string; generatedLatex: string; spec: VisualPageSpec }
      | undefined;
    if (includeVisualCover) {
      const coverSpec = createVisualPageTemplate(coverTemplate, {
        id: "cover",
        name: "Page de garde",
        role: "cover",
        paperFormat: paper === "letterpaper" ? "letter" : "a4",
      });
      // Inject user title, author, institution into template text blocks
      for (const el of coverSpec.elements) {
        if (el.type !== "text") continue;
        if (el.id.includes("title")) {
          el.content = subtitle.trim() ? `${title}\n${subtitle}` : title;
          el.color = primaryColor;
        } else if (el.id.includes("header")) {
          el.content = institution;
          el.color = primaryColor;
        } else if (el.id.includes("student") || el.id.includes("author") || el.id.includes("meta")) {
          el.content = `Réalisé par :\n${author}`;
        }
      }
      coverPage = {
        relPath: getVisualPageTexRelPath("cover"),
        generatedLatex: transpileVisualPageToLatex(coverSpec),
        spec: coverSpec,
      };
    }

    onCreateProDocument({
      texContent,
      themeConfig: finalConfig,
      themeJson,
      themeTex: themeRes.texWithHeader,
      coverPage,
    });
  };

  return (
    <div
      className="wq-wizard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Nouveau Document Académique Pro"
      dir={dir}
      lang={uiLang}
      onClick={onClose}
    >
      <div className="wq-wizard-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header className="wq-wizard-header">
          <div className="wq-wizard-header-copy">
            <div className="wq-wizard-eyebrow">
              <IconFileText size={14} />
              <span>Wathiqa Studio</span>
            </div>
            <h2>Nouveau Document Académique Pro — Architecture &amp; Style Complet</h2>
            <p>
              Configurez la structure LaTeX et tous les composants dès la création (modifiable à tout moment).
            </p>
          </div>
          <div className="wq-wizard-header-actions">
            <button
              type="button"
              className="wq-btn wq-btn-subtle"
              onClick={onCreateMinimalBlank}
            >
              <IconPlus size={14} />
              <span>Feuille vierge rapide</span>
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-icon"
              onClick={onClose}
              aria-label="Fermer"
              title="Fermer (Esc)"
            >
              <IconClose size={16} />
            </button>
          </div>
        </header>

        {/* Quick-Start Strip: Publish-Ready Academic Templates */}
        <section className="wq-wizard-templates">
          <div className="wq-wizard-templates-head">
            <strong>
              Bibliothèque de {PUBLISH_TEMPLATES_CATALOG.length} modèles prêts à publier (1 clic)
            </strong>
            <span>Compilent sans avertissement · modifiables ensuite</span>
          </div>
          <div className="wq-wizard-tpl-filters" role="group" aria-label="Filtrer les modèles">
            {(
              [
                { id: "all", label: `Tous (${PUBLISH_TEMPLATES_CATALOG.length})` },
                { id: "journal", label: "Revues & Conférences" },
                { id: "thesis", label: "PFE & Thèses" },
                { id: "general", label: "Général" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`wq-wizard-tpl-filter-btn ${tplCategory === opt.id ? "active" : ""}`}
                aria-pressed={tplCategory === opt.id}
                onClick={() => setTplCategory(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="wq-wizard-templates-grid">
            {PUBLISH_TEMPLATES_CATALOG.filter(
              (tpl) => tplCategory === "all" || tpl.category === tplCategory,
            ).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="wq-wizard-tpl-card"
                onClick={() => {
                  const built = generatePublishTemplate(tpl.id as PublishTemplateId, {
                    title: title.trim() || undefined,
                    author: author.trim() || undefined,
                    institution: institution.trim() || undefined,
                  });
                  onCreateProDocument({
                    texContent: built.texContent,
                    themeConfig: built.themeConfig,
                    themeJson: built.themeJson,
                    themeTex: built.themeTex,
                  });
                }}
              >
                <div className="wq-wizard-tpl-meta-row">
                  <span className="wq-wizard-tpl-badge" dir="ltr">
                    {tpl.badge}
                  </span>
                  {tpl.recommendedEngine === "lualatex" && (
                    <span className="wq-wizard-tpl-engine" dir="ltr">
                      LuaLaTeX
                    </span>
                  )}
                </div>
                <strong className="wq-wizard-tpl-name">{tpl.name}</strong>
                <span className="wq-wizard-tpl-desc">{tpl.description}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 2-Column Body */}
        <div className="wq-wizard-body">
          {/* LEFT: Document Architecture & Structure Blocks */}
          <div className="wq-wizard-col">
            <div className="wq-wizard-section-title">
              <span className="wq-style-card-index" aria-hidden="true">01</span>
              <strong>Classe &amp; Architecture LaTeX</strong>
            </div>

            <div className="wq-wizard-grid-2">
              <div className="wq-wizard-field">
                <label>Classe LaTeX</label>
                <select
                  value={docClass}
                  onChange={(e) => setDocClass(e.target.value as "article" | "report" | "book")}
                >
                  <option value="report">report (Mémoire / PFE / Thèse)</option>
                  <option value="book">book (Livre universitaire)</option>
                  <option value="article">article (Article / Rapport court)</option>
                </select>
              </div>
              <div className="wq-wizard-field">
                <label>Corps de police</label>
                <select
                  value={baseFontSizePt}
                  onChange={(e) => setBaseFontSizePt(Number(e.target.value) as 10 | 11 | 12)}
                >
                  <option value={10}>10 pt (Publication dense)</option>
                  <option value={11}>11 pt (Équilibré)</option>
                  <option value={12}>12 pt (Standard mémoire/thèse)</option>
                </select>
              </div>
              <div className="wq-wizard-field">
                <label>Recto / Recto-verso</label>
                <select
                  value={sidedness}
                  onChange={(e) => setSidedness(e.target.value as "oneside" | "twoside")}
                >
                  <option value="oneside">Recto (oneside)</option>
                  <option value="twoside">Recto-verso reliure (twoside)</option>
                </select>
              </div>
              <div className="wq-wizard-field">
                <label>Colonnes &amp; Papier</label>
                <div className="wq-wizard-inline-pair">
                  <select
                    value={columns}
                    onChange={(e) => setColumns(e.target.value as "onecolumn" | "twocolumn")}
                  >
                    <option value="onecolumn">1 col.</option>
                    <option value="twocolumn">2 col.</option>
                  </select>
                  <select
                    value={paper}
                    onChange={(e) =>
                      setPaper(e.target.value as "a4paper" | "letterpaper" | "b5paper")
                    }
                  >
                    <option value="a4paper">A4</option>
                    <option value="letterpaper">Letter</option>
                    <option value="b5paper">B5</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="wq-wizard-grid-2">
              <div className="wq-wizard-field is-span-2">
                <label>Titre principal</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="wq-wizard-field is-span-2">
                <label>Sous-titre</label>
                <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
              </div>
              <div className="wq-wizard-field">
                <label>Auteur(s)</label>
                <input value={author} onChange={(e) => setAuthor(e.target.value)} />
              </div>
              <div className="wq-wizard-field">
                <label>Institution / Université</label>
                <input
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                />
              </div>
            </div>

            <div className="wq-wizard-section-title is-spaced">
              <span className="wq-style-card-index" aria-hidden="true">02</span>
              <strong>Briques du document à inclure dès le départ</strong>
            </div>
            <div className="wq-wizard-checks-grid">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeVisualCover}
                  onChange={(e) => setIncludeVisualCover(e.target.checked)}
                />
                <span>Page de garde visuelle (grille)</span>
              </label>
              {includeVisualCover && (
                <select
                  className="wq-wizard-compact-select"
                  value={coverTemplate}
                  onChange={(e) => setCoverTemplate(e.target.value as VisualPageTemplateId)}
                >
                  <option value="pfe-dual-logo">Modèle PFE (2 logos)</option>
                  <option value="thesis-classic">Modèle Thèse encadrée</option>
                  <option value="internship-report">Modèle Rapport moderne</option>
                </select>
              )}
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeAbstract}
                  onChange={(e) => setIncludeAbstract(e.target.checked)}
                />
                <span>Résumé / Abstract</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeToc}
                  onChange={(e) => setIncludeToc(e.target.checked)}
                />
                <span>Sommaire (\tableofcontents)</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeLofLot}
                  onChange={(e) => setIncludeLofLot(e.target.checked)}
                />
                <span>Listes Figures &amp; Tableaux</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeSampleStructure}
                  onChange={(e) => setIncludeSampleStructure(e.target.checked)}
                />
                <span>Structure initiale (Chapitres/Sections)</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeSampleComponents}
                  onChange={(e) => setIncludeSampleComponents(e.target.checked)}
                />
                <span>Exemples Tableaux / Citations / Maths</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeAppendices}
                  onChange={(e) => setIncludeAppendices(e.target.checked)}
                />
                <span>Annexes (\appendix)</span>
              </label>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={includeBibliography}
                  onChange={(e) => setIncludeBibliography(e.target.checked)}
                />
                <span>Bibliographie académique</span>
              </label>
            </div>
          </div>

          {/* RIGHT: Complete Visual & Component Identity from Second 0 */}
          <div className="wq-wizard-col">
            <div className="wq-wizard-section-title">
              <span className="wq-style-card-index is-success" aria-hidden="true">03</span>
              <strong>Style Global &amp; Composants (100 % personnalisable)</strong>
            </div>

            <div className="wq-wizard-grid-2">
              <div className="wq-wizard-field">
                <label>Base académique LaTeX</label>
                <select
                  value={baseProfile}
                  onChange={(e) => handleApplyProfileDefaults(e.target.value as ThemeProfileId)}
                >
                  <option value="latex-classic">LaTeX Classique (Latin Modern)</option>
                  <option value="thesis">Thèse / Mémoire</option>
                  <option value="ieee-acm">Publication IEEE / ACM</option>
                  <option value="book-academic">Livre Universitaire</option>
                </select>
              </div>
              {userThemes.length > 0 && (
                <div className="wq-wizard-field">
                  <label>Ou charger un de « Mes Thèmes »</label>
                  <select
                    value={selectedUserThemeId}
                    onChange={(e) => setSelectedUserThemeId(e.target.value)}
                  >
                    <option value="">— Utiliser les réglages ci-dessous —</option>
                    {userThemes.map((ut) => (
                      <option key={ut.id} value={ut.id}>
                        {ut.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="wq-wizard-field">
              <label>Police principale (LaTeX Original en #1)</label>
              <FontPickerDropdown
                value={mainFont}
                installedFonts={installedFonts}
                arabicFonts={arabicFonts}
                compact
                onChange={setMainFont}
              />
            </div>

            <div className="wq-wizard-grid-2">
              <div className="wq-wizard-field">
                <label>Couleur principale (Titres / Cadres)</label>
                <ColorPalettePicker
                  value={primaryColor}
                  fallbackColor="#1E3A5F"
                  compact
                  onChange={(hex) => setPrimaryColor(hex ?? "#1E3A5F")}
                />
              </div>
              <div className="wq-wizard-field">
                <label>Couleur d&apos;accentuation</label>
                <ColorPalettePicker
                  value={accentColor}
                  fallbackColor="#0F766E"
                  compact
                  onChange={(hex) => setAccentColor(hex ?? "#0F766E")}
                />
              </div>
            </div>

            <div className="wq-wizard-grid-2">
              <div className="wq-wizard-field">
                <label>Style des Chapitres (\chapter)</label>
                <select
                  value={chapterVisualStyle}
                  onChange={(e) =>
                    setChapterVisualStyle(e.target.value as AcademicChapterVisualStyle)
                  }
                >
                  <option value="giant-number">Numéro Géant Académique</option>
                  <option value="classic">Classique LaTeX</option>
                  <option value="color-banner">Bandeau Coloré</option>
                  <option value="double-rule">Double Filet Centré</option>
                  <option value="academic-frame">Encadré Académique</option>
                  <option value="left-bar">Barre Latérale</option>
                </select>
              </div>
              <div className="wq-wizard-field">
                <label>Style des Paragraphes</label>
                <select
                  value={paragraphMode}
                  onChange={(e) => setParagraphMode(e.target.value as "indent" | "parskip")}
                >
                  <option value="indent">Alinéa classique LaTeX (1.5 em)</option>
                  <option value="parskip">Espacement moderne sans alinéa</option>
                </select>
              </div>
              <div className="wq-wizard-field">
                <label>Style des Citations (quote)</label>
                <select
                  value={quoteStyle}
                  onChange={(e) => setQuoteStyle(e.target.value as QuoteVisualStyle)}
                >
                  <option value="left-bar">Barre verticale colorée</option>
                  <option value="shaded-box">Encadré teinté doux</option>
                  <option value="classic-indent">Retrait classique</option>
                </select>
              </div>
              <div className="wq-wizard-checks-col">
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={indentFirst}
                    onChange={(e) => setIndentFirst(e.target.checked)}
                  />
                  <span>Alinéa après titre (indentfirst)</span>
                </label>
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={enableProTables}
                    onChange={(e) => setEnableProTables(e.target.checked)}
                  />
                  <span>Tableaux booktabs aérés</span>
                </label>
                <label className="wq-img-checkbox">
                  <input
                    type="checkbox"
                    checked={enableProCode}
                    onChange={(e) => setEnableProCode(e.target.checked)}
                  />
                  <span>Blocs de code listings stylés</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="wq-wizard-footer">
          <span className="wq-wizard-footer-hint">
            <kbd className="wq-kbd">Esc</kbd> pour fermer
          </span>
          <div className="wq-wizard-footer-actions">
            <button
              type="button"
              className="wq-modal-btn"
              onClick={onClose}
            >
              Annuler
            </button>
            <button
              type="button"
              className="wq-modal-btn is-primary"
              onClick={handleBuildAndCreate}
            >
              Créer &amp; Compiler ce Document Pro
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
