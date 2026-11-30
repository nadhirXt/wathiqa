import { createHash } from "node:crypto";

const HEADER_REGEX =
  /^% Généré par Wathiqa — source : (.+)\n% wathiqa-hash: sha256:([0-9a-f]{64})\n/;

export interface GeneratedHeaderCheck {
  hasHeader: boolean;
  sourcePath: string | null;
  expectedHash: string | null;
  actualHash: string;
  isUntouched: boolean;
}

export function computeContentHash(body: string): string {
  const normalized = body.replace(/\r\n/g, "\n");
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function wrapGeneratedLatex(sourcePath: string, latexBody: string): string {
  const normalizedBody = latexBody.replace(/\r\n/g, "\n");
  const digest = computeContentHash(normalizedBody);
  return `% Généré par Wathiqa — source : ${sourcePath}\n% wathiqa-hash: sha256:${digest}\n${normalizedBody}`;
}

export function verifyGeneratedLatex(fileContent: string): GeneratedHeaderCheck {
  const normalized = fileContent.replace(/\r\n/g, "\n");
  const match = HEADER_REGEX.exec(normalized);
  if (!match) {
    return {
      hasHeader: false,
      sourcePath: null,
      expectedHash: null,
      actualHash: computeContentHash(normalized),
      isUntouched: false,
    };
  }
  const sourcePath = match[1] ?? null;
  const expectedHash = match[2] ?? null;
  const body = normalized.slice(match[0].length);
  const actualHash = computeContentHash(body);
  return {
    hasHeader: true,
    sourcePath,
    expectedHash,
    actualHash,
    isUntouched: expectedHash === actualHash,
  };
}
