import { type CSSProperties, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  buildThemeColorRegistry,
  LATEX_ORIGINAL_MAIN_FONT,
  transpileThemeToLatex,
} from "../../packages/transpilers/index.ts";
import type { LatexCompletionProviderData } from "../editor/intellisense/latexCompletionExtension.ts";
import { analyzeDocumentLanguages } from "../editor/visual/latexBilingual.ts";
import {
  countChaptersInSource,
  detectDocumentClassInfo,
} from "../editor/visual/latexDocumentActions.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useThemeStore } from "../stores/useThemeStore.ts";
import { buildFontOptionsList } from "../themeClient.ts";

export function useWorkspaceDerivedState() {
  const { docContent, entries, projectAssets, bilingualMode } =
    useDocumentStore(
      useShallow((s) => ({
        docContent: s.doc.content,
        entries: s.entries,
        projectAssets: s.projectAssets,
        bilingualMode: s.bilingualMode,
      })),
    );

  const { activeThemeConfig, ephemeralTheme, fontsCatalog, liveCssVars } =
    useThemeStore(
      useShallow((s) => ({
        activeThemeConfig: s.activeThemeConfig,
        ephemeralTheme: s.ephemeralTheme,
        fontsCatalog: s.fontsCatalog,
        liveCssVars: s.liveCssVars,
      })),
    );

  const localPackageIndex = useCompilerStore((s) => s.localPackageIndex);

  const bilingualStats = useMemo(
    () => analyzeDocumentLanguages(docContent),
    [docContent],
  );
  const effectiveMainLang =
    bilingualMode === "auto" ? bilingualStats.effectiveMainLang : bilingualMode;

  const availableFonts = useMemo(
    () =>
      buildFontOptionsList(
        fontsCatalog?.allFonts ?? [
          LATEX_ORIGINAL_MAIN_FONT,
          "Latin Modern Sans",
          "Latin Modern Mono",
          "TeX Gyre Termes",
          "TeX Gyre Pagella",
          "FreeSerif",
          "FreeSans",
          "DejaVu Sans",
          "Amiri",
        ],
        activeThemeConfig?.fonts.main || LATEX_ORIGINAL_MAIN_FONT,
      ),
    [activeThemeConfig?.fonts.main, fontsCatalog?.allFonts],
  );

  const activeDocFont =
    activeThemeConfig?.fonts.main || LATEX_ORIGINAL_MAIN_FONT;

  const availableArabicFonts = useMemo(
    () =>
      buildFontOptionsList(
        fontsCatalog?.arabicFonts ?? [
          "Amiri",
          "Noto Naskh Arabic",
          "Scheherazade New",
          "DejaVu Sans",
        ],
        activeThemeConfig?.fonts.arabic ||
          bilingualStats.managedArabicFont ||
          "Amiri",
      ),
    [
      activeThemeConfig?.fonts.arabic,
      bilingualStats.managedArabicFont,
      fontsCatalog?.arabicFonts,
    ],
  );

  const activeArabicFont =
    activeThemeConfig?.fonts.arabic ||
    bilingualStats.managedArabicFont ||
    availableArabicFonts[0] ||
    "Amiri";

  const visualThemeStyle = useMemo(() => {
    const safeAr = activeArabicFont.replace(/["\\{}\r\n]/g, "") || "Amiri";
    return {
      ...liveCssVars,
      "--wq-doc-font-arabic": `"${safeAr}", "Amiri", "Noto Naskh Arabic", serif`,
    } as CSSProperties;
  }, [activeArabicFont, liveCssVars]);

  const themeColorRegistry = useMemo(
    () => buildThemeColorRegistry(activeThemeConfig),
    [activeThemeConfig],
  );

  const docClassInfo = useMemo(
    () => detectDocumentClassInfo(docContent),
    [docContent],
  );

  const chapterCount = useMemo(
    () => countChaptersInSource(docContent),
    [docContent],
  );

  const completionData = useMemo<
    Omit<LatexCompletionProviderData, "uiLang">
  >(() => {
    const imgSet = new Set(projectAssets.images);
    for (const img of entries) {
      if (
        img.isImage &&
        img.name &&
        !imgSet.has(img.name) &&
        !imgSet.has(`images/${img.name}`)
      ) {
        imgSet.add(img.name);
      }
    }
    return {
      localPackages: localPackageIndex?.packages ?? [],
      localClasses: localPackageIndex?.classes ?? [],
      bibEntries: projectAssets.bibEntries,
      projectImages: Array.from(imgSet),
      projectTexFiles: projectAssets.texFiles,
    };
  }, [entries, localPackageIndex, projectAssets]);

  const activeThemeTexPreview = useMemo(() => {
    if (ephemeralTheme?.themeTex) return ephemeralTheme.themeTex;
    if (activeThemeConfig) {
      return transpileThemeToLatex(activeThemeConfig).texWithHeader;
    }
    return "% Aucun thème personnalisé actif — typographie standard LaTeX (Latin Modern).\n";
  }, [activeThemeConfig, ephemeralTheme]);

  return {
    effectiveMainLang,
    availableFonts,
    activeDocFont,
    availableArabicFonts,
    activeArabicFont,
    visualThemeStyle,
    themeColorRegistry,
    docClassInfo,
    chapterCount,
    completionData,
    activeThemeTexPreview,
  };
}
