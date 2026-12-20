# Contributing to Wathiqa

Thanks for helping improve Wathiqa!

## Prerequisites

- **Node.js 22+** and `npm`
- **Rust stable** (`rustup`)
- **Tauri 2 platform dependencies** (on Ubuntu/Debian: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`)
- **Local TeX distribution** (TeX Live, MiKTeX, or MacTeX) for compilation tests

## Local setup

```bash
npm ci
./scripts/dev.sh
```

## Branching & commits

1. Branch from `main` using a descriptive prefix: `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, or `chore/`.
2. Use **Conventional Commits**: `feat(toc): ...`, `fix(compiler): ...`, `docs: ...`, `ci: ...`.
3. Keep pull requests focused and atomic.

## Protected reference corpus

The `corpus/` directory contains 20 reference `.tex` files locked by SHA-256 (`corpus/manifest.json`).
**Never modify files inside `corpus/`** unless updating the test suite intentionally with maintainer approval.

## Verification checklist

Run before opening a PR:

```bash
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

On restricted environments where TeX Live cannot write to `~/.texlive*`, pass `TEXMFVAR=/tmp/texmf-var`.

## Licensing

By contributing, you agree that your contributions are licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**. See [LICENSE](./LICENSE).
