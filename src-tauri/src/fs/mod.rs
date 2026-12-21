//! Lecture/écriture atomique UTF-8 de fichiers `.tex`, préservation stricte `LF`/`CRLF` et BOM,
//! détection du dossier `.wathiqa/` et protection en lecture seule du dossier `corpus/`.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use thiserror::Error;

static TMP_COUNTER: AtomicU64 = AtomicU64::new(1);
const UTF8_BOM: &str = "\u{FEFF}";

#[derive(Debug, Error)]
pub enum FsError {
    #[error("Fichier introuvable : {0}")]
    NotFound(String),
    #[error("Encodage UTF-8 invalide dans {path} : {reason}")]
    InvalidUtf8 { path: String, reason: String },
    #[error("Fichier PDF invalide ou vide : {0}")]
    InvalidPdf(String),
    #[error("Écriture refusée : {0} appartient au dossier protégé corpus/ (lecture seule)")]
    ReadOnlyCorpus(String),
    #[error("Chemin invalide (dossier parent manquant) : {0}")]
    InvalidPath(String),
    #[error("Erreur disque sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl Serialize for FsError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LineEnding {
    #[serde(rename = "LF")]
    Lf,
    #[serde(rename = "CRLF")]
    Crlf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TexDocument {
    pub path: String,
    pub file_name: String,
    /// Contenu normalisé en `\n` (sans BOM) pour l'édition dans l'interface.
    pub content: String,
    /// Fin de ligne d'origine (`LF` ou `CRLF`), restaurée à l'identique lors de la sauvegarde.
    pub line_ending: LineEnding,
    /// Présence d'un BOM UTF-8 (`EF BB BF`) dans le fichier d'origine.
    pub has_bom: bool,
    /// Empreinte SHA-256 des octets exacts sur disque.
    pub sha256: String,
    /// Indique si le projet parent contient un dossier `.wathiqa/`.
    pub has_wathiqa_dir: bool,
    /// Chemin du dossier `.wathiqa/` détecté, le cas échéant.
    pub wathiqa_dir: Option<String>,
    /// Indique si le fichier se trouve dans un dossier `corpus/` verrouillé par `manifest.json`.
    pub is_readonly_corpus: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub path: String,
    pub sha256: String,
    pub bytes_written: usize,
    pub line_ending: LineEnding,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_tex: bool,
    pub is_image: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedImage {
    /// Chemin propre avec `/` à insérer dans `\includegraphics{...}`.
    pub latex_path: String,
    /// Chemin complet du fichier image final sur disque.
    pub full_path: String,
    pub copied_to_images_dir: bool,
}

/// Détecte la convention de fin de ligne dominante d'un texte brut.
pub fn detect_line_ending(raw: &str) -> LineEnding {
    let mut crlf_count = 0usize;
    let mut lf_only_count = 0usize;
    let bytes = raw.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'\n' {
            if i > 0 && bytes[i - 1] == b'\r' {
                crlf_count += 1;
            } else {
                lf_only_count += 1;
            }
        }
    }
    if crlf_count > 0 && crlf_count >= lf_only_count {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    }
}

/// Encode le contenu de l'éditeur vers les octets exacts à écrire sur disque,
/// en restaurant `LF` ou `CRLF` sans jamais doubler `\r\r\n`, ainsi que le BOM éventuel.
pub fn encode_with_format(content: &str, line_ending: LineEnding, has_bom: bool) -> Vec<u8> {
    let without_bom = content.strip_prefix(UTF8_BOM).unwrap_or(content);
    let normalized_lf = without_bom.replace("\r\n", "\n");
    let body = match line_ending {
        LineEnding::Lf => normalized_lf,
        LineEnding::Crlf => normalized_lf.replace('\n', "\r\n"),
    };

    let mut out = Vec::with_capacity(body.len() + if has_bom { 3 } else { 0 });
    if has_bom {
        out.extend_from_slice(UTF8_BOM.as_bytes());
    }
    out.extend_from_slice(body.as_bytes());
    out
}

pub fn sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

/// Cherche `.wathiqa/` dans le dossier du fichier ou son dossier parent immédiat (cas `figures/schema1.tex`).
pub fn find_wathiqa_dir(file_path: &Path) -> Option<PathBuf> {
    let parent = file_path.parent()?;
    let direct = parent.join(".wathiqa");
    if direct.is_dir() {
        return Some(direct);
    }
    let grand_parent = parent.parent()?;
    let up_one = grand_parent.join(".wathiqa");
    if up_one.is_dir() {
        return Some(up_one);
    }
    None
}

/// Vérifie si `file_path` appartient au dossier `corpus/` verrouillé (présence de `manifest.json` dans `corpus/`).
pub fn is_protected_corpus_path(file_path: &Path) -> bool {
    for ancestor in file_path.ancestors() {
        let is_named_corpus = ancestor
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n == "corpus")
            .unwrap_or(false);
        if is_named_corpus && ancestor.join("manifest.json").is_file() {
            return true;
        }
    }
    false
}

/// Lit un fichier `.tex` en validant strictement son encodage UTF-8 et ses métadonnées de fin de ligne.
pub fn read_tex_file(path: &Path) -> Result<TexDocument, FsError> {
    if !path.exists() {
        return Err(FsError::NotFound(path.display().to_string()));
    }
    let bytes = fs::read(path).map_err(|source| FsError::Io {
        path: path.display().to_string(),
        source,
    })?;

    let raw_str = std::str::from_utf8(&bytes).map_err(|e| FsError::InvalidUtf8 {
        path: path.display().to_string(),
        reason: e.to_string(),
    })?;

    let sha256 = sha256_bytes(&bytes);
    let has_bom = raw_str.starts_with(UTF8_BOM);
    let without_bom = raw_str.strip_prefix(UTF8_BOM).unwrap_or(raw_str);
    let line_ending = detect_line_ending(without_bom);
    let content = without_bom.replace("\r\n", "\n");

    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let wathiqa_dir = find_wathiqa_dir(&canonical);
    let is_readonly_corpus = is_protected_corpus_path(&canonical);
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("sans-titre.tex")
        .to_string();

    Ok(TexDocument {
        path: canonical.display().to_string(),
        file_name,
        content,
        line_ending,
        has_bom,
        sha256,
        has_wathiqa_dir: wathiqa_dir.is_some(),
        wathiqa_dir: wathiqa_dir.map(|p| p.display().to_string()),
        is_readonly_corpus,
    })
}

struct TempFileGuard {
    path: PathBuf,
    disarmed: bool,
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        if !self.disarmed {
            let _ = fs::remove_file(&self.path);
        }
    }
}

/// Écrit un fichier `.tex` de manière atomique (fichier temporaire frère + `sync_all` + `rename`).
pub fn write_tex_file_atomic(
    path: &Path,
    content: &str,
    line_ending: LineEnding,
    has_bom: bool,
) -> Result<SaveResult, FsError> {
    let check_target = if path.exists() {
        fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
    } else {
        path.to_path_buf()
    };

    if is_protected_corpus_path(&check_target) {
        return Err(FsError::ReadOnlyCorpus(check_target.display().to_string()));
    }

    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| FsError::InvalidPath(path.display().to_string()))?;

    fs::create_dir_all(parent).map_err(|source| FsError::Io {
        path: parent.display().to_string(),
        source,
    })?;

    let base_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| FsError::InvalidPath(path.display().to_string()))?;

    let existing_perms = fs::metadata(path).ok().map(|m| m.permissions());
    let encoded = encode_with_format(content, line_ending, has_bom);
    let sha256 = sha256_bytes(&encoded);

    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let tmp_path = parent.join(format!(".{base_name}.wathiqa-{pid}-{seq}.tmp"));

    let mut guard = TempFileGuard {
        path: tmp_path.clone(),
        disarmed: false,
    };

    {
        let mut tmp_file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)
            .map_err(|source| FsError::Io {
                path: tmp_path.display().to_string(),
                source,
            })?;

        if let Some(perms) = existing_perms {
            let _ = tmp_file.set_permissions(perms);
        }

        tmp_file
            .write_all(&encoded)
            .map_err(|source| FsError::Io {
                path: tmp_path.display().to_string(),
                source,
            })?;

        tmp_file.sync_all().map_err(|source| FsError::Io {
            path: tmp_path.display().to_string(),
            source,
        })?;
    }

    fs::rename(&tmp_path, path).map_err(|source| FsError::Io {
        path: path.display().to_string(),
        source,
    })?;
    guard.disarmed = true;

    if let Ok(dir_file) = File::open(parent) {
        let _ = dir_file.sync_all();
    }

    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    Ok(SaveResult {
        path: canonical.display().to_string(),
        sha256,
        bytes_written: encoded.len(),
        line_ending,
    })
}

/// Liste les sous-dossiers et fichiers `.tex` d'un dossier pour l'explorateur intégré.
pub fn list_tex_directory(dir: &Path) -> Result<Vec<DirEntryItem>, FsError> {
    if !dir.is_dir() {
        return Err(FsError::NotFound(dir.display().to_string()));
    }
    let mut items = Vec::new();
    let entries = fs::read_dir(dir).map_err(|source| FsError::Io {
        path: dir.display().to_string(),
        source,
    })?;

    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') && name != ".wathiqa" {
            continue;
        }
        let is_dir = path.is_dir();
        let ext_lower = path
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase);
        let is_tex = !is_dir && ext_lower.as_deref() == Some("tex");
        let is_image = !is_dir
            && matches!(
                ext_lower.as_deref(),
                Some("png" | "jpg" | "jpeg" | "webp" | "svg" | "eps")
            );
        if is_dir || is_tex || is_image {
            items.push(DirEntryItem {
                name: name.to_string(),
                path: path.display().to_string(),
                is_dir,
                is_tex,
                is_image,
            });
        }
    }

    items.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(items)
}

/// Lit les octets bruts d'un fichier `.pdf` compilé en vérifiant son en-tête `%PDF-`.
pub fn read_pdf_bytes(path: &Path) -> Result<Vec<u8>, FsError> {
    if !path.is_file() {
        return Err(FsError::NotFound(path.display().to_string()));
    }
    let bytes = fs::read(path).map_err(|source| FsError::Io {
        path: path.display().to_string(),
        source,
    })?;
    if bytes.len() < 5 || &bytes[..5] != b"%PDF-" {
        return Err(FsError::InvalidPdf(path.display().to_string()));
    }
    Ok(bytes)
}

fn sanitize_graphic_filename(raw_name: &str) -> String {
    let p = Path::new(raw_name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("image");
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("png");
    let mut clean_stem = String::with_capacity(stem.len());
    let mut prev_underscore = false;
    for c in stem.chars() {
        if c.is_ascii_alphanumeric() || c == '-' {
            clean_stem.push(c);
            prev_underscore = false;
        } else if !prev_underscore {
            clean_stem.push('_');
            prev_underscore = true;
        }
    }
    let trimmed = clean_stem.trim_matches('_');
    let final_stem = if trimmed.is_empty() { "image" } else { trimmed };
    format!("{final_stem}.{}", ext.to_ascii_lowercase())
}

pub fn doc_stem_from_tex_path(tex_path: &Path) -> String {
    let raw = tex_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("document");
    let mut cleaned = String::with_capacity(raw.len());
    let mut prev_dash = false;
    for c in raw.chars() {
        if c.is_ascii_alphanumeric() || c == '_' {
            cleaned.push(c);
            prev_dash = false;
        } else if c == '-' {
            if !prev_dash {
                cleaned.push('-');
                prev_dash = true;
            }
        } else if !prev_dash {
            cleaned.push('-');
            prev_dash = true;
        }
    }
    let trimmed = cleaned.trim_matches(|c| c == '-' || c == '_');
    if trimmed.is_empty() {
        "document".to_string()
    } else {
        trimmed.to_string()
    }
}

fn write_image_bytes_to_images_dir(
    proj_dir: &Path,
    doc_stem: Option<&str>,
    raw_name: &str,
    src_bytes: &[u8],
) -> Result<ImportedImage, FsError> {
    let (images_dir, rel_prefix) = match doc_stem {
        Some(stem) if !stem.trim().is_empty() => (
            proj_dir.join(stem).join("images"),
            format!("{stem}/images"),
        ),
        _ => (proj_dir.join("images"), "images".to_string()),
    };
    fs::create_dir_all(&images_dir).map_err(|source| FsError::Io {
        path: images_dir.display().to_string(),
        source,
    })?;

    let clean_name = sanitize_graphic_filename(raw_name);
    let src_hash = sha256_bytes(src_bytes);

    let stem = Path::new(&clean_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");
    let ext = Path::new(&clean_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png");

    let mut chosen_name = clean_name.clone();
    let mut counter = 2usize;
    loop {
        let candidate = images_dir.join(&chosen_name);
        if !candidate.exists() {
            let tmp = images_dir.join(format!(
                ".{chosen_name}.wathiqa-img-{}.tmp",
                TMP_COUNTER.fetch_add(1, Ordering::Relaxed)
            ));
            fs::write(&tmp, src_bytes).map_err(|source| FsError::Io {
                path: tmp.display().to_string(),
                source,
            })?;
            fs::rename(&tmp, &candidate).map_err(|source| FsError::Io {
                path: candidate.display().to_string(),
                source,
            })?;
            return Ok(ImportedImage {
                latex_path: format!("{rel_prefix}/{chosen_name}"),
                full_path: candidate.display().to_string(),
                copied_to_images_dir: true,
            });
        }
        // Si un fichier identique existe déjà au même SHA-256, on le réutilise directement
        if let Ok(existing_bytes) = fs::read(&candidate) {
            if sha256_bytes(&existing_bytes) == src_hash {
                return Ok(ImportedImage {
                    latex_path: format!("{rel_prefix}/{chosen_name}"),
                    full_path: candidate.display().to_string(),
                    copied_to_images_dir: false,
                });
            }
        }
        chosen_name = format!("{stem}-{counter}.{ext}");
        counter += 1;
    }
}

/// Importe une image dans `<dossier_projet>/images/` (écriture atomique sans écrasement silencieux)
/// ou calcule son chemin relatif/absolu propre pour `\includegraphics{...}`.
pub fn import_image_to_project(
    project_tex_path: Option<&str>,
    source_image_path: &Path,
    copy_to_images_dir: bool,
) -> Result<ImportedImage, FsError> {
    if !source_image_path.is_file() {
        return Err(FsError::NotFound(source_image_path.display().to_string()));
    }
    let src_canonical =
        fs::canonicalize(source_image_path).unwrap_or_else(|_| source_image_path.to_path_buf());

    let tex_opt = project_tex_path.map(str::trim).filter(|s| !s.is_empty());
    if let Some(tex_str) = tex_opt {
        let tex_path = fs::canonicalize(tex_str).unwrap_or_else(|_| PathBuf::from(tex_str));
        if let Some(proj_dir) = tex_path.parent() {
            if copy_to_images_dir && !is_protected_corpus_path(&tex_path) {
                let raw_name = src_canonical
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("image.png");
                let src_bytes = fs::read(&src_canonical).map_err(|source| FsError::Io {
                    path: src_canonical.display().to_string(),
                    source,
                })?;
                let doc_stem = doc_stem_from_tex_path(&tex_path);
                return write_image_bytes_to_images_dir(proj_dir, Some(&doc_stem), raw_name, &src_bytes);
            }

            // Si l'image est déjà dans un sous-dossier du projet, retourner un chemin relatif
            if let Ok(rel) = src_canonical.strip_prefix(proj_dir) {
                return Ok(ImportedImage {
                    latex_path: rel.to_string_lossy().replace('\\', "/"),
                    full_path: src_canonical.display().to_string(),
                    copied_to_images_dir: false,
                });
            }
        }
    }

    Ok(ImportedImage {
        latex_path: src_canonical.to_string_lossy().replace('\\', "/"),
        full_path: src_canonical.display().to_string(),
        copied_to_images_dir: false,
    })
}

const IMPORTABLE_GRAPHIC_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "svg", "pdf", "eps"];

/// Importe directement les octets d'une image/logo (ex. sélectionnée via `<input type="file">`)
/// dans `<dossier_projet>/images/` avec écriture atomique et déduplication SHA-256.
pub fn import_image_bytes_to_project(
    project_tex_path: Option<&str>,
    file_name: &str,
    bytes: &[u8],
) -> Result<ImportedImage, FsError> {
    if bytes.is_empty() {
        return Err(FsError::InvalidPath("Fichier image vide".to_string()));
    }
    if bytes.len() as u64 > MAX_PROJECT_IMAGE_BYTES {
        return Err(FsError::InvalidPath(format!(
            "Image trop volumineuse (> 15 Mio) : {file_name}"
        )));
    }
    let clean_raw_name = Path::new(file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("logo.png");
    let ext = Path::new(clean_raw_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !IMPORTABLE_GRAPHIC_EXTS.contains(&ext.as_str()) {
        return Err(FsError::InvalidPath(format!(
            "Extension graphique non supportée : .{ext}"
        )));
    }

    let tex_str = project_tex_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| FsError::InvalidPath("Enregistrez le document .tex avant d'importer sur disque".to_string()))?;

    let tex_path = fs::canonicalize(tex_str).unwrap_or_else(|_| PathBuf::from(tex_str));
    if is_protected_corpus_path(&tex_path) {
        return Err(FsError::ReadOnlyCorpus(tex_path.display().to_string()));
    }
    let proj_dir = tex_path
        .parent()
        .ok_or_else(|| FsError::InvalidPath(tex_str.to_string()))?;

    let doc_stem = doc_stem_from_tex_path(&tex_path);
    write_image_bytes_to_images_dir(proj_dir, Some(&doc_stem), clean_raw_name, bytes)
}

/// Lit les octets d'une image locale sélectionnée explicitement par l'utilisateur
/// (utile pour prévisualiser une photo dans un brouillon non encore enregistré).
pub fn read_local_graphic_bytes(source_path: &Path) -> Result<Vec<u8>, FsError> {
    if !source_path.is_file() {
        return Err(FsError::NotFound(source_path.display().to_string()));
    }
    let ext = source_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !PREVIEWABLE_GRAPHIC_EXTS.contains(&ext.as_str()) {
        return Err(FsError::InvalidPath(format!(
            "Format d'image non supporté : .{ext}"
        )));
    }
    let meta = fs::metadata(source_path).map_err(|source| FsError::Io {
        path: source_path.display().to_string(),
        source,
    })?;
    if meta.len() > MAX_PROJECT_IMAGE_BYTES {
        return Err(FsError::InvalidPath(format!(
            "Image trop volumineuse (> 15 Mio) : {}",
            source_path.display()
        )));
    }
    fs::read(source_path).map_err(|source| FsError::Io {
        path: source_path.display().to_string(),
        source,
    })
}

fn copy_dir_files_recursive(src: &Path, dst: &Path) -> Result<usize, FsError> {
    if !src.is_dir() {
        return Ok(0);
    }
    fs::create_dir_all(dst).map_err(|source| FsError::Io {
        path: dst.display().to_string(),
        source,
    })?;
    let mut copied = 0usize;
    let entries = fs::read_dir(src).map_err(|source| FsError::Io {
        path: src.display().to_string(),
        source,
    })?;
    for entry in entries.flatten() {
        let p = entry.path();
        let target = dst.join(entry.file_name());
        if p.is_dir() {
            copied += copy_dir_files_recursive(&p, &target)?;
        } else if p.is_file() && !target.exists() {
            fs::copy(&p, &target).map_err(|source| FsError::Io {
                path: target.display().to_string(),
                source,
            })?;
            copied += 1;
        }
    }
    Ok(copied)
}

/// Copie les dossiers d'accompagnement (`<old_stem>/` ou anciens `.wathiqa/`, `images/`,
/// `wathiqa-theme.tex`) vers `<new_dir>/<new_stem>/` lors d'un Enregistrer sous / renommage,
/// sans supprimer l'ancien dossier (sécurité totale).
pub fn copy_document_support_assets(
    old_tex_path: &str,
    new_tex_path: &str,
) -> Result<usize, FsError> {
    let old_path = Path::new(old_tex_path.trim());
    let new_path = Path::new(new_tex_path.trim());
    let Some(old_dir) = old_path.parent() else {
        return Ok(0);
    };
    let Some(new_dir) = new_path.parent() else {
        return Ok(0);
    };
    if is_protected_corpus_path(new_path) {
        return Err(FsError::ReadOnlyCorpus(new_path.display().to_string()));
    }
    let old_stem = doc_stem_from_tex_path(old_path);
    let new_stem = doc_stem_from_tex_path(new_path);
    if old_dir == new_dir && old_stem == new_stem {
        return Ok(0);
    }

    let target_folder = new_dir.join(&new_stem);
    fs::create_dir_all(&target_folder).map_err(|source| FsError::Io {
        path: target_folder.display().to_string(),
        source,
    })?;

    let mut copied = 0usize;

    // 1. Copy previous <old_stem>/ images & pages JSON
    let old_folder = old_dir.join(&old_stem);
    if old_folder.is_dir() {
        copied += copy_dir_files_recursive(&old_folder.join("images"), &target_folder.join("images"))?;
        copied += copy_dir_files_recursive(&old_folder.join("pages"), &target_folder.join("pages"))?;
        for (src_name, dst_name) in [
            (format!("{old_stem}-cover.tex"), format!("{new_stem}-cover.tex")),
            (format!("{old_stem}-theme.tex"), format!("{new_stem}-theme.tex")),
            ("theme.json".to_string(), "theme.json".to_string()),
        ] {
            let s = old_folder.join(&src_name);
            let d = target_folder.join(&dst_name);
            if s.is_file() && !d.exists() {
                fs::copy(&s, &d).map_err(|source| FsError::Io {
                    path: d.display().to_string(),
                    source,
                })?;
                copied += 1;
            }
        }
    }

    // 2. Fallback copy from legacy .wathiqa/ & images/ & wathiqa-theme.tex
    copied += copy_dir_files_recursive(&old_dir.join("images"), &target_folder.join("images"))?;
    let legacy_wathiqa = old_dir.join(".wathiqa");
    if legacy_wathiqa.is_dir() {
        copied += copy_dir_files_recursive(&legacy_wathiqa.join("pages"), &target_folder.join("pages"))?;
        let legacy_cover = legacy_wathiqa.join("wathiqa-page-cover.tex");
        let dst_cover = target_folder.join(format!("{new_stem}-cover.tex"));
        if legacy_cover.is_file() && !dst_cover.exists() {
            fs::copy(&legacy_cover, &dst_cover).map_err(|source| FsError::Io {
                path: dst_cover.display().to_string(),
                source,
            })?;
            copied += 1;
        }
        let legacy_theme_json = legacy_wathiqa.join("theme.json");
        let dst_theme_json = target_folder.join("theme.json");
        if legacy_theme_json.is_file() && !dst_theme_json.exists() {
            fs::copy(&legacy_theme_json, &dst_theme_json).map_err(|source| FsError::Io {
                path: dst_theme_json.display().to_string(),
                source,
            })?;
            copied += 1;
        }
    }
    let legacy_theme_tex = old_dir.join("wathiqa-theme.tex");
    let dst_theme_tex = target_folder.join(format!("{new_stem}-theme.tex"));
    if legacy_theme_tex.is_file() && !dst_theme_tex.exists() {
        fs::copy(&legacy_theme_tex, &dst_theme_tex).map_err(|source| FsError::Io {
            path: dst_theme_tex.display().to_string(),
            source,
        })?;
        copied += 1;
    }

    Ok(copied)
}

const MAX_PROJECT_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
const PREVIEWABLE_GRAPHIC_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "svg", "pdf"];

/// Lit de manière sécurisée les octets d'une image ou d'un logo (raster, SVG ou PDF) du projet
/// pour l'aperçu dans l'éditeur visuel et l'atelier page de garde.
/// Bloque toute évasion hors du répertoire du projet (`../` ou liens symboliques), toute extension
/// hors liste blanche (`png`, `jpg`, `jpeg`, `webp`, `gif`, `svg`, `pdf`) et tout fichier > 15 Mio.
pub fn read_project_image_bytes(
    project_tex_path: Option<&str>,
    relative_image_path: &str,
) -> Result<Vec<u8>, FsError> {
    let raw_rel = relative_image_path.trim();
    if raw_rel.is_empty() || raw_rel.contains('\0') {
        return Err(FsError::InvalidPath(relative_image_path.to_string()));
    }

    let tex_str = project_tex_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| FsError::InvalidPath("Chemin du document .tex manquant".to_string()))?;

    let tex_path = Path::new(tex_str);
    let canonical_tex = fs::canonicalize(tex_path).unwrap_or_else(|_| tex_path.to_path_buf());
    let project_dir = canonical_tex
        .parent()
        .ok_or_else(|| FsError::InvalidPath(tex_str.to_string()))?;
    let canonical_project_dir = fs::canonicalize(project_dir).map_err(|source| FsError::Io {
        path: project_dir.display().to_string(),
        source,
    })?;

    let normalized_rel = raw_rel.replace('\\', "/");
    let rel_path = Path::new(&normalized_rel);
    let mut candidates: Vec<PathBuf> = Vec::new();
    let base_candidate = if rel_path.is_absolute() {
        rel_path.to_path_buf()
    } else {
        canonical_project_dir.join(rel_path)
    };
    candidates.push(base_candidate.clone());

    if rel_path.extension().is_none() {
        for ext in PREVIEWABLE_GRAPHIC_EXTS {
            candidates.push(canonical_project_dir.join(format!("{normalized_rel}.{ext}")));
        }
    }

    let mut chosen_canonical: Option<PathBuf> = None;
    for candidate in candidates {
        if let Ok(canon) = fs::canonicalize(&candidate) {
            if canon.is_file() {
                chosen_canonical = Some(canon);
                break;
            }
        }
    }

    let canonical = chosen_canonical.ok_or_else(|| FsError::NotFound(raw_rel.to_string()))?;
    if !canonical.starts_with(&canonical_project_dir) {
        return Err(FsError::InvalidPath(format!(
            "Accès image refusé hors du dossier projet : {raw_rel}"
        )));
    }

    let ext = canonical
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !PREVIEWABLE_GRAPHIC_EXTS.contains(&ext.as_str()) {
        return Err(FsError::InvalidPath(format!(
            "Extension image non autorisée pour l'aperçu : .{ext}"
        )));
    }

    let meta = fs::metadata(&canonical).map_err(|source| FsError::Io {
        path: canonical.display().to_string(),
        source,
    })?;
    if meta.len() > MAX_PROJECT_IMAGE_BYTES {
        return Err(FsError::InvalidPath(format!(
            "Image trop volumineuse (> 15 Mio) : {raw_rel}"
        )));
    }

    fs::read(&canonical).map_err(|source| FsError::Io {
        path: canonical.display().to_string(),
        source,
    })
}

const SEARCH_ALLOWED_EXTS: &[&str] = &["tex", "sty", "cls", "bib"];
const SEARCH_IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    ".wathiqa",
    "dist",
    "build",
];
const MAX_SEARCH_RESULTS: usize = 500;
const MAX_SEARCH_FILE_BYTES: u64 = 5 * 1024 * 1024;
const MAX_SEARCH_DEPTH: usize = 10;
const MAX_MATCH_LINE_CHARS: usize = 220;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSearchMatch {
    pub file_path: String,
    pub relative_path: String,
    pub line: usize,
    pub column: usize,
    pub line_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSearchResult {
    pub matches: Vec<ProjectSearchMatch>,
    pub truncated: bool,
    pub files_scanned: usize,
}

fn truncate_line_around_char(line: &str, match_col_zero: usize) -> String {
    let chars: Vec<char> = line.chars().collect();
    if chars.len() <= MAX_MATCH_LINE_CHARS {
        return line.to_string();
    }
    let half = MAX_MATCH_LINE_CHARS / 2;
    let start = match_col_zero.saturating_sub(half);
    let end = (start + MAX_MATCH_LINE_CHARS).min(chars.len());
    let actual_start = end.saturating_sub(MAX_MATCH_LINE_CHARS);
    let mut out = String::with_capacity(MAX_MATCH_LINE_CHARS + 2);
    if actual_start > 0 {
        out.push('…');
    }
    for ch in &chars[actual_start..end] {
        out.push(*ch);
    }
    if end < chars.len() {
        out.push('…');
    }
    out
}

fn search_file_contents(
    root: &Path,
    file_path: &Path,
    needle: &str,
    case_sensitive: bool,
    matches: &mut Vec<ProjectSearchMatch>,
) -> bool {
    let Ok(bytes) = fs::read(file_path) else {
        return false;
    };
    let Ok(text) = std::str::from_utf8(&bytes) else {
        return false;
    };
    let rel = file_path
        .strip_prefix(root)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| file_path.display().to_string());
    let file_path_str = file_path.display().to_string();

    for (idx, line) in text.lines().enumerate() {
        let byte_pos = if case_sensitive {
            line.find(needle)
        } else {
            line.to_lowercase().find(needle)
        };
        let Some(pos) = byte_pos else {
            continue;
        };
        let col_zero = if case_sensitive {
            line[..pos].chars().count()
        } else {
            let lower = line.to_lowercase();
            lower[..pos].chars().count()
        };
        if matches.len() >= MAX_SEARCH_RESULTS {
            return true;
        }
        matches.push(ProjectSearchMatch {
            file_path: file_path_str.clone(),
            relative_path: rel.clone(),
            line: idx + 1,
            column: col_zero + 1,
            line_text: truncate_line_around_char(line, col_zero),
        });
        if matches.len() >= MAX_SEARCH_RESULTS {
            return true;
        }
    }
    false
}

fn walk_search_dir(
    root: &Path,
    current: &Path,
    depth: usize,
    needle: &str,
    case_sensitive: bool,
    matches: &mut Vec<ProjectSearchMatch>,
    files_scanned: &mut usize,
) -> bool {
    if depth > MAX_SEARCH_DEPTH {
        return false;
    }
    let Ok(read_dir) = fs::read_dir(current) else {
        return false;
    };
    let mut entries: Vec<PathBuf> = read_dir.flatten().map(|e| e.path()).collect();
    entries.sort();

    for path in entries {
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        let ftype = meta.file_type();
        if ftype.is_symlink() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if ftype.is_dir() {
            if name.starts_with('.') || SEARCH_IGNORED_DIRS.contains(&name) {
                continue;
            }
            if walk_search_dir(
                root,
                &path,
                depth + 1,
                needle,
                case_sensitive,
                matches,
                files_scanned,
            ) {
                return true;
            }
        } else if ftype.is_file() {
            if meta.len() > MAX_SEARCH_FILE_BYTES {
                continue;
            }
            let ext_ok = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| SEARCH_ALLOWED_EXTS.contains(&e.to_ascii_lowercase().as_str()))
                .unwrap_or(false);
            if !ext_ok {
                continue;
            }
            *files_scanned += 1;
            if search_file_contents(root, &path, needle, case_sensitive, matches) {
                return true;
            }
        }
    }
    false
}

/// Recherche textuelle bornée dans les fichiers source LaTeX du projet (`.tex`, `.sty`, `.cls`, `.bib`).
pub fn search_project_files(
    dir: &Path,
    query: &str,
    case_sensitive: bool,
) -> Result<ProjectSearchResult, FsError> {
    if !dir.is_dir() {
        return Err(FsError::NotFound(dir.display().to_string()));
    }
    if query.is_empty() {
        return Ok(ProjectSearchResult {
            matches: Vec::new(),
            truncated: false,
            files_scanned: 0,
        });
    }
    let root = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };
    let mut matches = Vec::new();
    let mut files_scanned = 0usize;
    let truncated = walk_search_dir(
        &root,
        &root,
        0,
        &needle,
        case_sensitive,
        &mut matches,
        &mut files_scanned,
    );
    Ok(ProjectSearchResult {
        matches,
        truncated,
        files_scanned,
    })
}

/// Retourne le SHA-256 courant d'un fichier sur disque (`Ok(None)` s'il n'existe plus).
pub fn get_file_sha256(path: &Path) -> Result<Option<String>, FsError> {
    if !path.is_file() {
        return Ok(None);
    }
    let bytes = fs::read(path).map_err(|source| FsError::Io {
        path: path.display().to_string(),
        source,
    })?;
    Ok(Some(sha256_bytes(&bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("wathiqa-fs-test-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn roundtrip_utf8_multilingual_and_lf_preserved() {
        let dir = make_temp_dir("lf");
        let path = dir.join("bilingue.tex");
        let original = "% !TEX program = lualatex\n\\section{Français : éàêù « test »}\n% عربي: تقرير اختبار 2026\n$x \\in \\mathbb{R}^n$\n";
        fs::write(&path, original.as_bytes()).unwrap();

        let doc = read_tex_file(&path).unwrap();
        assert_eq!(doc.line_ending, LineEnding::Lf);
        assert!(!doc.has_bom);
        assert_eq!(doc.content, original);

        let modified = doc.content.replace("2026", "2027");
        let save = write_tex_file_atomic(&path, &modified, doc.line_ending, doc.has_bom).unwrap();
        let disk_bytes = fs::read(&path).unwrap();
        assert_eq!(disk_bytes, modified.as_bytes());
        assert!(!disk_bytes.windows(2).any(|w| w == b"\r\n"));
        assert_eq!(save.sha256, sha256_bytes(&disk_bytes));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn roundtrip_crlf_and_bom_preserved_without_doubling_cr() {
        let dir = make_temp_dir("crlf");
        let path = dir.join("windows_texmaker.tex");
        let original_crlf = "\u{FEFF}\\documentclass{article}\r\n\\begin{document}\r\nBonjour — مرحبا\r\n\\end{document}\r\n";
        fs::write(&path, original_crlf.as_bytes()).unwrap();

        let doc = read_tex_file(&path).unwrap();
        assert_eq!(doc.line_ending, LineEnding::Crlf);
        assert!(doc.has_bom);
        assert!(!doc.content.contains('\r'));
        assert!(!doc.content.starts_with(UTF8_BOM));

        let edited_in_ui = doc.content.replace("Bonjour", "Bonsoir");
        write_tex_file_atomic(&path, &edited_in_ui, doc.line_ending, doc.has_bom).unwrap();

        let saved_bytes = fs::read(&path).unwrap();
        let expected = "\u{FEFF}\\documentclass{article}\r\n\\begin{document}\r\nBonsoir — مرحبا\r\n\\end{document}\r\n";
        assert_eq!(saved_bytes, expected.as_bytes());
        assert!(!saved_bytes.windows(3).any(|w| w == b"\r\r\n"));

        // Vérifie qu'aucun fichier temporaire `.wathiqa-*.tmp` ne traîne
        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains(".wathiqa-"))
            .collect();
        assert!(leftovers.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_wathiqa_dir_for_root_and_figures_subdir() {
        let dir = make_temp_dir("wathiqa-detect");
        fs::create_dir_all(dir.join(".wathiqa")).unwrap();
        fs::create_dir_all(dir.join("figures")).unwrap();
        let fig = dir.join("figures").join("schema1.tex");
        fs::write(&fig, "\\begin{tikzpicture}\\end{tikzpicture}\n").unwrap();

        let doc = read_tex_file(&fig).unwrap();
        assert!(doc.has_wathiqa_dir);
        assert!(doc.wathiqa_dir.unwrap().ends_with(".wathiqa"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocks_writes_to_protected_corpus_directory() {
        let dir = make_temp_dir("corpus-guard");
        let corpus = dir.join("corpus");
        fs::create_dir_all(&corpus).unwrap();
        fs::write(corpus.join("manifest.json"), "{\"version\":1}").unwrap();
        let sample = corpus.join("01-test.tex");
        fs::write(&sample, "original\n").unwrap();

        let doc = read_tex_file(&sample).unwrap();
        assert!(doc.is_readonly_corpus);

        let err = write_tex_file_atomic(&sample, "modifié\n", LineEnding::Lf, false).unwrap_err();
        assert!(matches!(err, FsError::ReadOnlyCorpus(_)));
        assert_eq!(fs::read_to_string(&sample).unwrap(), "original\n");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_invalid_utf8_without_silent_corruption() {
        let dir = make_temp_dir("bad-utf8");
        let path = dir.join("latin1.tex");
        fs::write(&path, &[0xff, 0xfe, b'a', b'\n']).unwrap();

        let err = read_tex_file(&path).unwrap_err();
        assert!(matches!(err, FsError::InvalidUtf8 { .. }));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_valid_pdf_bytes_and_rejects_corrupt_header() {
        let dir = make_temp_dir("pdf-bytes");
        let valid_pdf = dir.join("ok.pdf");
        fs::write(&valid_pdf, b"%PDF-1.7\n1 0 obj\n%%EOF\n").unwrap();
        let bytes = read_pdf_bytes(&valid_pdf).unwrap();
        assert!(bytes.starts_with(b"%PDF-1.7"));

        let bad_pdf = dir.join("bad.pdf");
        fs::write(&bad_pdf, b"not a pdf").unwrap();
        let err = read_pdf_bytes(&bad_pdf).unwrap_err();
        assert!(matches!(err, FsError::InvalidPdf(_)));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn imports_image_atomically_into_images_subdir_without_overwriting_different_file() {
        let dir = make_temp_dir("img-import");
        let proj = dir.join("mon-projet");
        fs::create_dir_all(&proj).unwrap();
        let tex = proj.join("main.tex");
        fs::write(&tex, "\\documentclass{article}\n").unwrap();

        let ext_img1 = dir.join("Mon Graphique (1).PNG");
        fs::write(&ext_img1, b"IMG_DATA_1").unwrap();

        let imported1 =
            import_image_to_project(Some(&tex.display().to_string()), &ext_img1, true).unwrap();
        assert_eq!(imported1.latex_path, "main/images/Mon_Graphique_1.png");
        assert!(imported1.copied_to_images_dir);

        // Réimporter exactement le même contenu réutilise `main/images/Mon_Graphique_1.png`
        let imported_same =
            import_image_to_project(Some(&tex.display().to_string()), &ext_img1, true).unwrap();
        assert_eq!(imported_same.latex_path, "main/images/Mon_Graphique_1.png");

        // Importer une image DIFFÉRENTE portant le même nom crée `-2.png` au lieu d'écraser !
        let other_dir = dir.join("autre");
        fs::create_dir_all(&other_dir).unwrap();
        let ext_img2 = other_dir.join("Mon Graphique (1).PNG");
        fs::write(&ext_img2, b"DIFFERENT_IMG_DATA").unwrap();
        let imported2 =
            import_image_to_project(Some(&tex.display().to_string()), &ext_img2, true).unwrap();
        assert_eq!(imported2.latex_path, "main/images/Mon_Graphique_1-2.png");

        // Rename / Save As copies support folder cleanly into new `<stem>/` without deleting old folder
        let renamed_tex = proj.join("nadhir.tex");
        let copied = copy_document_support_assets(
            &tex.display().to_string(),
            &renamed_tex.display().to_string(),
        )
        .unwrap();
        assert!(copied >= 2);
        assert!(proj.join("nadhir/images/Mon_Graphique_1.png").is_file());
        assert!(proj.join("main/images/Mon_Graphique_1.png").is_file());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_project_image_safely_and_blocks_traversal_and_non_images() {
        let dir = make_temp_dir("proj-img-read");
        let proj = dir.join("projet");
        let images = proj.join("images");
        fs::create_dir_all(&images).unwrap();

        let tex = proj.join("main.tex");
        fs::write(&tex, "\\documentclass{article}\n").unwrap();
        let img = images.join("courbe.png");
        fs::write(&img, b"\x89PNG\r\n\x1a\nDATA").unwrap();

        let outside_img = dir.join("secret.png");
        fs::write(&outside_img, b"\x89PNG\r\n\x1a\nOUTSIDE").unwrap();

        let ok_bytes =
            read_project_image_bytes(Some(&tex.display().to_string()), "images/courbe.png")
                .unwrap();
        assert_eq!(ok_bytes, b"\x89PNG\r\n\x1a\nDATA");

        // Sans extension -> résolution automatique `.png`
        let ok_no_ext =
            read_project_image_bytes(Some(&tex.display().to_string()), "images/courbe").unwrap();
        assert_eq!(ok_no_ext, b"\x89PNG\r\n\x1a\nDATA");

        // Bloque `../` hors projet
        let traversal =
            read_project_image_bytes(Some(&tex.display().to_string()), "../secret.png")
                .unwrap_err();
        assert!(matches!(traversal, FsError::InvalidPath(_)));

        // Bloque un fichier non-image (`.tex`)
        let non_image =
            read_project_image_bytes(Some(&tex.display().to_string()), "main.tex").unwrap_err();
        assert!(matches!(non_image, FsError::InvalidPath(_)));

        // Autorise SVG et PDF pour les logos de page de garde
        let svg_img = images.join("logo.svg");
        fs::write(&svg_img, b"<svg xmlns='http://www.w3.org/2000/svg'></svg>").unwrap();
        let svg_bytes =
            read_project_image_bytes(Some(&tex.display().to_string()), "images/logo.svg").unwrap();
        assert!(svg_bytes.starts_with(b"<svg"));

        let pdf_img = images.join("logo.pdf");
        fs::write(&pdf_img, b"%PDF-1.4\n").unwrap();
        let pdf_bytes =
            read_project_image_bytes(Some(&tex.display().to_string()), "images/logo.pdf").unwrap();
        assert!(pdf_bytes.starts_with(b"%PDF-"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn imports_image_bytes_atomically_and_deduplicates_by_sha256() {
        let dir = make_temp_dir("proj-img-bytes");
        let tex = dir.join("main.tex");
        fs::write(&tex, "\\documentclass{article}\n").unwrap();
        let tex_str = tex.display().to_string();

        let bytes_v1 = b"\x89PNG\r\n\x1a\nLOGO_V1";
        let first = import_image_bytes_to_project(Some(&tex_str), "Mon Logo ESB.png", bytes_v1)
            .unwrap();
        assert_eq!(first.latex_path, "main/images/Mon_Logo_ESB.png");
        assert!(first.copied_to_images_dir);

        // Même contenu -> réutilisation sans duplication
        let dup = import_image_bytes_to_project(Some(&tex_str), "Mon Logo ESB.png", bytes_v1)
            .unwrap();
        assert_eq!(dup.latex_path, "main/images/Mon_Logo_ESB.png");
        assert!(!dup.copied_to_images_dir);

        // Contenu différent -> suffixe -2
        let bytes_v2 = b"\x89PNG\r\n\x1a\nLOGO_V2";
        let second = import_image_bytes_to_project(Some(&tex_str), "Mon Logo ESB.png", bytes_v2)
            .unwrap();
        assert_eq!(second.latex_path, "main/images/Mon_Logo_ESB-2.png");
        assert!(second.copied_to_images_dir);

        // Extension non supportée refusée
        let bad = import_image_bytes_to_project(Some(&tex_str), "script.sh", b"echo hi").unwrap_err();
        assert!(matches!(bad, FsError::InvalidPath(_)));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn search_project_files_filters_extensions_ignores_git_node_modules_and_caps_500() {
        let dir = make_temp_dir("proj-search");
        fs::create_dir_all(dir.join("chapters")).unwrap();
        fs::create_dir_all(dir.join(".git")).unwrap();
        fs::create_dir_all(dir.join("node_modules")).unwrap();
        fs::create_dir_all(dir.join("target")).unwrap();

        fs::write(
            dir.join("main.tex"),
            "\\label{sec:root}\n\\input{chapters/ch1}\n",
        )
        .unwrap();
        fs::write(
            dir.join("chapters").join("ch1.tex"),
            "\\chapter{Un}\n\\label{sec:ch1}\n",
        )
        .unwrap();
        fs::write(dir.join("refs.bib"), "@article{k, title={\\label{in_bib}}}\n").unwrap();
        fs::write(dir.join("notes.txt"), "\\label{should_ignore}\n").unwrap();
        fs::write(dir.join(".git").join("HEAD.tex"), "\\label{git_ignore}\n").unwrap();
        fs::write(
            dir.join("node_modules").join("pkg.tex"),
            "\\label{nm_ignore}\n",
        )
        .unwrap();
        fs::write(dir.join("target").join("t.tex"), "\\label{target_ignore}\n").unwrap();

        let res = search_project_files(&dir, "\\LABEL{", false).unwrap();
        assert_eq!(res.files_scanned, 3);
        assert_eq!(res.matches.len(), 3);
        assert!(!res.truncated);
        assert!(res
            .matches
            .iter()
            .any(|m| m.relative_path == "chapters/ch1.tex" && m.line == 2));

        let sensitive = search_project_files(&dir, "\\LABEL{", true).unwrap();
        assert!(sensitive.matches.is_empty());

        // Test cap at 500
        let many_lines = "\\label{x}\n".repeat(600);
        fs::write(dir.join("many.tex"), many_lines).unwrap();
        let capped = search_project_files(&dir, "\\label{x}", true).unwrap();
        assert_eq!(capped.matches.len(), 500);
        assert!(capped.truncated);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn get_file_sha256_matches_read_tex_file_and_detects_external_edit() {
        let dir = make_temp_dir("sha256-watch");
        let missing = dir.join("nope.tex");
        assert_eq!(get_file_sha256(&missing).unwrap(), None);

        let file = dir.join("doc.tex");
        fs::write(&file, "v1\n").unwrap();
        let loaded = read_tex_file(&file).unwrap();
        assert_eq!(
            get_file_sha256(&file).unwrap().as_deref(),
            Some(loaded.sha256.as_str())
        );

        fs::write(&file, "v2 external\n").unwrap();
        assert_ne!(
            get_file_sha256(&file).unwrap().as_deref(),
            Some(loaded.sha256.as_str())
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
