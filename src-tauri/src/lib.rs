//! Commandes et modules backend Rust de Wathiqa (Tauri 2).

pub mod compiler;
pub mod diagnostics;
pub mod fs;
pub mod synctex;

use fs::{DirEntryItem, FsError, LineEnding, SaveResult, TexDocument};
use std::path::{Path, PathBuf};

#[tauri::command]
fn open_tex_document(path: String) -> Result<TexDocument, FsError> {
    fs::read_tex_file(Path::new(&path))
}

#[tauri::command]
fn save_tex_document(
    path: String,
    content: String,
    line_ending: LineEnding,
    has_bom: bool,
) -> Result<SaveResult, FsError> {
    fs::write_tex_file_atomic(Path::new(&path), &content, line_ending, has_bom)
}

#[tauri::command]
fn list_directory(path: Option<String>) -> Result<(String, Vec<DirEntryItem>), FsError> {
    let target: PathBuf = match path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
    };
    let canonical = std::fs::canonicalize(&target).unwrap_or(target);
    let entries = fs::list_tex_directory(&canonical)?;
    Ok((canonical.display().to_string(), entries))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_tex_document,
            save_tex_document,
            list_directory,
        ])
        .run(tauri::generate_context!())
        .expect("erreur lors du lancement de l'application Wathiqa");
}
