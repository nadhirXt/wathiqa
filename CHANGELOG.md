# Changelog

All notable changes to Wathiqa are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) running frontend build, SHA-256 corpus check, Rust `clippy`, unit tests with TeX Live, and `cargo test`.
- Dependabot configuration (`.github/dependabot.yml`) for npm, Cargo, and GitHub Actions.
- Community templates: bug report and feature request YAML forms, PR template, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and `SECURITY.md`.
- Visual repository assets (`docs/assets/hero-banner.svg`, `docs/assets/architecture-flow.svg`) and redesigned `README.md` with comparison table and download quick links.
- Automated `SHA256SUMS.txt` generation and version consistency check in the Release workflow.

### Changed
- Enforced Content Security Policy (CSP) in `src-tauri/tauri.conf.json`.
- Hardened `.github/workflows/release.yml` to create/reuse a single release ID across all 4 OS runners and auto-publish tag releases without duplicate or empty drafts.

## [0.1.0] — 2026-12-20

### Added
- Initial public open-source release under **GNU General Public License v3.0 (`GPL-3.0-only`)**.
- Prebuilt desktop installers for Windows (`.exe`, `.msi`), macOS (Apple Silicon `aarch64.dmg` and Intel `x64.dmg`), and Linux (`.deb`, `.AppImage`).
- Word-like A4/Letter visual editor (TipTap/ProseMirror) paired with synchronized CodeMirror 6 LaTeX code view.
- Visual TikZ Studio (14 shapes, magnetic anchors, resize/rotate handles, `\fontspec`, isolated `standalone` overflow detection).
- Cover Page Studio and Theme Studio generating `wathiqa-page-cover.tex` and `wathiqa-theme.tex` protected by `wathiqa-hash` SHA-256 checks.
- Custom styling for all 7 heading levels (`\part` to `\subparagraph`), decorated tables of contents (`titletoc` + TikZ), page frames, headers/footers, and `tcolorbox` environments.
- Visual table editor (`booktabs` / `multirow`) with Excel/Calc/CSV/Word paste, MathLive equation builder with KaTeX preview, BibTeX manager (DOI/ISBN lookup), `.docx` import/export, offline Hunspell spellcheck (EN/FR/AR), and PDF/A-2b export.
- Native English, French, and Arabic (RTL/LTR) UI and automatic LuaLaTeX + `babel` setup.
- Bundled TinyTeX discovery pipeline (`scripts/prepare_tinytex.py`) and 20-document SHA-256 reference corpus (`corpus/`).
