import { AR_EDITOR_PHRASES, AR_MESSAGES } from "./ar.ts";
import { EN_EDITOR_PHRASES, EN_MESSAGES } from "./en.ts";
import { FR_EDITOR_PHRASES, FR_MESSAGES } from "./fr.ts";
import type { UiDir, UiLang, UiMessages } from "./types.ts";

export type { UiDir, UiLang, UiMessages } from "./types.ts";
export { AR_EDITOR_PHRASES, AR_MESSAGES } from "./ar.ts";
export { EN_EDITOR_PHRASES, EN_MESSAGES } from "./en.ts";
export { FR_EDITOR_PHRASES, FR_MESSAGES } from "./fr.ts";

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

export const UI_TRANSLATIONS: Record<UiLang, UiMessages> = {
  fr: FR_MESSAGES,
  en: EN_MESSAGES,
  ar: AR_MESSAGES,
};

const EDITOR_PHRASES_BY_LANG: Record<UiLang, Record<string, string>> = {
  fr: FR_EDITOR_PHRASES,
  en: EN_EDITOR_PHRASES,
  ar: AR_EDITOR_PHRASES,
};

export function getEditorPhrases(lang: UiLang): Record<string, string> {
  return EDITOR_PHRASES_BY_LANG[lang];
}
