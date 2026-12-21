<p align="center">
  <img src="./docs/assets/hero-banner.svg" alt="Wathiqa — Word-like Visual LaTeX & TikZ Studio" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/nadhirXt/wathiqa/actions/workflows/ci.yml"><img src="https://github.com/nadhirXt/wathiqa/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/nadhirXt/wathiqa/releases/latest"><img src="https://img.shields.io/github/v/release/nadhirXt/wathiqa?include_prereleases&label=release&color=244880" alt="Latest Release" /></a>
  <a href="https://github.com/nadhirXt/wathiqa/releases"><img src="https://img.shields.io/github/downloads/nadhirXt/wathiqa/total?color=d4a23a" alt="Downloads" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue.svg" alt="License: GPL-3.0" /></a>
  <a href="https://github.com/nadhirXt/wathiqa/stargazers"><img src="https://img.shields.io/github/stars/nadhirXt/wathiqa?style=flat&color=244880" alt="GitHub Stars" /></a>
  <a href="https://github.com/nadhirXt/wathiqa/releases/latest"><img src="https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-lightgrey.svg" alt="Platforms" /></a>
</p>

<p align="center">
  <strong>Write on an A4/Letter page like Word. Design covers, headings &amp; TikZ diagrams with your mouse.<br/>Get clean, standard, lossless <code>.tex</code> files — 100% offline.</strong>
</p>

<p align="center">
  <a href="#download"><strong>Download</strong></a> ·
  <a href="#why-wathiqa">Why Wathiqa</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="#contributing">Contributing</a>
</p>

<details>
<summary><strong>🇫🇷 Français</strong> — Résumé en français</summary>

**Wathiqa** est un éditeur LaTeX et TikZ de bureau, gratuit, open source (**GPL-3.0**) et **100 % hors ligne**. Rédigez sur une page A4/Letter façon Microsoft Word, créez vos pages de garde, titres décorés (`\part` → `\subparagraph`), tables des matières et schémas TikZ à la souris, tout en conservant des fichiers `.tex` standards compatibles TeX Live, MiKTeX et Overleaf. Support natif français, anglais et arabe (RTL/LTR).

</details>

<details>
<summary><strong>🇸🇦 العربية</strong> — ملخّص بالعربية</summary>

<div dir="rtl">

**وثيقة (Wathiqa)** محرر LaTeX وTikZ مكتبي مجاني ومفتوح المصدر (**GPL-3.0**) يعمل بالكامل **دون اتصال بالإنترنت**. اكتب على صفحة A4/Letter بأسلوب Word، وصمّم أغلفة المستندات والعناوين المزخرفة وفهارس المحتويات ومخططات TikZ بالماوس، مع الحفاظ على ملفات `.tex` قياسية متوافقة مع TeX Live وMiKTeX وOverleaf ودعم أصلي للعربية (من اليمين إلى اليسار) والفرنسية والإنجليزية.

</div>

</details>

---

## Download

Grab the latest installer from [**GitHub Releases →**](https://github.com/nadhirXt/wathiqa/releases/latest)

| Platform | Package | Recommended for |
|---|---|---|
| **Windows (x64)** | `.exe` (NSIS) / `.msi` | Windows 10 & 11 |
| **macOS (Apple Silicon)** | `aarch64.dmg` | M1, M2, M3, M4 Macs |
| **macOS (Intel)** | `x64.dmg` | Intel-based Macs |
| **Linux (x64)** | `.deb` / `.AppImage` | Ubuntu, Debian, Fedora, Arch |

**TeX prerequisite:** To compile PDFs locally, install a TeX distribution once:
- **Linux:** `sudo apt install texlive-full` (or `texlive-latex-extra texlive-luatex texlive-xetex texlive-lang-arabic texlive-lang-french latexmk`)
- **Windows:** [TeX Live](https://tug.org/texlive/) or [MiKTeX](https://miktex.org/)
- **macOS:** [MacTeX](https://tug.org/mactex/)

> **Note for unsigned builds:** On **Windows**, click *More info* → *Run anyway* in SmartScreen. On **macOS**, right-click `Wathiqa.app` → *Open*, or run `xattr -cr /Applications/Wathiqa.app`.

---

## Why Wathiqa

LaTeX gives unmatched typographic quality, yet raw syntax slows down writing and designing covers, custom headings, tables of contents, or TikZ figures takes hours of trial and error. **Wathiqa keeps `.tex` as the single source of truth** while moving layout and writing into direct visual controls.

| Capability | **Wathiqa** | Overleaf | Raw LaTeX Editors | Word / LibreOffice |
|---|:---:|:---:|:---:|:---:|
| 100% offline & zero telemetry | ✅ | ❌ | ✅ | ✅ |
| Word-like A4/Letter visual canvas | ✅ | ⚠️ Rich Text | ❌ | ✅ |
| Mouse-driven TikZ & cover page studio | ✅ | ❌ | ❌ | ❌ |
| Native Arabic RTL/LTR + FR/EN UI | ✅ | ⚠️ Manual setup | ⚠️ Manual setup | ✅ |
| Lossless standard `.tex` round-trip | ✅ | ✅ | ✅ | ❌ |
| Free & open source (GPL-3.0) | ✅ | ⚠️ Freemium | ✅ | ⚠️ Proprietary / FOSS |
| Fast local compile + SyncTeX | ✅ | ☁️ Cloud queue | ✅ | N/A |

---

## Key Features

### Visual Writing & Exact Layout
- A4/Letter canvas (TipTap/ProseMirror) paired with a synchronized CodeMirror 6 LaTeX view (docked or popped out).
- Direct image placement in 4 modes: fixed `[H]`, text wrap (`wrapfigure`), side-by-side (`subcaption`), and free `(X, Y cm)` coordinates (`eso-pic`).
- Visual table editor generating `booktabs` and `multirow` code, with paste from Excel, LibreOffice Calc, CSV, and Word.

### TikZ, Cover Page & Theme Studios
- Mouse-driven TikZ studio with 14 shapes, magnetic anchors, resize/rotation handles, `\fontspec` fonts, and isolated `standalone` compilation that flags `Overfull \hbox` overflows in under a second.
- Cover page designer and Theme Studio writing clean standalone files (`wathiqa-page-cover.tex`, `wathiqa-theme.tex`).
- Custom styling for all 7 heading levels (`\part` to `\subparagraph`), decorated tables of contents (`titletoc` + TikZ), page frames, headers/footers, and `tcolorbox` theorem/exercise boxes.

### Academic & Multilingual Toolkit
- Offline MathLive equation builder and math symbol catalog with instant KaTeX preview.
- Native **English**, **French**, and **Arabic** support with automatic LuaLaTeX + `babel` (`bidi=basic`, `onchar=ids fonts`) for mixed LTR/RTL paragraphs and translated UI.
- Visual BibTeX manager (`.bib`, DOI/ISBN lookup, Zotero export, APA/IEEE/ISO 690), `.docx` import/export, offline Hunspell spellcheck (EN/FR/AR), and archival PDF/A-2b export.

### Local Compilation & Lossless Reliability
- Two-speed local compilation (`pdflatex` with `mylatexformat` precompiled preambles, `lualatex`/`xelatex` active-section previews) and bidirectional SyncTeX.
- Plain-language `.log` diagnostics translated into English, French, and Arabic.
- Unknown macros and custom preambles stay untouched as raw blocks — switching between visual and code mode never rewrites your file silently.

---

## How It Works

<p align="center">
  <img src="./docs/assets/architecture-flow.svg" alt="Wathiqa architecture: Visual Studio ↔ Lossless Codec → .tex & Local PDF" width="100%" />
</p>

- **Standard `.tex` stays in charge:** generated theme and cover files carry a SHA-256 `wathiqa-hash` signature so manual edits are never overwritten silently.
- **Zero lock-in:** projects compile on TeX Live, MiKTeX, MacTeX, or Overleaf with no proprietary format.
- **Pure transpilers:** `packages/transpilers/` has zero UI dependencies and is tested directly against real TeX compilation.
- **Protected corpus:** 20 real `.tex` reference documents in `corpus/` are locked by SHA-256 to guarantee lossless round-trips on every CI run.

---

## Build from Source

**Prerequisites:** Node.js 22+, Rust stable (`rustup`), and Tauri 2 system libraries (Ubuntu/Debian: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`).

```bash
git clone https://github.com/nadhirXt/wathiqa.git
cd wathiqa
npm ci
./scripts/dev.sh
```

Build a release installer locally:
- **Linux:** `./scripts/build-linux.sh`
- **Windows (PowerShell):** `./scripts/build-windows.ps1`

### Verification & Tests

```bash
# 201+ unit tests + SHA-256 check on the 20-document corpus
npm test

# Full TeX compilation check on temporary copies of corpus/
python3 scripts/verify_corpus.py --compile

# Rust backend tests
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Project Docs

- [ARCHITECTURE.md](./ARCHITECTURE.md) — technical architecture, two-speed compile, and `wathiqa-hash` protection
- [PLAN_WATHIQA.md](./PLAN_WATHIQA.md) — product principles and milestone roadmap
- [SCENARIOS.md](./SCENARIOS.md) — 10 real usage scenarios guiding design
- [TACHES.md](./TACHES.md) — detailed task checklist by milestone
- [CHANGELOG.md](./CHANGELOG.md) — version history and notable changes

---

## Contributing

Contributions, bug reports, TikZ templates, and translations are welcome.

- Ask questions or share TikZ designs in [**GitHub Discussions**](https://github.com/nadhirXt/wathiqa/discussions)
- Report bugs or request features in [**GitHub Issues**](https://github.com/nadhirXt/wathiqa/issues)
- Read [CONTRIBUTING.md](./CONTRIBUTING.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), and [SECURITY.md](./SECURITY.md)

## License

Licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**. See [LICENSE](./LICENSE).

---

<p align="center">
  If Wathiqa saves you time writing LaTeX, consider giving it a ⭐ to help other students and researchers find it.
</p>
