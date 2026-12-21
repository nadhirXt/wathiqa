//! Profilage et utilitaires spécifiques par OS (Windows, macOS, Linux).
//!
//! Objectif principal : éliminer les bugs classiques de Windows (`\\?\` prefix renvoyé par
//! `std::fs::canonicalize`, séparateurs `\` dans Kpathsea/CLI TeX, absence de `$HOME`,
//! fragilité de `latexmk`/Perl, dialogues bloquants MiKTeX) sans altérer POSIX.

use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostOsKind {
    Windows,
    MacOs,
    Linux,
}

pub fn current_host_os() -> HostOsKind {
    if cfg!(windows) {
        HostOsKind::Windows
    } else if cfg!(target_os = "macos") {
        HostOsKind::MacOs
    } else {
        HostOsKind::Linux
    }
}

/// Retire le préfixe verbatim Windows `\\?\` (ou `\\?\UNC\`) d'un chemin texte.
/// Sans effet sur les chemins POSIX ou Windows déjà propres.
pub fn strip_verbatim_prefix_str(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

/// Retire le préfixe verbatim Windows `\\?\` d'un `PathBuf` s'il est présent.
pub fn strip_windows_verbatim_prefix(path: PathBuf) -> PathBuf {
    let raw = path.to_string_lossy();
    if raw.starts_with(r"\\?\") {
        PathBuf::from(strip_verbatim_prefix_str(&raw))
    } else {
        path
    }
}

/// `std::fs::canonicalize` nettoyé de tout préfixe `\\?\` sur Windows.
pub fn canonicalize_clean(path: &Path) -> std::io::Result<PathBuf> {
    std::fs::canonicalize(path).map(strip_windows_verbatim_prefix)
}

/// `canonicalize_clean` avec repli sûr sur le chemin d'origine (nettoyé) si absent/inaccessible.
pub fn canonicalize_clean_or_orig(path: &Path) -> PathBuf {
    canonicalize_clean(path).unwrap_or_else(|_| strip_windows_verbatim_prefix(path.to_path_buf()))
}

/// Formate un chemin pour les arguments CLI TeX et les variables Kpathsea (`TEXINPUTS`,
/// `BIBINPUTS`, `BSTINPUTS`, `-output-directory`, `-fmt`, etc.) :
/// retire `\\?\` et convertit `\` en `/` sous Windows.
pub fn format_tex_path_str(raw: &str, is_windows: bool) -> String {
    let stripped = strip_verbatim_prefix_str(raw);
    if is_windows {
        stripped.replace('\\', "/")
    } else {
        stripped
    }
}

pub fn format_path_for_tex_cli(path: &Path) -> String {
    format_tex_path_str(&path.to_string_lossy(), cfg!(windows))
}

/// Sous Windows, l'orchestrateur multi-passes natif Rust (`pdflatex`/`lualatex`/`xelatex` +
/// `biber`/`bibtex`/`makeindex` avec `CREATE_NO_WINDOW`) est préféré par défaut afin d'éviter
/// la dépendance fragile à Strawberry Perl / `latexmk` et les problèmes de guillemets/console.
pub fn prefer_native_multipass_default() -> bool {
    cfg!(windows)
}

#[cfg(any(windows, not(windows)))]
fn is_dir_writable_probe(dir: &Path) -> bool {
    if !dir.is_dir() {
        return false;
    }
    let probe = dir.join(format!(".wathiqa-probe-{}", std::process::id()));
    match std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
    {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Configure les variables d'environnement et flags de processus spécifiques à l'OS hôte
/// pour garantir des compilations silencieuses et fiables sous TeX Live / MiKTeX.
pub fn configure_os_tex_env(cmd: &mut Command, is_miktex: bool) {
    #[cfg(windows)]
    {
        let base_dir_ok = std::env::var("LOCALAPPDATA")
            .or_else(|_| std::env::var("USERPROFILE"))
            .ok()
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.is_ascii() && is_dir_writable_probe(Path::new(&s)))
            .unwrap_or(false);

        if std::env::var_os("TEXMFVAR").is_none() && !base_dir_ok {
            let fallback_var = std::env::temp_dir().join("wathiqa-texmfvar");
            let _ = std::fs::create_dir_all(&fallback_var);
            let formatted = format_path_for_tex_cli(&fallback_var);
            cmd.env("TEXMFVAR", &formatted);
            if std::env::var_os("LUATEXCACHE").is_none() {
                cmd.env("LUATEXCACHE", &formatted);
            }
        }
        if is_miktex {
            cmd.env("MIKTEX_AUTOINSTALL", "yes");
        }
    }

    #[cfg(not(windows))]
    {
        let _ = is_miktex;
        if let Ok(home) = std::env::var("HOME") {
            if std::env::var_os("TEXMFVAR").is_none() && !is_dir_writable_probe(Path::new(&home)) {
                let fallback_var = std::env::temp_dir().join("wathiqa-texmfvar");
                let _ = std::fs::create_dir_all(&fallback_var);
                cmd.env("TEXMFVAR", fallback_var);
            }
        }
    }

    crate::texenv::apply_no_window_flag(cmd);

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_windows_verbatim_and_unc_prefixes_safely() {
        assert_eq!(
            strip_verbatim_prefix_str(r"\\?\C:\Users\Nadhir\memoire.tex"),
            r"C:\Users\Nadhir\memoire.tex"
        );
        assert_eq!(
            strip_verbatim_prefix_str(r"\\?\UNC\server\share\doc.tex"),
            r"\\server\share\doc.tex"
        );
        assert_eq!(
            strip_verbatim_prefix_str("/home/nadhir/memoire.tex"),
            "/home/nadhir/memoire.tex"
        );
        assert_eq!(
            strip_windows_verbatim_prefix(PathBuf::from(r"\\?\D:\Proj\main.tex")),
            PathBuf::from(r"D:\Proj\main.tex")
        );
    }

    #[test]
    fn formats_tex_cli_paths_with_forward_slashes_on_windows() {
        assert_eq!(
            format_tex_path_str(r"\\?\C:\Users\Étudiant\mon doc\build", true),
            "C:/Users/Étudiant/mon doc/build"
        );
        assert_eq!(
            format_tex_path_str("/tmp/wathiqa/build", false),
            "/tmp/wathiqa/build"
        );
    }

    #[test]
    fn canonicalize_clean_resolves_existing_temp_dir() {
        let tmp = std::env::temp_dir();
        let cleaned = canonicalize_clean(&tmp).unwrap();
        assert!(!cleaned.to_string_lossy().starts_with(r"\\?\"));
        assert!(cleaned.is_dir());
    }
}
