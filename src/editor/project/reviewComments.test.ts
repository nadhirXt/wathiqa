import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addCommentReply,
  countOpenComments,
  createReviewComment,
  deleteReviewComment,
  filterReviewComments,
  resolveCommentLine,
  toggleCommentResolved,
} from "./reviewComments.ts";

describe("reviewComments (Lot F2 — Commentaires de relecture)", () => {
  it("gère création, réponse, résolution, filtrage et suppression", () => {
    const c1 = createReviewComment({
      relativeFile: "main.tex",
      line: 10,
      quote: "Introduction",
      author: "Encadrant",
      body: "Clarifier la problématique.",
    });
    const c2 = createReviewComment({
      relativeFile: "chapters/ch1.tex",
      line: 4,
      quote: "Théorème 1",
      author: "Co-auteur",
      body: "Vérifier l'hypothèse.",
    });

    let list = [c1, c2];
    assert.equal(countOpenComments(list), 2);
    assert.equal(countOpenComments(list, "main.tex"), 1);

    list = addCommentReply(list, c1.id, { author: "Auteur", body: "Corrigé." });
    assert.equal(list.find((c) => c.id === c1.id)?.replies.length, 1);

    list = toggleCommentResolved(list, c1.id);
    assert.equal(countOpenComments(list), 1);
    assert.equal(
      filterReviewComments(list, { status: "resolved" }).length,
      1,
    );
    assert.equal(
      filterReviewComments(list, { status: "open", relativeFile: "chapters/ch1.tex" }).length,
      1,
    );

    list = deleteReviewComment(list, c2.id);
    assert.equal(list.length, 1);
  });

  it("ré-ancre un commentaire quand des lignes ont été insérées au-dessus", () => {
    const comment = { line: 2, quote: "Résultat clé de la thèse" };
    const shifted = "\n\n\n\nRésultat clé de la thèse\nSuite";
    assert.equal(resolveCommentLine(comment, shifted), 5);

    const far = `${"ligne neutre\n".repeat(50)}Résultat clé de la thèse\n`;
    assert.equal(resolveCommentLine(comment, far), 51);

    assert.equal(resolveCommentLine({ line: 3, quote: "disparu" }, "a\nb\nc\nd"), 3);
  });
});
