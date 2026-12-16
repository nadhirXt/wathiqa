import React, { useMemo, useState } from "react";
import {
  defaultCodeBlocksComponent,
  defaultEquationsBibComponent,
  defaultQuotesFootnotesComponent,
  defaultTablesComponent,
  defaultTocComponent,
  evaluateAcademicTypographyAdvice,
  normalizeHexColor,
  transpileLocalComponentSnippet,
  type AbstractVisualStyle,
  type BibtexAcademicStyle,
  type CodeFontSize,
  type CodeFrameStyle,
  type EquationNumberingMode,
  type LocalComponentKind,
  type QuoteVisualStyle,
  type ThemeDocumentComponentsConfig,
  type WathiqaThemeConfig,
} from "../../packages/transpilers/index.ts";
import { ColorPalettePicker } from "./ColorPalettePicker.tsx";
import { IconCheck, IconPlus, IconRefresh } from "./UiIcons.tsx";

export interface DocumentComponentsSectionProps {
  config: WathiqaThemeConfig;
  onChangeComponents: (next: ThemeDocumentComponentsConfig) => void;
  onInsertLocalComponent?: (latex: string, requiredPackages: string[]) => void;
}

type CardId = "toc" | "tables" | "code" | "quotes" | "equations" | "local";

export const DocumentComponentsSection: React.FC<DocumentComponentsSectionProps> = ({
  config,
  onChangeComponents,
  onInsertLocalComponent,
}) => {
  const comps = config.components ?? {};
  const toc = comps.toc ?? defaultTocComponent();
  const tables = comps.tables ?? defaultTablesComponent();
  const code = comps.codeBlocks ?? defaultCodeBlocksComponent();
  const quotes = comps.quotesAndFootnotes ?? defaultQuotesFootnotesComponent();
  const eqBib = comps.equationsAndBib ?? defaultEquationsBibComponent();

  const [openCard, setOpenCard] = useState<CardId | null>("tables");
  const [localKind, setLocalKind] = useState<LocalComponentKind>("callout");
  const [localTitle, setLocalTitle] = useState<string>("Remarque importante");
  const [localLang, setLocalLang] = useState<string>("Python");
  const [localAccent, setLocalAccent] = useState<string>(
    `#${normalizeHexColor(config.palette.primary, "1E3A5F")}`,
  );
  const [localBg, setLocalBg] = useState<string>("#F8FAFC");

  const adviceList = useMemo(
    () => evaluateAcademicTypographyAdvice(config, comps),
    [config, comps],
  );

  const toggleCard = (id: CardId) => {
    setOpenCard((prev) => (prev === id ? null : id));
  };

  const primaryHex = `#${normalizeHexColor(config.palette.primary, "1E3A5F")}`;

  return (
    <div className="wq-doccomp-root">
      {/* Non-blocking Academic Typography Advisor */}
      {adviceList.length > 0 ? (
        <div className="wq-doccomp-advice is-warn" role="status">
          <strong className="wq-doccomp-advice-title">
            Conseils typographiques LaTeX (non bloquants)
          </strong>
          {adviceList.map((tip) => (
            <div key={tip.id}>• {tip.message}</div>
          ))}
        </div>
      ) : (
        <div className="wq-doccomp-advice is-ok" role="status">
          <IconCheck size={13} />
          <span>
            Équilibre typographique et contrastes conformes aux standards académiques LaTeX.
          </span>
        </div>
      )}

      {/* 1. TOC / LOF / LOT */}
      <div className="wq-doccomp-card">
        <button
          type="button"
          className="wq-doccomp-head"
          aria-expanded={openCard === "toc"}
          onClick={() => toggleCard("toc")}
        >
          <span>1. Sommaire &amp; Listes (TOC / LOF / LOT)</span>
          <span className={`wq-doccomp-status${toc.enabled ? " is-on" : ""}`}>
            {toc.enabled ? "Personnalisé" : "Standard"} {openCard === "toc" ? "▴" : "▾"}
          </span>
        </button>
        {openCard === "toc" && (
          <div className="wq-doccomp-body">
            <div className="wq-doccomp-bar">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={toc.enabled}
                  onChange={(e) =>
                    onChangeComponents({ ...comps, toc: { ...toc, enabled: e.target.checked } })
                  }
                />
                <span>Activer la personnalisation du sommaire</span>
              </label>
              <button
                type="button"
                className="wq-doccomp-reset"
                onClick={() => onChangeComponents({ ...comps, toc: defaultTocComponent() })}
              >
                <IconRefresh size={11} />
                <span>Standard LaTeX</span>
              </button>
            </div>

            <div className="wq-img-grid">
              <label>
                Profondeur sommaire (`tocdepth` : {toc.tocDepth})
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={toc.tocDepth}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      toc: { ...toc, enabled: true, tocDepth: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label>
                Numérotation (`secnumdepth` : {toc.secNumDepth})
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  value={toc.secNumDepth}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      toc: { ...toc, enabled: true, secNumDepth: Number(e.target.value) },
                    })
                  }
                />
              </label>
            </div>

            <label>
              Titre personnalisé (ex. Sommaire, Table des matières, الفهرس)
              <input
                type="text"
                placeholder="Laisser vide = automatique selon langue"
                value={toc.customTocTitle ?? ""}
                onChange={(e) =>
                  onChangeComponents({
                    ...comps,
                    toc: { ...toc, enabled: true, customTocTitle: e.target.value || undefined },
                  })
                }
              />
            </label>

            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={toc.dottedLeaders}
                onChange={(e) =>
                  onChangeComponents({
                    ...comps,
                    toc: { ...toc, enabled: true, dottedLeaders: e.target.checked },
                  })
                }
              />
              <span>Afficher les pointillés jusqu&apos;au numéro de page</span>
            </label>
          </div>
        )}
      </div>

      {/* 2. TABLES (booktabs) */}
      <div className="wq-doccomp-card">
        <button
          type="button"
          className="wq-doccomp-head"
          aria-expanded={openCard === "tables"}
          onClick={() => toggleCard("tables")}
        >
          <span>2. Tableaux académiques (`booktabs`)</span>
          <span className={`wq-doccomp-status${tables.enabled ? " is-on" : ""}`}>
            {tables.enabled ? `×${tables.rowStretch}` : "Standard"} {openCard === "tables" ? "▴" : "▾"}
          </span>
        </button>
        {openCard === "tables" && (
          <div className="wq-doccomp-body">
            <div className="wq-doccomp-bar">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={tables.enabled}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      tables: { ...tables, enabled: e.target.checked },
                    })
                  }
                />
                <span>Personnaliser tous les tableaux</span>
              </label>
              <button
                type="button"
                className="wq-doccomp-reset"
                onClick={() => onChangeComponents({ ...comps, tables: defaultTablesComponent() })}
              >
                <IconRefresh size={11} />
                <span>Standard LaTeX</span>
              </button>
            </div>

            {/* Mini table preview */}
            <div className="wq-doccomp-mini-table">
              <div
                className="wq-doccomp-mini-row is-head"
                style={{
                  borderTop: `${Math.max(1, tables.topBottomRulePt * 1.4)}px solid ${tables.ruleColor ?? "#181a1f"}`,
                  borderBottom: `${Math.max(1, tables.midRulePt * 1.4)}px solid ${tables.ruleColor ?? "#181a1f"}`,
                  padding: `${Math.round(tables.rowStretch * 2)}px ${tables.colSepPt}px`,
                }}
              >
                <span>Méthode</span>
                <span>Score</span>
              </div>
              <div
                className="wq-doccomp-mini-row"
                style={{
                  borderBottom: `${Math.max(1, tables.topBottomRulePt * 1.4)}px solid ${tables.ruleColor ?? "#181a1f"}`,
                  padding: `${Math.round(tables.rowStretch * 2)}px ${tables.colSepPt}px`,
                }}
              >
                <span>Approche LaTeX</span>
                <span>98.4 %</span>
              </div>
            </div>

            <div className="wq-img-grid">
              <label>
                Respiration lignes (`\arraystretch` : {tables.rowStretch})
                <input
                  type="range"
                  min={1}
                  max={2}
                  step={0.05}
                  value={tables.rowStretch}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      tables: { ...tables, enabled: true, rowStretch: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label>
                Marge colonnes (`\tabcolsep` : {tables.colSepPt} pt)
                <input
                  type="range"
                  min={3}
                  max={14}
                  step={0.5}
                  value={tables.colSepPt}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      tables: { ...tables, enabled: true, colSepPt: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label>
                Filets haut/bas ({tables.topBottomRulePt} pt)
                <input
                  type="range"
                  min={0.4}
                  max={2.4}
                  step={0.1}
                  value={tables.topBottomRulePt}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      tables: { ...tables, enabled: true, topBottomRulePt: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <div>
                <span className="wq-theme-field-label">Couleur des filets</span>
                <ColorPalettePicker
                  value={tables.ruleColor}
                  fallbackColor={primaryHex}
                  allowReset
                  resetLabel="Noir LaTeX"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      tables: { ...tables, enabled: true, ruleColor: hex },
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. CODE BLOCKS (listings) */}
      <div className="wq-doccomp-card">
        <button
          type="button"
          className="wq-doccomp-head"
          aria-expanded={openCard === "code"}
          onClick={() => toggleCard("code")}
        >
          <span>3. Blocs de code (`listings`)</span>
          <span className={`wq-doccomp-status${code.enabled ? " is-on" : ""}`}>
            {code.enabled ? code.frameStyle : "Standard"} {openCard === "code" ? "▴" : "▾"}
          </span>
        </button>
        {openCard === "code" && (
          <div className="wq-doccomp-body">
            <div className="wq-doccomp-bar">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={code.enabled}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: { ...code, enabled: e.target.checked },
                    })
                  }
                />
                <span>Personnaliser les blocs de code</span>
              </label>
              <button
                type="button"
                className="wq-doccomp-reset"
                onClick={() =>
                  onChangeComponents({ ...comps, codeBlocks: defaultCodeBlocksComponent() })
                }
              >
                <IconRefresh size={11} />
                <span>Standard LaTeX</span>
              </button>
            </div>

            {/* Live mini code preview */}
            <div
              className="wq-doccomp-mini-code"
              style={{
                background: code.backgroundColor,
                border:
                  code.frameStyle === "single"
                    ? `1px solid ${code.borderColor}`
                    : "none",
                borderInlineStart:
                  code.frameStyle === "leftline"
                    ? `3px solid ${code.borderColor}`
                    : code.frameStyle === "single"
                      ? `1px solid ${code.borderColor}`
                      : "none",
                borderTop:
                  code.frameStyle === "top-bottom"
                    ? `1px solid ${code.borderColor}`
                    : undefined,
                borderBottom:
                  code.frameStyle === "top-bottom"
                    ? `1px solid ${code.borderColor}`
                    : undefined,
              }}
            >
              <div>
                {code.showLineNumbers && (
                  <span className="wq-doccomp-code-ln" style={{ color: code.commentColor }}>
                    1
                  </span>
                )}
                <span className="wq-doccomp-code-comment" style={{ color: code.commentColor }}>
                  # Algorithme académique
                </span>
              </div>
              <div>
                {code.showLineNumbers && (
                  <span className="wq-doccomp-code-ln" style={{ color: code.commentColor }}>
                    2
                  </span>
                )}
                <span className="wq-doccomp-code-kw" style={{ color: code.keywordColor }}>
                  def
                </span>{" "}
                solve(x=<span style={{ color: code.stringColor }}>&quot;ok&quot;</span>):
              </div>
            </div>

            <div className="wq-img-grid">
              <label>
                Cadre
                <select
                  value={code.frameStyle}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: {
                        ...code,
                        enabled: true,
                        frameStyle: e.target.value as CodeFrameStyle,
                      },
                    })
                  }
                >
                  <option value="single">Encadré complet</option>
                  <option value="leftline">Barre à gauche</option>
                  <option value="top-bottom">Filets haut &amp; bas</option>
                  <option value="none">Sans bordure</option>
                </select>
              </label>
              <label>
                Taille police code
                <select
                  value={code.fontSize}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: {
                        ...code,
                        enabled: true,
                        fontSize: e.target.value as CodeFontSize,
                      },
                    })
                  }
                >
                  <option value="scriptsize">Très compact (scriptsize)</option>
                  <option value="footnotesize">Académique (footnotesize)</option>
                  <option value="small">Confort (small)</option>
                </select>
              </label>
            </div>

            <label className="wq-img-checkbox">
              <input
                type="checkbox"
                checked={code.showLineNumbers}
                onChange={(e) =>
                  onChangeComponents({
                    ...comps,
                    codeBlocks: { ...code, enabled: true, showLineNumbers: e.target.checked },
                  })
                }
              />
              <span>Numéros de lignes à gauche</span>
            </label>

            <div className="wq-img-grid">
              <div>
                <span className="wq-theme-field-label">Fond</span>
                <ColorPalettePicker
                  value={code.backgroundColor}
                  fallbackColor="#F8FAFC"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: { ...code, enabled: true, backgroundColor: hex ?? "#F8FAFC" },
                    })
                  }
                />
              </div>
              <div>
                <span className="wq-theme-field-label">Bordure</span>
                <ColorPalettePicker
                  value={code.borderColor}
                  fallbackColor="#CBD5E1"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: { ...code, enabled: true, borderColor: hex ?? "#CBD5E1" },
                    })
                  }
                />
              </div>
              <div>
                <span className="wq-theme-field-label">Mots-clés</span>
                <ColorPalettePicker
                  value={code.keywordColor}
                  fallbackColor="#1E3A5F"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: { ...code, enabled: true, keywordColor: hex ?? "#1E3A5F" },
                    })
                  }
                />
              </div>
              <div>
                <span className="wq-theme-field-label">Chaînes</span>
                <ColorPalettePicker
                  value={code.stringColor}
                  fallbackColor="#0F766E"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      codeBlocks: { ...code, enabled: true, stringColor: hex ?? "#0F766E" },
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. QUOTES, FOOTNOTES & ABSTRACT */}
      <div className="wq-doccomp-card">
        <button
          type="button"
          className="wq-doccomp-head"
          aria-expanded={openCard === "quotes"}
          onClick={() => toggleCard("quotes")}
        >
          <span>4. Citations, Notes de bas de page &amp; Abstract</span>
          <span className={`wq-doccomp-status${quotes.enabled ? " is-on" : ""}`}>
            {quotes.enabled ? quotes.quoteStyle : "Standard"} {openCard === "quotes" ? "▴" : "▾"}
          </span>
        </button>
        {openCard === "quotes" && (
          <div className="wq-doccomp-body">
            <div className="wq-doccomp-bar">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={quotes.enabled}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      quotesAndFootnotes: { ...quotes, enabled: e.target.checked },
                    })
                  }
                />
                <span>Personnaliser citations, notes &amp; résumé</span>
              </label>
              <button
                type="button"
                className="wq-doccomp-reset"
                onClick={() =>
                  onChangeComponents({
                    ...comps,
                    quotesAndFootnotes: defaultQuotesFootnotesComponent(),
                  })
                }
              >
                <IconRefresh size={11} />
                <span>Standard LaTeX</span>
              </button>
            </div>

            <div className="wq-img-grid">
              <label>
                Style des citations (`quote`)
                <select
                  value={quotes.quoteStyle}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      quotesAndFootnotes: {
                        ...quotes,
                        enabled: true,
                        quoteStyle: e.target.value as QuoteVisualStyle,
                      },
                    })
                  }
                >
                  <option value="left-bar">Barre verticale académique</option>
                  <option value="shaded-box">Encadré teinté doux</option>
                  <option value="classic-indent">Retrait LaTeX classique</option>
                </select>
              </label>
              <label>
                Style du Résumé (`abstract`)
                <select
                  value={quotes.abstractStyle}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      quotesAndFootnotes: {
                        ...quotes,
                        enabled: true,
                        abstractStyle: e.target.value as AbstractVisualStyle,
                      },
                    })
                  }
                >
                  <option value="classic">Classique centré</option>
                  <option value="framed">Encadré avec bandeau titre</option>
                  <option value="centered-rules">Entre deux filets horizontaux</option>
                </select>
              </label>
            </div>

            <div className="wq-img-grid">
              <div>
                <span className="wq-theme-field-label">
                  Couleur d&apos;accent citations / abstract
                </span>
                <ColorPalettePicker
                  value={quotes.quoteAccentColor}
                  fallbackColor={primaryHex}
                  allowReset
                  resetLabel="Primaire"
                  compact
                  onChange={(hex) =>
                    onChangeComponents({
                      ...comps,
                      quotesAndFootnotes: { ...quotes, enabled: true, quoteAccentColor: hex },
                    })
                  }
                />
              </div>
              <label>
                Largeur filet notes ({Math.round(quotes.footnoteRuleWidthFraction * 100)}%)
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={quotes.footnoteRuleWidthFraction}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      quotesAndFootnotes: {
                        ...quotes,
                        enabled: true,
                        footnoteRuleWidthFraction: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 5. EQUATIONS & BIBLIOGRAPHY */}
      <div className="wq-doccomp-card">
        <button
          type="button"
          className="wq-doccomp-head"
          aria-expanded={openCard === "equations"}
          onClick={() => toggleCard("equations")}
        >
          <span>5. Équations (`amsmath`) &amp; Bibliographie</span>
          <span className={`wq-doccomp-status${eqBib.enabled ? " is-on" : ""}`}>
            {eqBib.enabled ? eqBib.equationNumbering : "Standard"}{" "}
            {openCard === "equations" ? "▴" : "▾"}
          </span>
        </button>
        {openCard === "equations" && (
          <div className="wq-doccomp-body">
            <div className="wq-doccomp-bar">
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={eqBib.enabled}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      equationsAndBib: { ...eqBib, enabled: e.target.checked },
                    })
                  }
                />
                <span>Personnaliser équations &amp; bibliographie</span>
              </label>
              <button
                type="button"
                className="wq-doccomp-reset"
                onClick={() =>
                  onChangeComponents({
                    ...comps,
                    equationsAndBib: defaultEquationsBibComponent(),
                  })
                }
              >
                <IconRefresh size={11} />
                <span>Standard LaTeX</span>
              </button>
            </div>

            <div className="wq-img-grid">
              <label>
                Numérotation des équations
                <select
                  value={eqBib.equationNumbering}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      equationsAndBib: {
                        ...eqBib,
                        enabled: true,
                        equationNumbering: e.target.value as EquationNumberingMode,
                      },
                    })
                  }
                >
                  <option value="continuous">Continue (1), (2), (3)…</option>
                  <option value="by-section">Par section (1.1), (1.2)…</option>
                  <option value="by-chapter">Par chapitre (1.1), (2.1)…</option>
                </select>
              </label>
              <label>
                Style BibTeX
                <select
                  value={eqBib.bibStyle}
                  onChange={(e) =>
                    onChangeComponents({
                      ...comps,
                      equationsAndBib: {
                        ...eqBib,
                        enabled: true,
                        bibStyle: e.target.value as BibtexAcademicStyle,
                      },
                    })
                  }
                >
                  <option value="plain">Classique trié (plain)</option>
                  <option value="unsrt">Ordre de citation IEEE (unsrt)</option>
                  <option value="alpha">Clés auteur-année [Knu84] (alpha)</option>
                  <option value="abbrv">Compact abrégé (abbrv)</option>
                </select>
              </label>
            </div>

            <label>
              Espacement vertical autour des équations ({eqBib.displayMathSkipPt} pt)
              <input
                type="range"
                min={4}
                max={22}
                step={1}
                value={eqBib.displayMathSkipPt}
                onChange={(e) =>
                  onChangeComponents({
                    ...comps,
                    equationsAndBib: {
                      ...eqBib,
                      enabled: true,
                      displayMathSkipPt: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
          </div>
        )}
      </div>

      {/* 6. LOCAL COMPONENT OVERRIDE GENERATOR (Double-level: Global + Local!) */}
      {onInsertLocalComponent && (
        <div className="wq-doccomp-card">
          <button
            type="button"
            className="wq-doccomp-head"
            aria-expanded={openCard === "local"}
            onClick={() => toggleCard("local")}
          >
            <span>Insérer un composant personnalisé localement</span>
            <span className="wq-doccomp-status is-accent">
              Au curseur {openCard === "local" ? "▴" : "▾"}
            </span>
          </button>
          {openCard === "local" && (
            <div className="wq-doccomp-body">
              <div className="wq-img-grid">
                <label>
                  Type de composant
                  <select
                    value={localKind}
                    onChange={(e) => setLocalKind(e.target.value as LocalComponentKind)}
                  >
                    <option value="callout">Encadré académique</option>
                    <option value="code">Bloc de code (listings)</option>
                    <option value="quote">Citation mise en valeur</option>
                    <option value="boxed-equation">Équation clé encadrée</option>
                    <option value="abstract">Bloc Résumé / Abstract</option>
                  </select>
                </label>

                {(localKind === "callout" || localKind === "abstract") && (
                  <label>
                    Titre du bloc
                    <input
                      type="text"
                      value={localTitle}
                      onChange={(e) => setLocalTitle(e.target.value)}
                    />
                  </label>
                )}

                {localKind === "code" && (
                  <label>
                    Langage
                    <input
                      type="text"
                      dir="ltr"
                      value={localLang}
                      placeholder="Python, C, SQL..."
                      onChange={(e) => setLocalLang(e.target.value)}
                    />
                  </label>
                )}
              </div>

              <div className="wq-img-grid">
                <div>
                  <span className="wq-theme-field-label">
                    Couleur locale (bordure/accent)
                  </span>
                  <ColorPalettePicker
                    value={localAccent}
                    fallbackColor={primaryHex}
                    compact
                    onChange={(hex) => setLocalAccent(hex ?? primaryHex)}
                  />
                </div>
                {localKind !== "quote" && (
                  <div>
                    <span className="wq-theme-field-label">Fond local</span>
                    <ColorPalettePicker
                      value={localBg}
                      fallbackColor="#F8FAFC"
                      compact
                      onChange={(hex) => setLocalBg(hex ?? "#F8FAFC")}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                className="wq-modal-btn is-primary"
                onClick={() => {
                  const res = transpileLocalComponentSnippet({
                    kind: localKind,
                    title: localTitle,
                    language: localLang,
                    accentColor: localAccent,
                    backgroundColor: localBg,
                  });
                  onInsertLocalComponent(res.latex, res.requiredPackages);
                }}
              >
                <IconPlus size={13} />
                <span>Insérer ce composant au curseur</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
