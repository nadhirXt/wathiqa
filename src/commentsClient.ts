import { invoke } from "@tauri-apps/api/core";
import type { ReviewComment } from "./editor/project/reviewComments.ts";
import { isTauriRuntime } from "./fsClient.ts";

const AUTHOR_STORAGE_KEY = "wathiqa.reviewerAuthor";
const FALLBACK_STORAGE_PREFIX = "wathiqa.comments.";

export function loadSavedReviewerAuthor(): string {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(AUTHOR_STORAGE_KEY) || "Auteur";
    }
  } catch {
    // Stockage local indisponible
  }
  return "Auteur";
}

export function saveReviewerAuthor(author: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(AUTHOR_STORAGE_KEY, author.trim() || "Auteur");
    }
  } catch {
    // Stockage local indisponible
  }
}

export async function loadProjectComments(
  projectTexPath: string,
): Promise<ReviewComment[]> {
  if (!projectTexPath.trim()) return [];
  if (isTauriRuntime()) {
    return invoke<ReviewComment[]>("load_project_comments", {
      projectTexPath,
    });
  }
  try {
    const raw = window.localStorage.getItem(
      `${FALLBACK_STORAGE_PREFIX}${projectTexPath}`,
    );
    return raw ? (JSON.parse(raw) as ReviewComment[]) : [];
  } catch {
    return [];
  }
}

export async function saveProjectComments(
  projectTexPath: string,
  comments: ReviewComment[],
): Promise<number> {
  if (!projectTexPath.trim()) return 0;
  if (isTauriRuntime()) {
    return invoke<number>("save_project_comments", {
      projectTexPath,
      comments,
    });
  }
  try {
    window.localStorage.setItem(
      `${FALLBACK_STORAGE_PREFIX}${projectTexPath}`,
      JSON.stringify(comments),
    );
  } catch {
    // Quota localStorage plein
  }
  return comments.length;
}
