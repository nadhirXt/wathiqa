export type UiLang = "fr" | "en" | "ar";
export type UiDir = "ltr" | "rtl";

const STORAGE_KEY = "wathiqa.uiLang";

export function getUiDirection(lang: UiLang): UiDir {
  return lang === "ar" ? "rtl" : "ltr";
}

export function loadSavedUiLang(): UiLang {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return "fr";
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "fr" || raw === "en" || raw === "ar") {
      return raw;
    }
  } catch {
    // Stockage local indisponible
  }
  return "fr";
}

export function saveUiLang(lang: UiLang): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, lang);
    }
  } catch {
    // Stockage local indisponible
  }
}

export function formatUiMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export interface UiMessages {
  brandName: string;
  readonlyCorpusBadge: string;
  wathiqaActiveBadge: string;
  modeCode: string;
  modeVisual: string;
  modeGroupTitle: string;
  btnImage: string;
  btnTable: string;
  btnTheme: string;
  liveOn: string;
  liveOff: string;
  engineAuto: string;
  btnCompileAll: string;
  btnSyncPdf: string;
  btnStop: string;
  btnSearch: string;
  btnNew: string;
  btnSave: string;
  btnSaveAs: string;
  dropBanner: string;
  close: string;
  cancel: string;
  validate: string;
  saveAsLabel: string;
  sidebarTitle: string;
  sidebarTabFiles: string;
  sidebarTabTheme: string;
  parentDir: string;
  browserFallbackDir: string;
  dirTag: string;
  imgTag: string;
  readyStatus: string;
  statusVisualCode: string;
  statusVisualActive: string;
  linesUnit: string;
  utf8Bom: string;
  noPdf: string;
  pageOf: string;
  recompiling: string;
  texError: string;
  fullDocument: string;
  fitWidth: string;
  diagnosticsBtn: string;
  logBtn: string;
  figuresLabel: string;
  compilingHeading: string;
  previewHeading: string;
  compilingBody: string;
  previewEmptyBody: string;
  pdfReadErrorPrefix: string;
  debuggerTitle: string;
  noErrorsDetected: string;
  errorSingular: string;
  errorPlural: string;
  warningSingular: string;
  warningPlural: string;
  translatedErrorsBtn: string;
  noLogOutput: string;
  cleanBuildHint: string;
  lineBadge: string;
  jumpLineTitle: string;
  copiedExcl: string;
  fixPrefix: string;
  imageModalTitle: string;
  imageTabSingle: string;
  imageTabSideBySide: string;
  imageCopyOpt: string;
  imageInsertBtn: string;
  themeModalTitle: string;
  themePrintBwBadge: string;
  themePresetsTitle: string;
  themePrintBwToggle: string;
  themeApplyBtn: string;
  themeRegenerateBtn: string;
  themePreviewVisualTab: string;
  themePreviewCodeTab: string;
  themeConflictTitle: string;
  themeConflictBody: string;
  themeKeepManual: string;
  themeRevertVisual: string;
  themeLockedNotice: string;
  themeOpenRawBtn: string;
  themeUnlockBtn: string;
  themeDraftNotice: string;
  themeCorpusPreviewNotice: string;
  themeApplyPreviewBtn: string;
  themeLiveBadge: string;
  themeResetVisualBtn: string;
  tableModalTitle: string;
  tablePasteTitle: string;
  tableImportTextBtn: string;
  tableAddRow: string;
  tableDelRow: string;
  tableAddCol: string;
  tableDelCol: string;
  tableMerge: string;
  tableUnmerge: string;
  tableHeadersLabel: string;
  tableStyleLabel: string;
  tableInsertBtn: string;
  texEnvBtnTitle: string;
  texEnvModalTitle: string;
  texEnvDistroLabel: string;
  texEnvToolsTitle: string;
  texEnvNativeFallbackNotice: string;
  texEnvCustomBinLabel: string;
  texEnvCustomBinPlaceholder: string;
  texEnvApplyRescanBtn: string;
  texEnvAutoDetectBtn: string;
  texEnvShellEscapeTitle: string;
  texEnvShellEscapeToggle: string;
  texEnvShellEscapeWarn: string;
  texEnvShellEscapeCorpusLocked: string;
  texEnvPackagesTitle: string;
  texEnvPackagesSearchPlaceholder: string;
  texEnvReindexBtn: string;
  texEnvInstallInputPlaceholder: string;
  texEnvInstallBtn: string;
  texEnvInstallingBtn: string;
  diagInstallNowBtn: string;
  diagInstallingNowBtn: string;
  viewWordFull: string;
  viewVisualPdf: string;
  viewCodePdf: string;
  sidebarTabOutline: string;
  outlineTitle: string;
  outlineSearchPlaceholder: string;
  outlineEmpty: string;
  outlineFigures: string;
  outlineTables: string;
  outlineFigurePrefix: string;
  outlineTablePrefix: string;
  preambleBannerTitle: string;
  preambleEditInCodeBtn: string;
  ribbonUndo: string;
  ribbonRedo: string;
  ribbonStyleParagraph: string;
  ribbonStyleH1: string;
  ribbonStyleH2: string;
  ribbonStyleH3: string;
  ribbonStyleH4: string;
  ribbonBold: string;
  ribbonItalic: string;
  ribbonUnderline: string;
  ribbonCode: string;
  ribbonStrike: string;
  ribbonAlignLeft: string;
  ribbonAlignCenter: string;
  ribbonAlignRight: string;
  ribbonAlignJustify: string;
  ribbonDirLtr: string;
  ribbonDirRtl: string;
  ribbonBulletList: string;
  ribbonOrderedList: string;
  ribbonQuote: string;
  ribbonInsertTable: string;
  ribbonInsertImage: string;
  ribbonInsertInlineMath: string;
  ribbonInsertDisplayMath: string;
  ribbonSlashMenu: string;
  ribbonBackslashMenu: string;
  ribbonTableAddRow: string;
  ribbonTableDelRow: string;
  ribbonTableAddCol: string;
  ribbonTableDelCol: string;
  ribbonTableDelete: string;
  ribbonTableAdvanced: string;
  viewPdfFull: string;
  ribbonTabHome: string;
  ribbonTabInsert: string;
  ribbonTabLayout: string;
  ribbonTabReferences: string;
  ribbonStylePart: string;
  ribbonStyleChapter: string;
  ribbonHeadingStarred: string;
  ribbonDocFontLabel: string;
  ribbonInlineFamilyLabel: string;
  ribbonInlineSizeLabel: string;
  ribbonSizeNormal: string;
  ribbonSuperscript: string;
  ribbonSubscript: string;
  ribbonTextColor: string;
  ribbonHighlightColor: string;
  ribbonInsertTitlePage: string;
  ribbonInsertToc: string;
  ribbonInsertLof: string;
  ribbonInsertLot: string;
  ribbonInsertPageBreak: string;
  ribbonInsertCallout: string;
  ribbonInsertTheorem: string;
  ribbonInsertArabic: string;
  ribbonInsertCode: string;
  ribbonInsertRaw: string;
  ribbonLayoutClassLabel: string;
  ribbonLayoutFontSizeLabel: string;
  ribbonLayoutPaperLabel: string;
  ribbonLayoutColumnsLabel: string;
  ribbonLayoutMarginsLabel: string;
  ribbonLayoutSpacingLabel: string;
  ribbonOpenThemeBtn: string;
  ribbonChapterConvertWarn: string;
  ribbonChapterConvertBtn: string;
  ribbonInsertFootnote: string;
  ribbonInsertRef: string;
  ribbonInsertCite: string;
  ribbonInsertBibliography: string;
  ribbonInsertAppendix: string;
  ribbonArabicFontLabel: string;
  ribbonDirAuto: string;
  ribbonLayoutLangLabel: string;
  ribbonLangAuto: string;
  ribbonLayoutDigitsLabel: string;
  ribbonDigitsWestern: string;
  ribbonDigitsEastern: string;
}

export const UI_TRANSLATIONS: Record<UiLang, UiMessages> = {
  fr: {
    brandName: "Wathiqa",
    readonlyCorpusBadge: "LECTURE SEULE (corpus/)",
    wathiqaActiveBadge: ".wathiqa actif",
    modeCode: "Code",
    modeVisual: "Visuel",
    modeGroupTitle: "Basculer entre Mode Code et Mode Visuel (Ctrl+Maj+M)",
    btnImage: "+ Image",
    btnTable: "+ Tableau",
    btnTheme: "Thème",
    liveOn: "Direct : ON",
    liveOff: "Direct : OFF",
    engineAuto: "Auto ({engine})",
    btnCompileAll: "Compiler tout",
    btnSyncPdf: "Sync PDF (F7)",
    btnStop: "Arrêter",
    btnSearch: "Rechercher",
    btnNew: "Nouveau",
    btnSave: "Enregistrer",
    btnSaveAs: "Enregistrer sous…",
    dropBanner:
      "Déposez 1 image (figure simple), 2 images (côte à côte subcaption) ou un fichier .tex",
    close: "Fermer",
    cancel: "Annuler",
    validate: "Valider",
    saveAsLabel: "Chemin de destination :",
    sidebarTitle: "Projet & Images",
    sidebarTabFiles: "Fichiers",
    sidebarTabTheme: "Thème",
    parentDir: "↑ Parent",
    browserFallbackDir: "Mode navigateur hors Tauri",
    dirTag: "[Dossier]",
    imgTag: "[Img]",
    readyStatus: "Prêt.",
    statusVisualCode: "Mode Code",
    statusVisualActive: "Mode Visuel",
    linesUnit: "lignes",
    utf8Bom: "UTF-8 avec BOM",
    noPdf: "Aucun PDF",
    pageOf: "Page {current} / {total}",
    recompiling: "Recompilation…",
    texError: "Erreur TeX",
    fullDocument: "Document entier",
    fitWidth: "Largeur",
    diagnosticsBtn: "Diagnostics ({count})",
    logBtn: "Journal",
    figuresLabel: "Figures :",
    compilingHeading: "Compilation en cours…",
    previewHeading: "Aperçu PDF",
    compilingBody: "Génération du document par TeX Live…",
    previewEmptyBody:
      "Appuyez sur Compiler tout (Ctrl+Entrée) ou tapez pour afficher votre PDF.",
    pdfReadErrorPrefix: "Erreur de lecture PDF : ",
    debuggerTitle: "Débogueur",
    noErrorsDetected: "Aucune erreur détectée",
    errorSingular: "erreur",
    errorPlural: "erreurs",
    warningSingular: "avertissement",
    warningPlural: "avertissements",
    translatedErrorsBtn: "Erreurs traduites",
    noLogOutput: "Aucune sortie.",
    cleanBuildHint:
      "Compilation propre. Cliquez sur « Log » pour inspecter la sortie brute.",
    lineBadge: "Ligne {line}",
    jumpLineTitle: "Aller à cette ligne dans l'éditeur",
    copiedExcl: "Copié !",
    fixPrefix: "Corriger : ",
    imageModalTitle: "Outil Images",
    imageTabSingle: "1 Image (figure)",
    imageTabSideBySide: "2 Images côte à côte (subcaption)",
    imageCopyOpt: "Copier automatiquement dans images/ du projet",
    imageInsertBtn: "Insérer la figure",
    themeModalTitle: "Studio de Thèmes",
    themePrintBwBadge: "Impression N&B",
    themePresetsTitle: "Profils en 1 clic",
    themePrintBwToggle: "Mode Impression N&B",
    themeApplyBtn: "Appliquer le thème",
    themeRegenerateBtn: "Régénérer et appliquer",
    themePreviewVisualTab: "Aperçu visuel",
    themePreviewCodeTab: "Code wathiqa-theme.tex",
    themeConflictTitle: "Modification manuelle détectée dans wathiqa-theme.tex",
    themeConflictBody:
      "L'empreinte wathiqa-hash ne correspond plus à la version générée par le Studio. Wathiqa n'écrasera jamais vos modifications sans votre accord.",
    themeKeepManual: "Garder ma version",
    themeRevertVisual: "Revenir à la version visuelle",
    themeLockedNotice:
      "Mode code brut actif : wathiqa-theme.tex reste protégé et ne sera pas modifié par le Studio.",
    themeOpenRawBtn: "Ouvrir wathiqa-theme.tex dans l'éditeur",
    themeUnlockBtn: "Déverrouiller et régénérer",
    themeDraftNotice:
      "Brouillon non enregistré : le thème s'applique en direct dans l'éditeur et le PDF temporaire, puis sera enregistré automatiquement lors de « Enregistrer sous… ».",
    themeCorpusPreviewNotice:
      "Document protégé corpus/ : aperçu isolé dans /tmp sans aucune modification du dossier corpus/.",
    themeApplyPreviewBtn: "Appliquer en aperçu live",
    themeLiveBadge: "Live",
    themeResetVisualBtn: "Réinitialiser",
    tableModalTitle: "Éditeur visuel de Tableaux",
    tablePasteTitle:
      "Collage rapide depuis Excel / LibreOffice Calc / Word / CSV (Ctrl+V)",
    tableImportTextBtn: "Importer le texte",
    tableAddRow: "+ Ligne",
    tableDelRow: "- Ligne",
    tableAddCol: "+ Colonne",
    tableDelCol: "- Colonne",
    tableMerge: "Fusionner",
    tableUnmerge: "Scinder",
    tableHeadersLabel: "En-têtes :",
    tableStyleLabel: "Style :",
    tableInsertBtn: "Insérer le tableau",
    texEnvBtnTitle: "Distribution TeX Live / MiKTeX, paquets & -shell-escape",
    texEnvModalTitle: "Environnement TeX Live & MiKTeX",
    texEnvDistroLabel: "Distribution active :",
    texEnvToolsTitle: "Outils détectés",
    texEnvNativeFallbackNotice:
      "Mode multi-passes natif actif (repli automatique sans latexmk/Perl : gère MiKTeX, biber, bibtex et makeindex).",
    texEnvCustomBinLabel: "Dossier binaire personnalisé (optionnel)",
    texEnvCustomBinPlaceholder: "Ex. /usr/local/texlive/2025/bin/x86_64-linux ou C:\\Program Files\\MiKTeX\\miktex\\bin\\x64",
    texEnvApplyRescanBtn: "Appliquer & rescanner",
    texEnvAutoDetectBtn: "Auto",
    texEnvShellEscapeTitle: "Sécurité compilation externe (-shell-escape)",
    texEnvShellEscapeToggle: "Autoriser -shell-escape pour ce projet (minted, svg, gnuplot, tikz externalize)",
    texEnvShellEscapeWarn:
      "N'activez cette option que pour des projets de confiance : elle autorise TeX à exécuter des commandes système.",
    texEnvShellEscapeCorpusLocked:
      "Désactivé sur le dossier protégé corpus/ pour préserver le bac à sable en lecture seule.",
    texEnvPackagesTitle: "Paquets locaux (.sty / .cls)",
    texEnvPackagesSearchPlaceholder: "Rechercher un paquet ou une classe (ex. booktabs, minted, beamer)…",
    texEnvReindexBtn: "Réindexer",
    texEnvInstallInputPlaceholder: "Nom du paquet manquant (ex. minted)…",
    texEnvInstallBtn: "Installer",
    texEnvInstallingBtn: "Installation…",
    diagInstallNowBtn: "Installer (1 clic)",
    diagInstallingNowBtn: "Installation…",
    viewWordFull: "Visuel Word",
    viewVisualPdf: "Visuel + PDF",
    viewCodePdf: "Code + PDF",
    sidebarTabOutline: "Plan",
    outlineTitle: "Plan LaTeX",
    outlineSearchPlaceholder: "Filtrer titres, figures…",
    outlineEmpty: "Ajoutez \\section{...} pour construire le plan.",
    outlineFigures: "Figures",
    outlineTables: "Tableaux",
    outlineFigurePrefix: "Fig.",
    outlineTablePrefix: "Tab.",
    preambleBannerTitle: "Préambule LaTeX (classe, paquets, macros)",
    preambleEditInCodeBtn: "Éditer en Code",
    ribbonUndo: "Annuler",
    ribbonRedo: "Rétablir",
    ribbonStyleParagraph: "Paragraphe",
    ribbonStyleH1: "Titre 1 (Section)",
    ribbonStyleH2: "Titre 2 (Sous-section)",
    ribbonStyleH3: "Titre 3",
    ribbonStyleH4: "Paragraphe titré",
    ribbonBold: "Gras",
    ribbonItalic: "Italique",
    ribbonUnderline: "Souligné",
    ribbonCode: "Code monospace",
    ribbonStrike: "Barré",
    ribbonAlignLeft: "Aligner à gauche",
    ribbonAlignCenter: "Centrer",
    ribbonAlignRight: "Aligner à droite",
    ribbonAlignJustify: "Justifier",
    ribbonDirLtr: "Sens gauche à droite (LTR)",
    ribbonDirRtl: "Sens droite à gauche (RTL / Arabe)",
    ribbonBulletList: "Liste à puces",
    ribbonOrderedList: "Liste numérotée",
    ribbonQuote: "Citation",
    ribbonInsertTable: "+ Tableau",
    ribbonInsertImage: "+ Image",
    ribbonInsertInlineMath: "Formule en ligne $...$",
    ribbonInsertDisplayMath: "Équation centrée",
    ribbonSlashMenu: "Menu blocs /",
    ribbonBackslashMenu: "Commandes LaTeX \\",
    ribbonTableAddRow: "+ Ligne",
    ribbonTableDelRow: "- Ligne",
    ribbonTableAddCol: "+ Colonne",
    ribbonTableDelCol: "- Colonne",
    ribbonTableDelete: "Suppr. tableau",
    ribbonTableAdvanced: "Éditeur avancé",
    viewPdfFull: "Aperçu PDF",
    ribbonTabHome: "Accueil",
    ribbonTabInsert: "Insertion",
    ribbonTabLayout: "Mise en page",
    ribbonTabReferences: "Références",
    ribbonStylePart: "Partie (\\part)",
    ribbonStyleChapter: "Chapitre (\\chapter)",
    ribbonHeadingStarred: "Basculer titre numéroté / sans numéro (*)",
    ribbonDocFontLabel: "Police globale du document LaTeX",
    ribbonInlineFamilyLabel: "Famille locale sur la sélection",
    ribbonInlineSizeLabel: "Taille LaTeX sur la sélection",
    ribbonSizeNormal: "Taille auto",
    ribbonSuperscript: "Exposant (\\textsuperscript)",
    ribbonSubscript: "Indice (\\textsubscript)",
    ribbonTextColor: "Couleur du texte (\\textcolor)",
    ribbonHighlightColor: "Surlignage (\\colorbox)",
    ribbonInsertTitlePage: "Page de titre",
    ribbonInsertToc: "Table des matières",
    ribbonInsertLof: "Liste des figures",
    ribbonInsertLot: "Liste des tableaux",
    ribbonInsertPageBreak: "Saut de page",
    ribbonInsertCallout: "Encadré",
    ribbonInsertTheorem: "Théorème",
    ribbonInsertArabic: "Bloc Arabe",
    ribbonInsertCode: "Code source",
    ribbonInsertRaw: "LaTeX libre",
    ribbonLayoutClassLabel: "Type :",
    ribbonLayoutFontSizeLabel: "Corps :",
    ribbonLayoutPaperLabel: "Papier :",
    ribbonLayoutColumnsLabel: "Colonnes :",
    ribbonLayoutMarginsLabel: "Marges :",
    ribbonLayoutSpacingLabel: "Interligne :",
    ribbonOpenThemeBtn: "Thème & En-têtes →",
    ribbonChapterConvertWarn:
      "Ce document contient {count} \\chapter (inexistant dans « article »). Convertir les chapitres en sections ?",
    ribbonChapterConvertBtn: "Convertir & passer en article",
    ribbonInsertFootnote: "+ Note de bas de page",
    ribbonInsertRef: "+ Renvoi (\\ref)",
    ribbonInsertCite: "+ Citation (\\cite)",
    ribbonInsertBibliography: "+ Bibliographie",
    ribbonInsertAppendix: "+ Annexes",
    ribbonArabicFontLabel: "Arabe :",
    ribbonDirAuto: "Auto",
    ribbonLayoutLangLabel: "Langue :",
    ribbonLangAuto: "Auto (détectée)",
    ribbonLayoutDigitsLabel: "Chiffres :",
    ribbonDigitsWestern: "123",
    ribbonDigitsEastern: "١٢٣",
  },
  en: {
    brandName: "Wathiqa",
    readonlyCorpusBadge: "READ-ONLY (corpus/)",
    wathiqaActiveBadge: ".wathiqa active",
    modeCode: "Code",
    modeVisual: "Visual",
    modeGroupTitle: "Switch between Code Mode and Visual Mode (Ctrl+Shift+M)",
    btnImage: "+ Image",
    btnTable: "+ Table",
    btnTheme: "Theme",
    liveOn: "Live: ON",
    liveOff: "Live: OFF",
    engineAuto: "Auto ({engine})",
    btnCompileAll: "Compile All",
    btnSyncPdf: "Sync PDF (F7)",
    btnStop: "Stop",
    btnSearch: "Find",
    btnNew: "New",
    btnSave: "Save",
    btnSaveAs: "Save As…",
    dropBanner:
      "Drop 1 image (single figure), 2 images (side-by-side subcaption) or a .tex file",
    close: "Close",
    cancel: "Cancel",
    validate: "Confirm",
    saveAsLabel: "Destination path:",
    sidebarTitle: "Project & Images",
    sidebarTabFiles: "Files",
    sidebarTabTheme: "Theme",
    parentDir: "↑ Up",
    browserFallbackDir: "Browser mode (outside Tauri)",
    dirTag: "[Dir]",
    imgTag: "[Img]",
    readyStatus: "Ready.",
    statusVisualCode: "Code Mode",
    statusVisualActive: "Visual Mode",
    linesUnit: "lines",
    utf8Bom: "UTF-8 with BOM",
    noPdf: "No PDF",
    pageOf: "Page {current} / {total}",
    recompiling: "Recompiling…",
    texError: "TeX Error",
    fullDocument: "Full Document",
    fitWidth: "Fit Width",
    diagnosticsBtn: "Diagnostics ({count})",
    logBtn: "Log",
    figuresLabel: "Figures:",
    compilingHeading: "Compiling…",
    previewHeading: "PDF Preview",
    compilingBody: "Generating document via TeX Live…",
    previewEmptyBody:
      "Press Compile All (Ctrl+Enter) or edit text to view the PDF preview.",
    pdfReadErrorPrefix: "PDF read error: ",
    debuggerTitle: "Debugger",
    noErrorsDetected: "No errors detected",
    errorSingular: "error",
    errorPlural: "errors",
    warningSingular: "warning",
    warningPlural: "warnings",
    translatedErrorsBtn: "Human Errors",
    noLogOutput: "No output.",
    cleanBuildHint: "Clean build. Click 'Log' to view raw compiler output.",
    lineBadge: "Line {line}",
    jumpLineTitle: "Jump to this line in editor",
    copiedExcl: "Copied!",
    fixPrefix: "Fix: ",
    imageModalTitle: "Image Tool",
    imageTabSingle: "1 Image (figure)",
    imageTabSideBySide: "2 Images Side-by-Side (subcaption)",
    imageCopyOpt: "Copy automatically into project images/ folder",
    imageInsertBtn: "Insert Figure",
    themeModalTitle: "Theme Studio",
    themePrintBwBadge: "B&W Print",
    themePresetsTitle: "1-Click Profiles",
    themePrintBwToggle: "B&W Print Mode",
    themeApplyBtn: "Apply Theme",
    themeRegenerateBtn: "Regenerate & Apply",
    themePreviewVisualTab: "Visual Preview",
    themePreviewCodeTab: "Code wathiqa-theme.tex",
    themeConflictTitle: "Manual edit detected in wathiqa-theme.tex",
    themeConflictBody:
      "The wathiqa-hash digest no longer matches the Studio-generated version. Wathiqa will never overwrite your edits silently.",
    themeKeepManual: "Keep my version",
    themeRevertVisual: "Revert to visual version",
    themeLockedNotice:
      "Raw code mode active: wathiqa-theme.tex remains protected and untouched by the Studio.",
    themeOpenRawBtn: "Open wathiqa-theme.tex in editor",
    themeUnlockBtn: "Unlock and regenerate",
    themeDraftNotice:
      "Unsaved draft: theme applies live to the editor and temporary PDF preview, then saves automatically on Save As…",
    themeCorpusPreviewNotice:
      "Protected corpus/ document: isolated live preview in /tmp with zero writes inside corpus/.",
    themeApplyPreviewBtn: "Apply live preview",
    themeLiveBadge: "Live",
    themeResetVisualBtn: "Reset",
    tableModalTitle: "Visual Table Editor",
    tablePasteTitle:
      "Quick paste from Excel / LibreOffice Calc / Word / CSV (Ctrl+V)",
    tableImportTextBtn: "Import text",
    tableAddRow: "+ Row",
    tableDelRow: "- Row",
    tableAddCol: "+ Col",
    tableDelCol: "- Col",
    tableMerge: "Merge",
    tableUnmerge: "Split",
    tableHeadersLabel: "Headers:",
    tableStyleLabel: "Style:",
    tableInsertBtn: "Insert Table",
    texEnvBtnTitle: "TeX Live / MiKTeX distribution, packages & -shell-escape",
    texEnvModalTitle: "TeX Live & MiKTeX Environment",
    texEnvDistroLabel: "Active distribution:",
    texEnvToolsTitle: "Detected binaries",
    texEnvNativeFallbackNotice:
      "Native multi-pass orchestrator active (automatic fallback without latexmk/Perl: runs MiKTeX, biber, bibtex and makeindex).",
    texEnvCustomBinLabel: "Custom TeX bin directory (optional)",
    texEnvCustomBinPlaceholder: "e.g. /usr/local/texlive/2025/bin/x86_64-linux or C:\\Program Files\\MiKTeX\\miktex\\bin\\x64",
    texEnvApplyRescanBtn: "Apply & rescan",
    texEnvAutoDetectBtn: "Auto",
    texEnvShellEscapeTitle: "External execution security (-shell-escape)",
    texEnvShellEscapeToggle: "Allow -shell-escape for this project (minted, svg, gnuplot, tikz externalize)",
    texEnvShellEscapeWarn:
      "Enable only on trusted projects: allows LaTeX macros to invoke external system commands.",
    texEnvShellEscapeCorpusLocked:
      "Disabled inside the read-only corpus/ sandbox for safety.",
    texEnvPackagesTitle: "Local packages (.sty / .cls)",
    texEnvPackagesSearchPlaceholder: "Search installed package or class (e.g. booktabs, minted, beamer)…",
    texEnvReindexBtn: "Reindex",
    texEnvInstallInputPlaceholder: "Missing package name (e.g. minted)…",
    texEnvInstallBtn: "Install",
    texEnvInstallingBtn: "Installing…",
    diagInstallNowBtn: "Install (1-click)",
    diagInstallingNowBtn: "Installing…",
    viewWordFull: "Word Visual",
    viewVisualPdf: "Visual + PDF",
    viewCodePdf: "Code + PDF",
    sidebarTabOutline: "Outline",
    outlineTitle: "LaTeX Outline",
    outlineSearchPlaceholder: "Filter headings, figures…",
    outlineEmpty: "Add \\section{...} to build the outline.",
    outlineFigures: "Figures",
    outlineTables: "Tables",
    outlineFigurePrefix: "Fig.",
    outlineTablePrefix: "Tbl.",
    preambleBannerTitle: "LaTeX Preamble (class, packages, macros)",
    preambleEditInCodeBtn: "Edit in Code",
    ribbonUndo: "Undo",
    ribbonRedo: "Redo",
    ribbonStyleParagraph: "Normal text",
    ribbonStyleH1: "Heading 1 (Section)",
    ribbonStyleH2: "Heading 2 (Subsection)",
    ribbonStyleH3: "Heading 3",
    ribbonStyleH4: "Heading 4",
    ribbonBold: "Bold",
    ribbonItalic: "Italic",
    ribbonUnderline: "Underline",
    ribbonCode: "Monospace code",
    ribbonStrike: "Strikethrough",
    ribbonAlignLeft: "Align left",
    ribbonAlignCenter: "Align center",
    ribbonAlignRight: "Align right",
    ribbonAlignJustify: "Justify",
    ribbonDirLtr: "Left-to-right direction (LTR)",
    ribbonDirRtl: "Right-to-left direction (RTL / Arabic)",
    ribbonBulletList: "Bulleted list",
    ribbonOrderedList: "Numbered list",
    ribbonQuote: "Quote block",
    ribbonInsertTable: "+ Table",
    ribbonInsertImage: "+ Image",
    ribbonInsertInlineMath: "Inline math $...$",
    ribbonInsertDisplayMath: "Display equation",
    ribbonSlashMenu: "Slash blocks /",
    ribbonBackslashMenu: "LaTeX commands \\",
    ribbonTableAddRow: "+ Row",
    ribbonTableDelRow: "- Row",
    ribbonTableAddCol: "+ Column",
    ribbonTableDelCol: "- Column",
    ribbonTableDelete: "Delete table",
    ribbonTableAdvanced: "Advanced editor",
    viewPdfFull: "PDF Preview",
    ribbonTabHome: "Home",
    ribbonTabInsert: "Insert",
    ribbonTabLayout: "Layout",
    ribbonTabReferences: "References",
    ribbonStylePart: "Part (\\part)",
    ribbonStyleChapter: "Chapter (\\chapter)",
    ribbonHeadingStarred: "Toggle numbered / starred heading (*)",
    ribbonDocFontLabel: "Document global font",
    ribbonInlineFamilyLabel: "Selection font family",
    ribbonInlineSizeLabel: "Selection LaTeX size",
    ribbonSizeNormal: "Auto size",
    ribbonSuperscript: "Superscript (\\textsuperscript)",
    ribbonSubscript: "Subscript (\\textsubscript)",
    ribbonTextColor: "Text color (\\textcolor)",
    ribbonHighlightColor: "Highlight (\\colorbox)",
    ribbonInsertTitlePage: "Title Block",
    ribbonInsertToc: "Table of Contents",
    ribbonInsertLof: "List of Figures",
    ribbonInsertLot: "List of Tables",
    ribbonInsertPageBreak: "Page Break",
    ribbonInsertCallout: "Callout",
    ribbonInsertTheorem: "Theorem",
    ribbonInsertArabic: "Arabic Block",
    ribbonInsertCode: "Source Code",
    ribbonInsertRaw: "Raw LaTeX",
    ribbonLayoutClassLabel: "Class:",
    ribbonLayoutFontSizeLabel: "Size:",
    ribbonLayoutPaperLabel: "Paper:",
    ribbonLayoutColumnsLabel: "Columns:",
    ribbonLayoutMarginsLabel: "Margins:",
    ribbonLayoutSpacingLabel: "Spacing:",
    ribbonOpenThemeBtn: "Theme & Headers →",
    ribbonChapterConvertWarn:
      "This document contains {count} \\chapter command(s) unsupported in article. Downgrade them to sections?",
    ribbonChapterConvertBtn: "Convert & switch to article",
    ribbonInsertFootnote: "+ Footnote",
    ribbonInsertRef: "+ Cross-ref (\\ref)",
    ribbonInsertCite: "+ Citation (\\cite)",
    ribbonInsertBibliography: "+ Bibliography",
    ribbonInsertAppendix: "+ Appendices",
    ribbonArabicFontLabel: "Arabic:",
    ribbonDirAuto: "Auto",
    ribbonLayoutLangLabel: "Language:",
    ribbonLangAuto: "Auto (detected)",
    ribbonLayoutDigitsLabel: "Digits:",
    ribbonDigitsWestern: "123",
    ribbonDigitsEastern: "١٢٣",
  },
  ar: {
    brandName: "وثيقة",
    readonlyCorpusBadge: "للقراءة فقط (corpus/)",
    wathiqaActiveBadge: "مجلد .wathiqa مفعّل",
    modeCode: "الشيفرة",
    modeVisual: "مرئي",
    modeGroupTitle: "التبديل بين وضع الشيفرة والوضع المرئي (Ctrl+Maj+M)",
    btnImage: "+ صورة",
    btnTable: "+ جدول",
    btnTheme: "المظهر",
    liveOn: "المباشر: مفعّل",
    liveOff: "المباشر: متوقّف",
    engineAuto: "تلقائي ({engine})",
    btnCompileAll: "ترجمة الكل",
    btnSyncPdf: "مزامنة PDF (F7)",
    btnStop: "إيقاف",
    btnSearch: "بحث",
    btnNew: "جديد",
    btnSave: "حفظ",
    btnSaveAs: "حفظ باسم…",
    dropBanner:
      "أفلِت صورة واحدة أو صورتين متجاورتين (subcaption) أو ملف .tex هنا",
    close: "إغلاق",
    cancel: "إلغاء",
    validate: "تأكيد",
    saveAsLabel: "مسار الحفظ:",
    sidebarTitle: "المشروع والصور",
    sidebarTabFiles: "الملفات",
    sidebarTabTheme: "المظهر",
    parentDir: "↑ للأعلى",
    browserFallbackDir: "وضع المتصفّح خارج Tauri",
    dirTag: "[مجلد]",
    imgTag: "[صورة]",
    readyStatus: "جاهز.",
    statusVisualCode: "وضع الشيفرة",
    statusVisualActive: "الوضع المرئي",
    linesUnit: "سطر",
    utf8Bom: "UTF-8 مع BOM",
    noPdf: "لا يوجد PDF",
    pageOf: "صفحة {current} / {total}",
    recompiling: "جارٍ التحديث…",
    texError: "خطأ TeX",
    fullDocument: "المستند الكامل",
    fitWidth: "ملء العرض",
    diagnosticsBtn: "الأخطاء ({count})",
    logBtn: "السجل",
    figuresLabel: "الأشكال:",
    compilingHeading: "جارٍ الترجمة…",
    previewHeading: "معاينة PDF",
    compilingBody: "توليد المستند عبر TeX Live…",
    previewEmptyBody:
      "اضغط على ترجمة الكل (Ctrl+Enter) أو اكتب النص لمعاينة ملف PDF.",
    pdfReadErrorPrefix: "تعذّرت قراءة ملف PDF: ",
    debuggerTitle: "المصحّح",
    noErrorsDetected: "لم تُكتشف أخطاء",
    errorSingular: "خطأ",
    errorPlural: "أخطاء",
    warningSingular: "تحذير",
    warningPlural: "تحذيرات",
    translatedErrorsBtn: "الأخطاء المترجمة",
    noLogOutput: "لا توجد مخرجات.",
    cleanBuildHint: "ترجمة سليمة. انقر على «السجل» لعرض المخرجات الخام.",
    lineBadge: "سطر {line}",
    jumpLineTitle: "الانتقال إلى هذا السطر في المحرّر",
    copiedExcl: "تم النسخ!",
    fixPrefix: "إصلاح: ",
    imageModalTitle: "أداة الصور",
    imageTabSingle: "صورة واحدة (figure)",
    imageTabSideBySide: "صورتان متجاورتان (subcaption)",
    imageCopyOpt: "نسخ الصورة تلقائياً إلى مجلد images/ داخل المشروع",
    imageInsertBtn: "إدراج الشكل",
    themeModalTitle: "استوديو المظهر",
    themePrintBwBadge: "طباعة أبيض وأسود",
    themePresetsTitle: "قوالب بنقرة واحدة",
    themePrintBwToggle: "وضع الطباعة أبيض وأسود",
    themeApplyBtn: "تطبيق المظهر",
    themeRegenerateBtn: "إعادة التوليد والتطبيق",
    themePreviewVisualTab: "معاينة مرئية",
    themePreviewCodeTab: "شيفرة wathiqa-theme.tex",
    themeConflictTitle: "تم رصد تعديل يدوي في wathiqa-theme.tex",
    themeConflictBody:
      "بصمة wathiqa-hash لا تطابق النسخة المولّدة آلياً. لن تقوم وثيقة بالكتابة فوق تعديلاتك دون موافقتك.",
    themeKeepManual: "الاحتفاظ بنسختي",
    themeRevertVisual: "العودة إلى النسخة المرئية",
    themeLockedNotice:
      "وضع الشيفرة الخام نشط: يبقى الملف wathiqa-theme.tex محمياً دون تعديل.",
    themeOpenRawBtn: "فتح wathiqa-theme.tex في المحرّر",
    themeUnlockBtn: "فك القفل وإعادة التوليد",
    themeDraftNotice:
      "مسودّة غير محفوظة: يُطبَّق المظهر مباشرةً في المحرّر ومعاينة PDF المؤقتة، ويُحفظ تلقائياً عند «حفظ باسم…».",
    themeCorpusPreviewNotice:
      "مستند corpus/ محمي: معاينة معزولة في /tmp دون أي تعديل على مجلد corpus/.",
    themeApplyPreviewBtn: "تطبيق المعاينة المباشرة",
    themeLiveBadge: "مباشر",
    themeResetVisualBtn: "إعادة تعيين",
    tableModalTitle: "محرّر الجداول المرئي",
    tablePasteTitle:
      "لصق سريع من Excel / LibreOffice Calc / Word / CSV (Ctrl+V)",
    tableImportTextBtn: "استيراد النص",
    tableAddRow: "+ صف",
    tableDelRow: "- صف",
    tableAddCol: "+ عمود",
    tableDelCol: "- عمود",
    tableMerge: "دمج",
    tableUnmerge: "فصل",
    tableHeadersLabel: "صفوف الترويسة:",
    tableStyleLabel: "النمط:",
    tableInsertBtn: "إدراج الجدول",
    texEnvBtnTitle: "إعدادات TeX Live / MiKTeX والحزم وخيار -shell-escape",
    texEnvModalTitle: "بيئة TeX Live و MiKTeX",
    texEnvDistroLabel: "التوزيعة النشطة:",
    texEnvToolsTitle: "الأدوات المكتشفة",
    texEnvNativeFallbackNotice:
      "المنسّق متعدّد المراحل الأصلي نشط (بديل تلقائي دون latexmk/Perl يدعم MiKTeX و biber و bibtex و makeindex).",
    texEnvCustomBinLabel: "مجلد تنفيذي مخصّص لتوزيعة TeX (اختياري)",
    texEnvCustomBinPlaceholder: "مثال: /usr/local/texlive/2025/bin/x86_64-linux",
    texEnvApplyRescanBtn: "تطبيق وإعادة الفحص",
    texEnvAutoDetectBtn: "تلقائي",
    texEnvShellEscapeTitle: "أمان التنفيذ الخارجي (-shell-escape)",
    texEnvShellEscapeToggle: "السماح بخيار -shell-escape لهذا المشروع (minted و svg و gnuplot)",
    texEnvShellEscapeWarn:
      "فعّل هذا الخيار للمشاريع الموثوقة فقط: يسمح لـ LaTeX بتشغيل أوامر نظام خارجية.",
    texEnvShellEscapeCorpusLocked:
      "معطّل داخل مجلد corpus/ المحمي حفاظاً على وضع القراءة فقط.",
    texEnvPackagesTitle: "الحزم المحلية (.sty / .cls)",
    texEnvPackagesSearchPlaceholder: "ابحث عن حزمة أو صنف مثبّت (مثل booktabs أو minted أو beamer)…",
    texEnvReindexBtn: "إعادة الفهرسة",
    texEnvInstallInputPlaceholder: "اسم الحزمة الناقصة (مثل minted)…",
    texEnvInstallBtn: "تثبيت",
    texEnvInstallingBtn: "جارٍ التثبيت…",
    diagInstallNowBtn: "تثبيت بنقرة واحدة",
    diagInstallingNowBtn: "جارٍ التثبيت…",
    viewWordFull: "عرض وورد",
    viewVisualPdf: "مرئي + PDF",
    viewCodePdf: "شيفرة + PDF",
    sidebarTabOutline: "المخطط",
    outlineTitle: "مخطط المستند LaTeX",
    outlineSearchPlaceholder: "تصفية العناوين والأشكال…",
    outlineEmpty: "أضف \\section{...} لبناء المخطط التلقائي.",
    outlineFigures: "الأشكال",
    outlineTables: "الجداول",
    outlineFigurePrefix: "شكل",
    outlineTablePrefix: "جدول",
    preambleBannerTitle: "مقدمة LaTeX (الصنف والحزم والأوامر)",
    preambleEditInCodeBtn: "تحرير في الشيفرة",
    ribbonUndo: "تراجع",
    ribbonRedo: "إعادة",
    ribbonStyleParagraph: "نص عادي",
    ribbonStyleH1: "عنوان 1 (قسم رئيسي)",
    ribbonStyleH2: "عنوان 2 (قسم فرعي)",
    ribbonStyleH3: "عنوان 3",
    ribbonStyleH4: "عنوان فقرة",
    ribbonBold: "عريض",
    ribbonItalic: "مائل",
    ribbonUnderline: "مسطّر",
    ribbonCode: "نص برمجي",
    ribbonStrike: "يتوسطه خط",
    ribbonAlignLeft: "محاذاة لليسار",
    ribbonAlignCenter: "توسيط",
    ribbonAlignRight: "محاذاة لليمين",
    ribbonAlignJustify: "ضبط النص",
    ribbonDirLtr: "اتجاه من اليسار لليمين (LTR)",
    ribbonDirRtl: "اتجاه من اليمين لليسار (RTL)",
    ribbonBulletList: "قائمة نقطية",
    ribbonOrderedList: "قائمة مرقّمة",
    ribbonQuote: "اقتباس",
    ribbonInsertTable: "+ جدول",
    ribbonInsertImage: "+ صورة",
    ribbonInsertInlineMath: "صيغة رياضية في السطر",
    ribbonInsertDisplayMath: "معادلة مستقلة",
    ribbonSlashMenu: "قائمة الكتل /",
    ribbonBackslashMenu: "أوامر LaTeX \\",
    ribbonTableAddRow: "+ صف",
    ribbonTableDelRow: "- صف",
    ribbonTableAddCol: "+ عمود",
    ribbonTableDelCol: "- عمود",
    ribbonTableDelete: "حذف الجدول",
    ribbonTableAdvanced: "محرّر متقدّم",
    viewPdfFull: "معاينة PDF",
    ribbonTabHome: "الشريط الرئيسي",
    ribbonTabInsert: "إدراج",
    ribbonTabLayout: "تخطيط الصفحة",
    ribbonTabReferences: "المراجع",
    ribbonStylePart: "جزء (\\part)",
    ribbonStyleChapter: "فصل رئيسي (\\chapter)",
    ribbonHeadingStarred: "تبديل ترقيم العنوان (*)",
    ribbonDocFontLabel: "الخط العام للمستند",
    ribbonInlineFamilyLabel: "نوع خط التحديد",
    ribbonInlineSizeLabel: "حجم خط LaTeX للتحديد",
    ribbonSizeNormal: "حجم تلقائي",
    ribbonSuperscript: "نص مرتفع (\\textsuperscript)",
    ribbonSubscript: "نص منخفض (\\textsubscript)",
    ribbonTextColor: "لون النص (\\textcolor)",
    ribbonHighlightColor: "تمييز النص (\\colorbox)",
    ribbonInsertTitlePage: "صفحة العنوان",
    ribbonInsertToc: "فهرس المحتويات",
    ribbonInsertLof: "قائمة الأشكال",
    ribbonInsertLot: "قائمة الجداول",
    ribbonInsertPageBreak: "فاصل صفحة",
    ribbonInsertCallout: "صندوق ملاحظة",
    ribbonInsertTheorem: "مبرهنة",
    ribbonInsertArabic: "كتلة عربية",
    ribbonInsertCode: "شيفرة برمجية",
    ribbonInsertRaw: "كود LaTeX خام",
    ribbonLayoutClassLabel: "الصنف:",
    ribbonLayoutFontSizeLabel: "الخط:",
    ribbonLayoutPaperLabel: "الورق:",
    ribbonLayoutColumnsLabel: "الأعمدة:",
    ribbonLayoutMarginsLabel: "الهوامش:",
    ribbonLayoutSpacingLabel: "التباعد:",
    ribbonOpenThemeBtn: "المظهر والترويسة ←",
    ribbonChapterConvertWarn:
      "يحتوي المستند على {count} فصول غير مدعومة في صنف article. تحويل الفصول إلى أقسام؟",
    ribbonChapterConvertBtn: "تحويل والانتقال إلى article",
    ribbonInsertFootnote: "+ حاشية سفلية",
    ribbonInsertRef: "+ إحالة مرجعية",
    ribbonInsertCite: "+ اقتباس مرجعي",
    ribbonInsertBibliography: "+ قائمة المراجع",
    ribbonInsertAppendix: "+ بداية الملاحق",
    ribbonArabicFontLabel: "الخط العربي:",
    ribbonDirAuto: "تلقائي",
    ribbonLayoutLangLabel: "اللغة:",
    ribbonLangAuto: "تلقائي (كشف آلي)",
    ribbonLayoutDigitsLabel: "الأرقام:",
    ribbonDigitsWestern: "غربية (123)",
    ribbonDigitsEastern: "عربية (١٢٣)",
  },
};

const EDITOR_PHRASES_BY_LANG: Record<UiLang, Record<string, string>> = {
  fr: {
    Find: "Rechercher",
    Replace: "Remplacer",
    next: "Suivant",
    previous: "Précédent",
    all: "Tout",
    "match case": "Casse",
    "by word": "Mot entier",
    regexp: "Regex",
    replace: "Remplacer",
    "replace all": "Tout remplacer",
    close: "Fermer",
  },
  en: {
    Find: "Find",
    Replace: "Replace",
    next: "Next",
    previous: "Previous",
    all: "All",
    "match case": "Match case",
    "by word": "By word",
    regexp: "Regexp",
    replace: "Replace",
    "replace all": "Replace all",
    close: "Close",
  },
  ar: {
    Find: "بحث",
    Replace: "استبدال",
    next: "التالي",
    previous: "السابق",
    all: "الكل",
    "match case": "حالة الأحرف",
    "by word": "كلمة كاملة",
    regexp: "تعبير نمطي",
    replace: "استبدال",
    "replace all": "استبدال الكل",
    close: "إغلاق",
  },
};

export function getEditorPhrases(lang: UiLang): Record<string, string> {
  return EDITOR_PHRASES_BY_LANG[lang];
}
