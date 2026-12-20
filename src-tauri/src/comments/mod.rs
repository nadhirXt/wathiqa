//! Commentaires de relecture stockés dans `<projectDir>/.wathiqa/comments.json`
//! (zéro pollution des fichiers `.tex` de l'utilisateur).

use crate::fs::is_protected_corpus_path;
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use thiserror::Error;

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Error)]
pub enum CommentsError {
    #[error("Commentaires refusés : {0} appartient au dossier protégé corpus/ (lecture seule)")]
    ReadOnlyCorpus(String),
    #[error("Chemin projet invalide : {0}")]
    InvalidPath(String),
    #[error("Erreur disque sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("Format comments.json invalide : {0}")]
    Json(String),
}

impl Serialize for CommentsError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentReply {
    pub id: String,
    pub author: String,
    pub body: String,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewComment {
    pub id: String,
    pub relative_file: String,
    pub line: usize,
    pub quote: String,
    pub author: String,
    pub body: String,
    pub resolved: bool,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
    #[serde(default)]
    pub replies: Vec<CommentReply>,
}

fn resolve_comments_file(project_tex_path: &Path) -> Result<(PathBuf, PathBuf), CommentsError> {
    if project_tex_path.as_os_str().is_empty() {
        return Err(CommentsError::InvalidPath("chemin vide".to_string()));
    }
    let canonical = if project_tex_path.exists() {
        fs::canonicalize(project_tex_path).unwrap_or_else(|_| project_tex_path.to_path_buf())
    } else {
        project_tex_path.to_path_buf()
    };
    let project_dir = canonical
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| CommentsError::InvalidPath(canonical.display().to_string()))?;
    let comments_path = project_dir.join(".wathiqa").join("comments.json");
    Ok((canonical, comments_path))
}

pub fn load_project_comments(project_tex_path: &Path) -> Result<Vec<ReviewComment>, CommentsError> {
    let (_canon, comments_path) = resolve_comments_file(project_tex_path)?;
    if !comments_path.is_file() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&comments_path).map_err(|source| CommentsError::Io {
        path: comments_path.display().to_string(),
        source,
    })?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str::<Vec<ReviewComment>>(&raw).map_err(|e| CommentsError::Json(e.to_string()))
}

pub fn save_project_comments(
    project_tex_path: &Path,
    comments: &[ReviewComment],
) -> Result<usize, CommentsError> {
    let (canonical, comments_path) = resolve_comments_file(project_tex_path)?;
    if is_protected_corpus_path(&canonical) {
        return Err(CommentsError::ReadOnlyCorpus(
            canonical.display().to_string(),
        ));
    }
    let parent = comments_path
        .parent()
        .ok_or_else(|| CommentsError::InvalidPath(comments_path.display().to_string()))?;
    fs::create_dir_all(parent).map_err(|source| CommentsError::Io {
        path: parent.display().to_string(),
        source,
    })?;

    let json = serde_json::to_vec_pretty(comments)
        .map_err(|e| CommentsError::Json(e.to_string()))?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = parent.join(format!(".comments.tmp-{}-{seq}.json", std::process::id()));
    {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|source| CommentsError::Io {
                path: tmp.display().to_string(),
                source,
            })?;
        f.write_all(&json).map_err(|source| CommentsError::Io {
            path: tmp.display().to_string(),
            source,
        })?;
        f.sync_all().map_err(|source| CommentsError::Io {
            path: tmp.display().to_string(),
            source,
        })?;
    }
    fs::rename(&tmp, &comments_path).map_err(|source| CommentsError::Io {
        path: comments_path.display().to_string(),
        source,
    })?;
    if let Ok(d) = File::open(parent) {
        let _ = d.sync_all();
    }
    Ok(comments.len())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn roundtrips_comments_atomically_and_returns_empty_when_missing() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("wathiqa-comments-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        let tex = dir.join("main.tex");
        fs::write(&tex, "\\documentclass{article}\n").unwrap();

        assert!(load_project_comments(&tex).unwrap().is_empty());

        let sample = vec![ReviewComment {
            id: "c1".to_string(),
            relative_file: "main.tex".to_string(),
            line: 12,
            quote: "Hypothèse principale".to_string(),
            author: "Prof. X".to_string(),
            body: "Ajouter une référence récente.".to_string(),
            resolved: false,
            created_at_ms: 1000,
            updated_at_ms: 1000,
            replies: vec![CommentReply {
                id: "r1".to_string(),
                author: "Auteur".to_string(),
                body: "Fait dans §2.1".to_string(),
                created_at_ms: 2000,
            }],
        }];
        assert_eq!(save_project_comments(&tex, &sample).unwrap(), 1);
        let reloaded = load_project_comments(&tex).unwrap();
        assert_eq!(reloaded, sample);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocks_comments_write_in_protected_corpus() {
        let corpus_file = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus/02-article-scientifique-maths.tex");
        let err = save_project_comments(&corpus_file, &[]).unwrap_err();
        assert!(matches!(err, CommentsError::ReadOnlyCorpus(_)));
    }
}
