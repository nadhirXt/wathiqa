//! Persistance atomique protégée par `wathiqa-hash` pour les pages visuelles
//! (page de garde & pages libres) dans `.wathiqa/pages/<id>.json` et `.wathiqa/wathiqa-page-<id>.tex`.

use crate::fs::{
    is_protected_corpus_path, sha256_bytes, write_tex_file_atomic, FsError, LineEnding,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use thiserror::Error;

const WATHIQA_SOURCE_PREFIX: &str = "% Généré par Wathiqa — source : ";
const WATHIQA_HASH_PREFIX: &str = "% wathiqa-hash: sha256:";

#[derive(Debug, Error)]
pub enum VisualPageError {
    #[error("Enregistrez d'abord le fichier .tex dans un dossier projet avant de sauvegarder une page visuelle ({0}).")]
    InvalidProjectPath(String),
    #[error("Identifiant de page visuelle invalide ({0}).")]
    InvalidPageId(String),
    #[error("Écriture refusée : {0} appartient au dossier protégé corpus/ (lecture seule).")]
    ReadOnlyCorpus(String),
    #[error("Le fichier {0} a été modifié manuellement (empreinte wathiqa-hash différente). Activez le remplacement forcé pour écraser.")]
    ManuallyModified(String),
    #[error("{0}")]
    Fs(#[from] FsError),
    #[error("Erreur disque sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl Serialize for VisualPageError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedVisualPage {
    pub id: String,
    pub page_json_path: String,
    pub page_tex_path: String,
    pub page_json: String,
    pub page_tex: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedProjectVisualPages {
    pub project_dir: String,
    pub is_readonly_corpus: bool,
    pub pages: Vec<LoadedVisualPage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedVisualPage {
    pub id: String,
    pub page_json_path: String,
    pub page_tex_path: String,
    pub sha256_tex: String,
}

fn validate_page_id(raw: &str) -> Result<String, VisualPageError> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty()
        || trimmed.len() > 64
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        return Err(VisualPageError::InvalidPageId(raw.to_string()));
    }
    Ok(trimmed)
}

fn resolve_project_dir(project_tex_path: &str) -> Result<PathBuf, VisualPageError> {
    let trimmed = project_tex_path.trim();
    if trimmed.is_empty() {
        return Err(VisualPageError::InvalidProjectPath("chemin vide".into()));
    }
    let path = PathBuf::from(trimmed);
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| VisualPageError::InvalidProjectPath(trimmed.to_string()))?;
    Ok(parent.to_path_buf())
}

fn verify_wathiqa_hash_untouched(content: &str) -> bool {
    let normalized = content.replace("\r\n", "\n");
    let mut lines = normalized.splitn(3, '\n');
    let Some(first) = lines.next() else {
        return false;
    };
    let Some(second) = lines.next() else {
        return false;
    };
    let Some(body) = lines.next() else {
        return false;
    };
    if !first.starts_with(WATHIQA_SOURCE_PREFIX) || !second.starts_with(WATHIQA_HASH_PREFIX) {
        return false;
    }
    let expected = second.trim_start_matches(WATHIQA_HASH_PREFIX).trim();
    if expected.len() != 64 || !expected.chars().all(|c| c.is_ascii_hexdigit()) {
        return false;
    }
    let actual = sha256_bytes(body.as_bytes());
    actual.eq_ignore_ascii_case(expected)
}

fn visual_page_tex_filename(doc_stem: &str, id: &str) -> String {
    if id == "cover" {
        format!("{doc_stem}-cover.tex")
    } else {
        format!("{doc_stem}-page-{id}.tex")
    }
}

pub fn list_project_visual_pages(
    project_tex_path: &str,
) -> Result<LoadedProjectVisualPages, VisualPageError> {
    let project_dir = resolve_project_dir(project_tex_path)?;
    let is_readonly = is_protected_corpus_path(&project_dir);
    let doc_stem = crate::fs::doc_stem_from_tex_path(std::path::Path::new(project_tex_path));

    let doc_support_dir = project_dir.join(&doc_stem);
    let doc_pages_dir = doc_support_dir.join("pages");
    let legacy_wathiqa_dir = project_dir.join(".wathiqa");
    let legacy_pages_dir = legacy_wathiqa_dir.join("pages");

    let (active_base_dir, active_pages_dir, use_new_naming) = if doc_pages_dir.is_dir() {
        (doc_support_dir, doc_pages_dir, true)
    } else {
        (legacy_wathiqa_dir, legacy_pages_dir, false)
    };

    let mut pages = Vec::new();
    if active_pages_dir.is_dir() {
        let entries = fs::read_dir(&active_pages_dir).map_err(|source| VisualPageError::Io {
            path: active_pages_dir.display().to_string(),
            source,
        })?;

        let mut json_files: Vec<PathBuf> = entries
            .filter_map(|e| e.ok().map(|v| v.path()))
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|ext| ext.to_str())
                        .map(|ext| ext.eq_ignore_ascii_case("json"))
                        .unwrap_or(false)
            })
            .collect();
        json_files.sort();

        for json_path in json_files {
            let Some(stem) = json_path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let Ok(id) = validate_page_id(stem) else {
                continue;
            };
            let Ok(page_json) = fs::read_to_string(&json_path) else {
                continue;
            };
            let tex_path = if use_new_naming {
                active_base_dir.join(visual_page_tex_filename(&doc_stem, &id))
            } else {
                active_base_dir.join(format!("wathiqa-page-{id}.tex"))
            };
            let page_tex = if tex_path.is_file() {
                fs::read_to_string(&tex_path).ok()
            } else {
                None
            };
            pages.push(LoadedVisualPage {
                id,
                page_json_path: json_path.display().to_string(),
                page_tex_path: tex_path.display().to_string(),
                page_json,
                page_tex,
            });
        }
    }

    Ok(LoadedProjectVisualPages {
        project_dir: project_dir.display().to_string(),
        is_readonly_corpus: is_readonly,
        pages,
    })
}

pub fn save_project_visual_page(
    project_tex_path: &str,
    page_id: &str,
    page_json: &str,
    page_tex: &str,
    force_overwrite_manual: bool,
) -> Result<SavedVisualPage, VisualPageError> {
    let id = validate_page_id(page_id)?;
    let project_dir = resolve_project_dir(project_tex_path)?;
    if is_protected_corpus_path(&project_dir) {
        return Err(VisualPageError::ReadOnlyCorpus(
            project_dir.display().to_string(),
        ));
    }

    let doc_stem = crate::fs::doc_stem_from_tex_path(std::path::Path::new(project_tex_path));
    let doc_dir = project_dir.join(&doc_stem);
    let pages_dir = doc_dir.join("pages");
    fs::create_dir_all(&pages_dir).map_err(|source| VisualPageError::Io {
        path: pages_dir.display().to_string(),
        source,
    })?;

    let json_path = pages_dir.join(format!("{id}.json"));
    let tex_path = doc_dir.join(visual_page_tex_filename(&doc_stem, &id));

    if tex_path.is_file() && !force_overwrite_manual {
        let existing = fs::read_to_string(&tex_path).map_err(|source| VisualPageError::Io {
            path: tex_path.display().to_string(),
            source,
        })?;
        if !verify_wathiqa_hash_untouched(&existing) {
            return Err(VisualPageError::ManuallyModified(
                tex_path.display().to_string(),
            ));
        }
    }

    write_tex_file_atomic(&json_path, page_json, LineEnding::Lf, false)?;
    let saved_tex = write_tex_file_atomic(&tex_path, page_tex, LineEnding::Lf, false)?;

    Ok(SavedVisualPage {
        id,
        page_json_path: json_path.display().to_string(),
        page_tex_path: tex_path.display().to_string(),
        sha256_tex: saved_tex.sha256,
    })
}

pub fn delete_project_visual_page(
    project_tex_path: &str,
    page_id: &str,
) -> Result<bool, VisualPageError> {
    let id = validate_page_id(page_id)?;
    let project_dir = resolve_project_dir(project_tex_path)?;
    if is_protected_corpus_path(&project_dir) {
        return Err(VisualPageError::ReadOnlyCorpus(
            project_dir.display().to_string(),
        ));
    }

    let doc_stem = crate::fs::doc_stem_from_tex_path(std::path::Path::new(project_tex_path));
    let doc_dir = project_dir.join(&doc_stem);
    let legacy_wathiqa_dir = project_dir.join(".wathiqa");

    let mut deleted = false;
    for path in [
        doc_dir.join("pages").join(format!("{id}.json")),
        doc_dir.join(visual_page_tex_filename(&doc_stem, &id)),
        legacy_wathiqa_dir.join("pages").join(format!("{id}.json")),
        legacy_wathiqa_dir.join(format!("wathiqa-page-{id}.tex")),
    ] {
        if path.is_file() {
            fs::remove_file(&path).map_err(|source| VisualPageError::Io {
                path: path.display().to_string(),
                source,
            })?;
            deleted = true;
        }
    }
    Ok(deleted)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "wathiqa_pages_test_{}_{}",
            name,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saves_lists_guards_and_deletes_visual_pages() {
        let dir = temp_dir("roundtrip");
        let main_tex = dir.join("main.tex");
        fs::write(&main_tex, "\\documentclass{article}\n\\begin{document}\\end{document}\n").unwrap();

        let body = "\\begin{titlepage}\n\\end{titlepage}\n";
        let hash = sha256_bytes(body.as_bytes());
        let stamped = format!(
            "% Généré par Wathiqa — source : .wathiqa/pages/cover.json\n% wathiqa-hash: sha256:{hash}\n{body}"
        );

        let saved = save_project_visual_page(
            main_tex.to_str().unwrap(),
            "cover",
            r#"{"schemaVersion":1,"id":"cover"}"#,
            &stamped,
            false,
        )
        .unwrap();
        assert_eq!(saved.id, "cover");
        assert!(saved.page_tex_path.ends_with("main/main-cover.tex"));
        assert!(saved.page_json_path.ends_with("main/pages/cover.json"));

        let listed = list_project_visual_pages(main_tex.to_str().unwrap()).unwrap();
        assert_eq!(listed.pages.len(), 1);
        assert_eq!(listed.pages[0].id, "cover");

        // Manual modification blocks silent overwrite
        fs::write(&saved.page_tex_path, format!("{stamped}% edited\n")).unwrap();
        let blocked = save_project_visual_page(
            main_tex.to_str().unwrap(),
            "cover",
            r#"{"schemaVersion":1,"id":"cover"}"#,
            &stamped,
            false,
        );
        assert!(matches!(blocked, Err(VisualPageError::ManuallyModified(_))));

        // Force overwrite succeeds
        save_project_visual_page(
            main_tex.to_str().unwrap(),
            "cover",
            r#"{"schemaVersion":1,"id":"cover"}"#,
            &stamped,
            true,
        )
        .unwrap();

        assert!(delete_project_visual_page(main_tex.to_str().unwrap(), "cover").unwrap());
        let after = list_project_visual_pages(main_tex.to_str().unwrap()).unwrap();
        assert!(after.pages.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }
}
