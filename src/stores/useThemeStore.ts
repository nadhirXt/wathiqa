import { create } from "zustand";
import type { WathiqaThemeConfig } from "../../packages/transpilers/index.ts";
import {
  buildVisualThemeCssVars,
  type SystemFontsCatalog,
} from "../themeClient.ts";

export interface EphemeralThemeBundle {
  config: WathiqaThemeConfig;
  themeJson: string;
  themeTex: string;
}

export interface ThemeStoreState {
  activeThemeConfig: WathiqaThemeConfig | null;
  ephemeralTheme: EphemeralThemeBundle | null;
  fontsCatalog: SystemFontsCatalog | null;
  hoverPreviewFont: string | null;
  liveCssVars: Record<string, string>;

  setActiveThemeConfig: (config: WathiqaThemeConfig | null) => void;
  setEphemeralTheme: (bundle: EphemeralThemeBundle | null) => void;
  setFontsCatalog: (catalog: SystemFontsCatalog | null) => void;
  setHoverPreviewFont: (fontName: string | null) => void;
  resetTheme: () => void;
}

export const useThemeStore = create<ThemeStoreState>((set) => ({
  activeThemeConfig: null,
  ephemeralTheme: null,
  fontsCatalog: null,
  hoverPreviewFont: null,
  liveCssVars: buildVisualThemeCssVars(null, null),

  setActiveThemeConfig: (activeThemeConfig) =>
    set((state) => ({
      activeThemeConfig,
      liveCssVars: buildVisualThemeCssVars(
        activeThemeConfig,
        state.hoverPreviewFont,
      ),
    })),

  setEphemeralTheme: (ephemeralTheme) => set({ ephemeralTheme }),

  setFontsCatalog: (fontsCatalog) => set({ fontsCatalog }),

  setHoverPreviewFont: (hoverPreviewFont) =>
    set((state) => ({
      hoverPreviewFont,
      liveCssVars: buildVisualThemeCssVars(
        state.activeThemeConfig,
        hoverPreviewFont,
      ),
    })),

  resetTheme: () =>
    set({
      activeThemeConfig: null,
      ephemeralTheme: null,
      hoverPreviewFont: null,
      liveCssVars: buildVisualThemeCssVars(null, null),
    }),
}));
