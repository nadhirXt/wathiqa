# Changelog

All notable changes to Wathiqa are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.5] — 2026-12-21

### Added
- Dedicated per-OS profile layer (`src-tauri/src/os_profile.rs` and `src/osProfile.ts`) centralizing Windows, macOS, and Linux path and TeX environment handling.
- Overleaf-style resilient compiler (`CompileStatus::Partial`) with a non-destructive staged sanitizer that skips bare empty-line `\\` breaks while preserving exact line numbers and leaving user `.tex` files untouched.
- Zero-flash live PDF UX: adaptive debounce (`450ms` for `pdflatex`, `850ms` for `lualatex`/`xelatex`), theme-change auto-recompile, amber warning badge (`⚠ N`), 2px top shimmer bar while compiling, and one-shot desktop auto-open PDF pane (`>= 1040px`).
- Automated `windows-check` CI job (`windows-latest`) in `.github/workflows/ci.yml` covering frontend build, unit tests, corpus integrity, `cargo check`, `clippy`, and Windows-critical Rust unit tests.

### Fixed
- Stripped Windows verbatim `\\?\` / `\\?\UNC\` prefixes across all 22 `fs::canonicalize` call sites so TeX engines, Kpathsea, SyncTeX, and frontend paths work reliably on Windows.
- Normalized Kpathsea and TeX CLI paths (`TEXINPUTS`, `BIBINPUTS`, `BSTINPUTS`, `-output-directory`, `-fmt`) to forward slashes (`/`) on Windows.
- Defaulted Windows full builds to the native Rust multi-pass orchestrator (`CREATE_NO_WINDOW`) to avoid Perl/`latexmk` fragility, added `TEXMFVAR`/`LUATEXCACHE` temp fallback and `MIKTEX_AUTOINSTALL=yes` non-interactive handling, and hardened `copy_atomic` against Windows file locks.
- Removed `-halt-on-error` from live and full TeX runs (kept only for `.fmt` cache initialization) and cleared stale staged PDF/SyncTeX artifacts before each compile so non-fatal errors still produce live PDFs while hard failures report cleanly.

## [0.1.4] — 2026-12-21

### Added
- Native OS Save dialogs via `rfd` (`save_exported_binary`) for all 4 exports (`.pdf`, `PDF/A`, `.docx`, `.zip`) across Windows, macOS, and Linux, with atomic writes and protected `corpus/` guard.
- Automated rich GitHub Release notes extracted directly from `CHANGELOG.md` alongside `SHA256SUMS.txt` verification and first-launch instructions.

### Fixed
- Production Tauri CSP updated (`frame-src 'self' blob:;`, `font-src 'self' data: blob:;`) so in-app PDF printing works reliably in packaged builds.
- Added `fonts-texgyre` and `tex-gyre` (plus `fc-cache -f` / `luaotfload-tool --update`) to Ubuntu 22.04 CI so `TeX Gyre Termes Math` and `TeX Gyre Pagella` tests pass 100%.

### Verified
- Headless Chrome visual verification at `1280×720`, `1366×768`, and `1920×1080` confirming zero overlap/clipping on the minimal 6-item TopBar, Welcome Screen, and StatusBar.

## [0.1.3] — 2026-12-21

### Added
- Minimal 6-item editorial TopBar (`Sidebar`, `File+Save`, `Simple/Pro`, `Code`, `PDF`, `⋯` menu) locked to `46px` height — eliminates overlap and clipping on Windows, Linux, and macOS (`760px–4K` and HiDPI scaling).
- Compact 2-row PDF Preview Drawer with a unified `Export ▾` dropdown (`.pdf`, `PDF/A`, `.docx`, `Print`) and single scrollable toolbar row (`Pages`, page jumper, zoom, `Fit`, `1p/2p`, rotate, theme, find, diagnostics badge).
- Automated stale-`.aux` cleanup when unsaved drafts change preamble/theme, preventing `\pgfsyspdfmark` errors across template switches.

### Fixed
- Guaranteed `<stem>/<stem>-theme.tex` persistence on Save / Save As and dual staging (`wathiqa-theme.tex` + `<stem>/<stem>-theme.tex` + legacy fallback copy) in the Rust compiler across Windows, Linux, and macOS.
- Fixed false `"Image file not found"` diagnostic for missing `.tex`/`.sty`/`.cls`/`.bib` files (now reported accurately as `MISSING_TEX_FILE` in FR/EN/AR).
- Prevented bare `\\` on empty lines (`There's no line here to end`) when serializing leading, sole, consecutive, or trailing `hardBreak` nodes in Word visual mode.
- Replaced raw `\today` display on the Word page header with localized `Aujourd'hui` / `Today` / `اليوم` while preserving `\date{\today}` in LaTeX.
- Added `fonts-freefont-otf` and `fonts-lmodern` to `.github/workflows/ci.yml` so Ubuntu 22.04 LuaLaTeX/`fontspec` tests resolve `FreeSerif` and `Latin Modern Roman`.

## [0.1.2] — 2026-12-21

### Added
- Per-document organized asset folders (`<stem>/<stem>-cover.tex`, `<stem>/<stem>-theme.tex`, `<stem>/images/`) replacing shared `.wathiqa/` files for new and saved documents.
- Native OS file explorer dialogs via `rfd` for Open, Save As, and 1-click image upload across Windows, Linux, and macOS.
- Maximized window launch with clean centered unmaximize restore geometry (`min(mon_w-40, 1280)` × `min(mon_h-60, 800)`).
- Viewport-aware multi-pane layout orchestration preventing sidebar, Code, and PDF drawers from crushing the Word editor across window resizes.

### Fixed
- Zero-clip responsive TopBar across resolutions (`760px–4K`), moving the TeX engine selector into the Tools popover and eliminating mid-word button clipping.
- Container-aware wrapping Word Ribbon (`@container word-ribbon`), single-line horizontally scrollable Code window tabs, and viewport-clamped floating Code window.
- Readable dark-theme styling (`color-scheme: dark`) on the PDF zoom `<select>`, page input, and engine selector across Linux WebKitGTK and Windows WebView2.
- Image upload glitches and remaining raw LaTeX leaks on the Word canvas (`\documentclass`, `\newpage`, `\tableofcontents`, `\listoffigures`, `\listoftables`, and escaped `\&` in TOC rows).

## [0.1.1] — 2026-12-21

### Added
- Upgraded cross-platform PDF viewer (Windows, Linux, macOS): lazy `IntersectionObserver` rendering, selectable/copyable `pdfjsLib.TextLayer` (keeping double-click SyncTeX), in-PDF Find bar (`Ctrl/Cmd+F` with match counter and highlights), collapsible sidebar (lazy thumbnails + clickable bookmarks outline), page jumper, zoom presets, `ResizeObserver` Fit Width, 2-page spread, 90° rotation, and Light / Sepia / Dark reading themes.
- Editable `wathiqa-page-cover.tex` everywhere: dedicated CodeMirror tab in the Code window (with `Save & Compile`, `Visual Studio`, and `Reset from visual`), CodeMirror inside Cover Page Studio expert mode, `Code .tex` shortcut on the inline cover card, and persistent custom cover support on unsaved drafts and saved projects.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`), Dependabot (`.github/dependabot.yml`), community templates, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, visual README banners, and automated `SHA256SUMS.txt` generation in the Release workflow.

### Fixed
- Eliminated flashing terminal windows on Windows by routing all production subprocess spawns (`fc-list`, `synctex`, `pdflatex`, `latexmk`, `biber`, `bibtex`, `makeindex`, `taskkill`, `gs`/`gswin64c`) through `texenv::new_hidden_command` (`CREATE_NO_WINDOW`).
- Prevented saving or compiling from overwriting manually customized `% wathiqa-custom-cover` cover files.
- Hardened `.github/workflows/release.yml` to check version consistency, reuse a single release ID across all 4 OS runners, and auto-publish tag pushes without duplicate or empty drafts.

### Security
- Enforced Content Security Policy (CSP) in `src-tauri/tauri.conf.json`.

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
