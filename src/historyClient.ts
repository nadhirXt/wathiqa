import { invoke } from "@tauri-apps/api/core";
import { normalizeFsPath } from "./editor/project/texRootResolver.ts";
import { isTauriRuntime } from "./fsClient.ts";

export type SnapshotKind = "autosave" | "save" | "manual" | "pre_restore";

export interface HistorySnapshotMeta {
  id: string;
  filePath: string;
  fileName: string;
  createdAtMs: number;
  label: string | null;
  kind: SnapshotKind;
  sha256: string;
  bytes: number;
  lineCount: number;
}

export interface RecoveryDraft {
  key: string;
  path: string;
  fileName: string;
  content: string;
  updatedAtMs: number;
}

const RECOVERY_STORAGE_KEY = "wathiqa.recoveryDrafts";
const MAX_RECOVERY_DRAFTS = 10;
const MAX_DRAFT_BYTES = 2 * 1024 * 1024;

// Fallback mémoire simple hors Tauri (mode navigateur / dev Vite pur)
const memoryHistory = new Map<
  string,
  Array<{ meta: HistorySnapshotMeta; content: string }>
>();

export async function saveHistorySnapshot(params: {
  filePath: string;
  content: string;
  kind: SnapshotKind;
  label?: string | null;
}): Promise<HistorySnapshotMeta | null> {
  if (!params.filePath.trim()) return null;
  if (isTauriRuntime()) {
    return invoke<HistorySnapshotMeta>("save_history_snapshot", {
      filePath: params.filePath,
      content: params.content,
      kind: params.kind,
      label: params.label ?? null,
    });
  }
  const key = normalizeFsPath(params.filePath);
  const bucket = memoryHistory.get(key) ?? [];
  const meta: HistorySnapshotMeta = {
    id: `${Date.now()}-${params.kind}-${Math.floor(Math.random() * 1e6)}`,
    filePath: key,
    fileName: key.split("/").pop() ?? "document.tex",
    createdAtMs: Date.now(),
    label: params.label?.trim() || null,
    kind: params.kind,
    sha256: "mem",
    bytes: params.content.length,
    lineCount: params.content.split("\n").length,
  };
  bucket.unshift({ meta, content: params.content });
  memoryHistory.set(key, bucket.slice(0, 40));
  return meta;
}

export async function listHistorySnapshots(
  filePath: string,
): Promise<HistorySnapshotMeta[]> {
  if (!filePath.trim()) return [];
  if (isTauriRuntime()) {
    return invoke<HistorySnapshotMeta[]>("list_history_snapshots", {
      filePath,
    });
  }
  const key = normalizeFsPath(filePath);
  return (memoryHistory.get(key) ?? []).map((x) => x.meta);
}

export async function readHistorySnapshot(
  filePath: string,
  snapshotId: string,
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("read_history_snapshot", {
      filePath,
      snapshotId,
    });
  }
  const key = normalizeFsPath(filePath);
  const hit = (memoryHistory.get(key) ?? []).find(
    (x) => x.meta.id === snapshotId,
  );
  if (!hit) {
    throw new Error(`Snapshot introuvable : ${snapshotId}`);
  }
  return hit.content;
}

export async function deleteHistorySnapshot(
  filePath: string,
  snapshotId: string,
): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>("delete_history_snapshot", {
      filePath,
      snapshotId,
    });
  }
  const key = normalizeFsPath(filePath);
  const prev = memoryHistory.get(key) ?? [];
  const next = prev.filter((x) => x.meta.id !== snapshotId);
  memoryHistory.set(key, next);
  return next.length < prev.length;
}

function draftKeyForPath(filePath: string): string {
  const norm = normalizeFsPath(filePath);
  return norm || "__unsaved__";
}

function readAllDrafts(): Record<string, RecoveryDraft> {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllDrafts(map: Record<string, RecoveryDraft>): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Quota localStorage plein ou indisponible
  }
}

export function saveRecoveryDraft(params: {
  path: string;
  fileName: string;
  content: string;
}): void {
  if (params.content.length > MAX_DRAFT_BYTES) return;
  const key = draftKeyForPath(params.path);
  const all = readAllDrafts();
  all[key] = {
    key,
    path: params.path,
    fileName: params.fileName,
    content: params.content,
    updatedAtMs: Date.now(),
  };
  const ordered = Object.values(all)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_RECOVERY_DRAFTS);
  const trimmed: Record<string, RecoveryDraft> = {};
  for (const item of ordered) {
    trimmed[item.key] = item;
  }
  writeAllDrafts(trimmed);
}

export function loadRecoveryDraft(filePath: string): RecoveryDraft | null {
  const key = draftKeyForPath(filePath);
  const all = readAllDrafts();
  return all[key] ?? null;
}

export function clearRecoveryDraft(filePath: string): void {
  const key = draftKeyForPath(filePath);
  const all = readAllDrafts();
  if (!(key in all)) return;
  delete all[key];
  writeAllDrafts(all);
}
