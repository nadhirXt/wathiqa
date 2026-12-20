# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| `0.1.x` | Yes |

## Reporting a vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Report them privately via GitHub Security Advisories:
https://github.com/nadhirXt/wathiqa/security/advisories/new

Include:
- Affected Wathiqa version and OS.
- Minimal reproduction steps (or sample `.tex` / `.docx` snippet).
- Expected vs actual behavior and impact.

Target response SLA:
- Acknowledgement within **72 hours**.
- Status update or patch plan within **7 days** for critical/high issues.

## Security model

Wathiqa is designed as an **offline-first** desktop application with **zero telemetry**:

- **No silent shell execution**: LaTeX compilation passes `-no-shell-escape` by default. `-shell-escape` is strictly opt-in per project (for packages like `minted`, `svg`, or `gnuplot`).
- **CSP enforced**: Tauri's WebView enforces a Content Security Policy limiting scripts, images, workers, and network origins (`src-tauri/tauri.conf.json`).
- **Minimal network surface**: No background requests. The only optional outbound calls are user-triggered DOI/ISBN lookups to `https://api.crossref.org` and `https://openlibrary.org` in the BibTeX manager.
- **Protected generated files**: Generated `.tex` files (`wathiqa-theme.tex`, `wathiqa-page-cover.tex`) are guarded by SHA-256 (`wathiqa-hash`) so manual edits are never overwritten silently.
- **Safe rendering & parsing**: Pure TypeScript parsers for pasted Word/Excel HTML and KaTeX rendering block dangerous HTML/scripts, and ZIP extraction rejects path traversal entries.
