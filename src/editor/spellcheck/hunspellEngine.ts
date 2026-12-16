/**
 * T3.12 — Moteur orthographique Hunspell hors ligne (FR / EN / AR) via nspell.
 *
 * - Charge les dictionnaires .aff/.dic 100 % hors ligne (Vite ?raw dans le navigateur,
 *   lecture directe node_modules sous Node pour les tests).
 * - Ignore strictement les macros LaTeX grâce à `extractLatexProseWords`.
 * - Fournit des suggestions classées et un remplacement chirurgical `[from, to]`.
 */

import nspell from "nspell";
import { AR_HUNSPELL_AFF, AR_HUNSPELL_DIC } from "./arHunspellDict.ts";
import {
  extractLatexProseWords,
  type ExtractedProseWord,
  type SpellLang,
} from "./latexTextExtractor.ts";

export type SpellMode = "auto" | SpellLang;

export interface SpellIssue {
  word: string;
  from: number;
  to: number;
  line: number;
  col: number;
  lang: SpellLang;
  suggestions: string[];
}

interface HunspellDictPair {
  aff: string;
  dic: string;
}

type SpellInstance = ReturnType<typeof nspell>;

const PERSONAL_DICT_KEY = "wathiqa.spell.personalDict";

const BUILTIN_LATEX_WORDS = [
  "LaTeX",
  "TeX",
  "BibTeX",
  "XeLaTeX",
  "LuaLaTeX",
  "pdfLaTeX",
  "TikZ",
  "Beamer",
  "Overleaf",
  "Wathiqa",
  "Zotero",
  "TinyTeX",
  "MiKTeX",
  "SyncTeX",
  "KaTeX",
  "MathLive",
  "Hunspell",
];

const spellCache = new Map<SpellLang, SpellInstance>();
const loadingCache = new Map<SpellLang, Promise<SpellInstance>>();

export type HunspellDictLoader = (lang: SpellLang) => Promise<HunspellDictPair>;

let customDictLoader: HunspellDictLoader | null = null;

/** Permet aux tests Node ou à un dictionnaire système personnalisé de fournir .aff/.dic */
export function setHunspellDictionaryLoader(loader: HunspellDictLoader | null): void {
  customDictLoader = loader;
  spellCache.clear();
  loadingCache.clear();
}

async function loadDictionaryFiles(lang: SpellLang): Promise<HunspellDictPair> {
  if (customDictLoader) {
    return customDictLoader(lang);
  }
  if (lang === "ar") {
    return { aff: AR_HUNSPELL_AFF, dic: AR_HUNSPELL_DIC };
  }

  // En environnement navigateur / Tauri (Vite bundle hors ligne)
  if (lang === "fr") {
    const [{ default: aff }, { default: dic }] = await Promise.all([
      import("@dict-fr/index.aff?raw"),
      import("@dict-fr/index.dic?raw"),
    ]);
    return { aff, dic };
  }

  const [{ default: aff }, { default: dic }] = await Promise.all([
    import("@dict-en/index.aff?raw"),
    import("@dict-en/index.dic?raw"),
  ]);
  return { aff, dic };
}

export async function getHunspellChecker(lang: SpellLang): Promise<SpellInstance> {
  const existing = spellCache.get(lang);
  if (existing) return existing;

  const inflight = loadingCache.get(lang);
  if (inflight) return inflight;

  const promise = (async () => {
    const { aff, dic } = await loadDictionaryFiles(lang);
    const instance = nspell(aff, dic);
    for (const w of BUILTIN_LATEX_WORDS) {
      instance.add(w);
    }
    spellCache.set(lang, instance);
    loadingCache.delete(lang);
    return instance;
  })();

  loadingCache.set(lang, promise);
  return promise;
}

export function loadPersonalDictionary(): string[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PERSONAL_DICT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function savePersonalDictionary(words: readonly string[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const dedup = Array.from(new Set(words.map((w) => w.trim()).filter(Boolean)));
    window.localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(dedup));
  } catch {
    // Stockage local indisponible
  }
}

function stripFrenchElision(word: string): string {
  return word.replace(/^(?:[ldjmnstcq]|qu)['’]/i, "");
}

function checkTokenWithInstance(
  token: string,
  lang: SpellLang,
  checker: SpellInstance,
): boolean {
  if (checker.correct(token)) return true;
  const lower = token.toLowerCase();
  if (lower !== token && checker.correct(lower)) return true;
  if (lang === "fr") {
    const stripped = stripFrenchElision(token);
    if (stripped !== token && stripped.length >= 2) {
      if (checker.correct(stripped) || checker.correct(stripped.toLowerCase())) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Vérifie l'orthographe d'un document `.tex` hors ligne en FR/EN/AR
 * sans jamais signaler ni toucher aux macros LaTeX.
 */
export async function checkLatexSpelling(
  source: string,
  options?: {
    mode?: SpellMode;
    primaryLatinLang?: "fr" | "en";
    personalWords?: readonly string[];
    maxIssues?: number;
    maxSuggestions?: number;
  },
): Promise<SpellIssue[]> {
  const mode = options?.mode ?? "auto";
  const primaryLatinLang = options?.primaryLatinLang ?? "fr";
  const maxIssues = options?.maxIssues ?? 80;
  const maxSuggestions = options?.maxSuggestions ?? 5;

  const personalSet = new Set(
    (options?.personalWords ?? []).map((w) => w.trim().toLowerCase()),
  );

  const tokens = extractLatexProseWords(source);
  if (tokens.length === 0) return [];

  const needAr =
    mode === "ar" || (mode === "auto" && tokens.some((t) => t.scriptLang === "ar"));
  const needFr =
    mode === "fr" ||
    (mode === "auto" && tokens.some((t) => t.scriptLang === "latin"));
  const needEn =
    mode === "en" ||
    (mode === "auto" && tokens.some((t) => t.scriptLang === "latin"));

  const [frChecker, enChecker, arChecker] = await Promise.all([
    needFr ? getHunspellChecker("fr") : Promise.resolve(null),
    needEn ? getHunspellChecker("en") : Promise.resolve(null),
    needAr ? getHunspellChecker("ar") : Promise.resolve(null),
  ]);

  const issues: SpellIssue[] = [];
  const suggestionMemo = new Map<string, string[]>();

  for (const tok of tokens) {
    if (issues.length >= maxIssues) break;
    if (personalSet.has(tok.word.toLowerCase())) continue;

    const evaluated = evaluateToken(
      tok,
      mode,
      primaryLatinLang,
      frChecker,
      enChecker,
      arChecker,
      maxSuggestions,
      suggestionMemo,
    );
    if (evaluated) {
      issues.push(evaluated);
    }
  }

  return issues;
}

function evaluateToken(
  tok: ExtractedProseWord,
  mode: SpellMode,
  primaryLatinLang: "fr" | "en",
  frChecker: SpellInstance | null,
  enChecker: SpellInstance | null,
  arChecker: SpellInstance | null,
  maxSuggestions: number,
  suggestionMemo: Map<string, string[]>,
): SpellIssue | null {
  if (tok.scriptLang === "ar") {
    if (!arChecker || (mode !== "auto" && mode !== "ar")) return null;
    if (checkTokenWithInstance(tok.word, "ar", arChecker)) return null;
    const memoKey = `ar:${tok.word}`;
    let suggestions = suggestionMemo.get(memoKey);
    if (!suggestions) {
      suggestions = arChecker.suggest(tok.word).slice(0, maxSuggestions);
      suggestionMemo.set(memoKey, suggestions);
    }
    return {
      word: tok.word,
      from: tok.from,
      to: tok.to,
      line: tok.line,
      col: tok.col,
      lang: "ar",
      suggestions,
    };
  }

  // Script latin (FR ou EN)
  if (mode === "ar") return null;

  if (mode === "fr" && frChecker) {
    if (checkTokenWithInstance(tok.word, "fr", frChecker)) return null;
    const memoKey = `fr:${tok.word}`;
    let suggestions = suggestionMemo.get(memoKey);
    if (!suggestions) {
      const lookup = stripFrenchElision(tok.word);
      suggestions = frChecker.suggest(lookup).slice(0, maxSuggestions);
      suggestionMemo.set(memoKey, suggestions);
    }
    return {
      word: tok.word,
      from: tok.from,
      to: tok.to,
      line: tok.line,
      col: tok.col,
      lang: "fr",
      suggestions,
    };
  }

  if (mode === "en" && enChecker) {
    if (checkTokenWithInstance(tok.word, "en", enChecker)) return null;
    const memoKey = `en:${tok.word}`;
    let suggestions = suggestionMemo.get(memoKey);
    if (!suggestions) {
      suggestions = enChecker.suggest(tok.word).slice(0, maxSuggestions);
      suggestionMemo.set(memoKey, suggestions);
    }
    return {
      word: tok.word,
      from: tok.from,
      to: tok.to,
      line: tok.line,
      col: tok.col,
      lang: "en",
      suggestions,
    };
  }

  // Mode auto : valide si correct en FR ou en EN
  if (
    (frChecker && checkTokenWithInstance(tok.word, "fr", frChecker)) ||
    (enChecker && checkTokenWithInstance(tok.word, "en", enChecker))
  ) {
    return null;
  }

  const primary = primaryLatinLang === "en" ? enChecker : frChecker;
  const fallback = primaryLatinLang === "en" ? frChecker : enChecker;
  const activeLang: SpellLang = primaryLatinLang;

  const memoKey = `auto:${activeLang}:${tok.word}`;
  let suggestions = suggestionMemo.get(memoKey);
  if (!suggestions) {
    const lookup = activeLang === "fr" ? stripFrenchElision(tok.word) : tok.word;
    const primarySugs = primary ? primary.suggest(lookup) : [];
    const fallbackSugs =
      primarySugs.length < maxSuggestions && fallback
        ? fallback.suggest(tok.word)
        : [];
    suggestions = Array.from(new Set([...primarySugs, ...fallbackSugs])).slice(
      0,
      maxSuggestions,
    );
    suggestionMemo.set(memoKey, suggestions);
  }

  return {
    word: tok.word,
    from: tok.from,
    to: tok.to,
    line: tok.line,
    col: tok.col,
    lang: activeLang,
    suggestions,
  };
}

/**
 * Remplace chirurgicalement un mot fautif à `[issue.from, issue.to]`
 * sans modifier aucun caractère LaTeX alentour.
 */
export function applySpellReplacement(
  source: string,
  issue: Pick<SpellIssue, "word" | "from" | "to">,
  replacement: string,
): string {
  if (source.slice(issue.from, issue.to) !== issue.word) {
    return source;
  }
  return `${source.slice(0, issue.from)}${replacement}${source.slice(issue.to)}`;
}
