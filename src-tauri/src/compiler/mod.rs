//! Runner `latexmk` en arrière-plan avec :
//! - détection automatique de `% !TEX program = pdflatex | lualatex | xelatex` (et repli `fontspec`) ;
//! - isolation des fichiers auxiliaires (aucune pollution de `corpus/` ni du dossier projet) ;
//! - annulation immédiate de tout l'arbre de processus (`process_group` + `SIGKILL` sous Unix, `taskkill /T` sous Windows)
//!   dès qu'une nouvelle compilation démarre ou que l'utilisateur clique sur « Arrêter ».

use crate::fs::{is_protected_corpus_path, sha256_bytes};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CompilerError {
    #[error("Échec d'accès au dossier de compilation {path} : {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("Impossible de lancer `latexmk` (vérifiez que TeX Live et latexmk sont installés) : {0}")]
    SpawnFailed(String),
    #[error("Erreur interne de synchronisation du compilateur")]
    LockPoisoned,
}

impl Serialize for CompilerError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TexEngine {
    PdfLatex,
    LuaLatex,
    XeLatex,
}

impl TexEngine {
    pub fn as_str(self) -> &'static str {
        match self {
            TexEngine::PdfLatex => "pdflatex",
            TexEngine::LuaLatex => "lualatex",
            TexEngine::XeLatex => "xelatex",
        }
    }

    pub fn latexmk_flag(self) -> &'static str {
        match self {
            TexEngine::PdfLatex => "-pdf",
            TexEngine::LuaLatex => "-lualatex",
            TexEngine::XeLatex => "-xelatex",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineChoice {
    Auto,
    PdfLatex,
    LuaLatex,
    XeLatex,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineSource {
    UserOverride,
    MagicComment,
    AutoFontspec,
    Default,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CompileStatus {
    Success,
    Error,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileRequest {
    /// Chemin du fichier `.tex` ouvert (vide ou `None` si tampon non encore enregistré).
    pub path: Option<String>,
    /// Contenu actuel dans l'éditeur CodeMirror 6.
    pub content: String,
    /// Moteur choisi (`auto`, `pdflatex`, `lualatex`, `xelatex`).
    pub engine_choice: EngineChoice,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileResult {
    pub job_id: u64,
    pub status: CompileStatus,
    pub engine: TexEngine,
    pub engine_source: EngineSource,
    pub duration_ms: u64,
    pub pdf_path: Option<String>,
    pub pdf_size_bytes: Option<u64>,
    pub synctex_path: Option<String>,
    pub log_path: Option<String>,
    pub exit_code: Option<i32>,
    pub log_excerpt: String,
}

/// Détecte le moteur LaTeX à partir du commentaire magique `% !TEX program = ...`
/// ou, en repli automatique, de l'utilisation directe de `fontspec` / `polyglossia` hors bloc conditionnel.
pub fn detect_tex_engine(source: &str) -> (TexEngine, EngineSource) {
    for line in source.lines().take(25) {
        let trimmed = line.trim_start();
        if !trimmed.starts_with('%') {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if let Some(pos) = lower.find("!tex") {
            let after = &lower[pos + 4..];
            if let Some(eq_idx) = after.find('=') {
                let key = after[..eq_idx].trim();
                if key == "program" || key == "ts-program" {
                    let val = after[eq_idx + 1..]
                        .split_whitespace()
                        .next()
                        .unwrap_or("")
                        .trim();
                    match val {
                        "pdflatex" | "pdf" => {
                            return (TexEngine::PdfLatex, EngineSource::MagicComment)
                        }
                        "lualatex" | "luatex" => {
                            return (TexEngine::LuaLatex, EngineSource::MagicComment)
                        }
                        "xelatex" | "xetex" => {
                            return (TexEngine::XeLatex, EngineSource::MagicComment)
                        }
                        _ => {}
                    }
                }
            }
        }
    }

    // Repli intelligent : détecte fontspec / polyglossia hors garde conditionnelle `\ifXeTeX` / `\ifLuaTeX`
    let mut conditional_depth = 0usize;
    for raw_line in source.lines().take(150) {
        let code = strip_comment(raw_line).trim();
        if code.contains("\\begin{document}") {
            break;
        }
        if code.starts_with("\\ifXeTeX")
            || code.starts_with("\\ifLuaTeX")
            || code.starts_with("\\ifPDFTeX")
            || code.starts_with("\\ifxetex")
            || code.starts_with("\\ifluatex")
        {
            conditional_depth += 1;
            continue;
        }
        if code.starts_with("\\fi") {
            conditional_depth = conditional_depth.saturating_sub(1);
            continue;
        }
        if conditional_depth == 0
            && (code.contains("\\usepackage{fontspec}")
                || code.contains("\\usepackage{polyglossia}")
                || code.contains("\\babelprovide"))
        {
            return (TexEngine::LuaLatex, EngineSource::AutoFontspec);
        }
    }

    (TexEngine::PdfLatex, EngineSource::Default)
}

pub fn resolve_engine(choice: EngineChoice, content: &str) -> (TexEngine, EngineSource) {
    match choice {
        EngineChoice::Auto => detect_tex_engine(content),
        EngineChoice::PdfLatex => (TexEngine::PdfLatex, EngineSource::UserOverride),
        EngineChoice::LuaLatex => (TexEngine::LuaLatex, EngineSource::UserOverride),
        EngineChoice::XeLatex => (TexEngine::XeLatex, EngineSource::UserOverride),
    }
}

fn strip_comment(line: &str) -> &str {
    let bytes = line.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'%' {
            let mut backslashes = 0usize;
            let mut j = i;
            while j > 0 && bytes[j - 1] == b'\\' {
                backslashes += 1;
                j -= 1;
            }
            if backslashes % 2 == 0 {
                return &line[..i];
            }
        }
    }
    line
}

#[derive(Debug)]
struct ActiveProcess {
    job_id: u64,
    pid: u32,
    cancelled: Arc<AtomicBool>,
}

pub struct CompilerManager {
    latest_job_id: AtomicU64,
    active: Mutex<Option<ActiveProcess>>,
}

impl Default for CompilerManager {
    fn default() -> Self {
        Self::new()
    }
}

impl CompilerManager {
    pub fn new() -> Self {
        Self {
            latest_job_id: AtomicU64::new(0),
            active: Mutex::new(None),
        }
    }

    /// Annule immédiatement toute compilation active en tuant tout son groupe de processus.
    pub fn cancel_active(&self) -> Result<bool, CompilerError> {
        let mut guard = self.active.lock().map_err(|_| CompilerError::LockPoisoned)?;
        Ok(Self::kill_active_locked(&mut guard))
    }

    fn kill_active_locked(guard: &mut Option<ActiveProcess>) -> bool {
        if let Some(proc_info) = guard.take() {
            proc_info.cancelled.store(true, Ordering::SeqCst);
            kill_process_tree(proc_info.pid);
            true
        } else {
            false
        }
    }

    /// Lance une compilation `latexmk` après avoir annulé tout job précédent.
    pub fn compile(&self, req: CompileRequest) -> Result<CompileResult, CompilerError> {
        let started = Instant::now();
        let job_id = self.latest_job_id.fetch_add(1, Ordering::SeqCst) + 1;
        let cancelled = Arc::new(AtomicBool::new(false));

        // 1. Tuer immédiatement toute compilation précédente encore en cours
        {
            let mut guard = self.active.lock().map_err(|_| CompilerError::LockPoisoned)?;
            Self::kill_active_locked(&mut guard);
        }

        let (engine, engine_source) = resolve_engine(req.engine_choice, &req.content);
        let prep = prepare_workspace(req.path.as_deref(), &req.content)?;

        // Vérifier qu'aucun job plus récent n'est arrivé pendant la préparation disque
        if self.latest_job_id.load(Ordering::SeqCst) != job_id {
            return Ok(cancelled_result(job_id, engine, engine_source, started));
        }

        let mut cmd = build_latexmk_command(engine, &prep);
        let mut child = cmd
            .spawn()
            .map_err(|e| CompilerError::SpawnFailed(e.to_string()))?;
        let pid = child.id();

        {
            let mut guard = self.active.lock().map_err(|_| CompilerError::LockPoisoned)?;
            if self.latest_job_id.load(Ordering::SeqCst) != job_id {
                drop(guard);
                cancelled.store(true, Ordering::SeqCst);
                kill_process_tree(pid);
                let _ = child.wait();
                return Ok(cancelled_result(job_id, engine, engine_source, started));
            }
            *guard = Some(ActiveProcess {
                job_id,
                pid,
                cancelled: Arc::clone(&cancelled),
            });
        }

        let output = child.wait_with_output();

        // Nettoyer l'emplacement actif si c'est toujours notre job
        {
            if let Ok(mut guard) = self.active.lock() {
                if guard.as_ref().map(|a| a.job_id) == Some(job_id) {
                    *guard = None;
                }
            }
        }

        let duration_ms = started.elapsed().as_millis() as u64;

        if cancelled.load(Ordering::SeqCst) || self.latest_job_id.load(Ordering::SeqCst) != job_id {
            return Ok(CompileResult {
                job_id,
                status: CompileStatus::Cancelled,
                engine,
                engine_source,
                duration_ms,
                pdf_path: None,
                pdf_size_bytes: None,
                synctex_path: None,
                log_path: None,
                exit_code: None,
                log_excerpt: "Compilation annulée (remplacée par une tâche plus récente).".to_string(),
            });
        }

        let out = output.map_err(|e| CompilerError::SpawnFailed(e.to_string()))?;
        let exit_code = out.status.code();

        let built_pdf = prep.out_dir.join(format!("{}.pdf", prep.stem));
        let built_synctex = prep.out_dir.join(format!("{}.synctex.gz", prep.stem));
        let built_log = prep.out_dir.join(format!("{}.log", prep.stem));

        let combined_log = read_lossy_log(&built_log, &out.stdout, &out.stderr);
        let log_excerpt = extract_log_excerpt(&combined_log, 35);

        let pdf_ok = out.status.success()
            && built_pdf.is_file()
            && fs::metadata(&built_pdf).map(|m| m.len() > 0).unwrap_or(false);

        if pdf_ok {
            // Pour un projet utilisateur normal (hors corpus/), copier atomiquement le PDF à côté du .tex
            let final_pdf = if let Some(ref project_pdf) = prep.mirror_pdf_to {
                let _ = copy_atomic(&built_pdf, project_pdf);
                if project_pdf.is_file() {
                    project_pdf.clone()
                } else {
                    built_pdf.clone()
                }
            } else {
                built_pdf.clone()
            };

            let pdf_size_bytes = fs::metadata(&final_pdf).ok().map(|m| m.len());
            Ok(CompileResult {
                job_id,
                status: CompileStatus::Success,
                engine,
                engine_source,
                duration_ms,
                pdf_path: Some(final_pdf.display().to_string()),
                pdf_size_bytes,
                synctex_path: built_synctex
                    .is_file()
                    .then(|| built_synctex.display().to_string()),
                log_path: built_log.is_file().then(|| built_log.display().to_string()),
                exit_code,
                log_excerpt,
            })
        } else {
            Ok(CompileResult {
                job_id,
                status: CompileStatus::Error,
                engine,
                engine_source,
                duration_ms,
                pdf_path: None,
                pdf_size_bytes: None,
                synctex_path: None,
                log_path: built_log.is_file().then(|| built_log.display().to_string()),
                exit_code,
                log_excerpt,
            })
        }
    }
}

struct PreparedWorkspace {
    cwd: PathBuf,
    out_dir: PathBuf,
    staged_tex_path: PathBuf,
    stem: String,
    mirror_pdf_to: Option<PathBuf>,
}

fn sanitize_job_stem(raw_stem: &str) -> String {
    let mapped: String = raw_stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = mapped.trim_matches('_');
    if trimmed.is_empty() {
        "wathiqa_job".to_string()
    } else {
        trimmed.to_string()
    }
}

fn prepare_workspace(
    source_path: Option<&str>,
    content: &str,
) -> Result<PreparedWorkspace, CompilerError> {
    let cleaned_opt = source_path.map(str::trim).filter(|p| !p.is_empty());

    if let Some(raw_p) = cleaned_opt {
        let src_path = PathBuf::from(raw_p);
        let canonical = fs::canonicalize(&src_path).unwrap_or(src_path);
        let orig_stem = canonical
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("document")
            .to_string();
        let safe_stem = sanitize_job_stem(&orig_stem);
        let parent = canonical
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(std::env::temp_dir);

        if is_protected_corpus_path(&canonical) {
            // Fichier de `corpus/` : compilation 100 % isolée dans `/tmp` (zéro écriture dans `corpus/`)
            let hash_short = &sha256_bytes(canonical.to_string_lossy().as_bytes())[..12];
            let out_dir = std::env::temp_dir()
                .join("wathiqa-live-build")
                .join(format!("corpus-{hash_short}"));
            fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
                path: out_dir.display().to_string(),
                source,
            })?;
            let staged_tex_path = out_dir.join(format!("{safe_stem}.tex"));
            fs::write(&staged_tex_path, content.as_bytes()).map_err(|source| CompilerError::Io {
                path: staged_tex_path.display().to_string(),
                source,
            })?;
            return Ok(PreparedWorkspace {
                cwd: out_dir.clone(),
                out_dir,
                staged_tex_path,
                stem: safe_stem,
                mirror_pdf_to: None,
            });
        }

        // Projet utilisateur standard : dossier auxiliaire dans `.wathiqa/cache/build`
        // pour garder son dossier propre tout en résolvant `\input` et `\includegraphics` depuis `parent`.
        let out_dir = parent.join(".wathiqa").join("cache").join("build");
        fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
            path: out_dir.display().to_string(),
            source,
        })?;
        let staged_tex_path = out_dir.join(format!("{safe_stem}.tex"));
        fs::write(&staged_tex_path, content.as_bytes()).map_err(|source| CompilerError::Io {
            path: staged_tex_path.display().to_string(),
            source,
        })?;
        let mirror_pdf_to = Some(parent.join(format!("{orig_stem}.pdf")));
        return Ok(PreparedWorkspace {
            cwd: parent,
            out_dir,
            staged_tex_path,
            stem: safe_stem,
            mirror_pdf_to,
        });
    }

    // Tampon non enregistré (`sans-titre.tex`)
    let out_dir = std::env::temp_dir()
        .join("wathiqa-live-build")
        .join("unsaved");
    fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
        path: out_dir.display().to_string(),
        source,
    })?;
    let stem = "sans-titre".to_string();
    let staged_tex_path = out_dir.join("sans-titre.tex");
    fs::write(&staged_tex_path, content.as_bytes()).map_err(|source| CompilerError::Io {
        path: staged_tex_path.display().to_string(),
        source,
    })?;
    Ok(PreparedWorkspace {
        cwd: out_dir.clone(),
        out_dir,
        staged_tex_path,
        stem,
        mirror_pdf_to: None,
    })
}

fn build_latexmk_command(engine: TexEngine, prep: &PreparedWorkspace) -> Command {
    let mut cmd = Command::new("latexmk");
    cmd.current_dir(&prep.cwd)
        .arg(engine.latexmk_flag())
        .arg("-synctex=1")
        .arg("-interaction=nonstopmode")
        .arg("-halt-on-error")
        .arg("-file-line-error")
        .arg(format!("-outdir={}", prep.out_dir.display()))
        .arg(&prep.staged_tex_path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    // Garantir que `~/.local/bin` (ex. xelatex) est dans PATH
    if let Ok(home) = std::env::var("HOME") {
        let local_bin = Path::new(&home).join(".local/bin");
        if local_bin.is_dir() {
            let current_path = std::env::var("PATH").unwrap_or_default();
            if !current_path.split(':').any(|p| Path::new(p) == local_bin) {
                cmd.env("PATH", format!("{}:{current_path}", local_bin.display()));
            }
        }
        // Si `$HOME` n'est pas inscriptible (ex. bac à sable de test), fournir un cache `TEXMFVAR` dans `/tmp`
        if std::env::var_os("TEXMFVAR").is_none() && !is_dir_writable(Path::new(&home)) {
            let fallback_var = std::env::temp_dir().join("wathiqa-texmfvar");
            let _ = fs::create_dir_all(&fallback_var);
            cmd.env("TEXMFVAR", fallback_var);
        }
    }

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Place `latexmk` dans son propre groupe de processus (`pgid == pid`) pour tuer tout l'arbre proprement
        cmd.process_group(0);
    }

    cmd
}

fn is_dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".wathiqa-probe-{}", std::process::id()));
    match fs::OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn kill_process_tree(pid: u32) {
    #[cfg(unix)]
    {
        if pid > 0 {
            // Envoie SIGKILL à tout le groupe de processus `-(pid as i32)`
            unsafe {
                let _ = libc::kill(-(pid as libc::pid_t), libc::SIGKILL);
                let _ = libc::kill(pid as libc::pid_t, libc::SIGKILL);
            }
        }
    }
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

fn copy_atomic(src: &Path, dst: &Path) -> std::io::Result<()> {
    if let Some(parent) = dst.parent() {
        let tmp = parent.join(format!(
            ".{}.wathiqa-pdf-{}.tmp",
            dst.file_name().and_then(|n| n.to_str()).unwrap_or("out.pdf"),
            std::process::id()
        ));
        fs::copy(src, &tmp)?;
        fs::rename(&tmp, dst)?;
    }
    Ok(())
}

fn read_lossy_log(log_path: &Path, stdout: &[u8], stderr: &[u8]) -> String {
    if let Ok(bytes) = fs::read(log_path) {
        if !bytes.is_empty() {
            return String::from_utf8_lossy(&bytes).into_owned();
        }
    }
    let mut combined = String::from_utf8_lossy(stdout).into_owned();
    if !stderr.is_empty() {
        combined.push('\n');
        combined.push_str(&String::from_utf8_lossy(stderr));
    }
    combined
}

fn extract_log_excerpt(full_log: &str, max_lines: usize) -> String {
    let lines: Vec<&str> = full_log.lines().collect();
    // Chercher d'abord une erreur explicite (`! ` ou `:line: `)
    if let Some(err_idx) = lines.iter().position(|l| l.starts_with('!') || contains_file_line_err(l)) {
        let start = err_idx.saturating_sub(2);
        let end = (err_idx + 14).min(lines.len());
        return lines[start..end].join("\n");
    }
    let start = lines.len().saturating_sub(max_lines);
    lines[start..].join("\n")
}

fn contains_file_line_err(line: &str) -> bool {
    // Format `-file-line-error` : `./doc.tex:42: Undefined control sequence.`
    if let Some(tex_pos) = line.find(".tex:") {
        let rest = &line[tex_pos + 5..];
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        return !digits.is_empty() && rest[digits.len()..].starts_with(": ");
    }
    false
}

fn cancelled_result(
    job_id: u64,
    engine: TexEngine,
    engine_source: EngineSource,
    started: Instant,
) -> CompileResult {
    CompileResult {
        job_id,
        status: CompileStatus::Cancelled,
        engine,
        engine_source,
        duration_ms: started.elapsed().as_millis() as u64,
        pdf_path: None,
        pdf_size_bytes: None,
        synctex_path: None,
        log_path: None,
        exit_code: None,
        log_excerpt: "Compilation annulée.".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn detects_magic_tex_program_and_fontspec_safely() {
        let lua = "% !TEX program = lualatex\n\\documentclass{article}\n";
        assert_eq!(
            detect_tex_engine(lua),
            (TexEngine::LuaLatex, EngineSource::MagicComment)
        );

        let xe = "% !TeX TS-program = XeLaTeX\n\\documentclass{report}\n";
        assert_eq!(
            detect_tex_engine(xe),
            (TexEngine::XeLatex, EngineSource::MagicComment)
        );

        let fontspec_unconditional = "\\documentclass{report}\n\\usepackage{fontspec}\n\\begin{document}\nHi\\end{document}";
        assert_eq!(
            detect_tex_engine(fontspec_unconditional),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        // Cas réel `corpus/main (copy 3).tex` : `\ifXeTeX \usepackage{fontspec} \else ... \fi` -> reste pdflatex par défaut
        let conditional = "\\documentclass{report}\n\\ifXeTeX\n  \\usepackage{fontspec}\n\\else\n  \\usepackage[utf8]{inputenc}\n\\fi\n\\begin{document}\nHi\\end{document}";
        assert_eq!(
            detect_tex_engine(conditional),
            (TexEngine::PdfLatex, EngineSource::Default)
        );
    }

    #[test]
    fn kills_previous_running_job_when_new_compilation_starts() {
        let manager = Arc::new(CompilerManager::new());

        // Job 1 volontairement très lent (boucle TeX longue) pour garantir qu'il est en cours d'exécution
        let slow_tex = r#"\documentclass{article}
\newcount\ii
\begin{document}
\ii=0
\loop\ifnum\ii<20000000 \advance\ii by 1 \repeat
Lent
\end{document}
"#
        .to_string();

        let m1 = Arc::clone(&manager);
        let h1 = thread::spawn(move || {
            m1.compile(CompileRequest {
                path: None,
                content: slow_tex,
                engine_choice: EngineChoice::PdfLatex,
            })
            .unwrap()
        });

        // Laisser `latexmk` + `pdflatex` démarrer réellement
        thread::sleep(Duration::from_millis(250));

        // Démarrer immédiatement le Job 2 : doit tuer l'arbre de processus du Job 1
        let fast_tex = "\\documentclass{article}\n\\begin{document}\nRapide 2026\\end{document}\n".to_string();
        let res2 = manager
            .compile(CompileRequest {
                path: None,
                content: fast_tex,
                engine_choice: EngineChoice::PdfLatex,
            })
            .unwrap();

        let res1 = h1.join().unwrap();

        assert_eq!(res1.status, CompileStatus::Cancelled);
        assert_eq!(res2.status, CompileStatus::Success);
        assert!(res2.pdf_path.is_some());
        assert!(res2.synctex_path.is_some());
    }

    #[test]
    fn compiles_all_standalone_corpus_files_and_xelatex_without_touching_corpus_dir() {
        let corpus_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus");
        let manifest_raw = fs::read_to_string(corpus_dir.join("manifest.json")).unwrap();
        let manifest: serde_json::Value = serde_json::from_str(&manifest_raw).unwrap();

        let standalone_names: Vec<String> = manifest["files"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|e| e["standalone"].as_bool().unwrap_or(false))
            .map(|e| e["file"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(standalone_names.len(), 16);

        // Exécute les 16 compilations isolées sur 4 threads parallèles pour accélérer la suite de tests
        let shared_names = Arc::new(Mutex::new(standalone_names));
        let mut handles = Vec::new();
        for _ in 0..4 {
            let queue = Arc::clone(&shared_names);
            let cdir = corpus_dir.clone();
            handles.push(thread::spawn(move || {
                let worker_mgr = CompilerManager::new();
                loop {
                    let next_name = {
                        let mut g = queue.lock().unwrap();
                        g.pop()
                    };
                    let Some(sample) = next_name else {
                        break;
                    };
                    let sample_path = cdir.join(&sample);
                    let content = fs::read_to_string(&sample_path).unwrap();
                    let res = worker_mgr
                        .compile(CompileRequest {
                            path: Some(sample_path.display().to_string()),
                            content,
                            engine_choice: EngineChoice::Auto,
                        })
                        .unwrap();
                    assert_eq!(
                        res.status,
                        CompileStatus::Success,
                        "échec sur {sample} ({:?}): {}",
                        res.engine,
                        res.log_excerpt
                    );
                    assert!(res.pdf_size_bytes.unwrap_or(0) > 1000);
                    assert!(!cdir.join(sample.replace(".tex", ".pdf")).exists());
                    assert!(!cdir.join(sample.replace(".tex", ".aux")).exists());
                }
            }));
        }
        for h in handles {
            h.join().unwrap();
        }

        // Vérifie également le moteur XeLaTeX explicitement sur le document bilingue FR/AR
        let xe_sample = corpus_dir.join("01-rapport-bilingue-fr-ar.tex");
        let xe_content = fs::read_to_string(&xe_sample).unwrap();
        let xe_res = CompilerManager::new()
            .compile(CompileRequest {
                path: Some(xe_sample.display().to_string()),
                content: xe_content,
                engine_choice: EngineChoice::XeLatex,
            })
            .unwrap();
        assert_eq!(
            xe_res.status,
            CompileStatus::Success,
            "échec XeLaTeX: {}",
            xe_res.log_excerpt
        );
        assert_eq!(xe_res.engine, TexEngine::XeLatex);
    }
}
