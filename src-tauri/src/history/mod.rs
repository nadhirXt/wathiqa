//! Historique local de versions par fichier (`.wathiqa/history/<stem>-<hash8>/<id>.json`).
//! - Écriture atomique (fichier temporaire + `sync_all` + `rename`).
//! - Déduplication automatique des snapshots consécutifs identiques (sauf jalons `Manual`).
//! - Purge automatique à 40 snapshots max par fichier (préserve d'abord les jalons `Manual`).
//! - Protection stricte contre `corpus/` et toute traversée de chemin via `snapshot_id`.

use crate::fs::{is_protected_corpus_path, sha256_bytes};
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;

const MAX_SNAPSHOTS_PER_FILE: usize = 40;
static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Error)]
pub enum HistoryError {
    #[error("Historique refusé : {0} appartient au dossier protégé corpus/ (lecture seule)")]
    ReadOnlyCorpus(String),
    #[error("Chemin invalide pour l'historique : {0}")]
    InvalidPath(String),
    #[error("Identifiant de snapshot invalide : {0}")]
    InvalidSnapshotId(String),
    #[error("Snapshot introuvable : {0}")]
    NotFound(String),
    #[error("Erreur disque historique sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl Serialize for HistoryError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SnapshotKind {
    Autosave,
    Save,
    Manual,
    PreRestore,
}

impl SnapshotKind {
    pub fn from_str_lossy(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "save" => Self::Save,
            "manual" => Self::Manual,
            "pre_restore" | "prerestore" => Self::PreRestore,
            _ => Self::Autosave,
        }
    }

    fn tag(self) -> &'static str {
        match self {
            Self::Autosave => "auto",
            Self::Save => "save",
            Self::Manual => "manual",
            Self::PreRestore => "prerestore",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySnapshotMeta {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub created_at_ms: u64,
    pub label: Option<String>,
    pub kind: SnapshotKind,
    pub sha256: String,
    pub bytes: usize,
    pub line_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredSnapshot {
    meta: HistorySnapshotMeta,
    content: String,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn sanitize_stem(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for c in raw.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
            out.push(c.to_ascii_lowercase());
        } else {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_');
    if trimmed.is_empty() {
        "document".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

fn is_valid_snapshot_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn resolve_canonical_and_history_dir(file_path: &Path) -> Result<(PathBuf, PathBuf), HistoryError> {
    if file_path.as_os_str().is_empty() {
        return Err(HistoryError::InvalidPath("chemin vide".to_string()));
    }
    let canonical = if file_path.exists() {
        fs::canonicalize(file_path).unwrap_or_else(|_| file_path.to_path_buf())
    } else {
        file_path.to_path_buf()
    };
    let parent = canonical
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| HistoryError::InvalidPath(canonical.display().to_string()))?;

    let path_hash = &sha256_bytes(canonical.to_string_lossy().as_bytes())[..8];
    let file_stem = canonical
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("document");
    let bucket = format!("{}-{path_hash}", sanitize_stem(file_stem));
    let dir = parent.join(".wathiqa").join("history").join(bucket);
    Ok((canonical, dir))
}

fn write_json_atomic(dest: &Path, json_bytes: &[u8]) -> Result<(), HistoryError> {
    let parent = dest
        .parent()
        .ok_or_else(|| HistoryError::InvalidPath(dest.display().to_string()))?;
    fs::create_dir_all(parent).map_err(|source| HistoryError::Io {
        path: parent.display().to_string(),
        source,
    })?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = parent.join(format!(".tmp-{}-{seq}.json", std::process::id()));
    {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|source| HistoryError::Io {
                path: tmp.display().to_string(),
                source,
            })?;
        f.write_all(json_bytes).map_err(|source| HistoryError::Io {
            path: tmp.display().to_string(),
            source,
        })?;
        f.sync_all().map_err(|source| HistoryError::Io {
            path: tmp.display().to_string(),
            source,
        })?;
    }
    fs::rename(&tmp, dest).map_err(|source| HistoryError::Io {
        path: dest.display().to_string(),
        source,
    })?;
    if let Ok(dir_file) = File::open(parent) {
        let _ = dir_file.sync_all();
    }
    Ok(())
}

fn load_all_meta_in_dir(dir: &Path) -> Vec<HistorySnapshotMeta> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut list = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if name.starts_with('.') || !name.ends_with(".json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        if let Ok(stored) = serde_json::from_str::<StoredSnapshot>(&raw) {
            list.push(stored.meta);
        }
    }
    list.sort_by(|a, b| {
        b.created_at_ms
            .cmp(&a.created_at_ms)
            .then_with(|| b.id.cmp(&a.id))
    });
    list
}

fn prune_excess_snapshots(dir: &Path, max_count: usize) {
    let mut all = load_all_meta_in_dir(dir);
    if all.len() <= max_count {
        return;
    }
    // Ordonner du plus ancien au plus récent pour la purge
    all.reverse();
    let mut to_remove = all.len() - max_count;

    // 1. Supprimer d'abord les plus anciens non-Manual
    for item in &all {
        if to_remove == 0 {
            break;
        }
        if item.kind != SnapshotKind::Manual {
            let p = dir.join(format!("{}.json", item.id));
            if fs::remove_file(&p).is_ok() {
                to_remove -= 1;
            }
        }
    }

    // 2. Si toujours > max_count, supprimer les plus anciens Manual
    if to_remove > 0 {
        for item in &all {
            if to_remove == 0 {
                break;
            }
            if item.kind == SnapshotKind::Manual {
                let p = dir.join(format!("{}.json", item.id));
                if fs::remove_file(&p).is_ok() {
                    to_remove -= 1;
                }
            }
        }
    }
}

pub fn save_snapshot(
    file_path: &Path,
    content: &str,
    kind: SnapshotKind,
    label: Option<String>,
) -> Result<HistorySnapshotMeta, HistoryError> {
    let (canonical, dir) = resolve_canonical_and_history_dir(file_path)?;
    if is_protected_corpus_path(&canonical) {
        return Err(HistoryError::ReadOnlyCorpus(
            canonical.display().to_string(),
        ));
    }

    let clean_label = label
        .map(|s| s.trim().chars().take(120).collect::<String>())
        .filter(|s| !s.is_empty());

    let sha256 = sha256_bytes(content.as_bytes());
    let existing = load_all_meta_in_dir(&dir);
    if kind != SnapshotKind::Manual && clean_label.is_none() {
        if let Some(latest) = existing.first() {
            if latest.sha256 == sha256 {
                return Ok(latest.clone());
            }
        }
    }

    let created_at_ms = now_millis();
    let id = format!(
        "{created_at_ms}-{}-{}",
        kind.tag(),
        &sha256[..8]
    );
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.tex")
        .to_string();
    let line_count = content.split('\n').count();

    let meta = HistorySnapshotMeta {
        id: id.clone(),
        file_path: canonical.display().to_string(),
        file_name,
        created_at_ms,
        label: clean_label,
        kind,
        sha256,
        bytes: content.len(),
        line_count,
    };

    let stored = StoredSnapshot {
        meta: meta.clone(),
        content: content.to_string(),
    };
    let json = serde_json::to_vec(&stored).map_err(|e| HistoryError::InvalidPath(e.to_string()))?;
    let dest = dir.join(format!("{id}.json"));
    write_json_atomic(&dest, &json)?;
    prune_excess_snapshots(&dir, MAX_SNAPSHOTS_PER_FILE);
    Ok(meta)
}

pub fn list_snapshots(file_path: &Path) -> Result<Vec<HistorySnapshotMeta>, HistoryError> {
    let (_canonical, dir) = resolve_canonical_and_history_dir(file_path)?;
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    Ok(load_all_meta_in_dir(&dir))
}

pub fn read_snapshot_content(file_path: &Path, snapshot_id: &str) -> Result<String, HistoryError> {
    if !is_valid_snapshot_id(snapshot_id) {
        return Err(HistoryError::InvalidSnapshotId(snapshot_id.to_string()));
    }
    let (_canonical, dir) = resolve_canonical_and_history_dir(file_path)?;
    let target = dir.join(format!("{snapshot_id}.json"));
    if !target.is_file() {
        return Err(HistoryError::NotFound(snapshot_id.to_string()));
    }
    let raw = fs::read_to_string(&target).map_err(|source| HistoryError::Io {
        path: target.display().to_string(),
        source,
    })?;
    let stored: StoredSnapshot = serde_json::from_str(&raw)
        .map_err(|e| HistoryError::InvalidPath(e.to_string()))?;
    Ok(stored.content)
}

pub fn delete_snapshot(file_path: &Path, snapshot_id: &str) -> Result<bool, HistoryError> {
    if !is_valid_snapshot_id(snapshot_id) {
        return Err(HistoryError::InvalidSnapshotId(snapshot_id.to_string()));
    }
    let (_canonical, dir) = resolve_canonical_and_history_dir(file_path)?;
    let target = dir.join(format!("{snapshot_id}.json"));
    if !target.is_file() {
        return Ok(false);
    }
    fs::remove_file(&target).map_err(|source| HistoryError::Io {
        path: target.display().to_string(),
        source,
    })?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_project(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("wathiqa-history-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saves_deduplicates_lists_reads_and_deletes_snapshots_atomically() {
        let dir = temp_project("crud");
        let tex = dir.join("main.tex");
        fs::write(&tex, "v1\n").unwrap();

        let s1 = save_snapshot(&tex, "v1\n", SnapshotKind::Autosave, None).unwrap();
        // Déduplication sur contenu identique non-manual sans label
        let s1_dup = save_snapshot(&tex, "v1\n", SnapshotKind::Save, None).unwrap();
        assert_eq!(s1.id, s1_dup.id);

        // Jalon manuel même sur contenu identique est conservé
        let s_manual = save_snapshot(
            &tex,
            "v1\n",
            SnapshotKind::Manual,
            Some("Avant jury".to_string()),
        )
        .unwrap();
        assert_ne!(s1.id, s_manual.id);

        let s2 = save_snapshot(&tex, "v2\nmodifié\n", SnapshotKind::Save, None).unwrap();

        let list = list_snapshots(&tex).unwrap();
        assert_eq!(list.len(), 3);
        assert!(list.iter().any(|m| m.id == s1.id));
        assert!(list.iter().any(|m| m.id == s_manual.id));
        assert!(list.iter().any(|m| m.id == s2.id));

        assert_eq!(
            read_snapshot_content(&tex, &s2.id).unwrap(),
            "v2\nmodifié\n"
        );
        assert!(delete_snapshot(&tex, &s1.id).unwrap());
        assert_eq!(list_snapshots(&tex).unwrap().len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn prunes_oldest_autosaves_while_keeping_manual_milestones() {
        let dir = temp_project("prune");
        let tex = dir.join("these.tex");
        fs::write(&tex, "init\n").unwrap();

        let manual = save_snapshot(
            &tex,
            "milestone\n",
            SnapshotKind::Manual,
            Some("Chapitre 1 fini".to_string()),
        )
        .unwrap();

        for i in 0..45 {
            let content = format!("draft version {i}\n");
            let _ = save_snapshot(&tex, &content, SnapshotKind::Autosave, None).unwrap();
        }

        let list = list_snapshots(&tex).unwrap();
        assert_eq!(list.len(), MAX_SNAPSHOTS_PER_FILE);
        assert!(
            list.iter().any(|m| m.id == manual.id),
            "le jalon manuel doit survivre à la purge des autosaves"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocks_protected_corpus_and_path_traversal_snapshot_ids() {
        let corpus_file = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus/02-article-scientifique-maths.tex");
        let err = save_snapshot(&corpus_file, "x", SnapshotKind::Manual, None).unwrap_err();
        assert!(matches!(err, HistoryError::ReadOnlyCorpus(_)));

        let dir = temp_project("traversal");
        let tex = dir.join("doc.tex");
        fs::write(&tex, "ok\n").unwrap();
        assert!(matches!(
            read_snapshot_content(&tex, "../secret"),
            Err(HistoryError::InvalidSnapshotId(_))
        ));
        assert!(matches!(
            delete_snapshot(&tex, "../../evil"),
            Err(HistoryError::InvalidSnapshotId(_))
        ));

        let _ = fs::remove_dir_all(&dir);
    }
}
