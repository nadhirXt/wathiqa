import { invoke } from "@tauri-apps/api/core";
import {
  createVisualPageTemplate,
  parseVisualPageSpec,
  sanitizeVisualPageId,
  transpileVisualPageToLatex,
  type VisualPageSpec,
} from "../packages/transpilers/index.ts";
import { isTauriRuntime } from "./fsClient.ts";

export interface LoadedVisualPageItem {
  id: string;
  pageJsonPath: string;
  pageTexPath: string;
  pageJson: string;
  pageTex: string | null;
}

export interface LoadedProjectVisualPages {
  projectDir: string;
  isReadonlyCorpus: boolean;
  pages: LoadedVisualPageItem[];
}

export interface SavedVisualPageResult {
  id: string;
  pageJsonPath: string;
  pageTexPath: string;
  sha256Tex: string;
}

const BROWSER_STORAGE_PREFIX = "wathiqa:visual-pages:";

function getBrowserStorageKey(projectTexPath: string | null): string {
  return `${BROWSER_STORAGE_PREFIX}${projectTexPath ?? "untitled"}`;
}

export async function listProjectVisualPages(
  projectTexPath: string | null
): Promise<{ pages: VisualPageSpec[]; isReadonlyCorpus: boolean; rawTexById: Record<string, string | null> }> {
  if (!isTauriRuntime() || !projectTexPath) {
    try {
      const raw = typeof localStorage !== "undefined"
        ? localStorage.getItem(getBrowserStorageKey(projectTexPath))
        : null;
      if (raw) {
        const parsed = JSON.parse(raw) as VisualPageSpec[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            pages: parsed.map((p) => parseVisualPageSpec(JSON.stringify(p))),
            isReadonlyCorpus: false,
            rawTexById: {},
          };
        }
      }
    } catch {
      // Fallback to default cover template
    }
    return {
      pages: [createVisualPageTemplate("pfe-dual-logo")],
      isReadonlyCorpus: false,
      rawTexById: {},
    };
  }

  const res = await invoke<LoadedProjectVisualPages>("list_project_visual_pages", {
    projectTexPath,
  });

  const pages: VisualPageSpec[] = [];
  const rawTexById: Record<string, string | null> = {};
  for (const item of res.pages) {
    try {
      const spec = parseVisualPageSpec(item.pageJson);
      pages.push(spec);
      rawTexById[spec.id] = item.pageTex;
    } catch {
      // Ignore malformed JSON file
    }
  }

  if (pages.length === 0) {
    pages.push(createVisualPageTemplate("pfe-dual-logo"));
  }

  return {
    pages,
    isReadonlyCorpus: res.isReadonlyCorpus,
    rawTexById,
  };
}

export async function saveProjectVisualPage(params: {
  projectTexPath: string | null;
  spec: VisualPageSpec;
  forceOverwriteManual?: boolean;
}): Promise<{ saved: SavedVisualPageResult | null; generatedLatex: string }> {
  const safeSpec: VisualPageSpec = {
    ...params.spec,
    id: sanitizeVisualPageId(params.spec.id),
  };
  const pageJson = `${JSON.stringify(safeSpec, null, 2)}\n`;
  const generatedLatex = transpileVisualPageToLatex(safeSpec);

  if (!isTauriRuntime() || !params.projectTexPath) {
    try {
      if (typeof localStorage !== "undefined") {
        const key = getBrowserStorageKey(params.projectTexPath);
        const existingRaw = localStorage.getItem(key);
        const existing: VisualPageSpec[] = existingRaw ? (JSON.parse(existingRaw) as VisualPageSpec[]) : [];
        const next = existing.filter((p) => p.id !== safeSpec.id);
        next.push(safeSpec);
        localStorage.setItem(key, JSON.stringify(next));
      }
    } catch {
      // Ignore storage quota errors in browser dev mode
    }
    return { saved: null, generatedLatex };
  }

  const saved = await invoke<SavedVisualPageResult>("save_project_visual_page", {
    projectTexPath: params.projectTexPath,
    pageId: safeSpec.id,
    pageJson,
    pageTex: generatedLatex,
    forceOverwriteManual: Boolean(params.forceOverwriteManual),
  });

  return { saved, generatedLatex };
}

export async function deleteProjectVisualPage(params: {
  projectTexPath: string | null;
  pageId: string;
}): Promise<boolean> {
  const safeId = sanitizeVisualPageId(params.pageId);
  if (!isTauriRuntime() || !params.projectTexPath) {
    try {
      if (typeof localStorage !== "undefined") {
        const key = getBrowserStorageKey(params.projectTexPath);
        const existingRaw = localStorage.getItem(key);
        const existing: VisualPageSpec[] = existingRaw ? (JSON.parse(existingRaw) as VisualPageSpec[]) : [];
        const next = existing.filter((p) => p.id !== safeId);
        localStorage.setItem(key, JSON.stringify(next));
      }
    } catch {
      // Ignore
    }
    return true;
  }

  return invoke<boolean>("delete_project_visual_page", {
    projectTexPath: params.projectTexPath,
    pageId: safeId,
  });
}
