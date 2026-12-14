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
  type PublishTemplateId,
  type QuoteVisualStyle,
  type ThemeProfileId,
  type VisualPageSpec,
  type VisualPageTemplateId,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "../components/ColorPalettePicker.tsx";
import { FontPickerDropdown } from "../components/FontPickerDropdown.tsx";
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

  useEffect(() => {
    if (!isOpen) return;
    void listUserThemes()
      .then((items) => setUserThemes(items))
      .catch(() => setUserThemes([]));
  }, [isOpen]);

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

  const labelStyle: React.CSSProperties = {
    fontSize: 11,
    color: "var(--text-secondary)",
    display: "block",
    marginBottom: 3,
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "6px 8px",
    borderRadius: 5,
    border: "1px solid var(--border-solid)",
    background: "var(--bg-panel)",
    color: "var(--text-light)",
    fontSize: 12,
    boxSizing: "border-box",
  };

  return (
    <div
      dir={dir}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1250,
        background: "rgba(2, 6, 23, 0.84)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        color: "var(--text-light)",
        fontFamily: "var(--font-ui)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 960,
          maxHeight: "92vh",
          background: "var(--bg-panel)",
          border: "1px solid var(--border-solid)",
          borderRadius: 10,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.6)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "12px 18px",
            borderBottom: "1px solid var(--bg-surface)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <strong style={{ fontSize: 15, color: "var(--text-light)" }}>
              Nouveau Document Académique Pro — Architecture &amp; Style Complet
            </strong>
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
              Configurez la structure LaTeX et tous les composants dès la création (modifiable à tout moment).
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={onCreateMinimalBlank}
              style={{
                padding: "6px 10px",
                borderRadius: 6,
                border: "1px solid var(--border-solid)",
                background: "var(--bg-surface)",
                color: "var(--text-secondary)",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Feuille vierge rapide
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "6px 10px",
                borderRadius: 6,
                border: "1px solid var(--border-solid)",
                background: "transparent",
                color: "var(--text-secondary)",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Fermer
            </button>
          </div>
        </div>

        {/* Quick-Start Strip: 5 Publish-Ready Templates (T3.4) */}
        <div
          style={{
            padding: "12px 18px",
            borderBottom: "1px solid var(--border-subtle)",
            background: "var(--bg-app)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
            }}
          >
            <strong style={{ fontSize: 12.5, color: "var(--text-light)" }}>
              Bibliothèque de 5 modèles prêts à publier (1 clic)
            </strong>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Compilent sans avertissement · modifiables ensuite
            </span>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
              gap: 8,
            }}
          >
            {PUBLISH_TEMPLATES_CATALOG.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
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
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border-solid)",
                  background: "var(--bg-surface)",
                  color: "var(--text-light)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 4, alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, lineHeight: 1.25 }}>
                    {tpl.name}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    color: "#a9c1f2",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {tpl.badge}
                </span>
                <span style={{ fontSize: 10.5, color: "var(--text-secondary)", lineHeight: 1.3 }}>
                  {tpl.description}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 2-Column Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: 18,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 18,
          }}
        >
          {/* LEFT: Document Architecture & Structure Blocks */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <strong style={{ fontSize: 13, color: "var(--accent-primary)" }}>
              1. Classe &amp; Architecture LaTeX
            </strong>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <label style={labelStyle}>Classe LaTeX</label>
                <select
                  style={inputStyle}
                  value={docClass}
                  onChange={(e) => setDocClass(e.target.value as "article" | "report" | "book")}
                >
                  <option value="report">report (Mémoire / PFE / Thèse)</option>
                  <option value="book">book (Livre universitaire)</option>
                  <option value="article">article (Article / Rapport court)</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Corps de police</label>
                <select
                  style={inputStyle}
                  value={baseFontSizePt}
                  onChange={(e) => setBaseFontSizePt(Number(e.target.value) as 10 | 11 | 12)}
                >
                  <option value={10}>10 pt (Publication dense)</option>
                  <option value={11}>11 pt (Équilibré)</option>
                  <option value={12}>12 pt (Standard mémoire/thèse)</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Recto / Recto-verso</label>
                <select
                  style={inputStyle}
                  value={sidedness}
                  onChange={(e) => setSidedness(e.target.value as "oneside" | "twoside")}
                >
                  <option value="oneside">Recto (oneside)</option>
                  <option value="twoside">Recto-verso reliure (twoside)</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Colonnes &amp; Papier</label>
                <div style={{ display: "flex", gap: 4 }}>
                  <select
                    style={inputStyle}
                    value={columns}
                    onChange={(e) => setColumns(e.target.value as "onecolumn" | "twocolumn")}
                  >
                    <option value="onecolumn">1 col.</option>
                    <option value="twocolumn">2 col.</option>
                  </select>
                  <select
                    style={inputStyle}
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

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div style={{ gridColumn: "span 2" }}>
                <label style={labelStyle}>Titre principal</label>
                <input style={inputStyle} value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div style={{ gridColumn: "span 2" }}>
                <label style={labelStyle}>Sous-titre</label>
                <input style={inputStyle} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
              </div>
              <div>
                <label style={labelStyle}>Auteur(s)</label>
                <input style={inputStyle} value={author} onChange={(e) => setAuthor(e.target.value)} />
              </div>
              <div>
                <label style={labelStyle}>Institution / Université</label>
                <input
                  style={inputStyle}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                />
              </div>
            </div>

            <strong style={{ fontSize: 13, color: "var(--accent-primary)", marginTop: 4 }}>
              2. Briques du document à inclure dès le départ
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 12 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeVisualCover}
                  onChange={(e) => setIncludeVisualCover(e.target.checked)}
                />
                Page de garde visuelle (grille)
              </label>
              {includeVisualCover && (
                <select
                  style={{ ...inputStyle, padding: "3px 6px", fontSize: 11.5 }}
                  value={coverTemplate}
                  onChange={(e) => setCoverTemplate(e.target.value as VisualPageTemplateId)}
                >
                  <option value="pfe-dual-logo">Modèle PFE (2 logos)</option>
                  <option value="thesis-classic">Modèle Thèse encadrée</option>
                  <option value="internship-report">Modèle Rapport moderne</option>
                </select>
              )}
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeAbstract}
                  onChange={(e) => setIncludeAbstract(e.target.checked)}
                />
                Résumé / Abstract
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeToc}
                  onChange={(e) => setIncludeToc(e.target.checked)}
                />
                Sommaire (\tableofcontents)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeLofLot}
                  onChange={(e) => setIncludeLofLot(e.target.checked)}
                />
                Listes Figures &amp; Tableaux
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeSampleStructure}
                  onChange={(e) => setIncludeSampleStructure(e.target.checked)}
                />
                Structure initiale (Chapitres/Sections)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeSampleComponents}
                  onChange={(e) => setIncludeSampleComponents(e.target.checked)}
                />
                Exemples Tableaux / Citations / Maths
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeAppendices}
                  onChange={(e) => setIncludeAppendices(e.target.checked)}
                />
                Annexes (\appendix)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={includeBibliography}
                  onChange={(e) => setIncludeBibliography(e.target.checked)}
                />
                Bibliographie académique
              </label>
            </div>
          </div>

          {/* RIGHT: Complete Visual & Component Identity from Second 0 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <strong style={{ fontSize: 13, color: "#34d399" }}>
              3. Style Global &amp; Composants (100 % personnalisable)
            </strong>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <label style={labelStyle}>Base académique LaTeX</label>
                <select
                  style={inputStyle}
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
                <div>
                  <label style={labelStyle}>Ou charger un de « Mes Thèmes »</label>
                  <select
                    style={inputStyle}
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

            <div>
              <label style={labelStyle}>Police principale (LaTeX Original en #1)</label>
              <FontPickerDropdown
                value={mainFont}
                installedFonts={installedFonts}
                arabicFonts={arabicFonts}
                compact
                onChange={setMainFont}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <label style={labelStyle}>Couleur principale (Titres / Cadres)</label>
                <ColorPalettePicker
                  value={primaryColor}
                  fallbackColor="#1E3A5F"
                  compact
                  onChange={(hex) => setPrimaryColor(hex ?? "#1E3A5F")}
                />
              </div>
              <div>
                <label style={labelStyle}>Couleur d&apos;accentuation</label>
                <ColorPalettePicker
                  value={accentColor}
                  fallbackColor="#0F766E"
                  compact
                  onChange={(hex) => setAccentColor(hex ?? "#0F766E")}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <label style={labelStyle}>Style des Chapitres (\chapter)</label>
                <select
                  style={inputStyle}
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
              <div>
                <label style={labelStyle}>Style des Paragraphes</label>
                <select
                  style={inputStyle}
                  value={paragraphMode}
                  onChange={(e) => setParagraphMode(e.target.value as "indent" | "parskip")}
                >
                  <option value="indent">Alinéa classique LaTeX (1.5 em)</option>
                  <option value="parskip">Espacement moderne sans alinéa</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Style des Citations (`quote`)</label>
                <select
                  style={inputStyle}
                  value={quoteStyle}
                  onChange={(e) => setQuoteStyle(e.target.value as QuoteVisualStyle)}
                >
                  <option value="left-bar">Barre verticale colorée</option>
                  <option value="shaded-box">Encadré teinté doux</option>
                  <option value="classic-indent">Retrait classique</option>
                </select>
              </div>
              <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 4, fontSize: 11.5 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={indentFirst}
                    onChange={(e) => setIndentFirst(e.target.checked)}
                  />
                  Alinéa après titre (`indentfirst`)
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={enableProTables}
                    onChange={(e) => setEnableProTables(e.target.checked)}
                  />
                  Tableaux `booktabs` aérés
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={enableProCode}
                    onChange={(e) => setEnableProCode(e.target.checked)}
                  />
                  Blocs de code `listings` stylés
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--bg-surface)",
            display: "flex",
            justifyContent: "flex-end",
            gap: 10,
            background: "var(--bg-app)",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 14px",
              borderRadius: 6,
              border: "1px solid var(--border-solid)",
              background: "var(--bg-surface)",
              color: "var(--text-secondary)",
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleBuildAndCreate}
            style={{
              padding: "8px 18px",
              borderRadius: 6,
              border: "1px solid var(--accent-primary)",
              background: "var(--accent-primary)",
              color: "#ffffff",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Créer &amp; Compiler ce Document Pro
          </button>
        </div>
      </div>
    </div>
  );
};
