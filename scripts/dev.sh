#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/home/nadhir/.nvm/versions/node/v24.22.0/bin:/home/nadhir/.cargo/bin:$PATH"
cd "$ROOT"
exec npx tauri dev
