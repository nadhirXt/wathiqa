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
