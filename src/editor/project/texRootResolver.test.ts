import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  basenameOf,
  dirnameOf,
  hasUncommentedDocumentClass,
  isFileInProjectDir,
  normalizeFsPath,
  parseTexRootDirective,
  relativePathWithinDir,
  resolveRelativeTexPath,
  resolveSyncTexTargetPath,
  resolveTexRoot,
  sameFsPath,
} from "./texRootResolver.ts";

describe("texRootResolver (Lot P1 — multi-fichiers & % !TEX root)", () => {
  it("parse les directives % !TEX root et % !TeX TS-root avec guillemets et espaces", () => {
    assert.equal(
      parseTexRootDirective("% !TEX root = ../main.tex\n\\chapter{Intro}"),
      "../main.tex",
    );
    assert.equal(
      parseTexRootDirective('% !TeX TS-root = "thesis.tex"\n'),
      "thesis.tex",
    );
    assert.equal(
      parseTexRootDirective("% !tex root = 'sub/rapport'\n"),
      "sub/rapport",
    );
    assert.equal(
      parseTexRootDirective("\\chapter{Sans directive}\n% !TEX root = late.tex"),
      "late.tex",
    );
    assert.equal(parseTexRootDirective("\\documentclass{article}"), null);
    assert.equal(parseTexRootDirective("% !TEX root =   \n"), null);
  });

  it("détecte \\documentclass uniquement lorsqu'il n'est pas commenté", () => {
    assert.equal(
      hasUncommentedDocumentClass("% \\documentclass{article}\n\\section{A}"),
      false,
    );
    assert.equal(
      hasUncommentedDocumentClass("\\documentclass[12pt,a4paper]{report}\n\\begin{document}"),
      true,
    );
    assert.equal(
      hasUncommentedDocumentClass("\\begin{document}\n\\documentclass{article}"),
      false,
    );
    assert.equal(
      hasUncommentedDocumentClass("%% header\n\\documentclass{book}"),
      true,
    );
  });

  it("normalise, résout les chemins relatifs et ajoute .tex si absent", () => {
    assert.equal(normalizeFsPath("/a/b/../c/./main.tex"), "/a/c/main.tex");
    assert.equal(dirnameOf("/thesis/chapters/ch1.tex"), "/thesis/chapters");
    assert.equal(basenameOf("/thesis/chapters/ch1.tex"), "ch1.tex");
    assert.equal(
      resolveRelativeTexPath("/thesis/chapters/ch1.tex", "../main.tex"),
      "/thesis/main.tex",
    );
    assert.equal(
      resolveRelativeTexPath("/thesis/chapters/ch1.tex", "../main"),
      "/thesis/main.tex",
    );
    assert.equal(sameFsPath("C:\\Docs\\main.tex", "c:/docs/main.tex"), true);
    assert.equal(sameFsPath("/Docs/main.tex", "/docs/main.tex"), false);
  });

  it("respecte strictement la cascade : directive > épinglé > actif autonome > scan > fallback", () => {
    const childContent = "% !TEX root = ../main.tex\n\\chapter{Un}";

    // 1. Directive gagne sur pinned
    const r1 = resolveTexRoot({
      activePath: "/proj/chapters/ch1.tex",
      activeContent: childContent,
      pinnedRootPath: "/proj/other.tex",
    });
    assert.equal(r1.source, "magic_comment");
    assert.equal(r1.path, "/proj/main.tex");
    assert.equal(r1.missingDocumentClassWarning, false);

    // 2. Pinned gagne sur actif autonome
    const r2 = resolveTexRoot({
      activePath: "/proj/chapters/ch1.tex",
      activeContent: "\\documentclass{article}\n\\begin{document}Hi",
      pinnedRootPath: "/proj/these.tex",
    });
    assert.equal(r2.source, "pinned");
    assert.equal(r2.path, "/proj/these.tex");

    // 3. Fichier actif autonome
    const r3 = resolveTexRoot({
      activePath: "/proj/solo.tex",
      activeContent: "\\documentclass{article}\n\\begin{document}Hi",
    });
    assert.equal(r3.source, "current_file");
    assert.equal(r3.path, "/proj/solo.tex");
    assert.equal(r3.hasDocumentClass, true);
    assert.equal(r3.missingDocumentClassWarning, false);

    // 4. Scan projet : main.tex prioritaire devant these.tex et notes.tex
    const r4 = resolveTexRoot({
      activePath: "/proj/chapters/ch1.tex",
      activeContent: "\\chapter{Un}\nTexte",
      openTabs: [
        { path: "/proj/notes.tex", hasDocumentClass: true },
        { path: "/proj/these.tex", hasDocumentClass: true },
        { path: "/unrelated/main.tex", hasDocumentClass: true },
      ],
      projectCandidates: [{ path: "/proj/main.tex", hasDocumentClass: true }],
    });
    assert.equal(r4.source, "project_scan");
    assert.equal(r4.path, "/proj/main.tex");
    assert.equal(r4.hasDocumentClass, true);

    // 5. Fallback avec avertissement
    const r5 = resolveTexRoot({
      activePath: "/proj/orphan.tex",
      activeContent: "\\section{Orphelin}",
    });
    assert.equal(r5.source, "current_file");
    assert.equal(r5.path, "/proj/orphan.tex");
    assert.equal(r5.hasDocumentClass, false);
    assert.equal(r5.missingDocumentClassWarning, true);
  });

  it("calcule relativePathWithinDir, isFileInProjectDir et remappe SyncTeX", () => {
    assert.equal(
      relativePathWithinDir("/proj", "/proj/chapters/ch1.tex"),
      "chapters/ch1.tex",
    );
    assert.equal(relativePathWithinDir("/proj", "/proj-other/ch1.tex"), null);
    assert.equal(isFileInProjectDir("/proj", "/proj/chapters/ch1.tex"), true);
    assert.equal(isFileInProjectDir("/proj", "/elsewhere/ch1.tex"), false);

    assert.equal(
      resolveSyncTexTargetPath(
        "/proj/.wathiqa/cache/build/main_live.tex",
        "/proj/main.tex",
      ),
      "/proj/main.tex",
    );
    assert.equal(
      resolveSyncTexTargetPath(
        "/proj/.wathiqa/cache/build/chapters/ch1.tex",
        "/proj/main.tex",
      ),
      "/proj/chapters/ch1.tex",
    );
    assert.equal(
      resolveSyncTexTargetPath("/proj/chapters/ch2.tex", "/proj/main.tex"),
      "/proj/chapters/ch2.tex",
    );
  });
});
