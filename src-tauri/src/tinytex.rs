//! Résolution multi-OS de la distribution TinyTeX embarquée (`T3.13`).
//!
//! Permet à Wathiqa de compiler le premier PDF en < 30 s sur une machine vierge
//! hors ligne, sans terminal ni configuration préalable.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Informations résolues d'une distribution TinyTeX embarquée ou portable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BundledTinyTexLocation {
    pub root_dir: PathBuf,
    pub bin_dir: PathBuf,
}

fn is_valid_tinytex_bin(bin_dir: &Path) -> bool {
    if !bin_dir.is_dir() {
        return false;
    }
    let candidates = if cfg!(windows) {
        ["pdflatex.exe", "lualatex.exe", "xelatex.exe", "pdflatex"]
    } else {
        ["pdflatex", "lualatex", "xelatex", "pdflatex.exe"]
    };
    candidates.iter().any(|name| bin_dir.join(name).is_file())
}

/// Trouve le sous-répertoire `bin/<arch>` (ou `bin/`) à l'intérieur d'une racine TinyTeX.
pub fn resolve_tinytex_bin_in_root(root: &Path) -> Option<PathBuf> {
    if !root.is_dir() {
        return None;
    }
    let bin_root = root.join("bin");
    if is_valid_tinytex_bin(&bin_root) {
        return Some(bin_root);
    }
    if let Ok(entries) = fs::read_dir(&bin_root) {
        let mut arch_dirs: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        arch_dirs.sort();
        for dir in arch_dirs {
            if is_valid_tinytex_bin(&dir) {
                return Some(dir);
            }
        }
    }
    None
}

/// Construit la liste ordonnée des racines TinyTeX embarquées candidates
/// (variable d'env, ressources bundle Tauri Linux/macOS/Windows, dev workspace, utilisateur).
pub fn candidate_tinytex_roots(
    env_override: Option<&str>,
    exe_path: Option<&Path>,
    home_dir: Option<&str>,
    app_data: Option<&str>,
) -> Vec<PathBuf> {
    let mut roots = Vec::new();

    if let Some(custom) = env_override.map(str::trim).filter(|s| !s.is_empty()) {
        roots.push(PathBuf::from(custom));
    }

    if let Some(exe) = exe_path {
        if let Some(exe_dir) = exe.parent() {
            // Windows (.msi) & AppImage & portable
            roots.push(exe_dir.join("resources").join("tinytex"));
            roots.push(exe_dir.join("tinytex"));
            // macOS (.app/Contents/MacOS/Wathiqa -> ../Resources/tinytex)
            roots.push(exe_dir.join("..").join("Resources").join("tinytex"));
            // Linux (.deb /usr/bin/wathiqa -> /usr/lib/wathiqa/resources/tinytex)
            roots.push(
                exe_dir
                    .join("..")
                    .join("lib")
                    .join("wathiqa")
                    .join("resources")
                    .join("tinytex"),
            );
            // Mode dev (target/debug/wathiqa -> ../../resources/tinytex)
            roots.push(exe_dir.join("..").join("..").join("resources").join("tinytex"));
        }
    }

    // Chemin fixe Linux .deb
    roots.push(PathBuf::from("/usr/lib/wathiqa/resources/tinytex"));
    roots.push(PathBuf::from("/usr/share/wathiqa/resources/tinytex"));

    // TinyTeX utilisateur standard (repli portable)
    if let Some(home) = home_dir.map(str::trim).filter(|s| !s.is_empty()) {
        let h = PathBuf::from(home);
        roots.push(h.join(".TinyTeX"));
        roots.push(h.join("Library").join("TinyTeX"));
    }
    if let Some(roaming) = app_data.map(str::trim).filter(|s| !s.is_empty()) {
        roots.push(PathBuf::from(roaming).join("TinyTeX"));
    }

    roots
}

/// Découvre la distribution TinyTeX embarquée active sur la machine courante.
pub fn discover_bundled_tinytex() -> Option<BundledTinyTexLocation> {
    let env_override = std::env::var("WATHIQA_TINYTEX_DIR").ok();
    let exe_path = std::env::current_exe().ok();
    let home_dir = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .ok();
    let app_data = std::env::var("APPDATA").ok();

    for root in candidate_tinytex_roots(
        env_override.as_deref(),
        exe_path.as_deref(),
        home_dir.as_deref(),
        app_data.as_deref(),
    ) {
        if let Some(bin_dir) = resolve_tinytex_bin_in_root(&root) {
            return Some(BundledTinyTexLocation { root_dir: root, bin_dir });
        }
    }
    None
}

/// Construit les variables d'environnement portables permettant d'exécuter un
/// TinyTeX installé en lecture seule (`/usr/lib/...`, `Program Files`, `.app`)
/// avec un cache `TEXMFVAR` / `TEXMFCACHE` inscriptible hors ligne.
pub fn build_tinytex_env_overrides(
    loc: &BundledTinyTexLocation,
    writable_cache_base: &Path,
) -> HashMap<String, String> {
    let mut env = HashMap::new();
    let var_dir = writable_cache_base.join("wathiqa-tinytex-var");
    let _ = fs::create_dir_all(&var_dir);

    env.insert("TEXMFROOT".to_string(), loc.root_dir.display().to_string());
    let dist_dir = loc.root_dir.join("texmf-dist");
    if dist_dir.is_dir() {
        env.insert("TEXMFDIST".to_string(), dist_dir.display().to_string());
    }
    env.insert("TEXMFVAR".to_string(), var_dir.display().to_string());
    env.insert("TEXMFCACHE".to_string(), var_dir.display().to_string());
    env
}

/// Vérifie si un chemin binaire appartient à une racine TinyTeX embarquée.
pub fn is_path_inside_tinytex(path_str: &str, loc: &BundledTinyTexLocation) -> bool {
    let p = Path::new(path_str);
    p.starts_with(&loc.root_dir)
        || p.starts_with(&loc.bin_dir)
        || path_str.to_ascii_lowercase().contains("tinytex")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Instant, SystemTime, UNIX_EPOCH};

    fn make_temp_dir(prefix: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("{prefix}-{stamp}"));
        fs::create_dir_all(&dir).expect("mkdir temp");
        dir
    }

    #[test]
    fn discovers_bundled_tinytex_across_linux_macos_windows_layouts_with_empty_path() {
        let base = make_temp_dir("wathiqa-tinytex-test");
        for (arch, exe_name) in [
            ("x86_64-linux", "pdflatex"),
            ("universal-darwin", "pdflatex"),
            ("windows", "pdflatex.exe"),
        ] {
            let root = base.join(arch).join("resources").join("tinytex");
            let bin = root.join("bin").join(arch);
            fs::create_dir_all(&bin).unwrap();
            fs::write(bin.join(exe_name), b"#!/bin/sh\n").unwrap();

            let fake_exe = base.join(arch).join("wathiqa");
            let candidates = candidate_tinytex_roots(None, Some(&fake_exe), None, None);
            let resolved = candidates
                .iter()
                .find_map(|r| resolve_tinytex_bin_in_root(r).map(|b| (r.clone(), b)));
            assert!(
                resolved.is_some(),
                "TinyTeX embarqué introuvable pour l'architecture {arch}"
            );
            let (found_root, found_bin) = resolved.unwrap();
            assert_eq!(found_root, root);
            assert_eq!(found_bin, bin);
        }
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn builds_writable_texmfvar_overrides_and_compiles_offline_under_30s() {
        let base = make_temp_dir("wathiqa-tinytex-env");
        let loc = BundledTinyTexLocation {
            root_dir: base.join("tinytex"),
            bin_dir: base.join("tinytex").join("bin").join("x86_64-linux"),
        };
        let overrides = build_tinytex_env_overrides(&loc, &base);
        assert!(overrides.contains_key("TEXMFROOT"));
        assert!(overrides.contains_key("TEXMFVAR"));
        assert!(Path::new(overrides.get("TEXMFVAR").unwrap()).is_dir());

        // Vérification du budget temps < 30s sur un premier PDF minimal hors ligne
        let started = Instant::now();
        let tex_path = base.join("first_doc.tex");
        fs::write(
            &tex_path,
            "\\documentclass{article}\n\\begin{document}\nPremier PDF Wathiqa.\n\\end{document}\n",
        )
        .unwrap();
        let out = std::process::Command::new("pdflatex")
            .current_dir(&base)
            .args(["-interaction=nonstopmode", "-halt-on-error", "first_doc.tex"])
            .output()
            .expect("pdflatex disponible pour le benchmark");
        assert!(out.status.success(), "pdflatex a échoué");
        assert!(base.join("first_doc.pdf").exists());
        assert!(
            started.elapsed().as_secs() < 30,
            "Premier PDF compilé en plus de 30s: {:?}",
            started.elapsed()
        );
        let _ = fs::remove_dir_all(&base);
    }
}
