//! Export d'archive `.zip` autonome (Overleaf / arXiv) zéro-dépendance externe.
//! - Résout récursivement les dépendances depuis le document maître (`\input`, `\include`,
//!   `\subfile`, `\includegraphics`, `\bibliography`, `\addbibresource`, `.sty`/`.cls` locaux).
//! - Exclut strictement `.git/`, `node_modules/`, `.wathiqa/cache/`, `.wathiqa/history/`, `.aux`,
//!   `.log`, `.synctex.gz` et `<master_stem>.pdf`, tout en conservant les figures `.pdf`.
//! - En mode `Arxiv`, inclut `<master_stem>.bbl` (à la racine ou dans `.wathiqa/cache/build/`).

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

const MAX_BUNDLE_FILES: usize = 200;
const MAX_BUNDLE_BYTES: u64 = 100 * 1024 * 1024;
const GRAPHIC_EXTS: &[&str] = &["pdf", "png", "jpg", "jpeg", "eps", "svg"];

#[derive(Debug, Error)]
pub enum BundleError {
    #[error("Chemin projet invalide : {0}")]
    InvalidPath(String),
    #[error("Fichier maître introuvable : {0}")]
    NotFound(String),
    #[error("Archive trop volumineuse (limite dépassée) : {0}")]
    TooLarge(String),
    #[error("Erreur disque sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl Serialize for BundleError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BundlePreset {
    Overleaf,
    Arxiv,
}

impl BundlePreset {
    pub fn from_str_lossy(raw: Option<&str>) -> Self {
        match raw.unwrap_or("overleaf").trim().to_ascii_lowercase().as_str() {
            "arxiv" => Self::Arxiv,
            _ => Self::Overleaf,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleFileItem {
    pub relative_path: String,
    pub kind: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundlePreview {
    pub master_file: String,
    pub preset: BundlePreset,
    pub files: Vec<BundleFileItem>,
    pub warnings: Vec<String>,
    pub total_bytes: u64,
}

struct CollectedBundle {
    master_file: String,
    /// `relative_path_posix -> (kind, absolute_disk_path, size_bytes)`
    files: BTreeMap<String, (&'static str, PathBuf, u64)>,
    warnings: Vec<String>,
    total_bytes: u64,
}

fn strip_tex_comment(line: &str) -> &str {
    let bytes = line.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'%' {
            let mut bs = 0usize;
            let mut j = i;
            while j > 0 && bytes[j - 1] == b'\\' {
                bs += 1;
                j -= 1;
            }
            if bs % 2 == 0 {
                return &line[..i];
            }
        }
    }
    line
}

fn extract_command_braces(source: &str, commands: &[&str]) -> Vec<String> {
    let mut results = Vec::new();
    for raw_line in source.lines() {
        let line = strip_tex_comment(raw_line);
        for cmd in commands {
            let needle = format!("\\{cmd}");
            let mut start = 0usize;
            while let Some(rel) = line[start..].find(&needle) {
                let abs = start + rel;
                let after_idx = abs + needle.len();
                let after = &line[after_idx..];
                // Eviter de matcher \include dans \includegraphics ou \input dans \inputfoo
                if let Some(ch) = after.chars().next() {
                    if ch.is_ascii_alphabetic() {
                        start = after_idx;
                        continue;
                    }
                }
                let mut rest = after.trim_start();
                if rest.starts_with('*') {
                    rest = rest[1..].trim_start();
                }
                if rest.starts_with('[') {
                    if let Some(close) = rest.find(']') {
                        rest = rest[close + 1..].trim_start();
                    } else {
                        start = after_idx;
                        continue;
                    }
                }
                if let Some(inside) = rest.strip_prefix('{') {
                    if let Some(end) = inside.find('}') {
                        let val = inside[..end].trim();
                        if !val.is_empty() {
                            results.push(val.to_string());
                        }
                    }
                }
                start = after_idx;
            }
        }
    }
    results
}

fn is_unsafe_relative(raw: &str) -> bool {
    let norm = raw.trim().replace('\\', "/");
    norm.is_empty() || norm.starts_with('/') || norm.contains('\0') || norm.contains(':')
}

fn safe_resolve_in_project(
    project_dir: &Path,
    base_dir: &Path,
    raw_ref: &str,
) -> Option<(String, PathBuf)> {
    if is_unsafe_relative(raw_ref) {
        return None;
    }
    let clean = raw_ref.trim().replace('\\', "/");
    let candidate = base_dir.join(&clean);
    let sym = fs::symlink_metadata(&candidate).ok()?;
    if sym.file_type().is_symlink() || !sym.file_type().is_file() {
        return None;
    }
    let canon = crate::os_profile::canonicalize_clean(&candidate).ok()?;
    if !canon.starts_with(project_dir) {
        return None;
    }
    let rel = canon
        .strip_prefix(project_dir)
        .ok()?
        .to_string_lossy()
        .replace('\\', "/");
    if rel.starts_with(".git/")
        || rel.starts_with("node_modules/")
        || rel.starts_with(".wathiqa/cache/")
        || rel.starts_with(".wathiqa/history/")
    {
        return None;
    }
    Some((rel, canon))
}

fn add_file(
    collected: &mut CollectedBundle,
    rel_key: String,
    kind: &'static str,
    disk_path: PathBuf,
) -> Result<bool, BundleError> {
    if collected.files.contains_key(&rel_key) {
        return Ok(false);
    }
    if collected.files.len() >= MAX_BUNDLE_FILES {
        return Err(BundleError::TooLarge(format!(
            "> {MAX_BUNDLE_FILES} fichiers"
        )));
    }
    let size = fs::metadata(&disk_path).map(|m| m.len()).unwrap_or(0);
    if collected.total_bytes.saturating_add(size) > MAX_BUNDLE_BYTES {
        return Err(BundleError::TooLarge("> 100 Mio".to_string()));
    }
    collected.total_bytes += size;
    collected.files.insert(rel_key, (kind, disk_path, size));
    Ok(true)
}

fn collect_bundle(
    master_tex_path: &Path,
    preset: BundlePreset,
) -> Result<CollectedBundle, BundleError> {
    if !master_tex_path.is_file() {
        return Err(BundleError::NotFound(master_tex_path.display().to_string()));
    }
    let canon_master = crate::os_profile::canonicalize_clean(master_tex_path).map_err(|source| BundleError::Io {
        path: master_tex_path.display().to_string(),
        source,
    })?;
    let project_dir = canon_master
        .parent()
        .ok_or_else(|| BundleError::InvalidPath(canon_master.display().to_string()))?
        .to_path_buf();
    let master_file = canon_master
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("main.tex")
        .to_string();
    let master_stem = canon_master
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("main")
        .to_string();
    let master_pdf_rel = format!("{master_stem}.pdf").to_ascii_lowercase();

    let mut collected = CollectedBundle {
        master_file: master_file.clone(),
        files: BTreeMap::new(),
        warnings: Vec::new(),
        total_bytes: 0,
    };
    add_file(&mut collected, master_file, "tex", canon_master.clone())?;

    let mut queue = vec![canon_master];
    let mut visited_tex = BTreeSet::new();
    let mut has_bibliography = false;
    let mut warned_missing = BTreeSet::new();

    while let Some(current_tex) = queue.pop() {
        if !visited_tex.insert(current_tex.clone()) {
            continue;
        }
        let Ok(content) = fs::read_to_string(&current_tex) else {
            continue;
        };
        let cur_dir = current_tex.parent().unwrap_or(&project_dir);

        // 1. Sous-fichiers .tex (\input, \include, \subfile)
        for raw_inc in extract_command_braces(&content, &["input", "include", "subfile"]) {
            let candidates = if Path::new(&raw_inc).extension().is_some() {
                vec![raw_inc.clone()]
            } else {
                vec![format!("{raw_inc}.tex"), raw_inc.clone()]
            };
            let mut found = None;
            for cand in &candidates {
                if let Some(pair) = safe_resolve_in_project(&project_dir, &project_dir, cand)
                    .or_else(|| safe_resolve_in_project(&project_dir, cur_dir, cand))
                {
                    found = Some(pair);
                    break;
                }
            }
            if let Some((rel, abs)) = found {
                let is_new = add_file(&mut collected, rel, "tex", abs.clone())?;
                if is_new && abs.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("tex")).unwrap_or(false) {
                    queue.push(abs);
                }
            } else if warned_missing.insert(format!("tex:{raw_inc}")) {
                collected
                    .warnings
                    .push(format!("Fichier inclus introuvable ou hors projet : {raw_inc}"));
            }
        }

        // 2. Figures (\includegraphics) — conserve les figures .pdf mais exclut <master>.pdf
        for raw_img in extract_command_braces(&content, &["includegraphics"]) {
            let mut candidates = vec![raw_img.clone()];
            if Path::new(&raw_img).extension().is_none() {
                for ext in GRAPHIC_EXTS {
                    candidates.push(format!("{raw_img}.{ext}"));
                }
            }
            let mut found = None;
            for cand in &candidates {
                if let Some(pair) = safe_resolve_in_project(&project_dir, &project_dir, cand)
                    .or_else(|| safe_resolve_in_project(&project_dir, cur_dir, cand))
                {
                    if pair.0.to_ascii_lowercase() != master_pdf_rel {
                        found = Some(pair);
                        break;
                    }
                }
            }
            if let Some((rel, abs)) = found {
                add_file(&mut collected, rel, "image", abs)?;
            } else if warned_missing.insert(format!("img:{raw_img}")) {
                collected
                    .warnings
                    .push(format!("Image introuvable ou hors projet : {raw_img}"));
            }
        }

        // 3. Bibliographies (\bibliography{a,b} et \addbibresource{refs.bib})
        for raw_bib_list in extract_command_braces(&content, &["bibliography"]) {
            has_bibliography = true;
            for entry in raw_bib_list.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                let with_ext = if entry.to_ascii_lowercase().ends_with(".bib") {
                    entry.to_string()
                } else {
                    format!("{entry}.bib")
                };
                if let Some((rel, abs)) = safe_resolve_in_project(&project_dir, &project_dir, &with_ext)
                    .or_else(|| safe_resolve_in_project(&project_dir, cur_dir, &with_ext))
                {
                    add_file(&mut collected, rel, "bib", abs)?;
                } else if warned_missing.insert(format!("bib:{with_ext}")) {
                    collected
                        .warnings
                        .push(format!("Bibliographie introuvable : {with_ext}"));
                }
            }
        }
        for raw_bib in extract_command_braces(&content, &["addbibresource"]) {
            has_bibliography = true;
            if let Some((rel, abs)) = safe_resolve_in_project(&project_dir, &project_dir, &raw_bib)
                .or_else(|| safe_resolve_in_project(&project_dir, cur_dir, &raw_bib))
            {
                add_file(&mut collected, rel, "bib", abs)?;
            } else if warned_missing.insert(format!("bib:{raw_bib}")) {
                collected
                    .warnings
                    .push(format!("Bibliographie introuvable : {raw_bib}"));
            }
        }

        // 4. Classes et paquets locaux (.cls / .sty) présents dans le dossier projet
        for raw_cls in extract_command_braces(&content, &["documentclass"]) {
            let name = format!("{raw_cls}.cls");
            if let Some((rel, abs)) = safe_resolve_in_project(&project_dir, &project_dir, &name) {
                add_file(&mut collected, rel, "style", abs)?;
            }
        }
        for raw_pkgs in extract_command_braces(&content, &["usepackage", "RequirePackage"]) {
            for pkg in raw_pkgs.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                let name = format!("{pkg}.sty");
                if let Some((rel, abs)) = safe_resolve_in_project(&project_dir, &project_dir, &name) {
                    add_file(&mut collected, rel, "style", abs)?;
                }
            }
        }
    }

    // 5. En mode arXiv : inclure <master_stem>.bbl si présent (racine ou .wathiqa/cache/build/)
    if preset == BundlePreset::Arxiv {
        let bbl_root = project_dir.join(format!("{master_stem}.bbl"));
        let bbl_build = project_dir
            .join(".wathiqa")
            .join("cache")
            .join("build")
            .join(format!("{master_stem}.bbl"));
        let chosen_bbl = if bbl_root.is_file() {
            Some(bbl_root)
        } else if bbl_build.is_file() {
            Some(bbl_build)
        } else {
            None
        };
        if let Some(bbl_path) = chosen_bbl {
            add_file(&mut collected, format!("{master_stem}.bbl"), "bbl", bbl_path)?;
        } else if has_bibliography {
            collected.warnings.push(
                "Compilez d'abord le document pour générer le fichier .bbl requis par arXiv."
                    .to_string(),
            );
        }
    }

    Ok(collected)
}

pub fn preview_project_bundle(
    master_tex_path: &Path,
    preset: BundlePreset,
) -> Result<BundlePreview, BundleError> {
    let collected = collect_bundle(master_tex_path, preset)?;
    let files = collected
        .files
        .into_iter()
        .map(|(relative_path, (kind, _p, size_bytes))| BundleFileItem {
            relative_path,
            kind: kind.to_string(),
            size_bytes,
        })
        .collect();
    Ok(BundlePreview {
        master_file: collected.master_file,
        preset,
        files,
        warnings: collected.warnings,
        total_bytes: collected.total_bytes,
    })
}

fn crc32_ieee(data: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xEDB8_8320;
            } else {
                crc >>= 1;
            }
        }
    }
    !crc
}

/// Construit une archive ZIP standard (méthode STORE, CRC-32 IEEE, flag UTF-8 `0x0800`).
pub fn build_zip_archive(entries: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut central_dir = Vec::new();

    for (name, data) in entries {
        let name_bytes = name.as_bytes();
        let crc = crc32_ieee(data);
        let size = data.len() as u32;
        let local_offset = out.len() as u32;

        // Local file header (30 bytes + name)
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        out.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 filename flag
        out.extend_from_slice(&0u16.to_le_bytes()); // method: STORE
        out.extend_from_slice(&0u16.to_le_bytes()); // mod time
        out.extend_from_slice(&0x0021u16.to_le_bytes()); // mod date (1980-01-01)
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes()); // compressed size
        out.extend_from_slice(&size.to_le_bytes()); // uncompressed size
        out.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra len
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(data);

        // Central directory header (46 bytes + name)
        central_dir.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version made by
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version needed
        central_dir.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 flag
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // method: STORE
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // mod time
        central_dir.extend_from_slice(&0x0021u16.to_le_bytes()); // mod date
        central_dir.extend_from_slice(&crc.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // extra len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // comment len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // disk number
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
        central_dir.extend_from_slice(&0u32.to_le_bytes()); // external attrs
        central_dir.extend_from_slice(&local_offset.to_le_bytes());
        central_dir.extend_from_slice(name_bytes);
    }

    let cd_offset = out.len() as u32;
    let cd_size = central_dir.len() as u32;
    let count = entries.len() as u16;
    out.extend_from_slice(&central_dir);

    // End of central directory record (22 bytes)
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // disk number
    out.extend_from_slice(&0u16.to_le_bytes()); // cd start disk
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // comment len
    out
}

pub fn export_project_zip_bytes(
    master_tex_path: &Path,
    preset: BundlePreset,
) -> Result<Vec<u8>, BundleError> {
    let collected = collect_bundle(master_tex_path, preset)?;
    let mut entries = Vec::with_capacity(collected.files.len());
    for (rel, (_kind, path, _size)) in collected.files {
        let bytes = fs::read(&path).map_err(|source| BundleError::Io {
            path: path.display().to_string(),
            source,
        })?;
        entries.push((rel, bytes));
    }
    Ok(build_zip_archive(&entries))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("wathiqa-bundle-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn bundles_multifile_project_with_images_bib_and_arxiv_bbl_excluding_aux_and_main_pdf() {
        let dir = make_temp("arxiv");
        fs::create_dir_all(dir.join("chapters")).unwrap();
        fs::create_dir_all(dir.join("images")).unwrap();
        fs::create_dir_all(dir.join(".wathiqa/cache/build")).unwrap();

        let main = dir.join("main.tex");
        fs::write(
            &main,
            "\\documentclass{report}\n\\usepackage{mystyle}\n\\begin{document}\n\\input{chapters/ch1}\n\\includegraphics{images/fig}\n\\bibliography{refs}\n\\end{document}\n",
        )
        .unwrap();
        fs::write(dir.join("chapters/ch1.tex"), "\\chapter{Un}\n").unwrap();
        fs::write(dir.join("images/fig.pdf"), b"%PDF-1.4\nfig").unwrap();
        fs::write(dir.join("refs.bib"), "@article{a, title={T}}\n").unwrap();
        fs::write(dir.join("mystyle.sty"), "\\ProvidesPackage{mystyle}\n").unwrap();
        // Artefacts exclus
        fs::write(dir.join("main.aux"), "aux").unwrap();
        fs::write(dir.join("main.pdf"), b"%PDF-1.7\ncompiled").unwrap();
        fs::write(dir.join("unused.png"), b"unused").unwrap();
        // .bbl généré dans .wathiqa/cache/build/
        fs::write(dir.join(".wathiqa/cache/build/main.bbl"), "\\begin{thebibliography}{1}").unwrap();

        let preview = preview_project_bundle(&main, BundlePreset::Arxiv).unwrap();
        let paths: Vec<&str> = preview
            .files
            .iter()
            .map(|f| f.relative_path.as_str())
            .collect();
        assert!(paths.contains(&"main.tex"));
        assert!(paths.contains(&"chapters/ch1.tex"));
        assert!(paths.contains(&"images/fig.pdf"));
        assert!(paths.contains(&"refs.bib"));
        assert!(paths.contains(&"mystyle.sty"));
        assert!(paths.contains(&"main.bbl"));
        assert!(!paths.contains(&"main.aux"));
        assert!(!paths.contains(&"main.pdf"));
        assert!(!paths.contains(&"unused.png"));
        assert!(preview.warnings.is_empty());

        let zip = export_project_zip_bytes(&main, BundlePreset::Arxiv).unwrap();
        assert!(zip.starts_with(b"PK\x03\x04"));
        assert!(zip.windows(4).any(|w| w == b"PK\x05\x06"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocks_parent_traversal_and_reports_missing_figure_warning() {
        let dir = make_temp("warn");
        let main = dir.join("main.tex");
        fs::write(
            &main,
            "\\documentclass{article}\n\\begin{document}\n\\input{../secret.tex}\n\\includegraphics{missing_fig}\n\\bibliography{refs}\n\\end{document}\n",
        )
        .unwrap();

        let preview = preview_project_bundle(&main, BundlePreset::Arxiv).unwrap();
        assert_eq!(preview.files.len(), 1);
        assert!(preview.warnings.iter().any(|w| w.contains("secret.tex")));
        assert!(preview.warnings.iter().any(|w| w.contains("missing_fig")));
        assert!(preview.warnings.iter().any(|w| w.contains(".bbl")));

        let _ = fs::remove_dir_all(&dir);
    }
}
