import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  ACRONYMS_BLOCK_BEGIN,
  ACRONYMS_BLOCK_END,
  countAcronymUsagesInLatex,
  escapeLatexAcronymValue,
  formatAcronymUsageSnippet,
  parseAcronymsFromLatex,
  serializeAcronymBlock,
  upsertAcronymsInLatex,
} from "./transpileGlossary.ts";

test("parseAcronymsFromLatex and serializeAcronymBlock round-trip cleanly", () => {
  const tex = [
    "\\begin{acronym}[API]",
    "  \\acro{IA}[IA]{Intelligence Artificielle}",
    "  \\acro{API}{Application \\& Programming \\emph{Interface}}",
    "  \\acroplural{API}{Application Programming Interfaces}",
    "  % \\acro{IGNORED}[IG]{Ignored Commented Entry}",
    "\\end{acronym}",
  ].join("\n");

  const parsed = parseAcronymsFromLatex(tex);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    key: "IA",
    short: "IA",
    long: "Intelligence Artificielle",
  });
  assert.equal(parsed[1].key, "API");
  assert.equal(parsed[1].short, "API");
  assert.equal(parsed[1].long, "Application \\& Programming \\emph{Interface}");
  assert.equal(parsed[1].plural, "Application Programming Interfaces");

  const serialized = serializeAcronymBlock(parsed, {
    sectionTitle: "Acronymes & Sigles",
    sortAlphabetically: true,
  });
  assert.ok(serialized.includes(ACRONYMS_BLOCK_BEGIN));
  assert.ok(serialized.includes(ACRONYMS_BLOCK_END));
  assert.ok(serialized.includes("\\section*{Acronymes \\& Sigles}"));
  assert.equal(escapeLatexAcronymValue("R&D 100% \\& OK"), "R\\&D 100\\% \\& OK");

  const reparsed = parseAcronymsFromLatex(serialized);
  assert.equal(reparsed.length, 2);
  assert.equal(reparsed[0].key, "API");
  assert.equal(reparsed[1].key, "IA");
});

test("upsertAcronymsInLatex is idempotent and respects anchors and removal", () => {
  const baseDoc = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\maketitle",
    "\\tableofcontents",
    "\\section{Intro}",
    "Utilisation de \\ac{IA} et \\acs{API}.",
    "\\end{document}",
    "",
  ].join("\n");

  const entries = [
    { key: "IA", short: "IA", long: "Intelligence Artificielle" },
    { key: "API", short: "API", long: "Application Programming Interface" },
  ];

  const once = upsertAcronymsInLatex(baseDoc, entries, {
    sectionTitle: "Liste des acronymes",
    printOnlyUsed: true,
    sortAlphabetically: true,
  });
  assert.ok(once.includes("\\usepackage[printonlyused]{acronym}"));
  assert.ok(once.indexOf("\\tableofcontents") < once.indexOf(ACRONYMS_BLOCK_BEGIN));

  const twice = upsertAcronymsInLatex(once, entries, {
    sectionTitle: "Liste des acronymes",
    printOnlyUsed: true,
    sortAlphabetically: true,
  });
  assert.equal(twice, once);

  const allShown = upsertAcronymsInLatex(once, entries, {
    sectionTitle: "Liste des acronymes",
    printOnlyUsed: false,
    sortAlphabetically: true,
  });
  assert.ok(allShown.includes("\\usepackage{acronym}"));
  assert.equal(allShown.includes("[printonlyused]"), false);

  const removed = upsertAcronymsInLatex(once, []);
  assert.equal(removed.includes(ACRONYMS_BLOCK_BEGIN), false);
  assert.equal(removed.includes("\\begin{acronym}"), false);
});

test("countAcronymUsagesInLatex and formatAcronymUsageSnippet work accurately", () => {
  const tex = [
    "\\documentclass{article}",
    "\\begin{document}",
    "First \\ac{IA}, then \\acs{IA}, plus \\acl{API}, \\acf{API}, and \\acp{GPU}.",
    "% \\ac{IA} ignored in comment",
    "\\end{document}",
  ].join("\n");

  const counts = countAcronymUsagesInLatex(tex);
  assert.deepEqual(counts, { IA: 2, API: 2, GPU: 1 });
  assert.equal(formatAcronymUsageSnippet("IA", "ac"), "\\ac{IA}");
  assert.equal(formatAcronymUsageSnippet("API", "acs"), "\\acs{API}");
  assert.equal(formatAcronymUsageSnippet("API", "acl"), "\\acl{API}");
  assert.equal(formatAcronymUsageSnippet("API", "acf"), "\\acf{API}");
  assert.equal(formatAcronymUsageSnippet("GPU", "acp"), "\\acp{GPU}");
});

test("document updated by upsertAcronymsInLatex compiles cleanly on pdflatex", () => {
  const starter = [
    "\\documentclass[11pt,a4paper]{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\title{Test Acronymes}",
    "\\author{Wathiqa}",
    "\\date{\\today}",
    "\\begin{document}",
    "\\maketitle",
    "\\section{Introduction}",
    "Ce document utilise \\ac{IA} puis \\acs{API} et encore \\ac{IA}.",
    "\\end{document}",
    "",
  ].join("\n");

  const compiledSrc = upsertAcronymsInLatex(
    starter,
    [
      { key: "IA", short: "IA", long: "Intelligence Artificielle" },
      { key: "API", short: "API", long: "Application Programming Interface" },
      { key: "UNUSED", short: "UN", long: "Non utilise" },
    ],
    {
      sectionTitle: "Liste des acronymes",
      printOnlyUsed: true,
      sortAlphabetically: true,
    },
  );

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-f3-glossary-"));
  try {
    const texPath = join(workDir, "glossary.tex");
    writeFileSync(texPath, compiledSrc, "utf8");

    const texmfVar = process.env.TEXMFVAR || "/tmp/wathiqa-texmfvar";
    for (let pass = 0; pass < 2; pass++) {
      execFileSync(
        "pdflatex",
        ["-interaction=nonstopmode", "-halt-on-error", texPath],
        {
          cwd: workDir,
          env: { ...process.env, TEXMFVAR: texmfVar },
          stdio: "pipe",
        },
      );
    }

    const pdfPath = join(workDir, "glossary.pdf");
    assert.ok(statSync(pdfPath).size > 5_000);

    const logContent = readFileSync(join(workDir, "glossary.log"), "utf8");
    assert.equal(/Overfull \\hbox/.test(logContent), false);
    assert.equal(/Acronym .* is not defined/i.test(logContent), false);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
