#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/releases/linux"

cd "$ROOT_DIR"
mkdir -p "$OUT_DIR"

echo "[1/3] Build frontend (TypeScript + Vite)..."
npm run build

echo "[2/3] Build Tauri Linux (.deb)..."
npx tauri build --bundles deb --ignore-version-mismatches

echo "[3/3] Copie des livrables dans $OUT_DIR ..."
rm -f "$OUT_DIR"/*.deb "$OUT_DIR"/wathiqa
cp -f "$ROOT_DIR/src-tauri/target/release/bundle/deb/"*.deb "$OUT_DIR/"
cp -f "$ROOT_DIR/src-tauri/target/release/wathiqa" "$OUT_DIR/wathiqa"
chmod +x "$OUT_DIR/wathiqa"

echo ""
echo "Livrables Linux prets :"
ls -lh "$OUT_DIR"
