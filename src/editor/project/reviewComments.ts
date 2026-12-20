export interface CommentReply {
  id: string;
  author: string;
  body: string;
  createdAtMs: number;
}

export interface ReviewComment {
  id: string;
  relativeFile: string;
  line: number;
  quote: string;
  author: string;
  body: string;
  resolved: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  replies: CommentReply[];
}

export type CommentStatusFilter = "all" | "open" | "resolved";

let idCounter = 1;
function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${idCounter++}`;
}

export function createReviewComment(params: {
  relativeFile: string;
  line: number;
  quote: string;
  author: string;
  body: string;
}): ReviewComment {
  const now = Date.now();
  return {
    id: makeId("cmt"),
    relativeFile: params.relativeFile.replace(/\\/g, "/"),
    line: Math.max(1, Math.round(params.line)),
    quote: params.quote.trim().slice(0, 140),
    author: params.author.trim() || "Relecteur",
    body: params.body.trim(),
    resolved: false,
    createdAtMs: now,
    updatedAtMs: now,
    replies: [],
  };
}

export function addCommentReply(
  comments: readonly ReviewComment[],
  commentId: string,
  params: { author: string; body: string },
): ReviewComment[] {
  const cleanBody = params.body.trim();
  if (!cleanBody) return [...comments];
  const now = Date.now();
  return comments.map((c) => {
    if (c.id !== commentId) return c;
    return {
      ...c,
      updatedAtMs: now,
      replies: [
        ...c.replies,
        {
          id: makeId("rep"),
          author: params.author.trim() || "Auteur",
          body: cleanBody,
          createdAtMs: now,
        },
      ],
    };
  });
}

export function toggleCommentResolved(
  comments: readonly ReviewComment[],
  commentId: string,
): ReviewComment[] {
  const now = Date.now();
  return comments.map((c) =>
    c.id === commentId ? { ...c, resolved: !c.resolved, updatedAtMs: now } : c,
  );
}

export function deleteReviewComment(
  comments: readonly ReviewComment[],
  commentId: string,
): ReviewComment[] {
  return comments.filter((c) => c.id !== commentId);
}

export function filterReviewComments(
  comments: readonly ReviewComment[],
  filter: { status: CommentStatusFilter; relativeFile?: string | null },
): ReviewComment[] {
  const targetFile = filter.relativeFile
    ? filter.relativeFile.replace(/\\/g, "/")
    : null;
  return comments
    .filter((c) => {
      if (filter.status === "open" && c.resolved) return false;
      if (filter.status === "resolved" && !c.resolved) return false;
      if (targetFile && c.relativeFile !== targetFile) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.relativeFile !== b.relativeFile) {
        return a.relativeFile.localeCompare(b.relativeFile);
      }
      return a.line - b.line || a.createdAtMs - b.createdAtMs;
    });
}

export function countOpenComments(
  comments: readonly ReviewComment[],
  relativeFile?: string | null,
): number {
  return filterReviewComments(comments, { status: "open", relativeFile }).length;
}

/**
 * Ré-ancre la ligne d'un commentaire si du texte a été inséré/supprimé avant lui.
 * Cherche d'abord dans une fenêtre ±30 lignes autour de la ligne enregistrée, puis partout.
 */
export function resolveCommentLine(
  comment: Pick<ReviewComment, "line" | "quote">,
  docContent: string,
): number {
  if (!docContent) return Math.max(1, comment.line);
  const lines = docContent.replace(/\r\n/g, "\n").split("\n");
  const clamped = Math.max(1, Math.min(lines.length, comment.line));
  const needle = comment.quote.trim();
  if (!needle) return clamped;

  if ((lines[clamped - 1] ?? "").includes(needle)) {
    return clamped;
  }

  let bestLine = -1;
  let bestDist = Number.MAX_SAFE_INTEGER;
  const start = Math.max(0, clamped - 31);
  const end = Math.min(lines.length - 1, clamped + 29);
  for (let i = start; i <= end; i++) {
    if ((lines[i] ?? "").includes(needle)) {
      const dist = Math.abs(i + 1 - clamped);
      if (dist < bestDist) {
        bestDist = dist;
        bestLine = i + 1;
      }
    }
  }
  if (bestLine !== -1) return bestLine;

  for (let i = 0; i < lines.length; i++) {
    if ((lines[i] ?? "").includes(needle)) {
      return i + 1;
    }
  }
  return clamped;
}
