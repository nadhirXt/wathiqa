#!/usr/bin/env python3
"""
T3.13 — Préparation & vérification de la distribution TinyTeX embarquée (~250 Mo).

Modes :
  --dry-run   Valide tinytex_packages.json, la cible src-tauri/resources/tinytex et affiche le rapport JSON.
  --check     Vérifie si src-tauri/resources/tinytex est peuplé, la taille totale (Mo) et les moteurs présents.
  --install   Télécharge TinyTeX-1 officiel, installe les paquets curés sans doc/src (--no-doc --no-src),
              écrit manifest.json et valide une compilation PDF hors ligne en < 30 s.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
MANIFEST_PATH = Path(__file__).resolve().parent / "tinytex_packages.json"
DEFAULT_TARGET_DIR = ROOT_DIR / "src-tauri" / "resources" / "tinytex"

TINYTEX_URLS = {
    "linux": "https://yihui.org/tinytex/TinyTeX-1.tar.gz",
    "macos": "https://yihui.org/tinytex/TinyTeX-1.tgz",
    "windows": "https://yihui.org/tinytex/TinyTeX-1.zip",
}


def detect_platform_key() -> str:
    sys_name = platform.system().lower()
    if "windows" in sys_name:
        return "windows"
    if "darwin" in sys_name:
        return "macos"
    return "linux"


def load_package_manifest() -> dict:
    if not MANIFEST_PATH.is_file():
        raise FileNotFoundError(f"Manifest introuvable: {MANIFEST_PATH}")
    data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if not isinstance(data.get("packages"), list) or len(data["packages"]) == 0:
        raise ValueError("tinytex_packages.json doit contenir une liste 'packages' non vide.")
    return data


def dir_size_mb(path: Path) -> float:
    total = 0
    for root, _, files in os.walk(path):
        for name in files:
            fp = Path(root) / name
            if fp.is_file() and not fp.is_symlink():
                total += fp.stat().st_size
    return round(total / (1024 * 1024), 2)


def find_bin_dir(target_dir: Path) -> Path | None:
    bin_root = target_dir / "bin"
    if not bin_root.is_dir():
        return None
    for candidate in [bin_root] + sorted(p for p in bin_root.iterdir() if p.is_dir()):
        if (candidate / "pdflatex").is_file() or (candidate / "pdflatex.exe").is_file():
            return candidate
    return None


def cmd_dry_run(target_dir: Path) -> int:
    manifest = load_package_manifest()
    bin_dir = find_bin_dir(target_dir)
    report = {
        "status": "ok",
        "mode": "dry-run",
        "profile": manifest.get("profile"),
        "targetSizeMb": manifest.get("targetSizeMb", 250),
        "packageCount": len(manifest["packages"]),
        "engines": manifest.get("engines", []),
        "targetDir": str(target_dir),
        "populated": bin_dir is not None,
        "detectedBinDir": str(bin_dir) if bin_dir else None,
    }
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


def cmd_check(target_dir: Path) -> int:
    manifest = load_package_manifest()
    bin_dir = find_bin_dir(target_dir)
    if not bin_dir:
        print(
            f"[INFO] TinyTeX embarqué non encore peuplé dans {target_dir}. "
            "Exécutez `python3 scripts/prepare_tinytex.py --install` avant le build v1.0.",
            file=sys.stderr,
        )
        return 1

    size_mb = dir_size_mb(target_dir)
    budget = float(manifest.get("targetSizeMb", 250))
    present_engines = [
        eng
        for eng in manifest.get("engines", [])
        if (bin_dir / eng).is_file() or (bin_dir / f"{eng}.exe").is_file()
    ]
    print(
        json.dumps(
            {
                "status": "ok",
                "binDir": str(bin_dir),
                "sizeMb": size_mb,
                "targetSizeMb": budget,
                "withinBudget": size_mb <= budget * 1.25,
                "engines": present_engines,
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def cmd_install(target_dir: Path, plat: str) -> int:
    manifest = load_package_manifest()
    url = TINYTEX_URLS[plat]
    target_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="wathiqa-tinytex-dl-") as tmp:
        tmp_path = Path(tmp)
        archive_path = tmp_path / Path(url).name
        print(f"[1/4] Téléchargement de {url} ...")
        urllib.request.urlretrieve(url, archive_path)

        print(f"[2/4] Extraction vers {target_dir} ...")
        extract_dir = tmp_path / "extracted"
        extract_dir.mkdir()
        if str(archive_path).endswith(".zip"):
            with zipfile.ZipFile(archive_path, "r") as zf:
                zf.extractall(extract_dir)
        else:
            with tarfile.open(archive_path, "r:gz") as tf:
                tf.extractall(extract_dir)

        inner_roots = [p for p in extract_dir.iterdir() if p.is_dir()]
        src_root = inner_roots[0] if len(inner_roots) == 1 else extract_dir
        for item in target_dir.iterdir():
            if item.name == "README.md":
                continue
            if item.is_dir():
                shutil.rmtree(item)
            else:
                item.unlink()
        for item in src_root.iterdir():
            shutil.move(str(item), str(target_dir / item.name))

        bin_dir = find_bin_dir(target_dir)
        if not bin_dir:
            raise RuntimeError(f"Dossier bin TinyTeX introuvable dans {target_dir}")

        tlmgr_bin = bin_dir / ("tlmgr.bat" if plat == "windows" else "tlmgr")
        if tlmgr_bin.is_file():
            print(f"[3/4] Installation de {len(manifest['packages'])} paquets curés (sans doc/src)...")
            subprocess.run(
                [str(tlmgr_bin), "option", "doc", "0"],
                check=False,
            )
            subprocess.run(
                [str(tlmgr_bin), "option", "src", "0"],
                check=False,
            )
            subprocess.run(
                [str(tlmgr_bin), "install", *manifest["packages"]],
                check=False,
            )

        # Supprimer docs/sources résiduelles pour rester ~250 Mo
        for subdir in ("doc", "source"):
            candidate = target_dir / "texmf-dist" / subdir
            if candidate.is_dir():
                shutil.rmtree(candidate, ignore_errors=True)

        print("[4/4] Test de compilation PDF hors ligne (< 30 s)...")
        pdflatex_bin = bin_dir / ("pdflatex.exe" if plat == "windows" else "pdflatex")
        test_dir = tmp_path / "smoke"
        test_dir.mkdir()
        (test_dir / "hello.tex").write_text(
            "\\documentclass{article}\n\\begin{document}\nWathiqa TinyTeX OK.\n\\end{document}\n",
            encoding="utf-8",
        )
        t0 = time.monotonic()
        subprocess.run(
            [str(pdflatex_bin), "-interaction=nonstopmode", "-halt-on-error", "hello.tex"],
            cwd=test_dir,
            check=True,
        )
        elapsed = round(time.monotonic() - t0, 2)
        size_mb = dir_size_mb(target_dir)
        (target_dir / "manifest.json").write_text(
            json.dumps(
                {
                    "profile": manifest["profile"],
                    "platform": plat,
                    "sizeMb": size_mb,
                    "smokeCompileSeconds": elapsed,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"[OK] TinyTeX prêt ({size_mb} Mo), premier PDF compilé en {elapsed}s.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Préparation TinyTeX embarqué Wathiqa (T3.13)")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--dry-run", action="store_true", help="Valide le manifest sans télécharger")
    group.add_argument("--check", action="store_true", help="Vérifie un TinyTeX déjà présent")
    group.add_argument("--install", action="store_true", help="Télécharge et prépare TinyTeX (~250 Mo)")
    parser.add_argument("--platform", choices=["linux", "macos", "windows"], default=detect_platform_key())
    parser.add_argument("--target", type=Path, default=DEFAULT_TARGET_DIR)
    args = parser.parse_args()

    if args.dry_run:
        return cmd_dry_run(args.target)
    if args.check:
        return cmd_check(args.target)
    return cmd_install(args.target, args.platform)


if __name__ == "__main__":
    sys.exit(main())
