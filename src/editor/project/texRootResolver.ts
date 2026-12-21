import { stripWindowsVerbatimPrefix } from "../../osProfile.ts";

/**
 * Résolution déterministe du document maître LaTeX (`% !TEX root = ...`) et utilitaires
 * de chemins POSIX/Windows purs TypeScript (sans dépendance `node:path`).
 */

export type TexRootSource =
  | "magic_comment"
  | "pinned"
  | "project_scan"
  | "current_file";

export interface TexRootCandidate {
  path: string;
  content?: string;
  hasDocumentClass?: boolean;
}

export interface ResolvedTexRoot {
  path: string;
  source: TexRootSource;
  hasDocumentClass: boolean;
  missingDocumentClassWarning: boolean;
}

export interface ResolveTexRootParams {
  activePath: string;
  activeContent: string;
  pinnedRootPath?: string | null;
  openTabs?: readonly TexRootCandidate[];
  projectCandidates?: readonly TexRootCandidate[];
}

const PREFERRED_MASTER_NAMES = [
  "main.tex",
  "these.tex",
  "memoire.tex",
  "report.tex",
  "rapport.tex",
  "master.tex",
  "root.tex",
] as const;

const WINDOWS_DRIVE_RE = /^[a-zA-Z]:\//;

function isAbsoluteFsPath(p: string): boolean {
  return p.startsWith("/") || WINDOWS_DRIVE_RE.test(p);
}

/**
 * Normalise un chemin (`\` -> `/`, résolution de `.` et `..`, retrait du `/` final sauf racine).
 */
export function normalizeFsPath(rawPath: string): string {
  const trimmed = stripWindowsVerbatimPrefix(rawPath.trim());
  if (!trimmed) return "";

  const slashed = trimmed.replace(/\\/g, "/");
  let prefix = "";
  let rest = slashed;

  const driveMatch = /^([a-zA-Z]:)\/(.*)$/.exec(slashed);
  if (driveMatch) {
    prefix = `${driveMatch[1]}/`;
    rest = driveMatch[2] ?? "";
  } else if (slashed.startsWith("/")) {
    prefix = "/";
    rest = slashed.slice(1);
  }

  const stack: string[] = [];
  for (const part of rest.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else if (!prefix) {
        stack.push("..");
      }
      continue;
    }
    stack.push(part);
  }

  const joined = `${prefix}${stack.join("/")}`;
  if (!joined) return "";
  if (joined === "/" || /^[a-zA-Z]:\/$/.test(joined)) return joined;
  return joined.replace(/\/+$/, "");
}

/**
 * Retourne le dossier parent normalisé (ou `""` si aucun dossier parent).
 */
export function dirnameOf(filePath: string): string {
  const normalized = normalizeFsPath(filePath);
  if (!normalized || normalized === "/" || /^[a-zA-Z]:\/$/.test(normalized)) {
    return normalized;
  }
  const idx = normalized.lastIndexOf("/");
  if (idx < 0) return "";
  if (idx === 0) return "/";
  if (idx === 2 && /^[a-zA-Z]:/.test(normalized)) {
    return `${normalized.slice(0, 2)}/`;
  }
  return normalized.slice(0, idx);
}

/**
 * Retourne le nom de fichier final.
 */
export function basenameOf(filePath: string): string {
  const normalized = normalizeFsPath(filePath);
  if (!normalized) return "";
  if (normalized === "/" || /^[a-zA-Z]:\/$/.test(normalized)) return normalized;
  const idx = normalized.lastIndexOf("/");
  return idx < 0 ? normalized : normalized.slice(idx + 1);
}

/**
 * Compare deux chemins normalisés (insensible à la casse uniquement pour les chemins Windows `C:/...`).
 */
export function sameFsPath(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a || !b) return false;
  const na = normalizeFsPath(a);
  const nb = normalizeFsPath(b);
  if (!na || !nb) return false;
  if (WINDOWS_DRIVE_RE.test(na) && WINDOWS_DRIVE_RE.test(nb)) {
    return na.toLowerCase() === nb.toLowerCase();
  }
  return na === nb;
}

/**
 * Résout une cible relative ou absolue depuis un fichier `.tex`, en ajoutant `.tex` si aucune extension.
 */
export function resolveRelativeTexPath(
  fromFilePath: string,
  target: string,
): string {
  const cleanTarget = target.trim().replace(/\\/g, "/");
  if (!cleanTarget) return "";

  const base = isAbsoluteFsPath(cleanTarget)
    ? normalizeFsPath(cleanTarget)
    : (() => {
        const parent = dirnameOf(fromFilePath);
        if (!parent) return normalizeFsPath(cleanTarget);
        const sep = parent.endsWith("/") ? "" : "/";
        return normalizeFsPath(`${parent}${sep}${cleanTarget}`);
      })();

  if (!base) return "";
  const lastSegment = basenameOf(base);
  if (lastSegment && !lastSegment.includes(".")) {
    return `${base}.tex`;
  }
  return base;
}

/**
 * Si `filePath` est strictement à l'intérieur de `dirPath`, retourne son chemin relatif POSIX.
 */
export function relativePathWithinDir(
  dirPath: string,
  filePath: string,
): string | null {
  const normDir = normalizeFsPath(dirPath);
  const normFile = normalizeFsPath(filePath);
  if (!normDir || !normFile) return null;

  const isWin = WINDOWS_DRIVE_RE.test(normDir) && WINDOWS_DRIVE_RE.test(normFile);
  const cmpDir = isWin ? normDir.toLowerCase() : normDir;
  const cmpFile = isWin ? normFile.toLowerCase() : normFile;

  const prefix = cmpDir.endsWith("/") ? cmpDir : `${cmpDir}/`;
  if (!cmpFile.startsWith(prefix) || cmpFile.length <= prefix.length) {
    return null;
  }
  return normFile.slice(prefix.length);
}

/**
 * Indique si `filePath` appartient strictement au dossier projet `projectDir`.
 */
export function isFileInProjectDir(projectDir: string, filePath: string): boolean {
  return relativePathWithinDir(projectDir, filePath) !== null;
}

function stripTexExtension(fileName: string): string {
  return fileName.replace(/\.tex$/i, "");
}

/**
 * Remappe un chemin retourné par SyncTeX depuis `<masterDir>/.wathiqa/cache/build/...`
 * vers le vrai fichier source dans `<masterDir>/...`.
 */
export function resolveSyncTexTargetPath(
  returnedPath: string,
  masterPath: string | null,
): string {
  const normalizedReturned = normalizeFsPath(returnedPath);
  if (!normalizedReturned || !masterPath) return normalizedReturned;

  const normMaster = normalizeFsPath(masterPath);
  const masterDir = dirnameOf(normMaster);
  if (!masterDir) return normalizedReturned;

  const buildDir = normalizeFsPath(`${masterDir}/.wathiqa/cache/build`);
  const relInBuild = relativePathWithinDir(buildDir, normalizedReturned);
  if (!relInBuild) return normalizedReturned;

  const masterStem = stripTexExtension(basenameOf(normMaster));
  const sanitizedStem = masterStem
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/^_+|_+$/g, "") || "wathiqa_job";

  const isMasterFile =
    relInBuild === `${masterStem}.tex` ||
    relInBuild === `${masterStem}_live.tex` ||
    relInBuild === `${sanitizedStem}.tex` ||
    relInBuild === `${sanitizedStem}_live.tex`;

  if (isMasterFile) {
    return normMaster;
  }

  return normalizeFsPath(`${masterDir}/${relInBuild}`);
}

/**
 * Extrait la cible d'une directive `% !TEX root = ...` ou `% !TeX TS-root = ...`
 * dans les 25 premières lignes du document.
 */
export function parseTexRootDirective(source: string): string | null {
  if (!source) return null;
  const lines = source.split(/\r?\n/);
  const limit = Math.min(lines.length, 25);
  for (let i = 0; i < limit; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed.startsWith("%")) continue;
    const match = /^%\s*!tex\s+(?:ts-)?root\s*=\s*(.+)$/i.exec(trimmed);
    if (!match?.[1]) continue;
    let target = match[1].trim();
    if (
      (target.startsWith('"') && target.endsWith('"')) ||
      (target.startsWith("'") && target.endsWith("'"))
    ) {
      target = target.slice(1, -1).trim();
    }
    if (target.length > 0) {
      return target;
    }
  }
  return null;
}

/**
 * Détecte la présence d'un `\documentclass` non commenté (avant `\begin{document}` si présent).
 */
export function hasUncommentedDocumentClass(source: string): boolean {
  if (!source) return false;
  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const uncommented = rawLine.replace(/(?<!\\)%.*$/, "");
    if (/\\documentclass(?:\s*\[[^\]]*\])?\s*\{/.test(uncommented)) {
      return true;
    }
    if (/\\begin\s*\{\s*document\s*\}/.test(uncommented)) {
      return false;
    }
  }
  return false;
}

function findCandidateByPath(
  targetPath: string,
  candidates: readonly TexRootCandidate[],
): TexRootCandidate | undefined {
  return candidates.find((c) => sameFsPath(c.path, targetPath));
}

function candidateHasDocumentClass(
  candidate: TexRootCandidate | undefined,
  fallback: boolean,
): boolean {
  if (!candidate) return fallback;
  if (typeof candidate.hasDocumentClass === "boolean") {
    return candidate.hasDocumentClass;
  }
  if (typeof candidate.content === "string") {
    return hasUncommentedDocumentClass(candidate.content);
  }
  return fallback;
}

function mergeCandidates(
  openTabs: readonly TexRootCandidate[],
  projectCandidates: readonly TexRootCandidate[],
): TexRootCandidate[] {
  const merged: TexRootCandidate[] = [];
  for (const item of [...openTabs, ...projectCandidates]) {
    const norm = normalizeFsPath(item.path);
    if (!norm) continue;
    const existingIdx = merged.findIndex((c) => sameFsPath(c.path, norm));
    if (existingIdx === -1) {
      merged.push({ ...item, path: norm });
    } else {
      const prev = merged[existingIdx]!;
      merged[existingIdx] = {
        path: prev.path,
        content: prev.content ?? item.content,
        hasDocumentClass:
          typeof prev.hasDocumentClass === "boolean"
            ? prev.hasDocumentClass
            : item.hasDocumentClass,
      };
    }
  }
  return merged;
}

function ancestorDistance(candidatePath: string, activePath: string): number | null {
  const candDir = dirnameOf(candidatePath);
  const activeDir = dirnameOf(activePath);
  if (!candDir || !activeDir) return null;
  if (sameFsPath(candDir, activeDir)) return 0;
  const rel = relativePathWithinDir(candDir, activePath);
  if (!rel) return null;
  // Number of directory levels above activePath
  return rel.split("/").length - 1;
}

export function scoreMasterFileName(fileName: string): number {
  const lower = fileName.toLowerCase();
  const idx = PREFERRED_MASTER_NAMES.indexOf(
    lower as (typeof PREFERRED_MASTER_NAMES)[number],
  );
  return idx === -1 ? PREFERRED_MASTER_NAMES.length : idx;
}

/**
 * Résout le document maître selon la cascade déterministe :
 * 1. Directive `% !TEX root = ...`
 * 2. Fichier maître épinglé manuellement
 * 3. Fichier actif si `\documentclass` présent
 * 4. Scan du projet (`openTabs` + `projectCandidates`)
 * 5. Fallback fichier actif (avec alerte `missingDocumentClassWarning: true`)
 */
export function resolveTexRoot(params: ResolveTexRootParams): ResolvedTexRoot {
  const activePath = normalizeFsPath(params.activePath);
  const activeContent = params.activeContent;
  const allCandidates = mergeCandidates(
    params.openTabs ?? [],
    params.projectCandidates ?? [],
  );

  // 1. Directive magique % !TEX root
  const directive = parseTexRootDirective(activeContent);
  if (directive && (activePath || isAbsoluteFsPath(directive.replace(/\\/g, "/")))) {
    const resolvedPath = resolveRelativeTexPath(activePath, directive);
    if (resolvedPath) {
      const matched = sameFsPath(resolvedPath, activePath)
        ? { path: activePath, content: activeContent }
        : findCandidateByPath(resolvedPath, allCandidates);
      const hasDocClass = candidateHasDocumentClass(matched, true);
      return {
        path: resolvedPath,
        source: "magic_comment",
        hasDocumentClass: hasDocClass,
        missingDocumentClassWarning: false,
      };
    }
  }

  // 2. Fichier maître épinglé manuellement
  const pinnedNorm = params.pinnedRootPath
    ? normalizeFsPath(params.pinnedRootPath)
    : "";
  if (pinnedNorm) {
    const hasDocClass = sameFsPath(pinnedNorm, activePath)
      ? hasUncommentedDocumentClass(activeContent)
      : candidateHasDocumentClass(
          findCandidateByPath(pinnedNorm, allCandidates),
          true,
        );
    return {
      path: pinnedNorm,
      source: "pinned",
      hasDocumentClass: hasDocClass,
      missingDocumentClassWarning: !hasDocClass,
    };
  }

  // 3. Fichier actif autonome
  if (hasUncommentedDocumentClass(activeContent)) {
    return {
      path: activePath,
      source: "current_file",
      hasDocumentClass: true,
      missingDocumentClassWarning: false,
    };
  }

  // 4. Scan léger du projet
  const scored: Array<{
    candidate: TexRootCandidate;
    nameScore: number;
    distance: number;
  }> = [];

  for (const cand of allCandidates) {
    if (activePath && sameFsPath(cand.path, activePath)) continue;
    const isRoot = candidateHasDocumentClass(cand, false);
    if (!isRoot) continue;
    const dist = activePath ? ancestorDistance(cand.path, activePath) : 0;
    if (dist === null) continue;
    scored.push({
      candidate: cand,
      nameScore: scoreMasterFileName(basenameOf(cand.path)),
      distance: dist,
    });
  }

  if (scored.length > 0) {
    scored.sort((a, b) => {
      if (a.nameScore !== b.nameScore) return a.nameScore - b.nameScore;
      if (a.distance !== b.distance) return a.distance - b.distance;
      return a.candidate.path.localeCompare(b.candidate.path);
    });
    return {
      path: scored[0]!.candidate.path,
      source: "project_scan",
      hasDocumentClass: true,
      missingDocumentClassWarning: false,
    };
  }

  // 5. Fallback : fichier courant sans \documentclass
  return {
    path: activePath,
    source: "current_file",
    hasDocumentClass: false,
    missingDocumentClassWarning: true,
  };
}
