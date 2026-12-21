//! Découverte des polices système (`fc-list`) et persistance atomique protégée par `wathiqa-hash`
//! pour `.wathiqa/theme.json` et `wathiqa-theme.tex` (T2.4 — S07 & S10).

use crate::fs::{
    is_protected_corpus_path, sha256_bytes, write_tex_file_atomic, FsError, LineEnding,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;

const WATHIQA_SOURCE_PREFIX: &str = "% Généré par Wathiqa — source : ";
const WATHIQA_HASH_PREFIX: &str = "% wathiqa-hash: sha256:";

#[derive(Debug, Error)]
pub enum ThemeError {
    #[error("Enregistrez d'abord le fichier .tex dans un dossier projet avant d'appliquer un thème ({0}).")]
    InvalidProjectPath(String),
    #[error("Identifiant de thème personnel invalide ({0}).")]
    InvalidThemeId(String),
    #[error("Écriture refusée : {0} appartient au dossier protégé corpus/ (lecture seule).")]
    ReadOnlyCorpus(String),
    #[error("Le fichier {0} a été modifié manuellement (empreinte wathiqa-hash différente). Choisissez « Garder ma version » ou « Revenir à la version visuelle ».")]
    ManuallyModified(String),
    #[error("{0}")]
    Fs(#[from] FsError),
    #[error("Sérialisation JSON thème impossible : {0}")]
    Json(String),
    #[error("Erreur disque sur {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl Serialize for ThemeError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontsCatalog {
    pub all_fonts: Vec<String>,
    pub arabic_fonts: Vec<String>,
    #[serde(default)]
    pub math_fonts: Vec<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedUserThemeItem {
    pub id: String,
    pub name: String,
    pub updated_at: u64,
    pub theme_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedProjectTheme {
    pub project_dir: String,
    pub theme_json_path: String,
    pub theme_tex_path: String,
    pub theme_json: Option<String>,
    pub theme_tex: Option<String>,
    pub is_readonly_corpus: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedProjectTheme {
    pub theme_json_path: String,
    pub theme_tex_path: String,
    pub sha256_tex: String,
}

/// Nettoie, découpe sur `,`, déduplique et trie les familles issues de `fc-list`.
/// Filtre strictement vers `[A-Za-z0-9 ._-]` afin d'éviter toute injection de caractères LaTeX.
pub fn parse_fc_list_families(stdout: &str) -> Vec<String> {
    let mut set = BTreeSet::new();
    for line in stdout.lines() {
        for raw_part in line.split(',') {
            let filtered: String = raw_part
                .trim()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '.' | '_' | '-'))
                .collect();
            let collapsed = filtered.split_whitespace().collect::<Vec<_>>().join(" ");
            if !collapsed.is_empty() {
                set.insert(collapsed);
            }
        }
    }
    set.into_iter().collect()
}

fn fallback_all_fonts() -> Vec<String> {
    vec![
        "Amiri".to_string(),
        "DejaVu Sans Mono".to_string(),
        "FreeSans".to_string(),
        "FreeSerif".to_string(),
        "Latin Modern Math".to_string(),
        "Latin Modern Mono".to_string(),
        "Latin Modern Roman".to_string(),
        "Latin Modern Sans".to_string(),
    ]
}

fn fallback_arabic_fonts() -> Vec<String> {
    vec!["Amiri".to_string(), "FreeSerif".to_string()]
}

fn fallback_math_fonts() -> Vec<String> {
    vec!["Latin Modern Math".to_string()]
}

pub fn extract_math_fonts_from_families(all_fonts: &[String]) -> Vec<String> {
    let math: Vec<String> = all_fonts
        .iter()
        .filter(|family| family.to_ascii_lowercase().contains("math"))
        .cloned()
        .collect();
    if math.is_empty() {
        fallback_math_fonts()
    } else {
        math
    }
}

fn query_fc_list(pattern: &str) -> Option<Vec<String>> {
    let out = crate::texenv::new_hidden_command("fc-list")
        .args([pattern, "family"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let parsed = parse_fc_list_families(&text);
    if parsed.is_empty() {
        None
    } else {
        Some(parsed)
    }
}

/// Découvre les polices installées localement via `fc-list` (zéro invocation shell),
/// avec repli sûr si Fontconfig n'est pas disponible.
pub fn list_system_fonts() -> SystemFontsCatalog {
    let all_opt = query_fc_list(":");
    let arabic_opt = query_fc_list(":lang=ar");

    let source = if all_opt.is_some() {
        "fc-list".to_string()
    } else {
        "fallback".to_string()
    };

    let all_fonts = all_opt.unwrap_or_else(fallback_all_fonts);
    let arabic_fonts = arabic_opt.unwrap_or_else(fallback_arabic_fonts);
    let math_fonts = extract_math_fonts_from_families(&all_fonts);

    SystemFontsCatalog {
        all_fonts,
        arabic_fonts,
        math_fonts,
        source,
    }
}

/// Vérifie côté Rust que l'en-tête `% Généré par Wathiqa` + `% wathiqa-hash: sha256:...`
/// correspond exactement au SHA-256 du corps sous cet en-tête (`LF`-normalisé).
pub fn verify_wathiqa_header_untouched(content: &str) -> bool {
    let normalized = content.replace("\r\n", "\n");
    let Some((line1, rest)) = normalized.split_once('\n') else {
        return false;
    };
    let Some((line2, body)) = rest.split_once('\n') else {
        return false;
    };
    let has_valid_source = line1
        .strip_prefix(WATHIQA_SOURCE_PREFIX)
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    if !has_valid_source {
        return false;
    }
    let Some(expected_hex) = line2.strip_prefix(WATHIQA_HASH_PREFIX) else {
        return false;
    };
    if expected_hex.len() != 64
        || !expected_hex
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    {
        return false;
    }
    sha256_bytes(body.as_bytes()) == expected_hex
}

fn resolve_project_dir(project_tex_path: &str) -> Result<PathBuf, ThemeError> {
    let trimmed = project_tex_path.trim();
    if trimmed.is_empty() {
        return Err(ThemeError::InvalidProjectPath(project_tex_path.to_string()));
    }
    let tex_path = Path::new(trimmed);
    let parent = tex_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| ThemeError::InvalidProjectPath(project_tex_path.to_string()))?;
    Ok(fs::canonicalize(parent).unwrap_or_else(|_| parent.to_path_buf()))
}

fn read_optional_utf8(path: &Path) -> Result<Option<String>, ThemeError> {
    if !path.is_file() {
        return Ok(None);
    }
    let content = fs::read_to_string(path).map_err(|source| ThemeError::Io {
        path: path.display().to_string(),
        source,
    })?;
    Ok(Some(content))
}

/// Charge `<stem>/theme.json` et `<stem>/<stem>-theme.tex` du projet courant si présents
/// (avec repli rétrocompatible sur `.wathiqa/theme.json` et `wathiqa-theme.tex`).
pub fn load_project_theme(project_tex_path: &str) -> Result<LoadedProjectTheme, ThemeError> {
    let project_dir = resolve_project_dir(project_tex_path)?;
    let doc_stem = crate::fs::doc_stem_from_tex_path(Path::new(project_tex_path));
    let new_dir = project_dir.join(&doc_stem);
    let new_json_path = new_dir.join("theme.json");
    let new_tex_path = new_dir.join(format!("{doc_stem}-theme.tex"));

    let legacy_json_path = project_dir.join(".wathiqa").join("theme.json");
    let legacy_tex_path = project_dir.join("wathiqa-theme.tex");

    let theme_json_path = if new_json_path.is_file() || !legacy_json_path.is_file() {
        new_json_path
    } else {
        legacy_json_path
    };
    let theme_tex_path = if new_tex_path.is_file() || !legacy_tex_path.is_file() {
        new_tex_path
    } else {
        legacy_tex_path
    };
    let is_readonly_corpus = is_protected_corpus_path(&theme_tex_path);

    let theme_json = read_optional_utf8(&theme_json_path)?;
    let theme_tex = read_optional_utf8(&theme_tex_path)?;

    Ok(LoadedProjectTheme {
        project_dir: project_dir.display().to_string(),
        theme_json_path: theme_json_path.display().to_string(),
        theme_tex_path: theme_tex_path.display().to_string(),
        theme_json,
        theme_tex,
        is_readonly_corpus,
    })
}

/// Écrit `<stem>/theme.json` et `<stem>/<stem>-theme.tex` atomiquement après vérification
/// du garde-fou `corpus/` et de l'empreinte `wathiqa-hash` (Principe 4 / S10).
pub fn save_project_theme(
    project_tex_path: &str,
    theme_json: &str,
    theme_tex: &str,
    force_overwrite: bool,
) -> Result<SavedProjectTheme, ThemeError> {
    let project_dir = resolve_project_dir(project_tex_path)?;
    let doc_stem = crate::fs::doc_stem_from_tex_path(Path::new(project_tex_path));
    let doc_dir = project_dir.join(&doc_stem);
    let theme_tex_path = doc_dir.join(format!("{doc_stem}-theme.tex"));
    let theme_json_path = doc_dir.join("theme.json");

    if is_protected_corpus_path(&project_dir) || is_protected_corpus_path(&theme_tex_path) {
        return Err(ThemeError::ReadOnlyCorpus(
            theme_tex_path.display().to_string(),
        ));
    }

    if theme_tex_path.is_file() && !force_overwrite {
        let existing = fs::read_to_string(&theme_tex_path).map_err(|source| ThemeError::Io {
            path: theme_tex_path.display().to_string(),
            source,
        })?;
        if !verify_wathiqa_header_untouched(&existing) {
            return Err(ThemeError::ManuallyModified(
                theme_tex_path.display().to_string(),
            ));
        }
    }

    let saved_json = write_tex_file_atomic(&theme_json_path, theme_json, LineEnding::Lf, false)?;
    let saved_tex = write_tex_file_atomic(&theme_tex_path, theme_tex, LineEnding::Lf, false)?;

    Ok(SavedProjectTheme {
        theme_json_path: saved_json.path,
        theme_tex_path: saved_tex.path,
        sha256_tex: saved_tex.sha256,
    })
}

fn sanitize_user_theme_id(raw_id: &str) -> Result<String, ThemeError> {
    let cleaned: String = raw_id
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(64)
        .collect();
    if cleaned.is_empty() {
        return Err(ThemeError::InvalidThemeId(raw_id.to_string()));
    }
    Ok(cleaned)
}

fn resolve_user_themes_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("WATHIQA_THEMES_DIR") {
        let trimmed = override_dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    #[cfg(target_os = "windows")]
    if let Ok(app_data) = std::env::var("APPDATA") {
        let trimmed = app_data.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("wathiqa").join("themes");
        }
    }
    if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        let trimmed = xdg.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("wathiqa").join("themes");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        let trimmed = home.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed)
                .join(".config")
                .join("wathiqa")
                .join("themes");
        }
    }
    std::env::temp_dir().join("wathiqa-themes")
}

pub fn list_user_themes_in_dir(dir: &Path) -> Result<Vec<SavedUserThemeItem>, ThemeError> {
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(dir).map_err(|source| ThemeError::Io {
        path: dir.display().to_string(),
        source,
    })?;

    let mut items = Vec::new();
    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let path = entry.path();
        if !path.is_file() || path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        if let Ok(parsed) = serde_json::from_str::<SavedUserThemeItem>(&raw) {
            items.push(parsed);
        }
    }
    items.sort_by(|a, b| {
        b.updated_at
            .cmp(&a.updated_at)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(items)
}

pub fn save_user_theme_in_dir(
    dir: &Path,
    id: &str,
    name: &str,
    theme_json: &str,
) -> Result<SavedUserThemeItem, ThemeError> {
    let safe_id = sanitize_user_theme_id(id)?;
    let trimmed_name = name.trim();
    let safe_name = if trimmed_name.is_empty() {
        safe_id.clone()
    } else {
        trimmed_name.chars().take(120).collect()
    };
    let updated_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    let item = SavedUserThemeItem {
        id: safe_id.clone(),
        name: safe_name,
        updated_at,
        theme_json: theme_json.to_string(),
    };
    let serialized = serde_json::to_string_pretty(&item)
        .map_err(|e| ThemeError::Json(e.to_string()))?;
    let target = dir.join(format!("{safe_id}.json"));
    write_tex_file_atomic(&target, &format!("{serialized}\n"), LineEnding::Lf, false)?;
    Ok(item)
}

pub fn delete_user_theme_in_dir(dir: &Path, id: &str) -> Result<bool, ThemeError> {
    let safe_id = sanitize_user_theme_id(id)?;
    let target = dir.join(format!("{safe_id}.json"));
    if !target.is_file() {
        return Ok(false);
    }
    fs::remove_file(&target).map_err(|source| ThemeError::Io {
        path: target.display().to_string(),
        source,
    })?;
    Ok(true)
}

pub fn list_user_themes() -> Result<Vec<SavedUserThemeItem>, ThemeError> {
    let dir = resolve_user_themes_dir();
    list_user_themes_in_dir(&dir)
}

pub fn save_user_theme(
    id: &str,
    name: &str,
    theme_json: &str,
) -> Result<SavedUserThemeItem, ThemeError> {
    let dir = resolve_user_themes_dir();
    save_user_theme_in_dir(&dir, id, name, theme_json)
}

pub fn delete_user_theme(id: &str) -> Result<bool, ThemeError> {
    let dir = resolve_user_themes_dir();
    delete_user_theme_in_dir(&dir, id)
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
        let dir = std::env::temp_dir().join(format!("wathiqa-theme-rs-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn make_signed_theme_tex(body: &str) -> String {
        let normalized_body = body.replace("\r\n", "\n");
        let digest = sha256_bytes(normalized_body.as_bytes());
        format!(
            "{WATHIQA_SOURCE_PREFIX}.wathiqa/theme.json\n{WATHIQA_HASH_PREFIX}{digest}\n{normalized_body}"
        )
    }

    #[test]
    fn parse_fc_list_deduplicates_splits_commas_and_filters_unsafe_chars() {
        let sample = "\
DejaVu Sans,DejaVu Sans Condensed
FreeSerif
FreeSerif\\write18{id}
Amiri
DejaVu Sans
  ";
        let families = parse_fc_list_families(sample);
        assert_eq!(
            families,
            vec![
                "Amiri",
                "DejaVu Sans",
                "DejaVu Sans Condensed",
                "FreeSerif",
                "FreeSerifwrite18id",
            ]
        );
    }

    #[test]
    fn list_system_fonts_discovers_installed_fonts_including_amiri_and_freeserif() {
        let catalog = list_system_fonts();
        assert!(!catalog.all_fonts.is_empty());
        assert!(!catalog.arabic_fonts.is_empty());
        assert!(!catalog.math_fonts.is_empty());
        assert!(catalog.all_fonts.iter().any(|f| f == "FreeSerif"));
        assert!(catalog.arabic_fonts.iter().any(|f| f == "Amiri"));
        assert!(catalog
            .math_fonts
            .iter()
            .any(|f| f.to_ascii_lowercase().contains("math")));
    }

    #[test]
    fn user_themes_crud_roundtrip_and_rejects_invalid_ids() {
        let dir = make_temp_dir("user-themes");
        assert!(list_user_themes_in_dir(&dir).unwrap().is_empty());

        assert!(matches!(
            save_user_theme_in_dir(&dir, "../..", "Invalid", "{}"),
            Err(ThemeError::InvalidThemeId(_))
        ));

        let saved = save_user_theme_in_dir(
            &dir,
            "my-academic-1",
            "Mon Thème Thèse",
            "{\"schemaVersion\":1}",
        )
        .unwrap();
        assert_eq!(saved.id, "my-academic-1");
        assert_eq!(saved.name, "Mon Thème Thèse");

        let list = list_user_themes_in_dir(&dir).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "my-academic-1");
        assert_eq!(list[0].theme_json, "{\"schemaVersion\":1}");

        assert_eq!(delete_user_theme_in_dir(&dir, "my-academic-1").unwrap(), true);
        assert_eq!(delete_user_theme_in_dir(&dir, "my-academic-1").unwrap(), false);
        assert!(list_user_themes_in_dir(&dir).unwrap().is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_and_load_project_theme_writes_atomically_and_validates_hash() {
        let dir = make_temp_dir("roundtrip");
        let main_tex = dir.join("main.tex");
        fs::write(&main_tex, "\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n").unwrap();

        let json = "{\n  \"schemaVersion\": 1\n}\n";
        let tex = make_signed_theme_tex("\\usepackage{xcolor}\n\\definecolor{WathiqaPrimary}{HTML}{003A70}\n");
        assert!(verify_wathiqa_header_untouched(&tex));

        let saved = save_project_theme(&main_tex.display().to_string(), json, &tex, false).unwrap();
        assert!(Path::new(&saved.theme_json_path).is_file());
        assert!(Path::new(&saved.theme_tex_path).is_file());
        assert!(saved.theme_tex_path.ends_with("main/main-theme.tex"));
        assert!(saved.theme_json_path.ends_with("main/theme.json"));

        let loaded = load_project_theme(&main_tex.display().to_string()).unwrap();
        assert!(!loaded.is_readonly_corpus);
        assert_eq!(loaded.theme_json.as_deref(), Some(json));
        assert_eq!(loaded.theme_tex.as_deref(), Some(tex.as_str()));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_project_theme_refuses_silent_overwrite_when_manually_edited_unless_forced() {
        let dir = make_temp_dir("manual-guard");
        let main_tex = dir.join("main.tex");
        fs::write(&main_tex, "\\documentclass{article}\n").unwrap();

        let signed = make_signed_theme_tex("\\usepackage{xcolor}\n\\definecolor{WathiqaPrimary}{HTML}{003A70}\n");
        save_project_theme(&main_tex.display().to_string(), "{}\n", &signed, false).unwrap();

        // L'utilisateur modifie manuellement un caractère dans main/main-theme.tex
        let theme_tex_path = dir.join("main").join("main-theme.tex");
        let manual_content = signed.replace("003A70", "AA0000");
        fs::write(&theme_tex_path, manual_content.as_bytes()).unwrap();
        assert!(!verify_wathiqa_header_untouched(&manual_content));

        // 1. Refus strict sans force_overwrite : le fichier manuel reste intact
        let next_signed = make_signed_theme_tex("\\usepackage{xcolor}\n\\definecolor{WathiqaPrimary}{HTML}{1E3A5F}\n");
        let err = save_project_theme(&main_tex.display().to_string(), "{}\n", &next_signed, false)
            .unwrap_err();
        assert!(matches!(err, ThemeError::ManuallyModified(_)));
        assert_eq!(fs::read_to_string(&theme_tex_path).unwrap(), manual_content);

        // 2. Autorisé explicitement lorsque force_overwrite = true (« Revenir à la version visuelle »)
        save_project_theme(&main_tex.display().to_string(), "{}\n", &next_signed, true).unwrap();
        assert_eq!(fs::read_to_string(&theme_tex_path).unwrap(), next_signed);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_project_theme_blocks_writes_inside_protected_corpus_dir() {
        let dir = make_temp_dir("corpus-protect");
        let corpus = dir.join("corpus");
        fs::create_dir_all(&corpus).unwrap();
        fs::write(corpus.join("manifest.json"), "{\"files\":[]}").unwrap();
        let corpus_tex = corpus.join("01-sample.tex");
        fs::write(&corpus_tex, "\\documentclass{article}\n").unwrap();

        let signed = make_signed_theme_tex("\\usepackage{xcolor}\n");
        let err = save_project_theme(&corpus_tex.display().to_string(), "{}\n", &signed, true)
            .unwrap_err();
        assert!(matches!(err, ThemeError::ReadOnlyCorpus(_)));
        assert!(!corpus.join("01-sample").exists());
        assert!(!corpus.join(".wathiqa").exists());
        assert!(!corpus.join("wathiqa-theme.tex").exists());

        let _ = fs::remove_dir_all(&dir);
    }
}
