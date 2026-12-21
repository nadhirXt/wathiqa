//! Runner TeX Live à deux vitesses (`T1.3` + `T1.5`) :
//! - Mode `Full` (sauvegarde / `Ctrl+Entrée`) : `latexmk` complet multi-passes.
//! - Mode `Live` (pendant la frappe) :
//!   * `pdflatex` : préambule précompilé `mylatexformat` (`.fmt` dans `.wathiqa/cache/`) -> `< 1 s`.
//!   * `lualatex` / `xelatex` : compilation mono-passe de la section courante (numéros de lignes
//!     strictement préservés par masquage `%`) -> `< 2 s`.
//! - Annulation immédiate de tout l'arbre de processus dès qu'une nouvelle frappe ou compilation arrive.

use crate::diagnostics::{parse_latex_log, DiagnosticSeverity, LatexDiagnostic};
use crate::fs::{is_protected_corpus_path, sha256_bytes};
use crate::texenv;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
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
    #[error("Impossible de lancer l'outil TeX Live : {0}")]
    SpawnFailed(String),
    #[error("Erreur interne de synchronisation du compilateur")]
    LockPoisoned,
    #[error("Nettoyage refusé sur ce dossier protégé ou invalide : {0}")]
    ForbiddenCleanTarget(String),
    #[error("Fichier journal introuvable ou invalide : {0}")]
    InvalidLogPath(String),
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
    pub fn binary_name(self) -> &'static str {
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum EngineChoice {
    #[default]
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum CompileMode {
    #[default]
    Full,
    Live,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AccelerationUsed {
    FullLatexmk,
    NativeMultipass,
    PrecompiledFormat,
    ActiveSection,
    SinglePass,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CompileStatus {
    Success,
    Partial,
    Error,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CompileRequest {
    pub path: Option<String>,
    pub content: String,
    #[serde(default)]
    pub engine_choice: EngineChoice,
    #[serde(default)]
    pub mode: CompileMode,
    /// Ligne courante du curseur (1-indexée), utilisée en mode `Live` sous LuaLaTeX/XeLaTeX.
    #[serde(default)]
    pub cursor_line: Option<usize>,
    /// Contenu `wathiqa-theme.tex` éphémère pour brouillon non enregistré ou aperçu isolé `corpus/`.
    /// Écrit uniquement dans le dossier temporaire de build (jamais dans `corpus/`).
    #[serde(default)]
    pub ephemeral_theme_tex: Option<String>,
    /// Fichiers éphémères additionnels (ex. `.wathiqa/wathiqa-page-cover.tex`) pour brouillons
    /// non enregistrés ou aperçu isolé `corpus/`. Jamais écrits dans `corpus/`.
    #[serde(default)]
    pub ephemeral_files: Option<std::collections::HashMap<String, String>>,
    /// Option opt-in par projet autorisant `-shell-escape` (`minted`, `svg`, `gnuplot`).
    /// Toujours bloquée sur le dossier protégé `corpus/`.
    #[serde(default)]
    pub allow_shell_escape: bool,
    /// Dossier binaire personnalisé TeX Live / MiKTeX défini par l'utilisateur.
    #[serde(default)]
    pub custom_tex_bin_dir: Option<String>,
    /// Force l'orchestrateur multi-passes natif (utile sous MiKTeX sans Perl/latexmk et pour les tests).
    #[serde(default)]
    pub prefer_native_multipass: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileResult {
    pub job_id: u64,
    pub status: CompileStatus,
    pub engine: TexEngine,
    pub engine_source: EngineSource,
    pub mode: CompileMode,
    pub acceleration: AccelerationUsed,
    pub active_section_title: Option<String>,
    pub duration_ms: u64,
    pub pdf_path: Option<String>,
    pub pdf_size_bytes: Option<u64>,
    pub synctex_path: Option<String>,
    pub log_path: Option<String>,
    pub exit_code: Option<i32>,
    pub log_excerpt: String,
    pub diagnostics: Vec<LatexDiagnostic>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SectionSlice {
    pub sliced_source: String,
    /// Ligne de début de la section active (1-indexée).
    pub start_line: usize,
    /// Ligne de fin de la section active (1-indexée).
    pub end_line: usize,
    pub title: Option<String>,
}

/// Détecte le moteur LaTeX à partir de `% !TEX program = ...` ou du repli `fontspec` hors bloc `\if...`.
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
                || code.contains("\\usepackage{unicode-math}")
                || code.contains("\\usepackage{polyglossia}")
                || code.contains("\\babelprovide")
                || code.contains("\\fontspec{")
                || code.contains("\\input{wathiqa-theme")
                || code.contains("\\input{./wathiqa-theme")
                || (code.contains("\\input{") && code.contains("-theme.tex")))
        {
            return (TexEngine::LuaLatex, EngineSource::AutoFontspec);
        }
    }

    if contains_inline_fontspec(source) || contains_arabic_script(source) {
        return (TexEngine::LuaLatex, EngineSource::AutoFontspec);
    }

    (TexEngine::PdfLatex, EngineSource::Default)
}

fn contains_inline_fontspec(source: &str) -> bool {
    source.lines().map(strip_comment).any(|code| {
        code.contains("\\fontspec{") || code.contains("\\usepackage{unicode-math}")
    })
}

fn is_arabic_codepoint(c: char) -> bool {
    matches!(
        c as u32,
        0x0600..=0x06FF | 0x0750..=0x077F | 0x08A0..=0x08FF | 0xFB50..=0xFDFF | 0xFE70..=0xFEFF
    )
}

fn contains_arabic_script(source: &str) -> bool {
    source
        .lines()
        .map(strip_comment)
        .any(|code| code.chars().any(is_arabic_codepoint))
}

pub fn resolve_engine(choice: EngineChoice, content: &str) -> (TexEngine, EngineSource) {
    match choice {
        EngineChoice::Auto => detect_tex_engine(content),
        EngineChoice::PdfLatex => (TexEngine::PdfLatex, EngineSource::UserOverride),
        EngineChoice::LuaLatex => (TexEngine::LuaLatex, EngineSource::UserOverride),
        EngineChoice::XeLatex => (TexEngine::XeLatex, EngineSource::UserOverride),
    }
}

/// Extrait le préambule exact (tout ce qui précède la ligne `\begin{document}`) pour le hachage `.fmt`.
pub fn extract_preamble(source: &str) -> Option<&str> {
    let mut byte_offset = 0usize;
    for raw_line in source.split_inclusive('\n') {
        let code = strip_comment(raw_line);
        if code.contains("\\begin{document}") {
            return (byte_offset > 0).then_some(&source[..byte_offset]);
        }
        byte_offset += raw_line.len();
    }
    None
}

/// Extrait uniquement la section active autour de `cursor_line_1based` pour LuaLaTeX / XeLaTeX,
/// en remplaçant toutes les lignes hors section par `%` afin de conserver **exactement** les mêmes
/// numéros de lignes (1..N) pour les diagnostics d'erreurs et SyncTeX.
pub fn slice_active_section_preserving_lines(
    source: &str,
    cursor_line_1based: usize,
) -> Option<SectionSlice> {
    let lines: Vec<&str> = source.lines().collect();
    if lines.len() < 12 {
        return None;
    }

    let begin_doc_idx = lines
        .iter()
        .position(|l| strip_comment(l).contains("\\begin{document}"))?;
    let end_doc_idx = lines
        .iter()
        .rposition(|l| strip_comment(l).contains("\\end{document}"))?;

    if end_doc_idx <= begin_doc_idx + 2 {
        return None;
    }

    // Détecte les frontières `\chapter` / `\section` de niveau supérieur (hors environnements imbriqués)
    let mut boundaries: Vec<(usize, Option<String>)> = Vec::new();
    let mut env_depth = 0isize;

    for (idx, raw_line) in lines
        .iter()
        .enumerate()
        .take(end_doc_idx)
        .skip(begin_doc_idx + 1)
    {
        let code = strip_comment(raw_line).trim();
        if env_depth == 0 {
            if let Some(title) = parse_top_section_heading(code) {
                boundaries.push((idx, Some(title)));
            }
        }
        env_depth += count_non_doc_env_delta(code);
        if env_depth < 0 {
            env_depth = 0;
        }
    }

    if boundaries.len() < 2 {
        return None;
    }

    let cursor_idx = cursor_line_1based
        .saturating_sub(1)
        .min(lines.len().saturating_sub(1));

    // Choisir la section contenant le curseur (ou la première section si le curseur est dans le préambule)
    let mut chosen = 0usize;
    for (b_i, (line_idx, _)) in boundaries.iter().enumerate() {
        if cursor_idx >= *line_idx {
            chosen = b_i;
        } else {
            break;
        }
    }

    let (sec_start, ref title) = boundaries[chosen];
    let sec_end_exclusive = if chosen + 1 < boundaries.len() {
        boundaries[chosen + 1].0
    } else {
        end_doc_idx
    };

    let mut out_lines: Vec<&str> = Vec::with_capacity(lines.len());
    for (idx, orig_line) in lines.iter().enumerate() {
        if idx <= begin_doc_idx || idx >= end_doc_idx || (idx >= sec_start && idx < sec_end_exclusive)
        {
            out_lines.push(orig_line);
        } else {
            out_lines.push("%");
        }
    }

    let mut sliced_source = out_lines.join("\n");
    if source.ends_with('\n') {
        sliced_source.push('\n');
    }

    Some(SectionSlice {
        sliced_source,
        start_line: sec_start + 1,
        end_line: sec_end_exclusive,
        title: title.clone(),
    })
}

fn parse_top_section_heading(code: &str) -> Option<String> {
    for prefix in ["\\chapter*", "\\chapter", "\\section*", "\\section"] {
        if let Some(rest) = code.strip_prefix(prefix) {
            let trimmed = rest.trim_start();
            if trimmed.starts_with('[') || trimmed.starts_with('{') {
                // Extraire un aperçu court du titre entre `{...}`
                if let Some(open_b) = trimmed.find('{') {
                    let after = &trimmed[open_b + 1..];
                    let title: String = after.chars().take_while(|&c| c != '}').take(48).collect();
                    return Some(title);
                }
                return Some(prefix.trim_start_matches('\\').to_string());
            }
        }
    }
    None
}

fn count_non_doc_env_delta(code: &str) -> isize {
    let mut delta = 0isize;
    let mut rest = code;
    while let Some(pos) = rest.find("\\begin{") {
        let after = &rest[pos + 7..];
        if let Some(end_b) = after.find('}') {
            let env_name = after[..end_b].trim();
            if env_name != "document" {
                delta += 1;
            }
            rest = &after[end_b + 1..];
        } else {
            break;
        }
    }
    let mut rest_end = code;
    while let Some(pos) = rest_end.find("\\end{") {
        let after = &rest_end[pos + 5..];
        if let Some(end_b) = after.find('}') {
            let env_name = after[..end_b].trim();
            if env_name != "document" {
                delta -= 1;
            }
            rest_end = &after[end_b + 1..];
        } else {
            break;
        }
    }
    delta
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

    fn run_tracked_command(
        &self,
        job_id: u64,
        cancelled: &Arc<AtomicBool>,
        mut cmd: Command,
    ) -> Result<Option<Output>, CompilerError> {
        if cancelled.load(Ordering::SeqCst) || self.latest_job_id.load(Ordering::SeqCst) != job_id {
            return Ok(None);
        }

        let mut child: Child = cmd
            .spawn()
            .map_err(|e| CompilerError::SpawnFailed(e.to_string()))?;
        let pid = child.id();

        {
            let mut guard = self.active.lock().map_err(|_| CompilerError::LockPoisoned)?;
            if cancelled.load(Ordering::SeqCst)
                || self.latest_job_id.load(Ordering::SeqCst) != job_id
            {
                drop(guard);
                cancelled.store(true, Ordering::SeqCst);
                kill_process_tree(pid);
                let _ = child.wait();
                return Ok(None);
            }
            *guard = Some(ActiveProcess {
                job_id,
                pid,
                cancelled: Arc::clone(cancelled),
            });
        }

        let out = child
            .wait_with_output()
            .map_err(|e| CompilerError::SpawnFailed(e.to_string()))?;

        if let Ok(mut guard) = self.active.lock() {
            if guard.as_ref().map(|a| a.job_id) == Some(job_id) {
                *guard = None;
            }
        }

        if cancelled.load(Ordering::SeqCst) || self.latest_job_id.load(Ordering::SeqCst) != job_id {
            return Ok(None);
        }

        Ok(Some(out))
    }

    pub fn compile(&self, req: CompileRequest) -> Result<CompileResult, CompilerError> {
        let started = Instant::now();
        let job_id = self.latest_job_id.fetch_add(1, Ordering::SeqCst) + 1;
        let cancelled = Arc::new(AtomicBool::new(false));

        {
            let mut guard = self.active.lock().map_err(|_| CompilerError::LockPoisoned)?;
            Self::kill_active_locked(&mut guard);
        }

        let (engine, engine_source) = resolve_engine(req.engine_choice, &req.content);

        if req.mode == CompileMode::Live {
            match engine {
                TexEngine::PdfLatex => {
                    return self.compile_live_pdflatex(
                        job_id,
                        &cancelled,
                        started,
                        engine_source,
                        &req,
                    );
                }
                TexEngine::LuaLatex | TexEngine::XeLatex => {
                    return self.compile_live_unicode_engine(
                        job_id,
                        &cancelled,
                        started,
                        engine,
                        engine_source,
                        &req,
                    );
                }
            }
        }

        let env_info = texenv::detect_tex_environment(req.custom_tex_bin_dir.as_deref());
        let use_native = req.prefer_native_multipass
            || crate::os_profile::prefer_native_multipass_default()
            || !env_info.can_use_latexmk;
        if !use_native {
            self.compile_full_latexmk(job_id, &cancelled, started, engine, engine_source, &req)
        } else {
            self.compile_full_native_multipass(
                job_id,
                &cancelled,
                started,
                engine,
                engine_source,
                &req,
            )
        }
    }

    /// Mode `Full` : `latexmk` complet (convergence TOC, références, bibliographie + copie du PDF).
    fn compile_full_latexmk(
        &self,
        job_id: u64,
        cancelled: &Arc<AtomicBool>,
        started: Instant,
        engine: TexEngine,
        engine_source: EngineSource,
        req: &CompileRequest,
    ) -> Result<CompileResult, CompilerError> {
        let prep = prepare_workspace(
            req.path.as_deref(),
            &req.content,
            false,
            req.ephemeral_theme_tex.as_deref(),
            req.ephemeral_files.as_ref(),
            req.allow_shell_escape,
            req.custom_tex_bin_dir.as_deref(),
        )?;
        let cmd = build_latexmk_command(engine, &prep);

        let Some(out) = self.run_tracked_command(job_id, cancelled, cmd)? else {
            return Ok(cancelled_result(
                job_id,
                engine,
                engine_source,
                CompileMode::Full,
                AccelerationUsed::FullLatexmk,
                started,
            ));
        };

        finalize_output(
            job_id,
            started,
            engine,
            engine_source,
            CompileMode::Full,
            AccelerationUsed::FullLatexmk,
            None,
            &req.content,
            &prep,
            out,
            true,
        )
    }

    /// Mode `Full` natif sans `latexmk`/Perl (MiKTeX / multi-passes `biber` / `bibtex` / `makeindex`).
    fn compile_full_native_multipass(
        &self,
        job_id: u64,
        cancelled: &Arc<AtomicBool>,
        started: Instant,
        engine: TexEngine,
        engine_source: EngineSource,
        req: &CompileRequest,
    ) -> Result<CompileResult, CompilerError> {
        let prep = prepare_workspace(
            req.path.as_deref(),
            &req.content,
            false,
            req.ephemeral_theme_tex.as_deref(),
            req.ephemeral_files.as_ref(),
            req.allow_shell_escape,
            req.custom_tex_bin_dir.as_deref(),
        )?;

        let Some(mut last_out) =
            self.run_tracked_command(job_id, cancelled, build_single_pass_engine_command(engine, &prep))?
        else {
            return Ok(cancelled_result(
                job_id,
                engine,
                engine_source,
                CompileMode::Full,
                AccelerationUsed::NativeMultipass,
                started,
            ));
        };

        let built_pdf_pass1 = prep.out_dir.join(format!("{}.pdf", prep.stem));
        let aux_path = prep.out_dir.join(format!("{}.aux", prep.stem));
        if !last_out.status.success() && !is_valid_pdf_file(&built_pdf_pass1) && !aux_path.is_file()
        {
            return finalize_output(
                job_id,
                started,
                engine,
                engine_source,
                CompileMode::Full,
                AccelerationUsed::NativeMultipass,
                None,
                &req.content,
                &prep,
                last_out,
                true,
            );
        }

        let tools_needed = detect_aux_tools_needed(&req.content);
        let mut ran_aux = false;
        let bcf_path = prep.out_dir.join(format!("{}.bcf", prep.stem));
        let idx_path = prep.out_dir.join(format!("{}.idx", prep.stem));

        let bcf_non_empty = bcf_path.is_file()
            && fs::metadata(&bcf_path).map(|m| m.len() > 0).unwrap_or(false);
        if bcf_non_empty || (tools_needed.uses_biber && bcf_path.is_file()) {
            if let Some(biber_cmd) = build_biber_command(&prep) {
                let Some(_) = self.run_tracked_command(job_id, cancelled, biber_cmd)? else {
                    return Ok(cancelled_result(
                        job_id,
                        engine,
                        engine_source,
                        CompileMode::Full,
                        AccelerationUsed::NativeMultipass,
                        started,
                    ));
                };
                ran_aux = true;
            }
        } else if aux_path.is_file() {
            let aux_txt = fs::read_to_string(&aux_path).unwrap_or_default();
            if aux_txt.contains("\\bibdata{") || tools_needed.uses_bibtex {
                if let Some(bibtex_cmd) = build_bibtex_command(&prep) {
                    let Some(_) = self.run_tracked_command(job_id, cancelled, bibtex_cmd)? else {
                        return Ok(cancelled_result(
                            job_id,
                            engine,
                            engine_source,
                            CompileMode::Full,
                            AccelerationUsed::NativeMultipass,
                            started,
                        ));
                    };
                    ran_aux = true;
                }
            }
        }

        let idx_non_empty = idx_path.is_file()
            && fs::metadata(&idx_path).map(|m| m.len() > 0).unwrap_or(false);
        if idx_non_empty || (tools_needed.uses_makeindex && idx_path.is_file()) {
            if let Some(idx_cmd) = build_makeindex_command(&prep) {
                let Some(_) = self.run_tracked_command(job_id, cancelled, idx_cmd)? else {
                    return Ok(cancelled_result(
                        job_id,
                        engine,
                        engine_source,
                        CompileMode::Full,
                        AccelerationUsed::NativeMultipass,
                        started,
                    ));
                };
                ran_aux = true;
            }
        }

        let built_log = prep.out_dir.join(format!("{}.log", prep.stem));
        let mut required_passes: usize = if ran_aux { 2 } else { 0 };
        for _pass in 0..3 {
            let log_text = read_lossy_log(&built_log, &last_out.stdout, &last_out.stderr);
            if required_passes == 0 && !needs_rerun_from_log(&log_text) {
                break;
            }
            if required_passes > 0 {
                required_passes -= 1;
            }
            let Some(next_out) = self.run_tracked_command(
                job_id,
                cancelled,
                build_single_pass_engine_command(engine, &prep),
            )?
            else {
                return Ok(cancelled_result(
                    job_id,
                    engine,
                    engine_source,
                    CompileMode::Full,
                    AccelerationUsed::NativeMultipass,
                    started,
                ));
            };
            last_out = next_out;
            if !last_out.status.success() && !is_valid_pdf_file(&built_pdf_pass1) {
                break;
            }
        }

        finalize_output(
            job_id,
            started,
            engine,
            engine_source,
            CompileMode::Full,
            AccelerationUsed::NativeMultipass,
            None,
            &req.content,
            &prep,
            last_out,
            true,
        )
    }

    /// Mode `Live` sous `pdflatex` : préambule précompilé `mylatexformat` (`.fmt` dans `.wathiqa/cache/`) -> `< 1 s`.
    fn compile_live_pdflatex(
        &self,
        job_id: u64,
        cancelled: &Arc<AtomicBool>,
        started: Instant,
        engine_source: EngineSource,
        req: &CompileRequest,
    ) -> Result<CompileResult, CompilerError> {
        if req.allow_shell_escape {
            return self.compile_live_unicode_engine(
                job_id,
                cancelled,
                started,
                TexEngine::PdfLatex,
                engine_source,
                req,
            );
        }

        let prep = prepare_workspace(
            req.path.as_deref(),
            &req.content,
            false,
            req.ephemeral_theme_tex.as_deref(),
            req.ephemeral_files.as_ref(),
            req.allow_shell_escape,
            req.custom_tex_bin_dir.as_deref(),
        )?;

        if let Some(preamble) = extract_preamble(&req.content) {
            let mut fmt_input = preamble.as_bytes().to_vec();
            if preamble.contains("wathiqa-theme") || preamble.contains("-theme.tex") {
                if let Some(ref eph) = req.ephemeral_theme_tex {
                    fmt_input.extend_from_slice(b"\n%WATHIQA-THEME\n");
                    fmt_input.extend_from_slice(eph.as_bytes());
                } else {
                    let stem = crate::fs::doc_stem_from_tex_path(Path::new(&prep.stem));
                    let new_theme_disk = prep.cwd.join(&stem).join(format!("{stem}-theme.tex"));
                    let legacy_theme_disk = prep.cwd.join("wathiqa-theme.tex");
                    let chosen = if new_theme_disk.is_file() {
                        new_theme_disk
                    } else {
                        legacy_theme_disk
                    };
                    if let Ok(bytes) = fs::read(&chosen) {
                        fmt_input.extend_from_slice(b"\n%WATHIQA-THEME\n");
                        fmt_input.extend_from_slice(&bytes);
                    }
                }
            }
            let fmt_hash = &sha256_bytes(&fmt_input)[..16];
            let fmt_jobname = format!("preamble_{fmt_hash}");
            let fmt_file = prep.cache_dir.join(format!("{fmt_jobname}.fmt"));
            let fmt_base = prep.cache_dir.join(&fmt_jobname);

            let mut fmt_ready = fmt_file.is_file();
            if !fmt_ready {
                let ini_cmd = build_mylatexformat_ini_command(&prep, &fmt_jobname);
                match self.run_tracked_command(job_id, cancelled, ini_cmd)? {
                    None => {
                        return Ok(cancelled_result(
                            job_id,
                            TexEngine::PdfLatex,
                            engine_source,
                            CompileMode::Live,
                            AccelerationUsed::PrecompiledFormat,
                            started,
                        ));
                    }
                    Some(ini_out) => {
                        fmt_ready = ini_out.status.success() && fmt_file.is_file();
                    }
                }
            }

            if fmt_ready {
                let fast_cmd = build_pdflatex_fmt_command(&prep, &fmt_base);
                let Some(out) = self.run_tracked_command(job_id, cancelled, fast_cmd)? else {
                    return Ok(cancelled_result(
                        job_id,
                        TexEngine::PdfLatex,
                        engine_source,
                        CompileMode::Live,
                        AccelerationUsed::PrecompiledFormat,
                        started,
                    ));
                };

                return finalize_output(
                    job_id,
                    started,
                    TexEngine::PdfLatex,
                    engine_source,
                    CompileMode::Live,
                    AccelerationUsed::PrecompiledFormat,
                    None,
                    &req.content,
                    &prep,
                    out,
                    false,
                );
            }
        }

        // Repli transparent si le document n'a pas de préambule standard
        let env_info = texenv::detect_tex_environment(req.custom_tex_bin_dir.as_deref());
        let use_native = req.prefer_native_multipass
            || crate::os_profile::prefer_native_multipass_default()
            || !env_info.can_use_latexmk;
        if !use_native {
            self.compile_full_latexmk(
                job_id,
                cancelled,
                started,
                TexEngine::PdfLatex,
                engine_source,
                req,
            )
        } else {
            self.compile_full_native_multipass(
                job_id,
                cancelled,
                started,
                TexEngine::PdfLatex,
                engine_source,
                req,
            )
        }
    }

    /// Mode `Live` sous `lualatex` / `xelatex` : compilation mono-passe de la section courante (`< 2 s`).
    fn compile_live_unicode_engine(
        &self,
        job_id: u64,
        cancelled: &Arc<AtomicBool>,
        started: Instant,
        engine: TexEngine,
        engine_source: EngineSource,
        req: &CompileRequest,
    ) -> Result<CompileResult, CompilerError> {
        let cursor = req.cursor_line.unwrap_or(1);
        let maybe_slice = slice_active_section_preserving_lines(&req.content, cursor);

        let (effective_content, accel, sec_title, use_live_stem) = match maybe_slice {
            Some(slice) => (
                slice.sliced_source,
                AccelerationUsed::ActiveSection,
                slice.title,
                true,
            ),
            None => (
                req.content.clone(),
                AccelerationUsed::SinglePass,
                None,
                true,
            ),
        };

        let prep = prepare_workspace(
            req.path.as_deref(),
            &effective_content,
            use_live_stem,
            req.ephemeral_theme_tex.as_deref(),
            req.ephemeral_files.as_ref(),
            req.allow_shell_escape,
            req.custom_tex_bin_dir.as_deref(),
        )?;
        let cmd = build_single_pass_engine_command(engine, &prep);

        let Some(out) = self.run_tracked_command(job_id, cancelled, cmd)? else {
            return Ok(cancelled_result(
                job_id,
                engine,
                engine_source,
                CompileMode::Live,
                accel,
                started,
            ));
        };

        finalize_output(
            job_id,
            started,
            engine,
            engine_source,
            CompileMode::Live,
            accel,
            sec_title,
            &req.content,
            &prep,
            out,
            false,
        )
    }
}

#[allow(clippy::too_many_arguments)]
fn finalize_output(
    job_id: u64,
    started: Instant,
    engine: TexEngine,
    engine_source: EngineSource,
    mode: CompileMode,
    acceleration: AccelerationUsed,
    active_section_title: Option<String>,
    original_source: &str,
    prep: &PreparedWorkspace,
    out: Output,
    mirror_to_project: bool,
) -> Result<CompileResult, CompilerError> {
    let duration_ms = started.elapsed().as_millis() as u64;
    let exit_code = out.status.code();

    let built_pdf = prep.out_dir.join(format!("{}.pdf", prep.stem));
    let built_synctex = prep.out_dir.join(format!("{}.synctex.gz", prep.stem));
    let built_log = prep.out_dir.join(format!("{}.log", prep.stem));

    let combined_log = read_lossy_log(&built_log, &out.stdout, &out.stderr);
    let log_excerpt = extract_log_excerpt(&combined_log, 35);
    let mut diagnostics = prep.staged_diagnostics.clone();
    diagnostics.extend(parse_latex_log(&combined_log, original_source));

    let valid_pdf = is_valid_pdf_file(&built_pdf);

    if valid_pdf {
        let final_pdf = if mirror_to_project {
            if let Some(ref project_pdf) = prep.mirror_pdf_to {
                let _ = copy_atomic(&built_pdf, project_pdf);
                if project_pdf.is_file() {
                    project_pdf.clone()
                } else {
                    built_pdf.clone()
                }
            } else {
                built_pdf.clone()
            }
        } else {
            built_pdf.clone()
        };

        let pdf_size_bytes = fs::metadata(&final_pdf).ok().map(|m| m.len());
        let status = if out.status.success() {
            CompileStatus::Success
        } else {
            CompileStatus::Partial
        };
        Ok(CompileResult {
            job_id,
            status,
            engine,
            engine_source,
            mode,
            acceleration,
            active_section_title,
            duration_ms,
            pdf_path: Some(final_pdf.display().to_string()),
            pdf_size_bytes,
            synctex_path: built_synctex
                .is_file()
                .then(|| built_synctex.display().to_string()),
            log_path: built_log.is_file().then(|| built_log.display().to_string()),
            exit_code,
            log_excerpt,
            diagnostics,
        })
    } else {
        Ok(CompileResult {
            job_id,
            status: CompileStatus::Error,
            engine,
            engine_source,
            mode,
            acceleration,
            active_section_title,
            duration_ms,
            pdf_path: None,
            pdf_size_bytes: None,
            synctex_path: None,
            log_path: built_log.is_file().then(|| built_log.display().to_string()),
            exit_code,
            log_excerpt,
            diagnostics,
        })
    }
}

fn is_valid_pdf_file(path: &Path) -> bool {
    use std::io::{Read, Seek, SeekFrom};
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() < 128 {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut header = [0u8; 5];
    if file.read_exact(&mut header).is_err() || &header != b"%PDF-" {
        return false;
    }
    let tail_len = meta.len().min(1024) as usize;
    if file.seek(SeekFrom::End(-(tail_len as i64))).is_err() {
        return false;
    }
    let mut tail = vec![0u8; tail_len];
    if file.read_exact(&mut tail).is_err() {
        return false;
    }
    tail.windows(5).any(|w| w == b"%%EOF")
}

fn is_empty_line_break_only(trimmed: &str) -> bool {
    let Some(after) = trimmed.strip_prefix(r"\\") else {
        return false;
    };
    let rest = after.trim_start();
    let rest = rest.strip_prefix('*').map(str::trim_start).unwrap_or(rest);
    if rest.is_empty() {
        return true;
    }
    if let Some(after_open) = rest.strip_prefix('[') {
        if let Some(close_idx) = after_open.find(']') {
            return after_open[close_idx + 1..].trim().is_empty();
        }
    }
    false
}

fn is_paragraph_reset_command(trimmed: &str) -> bool {
    const PREFIXES: &[&str] = &[
        r"\par",
        r"\chapter",
        r"\section",
        r"\subsection",
        r"\subsubsection",
        r"\paragraph",
        r"\subparagraph",
        r"\part",
        r"\maketitle",
        r"\tableofcontents",
        r"\listoffigures",
        r"\listoftables",
        r"\newpage",
        r"\clearpage",
        r"\cleardoublepage",
        r"\pagebreak",
        r"\begin{",
        r"\end{",
        r"\item",
        r"\vspace",
        r"\bigskip",
        r"\medskip",
        r"\smallskip",
        r"\hrule",
        r"\noindent",
    ];
    PREFIXES.iter().any(|p| {
        if let Some(after) = trimmed.strip_prefix(p) {
            if p.ends_with('{') {
                return true;
            }
            matches!(
                after.chars().next(),
                None | Some(' ' | '\t' | '{' | '[' | '*' | '\\')
            )
        } else {
            false
        }
    })
}

fn extract_env_name(trimmed: &str, prefix: &str) -> Option<String> {
    let after = trimmed.strip_prefix(prefix)?;
    let end = after.find('}')?;
    let name = after[..end].trim();
    if name.is_empty() {
        None
    } else {
        Some(name.to_string())
    }
}

fn is_raw_break_env(name: &str) -> bool {
    matches!(
        name,
        "verbatim"
            | "verbatim*"
            | "lstlisting"
            | "minted"
            | "tikzpicture"
            | "tabular"
            | "tabular*"
            | "tabularx"
            | "longtable"
            | "array"
            | "align"
            | "align*"
            | "gather"
            | "gather*"
            | "multline"
            | "multline*"
            | "flalign"
            | "flalign*"
            | "eqnarray"
            | "eqnarray*"
            | "split"
            | "cases"
            | "dcases"
            | "matrix"
            | "pmatrix"
            | "bmatrix"
            | "Bmatrix"
            | "vmatrix"
            | "Vmatrix"
            | "smallmatrix"
            | "tabbing"
    )
}

/// Nettoie de façon non destructive (uniquement sur la copie temporaire de build)
/// les sauts de ligne `\\` placés sur une ligne vide hors paragraphe/tableau/maths.
/// Préserve strictement le nombre de lignes pour SyncTeX et les numéros d'erreur.
pub fn sanitize_staged_latex_preserving_lines(source: &str) -> (String, Vec<LatexDiagnostic>) {
    let mut out_lines: Vec<String> = Vec::new();
    let mut diags: Vec<LatexDiagnostic> = Vec::new();
    let mut in_document = false;
    let mut in_paragraph = false;
    let mut env_stack: Vec<String> = Vec::new();

    for (idx, raw_line) in source.split('\n').enumerate() {
        let line_no = idx + 1;
        let line_no_cr = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        let clean = strip_tex_comment(line_no_cr);
        let trimmed = clean.trim();

        if !in_document {
            if trimmed.contains(r"\begin{document}") {
                in_document = true;
                in_paragraph = false;
            }
            out_lines.push(line_no_cr.to_string());
            continue;
        }

        if let Some(env_name) = extract_env_name(trimmed, r"\begin{") {
            if is_raw_break_env(&env_name) {
                env_stack.push(env_name);
            }
            in_paragraph = false;
            out_lines.push(line_no_cr.to_string());
            continue;
        }

        if let Some(env_name) = extract_env_name(trimmed, r"\end{") {
            if let Some(pos) = env_stack.iter().rposition(|e| e == &env_name) {
                env_stack.truncate(pos);
            }
            if env_name == "document" {
                in_document = false;
            }
            in_paragraph = false;
            out_lines.push(line_no_cr.to_string());
            continue;
        }

        if !env_stack.is_empty() {
            out_lines.push(line_no_cr.to_string());
            continue;
        }

        if trimmed.is_empty() {
            in_paragraph = false;
            out_lines.push(line_no_cr.to_string());
            continue;
        }

        if !in_paragraph && is_empty_line_break_only(trimmed) {
            out_lines.push(r"\par % [wathiqa-resilient: skipped empty-line \\]".to_string());
            diags.push(LatexDiagnostic {
                code: "WATHIQA_SKIPPED_EMPTY_BREAK".to_string(),
                severity: DiagnosticSeverity::Warning,
                line: Some(line_no),
                raw_message: trimmed.to_string(),
                title_fr: "Saut de ligne `\\\\` vide ignoré automatiquement".to_string(),
                explanation_fr: "Un `\\\\` isolé hors paragraphe a été neutralisé sur l'aperçu PDF pour éviter le blocage. Utilisez une ligne vide ou `\\vspace{1em}`.".to_string(),
                title_en: "Empty-line `\\\\` skipped automatically".to_string(),
                explanation_en: "A standalone `\\\\` outside a paragraph was skipped for live PDF preview so compilation succeeded. Use a blank line or `\\vspace{1em}`.".to_string(),
                title_ar: "تم تجاوز سطر `\\\\` الفارغ تلقائياً".to_string(),
                explanation_ar: "تم تجاهل `\\\\` خارج الفقرة في المعاينة الحية حتى ينجح إنشاء ملف PDF. استخدم سطراً فارغاً أو `\\vspace{1em}`.".to_string(),
                fix: None,
            });
            continue;
        }

        in_paragraph = !is_paragraph_reset_command(trimmed);
        out_lines.push(line_no_cr.to_string());
    }

    (out_lines.join("\n"), diags)
}

struct PreparedWorkspace {
    cwd: PathBuf,
    cache_dir: PathBuf,
    out_dir: PathBuf,
    staged_tex_path: PathBuf,
    stem: String,
    mirror_pdf_to: Option<PathBuf>,
    extra_texinputs_dir: Option<PathBuf>,
    is_protected_corpus: bool,
    allow_shell_escape: bool,
    custom_tex_bin_dir: Option<String>,
    staged_diagnostics: Vec<LatexDiagnostic>,
}

fn sync_ephemeral_theme_in_dir(
    target_dir: &Path,
    doc_stem: Option<&str>,
    ephemeral_theme_tex: Option<&str>,
) -> Result<bool, CompilerError> {
    let legacy_target = target_dir.join("wathiqa-theme.tex");
    let stem_target = doc_stem
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| target_dir.join(s).join(format!("{s}-theme.tex")));

    if let Some(theme_tex) = ephemeral_theme_tex.filter(|s| !s.trim().is_empty()) {
        fs::write(&legacy_target, theme_tex.as_bytes()).map_err(|source| CompilerError::Io {
            path: legacy_target.display().to_string(),
            source,
        })?;
        if let Some(ref st_path) = stem_target {
            if let Some(parent) = st_path.parent() {
                fs::create_dir_all(parent).map_err(|source| CompilerError::Io {
                    path: parent.display().to_string(),
                    source,
                })?;
            }
            fs::write(st_path, theme_tex.as_bytes()).map_err(|source| CompilerError::Io {
                path: st_path.display().to_string(),
                source,
            })?;
        }
        return Ok(true);
    }
    if legacy_target.is_file() {
        let _ = fs::remove_file(&legacy_target);
    }
    if let Some(ref st_path) = stem_target {
        if st_path.is_file() {
            let _ = fs::remove_file(st_path);
        }
    }
    Ok(false)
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

fn clear_staged_pdf_artifacts(out_dir: &Path, stem: &str) {
    for ext in ["pdf", "synctex.gz"] {
        let p = out_dir.join(format!("{stem}.{ext}"));
        if p.is_file() {
            let _ = fs::remove_file(&p);
        }
    }
}

fn sync_ephemeral_files_in_dir(
    target_dir: &Path,
    ephemeral_files: Option<&std::collections::HashMap<String, String>>,
) -> Result<bool, CompilerError> {
    let Some(files) = ephemeral_files else {
        return Ok(false);
    };
    let mut wrote_any = false;
    for (rel_raw, content) in files {
        let rel = rel_raw.trim().replace('\\', "/");
        if rel.is_empty()
            || rel.starts_with('/')
            || rel.contains("..")
            || rel.contains(':')
        {
            continue;
        }
        let dest = target_dir.join(&rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|source| CompilerError::Io {
                path: parent.display().to_string(),
                source,
            })?;
        }
        fs::write(&dest, content.as_bytes()).map_err(|source| CompilerError::Io {
            path: dest.display().to_string(),
            source,
        })?;
        wrote_any = true;
    }
    Ok(wrote_any)
}

fn prepare_workspace(
    source_path: Option<&str>,
    content: &str,
    live_suffix: bool,
    ephemeral_theme_tex: Option<&str>,
    ephemeral_files: Option<&std::collections::HashMap<String, String>>,
    allow_shell_escape: bool,
    custom_tex_bin_dir: Option<&str>,
) -> Result<PreparedWorkspace, CompilerError> {
    let cleaned_opt = source_path.map(str::trim).filter(|p| !p.is_empty());
    let clean_custom_bin = custom_tex_bin_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    if let Some(raw_p) = cleaned_opt {
        let src_path = PathBuf::from(raw_p);
        let canonical = crate::os_profile::canonicalize_clean_or_orig(&src_path);
        let (sanitized_content, staged_diagnostics) = sanitize_staged_latex_preserving_lines(content);
        let orig_stem = canonical
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("document")
            .to_string();
        let base_safe = sanitize_job_stem(&orig_stem);
        let safe_stem = if live_suffix {
            format!("{base_safe}_live")
        } else {
            base_safe
        };
        let parent = canonical
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(std::env::temp_dir);

        if is_protected_corpus_path(&canonical) {
            let hash_short = &sha256_bytes(canonical.to_string_lossy().as_bytes())[..12];
            let cache_dir = std::env::temp_dir()
                .join("wathiqa-live-build")
                .join(format!("corpus-{hash_short}"));
            let out_dir = cache_dir.join("build");
            fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
                path: out_dir.display().to_string(),
                source,
            })?;
            let staged_tex_path = out_dir.join(format!("{safe_stem}.tex"));
            fs::write(&staged_tex_path, sanitized_content.as_bytes()).map_err(|source| CompilerError::Io {
                path: staged_tex_path.display().to_string(),
                source,
            })?;
            clear_staged_pdf_artifacts(&out_dir, &safe_stem);
            let doc_stem = crate::fs::doc_stem_from_tex_path(Path::new(&orig_stem));
            sync_ephemeral_theme_in_dir(&out_dir, Some(&doc_stem), ephemeral_theme_tex)?;
            sync_ephemeral_files_in_dir(&out_dir, ephemeral_files)?;
            return Ok(PreparedWorkspace {
                cwd: out_dir.clone(),
                cache_dir,
                out_dir,
                staged_tex_path,
                stem: safe_stem,
                mirror_pdf_to: None,
                extra_texinputs_dir: None,
                is_protected_corpus: true,
                allow_shell_escape: false,
                custom_tex_bin_dir: clean_custom_bin,
                staged_diagnostics,
            });
        }

        // Projet utilisateur standard : formats `.fmt` dans `.wathiqa/cache/`, artefacts dans `.wathiqa/cache/build/`
        let cache_dir = parent.join(".wathiqa").join("cache");
        let out_dir = cache_dir.join("build");
        fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
            path: out_dir.display().to_string(),
            source,
        })?;
        let staged_tex_path = out_dir.join(format!("{safe_stem}.tex"));
        fs::write(&staged_tex_path, sanitized_content.as_bytes()).map_err(|source| CompilerError::Io {
            path: staged_tex_path.display().to_string(),
            source,
        })?;
        clear_staged_pdf_artifacts(&out_dir, &safe_stem);
        let doc_stem = crate::fs::doc_stem_from_tex_path(Path::new(&orig_stem));
        let new_theme_on_disk = parent.join(&doc_stem).join(format!("{doc_stem}-theme.tex"));
        let legacy_theme_on_disk = parent.join("wathiqa-theme.tex");
        let has_disk_theme = new_theme_on_disk.is_file() || legacy_theme_on_disk.is_file();
        let mut wrote_eph_theme = !has_disk_theme
            && sync_ephemeral_theme_in_dir(&out_dir, Some(&doc_stem), ephemeral_theme_tex)?;
        if !wrote_eph_theme {
            sync_ephemeral_theme_in_dir(&out_dir, Some(&doc_stem), None)?;
            let needs_stem_fallback = content.contains(&format!("{doc_stem}/{doc_stem}-theme.tex"))
                && !new_theme_on_disk.is_file()
                && legacy_theme_on_disk.is_file();
            if needs_stem_fallback {
                let st_dir = out_dir.join(&doc_stem);
                fs::create_dir_all(&st_dir).map_err(|source| CompilerError::Io {
                    path: st_dir.display().to_string(),
                    source,
                })?;
                let st_file = st_dir.join(format!("{doc_stem}-theme.tex"));
                fs::copy(&legacy_theme_on_disk, &st_file).map_err(|source| CompilerError::Io {
                    path: st_file.display().to_string(),
                    source,
                })?;
                wrote_eph_theme = true;
            }
        }
        let wrote_eph_files = sync_ephemeral_files_in_dir(&out_dir, ephemeral_files)?;
        let extra_texinputs_dir = if wrote_eph_theme || wrote_eph_files {
            Some(out_dir.clone())
        } else {
            None
        };
        let mirror_pdf_to = Some(parent.join(format!("{orig_stem}.pdf")));
        return Ok(PreparedWorkspace {
            cwd: parent,
            cache_dir,
            out_dir,
            staged_tex_path,
            stem: safe_stem,
            mirror_pdf_to,
            extra_texinputs_dir,
            is_protected_corpus: false,
            allow_shell_escape,
            custom_tex_bin_dir: clean_custom_bin,
            staged_diagnostics,
        });
    }

    let cache_dir = std::env::temp_dir()
        .join("wathiqa-live-build")
        .join("unsaved");
    let out_dir = cache_dir.join("build");
    fs::create_dir_all(&out_dir).map_err(|source| CompilerError::Io {
        path: out_dir.display().to_string(),
        source,
    })?;
    let stem = if live_suffix {
        "sans-titre_live".to_string()
    } else {
        "sans-titre".to_string()
    };
    let mut preamble_sig_input = extract_preamble(content).unwrap_or("").as_bytes().to_vec();
    if let Some(eph) = ephemeral_theme_tex.filter(|s| !s.trim().is_empty()) {
        preamble_sig_input.extend_from_slice(b"\n%WATHIQA-THEME\n");
        preamble_sig_input.extend_from_slice(eph.as_bytes());
    }
    let preamble_hash = sha256_bytes(&preamble_sig_input);
    let preamble_sig_path = out_dir.join(format!("{stem}.preamble.sha"));
    let prev_hash = fs::read_to_string(&preamble_sig_path).ok();
    if prev_hash.as_deref().map(str::trim) != Some(preamble_hash.as_str()) {
        const STALE_EXTS: &[&str] = &[
            "aux",
            "toc",
            "lof",
            "lot",
            "out",
            "nav",
            "snm",
            "vrb",
            "fls",
            "fdb_latexmk",
            "bbl",
            "bcf",
            "run.xml",
            "idx",
            "ind",
        ];
        for ext in STALE_EXTS {
            let p = out_dir.join(format!("{stem}.{ext}"));
            if p.is_file() {
                let _ = fs::remove_file(&p);
            }
        }
        let _ = fs::write(&preamble_sig_path, preamble_hash.as_bytes());
    }
    let (sanitized_content, staged_diagnostics) = sanitize_staged_latex_preserving_lines(content);
    let staged_tex_path = out_dir.join(format!("{stem}.tex"));
    fs::write(&staged_tex_path, sanitized_content.as_bytes()).map_err(|source| CompilerError::Io {
        path: staged_tex_path.display().to_string(),
        source,
    })?;
    clear_staged_pdf_artifacts(&out_dir, &stem);
    sync_ephemeral_theme_in_dir(&out_dir, None, ephemeral_theme_tex)?;
    sync_ephemeral_files_in_dir(&out_dir, ephemeral_files)?;
    Ok(PreparedWorkspace {
        cwd: out_dir.clone(),
        cache_dir,
        out_dir,
        staged_tex_path,
        stem,
        mirror_pdf_to: None,
        extra_texinputs_dir: None,
        is_protected_corpus: false,
        allow_shell_escape,
        custom_tex_bin_dir: clean_custom_bin,
        staged_diagnostics,
    })
}

fn prepend_kpathsea_env(cmd: &mut Command, var_name: &str, dirs: &[&Path]) {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut value = format!(".{sep}");
    for dir in dirs {
        value.push_str(&format!(
            "{}{sep}",
            crate::os_profile::format_path_for_tex_cli(dir)
        ));
    }
    if let Ok(existing) = std::env::var(var_name) {
        if !existing.is_empty() {
            value.push_str(&existing);
            if !existing.ends_with(sep) {
                value.push_str(sep);
            }
        }
    }
    cmd.env(var_name, value);
}

fn configure_tex_environment(cmd: &mut Command, prep: &PreparedWorkspace) {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if let Some(ref extra_dir) = prep.extra_texinputs_dir {
        prepend_kpathsea_env(cmd, "TEXINPUTS", &[prep.cwd.as_path(), extra_dir.as_path()]);
    }
    prepend_kpathsea_env(cmd, "BIBINPUTS", &[prep.cwd.as_path(), prep.out_dir.as_path()]);
    prepend_kpathsea_env(cmd, "BSTINPUTS", &[prep.cwd.as_path(), prep.out_dir.as_path()]);

    let aug_path = texenv::build_augmented_path(prep.custom_tex_bin_dir.as_deref());
    if !aug_path.is_empty() {
        cmd.env("PATH", aug_path);
    }

    let engine_path = texenv::resolve_tool("pdflatex", prep.custom_tex_bin_dir.as_deref())
        .or_else(|| texenv::resolve_tool("lualatex", prep.custom_tex_bin_dir.as_deref()));

    if let Some(bundled) = crate::tinytex::discover_bundled_tinytex() {
        let using_tinytex = engine_path
            .as_deref()
            .and_then(|p| p.to_str())
            .map(|s| crate::tinytex::is_path_inside_tinytex(s, &bundled))
            .unwrap_or(false);
        if using_tinytex {
            for (k, v) in crate::tinytex::build_tinytex_env_overrides(&bundled, &std::env::temp_dir()) {
                cmd.env(k, v);
            }
        }
    }

    let is_miktex = engine_path
        .as_deref()
        .map(|p| p.to_string_lossy().to_ascii_lowercase().contains("miktex"))
        .unwrap_or(false);
    crate::os_profile::configure_os_tex_env(cmd, is_miktex);
}

fn resolved_tool_or_bare(name: &str, prep: &PreparedWorkspace) -> PathBuf {
    texenv::resolve_tool(name, prep.custom_tex_bin_dir.as_deref())
        .unwrap_or_else(|| PathBuf::from(name))
}

fn build_latexmk_command(engine: TexEngine, prep: &PreparedWorkspace) -> Command {
    let mut cmd = texenv::new_hidden_command(resolved_tool_or_bare("latexmk", prep));
    cmd.current_dir(&prep.cwd)
        .arg(engine.latexmk_flag())
        .arg("-synctex=1")
        .arg("-interaction=nonstopmode")
        .arg("-file-line-error");
    if prep.allow_shell_escape && !prep.is_protected_corpus {
        cmd.arg("-shell-escape");
    }
    cmd.arg(format!(
        "-outdir={}",
        crate::os_profile::format_path_for_tex_cli(&prep.out_dir)
    ))
    .arg(crate::os_profile::format_path_for_tex_cli(&prep.staged_tex_path));
    configure_tex_environment(&mut cmd, prep);
    cmd
}

fn build_mylatexformat_ini_command(prep: &PreparedWorkspace, fmt_jobname: &str) -> Command {
    let mut cmd = texenv::new_hidden_command(resolved_tool_or_bare("pdftex", prep));
    cmd.current_dir(&prep.cwd)
        .arg("-ini")
        .arg("-interaction=nonstopmode")
        .arg("-halt-on-error")
        .arg(format!(
            "-output-directory={}",
            crate::os_profile::format_path_for_tex_cli(&prep.cache_dir)
        ))
        .arg(format!("-jobname={fmt_jobname}"))
        .arg("&pdflatex")
        .arg("mylatexformat.ltx")
        .arg(crate::os_profile::format_path_for_tex_cli(&prep.staged_tex_path));
    configure_tex_environment(&mut cmd, prep);
    cmd
}

fn build_pdflatex_fmt_command(prep: &PreparedWorkspace, fmt_base: &Path) -> Command {
    let mut cmd = texenv::new_hidden_command(resolved_tool_or_bare("pdflatex", prep));
    cmd.current_dir(&prep.cwd)
        .arg(format!(
            "-fmt={}",
            crate::os_profile::format_path_for_tex_cli(fmt_base)
        ))
        .arg("-synctex=1")
        .arg("-interaction=nonstopmode")
        .arg("-file-line-error")
        .arg(format!(
            "-output-directory={}",
            crate::os_profile::format_path_for_tex_cli(&prep.out_dir)
        ))
        .arg(crate::os_profile::format_path_for_tex_cli(&prep.staged_tex_path));
    configure_tex_environment(&mut cmd, prep);
    cmd
}

fn build_single_pass_engine_command(engine: TexEngine, prep: &PreparedWorkspace) -> Command {
    let mut cmd = texenv::new_hidden_command(resolved_tool_or_bare(engine.binary_name(), prep));
    cmd.current_dir(&prep.cwd)
        .arg("-synctex=1")
        .arg("-interaction=nonstopmode")
        .arg("-file-line-error");
    if prep.allow_shell_escape && !prep.is_protected_corpus {
        cmd.arg("-shell-escape");
    }
    cmd.arg(format!(
        "-output-directory={}",
        crate::os_profile::format_path_for_tex_cli(&prep.out_dir)
    ))
    .arg(crate::os_profile::format_path_for_tex_cli(&prep.staged_tex_path));
    configure_tex_environment(&mut cmd, prep);
    cmd
}

fn build_biber_command(prep: &PreparedWorkspace) -> Option<Command> {
    let bin = texenv::resolve_tool("biber", prep.custom_tex_bin_dir.as_deref())?;
    let mut cmd = texenv::new_hidden_command(bin);
    cmd.current_dir(&prep.cwd)
        .arg("--input-directory")
        .arg(crate::os_profile::format_path_for_tex_cli(&prep.out_dir))
        .arg("--output-directory")
        .arg(crate::os_profile::format_path_for_tex_cli(&prep.out_dir))
        .arg(&prep.stem);
    configure_tex_environment(&mut cmd, prep);
    Some(cmd)
}

fn build_bibtex_command(prep: &PreparedWorkspace) -> Option<Command> {
    let bin = texenv::resolve_tool("bibtex", prep.custom_tex_bin_dir.as_deref())?;
    let mut cmd = texenv::new_hidden_command(bin);
    cmd.current_dir(&prep.out_dir).arg(&prep.stem);
    configure_tex_environment(&mut cmd, prep);
    Some(cmd)
}

fn build_makeindex_command(prep: &PreparedWorkspace) -> Option<Command> {
    let bin = texenv::resolve_tool("makeindex", prep.custom_tex_bin_dir.as_deref())?;
    let mut cmd = texenv::new_hidden_command(bin);
    cmd.current_dir(&prep.out_dir)
        .arg(format!("{}.idx", prep.stem));
    configure_tex_environment(&mut cmd, prep);
    Some(cmd)
}

fn needs_rerun_from_log(log: &str) -> bool {
    [
        "Rerun to get cross-references right",
        "Rerun to get citations correct",
        "Label(s) may have changed",
        "Please (re)run Biber",
        "Please rerun LaTeX",
        "Rerun LaTeX",
        "Table widths have changed",
        "There were undefined references",
        "There were undefined citations",
    ]
    .iter()
    .any(|marker| log.contains(marker))
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct AuxToolsNeeded {
    pub uses_biber: bool,
    pub uses_bibtex: bool,
    pub uses_makeindex: bool,
}

fn strip_tex_comment(line: &str) -> &str {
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

fn line_loads_package(clean_line: &str, pkg_name: &str) -> bool {
    let mut rest = clean_line;
    while let Some(idx) = rest.find("\\usepackage") {
        let after = &rest[idx + "\\usepackage".len()..];
        let trimmed = after.trim_start();
        let after_opts = if trimmed.starts_with('[') {
            if let Some(close) = trimmed.find(']') {
                trimmed[close + 1..].trim_start()
            } else {
                break;
            }
        } else {
            trimmed
        };
        if let Some(brace_content) = after_opts.strip_prefix('{') {
            if let Some(end_brace) = brace_content.find('}') {
                let list = &brace_content[..end_brace];
                if list.split(',').any(|p| p.trim() == pkg_name) {
                    return true;
                }
            }
        }
        rest = after;
    }
    false
}

/// Détecte statiquement les outils auxiliaires (Biber, BibTeX, MakeIndex) requis par le document.
pub fn detect_aux_tools_needed(source: &str) -> AuxToolsNeeded {
    let mut needed = AuxToolsNeeded::default();
    for raw_line in source.lines() {
        let clean = strip_tex_comment(raw_line);
        if clean.contains("\\addbibresource{")
            || clean.contains("\\addbibresource ")
            || clean.contains("\\printbibliography")
            || line_loads_package(clean, "biblatex")
        {
            needed.uses_biber = true;
        }
        if clean.contains("\\bibliography{") || clean.contains("\\bibliography ") {
            needed.uses_bibtex = true;
        }
        if clean.contains("\\makeindex")
            || line_loads_package(clean, "makeidx")
            || line_loads_package(clean, "imakeidx")
        {
            needed.uses_makeindex = true;
        }
    }
    needed
}

pub const AUX_CLEAN_WHITELIST: &[&str] = &[
    ".aux",
    ".log",
    ".out",
    ".toc",
    ".lof",
    ".lot",
    ".fls",
    ".fdb_latexmk",
    ".synctex.gz",
    ".bbl",
    ".blg",
    ".bcf",
    ".run.xml",
    ".idx",
    ".ilg",
    ".ind",
    ".nav",
    ".snm",
    ".vrb",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanAuxItem {
    pub path: String,
    pub display_name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanAuxResult {
    pub dry_run: bool,
    pub files: Vec<CleanAuxItem>,
    pub total_bytes: u64,
    pub deleted_count: usize,
}

fn is_in_protected_corpus_tree(dir: &Path) -> bool {
    for ancestor in dir.ancestors() {
        let is_corpus = ancestor
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n == "corpus")
            .unwrap_or(false);
        if is_corpus && ancestor.join("manifest.json").is_file() {
            return true;
        }
    }
    false
}

fn matched_aux_whitelist_ext(file_name_lower: &str) -> Option<&'static str> {
    AUX_CLEAN_WHITELIST
        .iter()
        .copied()
        .find(|ext| file_name_lower.ends_with(ext))
}

fn collect_cleanable_in_dir(
    root_dir: &Path,
    scan_dir: &Path,
    prefix_label: &str,
    allowed_stems: Option<&[String]>,
    out: &mut Vec<CleanAuxItem>,
) {
    let Ok(entries) = fs::read_dir(scan_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let entry_path = entry.path();
        let Ok(sym_meta) = fs::symlink_metadata(&entry_path) else {
            continue;
        };
        if !sym_meta.file_type().is_file() {
            continue;
        }
        let Ok(canon_entry) = crate::os_profile::canonicalize_clean(&entry_path) else {
            continue;
        };
        if !canon_entry.starts_with(root_dir) {
            continue;
        }
        let Some(file_name) = entry_path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let lower = file_name.to_ascii_lowercase();
        let Some(ext) = matched_aux_whitelist_ext(&lower) else {
            continue;
        };
        if let Some(stems) = allowed_stems {
            let matches_stem = stems.iter().any(|st| {
                lower == format!("{st}{ext}") || lower == format!("{st}_live{ext}")
            });
            if !matches_stem {
                continue;
            }
        }
        let display_name = if prefix_label.is_empty() {
            file_name.to_string()
        } else {
            format!("{prefix_label}/{file_name}")
        };
        out.push(CleanAuxItem {
            path: canon_entry.display().to_string(),
            display_name,
            size_bytes: sym_meta.len(),
        });
    }
}

/// Nettoie (ou prévisualise en `dry_run`) les fichiers auxiliaires LaTeX selon la liste blanche
/// stricte, sans jamais toucher aux `.tex`/`.bib`/`.pdf`, aux symlinks, ni à `corpus/`.
pub fn clean_aux_files(
    project_dir: &Path,
    master_stem: Option<&str>,
    dry_run: bool,
) -> Result<CleanAuxResult, CompilerError> {
    if project_dir.as_os_str().is_empty() || !project_dir.is_dir() {
        return Err(CompilerError::ForbiddenCleanTarget(
            project_dir.display().to_string(),
        ));
    }
    let canonical = crate::os_profile::canonicalize_clean(project_dir).map_err(|source| CompilerError::Io {
        path: project_dir.display().to_string(),
        source,
    })?;
    if canonical.parent().is_none() || is_in_protected_corpus_tree(&canonical) {
        return Err(CompilerError::ForbiddenCleanTarget(
            canonical.display().to_string(),
        ));
    }

    let allowed_stems: Option<Vec<String>> = master_stem
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|raw| {
            let lower = raw.to_ascii_lowercase();
            let sanitized = sanitize_job_stem(raw).to_ascii_lowercase();
            if lower == sanitized {
                vec![lower]
            } else {
                vec![lower, sanitized]
            }
        });

    let mut files = Vec::new();
    collect_cleanable_in_dir(&canonical, &canonical, "", allowed_stems.as_deref(), &mut files);

    let build_dir = canonical.join(".wathiqa").join("cache").join("build");
    if build_dir.is_dir() {
        collect_cleanable_in_dir(
            &canonical,
            &build_dir,
            ".wathiqa/cache/build",
            allowed_stems.as_deref(),
            &mut files,
        );
    }

    files.sort_by(|a, b| a.display_name.cmp(&b.display_name));
    let total_bytes: u64 = files.iter().map(|f| f.size_bytes).sum();
    let mut deleted_count = 0usize;

    if !dry_run {
        for item in &files {
            if fs::remove_file(&item.path).is_ok() {
                deleted_count += 1;
            }
        }
    }

    Ok(CleanAuxResult {
        dry_run,
        files,
        total_bytes,
        deleted_count,
    })
}

const MAX_LOG_READ_BYTES: usize = 2 * 1024 * 1024;

/// Lit un fichier `.log` de compilation (plafonné aux 2 derniers Mio).
pub fn read_compile_log_file(log_path: &Path) -> Result<String, CompilerError> {
    if log_path.as_os_str().is_empty() || !log_path.is_file() {
        return Err(CompilerError::InvalidLogPath(
            log_path.display().to_string(),
        ));
    }
    let ext_ok = log_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("log"))
        .unwrap_or(false);
    if !ext_ok {
        return Err(CompilerError::InvalidLogPath(
            log_path.display().to_string(),
        ));
    }
    let bytes = fs::read(log_path).map_err(|source| CompilerError::Io {
        path: log_path.display().to_string(),
        source,
    })?;
    if bytes.len() > MAX_LOG_READ_BYTES {
        let start = bytes.len() - MAX_LOG_READ_BYTES;
        let tail = String::from_utf8_lossy(&bytes[start..]);
        return Ok(format!("[Log tronqué aux 2 derniers Mio]\n{tail}"));
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn kill_process_tree(pid: u32) {
    #[cfg(unix)]
    {
        if pid > 0 {
            unsafe {
                let _ = libc::kill(-(pid as libc::pid_t), libc::SIGKILL);
                let _ = libc::kill(pid as libc::pid_t, libc::SIGKILL);
            }
        }
    }
    #[cfg(windows)]
    {
        let _ = crate::texenv::new_hidden_command("taskkill")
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
        if fs::rename(&tmp, dst).is_err() {
            let _ = fs::remove_file(&tmp);
            if fs::copy(src, dst).is_err() {
                std::thread::sleep(std::time::Duration::from_millis(40));
                fs::copy(src, dst)?;
            }
        }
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
    if let Some(err_idx) = lines
        .iter()
        .position(|l| l.starts_with('!') || contains_file_line_err(l))
    {
        let start = err_idx.saturating_sub(2);
        let end = (err_idx + 14).min(lines.len());
        return lines[start..end].join("\n");
    }
    let start = lines.len().saturating_sub(max_lines);
    lines[start..].join("\n")
}

fn contains_file_line_err(line: &str) -> bool {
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
    mode: CompileMode,
    acceleration: AccelerationUsed,
    started: Instant,
) -> CompileResult {
    CompileResult {
        job_id,
        status: CompileStatus::Cancelled,
        engine,
        engine_source,
        mode,
        acceleration,
        active_section_title: None,
        duration_ms: started.elapsed().as_millis() as u64,
        pdf_path: None,
        pdf_size_bytes: None,
        synctex_path: None,
        log_path: None,
        exit_code: None,
        log_excerpt: "Compilation annulée.".to_string(),
        diagnostics: Vec::new(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TikzStandaloneResult {
    pub success: bool,
    pub duration_ms: u64,
    pub pdf_path: Option<String>,
    pub log_text: String,
    pub error_summary: Option<String>,
}

/// Compilation isolée ultra-rapide (< 1 s) d'un schéma TikZ `standalone` pour
/// vérification PDF et calibrage Anti-Overfull (`T3.3`).
pub fn compile_tikz_standalone(standalone_tex: &str) -> Result<TikzStandaloneResult, CompilerError> {
    let start = Instant::now();
    let work_dir = std::env::temp_dir().join("wathiqa-tikz-standalone");
    fs::create_dir_all(&work_dir).map_err(|source| CompilerError::Io {
        path: work_dir.display().to_string(),
        source,
    })?;

    let tex_path = work_dir.join("probe.tex");
    let pdf_path = work_dir.join("probe.pdf");
    let log_path = work_dir.join("probe.log");

    let _ = fs::remove_file(&pdf_path);
    fs::write(&tex_path, standalone_tex.as_bytes()).map_err(|source| CompilerError::Io {
        path: tex_path.display().to_string(),
        source,
    })?;

    let pdflatex_bin = texenv::resolve_tool("pdflatex", None)
        .unwrap_or_else(|| PathBuf::from("pdflatex"));
    let mut cmd = texenv::new_hidden_command(pdflatex_bin);
    cmd.current_dir(&work_dir)
        .args([
            "-interaction=nonstopmode",
            "-halt-on-error",
            "-no-shell-escape",
            "probe.tex",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let output: Output = cmd
        .output()
        .map_err(|e| CompilerError::SpawnFailed(format!("pdflatex standalone: {e}")))?;

    let duration_ms = start.elapsed().as_millis() as u64;
    let log_text = fs::read_to_string(&log_path)
        .unwrap_or_else(|_| String::from_utf8_lossy(&output.stdout).into_owned());

    let success = output.status.success() && pdf_path.is_file();
    let error_summary = if success {
        None
    } else {
        log_text
            .lines()
            .find(|l| l.starts_with("! "))
            .map(|l| l.trim().to_string())
            .or_else(|| Some("Échec de compilation standalone pdflatex.".to_string()))
    };

    Ok(TikzStandaloneResult {
        success,
        duration_ms,
        pdf_path: if success {
            Some(pdf_path.display().to_string())
        } else {
            None
        },
        log_text,
        error_summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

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

        let fontspec_unconditional =
            "\\documentclass{report}\n\\usepackage{fontspec}\n\\begin{document}\nHi\\end{document}";
        assert_eq!(
            detect_tex_engine(fontspec_unconditional),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        let conditional = "\\documentclass{report}\n\\ifXeTeX\n  \\usepackage{fontspec}\n\\else\n  \\usepackage[utf8]{inputenc}\n\\fi\n\\begin{document}\nHi\\end{document}";
        assert_eq!(
            detect_tex_engine(conditional),
            (TexEngine::PdfLatex, EngineSource::Default)
        );

        // Texte arabe dans le corps -> LuaLaTeX automatique
        let with_arabic = "\\documentclass{article}\n\\begin{document}\nBonjour مرحبا\n\\end{document}";
        assert_eq!(
            detect_tex_engine(with_arabic),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        // Uniquement en commentaire % -> reste pdfLaTeX
        let arabic_only_comment = "\\documentclass{article}\n% مرحبا تعليق\n\\begin{document}\nHello\\end{document}";
        assert_eq!(
            detect_tex_engine(arabic_only_comment),
            (TexEngine::PdfLatex, EngineSource::Default)
        );

        // Directive explicite % !TEX garde la priorité sur l'auto-détection arabe
        let explicit_pdf = "% !TEX program = pdflatex\n\\documentclass{article}\n\\begin{document}\nمرحبا\\end{document}";
        assert_eq!(
            detect_tex_engine(explicit_pdf),
            (TexEngine::PdfLatex, EngineSource::MagicComment)
        );

        // Police locale {\fontspec{...}} dans le corps ou unicode-math -> LuaLaTeX
        let inline_fontspec = "\\documentclass{article}\n\\begin{document}\n{\\fontspec{TeX Gyre Pagella} Texte}\\end{document}";
        assert_eq!(
            detect_tex_engine(inline_fontspec),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        let unicode_math = "\\documentclass{article}\n\\usepackage{unicode-math}\n\\begin{document}\n$x$\\end{document}";
        assert_eq!(
            detect_tex_engine(unicode_math),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );
    }

    #[test]
    fn slices_active_section_preserving_exact_line_numbers_and_env_balance() {
        let corpus_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus");
        let raw15 = fs::read_to_string(corpus_dir.join("15-long-lualatex-10-pages.tex")).unwrap();
        let orig_lines: Vec<&str> = raw15.lines().collect();

        // Trouver la ligne de `\section{Compilation par section active}`
        let sec3_idx = orig_lines
            .iter()
            .position(|l| l.contains("\\section{Compilation par section active}"))
            .unwrap();
        let slice = slice_active_section_preserving_lines(&raw15, sec3_idx + 2).unwrap();
        let sliced_lines: Vec<&str> = slice.sliced_source.lines().collect();

        // Même nombre total de lignes, et la ligne `sec3_idx` reste exactement au même numéro !
        assert_eq!(sliced_lines.len(), orig_lines.len());
        assert_eq!(sliced_lines[sec3_idx], orig_lines[sec3_idx]);
        assert_eq!(
            slice.title.as_deref(),
            Some("Compilation par section active")
        );

        // Les sections précédentes sont masquées par `%`
        let sec1_idx = orig_lines
            .iter()
            .position(|l| l.contains("\\section{Contexte typographique OpenType}"))
            .unwrap();
        assert_eq!(sliced_lines[sec1_idx], "%");
    }

    #[test]
    fn two_speed_benchmark_pdflatex_under_1s_and_lualatex_under_2s_on_10_pages() {
        let corpus_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus");
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let proj_dir = std::env::temp_dir().join(format!("wathiqa-t15-bench-{nanos}"));
        fs::create_dir_all(&proj_dir).unwrap();

        let manager = CompilerManager::new();

        // 1. Test `pdflatex` 10 pages : création du `.fmt` dans `.wathiqa/cache/`, puis recompilation < 1000 ms
        let doc14_src =
            fs::read_to_string(corpus_dir.join("14-long-document-10-pages.tex")).unwrap();
        let user_doc14 = proj_dir.join("rapport10p.tex");
        fs::write(&user_doc14, &doc14_src).unwrap();

        // Premier passage Live : génère le `.fmt` dans `.wathiqa/cache/`
        let warm = manager
            .compile(CompileRequest {
                path: Some(user_doc14.display().to_string()),
                content: doc14_src.clone(),
                engine_choice: EngineChoice::Auto,
                mode: CompileMode::Live,
                cursor_line: Some(30),
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(warm.status, CompileStatus::Success);
        assert_eq!(warm.acceleration, AccelerationUsed::PrecompiledFormat);

        // Vérifie que `.wathiqa/cache/preamble_*.fmt` existe bien dans le dossier projet
        let has_fmt = fs::read_dir(proj_dir.join(".wathiqa/cache"))
            .unwrap()
            .flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".fmt"));
        assert!(has_fmt, "le fichier .fmt doit être stocké dans .wathiqa/cache/");

        // Deuxième passage Live (simulation d'une frappe clavier) : DOIT être < 1000 ms !
        let edited14 = doc14_src.replace(
            "Introduction et objectifs de performance",
            "Introduction modifiée en direct",
        );
        let fast_pdf = manager
            .compile(CompileRequest {
                path: Some(user_doc14.display().to_string()),
                content: edited14,
                engine_choice: EngineChoice::Auto,
                mode: CompileMode::Live,
                cursor_line: Some(30),
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(fast_pdf.status, CompileStatus::Success);
        assert_eq!(fast_pdf.acceleration, AccelerationUsed::PrecompiledFormat);
        assert!(
            fast_pdf.duration_ms < 1000,
            "pdflatex Live doit prendre < 1000 ms, mesuré : {} ms",
            fast_pdf.duration_ms
        );

        // 2. Test `lualatex` 10 pages : compilation de la section courante < 2000 ms
        let doc15_src =
            fs::read_to_string(corpus_dir.join("15-long-lualatex-10-pages.tex")).unwrap();
        let user_doc15 = proj_dir.join("lualatex10p.tex");
        fs::write(&user_doc15, &doc15_src).unwrap();

        // Premier appel de préchauffage du cache de polices `luaotfload` (cas démarrage à froid)
        let _ = manager
            .compile(CompileRequest {
                path: Some(user_doc15.display().to_string()),
                content: doc15_src.clone(),
                engine_choice: EngineChoice::Auto,
                mode: CompileMode::Live,
                cursor_line: Some(38),
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();

        let fast_lua = manager
            .compile(CompileRequest {
                path: Some(user_doc15.display().to_string()),
                content: doc15_src,
                engine_choice: EngineChoice::Auto,
                mode: CompileMode::Live,
                cursor_line: Some(38),
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(
            fast_lua.status,
            CompileStatus::Success,
            "échec Live LuaLaTeX: {}",
            fast_lua.log_excerpt
        );
        assert_eq!(fast_lua.acceleration, AccelerationUsed::ActiveSection);
        assert!(
            fast_lua.duration_ms < 2000,
            "lualatex section courante doit prendre < 2000 ms, mesuré : {} ms",
            fast_lua.duration_ms
        );

        let _ = fs::remove_dir_all(&proj_dir);
    }

    #[test]
    fn kills_previous_running_job_when_new_compilation_starts() {
        let manager = Arc::new(CompilerManager::new());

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
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap()
        });

        thread::sleep(Duration::from_millis(250));

        let fast_tex =
            "\\documentclass{article}\n\\begin{document}\nRapide 2026\\end{document}\n".to_string();
        let res2 = manager
            .compile(CompileRequest {
                path: None,
                content: fast_tex,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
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
                            mode: CompileMode::Full,
                            cursor_line: None,
                            ephemeral_theme_tex: None,
                            ..Default::default()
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

        let xe_sample = corpus_dir.join("01-rapport-bilingue-fr-ar.tex");
        let xe_content = fs::read_to_string(&xe_sample).unwrap();
        let xe_res = CompilerManager::new()
            .compile(CompileRequest {
                path: Some(xe_sample.display().to_string()),
                content: xe_content,
                engine_choice: EngineChoice::XeLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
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

    #[test]
    fn detect_tex_engine_selects_lualatex_when_wathiqa_theme_is_included() {
        let with_theme =
            "\\documentclass{article}\n\\input{wathiqa-theme.tex}\n\\begin{document}\nTest\n\\end{document}\n";
        assert_eq!(
            detect_tex_engine(with_theme),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        let with_dot_slash =
            "\\documentclass{article}\n\\input{./wathiqa-theme.tex}\n\\begin{document}\nTest\n\\end{document}\n";
        assert_eq!(
            detect_tex_engine(with_dot_slash),
            (TexEngine::LuaLatex, EngineSource::AutoFontspec)
        );

        let explicit_magic =
            "% !TEX program = pdflatex\n\\documentclass{article}\n\\input{wathiqa-theme.tex}\n\\begin{document}\nTest\n\\end{document}\n";
        assert_eq!(
            detect_tex_engine(explicit_magic),
            (TexEngine::PdfLatex, EngineSource::MagicComment)
        );

        let commented_theme =
            "\\documentclass{article}\n% \\input{wathiqa-theme.tex}\n\\begin{document}\nTest\n\\end{document}\n";
        assert_eq!(
            detect_tex_engine(commented_theme),
            (TexEngine::PdfLatex, EngineSource::Default)
        );
    }

    #[test]
    fn compile_unsaved_draft_with_ephemeral_theme_tex_succeeds() {
        let draft_tex = [
            "\\documentclass[12pt,a4paper]{article}",
            "\\input{wathiqa-theme.tex}",
            "\\begin{document}",
            "\\section{Test brouillon}",
            "Brouillon stylé sans enregistrement.",
            "\\end{document}",
            "",
        ]
        .join("\n");

        let eph_theme = [
            "\\usepackage{fontspec}",
            "\\setmainfont{FreeSerif}",
            "\\usepackage[a4paper, margin=2.5cm]{geometry}",
            "\\usepackage{xcolor}",
            "\\definecolor{WathiqaPrimary}{HTML}{003A70}",
            "\\AtBeginDocument{\\color{WathiqaPrimary}}",
            "",
        ]
        .join("\n");

        let res = CompilerManager::new()
            .compile(CompileRequest {
                path: None,
                content: draft_tex,
                engine_choice: EngineChoice::Auto,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: Some(eph_theme),
                ..Default::default()
            })
            .unwrap();

        assert_eq!(
            res.status,
            CompileStatus::Success,
            "échec brouillon + thème éphémère: {}",
            res.log_excerpt
        );
        assert_eq!(res.engine, TexEngine::LuaLatex);
        assert!(res.pdf_size_bytes.unwrap_or(0) > 1024);
    }

    #[test]
    fn compile_corpus_with_ephemeral_theme_never_writes_into_corpus() {
        let corpus_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus");
        let corpus_file = corpus_dir.join("02-article-scientifique-maths.tex");
        let content = fs::read_to_string(&corpus_file).unwrap();
        let eph_theme = "% ephemeral corpus test\n\\usepackage{xcolor}\n";

        let prep = prepare_workspace(
            Some(&corpus_file.display().to_string()),
            &content,
            false,
            Some(eph_theme),
            None,
            false,
            None,
        )
        .unwrap();

        let staged_theme = prep.out_dir.join("wathiqa-theme.tex");
        assert!(staged_theme.is_file());
        assert_eq!(fs::read_to_string(&staged_theme).unwrap(), eph_theme);
        assert!(prep.out_dir.starts_with(std::env::temp_dir().join("wathiqa-live-build")));
        assert!(!corpus_dir.join("wathiqa-theme.tex").exists());
        assert!(!corpus_dir.join(".wathiqa").exists());

        // Sans thème éphémère, le fichier temporaire précédent doit être nettoyé
        let prep_clean = prepare_workspace(
            Some(&corpus_file.display().to_string()),
            &content,
            false,
            None,
            None,
            false,
            None,
        )
        .unwrap();
        assert!(!prep_clean.out_dir.join("wathiqa-theme.tex").exists());
    }

    #[test]
    fn native_multipass_compiles_cross_references_and_bibtex_without_latexmk() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let proj_dir = std::env::temp_dir().join(format!("wathiqa-t28-multipass-{nanos}"));
        fs::create_dir_all(&proj_dir).unwrap();

        let bib_content = [
            "@article{wathiqa2026,",
            "  author = {Equipe Wathiqa},",
            "  title = {Universal TeX Orchestration},",
            "  journal = {TeX Journal},",
            "  year = {2026}",
            "}",
            "",
        ]
        .join("\n");
        fs::write(proj_dir.join("refs.bib"), bib_content).unwrap();

        let tex_content = [
            "\\documentclass{article}",
            "\\begin{document}",
            "Voir section~\\ref{sec:bib} et \\cite{wathiqa2026}.",
            "\\section{References}\\label{sec:bib}",
            "Texte de validation.",
            "\\bibliographystyle{plain}",
            "\\bibliography{refs}",
            "\\end{document}",
            "",
        ]
        .join("\n");
        let main_tex = proj_dir.join("main.tex");
        fs::write(&main_tex, &tex_content).unwrap();

        let res = CompilerManager::new()
            .compile(CompileRequest {
                path: Some(main_tex.display().to_string()),
                content: tex_content,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                prefer_native_multipass: true,
                ..Default::default()
            })
            .unwrap();

        assert_eq!(
            res.status,
            CompileStatus::Success,
            "échec multi-passes natif + BibTeX : {}",
            res.log_excerpt
        );
        assert_eq!(res.acceleration, AccelerationUsed::NativeMultipass);
        assert!(res.pdf_size_bytes.unwrap_or(0) > 1024);

        let full_log = fs::read_to_string(res.log_path.unwrap()).unwrap();
        assert!(
            !full_log.contains("There were undefined references"),
            "références non convergées : {full_log}"
        );
        assert!(
            !full_log.contains("There were undefined citations"),
            "citations BibTeX non résolues : {full_log}"
        );

        let _ = fs::remove_dir_all(&proj_dir);
    }

    #[test]
    fn shell_escape_is_blocked_on_protected_corpus_even_if_requested() {
        let corpus_file = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus/02-article-scientifique-maths.tex");
        let content = fs::read_to_string(&corpus_file).unwrap();

        let prep = prepare_workspace(
            Some(&corpus_file.display().to_string()),
            &content,
            false,
            None,
            None,
            true,
            None,
        )
        .unwrap();

        assert!(prep.is_protected_corpus);
        assert!(!prep.allow_shell_escape);
    }

    #[test]
    fn detect_aux_tools_needed_ignores_comments_and_finds_biber_bibtex_makeindex() {
        let sample = "\
% \\usepackage{biblatex}
% \\bibliography{ignored}
% \\makeindex
\\documentclass{article}
\\usepackage[backend=biber]{biblatex}
\\addbibresource{refs.bib}
\\usepackage{imakeidx}
\\makeindex
\\begin{document}
\\printbibliography
\\end{document}
";
        let res = detect_aux_tools_needed(sample);
        assert!(res.uses_biber);
        assert!(!res.uses_bibtex);
        assert!(res.uses_makeindex);

        let bibtex_doc = "\\documentclass{article}\n\\bibliography{refs}\n";
        let res2 = detect_aux_tools_needed(bibtex_doc);
        assert!(!res2.uses_biber);
        assert!(res2.uses_bibtex);
        assert!(!res2.uses_makeindex);
    }

    #[test]
    fn clean_aux_files_respects_strict_whitelist_dry_run_and_preserves_tex_bib_pdf() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("wathiqa-clean-aux-{nanos}"));
        let build_dir = dir.join(".wathiqa").join("cache").join("build");
        fs::create_dir_all(&build_dir).unwrap();

        fs::write(dir.join("main.tex"), "\\documentclass{article}").unwrap();
        fs::write(dir.join("refs.bib"), "@article{a}").unwrap();
        fs::write(dir.join("main.pdf"), b"%PDF-1.7").unwrap();
        fs::write(dir.join("main.aux"), "aux").unwrap();
        fs::write(dir.join("main.synctex.gz"), "sync").unwrap();
        fs::write(dir.join("other.aux"), "other").unwrap();
        fs::write(build_dir.join("main_live.log"), "log").unwrap();
        fs::write(build_dir.join("main.run.xml"), "xml").unwrap();
        fs::write(build_dir.join("main.pdf"), b"%PDF-1.7").unwrap();

        // Dry run scoped to "main"
        let preview = clean_aux_files(&dir, Some("main"), true).unwrap();
        assert!(preview.dry_run);
        assert_eq!(preview.deleted_count, 0);
        assert_eq!(preview.files.len(), 4);
        assert!(dir.join("main.aux").is_file());

        // Real delete scoped to "main"
        let deleted = clean_aux_files(&dir, Some("main"), false).unwrap();
        assert_eq!(deleted.deleted_count, 4);
        assert!(!dir.join("main.aux").exists());
        assert!(!dir.join("main.synctex.gz").exists());
        assert!(!build_dir.join("main_live.log").exists());
        assert!(!build_dir.join("main.run.xml").exists());

        // Protected & unrelated files remain intact
        assert!(dir.join("main.tex").is_file());
        assert!(dir.join("refs.bib").is_file());
        assert!(dir.join("main.pdf").is_file());
        assert!(dir.join("other.aux").is_file());
        assert!(build_dir.join("main.pdf").is_file());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn clean_aux_files_rejects_protected_corpus_directory() {
        let corpus_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("corpus");
        let err = clean_aux_files(&corpus_dir, None, true).unwrap_err();
        assert!(matches!(err, CompilerError::ForbiddenCleanTarget(_)));
    }

    #[test]
    fn prepare_workspace_stages_stem_theme_and_cover_in_fresh_folder() {
        let dir = std::env::temp_dir().join(format!(
            "wathiqa-stage-stem-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let tex_path = dir.join("document-pro.tex");
        let tex_content = "\\documentclass{report}\n\\input{document-pro/document-pro-theme.tex}\n\\begin{document}\n\\input{document-pro/document-pro-cover.tex}\nHello\n\\end{document}\n";
        fs::write(&tex_path, tex_content).unwrap();

        let mut eph_files = std::collections::HashMap::new();
        eph_files.insert(
            "document-pro/document-pro-cover.tex".to_string(),
            "% cover\n".to_string(),
        );
        let prep = prepare_workspace(
            Some(tex_path.to_str().unwrap()),
            tex_content,
            false,
            Some("% theme\n"),
            Some(&eph_files),
            false,
            None,
        )
        .unwrap();

        assert!(prep.extra_texinputs_dir.is_some());
        assert!(prep.out_dir.join("wathiqa-theme.tex").is_file());
        assert!(prep
            .out_dir
            .join("document-pro")
            .join("document-pro-theme.tex")
            .is_file());
        assert!(prep
            .out_dir
            .join("document-pro")
            .join("document-pro-cover.tex")
            .is_file());

        // Legacy fallback copy when only wathiqa-theme.tex exists on disk
        fs::write(dir.join("wathiqa-theme.tex"), "% legacy theme\n").unwrap();
        let prep_fb = prepare_workspace(
            Some(tex_path.to_str().unwrap()),
            tex_content,
            false,
            None,
            None,
            false,
            None,
        )
        .unwrap();
        assert!(prep_fb.extra_texinputs_dir.is_some());
        assert!(prep_fb
            .out_dir
            .join("document-pro")
            .join("document-pro-theme.tex")
            .is_file());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unsaved_draft_cleans_stale_aux_when_preamble_changes() {
        let out_dir = std::env::temp_dir()
            .join("wathiqa-live-build")
            .join("unsaved")
            .join("build");
        fs::create_dir_all(&out_dir).unwrap();
        let aux_path = out_dir.join("sans-titre.aux");
        let sig_path = out_dir.join("sans-titre.preamble.sha");
        fs::write(&aux_path, "\\pgfsyspdfmark{pgfid1}{1}{1}\n").unwrap();
        fs::write(&sig_path, "stale-old-preamble-hash").unwrap();

        let tex_content = "\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}\n";
        let prep = prepare_workspace(None, tex_content, false, None, None, false, None).unwrap();
        assert_eq!(prep.stem, "sans-titre");
        assert!(!aux_path.exists());
        let saved_sig = fs::read_to_string(&sig_path).unwrap();
        assert_ne!(saved_sig.trim(), "stale-old-preamble-hash");
    }

    #[test]
    fn resilient_sanitizer_skips_empty_line_double_backslash_and_compiles_pdf() {
        let source = [
            r"\documentclass{article}",
            r"\begin{document}",
            r"Premier paragraphe.",
            r"",
            r"\\",
            r"Deuxième paragraphe.",
            r"\end{document}",
            "",
        ]
        .join("\n");

        let (sanitized, diags) = sanitize_staged_latex_preserving_lines(&source);
        assert_eq!(sanitized.split('\n').count(), source.split('\n').count());
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].code, "WATHIQA_SKIPPED_EMPTY_BREAK");
        assert_eq!(diags[0].line, Some(5));

        let res = CompilerManager::new()
            .compile(CompileRequest {
                path: None,
                content: source,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.status, CompileStatus::Success, "{}", res.log_excerpt);
        assert!(res.pdf_path.is_some());
        assert!(res
            .diagnostics
            .iter()
            .any(|d| d.code == "WATHIQA_SKIPPED_EMPTY_BREAK"));
    }

    #[test]
    fn resilient_compiler_returns_partial_pdf_on_nonfatal_undefined_macro() {
        let source = [
            r"\documentclass{article}",
            r"\begin{document}",
            r"Texte avant.",
            r"\wathiqaNonExistentMacroXYZ",
            r"Texte après.",
            r"\end{document}",
            "",
        ]
        .join("\n");

        let res = CompilerManager::new()
            .compile(CompileRequest {
                path: None,
                content: source,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.status, CompileStatus::Partial, "{}", res.log_excerpt);
        assert!(res.pdf_path.is_some());
        assert!(res.pdf_size_bytes.unwrap_or(0) > 500);
        assert!(!res.diagnostics.is_empty());
    }

    #[test]
    fn resilient_compiler_still_errors_when_no_pdf_produced() {
        let source = "Pas de documentclass du tout ici.\n";
        let res = CompilerManager::new()
            .compile(CompileRequest {
                path: None,
                content: source.to_string(),
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.status, CompileStatus::Error);
        assert!(res.pdf_path.is_none());
    }
}
