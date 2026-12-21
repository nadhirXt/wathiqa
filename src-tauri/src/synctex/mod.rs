//! Pont SyncTeX bidirectionnel (`T1.6`) :
//! - `forward_sync` (Code `.tex` ligne/colonne -> page + boîte englobante en points PDF `bp`).
//! - `backward_sync` (Clic PDF page + `(x_pt, y_pt)` -> fichier `.tex` + numéro de ligne).

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SyncTexError {
    #[error("Fichier SyncTeX introuvable (compilez d'abord le document) : {0}")]
    MissingSyncTex(String),
    #[error("Impossible d'exécuter l'outil `synctex` de TeX Live : {0}")]
    ProcessFailed(String),
    #[error("Aucune correspondance SyncTeX trouvée à cet emplacement.")]
    NoMatch,
}

impl Serialize for SyncTexError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForwardSyncRequest {
    pub synctex_path: String,
    pub line: usize,
    pub column: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfSyncRect {
    /// Numéro de page (1-indexé).
    pub page: usize,
    /// Abscisse du bord gauche en points PDF (`1/72 in`), origine en haut à gauche.
    pub x_pt: f64,
    /// Ordonnée du bord supérieur en points PDF (`1/72 in`), origine en haut à gauche.
    pub y_pt: f64,
    /// Largeur de la zone à surligner en points PDF.
    pub width_pt: f64,
    /// Hauteur de la zone à surligner en points PDF.
    pub height_pt: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackwardSyncRequest {
    pub synctex_path: String,
    pub user_tex_path: Option<String>,
    pub page: usize,
    pub x_pt: f64,
    pub y_pt: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceSyncLocation {
    pub file_path: String,
    /// Ligne cible (1-indexée).
    pub line: usize,
    /// Colonne cible (1-indexée).
    pub column: usize,
    /// `true` si la correspondance pointe sur le document principal actuellement ouvert.
    pub is_current_document: bool,
}

/// Déduit les chemins du `.pdf` et du `.tex` de travail situés à côté de `<stem>.synctex.gz`.
fn resolve_siblings_from_synctex(synctex_path: &Path) -> Result<(PathBuf, PathBuf), SyncTexError> {
    if !synctex_path.is_file() {
        return Err(SyncTexError::MissingSyncTex(
            synctex_path.display().to_string(),
        ));
    }
    let name = synctex_path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| SyncTexError::MissingSyncTex(synctex_path.display().to_string()))?;

    let stem = name
        .strip_suffix(".synctex.gz")
        .or_else(|| name.strip_suffix(".synctex"))
        .ok_or_else(|| SyncTexError::MissingSyncTex(synctex_path.display().to_string()))?;

    let dir = synctex_path
        .parent()
        .ok_or_else(|| SyncTexError::MissingSyncTex(synctex_path.display().to_string()))?;

    let built_pdf = dir.join(format!("{stem}.pdf"));
    let staged_tex = dir.join(format!("{stem}.tex"));
    if !built_pdf.is_file() || !staged_tex.is_file() {
        return Err(SyncTexError::MissingSyncTex(
            synctex_path.display().to_string(),
        ));
    }

    Ok((built_pdf, staged_tex))
}

/// Synchronisation directe (Code -> PDF) via `synctex view`.
pub fn forward_sync(req: &ForwardSyncRequest) -> Result<PdfSyncRect, SyncTexError> {
    let synctex_file = Path::new(&req.synctex_path);
    let (built_pdf, staged_tex) = resolve_siblings_from_synctex(synctex_file)?;
    let col = req.column.unwrap_or(1).max(1);
    let line = req.line.max(1);

    let input_arg = format!("{line}:{col}:{}", staged_tex.display());
    let synctex_bin = crate::texenv::resolve_tool("synctex", None)
        .unwrap_or_else(|| PathBuf::from("synctex"));
    let output = crate::texenv::new_hidden_command(synctex_bin)
        .arg("view")
        .arg("-i")
        .arg(&input_arg)
        .arg("-o")
        .arg(&built_pdf)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| SyncTexError::ProcessFailed(e.to_string()))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_synctex_view_output(&stdout).ok_or(SyncTexError::NoMatch)
}

/// Synchronisation inverse (PDF -> Code) via `synctex edit`.
pub fn backward_sync(req: &BackwardSyncRequest) -> Result<SourceSyncLocation, SyncTexError> {
    let synctex_file = Path::new(&req.synctex_path);
    let (built_pdf, staged_tex) = resolve_siblings_from_synctex(synctex_file)?;
    let page = req.page.max(1);
    let x = req.x_pt.max(0.0);
    let y = req.y_pt.max(0.0);

    let out_arg = format!("{page}:{x:.2}:{y:.2}:{}", built_pdf.display());
    let synctex_bin = crate::texenv::resolve_tool("synctex", None)
        .unwrap_or_else(|| PathBuf::from("synctex"));
    let output = crate::texenv::new_hidden_command(synctex_bin)
        .arg("edit")
        .arg("-o")
        .arg(&out_arg)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| SyncTexError::ProcessFailed(e.to_string()))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let (raw_input, line, col) = parse_synctex_edit_output(&stdout).ok_or(SyncTexError::NoMatch)?;

    let matched_path = PathBuf::from(&raw_input);
    let canonical_matched = crate::os_profile::canonicalize_clean_or_orig(&matched_path);
    let canonical_staged = crate::os_profile::canonicalize_clean_or_orig(&staged_tex);

    if canonical_matched == canonical_staged {
        let resolved_user = req
            .user_tex_path
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| canonical_staged.display().to_string());
        Ok(SourceSyncLocation {
            file_path: resolved_user,
            line,
            column: col,
            is_current_document: true,
        })
    } else {
        let is_same_as_user = req
            .user_tex_path
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .and_then(|u| crate::os_profile::canonicalize_clean(Path::new(u)).ok())
            .map(|cu| cu == canonical_matched)
            .unwrap_or(false);
        Ok(SourceSyncLocation {
            file_path: canonical_matched.display().to_string(),
            line,
            column: col,
            is_current_document: is_same_as_user,
        })
    }
}

/// Analyse la sortie de `synctex view` et fusionne les boîtes de la première page correspondante.
pub fn parse_synctex_view_output(stdout: &str) -> Option<PdfSyncRect> {
    #[derive(Default)]
    struct RawBox {
        page: Option<usize>,
        x: Option<f64>,
        y: Option<f64>,
        h: Option<f64>,
        v: Option<f64>,
        w: Option<f64>,
        cap_h: Option<f64>,
    }

    let mut boxes: Vec<RawBox> = Vec::new();
    let mut current = RawBox::default();
    let mut in_results = false;

    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line == "SyncTeX result begin" {
            in_results = true;
            continue;
        }
        if line == "SyncTeX result end" {
            if current.page.is_some() {
                boxes.push(current);
            }
            break;
        }
        if !in_results {
            continue;
        }

        if line.starts_with("Output:") {
            if current.page.is_some() {
                boxes.push(current);
                current = RawBox::default();
            }
        } else if let Some(val) = line.strip_prefix("Page:") {
            current.page = val.trim().parse::<usize>().ok();
        } else if let Some(val) = line.strip_prefix("x:") {
            current.x = val.trim().parse::<f64>().ok();
        } else if let Some(val) = line.strip_prefix("y:") {
            current.y = val.trim().parse::<f64>().ok();
        } else if let Some(val) = line.strip_prefix("h:") {
            current.h = val.trim().parse::<f64>().ok();
        } else if let Some(val) = line.strip_prefix("v:") {
            current.v = val.trim().parse::<f64>().ok();
        } else if let Some(val) = line.strip_prefix("W:") {
            current.w = val.trim().parse::<f64>().ok();
        } else if let Some(val) = line.strip_prefix("H:") {
            current.cap_h = val.trim().parse::<f64>().ok();
        }
    }

    let first = boxes.first()?;
    let target_page = first.page?;

    // Fusionne les boîtes de la même ligne visuelle sur la page cible
    let mut min_x = f64::MAX;
    let mut min_y = f64::MAX;
    let mut max_x = f64::MIN;
    let mut max_y = f64::MIN;
    let mut base_v: Option<f64> = None;

    for b in boxes.iter().filter(|b| b.page == Some(target_page)) {
        let v = b.v.or(b.y).unwrap_or(0.0);
        if let Some(bv) = base_v {
            // Ne fusionne que les boîtes proches de la même ligne verticale (±18 pt)
            if (v - bv).abs() > 18.0 {
                continue;
            }
        } else {
            base_v = Some(v);
        }

        let left = b.h.or(b.x).unwrap_or(72.0);
        let width = b.w.unwrap_or(240.0).max(24.0);
        let height = b.cap_h.unwrap_or(11.0).max(10.0);
        let top = (v - height).max(0.0);
        let bottom = v + 3.5;

        min_x = min_x.min(left);
        min_y = min_y.min(top);
        max_x = max_x.max(left + width);
        max_y = max_y.max(bottom);
    }

    if min_x == f64::MAX {
        return None;
    }

    Some(PdfSyncRect {
        page: target_page,
        x_pt: min_x,
        y_pt: min_y,
        width_pt: (max_x - min_x).max(24.0),
        height_pt: (max_y - min_y).max(12.0),
    })
}

/// Analyse la sortie de `synctex edit` et retourne `(Input, Line, Column)`.
pub fn parse_synctex_edit_output(stdout: &str) -> Option<(String, usize, usize)> {
    let mut in_results = false;
    let mut input_file: Option<String> = None;
    let mut line_num: Option<usize> = None;
    let mut col_num: usize = 1;

    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line == "SyncTeX result begin" {
            in_results = true;
            continue;
        }
        if line == "SyncTeX result end" {
            break;
        }
        if !in_results {
            continue;
        }

        if let Some(val) = line.strip_prefix("Input:") {
            if input_file.is_none() {
                input_file = Some(val.trim().to_string());
            }
        } else if let Some(val) = line.strip_prefix("Line:") {
            if line_num.is_none() {
                if let Ok(parsed) = val.trim().parse::<isize>() {
                    if parsed > 0 {
                        line_num = Some(parsed as usize);
                    }
                }
            }
        } else if let Some(val) = line.strip_prefix("Column:") {
            if let Ok(parsed) = val.trim().parse::<isize>() {
                if parsed > 0 {
                    col_num = parsed as usize;
                }
            }
        }
    }

    Some((input_file?, line_num?, col_num))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::compiler::{CompileMode, CompileRequest, CompilerManager, EngineChoice};
    use std::fs;

    #[test]
    fn roundtrip_forward_and_backward_synctex_on_real_compiled_document() {
        let corpus_file = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus/02-article-scientifique-maths.tex");
        let content = fs::read_to_string(&corpus_file).unwrap();

        let manager = CompilerManager::new();
        let compiled = manager
            .compile(CompileRequest {
                path: Some(corpus_file.display().to_string()),
                content,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        let synctex_path = compiled.synctex_path.expect("synctex.gz généré");

        // 1. Forward Sync : ligne 31 (`Considérons le système linéaire...`) -> rectangle PDF page 1
        let rect = forward_sync(&ForwardSyncRequest {
            synctex_path: synctex_path.clone(),
            line: 31,
            column: Some(1),
        })
        .expect("correspondance forward trouvée");

        assert_eq!(rect.page, 1);
        assert!(rect.width_pt > 50.0);
        assert!(rect.height_pt >= 10.0);

        // 2. Backward Sync : clic au centre de ce rectangle PDF -> retrouve le document utilisateur autour de la ligne 31
        let loc = backward_sync(&BackwardSyncRequest {
            synctex_path,
            user_tex_path: Some(corpus_file.display().to_string()),
            page: rect.page,
            x_pt: rect.x_pt + 20.0,
            y_pt: rect.y_pt + rect.height_pt * 0.6,
        })
        .expect("correspondance backward trouvée");

        assert!(loc.is_current_document);
        assert_eq!(loc.file_path, corpus_file.display().to_string());
        assert!(
            (29..=33).contains(&loc.line),
            "ligne attendue proche de 31, obtenu : {}",
            loc.line
        );
    }
}
