# Wathiqa

[![CI](https://github.com/nadhirXt/wathiqa/actions/workflows/ci.yml/badge.svg)](https://github.com/nadhirXt/wathiqa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nadhirXt/wathiqa?include_prereleases&label=release)](https://github.com/nadhirXt/wathiqa/releases)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](./LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-lightgrey.svg)](https://github.com/nadhirXt/wathiqa/releases)

Offline desktop LaTeX and TikZ editor (GPL-3.0) for Linux, Windows, and macOS.

Write on an A4 or Letter page like a word processor, design cover pages, headings, tables of contents, and TikZ diagrams with your mouse, and get standard `.tex` files that compile on TeX Live, MiKTeX, or Overleaf.

> **Français :** Éditeur LaTeX et TikZ de bureau, gratuit, open source (GPL-3.0) et 100 % hors ligne. Rédaction visuelle façon Word, studio TikZ à la souris, support natif français / anglais / arabe (RTL/LTR), et fichiers `.tex` standards.
>
> **العربية :** محرر LaTeX وTikZ مكتبي مجاني ومفتوح المصدر (GPL-3.0) يعمل بالكامل دون اتصال بالإنترنت، مع دعم أصلي للغة العربية (من اليمين إلى اليسار) والفرنسية والإنجليزية.

## Why Wathiqa

LaTeX produces clean academic documents, but two things push most students and researchers away: raw syntax gets in the way of writing, and styling a cover page, custom chapter heading, table of contents, or TikZ figure takes hours of trial and error.

Wathiqa keeps standard `.tex` files as the source of truth while moving everyday writing and visual layout into direct controls. Unknown macros and custom preambles stay untouched as raw blocks, so switching between visual mode and code mode never rewrites or breaks existing documents.

## Main features

- Visual A4/Letter editor (TipTap/ProseMirror) paired with a synchronized CodeMirror 6 LaTeX code view that can be docked or popped out.
- Interactive image placement (fixed `[H]`, text wrap with `wrapfigure`, 2 or 3 column `subcaption` grids, and free `(X, Y cm)` placement via `eso-pic`).
- Visual TikZ studio with 14 shapes, magnetic anchors, resizing and rotation handles, system fonts (`\fontspec`), and isolated `standalone` compilation that flags `Overfull \hbox` overflows in under a second.
- Theme and cover page designers that output standalone `.tex` files (`wathiqa-theme.tex`, `wathiqa-page-cover.tex`) protected by SHA-256 hashes (`wathiqa-hash`) so manual edits are never overwritten silently.
- Custom styling for all 7 heading levels (`\part` to `\subparagraph`), decorated tables of contents (`titletoc` + TikZ), page frames, headers/footers, and `tcolorbox` theorem or exercise boxes.
- Visual table editor generating `booktabs` and `multirow` LaTeX, with direct paste from Excel, LibreOffice Calc, CSV, and Word.
- Offline visual equation editor (MathLive) and math symbol catalog with KaTeX live preview.
- Native English, French, and Arabic support, including automatic LuaLaTeX + `babel` (`bidi=basic`, `onchar=ids fonts`) setup for mixed LTR/RTL paragraphs and translated UI in all three languages.
- Import and export for `.docx`, visual BibTeX manager (`.bib`, DOI/ISBN lookup, Zotero exports, APA/IEEE/ISO 690), offline Hunspell spellchecking (EN/FR/AR), and archival PDF/A-2b export.
- Local two-speed compilation (`pdflatex` with `mylatexformat` precompiled preambles, `lualatex`/`xelatex` active-section previews), bidirectional SyncTeX, and plain-language `.log` diagnostics in EN, FR, and AR.

## Downloads

Prebuilt installers are published on the [GitHub Releases](https://github.com/nadhirXt/wathiqa/releases) page:

| OS | Installers |
|---|---|
| Windows (x64) | `.exe` (NSIS) and `.msi` |
| macOS (Apple Silicon & Intel) | `.dmg` (`aarch64` for M1/M2/M3/M4, `x64` for Intel) |
| Linux (x64) | `.deb` and `.AppImage` |

### Requirements

To compile PDFs locally, install a standard TeX distribution on your machine:

- Linux: `sudo apt install texlive-full` (or `texlive-latex-extra texlive-luatex texlive-xetex texlive-lang-arabic texlive-lang-french latexmk`)
- Windows: [TeX Live](https://tug.org/texlive/) or [MiKTeX](https://miktex.org/)
- macOS: [MacTeX](https://tug.org/mactex/)

### First launch on Windows and macOS

Release binaries are currently unsigned.

- On Windows, if SmartScreen warns about an unrecognized app, click **More info**, then **Run anyway**.
- On macOS, if Gatekeeper blocks the app on first launch, right-click `Wathiqa.app` and choose **Open**, or run:
  ```bash
  xattr -cr /Applications/Wathiqa.app
  ```

## Tech stack

- Desktop shell and backend: Tauri 2 (Rust)
- Frontend: React 19, TypeScript, Vite, Zustand
- Editors and preview: TipTap/ProseMirror, CodeMirror 6, Lezer LaTeX parser, MathLive, KaTeX, PDF.js
- Pure LaTeX transpilers: `packages/transpilers/` (zero UI dependencies, tested with golden files and real TeX compilation)

## Building from source

Prerequisites: Node.js 22+, Rust stable (`rustup`), and platform Tauri prerequisites (on Ubuntu/Debian: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`).

```bash
npm ci
./scripts/dev.sh
```

To build a release package locally:

- Linux: `./scripts/build-linux.sh`
- Windows (PowerShell): `./scripts/build-windows.ps1`

## Verification and tests

Wathiqa includes 201 automated unit and compilation tests plus a read-only reference corpus of 20 real `.tex` documents (`corpus/`) verified by SHA-256 to guarantee lossless round-trips between visual mode and code mode.

```bash
# Unit tests + corpus SHA-256 check
npm test

# Full compilation check of the reference corpus on temporary /tmp copies
python3 scripts/verify_corpus.py --compile

# Rust backend tests
cd src-tauri && cargo test
```

## Project documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md): technical architecture, two-speed compilation, and `wathiqa-hash` protection.
- [PLAN_WATHIQA.md](./PLAN_WATHIQA.md): product principles and milestone plan.
- [SCENARIOS.md](./SCENARIOS.md): 10 real usage scenarios guiding the design.
- [TACHES.md](./TACHES.md): detailed task checklist by milestone.

## Contributing & Security

- [CONTRIBUTING.md](./CONTRIBUTING.md): local setup, commit conventions, and test checklist.
- [SECURITY.md](./SECURITY.md): private vulnerability reporting and offline security model.
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md): community standards.

## License

GNU General Public License v3.0 (`GPL-3.0-only`). See [LICENSE](./LICENSE).
