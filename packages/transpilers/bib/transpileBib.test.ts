import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBibliographyBlock,
  buildCiteCommand,
  cslJsonToBibEntry,
  detectBibIdentifier,
  ensureBibliographyInSource,
  generateBibKey,
  openLibraryToBibEntry,
  parseBibliographyBlock,
  parseBibtexEntries,
  serializeBibtexEntries,
  type BibEntry,
} from "./transpileBib.ts";

describe("Gestionnaire de bibliographie BibTeX (T3.10 — .bib, DOI/ISBN, Zotero, APA/IEEE/ISO 690)", () => {
  it("parse et resérialise un export Zotero de 10 références sans perte", () => {
    const entries: BibEntry[] = Array.from({ length: 10 }, (_, idx) => ({
      key: `author${2017 + idx}ref${idx + 1}`,
      type: idx % 3 === 0 ? "article" : idx % 3 === 1 ? "book" : "inproceedings",
      author: `Dupont, Jean and Martin, Claire`,
      title: `Étude scientifique n°${idx + 1} sur LaTeX & TikZ`,
      year: String(2017 + idx),
      ...(idx % 3 === 0 ? { journal: "Journal of Typesetting" } : {}),
      ...(idx % 3 === 1 ? { publisher: "Presses Universitaires" } : {}),
      ...(idx % 3 === 2 ? { booktitle: "Actes Conférence TeX" } : {}),
      doi: `10.1145/1000${idx + 1}`,
    }));

    const bib = serializeBibtexEntries(entries);
    const parsed = parseBibtexEntries(bib);
    assert.equal(parsed.length, 10);
    assert.equal(parsed[0]?.key, "author2017ref1");
    assert.equal(parsed[9]?.year, "2026");
    assert.equal(parsed[0]?.doi, "10.1145/10001");
    assert.equal(
      buildCiteCommand(parsed.slice(0, 3).map((e) => e.key)),
      "\\cite{author2017ref1,author2018ref2,author2019ref3}",
    );
  });

  it("détecte les DOI et ISBN et convertit Crossref CSL-JSON + OpenLibrary en BibEntry", () => {
    assert.deepEqual(detectBibIdentifier("https://doi.org/10.1145/3290605.3300233"), {
      kind: "doi",
      value: "10.1145/3290605.3300233",
    });
    assert.deepEqual(detectBibIdentifier("ISBN 978-0-201-13447-6"), {
      kind: "isbn",
      value: "9780201134476",
    });
    assert.equal(detectBibIdentifier("not-an-id"), null);

    const fromDoi = cslJsonToBibEntry({
      type: "journal-article",
      title: ["The TeXbook"],
      author: [{ family: "Knuth", given: "Donald E." }],
      issued: { "date-parts": [[1984]] },
      "container-title": ["TUGboat"],
      DOI: "10.1000/texbook",
    });
    assert.equal(fromDoi.key, "knuth1984texbook");
    assert.equal(fromDoi.type, "article");
    assert.equal(fromDoi.journal, "TUGboat");

    const fromIsbn = openLibraryToBibEntry("9780201134476", {
      title: "The LaTeX Companion",
      authors: [{ name: "Frank Mittelbach" }],
      publish_date: "2004",
      publishers: [{ name: "Addison-Wesley" }],
    });
    assert.equal(fromIsbn.type, "book");
    assert.equal(fromIsbn.isbn, "9780201134476");
    assert.equal(fromIsbn.publisher, "Addison-Wesley");

    const dupKey = generateBibKey("Knuth, Donald", "1984", "The TeXbook", new Set(["knuth1984texbook"]));
    assert.equal(dupKey, "knuth1984texbooka");
  });

  it("injecte et met à jour les styles APA / IEEE / ISO 690 de manière idempotente", () => {
    const base = "\\documentclass{article}\n\\begin{document}\nHello.\n\\end{document}\n";
    const withApa = ensureBibliographyInSource(base, "apa", "references");
    assert.ok(withApa.includes("\\bibliographystyle{apalike}"));
    assert.ok(withApa.includes("\\bibliography{references}"));

    const withIeee = ensureBibliographyInSource(withApa, "ieee", "references");
    assert.ok(withIeee.includes("\\bibliographystyle{ieeetr}"));
    assert.equal(withIeee.match(/\\bibliography\{/g)?.length, 1);
  });

  it("gère \\nocite{*}, parse/buildBibliographyBlock et remplace un \\printbibliography orphelin", () => {
    const built = buildBibliographyBlock({
      style: "iso690",
      bibBaseName: "references.bib",
      includeUncited: true,
    });
    assert.equal(
      built,
      "\\nocite{*}\n\\bibliographystyle{alpha}\n\\bibliography{references}",
    );
    assert.deepEqual(parseBibliographyBlock(built), {
      style: "iso690",
      bibBaseName: "references",
      includeUncited: true,
    });

    const withNocite = ensureBibliographyInSource(
      "\\documentclass{article}\n\\begin{document}\nTexte.\n\\end{document}\n",
      "apa",
      "references",
      { includeUncited: true },
    );
    assert.ok(withNocite.includes("\\nocite{*}"));
    assert.ok(withNocite.includes("\\bibliographystyle{apalike}"));

    const withoutNocite = ensureBibliographyInSource(
      withNocite,
      "ieee",
      "references",
      { includeUncited: false },
    );
    assert.ok(!withoutNocite.includes("\\nocite{*}"));
    assert.ok(withoutNocite.includes("\\bibliographystyle{ieeetr}"));

    const legacy = "\\documentclass{article}\n\\begin{document}\n\\printbibliography\n\\end{document}\n";
    const migrated = ensureBibliographyInSource(legacy, "plain", "references", {
      includeUncited: true,
    });
    assert.ok(!migrated.includes("\\printbibliography"));
    assert.ok(migrated.includes("\\nocite{*}"));
    assert.ok(migrated.includes("\\bibliographystyle{plain}"));
    assert.ok(migrated.includes("\\bibliography{references}"));
  });
});
