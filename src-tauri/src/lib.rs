//! Commandes et modules backend Rust de Wathiqa (Tauri 2).

pub mod compiler;
pub mod diagnostics;
pub mod fs;
pub mod pages;
pub mod pdfa;
pub mod synctex;
pub mod texenv;
pub mod theme;
pub mod tinytex;

use compiler::{
    CompileRequest, CompileResult, CompilerError, CompilerManager, TikzStandaloneResult,
};
use diagnostics::QuickFix;
use fs::{DirEntryItem, FsError, ImportedImage, LineEnding, SaveResult, TexDocument};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use synctex::{
    BackwardSyncRequest, ForwardSyncRequest, PdfSyncRect, SourceSyncLocation, SyncTexError,
};
use tauri::State;
use texenv::{
    LocalPackageIndex, PackageInstallResult, ProjectCompletionAssets, TexEnvManager,
    TexEnvironmentInfo,
};
use pages::{
    LoadedProjectVisualPages, SavedVisualPage, VisualPageError,
};
use pdfa::{PdfAExportRequest, PdfAExportResult};
use theme::{
    LoadedProjectTheme, SavedProjectTheme, SavedUserThemeItem, SystemFontsCatalog, ThemeError,
};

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
async fn compile_tikz_standalone(
    standalone_tex: String,
) -> Result<TikzStandaloneResult, CompilerError> {
    tauri::async_runtime::spawn_blocking(move || compiler::compile_tikz_standalone(&standalone_tex))
        .await
        .map_err(|e| CompilerError::SpawnFailed(e.to_string()))?
}

#[tauri::command]
async fn export_pdfa_document(
    request: PdfAExportRequest,
) -> Result<PdfAExportResult, CompilerError> {
    tauri::async_runtime::spawn_blocking(move || pdfa::export_pdfa(&request))
        .await
        .map_err(|e| CompilerError::SpawnFailed(e.to_string()))
}

#[tauri::command]
fn read_compiled_pdf(path: String) -> Result<tauri::ipc::Response, FsError> {
    let bytes = fs::read_pdf_bytes(Path::new(&path))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn read_project_image(
    project_tex_path: Option<String>,
    image_path: String,
) -> Result<tauri::ipc::Response, FsError> {
    let bytes = fs::read_project_image_bytes(project_tex_path.as_deref(), &image_path)?;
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

#[tauri::command]
fn list_user_themes() -> Result<Vec<SavedUserThemeItem>, ThemeError> {
    theme::list_user_themes()
}

#[tauri::command]
fn save_user_theme(
    id: String,
    name: String,
    theme_json: String,
) -> Result<SavedUserThemeItem, ThemeError> {
    theme::save_user_theme(&id, &name, &theme_json)
}

#[tauri::command]
fn delete_user_theme(id: String) -> Result<bool, ThemeError> {
    theme::delete_user_theme(&id)
}

#[tauri::command]
fn detect_tex_environment(custom_bin_dir: Option<String>) -> TexEnvironmentInfo {
    texenv::detect_tex_environment(custom_bin_dir.as_deref())
}

#[tauri::command]
async fn index_local_packages(
    tex_env: State<'_, Arc<TexEnvManager>>,
    custom_bin_dir: Option<String>,
    project_tex_path: Option<String>,
    force_refresh: Option<bool>,
) -> Result<LocalPackageIndex, String> {
    let mgr = Arc::clone(&tex_env);
    let force = force_refresh.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        mgr.get_or_build_package_index(
            custom_bin_dir.as_deref(),
            project_tex_path.as_deref(),
            force,
        )
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn install_missing_package(
    tex_env: State<'_, Arc<TexEnvManager>>,
    package_name: String,
    custom_bin_dir: Option<String>,
) -> Result<PackageInstallResult, String> {
    let mgr = Arc::clone(&tex_env);
    tauri::async_runtime::spawn_blocking(move || {
        let res = texenv::install_missing_package(&package_name, custom_bin_dir.as_deref());
        if res.success {
            mgr.invalidate_cache();
        }
        res
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn scan_project_completion_assets(
    project_tex_path: Option<String>,
) -> Result<ProjectCompletionAssets, String> {
    tauri::async_runtime::spawn_blocking(move || {
        texenv::scan_project_completion_assets(project_tex_path.as_deref())
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_project_visual_pages(
    project_tex_path: String,
) -> Result<LoadedProjectVisualPages, VisualPageError> {
    pages::list_project_visual_pages(&project_tex_path)
}

#[tauri::command]
fn save_project_visual_page(
    project_tex_path: String,
    page_id: String,
    page_json: String,
    page_tex: String,
    force_overwrite_manual: bool,
) -> Result<SavedVisualPage, VisualPageError> {
    pages::save_project_visual_page(
        &project_tex_path,
        &page_id,
        &page_json,
        &page_tex,
        force_overwrite_manual,
    )
}

#[tauri::command]
fn delete_project_visual_page(
    project_tex_path: String,
    page_id: String,
) -> Result<bool, VisualPageError> {
    pages::delete_project_visual_page(&project_tex_path, &page_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Arc::new(CompilerManager::new()))
        .manage(Arc::new(TexEnvManager::new()))
        .invoke_handler(tauri::generate_handler![
            open_tex_document,
            save_tex_document,
            list_directory,
            compile_tex_document,
            cancel_tex_compilation,
            compile_tikz_standalone,
            export_pdfa_document,
            read_compiled_pdf,
            read_project_image,
            synctex_forward,
            synctex_backward,
            apply_diagnostic_quick_fix,
            import_project_image,
            list_system_fonts,
            load_project_theme,
            save_project_theme,
            list_user_themes,
            save_user_theme,
            delete_user_theme,
            list_project_visual_pages,
            save_project_visual_page,
            delete_project_visual_page,
            detect_tex_environment,
            index_local_packages,
            install_missing_package,
            scan_project_completion_assets,
        ])
        .run(tauri::generate_context!())
        .expect("erreur lors du lancement de l'application Wathiqa");
}
