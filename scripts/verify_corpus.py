#!/usr/bin/env python3
"""
Garde-fou automatique du dossier `corpus/` (Principe 6 de PLAN_WATHIQA.md).
- Vérifie que les 20 fichiers `.tex` de `corpus/` sont intacts octet par octet (SHA-256).
- Vérifie qu'aucun artefact de compilation (.aux, .log, .pdf...) ne pollue `corpus/`.
- Avec `--compile` : compile chaque document autonome dans une copie temporaire `/tmp` via `latexmk`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORPUS_DIR = ROOT / "corpus"
MANIFEST_PATH = CORPUS_DIR / "manifest.json"
FORBIDDEN_EXTS = {".aux", ".log", ".pdf", ".fls", ".fdb_latexmk", ".synctex.gz", ".out", ".toc"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def detect_engine(tex_path: Path) -> str:
    first_lines = tex_path.read_text(encoding="utf-8", errors="replace").splitlines()[:5]
    for line in first_lines:
        if "!TEX program" in line:
            if "lualatex" in line:
                return "lualatex"
            if "xelatex" in line:
                return "xelatex"
    return "pdflatex"


def build_manifest() -> dict:
    tex_files = sorted(CORPUS_DIR.glob("*.tex"), key=lambda p: p.name)
    entries = []
    for p in tex_files:
        is_multifile_entry = p.name.startswith("main")
        entries.append(
            {
                "file": p.name,
                "sha256": sha256_file(p),
                "engine": detect_engine(p),
                "standalone": not is_multifile_entry,
                "role": (
                    "roundtrip-only (point d'entrée multi-fichiers réel)"
                    if is_multifile_entry
                    else "standalone-compilable + roundtrip"
                ),
            }
        )
    return {"version": 1, "count": len(entries), "files": entries}


def check_integrity() -> tuple[bool, dict]:
    if not MANIFEST_PATH.exists():
        print(f"ERREUR: {MANIFEST_PATH} introuvable.", file=sys.stderr)
        return False, {}

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    ok = True

    for item in CORPUS_DIR.iterdir():
        if item.suffix in FORBIDDEN_EXTS:
            print(f"ERREUR: artefact interdit dans corpus/ (lecture seule) : {item.name}", file=sys.stderr)
            ok = False

    expected = {entry["file"]: entry for entry in manifest["files"]}
    actual_tex = {p.name: p for p in CORPUS_DIR.glob("*.tex")}

    if len(expected) != 20:
        print(f"ERREUR: manifest contient {len(expected)} fichiers au lieu de 20.", file=sys.stderr)
        ok = False

    for fname, entry in expected.items():
        if fname not in actual_tex:
            print(f"ERREUR: fichier supprimé de corpus/ : {fname}", file=sys.stderr)
            ok = False
            continue
        actual_hash = sha256_file(actual_tex[fname])
        if actual_hash != entry["sha256"]:
            print(
                f"ERREUR: fichier modifié dans corpus/ (interdit) : {fname}\n"
                f"  attendu : {entry['sha256']}\n"
                f"  actuel  : {actual_hash}",
                file=sys.stderr,
            )
            ok = False

    if ok:
        print(f"[OK] Intégrité SHA-256 validée sur {len(expected)} fichiers dans corpus/ (0 artefact parasite).")
    return ok, manifest


def compile_standalone(manifest: dict) -> bool:
    texmfvar = Path("/tmp/wathiqa-texmfvar")
    texmfvar.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["TEXMFVAR"] = str(texmfvar)

    standalone_entries = [e for e in manifest["files"] if e["standalone"]]
    print(f"Compilation de {len(standalone_entries)} documents autonomes dans /tmp...")

    all_ok = True
    with tempfile.TemporaryDirectory(prefix="wathiqa-corpus-") as tmp_root:
        for entry in standalone_entries:
            fname = entry["file"]
            engine = entry["engine"]
            work_dir = Path(tmp_root) / Path(fname).stem
            work_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(CORPUS_DIR / fname, work_dir / fname)

            engine_flag = "-lualatex" if engine == "lualatex" else ("-xelatex" if engine == "xelatex" else "-pdf")
            t0 = time.perf_counter()
            proc = subprocess.run(
                [
                    "latexmk",
                    engine_flag,
                    "-interaction=nonstopmode",
                    "-halt-on-error",
                    fname,
                ],
                cwd=work_dir,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            dt = time.perf_counter() - t0
            pdf_path = work_dir / (Path(fname).stem + ".pdf")

            if proc.returncode != 0 or not pdf_path.exists() or pdf_path.stat().st_size == 0:
                print(f"[ÉCHEC] {fname} ({engine}, {dt:.2f}s)", file=sys.stderr)
                tail = "\n".join(proc.stdout.splitlines()[-20:])
                print(tail, file=sys.stderr)
                all_ok = False
            else:
                print(f"[OK] {fname:<42} ({engine:<8} · {dt:.2f}s · {pdf_path.stat().st_size // 1024} Ko)")

    return all_ok


def main() -> int:
    parser = argparse.ArgumentParser(description="Vérification lecture seule et compilation du corpus Wathiqa.")
    parser.add_argument("--init-manifest", action="store_true", help="Génère corpus/manifest.json.")
    parser.add_argument("--compile", action="store_true", help="Compile les fichiers autonomes dans /tmp.")
    args = parser.parse_args()

    if args.init_manifest:
        manifest = build_manifest()
        MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[OK] {MANIFEST_PATH} généré ({manifest['count']} fichiers).")
        return 0

    ok, manifest = check_integrity()
    if not ok:
        return 1

    if args.compile:
        if not compile_standalone(manifest):
            return 1
        # Re-vérifier que la compilation n'a rien écrit dans corpus/
        ok_after, _ = check_integrity()
        if not ok_after:
            return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
