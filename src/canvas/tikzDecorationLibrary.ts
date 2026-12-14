import {
  getBuiltinTikzDecorations,
  parseWfigJson,
  type TikzDecorationAlignment,
  type TikzDecorationCategory,
  type TikzDecorationItem,
  type WathiqaFigureSpec,
} from "../../packages/transpilers/index.ts";

const STORAGE_KEY = "wathiqa.tikz.decorations.v1";

function isValidCategory(v: unknown): v is TikzDecorationCategory {
  return (
    v === "badge" ||
    v === "header" ||
    v === "banner" ||
    v === "callout" ||
    v === "divider" ||
    v === "custom"
  );
}

function isValidAlignment(v: unknown): v is TikzDecorationAlignment {
  return v === "left" || v === "center" || v === "right";
}

export function loadSavedTikzDecorations(): TikzDecorationItem[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: TikzDecorationItem[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || !item.figure) continue;
      try {
        const figure = parseWfigJson(JSON.stringify(item.figure));
        result.push({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `deco-${result.length + 1}`,
          name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : figure.title,
          category: isValidCategory(item.category) ? item.category : "custom",
          description: typeof item.description === "string" ? item.description : undefined,
          alignment: isValidAlignment(item.alignment) ? item.alignment : "left",
          fitToLineWidth: Boolean(item.fitToLineWidth),
          figure,
          builtin: false,
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : undefined,
        });
      } catch {
        // Ignore corrupted entry
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function persistSavedTikzDecorations(items: TikzDecorationItem[]): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const userItems = items.filter((item) => !item.builtin);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(userItems));
  } catch {
    // Storage quota or restricted environment
  }
}

export function saveTikzDecorationToLibrary(
  existing: TikzDecorationItem[],
  draft: {
    id?: string;
    name: string;
    category: TikzDecorationCategory;
    description?: string;
    alignment: TikzDecorationAlignment;
    fitToLineWidth: boolean;
    figure: WathiqaFigureSpec;
  },
): { items: TikzDecorationItem[]; saved: TikzDecorationItem } {
  const cleanName = draft.name.trim() || draft.figure.title || "Décoration TikZ";
  const now = new Date().toISOString();
  const isUpdatingExistingUserItem =
    Boolean(draft.id) && existing.some((it) => it.id === draft.id && !it.builtin);

  const saved: TikzDecorationItem = {
    id: isUpdatingExistingUserItem
      ? draft.id!
      : `deco-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    category: draft.category,
    description: draft.description?.trim() || undefined,
    alignment: draft.alignment,
    fitToLineWidth: draft.fitToLineWidth,
    figure: JSON.parse(JSON.stringify({ ...draft.figure, title: cleanName })) as WathiqaFigureSpec,
    builtin: false,
    updatedAt: now,
  };

  const next = isUpdatingExistingUserItem
    ? existing.map((it) => (it.id === saved.id ? saved : it))
    : [saved, ...existing];

  persistSavedTikzDecorations(next);
  return { items: next, saved };
}

export function deleteTikzDecorationFromLibrary(
  existing: TikzDecorationItem[],
  id: string,
): TikzDecorationItem[] {
  const next = existing.filter((it) => it.id !== id);
  persistSavedTikzDecorations(next);
  return next;
}

export function getAllTikzDecorations(
  savedItems: TikzDecorationItem[],
  primaryHex?: string,
  accentHex?: string,
): TikzDecorationItem[] {
  return [...savedItems, ...getBuiltinTikzDecorations(primaryHex, accentHex)];
}
