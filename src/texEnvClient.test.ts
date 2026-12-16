import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatDistroBadge,
  loadProjectShellEscape,
  normalizePackageInstallName,
  normalizeProjectShellEscapeKey,
  type TexEnvironmentInfo,
} from "./texEnvClient.ts";

function fakeEnv(
  distro: TexEnvironmentInfo["distro"],
): TexEnvironmentInfo {
  const ok = { found: true, path: "/usr/bin/pdflatex" };
  const no = { found: false, path: null };
  return {
    distro,
    distroLabel:
      distro === "tiny_tex_bundled"
        ? "TinyTeX embarqué"
        : distro === "mik_tex"
          ? "MiKTeX"
          : "TeX Live",
    activeBinDir: "/usr/bin",
    customBinDir: null,
    bundledTinytexDir:
      distro === "tiny_tex_bundled" ? "/opt/wathiqa/resources/tinytex/bin/x86_64-linux" : null,
    usingBundledTinytex: distro === "tiny_tex_bundled",
    pdflatex: ok,
    lualatex: ok,
    xelatex: ok,
    latexmk: distro === "tex_live" ? ok : no,
    biber: ok,
    bibtex: ok,
    makeindex: ok,
    kpsewhich: ok,
    tlmgr: distro === "tex_live" ? ok : no,
    miktexPkg: distro === "mik_tex" ? ok : no,
    perlAvailable: distro === "tex_live",
    canUseLatexmk: distro === "tex_live",
    canInstallPackages: true,
    searchedDirs: ["/usr/bin"],
  };
}

describe("Client environnement TeX Live / MiKTeX et garde -shell-escape (T2.8)", () => {
  it("normalise proprement les noms de paquets .sty/.cls à installer", () => {
    assert.equal(normalizePackageInstallName("amsmath.sty"), "amsmath");
    assert.equal(normalizePackageInstallName(" beamer.CLS "), "beamer");
    assert.equal(normalizePackageInstallName("tikz-cd"), "tikz-cd");
  });

  it("désactive -shell-escape par défaut et normalise les clés par projet (POSIX/Windows)", () => {
    assert.equal(loadProjectShellEscape(null), false);
    assert.equal(loadProjectShellEscape("/tmp/doc/main.tex"), false);
    assert.equal(
      normalizeProjectShellEscapeKey("C:\\Users\\Ali\\doc.tex"),
      "wathiqa.shellEscape:C:/Users/Ali/doc.tex",
    );
    assert.equal(
      normalizeProjectShellEscapeKey(null),
      "wathiqa.shellEscape:__unsaved_draft__",
    );
  });

  it("formate la pastille de distribution TeX Live, MiKTeX et non détectée", () => {
    assert.equal(formatDistroBadge(null, null), "TeX : …");
    assert.equal(formatDistroBadge(fakeEnv("unknown"), 0), "TeX non détecté");
    assert.equal(
      formatDistroBadge(fakeEnv("tex_live"), 3686),
      "TeX Live · 3686 paquets",
    );
    assert.equal(
      formatDistroBadge(fakeEnv("mik_tex"), 1420),
      "MiKTeX · 1420 paquets",
    );
    assert.equal(
      formatDistroBadge(fakeEnv("tiny_tex_bundled"), 65),
      "TinyTeX embarqué · 65 paquets",
    );
  });
});
