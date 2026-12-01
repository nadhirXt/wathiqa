//! Commandes et modules backend Rust de Wathiqa (Tauri 2).

pub mod compiler;
pub mod diagnostics;
pub mod fs;
pub mod synctex;
pub mod theme;

use compiler::{CompileRequest, CompileResult, CompilerError, CompilerManager};
use diagnostics::QuickFix;
use fs::{DirEntryItem, FsError, ImportedImage, LineEnding, SaveResult, TexDocument};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use synctex::{
    BackwardSyncRequest, ForwardSyncRequest, PdfSyncRect, SourceSyncLocation, SyncTexError,
};
use tauri::State;
use theme::{LoadedProjectTheme, SavedProjectTheme, SystemFontsCatalog, ThemeError};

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

#[tauri::command]
async fn compile_tex_document(
    compiler: State<'_, Arc<CompilerManager>>,
    request: CompileRequest,
) -> Result<CompileResult, CompilerError> {
    let manager = Arc::clone(&compiler);
    tauri::async_runtime::spawn_blocking(move || manager.compile(request))
        .await
        .map_err(|e| CompilerError::SpawnFailed(e.to_string()))?
}

#[tauri::command]
fn cancel_tex_compilation(compiler: State<'_, Arc<CompilerManager>>) -> Result<bool, CompilerError> {
    compiler.cancel_active()
}

#[tauri::command]
fn read_compiled_pdf(path: String) -> Result<tauri::ipc::Response, FsError> {
    let bytes = fs::read_pdf_bytes(Path::new(&path))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn synctex_forward(request: ForwardSyncRequest) -> Result<PdfSyncRect, SyncTexError> {
    synctex::forward_sync(&request)
}

#[tauri::command]
fn synctex_backward(request: BackwardSyncRequest) -> Result<SourceSyncLocation, SyncTexError> {
    synctex::backward_sync(&request)
}

#[tauri::command]
fn apply_diagnostic_quick_fix(source: String, fix: QuickFix) -> String {
    diagnostics::apply_quick_fix(&source, &fix)
}

#[tauri::command]
fn import_project_image(
    project_tex_path: Option<String>,
    source_image_path: String,
    copy_to_images_dir: bool,
) -> Result<ImportedImage, FsError> {
    fs::import_image_to_project(
        project_tex_path.as_deref(),
        Path::new(&source_image_path),
        copy_to_images_dir,
    )
}

#[tauri::command]
fn list_system_fonts() -> SystemFontsCatalog {
    theme::list_system_fonts()
}

#[tauri::command]
fn load_project_theme(project_tex_path: String) -> Result<LoadedProjectTheme, ThemeError> {
    theme::load_project_theme(&project_tex_path)
}

#[tauri::command]
fn save_project_theme(
    project_tex_path: String,
    theme_json: String,
    theme_tex: String,
    force_overwrite: bool,
) -> Result<SavedProjectTheme, ThemeError> {
    theme::save_project_theme(&project_tex_path, &theme_json, &theme_tex, force_overwrite)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Arc::new(CompilerManager::new()))
        .invoke_handler(tauri::generate_handler![
            open_tex_document,
            save_tex_document,
            list_directory,
            compile_tex_document,
            cancel_tex_compilation,
            read_compiled_pdf,
            synctex_forward,
            synctex_backward,
            apply_diagnostic_quick_fix,
            import_project_image,
            list_system_fonts,
            load_project_theme,
            save_project_theme,
        ])
        .run(tauri::generate_context!())
        .expect("erreur lors du lancement de l'application Wathiqa");
}
