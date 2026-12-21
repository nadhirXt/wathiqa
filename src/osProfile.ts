/**
 * Détection légère du système hôte côté interface et normalisation des chemins Windows
 * (retrait du préfixe verbatim `\\?\` / `\\?\UNC\`).
 */

export type HostOs = "windows" | "macos" | "linux";

export function detectHostOs(): HostOs {
  if (typeof navigator === "undefined") {
    return "linux";
  }
  const ua = `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`.toLowerCase();
  if (ua.includes("win")) {
    return "windows";
  }
  if (ua.includes("mac") || ua.includes("darwin")) {
    return "macos";
  }
  return "linux";
}

export function getModKeyLabel(os: HostOs = detectHostOs()): string {
  return os === "macos" ? "⌘" : "Ctrl";
}

export function stripWindowsVerbatimPrefix(raw: string): string {
  if (raw.startsWith("\\\\?\\UNC\\")) {
    return `\\\\${raw.slice(8)}`;
  }
  if (raw.startsWith("\\\\?\\")) {
    return raw.slice(4);
  }
  if (raw.startsWith("//?/UNC/")) {
    return `//${raw.slice(8)}`;
  }
  if (raw.startsWith("//?/")) {
    return raw.slice(4);
  }
  return raw;
}
