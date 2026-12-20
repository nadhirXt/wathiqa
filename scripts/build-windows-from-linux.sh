#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/releases/windows"

missing=0
for tool in makensis cargo-xwin; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Outil manquant : $tool"
    missing=1
  fi
done
if ! rustup target list --installed | grep -q "^x86_64-pc-windows-msvc$"; then
  echo "Cible Rust manquante : x86_64-pc-windows-msvc"
  missing=1
fi

if [ "$missing" -ne 0 ]; then
  echo ""
  echo "Installez d'abord les prerequis Windows cross-compile :"
  echo "  sudo apt install -y nsis lld llvm && rustup target add x86_64-pc-windows-msvc && cargo install cargo-xwin"
  exit 1
fi

cd "$ROOT_DIR"
mkdir -p "$OUT_DIR"

echo "[1/3] Build frontend (TypeScript + Vite)..."
npm run build

echo "[2/3] Cross-compile Tauri Windows (.exe NSIS)..."
npx tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis --ignore-version-mismatches

echo "[3/3] Copie de l'installeur Windows dans $OUT_DIR ..."
rm -f "$OUT_DIR"/*.exe
cp -f "$ROOT_DIR/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe "$OUT_DIR/"

echo ""
echo "Installeur Windows pret :"
ls -lh "$OUT_DIR"
