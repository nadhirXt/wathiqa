import { invoke } from "@tauri-apps/api/core";

export type BundlePreset = "overleaf" | "arxiv";

export interface BundleFileItem {
  relativePath: string;
  kind: string;
  sizeBytes: number;
}

export interface BundlePreview {
  masterFile: string;
  preset: BundlePreset;
  files: BundleFileItem[];
  warnings: string[];
  totalBytes: number;
}

export async function previewProjectBundle(params: {
  masterTexPath: string;
  preset: BundlePreset;
}): Promise<BundlePreview> {
  return invoke<BundlePreview>("preview_project_bundle", {
    masterTexPath: params.masterTexPath,
    preset: params.preset,
  });
}

export async function exportProjectZipBytes(params: {
  masterTexPath: string;
  preset: BundlePreset;
}): Promise<Uint8Array> {
  const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
    "export_project_zip",
    {
      masterTexPath: params.masterTexPath,
      preset: params.preset,
    },
  );
  if (raw instanceof Uint8Array) return new Uint8Array(raw);
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return new Uint8Array(raw);
}
