import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  generatePublishTemplate,
  PUBLISH_TEMPLATES_CATALOG,
} from "./publishTemplates.ts";

test("all 5 publish-ready templates compile cleanly on pdflatex with zero errors and zero Overfull \\hbox", () => {
  assert.equal(PUBLISH_TEMPLATES_CATALOG.length, 5);

  const workDir = mkdtempSync(join(tmpdir(), "wathiqa-t34-templates-"));
  try {
    for (const meta of PUBLISH_TEMPLATES_CATALOG) {
      const built = generatePublishTemplate(meta.id);
      const texPath = join(workDir, `${meta.id}.tex`);
      writeFileSync(texPath, built.texContent, "utf8");

      // 2 passes so TOC and cross-references converge cleanly
      for (let pass = 0; pass < 2; pass++) {
        execFileSync(
          "pdflatex",
          ["-interaction=nonstopmode", "-halt-on-error", texPath],
          {
            cwd: workDir,
            env: { ...process.env, TEXMFVAR: "/tmp/wathiqa-texmf-var" },
            stdio: "pipe",
          },
        );
      }

      const pdfPath = join(workDir, `${meta.id}.pdf`);
      assert.ok(statSync(pdfPath).size > 5_000, `PDF too small for ${meta.id}`);

      const logContent = readFileSync(join(workDir, `${meta.id}.log`), "utf8");
      assert.equal(
        /Overfull \\hbox/.test(logContent),
        false,
        `Unexpected Overfull \\hbox in template ${meta.id}`,
      );
      assert.equal(
        /LaTeX Warning: (?:Reference|Citation|Label)/.test(logContent),
        false,
        `Unresolved reference/label warning in template ${meta.id}`,
      );
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
