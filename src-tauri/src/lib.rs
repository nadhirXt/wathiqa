//! Commandes et modules backend Rust de Wathiqa (Tauri 2).

pub mod bundle;
pub mod comments;
pub mod compiler;
pub mod diagnostics;
pub mod fs;
pub mod history;
pub mod os_profile;
pub mod pages;
pub mod pdfa;
pub mod synctex;
pub mod texenv;
pub mod theme;
pub mod tinytex;

use bundle::{BundleError, BundlePreset, BundlePreview};
use comments::{CommentsError, ReviewComment};
use compiler::{
    CleanAuxResult, CompileRequest, CompileResult, CompilerError, CompilerManager,
    TikzStandaloneResult,
};
use diagnostics::QuickFix;
use fs::{
    DirEntryItem, FsError, ImportedImage, LineEnding, ProjectSearchResult, SaveResult, TexDocument,
};
use history::{HistoryError, HistorySnapshotMeta, SnapshotKind};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use synctex::{
    BackwardSyncRequest, ForwardSyncRequest, PdfSyncRect, SourceSyncLocation, SyncTexError,
};
use tauri::{LogicalSize, Manager, Size, State};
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
    let canonical = os_profile::canonicalize_clean_or_orig(&target);
    let entries = fs::list_tex_directory(&canonical)?;
    Ok((canonical.display().to_string(), entries))
}

#[tauri::command]
async fn search_project_files(
    dir: String,
    query: String,
    case_sensitive: Option<bool>,
) -> Result<ProjectSearchResult, FsError> {
    let sensitive = case_sensitive.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        fs::search_project_files(Path::new(&dir), &query, sensitive)
    })
    .await
    .map_err(|e| FsError::InvalidPath(e.to_string()))?
}

#[tauri::command]
fn get_file_sha256(path: String) -> Result<Option<String>, FsError> {
    fs::get_file_sha256(Path::new(&path))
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
fn clean_aux_files(
    project_dir: String,
    master_stem: Option<String>,
    dry_run: Option<bool>,
) -> Result<CleanAuxResult, CompilerError> {
    compiler::clean_aux_files(
        Path::new(&project_dir),
        master_stem.as_deref(),
        dry_run.unwrap_or(false),
    )
}

#[tauri::command]
fn read_compile_log(log_path: String) -> Result<String, CompilerError> {
    compiler::read_compile_log_file(Path::new(&log_path))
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
fn import_project_image_bytes(
    project_tex_path: Option<String>,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<ImportedImage, FsError> {
    fs::import_image_bytes_to_project(project_tex_path.as_deref(), &file_name, &bytes)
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

#[tauri::command]
fn save_history_snapshot(
    file_path: String,
    content: String,
    kind: String,
    label: Option<String>,
) -> Result<HistorySnapshotMeta, HistoryError> {
    history::save_snapshot(
        Path::new(&file_path),
        &content,
        SnapshotKind::from_str_lossy(&kind),
        label,
    )
}

#[tauri::command]
fn list_history_snapshots(file_path: String) -> Result<Vec<HistorySnapshotMeta>, HistoryError> {
    history::list_snapshots(Path::new(&file_path))
}

#[tauri::command]
fn read_history_snapshot(file_path: String, snapshot_id: String) -> Result<String, HistoryError> {
    history::read_snapshot_content(Path::new(&file_path), &snapshot_id)
}

#[tauri::command]
fn delete_history_snapshot(file_path: String, snapshot_id: String) -> Result<bool, HistoryError> {
    history::delete_snapshot(Path::new(&file_path), &snapshot_id)
}

#[tauri::command]
fn load_project_comments(project_tex_path: String) -> Result<Vec<ReviewComment>, CommentsError> {
    comments::load_project_comments(Path::new(&project_tex_path))
}

#[tauri::command]
fn save_project_comments(
    project_tex_path: String,
    comments: Vec<ReviewComment>,
) -> Result<usize, CommentsError> {
    comments::save_project_comments(Path::new(&project_tex_path), &comments)
}

#[tauri::command]
fn preview_project_bundle(
    master_tex_path: String,
    preset: Option<String>,
) -> Result<BundlePreview, BundleError> {
    bundle::preview_project_bundle(
        Path::new(&master_tex_path),
        BundlePreset::from_str_lossy(preset.as_deref()),
    )
}

#[tauri::command]
fn export_project_zip(
    master_tex_path: String,
    preset: Option<String>,
) -> Result<tauri::ipc::Response, BundleError> {
    let bytes = bundle::export_project_zip_bytes(
        Path::new(&master_tex_path),
        BundlePreset::from_str_lossy(preset.as_deref()),
    )?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn read_local_graphic_bytes(path: String) -> Result<tauri::ipc::Response, FsError> {
    let bytes = fs::read_local_graphic_bytes(Path::new(&path))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn copy_document_support_assets(
    old_tex_path: String,
    new_tex_path: String,
) -> Result<usize, FsError> {
    fs::copy_document_support_assets(&old_tex_path, &new_tex_path)
}

#[tauri::command]
async fn pick_open_tex_file(initial_dir: Option<String>) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut dlg = rfd::FileDialog::new().add_filter("LaTeX Documents", &["tex"]);
        if let Some(dir) = initial_dir.as_deref() {
            let p = Path::new(dir.trim());
            if p.is_dir() {
                dlg = dlg.set_directory(p);
            }
        }
        dlg.pick_file().map(|p| p.display().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn pick_save_tex_file(
    initial_dir: Option<String>,
    default_name: Option<String>,
) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut dlg = rfd::FileDialog::new().add_filter("LaTeX Documents", &["tex"]);
        if let Some(dir) = initial_dir.as_deref() {
            let p = Path::new(dir.trim());
            if p.is_dir() {
                dlg = dlg.set_directory(p);
            }
        }
        if let Some(name) = default_name.as_deref() {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                let with_ext = if trimmed.to_ascii_lowercase().ends_with(".tex") {
                    trimmed.to_string()
                } else {
                    format!("{trimmed}.tex")
                };
                dlg = dlg.set_file_name(&with_ext);
            }
        }
        dlg.save_file().map(|mut p| {
            if p.extension().is_none() {
                p.set_extension("tex");
            }
            p.display().to_string()
        })
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn pick_image_files(initial_dir: Option<String>, multiple: bool) -> Vec<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut dlg = rfd::FileDialog::new().add_filter(
            "Images",
            &["png", "jpg", "jpeg", "webp", "gif", "svg", "pdf", "eps"],
        );
        if let Some(dir) = initial_dir.as_deref() {
            let p = Path::new(dir.trim());
            if p.is_dir() {
                dlg = dlg.set_directory(p);
            }
        }
        if multiple {
            dlg.pick_files()
                .unwrap_or_default()
                .into_iter()
                .map(|p| p.display().to_string())
                .collect()
        } else {
            dlg.pick_file()
                .map(|p| vec![p.display().to_string()])
                .unwrap_or_default()
        }
    })
    .await
    .unwrap_or_default()
}

fn normalize_export_ext(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    if cleaned.is_empty() {
        "bin".to_string()
    } else {
        cleaned
    }
}

fn write_exported_binary_atomic(dest: &Path, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("Export vide : aucun octet à enregistrer.".to_string());
    }
    if fs::is_protected_corpus_path(dest) {
        return Err(format!(
            "Écriture refusée : {} appartient au dossier protégé corpus/.",
            dest.display()
        ));
    }
    let parent = dest
        .parent()
        .ok_or_else(|| "Dossier de destination invalide.".to_string())?;
    std::fs::create_dir_all(parent)
        .map_err(|e| format!("Création dossier impossible ({}) : {e}", parent.display()))?;
    let tmp_name = format!(
        ".{}.wathiqa-export-{}.tmp",
        dest.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("export"),
        std::process::id()
    );
    let tmp_path = parent.join(tmp_name);
    if let Err(e) = std::fs::write(&tmp_path, bytes) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(format!("Écriture temporaire impossible : {e}"));
    }
    if let Err(e) = std::fs::rename(&tmp_path, dest) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(format!("Finalisation export impossible : {e}"));
    }
    Ok(())
}

#[tauri::command]
async fn save_exported_binary(
    default_name: String,
    initial_dir: Option<String>,
    filter_name: String,
    filter_ext: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    if bytes.is_empty() {
        return Err("Export vide : aucun octet à enregistrer.".to_string());
    }
    let ext = normalize_export_ext(&filter_ext);
    let ext_suffix = format!(".{ext}");
    let safe_default = {
        let trimmed = default_name.trim();
        if trimmed.is_empty() {
            format!("document{ext_suffix}")
        } else if trimmed.to_ascii_lowercase().ends_with(&ext_suffix) {
            trimmed.to_string()
        } else {
            format!("{trimmed}{ext_suffix}")
        }
    };
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        let mut dlg = rfd::FileDialog::new()
            .add_filter(&filter_name, &[ext.as_str()])
            .set_file_name(&safe_default);
        if let Some(dir) = initial_dir.as_deref() {
            let p = Path::new(dir.trim());
            if p.is_dir() {
                dlg = dlg.set_directory(p);
            }
        }
        dlg.save_file().map(|mut p| {
            if p.extension().is_none() {
                p.set_extension(&ext);
            }
            p
        })
    })
    .await
    .map_err(|e| format!("Dialogue système interrompu : {e}"))?;

    let Some(dest) = chosen else {
        return Ok(None);
    };
    write_exported_binary_atomic(&dest, &bytes)?;
    Ok(Some(dest.display().to_string()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = win.current_monitor() {
                    let scale = monitor.scale_factor();
                    if scale.is_finite() && scale > 0.0 {
                        let size = monitor.size();
                        let mon_w = size.width as f64 / scale;
                        let mon_h = size.height as f64 / scale;
                        let target_w = (mon_w - 40.0).clamp(760.0, 1280.0);
                        let target_h = (mon_h - 60.0).clamp(540.0, 800.0);
                        let _ = win.set_size(Size::Logical(LogicalSize::new(target_w, target_h)));
                        let _ = win.center();
                    }
                }
                let _ = win.maximize();
            }
            Ok(())
        })
        .manage(Arc::new(CompilerManager::new()))
        .manage(Arc::new(TexEnvManager::new()))
        .invoke_handler(tauri::generate_handler![
            open_tex_document,
            save_tex_document,
            list_directory,
            search_project_files,
            get_file_sha256,
            compile_tex_document,
            cancel_tex_compilation,
            clean_aux_files,
            read_compile_log,
            compile_tikz_standalone,
            export_pdfa_document,
            read_compiled_pdf,
            read_project_image,
            synctex_forward,
            synctex_backward,
            apply_diagnostic_quick_fix,
            import_project_image,
            import_project_image_bytes,
            read_local_graphic_bytes,
            copy_document_support_assets,
            pick_open_tex_file,
            pick_save_tex_file,
            pick_image_files,
            save_exported_binary,
            list_system_fonts,
            load_project_theme,
            save_project_theme,
            list_user_themes,
            save_user_theme,
            delete_user_theme,
            list_project_visual_pages,
            save_project_visual_page,
            delete_project_visual_page,
            save_history_snapshot,
            list_history_snapshots,
            read_history_snapshot,
            delete_history_snapshot,
            load_project_comments,
            save_project_comments,
            preview_project_bundle,
            export_project_zip,
            detect_tex_environment,
            index_local_packages,
            install_missing_package,
            scan_project_completion_assets,
        ])
        .run(tauri::generate_context!())
        .expect("erreur lors du lancement de l'application Wathiqa");
}

#[cfg(test)]
mod lib_export_tests {
    use super::{normalize_export_ext, write_exported_binary_atomic};
    use std::path::Path;

    #[test]
    fn normalizes_export_ext_and_blocks_corpus_dir() {
        assert_eq!(normalize_export_ext(".PDF"), "pdf");
        assert_eq!(normalize_export_ext(" docx "), "docx");
        assert_eq!(normalize_export_ext("../../sh!"), "sh");
        assert_eq!(normalize_export_ext("..."), "bin");

        let corpus_dest = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus")
            .join("blocked-export.pdf");
        let err = write_exported_binary_atomic(&corpus_dest, b"%PDF-1.7").unwrap_err();
        assert!(err.contains("corpus/"));
    }
}
