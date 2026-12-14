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

  const cardBoxStyle: React.CSSProperties = {
    border: "1px solid rgba(148, 163, 184, 0.25)",
    borderRadius: 7,
    marginBottom: 8,
    overflow: "hidden",
    background: "rgba(15, 23, 42, 0.35)",
  };

  const cardHeadStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "7px 10px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
    background: "rgba(30, 41, 59, 0.55)",
  };

  const cardBodyStyle: React.CSSProperties = {
    padding: "10px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    fontSize: 11.5,
  };

  const resetBtnStyle: React.CSSProperties = {
    fontSize: 10.5,
    padding: "2px 7px",
    borderRadius: 4,
    border: "1px solid #475569",
    background: "transparent",
    color: "#cbd5e1",
    cursor: "pointer",
  };

  const primaryHex = `#${normalizeHexColor(config.palette.primary, "1E3A5F")}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Non-blocking Academic Typography Advisor */}
      {adviceList.length > 0 ? (
        <div
          style={{
            padding: "7px 10px",
            borderRadius: 6,
            background: "rgba(217, 119, 6, 0.12)",
            border: "1px solid rgba(245, 158, 11, 0.35)",
            fontSize: 11,
            lineHeight: 1.4,
            marginBottom: 4,
          }}
        >
          <strong style={{ display: "block", marginBottom: 3, color: "#fbbf24" }}>
            Conseils typographiques LaTeX (non bloquants)
          </strong>
          {adviceList.map((tip) => (
            <div key={tip.id}>• {tip.message}</div>
          ))}
        </div>
      ) : (
        <div
          style={{
            padding: "5px 9px",
            borderRadius: 6,
            background: "rgba(16, 185, 129, 0.1)",
            border: "1px solid rgba(16, 185, 129, 0.3)",
            fontSize: 11,
            color: "#6ee7b7",
            marginBottom: 4,
          }}
        >
          ✓ Équilibre typographique et contrastes conformes aux standards académiques LaTeX.
        </div>
      )}

      {/* 1. TOC / LOF / LOT */}
      <div style={cardBoxStyle}>
        <div style={cardHeadStyle} onClick={() => toggleCard("toc")}>
          <span>1. Sommaire &amp; Listes (TOC / LOF / LOT)</span>
          <span style={{ fontSize: 10.5, color: toc.enabled ? "#34d399" : "#94a3b8" }}>
            {toc.enabled ? "Personnalisé" : "Standard"} {openCard === "toc" ? "▴" : "▾"}
          </span>
        </div>
        {openCard === "toc" && (
          <div style={cardBodyStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label className="wq-img-checkbox">
                <input
                  type="checkbox"
                  checked={toc.enabled}
                  onChange={(e) =>
                    onChangeComponents({ ...comps, toc: { ...toc, enabled: e.target.checked } })
                  }
                />
                Activer la personnalisation du sommaire
              </label>
              <button
                type="button"
                style={resetBtnStyle}
                onClick={() => onChangeComponents({ ...comps, toc: defaultTocComponent() })}
              >
                ↺ Standard LaTeX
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
              Afficher les pointillés jusqu&apos;au numéro de page
            </label>
          </div>
        )}
      </div>

      {/* 2. TABLES (booktabs) */}
      <div style={cardBoxStyle}>
        <div style={cardHeadStyle} onClick={() => toggleCard("tables")}>
          <span>2. Tableaux académiques (`booktabs`)</span>
          <span style={{ fontSize: 10.5, color: tables.enabled ? "#34d399" : "#94a3b8" }}>
            {tables.enabled ? `×${tables.rowStretch}` : "Standard"} {openCard === "tables" ? "▴" : "▾"}
          </span>
        </div>
        {openCard === "tables" && (
          <div style={cardBodyStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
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
                Personnaliser tous les tableaux
              </label>
              <button
                type="button"
                style={resetBtnStyle}
                onClick={() => onChangeComponents({ ...comps, tables: defaultTablesComponent() })}
              >
                ↺ Standard LaTeX
              </button>
            </div>

            {/* Mini table preview */}
            <div
              style={{
                background: "#ffffff",
                color: "#0f172a",
                padding: "6px 8px",
                borderRadius: 5,
                fontSize: 10,
              }}
            >
              <div
                style={{
                  borderTop: `${Math.max(1, tables.topBottomRulePt * 1.4)}px solid ${tables.ruleColor ?? "#0f172a"}`,
                  borderBottom: `${Math.max(1, tables.midRulePt * 1.4)}px solid ${tables.ruleColor ?? "#0f172a"}`,
                  padding: `${Math.round(tables.rowStretch * 2)}px ${tables.colSepPt}px`,
                  fontWeight: 700,
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span>Méthode</span>
                <span>Score</span>
              </div>
              <div
                style={{
                  borderBottom: `${Math.max(1, tables.topBottomRulePt * 1.4)}px solid ${tables.ruleColor ?? "#0f172a"}`,
                  padding: `${Math.round(tables.rowStretch * 2)}px ${tables.colSepPt}px`,
                  display: "flex",
                  justifyContent: "space-between",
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
                <span style={{ fontSize: 11, display: "block", marginBottom: 4 }}>
                  Couleur des filets
                </span>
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
      <div style={cardBoxStyle}>
        <div style={cardHeadStyle} onClick={() => toggleCard("code")}>
          <span>3. Blocs de code (`listings`)</span>
          <span style={{ fontSize: 10.5, color: code.enabled ? "#34d399" : "#94a3b8" }}>
            {code.enabled ? code.frameStyle : "Standard"} {openCard === "code" ? "▴" : "▾"}
          </span>
        </div>
        {openCard === "code" && (
          <div style={cardBodyStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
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
                Personnaliser les blocs de code
              </label>
              <button
                type="button"
                style={resetBtnStyle}
                onClick={() =>
                  onChangeComponents({ ...comps, codeBlocks: defaultCodeBlocksComponent() })
                }
              >
                ↺ Standard LaTeX
              </button>
            </div>

            {/* Live mini code preview */}
            <div
              style={{
                background: code.backgroundColor,
                border:
                  code.frameStyle === "single"
                    ? `1px solid ${code.borderColor}`
                    : "none",
                borderLeft:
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
                padding: "6px 8px",
                borderRadius: 4,
                fontFamily: "ui-monospace, monospace",
                fontSize: 10.5,
                color: "#0f172a",
              }}
            >
              <div>
                {code.showLineNumbers && (
                  <span style={{ color: code.commentColor, marginRight: 8 }}>1</span>
                )}
                <span style={{ color: code.commentColor, fontStyle: "italic" }}>
                  # Algorithme académique
                </span>
              </div>
              <div>
                {code.showLineNumbers && (
                  <span style={{ color: code.commentColor, marginRight: 8 }}>2</span>
                )}
                <span style={{ color: code.keywordColor, fontWeight: 700 }}>def</span>{" "}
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
              Numéros de lignes à gauche
            </label>

            <div className="wq-img-grid">
              <div>
                <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>Fond</span>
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
                <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>Bordure</span>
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
                <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>Mots-clés</span>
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
                <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>Chaînes</span>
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
      <div style={cardBoxStyle}>
        <div style={cardHeadStyle} onClick={() => toggleCard("quotes")}>
          <span>4. Citations, Notes de bas de page &amp; Abstract</span>
          <span style={{ fontSize: 10.5, color: quotes.enabled ? "#34d399" : "#94a3b8" }}>
            {quotes.enabled ? quotes.quoteStyle : "Standard"} {openCard === "quotes" ? "▴" : "▾"}
          </span>
        </div>
        {openCard === "quotes" && (
          <div style={cardBodyStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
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
                Personnaliser citations, notes &amp; résumé
              </label>
              <button
                type="button"
                style={resetBtnStyle}
                onClick={() =>
                  onChangeComponents({
                    ...comps,
                    quotesAndFootnotes: defaultQuotesFootnotesComponent(),
                  })
                }
              >
                ↺ Standard LaTeX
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
                <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>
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
      <div style={cardBoxStyle}>
        <div style={cardHeadStyle} onClick={() => toggleCard("equations")}>
          <span>5. Équations (`amsmath`) &amp; Bibliographie</span>
          <span style={{ fontSize: 10.5, color: eqBib.enabled ? "#34d399" : "#94a3b8" }}>
            {eqBib.enabled ? eqBib.equationNumbering : "Standard"}{" "}
            {openCard === "equations" ? "▴" : "▾"}
          </span>
        </div>
        {openCard === "equations" && (
          <div style={cardBodyStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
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
                Personnaliser équations &amp; bibliographie
              </label>
              <button
                type="button"
                style={resetBtnStyle}
                onClick={() =>
                  onChangeComponents({
                    ...comps,
                    equationsAndBib: defaultEquationsBibComponent(),
                  })
                }
              >
                ↺ Standard LaTeX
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
        <div style={cardBoxStyle}>
          <div style={cardHeadStyle} onClick={() => toggleCard("local")}>
            <span>+ Insérer un composant personnalisé localement</span>
            <span style={{ fontSize: 10.5, color: "#38bdf8" }}>
              Au curseur {openCard === "local" ? "▴" : "▾"}
            </span>
          </div>
          {openCard === "local" && (
            <div style={cardBodyStyle}>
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
                      value={localLang}
                      placeholder="Python, C, SQL..."
                      onChange={(e) => setLocalLang(e.target.value)}
                    />
                  </label>
                )}
              </div>

              <div className="wq-img-grid">
                <div>
                  <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>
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
                    <span style={{ fontSize: 11, display: "block", marginBottom: 3 }}>
                      Fond local
                    </span>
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
                className="wq-btn wq-btn-primary"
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
                + Insérer ce composant au curseur
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
