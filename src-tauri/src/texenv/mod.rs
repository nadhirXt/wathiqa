//! Détection multi-OS TeX Live & MiKTeX, indexeur local `.sty` / `.cls`
//! et installateur de paquets en 1 clic sécurisé sans invocation shell (`T2.8`).

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TexDistroKind {
    TexLive,
    MikTex,
    TinyTexBundled,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TexToolStatus {
    pub found: bool,
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TexEnvironmentInfo {
    pub distro: TexDistroKind,
    pub distro_label: String,
    pub active_bin_dir: Option<String>,
    pub custom_bin_dir: Option<String>,
    pub bundled_tinytex_dir: Option<String>,
    pub using_bundled_tinytex: bool,
    pub pdflatex: TexToolStatus,
    pub lualatex: TexToolStatus,
    pub xelatex: TexToolStatus,
    pub latexmk: TexToolStatus,
    pub biber: TexToolStatus,
    pub bibtex: TexToolStatus,
    pub makeindex: TexToolStatus,
    pub kpsewhich: TexToolStatus,
    pub tlmgr: TexToolStatus,
    pub miktex_pkg: TexToolStatus,
    pub perl_available: bool,
    pub can_use_latexmk: bool,
    pub can_install_packages: bool,
    pub searched_dirs: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPackageIndex {
    pub packages: Vec<String>,
    pub classes: Vec<String>,
    pub source: String,
    pub roots_scanned: Vec<String>,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageInstallResult {
    pub package_name: String,
    pub manager: String,
    pub success: bool,
    pub command_display: String,
    pub output: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BibEntrySummary {
    pub key: String,
    pub entry_type: String,
    pub title: Option<String>,
    pub author: Option<String>,
    pub year: Option<String>,
    pub source_file: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectCompletionAssets {
    pub bib_entries: Vec<BibEntrySummary>,
    pub images: Vec<String>,
    pub tex_files: Vec<String>,
}

type CachedIndexEntry = (Option<String>, Option<String>, LocalPackageIndex);

pub struct TexEnvManager {
    cache: Mutex<Option<CachedIndexEntry>>,
}

impl Default for TexEnvManager {
    fn default() -> Self {
        Self::new()
    }
}

impl TexEnvManager {
    pub fn new() -> Self {
        Self {
            cache: Mutex::new(None),
        }
    }

    pub fn invalidate_cache(&self) {
        if let Ok(mut guard) = self.cache.lock() {
            *guard = None;
        }
    }

    pub fn get_or_build_package_index(
        &self,
        custom_bin_dir: Option<&str>,
        project_tex_path: Option<&str>,
        force_refresh: bool,
    ) -> LocalPackageIndex {
        let key_bin = custom_bin_dir
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        let key_proj = project_tex_path
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        if !force_refresh {
            if let Ok(guard) = self.cache.lock() {
                if let Some((ref c_bin, ref c_proj, ref idx)) = *guard {
                    if *c_bin == key_bin && *c_proj == key_proj {
                        return idx.clone();
                    }
                }
            }
        }

        let built = index_local_packages(key_bin.as_deref(), key_proj.as_deref());
        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some((key_bin, key_proj, built.clone()));
        }
        built
    }
}

pub fn apply_no_window_flag(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

pub fn new_hidden_command<S: AsRef<std::ffi::OsStr>>(program: S) -> Command {
    let mut cmd = Command::new(program);
    apply_no_window_flag(&mut cmd);
    cmd
}

fn push_unique_dir(out: &mut Vec<PathBuf>, seen: &mut HashSet<String>, path: PathBuf) {
    let norm = path.to_string_lossy().trim().to_string();
    if norm.is_empty() {
        return;
    }
    let key = if cfg!(windows) {
        norm.to_ascii_lowercase()
    } else {
        norm.clone()
    };
    if seen.insert(key) {
        out.push(path);
    }
}

fn collect_texlive_year_bins(base: &Path, sub_arch_wildcard: bool) -> Vec<PathBuf> {
    let mut year_dirs: Vec<(u32, PathBuf)> = Vec::new();
    let Ok(entries) = fs::read_dir(base) else {
        return Vec::new();
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if let Ok(year) = name.parse::<u32>() {
            let bin_root = entry.path().join("bin");
            if sub_arch_wildcard {
                if let Ok(arches) = fs::read_dir(&bin_root) {
                    for arch in arches.flatten() {
                        if arch.path().is_dir() {
                            year_dirs.push((year, arch.path()));
                        }
                    }
                }
            } else {
                year_dirs.push((year, bin_root.join("windows")));
                year_dirs.push((year, bin_root.join("win32")));
            }
        }
    }
    year_dirs.sort_by(|a, b| b.0.cmp(&a.0));
    year_dirs.into_iter().map(|(_, p)| p).collect()
}

/// Construit la liste ordonnée des répertoires binaires TeX Live & MiKTeX candidats
/// pour Linux, macOS et Windows.
pub fn candidate_tex_bin_dirs(
    custom_bin_dir: Option<&str>,
    path_env: &str,
    home_dir: Option<&str>,
    local_app_data: Option<&str>,
    program_files: Option<&str>,
    is_windows: bool,
) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    if let Some(custom) = custom_bin_dir.map(str::trim).filter(|s| !s.is_empty()) {
        push_unique_dir(&mut out, &mut seen, PathBuf::from(custom));
    }

    let path_sep = if is_windows { ';' } else { ':' };
    for seg in path_env.split(path_sep) {
        let clean = seg.trim();
        if !clean.is_empty() {
            push_unique_dir(&mut out, &mut seen, PathBuf::from(clean));
        }
    }

    if is_windows {
        let win_join = |base: &str, parts: &[&str]| -> PathBuf {
            let trimmed = base.trim_end_matches(['\\', '/']);
            PathBuf::from(format!("{trimmed}\\{}", parts.join("\\")))
        };

        if let Some(local) = local_app_data.map(str::trim).filter(|s| !s.is_empty()) {
            push_unique_dir(
                &mut out,
                &mut seen,
                win_join(local, &["Programs", "MiKTeX", "miktex", "bin", "x64"]),
            );
            push_unique_dir(
                &mut out,
                &mut seen,
                win_join(local, &["Programs", "MiKTeX", "miktex", "bin"]),
            );
        }
        if let Some(pf) = program_files.map(str::trim).filter(|s| !s.is_empty()) {
            push_unique_dir(
                &mut out,
                &mut seen,
                win_join(pf, &["MiKTeX", "miktex", "bin", "x64"]),
            );
            push_unique_dir(
                &mut out,
                &mut seen,
                win_join(pf, &["MiKTeX 2.9", "miktex", "bin", "x64"]),
            );
        }
        push_unique_dir(
            &mut out,
            &mut seen,
            PathBuf::from(r"C:\Program Files\MiKTeX\miktex\bin\x64"),
        );
        push_unique_dir(
            &mut out,
            &mut seen,
            PathBuf::from(r"C:\ProgramData\MiKTeX\miktex\bin\x64"),
        );
        for p in collect_texlive_year_bins(Path::new(r"C:\texlive"), false) {
            push_unique_dir(&mut out, &mut seen, p);
        }
        for yr in ["2026", "2025", "2024", "2023"] {
            push_unique_dir(
                &mut out,
                &mut seen,
                PathBuf::from(format!(r"C:\texlive\{yr}\bin\windows")),
            );
        }
    } else {
        if let Some(home) = home_dir.map(str::trim).filter(|s| !s.is_empty()) {
            let h = PathBuf::from(home);
            push_unique_dir(&mut out, &mut seen, h.join(".local/bin"));
            push_unique_dir(&mut out, &mut seen, h.join("bin"));
            push_unique_dir(&mut out, &mut seen, h.join(".miktex/bin"));
            push_unique_dir(&mut out, &mut seen, h.join("bin/miktex"));
        }
        push_unique_dir(&mut out, &mut seen, PathBuf::from("/Library/TeX/texbin"));
        for p in collect_texlive_year_bins(Path::new("/usr/local/texlive"), true) {
            push_unique_dir(&mut out, &mut seen, p);
        }
        for fixed in [
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/usr/bin",
            "/opt/miktex/bin",
        ] {
            push_unique_dir(&mut out, &mut seen, PathBuf::from(fixed));
        }
    }

    out
}

fn current_candidate_dirs(custom_bin_dir: Option<&str>) -> Vec<PathBuf> {
    let path_env = std::env::var("PATH").unwrap_or_default();
    let home_dir = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .ok();
    let local_app_data = std::env::var("LOCALAPPDATA").ok();
    let program_files = std::env::var("PROGRAMFILES")
        .or_else(|_| std::env::var("ProgramFiles"))
        .ok();

    let mut dirs = candidate_tex_bin_dirs(
        custom_bin_dir,
        &path_env,
        home_dir.as_deref(),
        local_app_data.as_deref(),
        program_files.as_deref(),
        cfg!(windows),
    );
    // Intégrer la distribution TinyTeX embarquée (prioritaire si WATHIQA_PREFER_BUNDLED_TINYTEX=1,
    // sinon repli automatique zéro-friction sur machine vierge hors ligne).
    if let Some(bundled) = crate::tinytex::discover_bundled_tinytex() {
        let prefer = std::env::var("WATHIQA_PREFER_BUNDLED_TINYTEX")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        if prefer {
            let insert_at = if custom_bin_dir.map(str::trim).filter(|s| !s.is_empty()).is_some() {
                1
            } else {
                0
            };
            dirs.insert(insert_at.min(dirs.len()), bundled.bin_dir);
        } else if !dirs.iter().any(|d| d == &bundled.bin_dir) {
            dirs.push(bundled.bin_dir);
        }
    }
    dirs
}

fn is_executable_file(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        (meta.permissions().mode() & 0o111) != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

/// Résout le chemin absolu d'un outil TeX (`pdflatex`, `biber`, `tlmgr`, `miktex`, etc.)
/// en priorisant le dossier personnalisé puis les chemins système TeX Live / MiKTeX.
pub fn resolve_tool(name: &str, custom_bin_dir: Option<&str>) -> Option<PathBuf> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return None;
    }

    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".bat", ".cmd", ""]
    } else {
        &[""]
    };

    for dir in current_candidate_dirs(custom_bin_dir) {
        if !dir.is_dir() {
            continue;
        }
        for ext in exts {
            let candidate = dir.join(format!("{trimmed}{ext}"));
            if is_executable_file(&candidate) {
                return Some(candidate);
            }
        }
    }
    None
}

/// Construit une variable `PATH` enrichie des dossiers TeX Live / MiKTeX existants.
pub fn build_augmented_path(custom_bin_dir: Option<&str>) -> String {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let parts: Vec<String> = current_candidate_dirs(custom_bin_dir)
        .into_iter()
        .filter(|d| d.is_dir())
        .map(|d| d.display().to_string())
        .collect();
    parts.join(sep)
}

pub fn classify_distro(
    pdflatex_path: Option<&str>,
    tlmgr_found: bool,
    miktex_found: bool,
    kpsewhich_found: bool,
) -> TexDistroKind {
    if miktex_found
        || pdflatex_path
            .map(|p| p.to_ascii_lowercase().contains("miktex"))
            .unwrap_or(false)
    {
        return TexDistroKind::MikTex;
    }
    if tlmgr_found
        || kpsewhich_found
        || pdflatex_path
            .map(|p| p.to_ascii_lowercase().contains("texlive"))
            .unwrap_or(false)
    {
        return TexDistroKind::TexLive;
    }
    if pdflatex_path.is_some() {
        return TexDistroKind::TexLive;
    }
    TexDistroKind::Unknown
}

fn probe_status(tool_name: &str, custom_bin_dir: Option<&str>) -> TexToolStatus {
    match resolve_tool(tool_name, custom_bin_dir) {
        Some(p) => TexToolStatus {
            found: true,
            path: Some(p.display().to_string()),
        },
        None => TexToolStatus {
            found: false,
            path: None,
        },
    }
}

pub fn detect_tex_environment(custom_bin_dir: Option<&str>) -> TexEnvironmentInfo {
    let clean_custom = custom_bin_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    let pdflatex = probe_status("pdflatex", clean_custom.as_deref());
    let lualatex = probe_status("lualatex", clean_custom.as_deref());
    let xelatex = probe_status("xelatex", clean_custom.as_deref());
    let latexmk = probe_status("latexmk", clean_custom.as_deref());
    let perl_status = probe_status("perl", clean_custom.as_deref());
    let biber = probe_status("biber", clean_custom.as_deref());
    let bibtex = probe_status("bibtex", clean_custom.as_deref());
    let makeindex = probe_status("makeindex", clean_custom.as_deref());
    let kpsewhich = probe_status("kpsewhich", clean_custom.as_deref());
    let tlmgr = probe_status("tlmgr", clean_custom.as_deref());
    let miktex_direct = probe_status("miktex", clean_custom.as_deref());
    let miktex_pkg = if miktex_direct.found {
        miktex_direct
    } else {
        probe_status("mpm", clean_custom.as_deref())
    };

    let bundled = crate::tinytex::discover_bundled_tinytex();
    let bundled_tinytex_dir = bundled.as_ref().map(|b| b.bin_dir.display().to_string());

    let primary_tool_path = pdflatex
        .path
        .as_deref()
        .or(lualatex.path.as_deref())
        .or(xelatex.path.as_deref());

    let using_bundled_tinytex = match (primary_tool_path, bundled.as_ref()) {
        (Some(p), Some(loc)) => crate::tinytex::is_path_inside_tinytex(p, loc),
        (Some(p), None) => p.to_ascii_lowercase().contains("tinytex"),
        _ => false,
    };

    let distro = if using_bundled_tinytex {
        TexDistroKind::TinyTexBundled
    } else {
        classify_distro(
            pdflatex.path.as_deref(),
            tlmgr.found,
            miktex_pkg.found,
            kpsewhich.found,
        )
    };
    let distro_label = match distro {
        TexDistroKind::TexLive => "TeX Live".to_string(),
        TexDistroKind::MikTex => "MiKTeX".to_string(),
        TexDistroKind::TinyTexBundled => "TinyTeX embarqué".to_string(),
        TexDistroKind::Unknown => "Aucune distribution détectée".to_string(),
    };

    let active_bin_dir = primary_tool_path
        .and_then(|p| Path::new(p).parent())
        .map(|p| p.display().to_string());

    let searched_dirs: Vec<String> = current_candidate_dirs(clean_custom.as_deref())
        .into_iter()
        .filter(|d| d.is_dir())
        .take(12)
        .map(|d| d.display().to_string())
        .collect();

    let perl_available = perl_status.found;
    let can_use_latexmk = latexmk.found && perl_available;
    let can_install_packages = tlmgr.found || miktex_pkg.found;

    TexEnvironmentInfo {
        distro,
        distro_label,
        active_bin_dir,
        custom_bin_dir: clean_custom,
        bundled_tinytex_dir,
        using_bundled_tinytex,
        pdflatex,
        lualatex,
        xelatex,
        latexmk,
        biber,
        bibtex,
        makeindex,
        kpsewhich,
        tlmgr,
        miktex_pkg,
        perl_available,
        can_use_latexmk,
        can_install_packages,
        searched_dirs,
    }
}

fn is_valid_tex_asset_stem(stem: &str) -> bool {
    !stem.is_empty()
        && stem.len() <= 96
        && !stem.starts_with('.')
        && stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn is_tex_ls_r_section(dir_header: &str) -> bool {
    let norm = dir_header.trim_end_matches(':').replace('\\', "/");
    let trimmed = norm.trim_start_matches("./");
    trimmed == "tex" || trimmed.starts_with("tex/") || norm.contains("/tex/")
}

/// Extrait rapidement tous les paquets `.sty` et classes `.cls` depuis le contenu
/// d'un fichier `ls-R` Kpathsea, en ignorant `doc/`, `source/` et `fonts/`.
pub fn parse_ls_r_packages(content: &str) -> (BTreeSet<String>, BTreeSet<String>) {
    let mut packages = BTreeSet::new();
    let mut classes = BTreeSet::new();
    let mut in_tex_tree = false;

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('%') {
            continue;
        }
        if line.ends_with(':') {
            in_tex_tree = is_tex_ls_r_section(line);
            continue;
        }
        if !in_tex_tree {
            continue;
        }
        if let Some(stem) = line.strip_suffix(".sty") {
            if is_valid_tex_asset_stem(stem) {
                packages.insert(stem.to_string());
            }
        } else if let Some(stem) = line.strip_suffix(".cls") {
            if is_valid_tex_asset_stem(stem) {
                classes.insert(stem.to_string());
            }
        }
    }

    (packages, classes)
}

fn scan_tex_tree_for_sty_cls(
    base_dir: &Path,
    max_depth: usize,
    packages: &mut BTreeSet<String>,
    classes: &mut BTreeSet<String>,
) {
    if !base_dir.is_dir() {
        return;
    }
    let mut stack: Vec<(PathBuf, usize)> = vec![(base_dir.to_path_buf(), 0)];
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if path.is_dir() {
                if depth < max_depth
                    && !matches!(
                        name.as_str(),
                        ".git" | ".wathiqa" | "node_modules" | "target" | ".svn"
                    )
                {
                    stack.push((path, depth + 1));
                }
            } else if path.is_file() {
                if let Some(stem) = name.strip_suffix(".sty") {
                    if is_valid_tex_asset_stem(stem) {
                        packages.insert(stem.to_string());
                    }
                } else if let Some(stem) = name.strip_suffix(".cls") {
                    if is_valid_tex_asset_stem(stem) {
                        classes.insert(stem.to_string());
                    }
                }
            }
        }
    }
}

fn query_kpsewhich_roots(kpse_path: &Path, custom_bin_dir: Option<&str>) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let sep = if cfg!(windows) { ';' } else { ':' };
    let aug_path = build_augmented_path(custom_bin_dir);

    for var_name in ["TEXMFDIST", "TEXMFLOCAL", "TEXMFHOME"] {
        let mut cmd = new_hidden_command(kpse_path);
        cmd.arg(format!("--var-value={var_name}"))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if !aug_path.is_empty() {
            cmd.env("PATH", &aug_path);
        }

        if let Ok(out) = cmd.output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                for part in text.trim().split(sep) {
                    let clean = part.trim().trim_start_matches('!').trim();
                    if !clean.is_empty() {
                        roots.push(PathBuf::from(clean));
                    }
                }
            }
        }
    }
    roots
}

fn discover_texmf_roots(custom_bin_dir: Option<&str>) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(kpse) = resolve_tool("kpsewhich", custom_bin_dir) {
        candidates.extend(query_kpsewhich_roots(&kpse, custom_bin_dir));
    }

    if let Some(home) = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .ok()
        .filter(|s| !s.trim().is_empty())
    {
        candidates.push(PathBuf::from(home).join("texmf"));
    }

    for fallback in [
        "/usr/share/texlive/texmf-dist",
        "/usr/share/texmf",
        "/usr/local/share/texmf",
    ] {
        candidates.push(PathBuf::from(fallback));
    }

    if let Ok(entries) = fs::read_dir("/usr/local/texlive") {
        for e in entries.flatten() {
            let td = e.path().join("texmf-dist");
            if td.is_dir() {
                candidates.push(td);
            }
        }
    }

    if let Some(active_pdflatex) = resolve_tool("pdflatex", custom_bin_dir) {
        if let Some(root_guess) = active_pdflatex
            .parent()
            .and_then(Path::parent)
            .and_then(Path::parent)
        {
            candidates.push(root_guess.join("texmf-dist"));
            candidates.push(root_guess.join("texmfs/install"));
            candidates.push(root_guess.to_path_buf());
        }
    }

    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for cand in candidates {
        if !cand.is_dir() {
            continue;
        }
        let canon = crate::os_profile::canonicalize_clean_or_orig(&cand);
        let key = canon.display().to_string();
        if seen.insert(key) {
            out.push(canon);
        }
    }
    out
}

/// Indexe tous les `.sty` et `.cls` des arborescences TeX Live / MiKTeX locales
/// ainsi que les fichiers `.sty`/`.cls` présents dans le dossier du projet.
pub fn index_local_packages(
    custom_bin_dir: Option<&str>,
    project_tex_path: Option<&str>,
) -> LocalPackageIndex {
    let started = Instant::now();
    let mut packages = BTreeSet::new();
    let mut classes = BTreeSet::new();
    let mut roots_scanned = Vec::new();
    let mut used_ls_r = false;
    let mut used_fs = false;

    for root in discover_texmf_roots(custom_bin_dir) {
        roots_scanned.push(root.display().to_string());
        let ls_r = root.join("ls-R");
        if ls_r.is_file() {
            if let Ok(bytes) = fs::read(&ls_r) {
                let text = String::from_utf8_lossy(&bytes);
                let (p, c) = parse_ls_r_packages(&text);
                if !p.is_empty() || !c.is_empty() {
                    packages.extend(p);
                    classes.extend(c);
                    used_ls_r = true;
                    continue;
                }
            }
        }

        let tex_dir = root.join("tex");
        if tex_dir.is_dir() {
            for sub in ["latex", "generic", "lualatex", "xelatex", "plain"] {
                let sub_path = tex_dir.join(sub);
                if sub_path.is_dir() {
                    scan_tex_tree_for_sty_cls(&sub_path, 6, &mut packages, &mut classes);
                    used_fs = true;
                }
            }
            if !used_fs {
                scan_tex_tree_for_sty_cls(&tex_dir, 6, &mut packages, &mut classes);
                used_fs = true;
            }
        }
    }

    if let Some(proj) = project_tex_path.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(parent) = Path::new(proj).parent().filter(|p| p.is_dir()) {
            scan_tex_tree_for_sty_cls(parent, 2, &mut packages, &mut classes);
        }
    }

    let source = match (used_ls_r, used_fs) {
        (true, true) => "ls-R+fs",
        (true, false) => "ls-R",
        (false, true) => "fs-walk",
        (false, false) => {
            if packages.is_empty() && classes.is_empty() {
                "empty"
            } else {
                "fs-walk"
            }
        }
    }
    .to_string();

    LocalPackageIndex {
        packages: packages.into_iter().collect(),
        classes: classes.into_iter().collect(),
        source,
        roots_scanned,
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

/// Valide et normalise un nom de paquet LaTeX avant toute exécution de `tlmgr` / MiKTeX.
/// Bloque strictement toute injection d'option (`-foo`) ou de méta-caractères shell.
pub fn sanitize_package_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let no_ext = if trimmed.ends_with(".sty") || trimmed.ends_with(".cls") {
        &trimmed[..trimmed.len() - 4]
    } else {
        trimmed
    };

    if no_ext.is_empty() || no_ext.len() > 64 {
        return Err("Nom de paquet LaTeX invalide ou trop long.".to_string());
    }
    if no_ext.starts_with('-') || no_ext.starts_with('.') {
        return Err("Nom de paquet refusé (préfixe '-' ou '.' interdit).".to_string());
    }
    if !no_ext
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err("Nom de paquet refusé : caractères autorisés [A-Za-z0-9._-].".to_string());
    }
    Ok(no_ext.to_string())
}

fn run_pkg_mgr_command(
    tool_path: &Path,
    args: &[String],
    custom_bin_dir: Option<&str>,
) -> Result<(bool, String), String> {
    let mut cmd = new_hidden_command(tool_path);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let aug = build_augmented_path(custom_bin_dir);
    if !aug.is_empty() {
        cmd.env("PATH", aug);
    }

    let out = cmd
        .output()
        .map_err(|e| format!("Échec exécution {} : {e}", tool_path.display()))?;
    let mut combined = String::from_utf8_lossy(&out.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&out.stderr);
    if !stderr.trim().is_empty() {
        if !combined.is_empty() {
            combined.push('\n');
        }
        combined.push_str(&stderr);
    }
    Ok((out.status.success(), combined.trim().to_string()))
}

/// Installe un paquet manquant via `miktex` / `mpm` ou `tlmgr` sans shell intermédiaire.
pub fn install_missing_package(
    raw_name: &str,
    custom_bin_dir: Option<&str>,
) -> PackageInstallResult {
    let pkg = match sanitize_package_name(raw_name) {
        Ok(valid) => valid,
        Err(reason) => {
            return PackageInstallResult {
                package_name: raw_name.trim().to_string(),
                manager: "none".to_string(),
                success: false,
                command_display: String::new(),
                output: reason,
            };
        }
    };

    if let Some(miktex_bin) = resolve_tool("miktex", custom_bin_dir) {
        let args = vec![
            "packages".to_string(),
            "install".to_string(),
            pkg.clone(),
        ];
        let cmd_disp = format!("miktex packages install {pkg}");
        return match run_pkg_mgr_command(&miktex_bin, &args, custom_bin_dir) {
            Ok((success, output)) => PackageInstallResult {
                package_name: pkg,
                manager: "miktex".to_string(),
                success,
                command_display: cmd_disp,
                output,
            },
            Err(err) => PackageInstallResult {
                package_name: pkg,
                manager: "miktex".to_string(),
                success: false,
                command_display: cmd_disp,
                output: err,
            },
        };
    }

    if let Some(mpm_bin) = resolve_tool("mpm", custom_bin_dir) {
        let args = vec![format!("--install={pkg}")];
        let cmd_disp = format!("mpm --install={pkg}");
        return match run_pkg_mgr_command(&mpm_bin, &args, custom_bin_dir) {
            Ok((success, output)) => PackageInstallResult {
                package_name: pkg,
                manager: "mpm".to_string(),
                success,
                command_display: cmd_disp,
                output,
            },
            Err(err) => PackageInstallResult {
                package_name: pkg,
                manager: "mpm".to_string(),
                success: false,
                command_display: cmd_disp,
                output: err,
            },
        };
    }

    if let Some(tlmgr_bin) = resolve_tool("tlmgr", custom_bin_dir) {
        let args = vec!["install".to_string(), pkg.clone()];
        let cmd_disp = format!("tlmgr install {pkg}");
        match run_pkg_mgr_command(&tlmgr_bin, &args, custom_bin_dir) {
            Ok((true, output)) => {
                return PackageInstallResult {
                    package_name: pkg,
                    manager: "tlmgr".to_string(),
                    success: true,
                    command_display: cmd_disp,
                    output,
                };
            }
            Ok((false, first_err)) => {
                let lower = first_err.to_ascii_lowercase();
                let maybe_perm_or_usermode = !lower.contains("not present in repository")
                    && (lower.contains("permission")
                        || lower.contains("writable")
                        || lower.contains("usermode")
                        || lower.contains("init-usertree")
                        || lower.contains("cannot setup tlpdb"));
                if maybe_perm_or_usermode {
                    let user_args = vec![
                        "--usermode".to_string(),
                        "install".to_string(),
                        pkg.clone(),
                    ];
                    if let Ok((true, out2)) =
                        run_pkg_mgr_command(&tlmgr_bin, &user_args, custom_bin_dir)
                    {
                        return PackageInstallResult {
                            package_name: pkg.clone(),
                            manager: "tlmgr".to_string(),
                            success: true,
                            command_display: format!("tlmgr --usermode install {pkg}"),
                            output: out2,
                        };
                    }
                }
                let hint = format!(
                    "{first_err}\n\nCommande manuelle de secours : sudo tlmgr install {pkg}   # ou : sudo apt install texlive-latex-extra"
                );
                return PackageInstallResult {
                    package_name: pkg,
                    manager: "tlmgr".to_string(),
                    success: false,
                    command_display: cmd_disp,
                    output: hint.trim().to_string(),
                };
            }
            Err(err) => {
                return PackageInstallResult {
                    package_name: pkg,
                    manager: "tlmgr".to_string(),
                    success: false,
                    command_display: cmd_disp,
                    output: err,
                };
            }
        }
    }

    PackageInstallResult {
        package_name: pkg.clone(),
        manager: "none".to_string(),
        success: false,
        command_display: format!("sudo apt install texlive-latex-extra   # tlmgr install {pkg}"),
        output: "Aucun gestionnaire tlmgr ou MiKTeX détecté dans le PATH.".to_string(),
    }
}

fn clean_bib_field_value(raw: &str) -> Option<String> {
    let collapsed = raw
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim()
        .to_string();
    if collapsed.is_empty() {
        None
    } else {
        let mut clipped: String = collapsed.chars().take(140).collect();
        if collapsed.chars().count() > 140 {
            clipped.push('…');
        }
        Some(clipped)
    }
}

fn parse_bibtex_fields(fields_slice: &str) -> (Option<String>, Option<String>, Option<String>) {
    let mut title = None;
    let mut author = None;
    let mut year = None;

    let bytes = fields_slice.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i < len {
        while i < len && (bytes[i].is_ascii_whitespace() || bytes[i] == b',') {
            i += 1;
        }
        if i >= len {
            break;
        }

        let name_start = i;
        while i < len && (bytes[i].is_ascii_alphanumeric() || matches!(bytes[i], b'_' | b'-')) {
            i += 1;
        }
        let field_name = fields_slice[name_start..i].to_ascii_lowercase();

        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= len || bytes[i] != b'=' {
            while i < len && bytes[i] != b',' {
                i += 1;
            }
            continue;
        }
        i += 1; // '='
        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= len {
            break;
        }

        let raw_val = if bytes[i] == b'{' {
            i += 1;
            let val_start = i;
            let mut depth = 1usize;
            while i < len && depth > 0 {
                if bytes[i] == b'{' {
                    depth += 1;
                } else if bytes[i] == b'}' {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                }
                i += 1;
            }
            let slice = &fields_slice[val_start..i];
            if i < len && bytes[i] == b'}' {
                i += 1;
            }
            slice.to_string()
        } else if bytes[i] == b'"' {
            i += 1;
            let val_start = i;
            let mut brace_depth = 0usize;
            while i < len {
                if bytes[i] == b'\\' && i + 1 < len {
                    i += 2;
                    continue;
                }
                if bytes[i] == b'{' {
                    brace_depth += 1;
                } else if bytes[i] == b'}' && brace_depth > 0 {
                    brace_depth -= 1;
                } else if bytes[i] == b'"' && brace_depth == 0 {
                    break;
                }
                i += 1;
            }
            let slice = &fields_slice[val_start..i];
            if i < len && bytes[i] == b'"' {
                i += 1;
            }
            slice.to_string()
        } else {
            let val_start = i;
            while i < len && bytes[i] != b',' && !bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            fields_slice[val_start..i].to_string()
        };

        // Consommer d'éventuelles concaténations `#` ou texte jusqu'à `,`
        let mut concat_depth = 0usize;
        while i < len && (bytes[i] != b',' || concat_depth > 0) {
            if bytes[i] == b'{' {
                concat_depth += 1;
            } else if bytes[i] == b'}' {
                concat_depth = concat_depth.saturating_sub(1);
            }
            i += 1;
        }

        match field_name.as_str() {
            "title" if title.is_none() => title = clean_bib_field_value(&raw_val),
            "author" if author.is_none() => author = clean_bib_field_value(&raw_val),
            "year" if year.is_none() => year = clean_bib_field_value(&raw_val),
            _ => {}
        }
    }

    (title, author, year)
}

/// Extrait les entrées bibliographiques `@article{key, ...}` d'un fichier `.bib` sans dépendance externe.
pub fn parse_bibtex_entries(content: &str, source_file: &str) -> Vec<BibEntrySummary> {
    let mut entries = Vec::new();
    let bytes = content.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i < len {
        if bytes[i] != b'@' {
            i += 1;
            continue;
        }
        i += 1;
        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let type_start = i;
        while i < len && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_' || bytes[i] == b'-') {
            i += 1;
        }
        if i == type_start {
            continue;
        }
        let entry_type = content[type_start..i].to_ascii_lowercase();
        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= len || (bytes[i] != b'{' && bytes[i] != b'(') {
            continue;
        }
        let open_delim = bytes[i];
        let close_delim = if open_delim == b'{' { b'}' } else { b')' };
        i += 1;

        let body_start = i;
        let mut depth = 1usize;
        let mut in_quotes = false;
        while i < len && depth > 0 {
            let b = bytes[i];
            if b == b'\\' && i + 1 < len {
                i += 2;
                continue;
            }
            if b == b'"' && depth == 1 {
                in_quotes = !in_quotes;
            } else if !in_quotes {
                if b == open_delim {
                    depth += 1;
                } else if b == close_delim {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                }
            }
            i += 1;
        }

        if depth != 0 {
            continue;
        }

        let body = &content[body_start..i];
        i += 1;

        if matches!(entry_type.as_str(), "comment" | "preamble" | "string") {
            continue;
        }

        if let Some(comma_idx) = body.find(',') {
            let key = body[..comma_idx].trim();
            if !key.is_empty() && !key.chars().any(char::is_whitespace) {
                let (title, author, year) = parse_bibtex_fields(&body[comma_idx + 1..]);
                entries.push(BibEntrySummary {
                    key: key.to_string(),
                    entry_type,
                    title,
                    author,
                    year,
                    source_file: source_file.to_string(),
                });
            }
        }
    }

    entries
}

/// Scanne les ressources d'autocomplétion (`.bib`, images et `.tex`) dans le dossier du projet
/// en excluant strictement `.git`, `.wathiqa`, `node_modules` et `target`.
pub fn scan_project_completion_assets(project_tex_path: Option<&str>) -> ProjectCompletionAssets {
    const MAX_DEPTH: usize = 3;
    const MAX_FILES: usize = 400;
    const MAX_BIB_FILES: usize = 20;
    const MAX_BIB_BYTES: u64 = 2 * 1024 * 1024;

    let Some(raw_tex) = project_tex_path.map(str::trim).filter(|s| !s.is_empty()) else {
        return ProjectCompletionAssets::default();
    };
    let tex_path = Path::new(raw_tex);
    let Some(root_dir) = tex_path.parent().filter(|p| p.is_dir()) else {
        return ProjectCompletionAssets::default();
    };

    let current_file_name = tex_path.file_name().and_then(|s| s.to_str()).unwrap_or("");
    let compiled_pdf_name = tex_path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .map(|s| format!("{s}.pdf"));

    let mut queue = VecDeque::new();
    queue.push_back((root_dir.to_path_buf(), 0usize));

    let mut files_inspected = 0usize;
    let mut bib_files_read = 0usize;
    let mut images = BTreeSet::new();
    let mut tex_files = BTreeSet::new();
    let mut bib_map: BTreeMap<String, BibEntrySummary> = BTreeMap::new();

    while let Some((dir, depth)) = queue.pop_front() {
        if files_inspected >= MAX_FILES {
            break;
        }
        let Ok(rd) = fs::read_dir(&dir) else {
            continue;
        };
        let mut children: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
        children.sort();

        for path in children {
            if files_inspected >= MAX_FILES {
                break;
            }
            let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if path.is_dir() {
                if depth < MAX_DEPTH
                    && !matches!(
                        name,
                        ".git" | ".wathiqa" | "node_modules" | "target" | ".svn" | "dist"
                    )
                {
                    queue.push_back((path, depth + 1));
                }
                continue;
            }

            if !path.is_file() {
                continue;
            }
            files_inspected += 1;

            let Ok(rel_path) = path.strip_prefix(root_dir) else {
                continue;
            };
            let rel_posix = rel_path.to_string_lossy().replace('\\', "/");
            if rel_posix.is_empty() {
                continue;
            }

            let ext_lower = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();

            match ext_lower.as_str() {
                "png" | "jpg" | "jpeg" | "eps" | "svg" => {
                    images.insert(rel_posix);
                }
                "pdf" => {
                    if !(depth == 0
                        && compiled_pdf_name
                            .as_deref()
                            .map(|p| p == name)
                            .unwrap_or(false))
                    {
                        images.insert(rel_posix);
                    }
                }
                "tex" => {
                    if !(depth == 0 && name == current_file_name) {
                        tex_files.insert(rel_posix);
                    }
                }
                "bib" => {
                    if bib_files_read < MAX_BIB_FILES {
                        if let Ok(meta) = fs::metadata(&path) {
                            if meta.len() <= MAX_BIB_BYTES {
                                if let Ok(content) = fs::read_to_string(&path) {
                                    bib_files_read += 1;
                                    for entry in parse_bibtex_entries(&content, &rel_posix) {
                                        bib_map.entry(entry.key.clone()).or_insert(entry);
                                    }
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    }

    ProjectCompletionAssets {
        bib_entries: bib_map.into_values().collect(),
        images: images.into_iter().collect(),
        tex_files: tex_files.into_iter().collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_ls_r_extracts_sty_and_cls_ignoring_doc_and_source() {
        let sample = "\
% ls-R -- filename database for kpathsea
./:
texmf-dist

./doc/latex/amsmath:
amsmath.sty
fake-doc.cls

./source/latex/foo:
foo.sty

./tex/latex/amsmath:
amsmath.sty
amssymb.sty

./tex/latex/base:
article.cls
report.cls
README.txt
";
        let (pkgs, classes) = parse_ls_r_packages(sample);
        assert!(pkgs.contains("amsmath"));
        assert!(pkgs.contains("amssymb"));
        assert!(!pkgs.contains("foo"), "ne doit pas indexer ./source/");
        assert!(classes.contains("article"));
        assert!(classes.contains("report"));
        assert!(!classes.contains("fake-doc"), "ne doit pas indexer ./doc/");
    }

    #[test]
    fn candidate_tex_bin_dirs_prioritizes_custom_and_includes_texlive_and_miktex_paths() {
        let win_dirs = candidate_tex_bin_dirs(
            Some(r"D:\CustomTex\bin"),
            r"C:\Windows\System32;D:\Tools",
            None,
            Some(r"C:\Users\Ali\AppData\Local"),
            Some(r"C:\Program Files"),
            true,
        );
        assert_eq!(win_dirs[0], PathBuf::from(r"D:\CustomTex\bin"));
        assert!(win_dirs
            .iter()
            .any(|p| p == Path::new(r"C:\Users\Ali\AppData\Local\Programs\MiKTeX\miktex\bin\x64")));
        assert!(win_dirs
            .iter()
            .any(|p| p == Path::new(r"C:\texlive\2025\bin\windows")));

        let unix_dirs = candidate_tex_bin_dirs(
            Some("/opt/my-tex/bin"),
            "/usr/bin:/bin",
            Some("/home/nadhir"),
            None,
            None,
            false,
        );
        assert_eq!(unix_dirs[0], PathBuf::from("/opt/my-tex/bin"));
        assert!(unix_dirs.iter().any(|p| p == Path::new("/home/nadhir/.local/bin")));
        assert!(unix_dirs.iter().any(|p| p == Path::new("/Library/TeX/texbin")));
    }

    #[test]
    fn sanitize_package_name_blocks_flag_and_shell_injection() {
        assert_eq!(sanitize_package_name("amsmath.sty").unwrap(), "amsmath");
        assert_eq!(sanitize_package_name(" beamer.cls ").unwrap(), "beamer");
        assert_eq!(sanitize_package_name("tikz-cd").unwrap(), "tikz-cd");

        assert!(sanitize_package_name("").is_err());
        assert!(sanitize_package_name("-shell-escape").is_err());
        assert!(sanitize_package_name("--usermode").is_err());
        assert!(sanitize_package_name("../evil").is_err());
        assert!(sanitize_package_name("foo;rm -rf /").is_err());
        assert!(sanitize_package_name("foo bar").is_err());
    }

    #[test]
    fn detect_tex_environment_and_index_local_packages_find_installed_texlive() {
        let env = detect_tex_environment(None);
        assert_eq!(env.distro, TexDistroKind::TexLive);
        assert!(env.pdflatex.found);
        assert!(env.lualatex.found);

        let idx = index_local_packages(None, None);
        assert!(
            idx.packages.len() > 500,
            "attendu > 500 packages locaux, trouvé {}",
            idx.packages.len()
        );
        for expected_pkg in ["amsmath", "booktabs", "geometry", "xcolor"] {
            assert!(
                idx.packages.binary_search(&expected_pkg.to_string()).is_ok(),
                "paquet attendu manquant : {expected_pkg}"
            );
        }
        for expected_cls in ["article", "report", "beamer"] {
            assert!(
                idx.classes.binary_search(&expected_cls.to_string()).is_ok(),
                "classe attendue manquante : {expected_cls}"
            );
        }
    }

    #[test]
    fn parse_bibtex_entries_extracts_keys_titles_authors_and_years() {
        let bib = r#"
@comment{ignore me}
@string{j = "Journal"}
@article{knuth1984,
  author = {Donald E. Knuth},
  title  = {{Literate} Programming with {TeX}},
  year   = 1984,
}
@book{lamport1994,
  author = "Leslie Lamport",
  title = "LaTeX: A Document Preparation System",
  year = {1994}
}
"#;
        let parsed = parse_bibtex_entries(bib, "refs.bib");
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].key, "knuth1984");
        assert_eq!(parsed[0].entry_type, "article");
        assert_eq!(parsed[0].author.as_deref(), Some("Donald E. Knuth"));
        assert_eq!(
            parsed[0].title.as_deref(),
            Some("{Literate} Programming with {TeX}")
        );
        assert_eq!(parsed[0].year.as_deref(), Some("1984"));
        assert_eq!(parsed[0].source_file, "refs.bib");

        assert_eq!(parsed[1].key, "lamport1994");
        assert_eq!(parsed[1].entry_type, "book");
        assert_eq!(parsed[1].author.as_deref(), Some("Leslie Lamport"));
        assert_eq!(parsed[1].year.as_deref(), Some("1994"));
    }

    #[test]
    fn scan_project_completion_assets_discovers_bib_images_and_tex_safely() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let proj = std::env::temp_dir().join(format!("wathiqa-t29-assets-{nanos}"));
        fs::create_dir_all(proj.join("images")).unwrap();
        fs::create_dir_all(proj.join("chapters")).unwrap();
        fs::create_dir_all(proj.join(".wathiqa/cache")).unwrap();

        let main_tex = proj.join("main.tex");
        fs::write(&main_tex, "\\documentclass{article}\n").unwrap();
        fs::write(proj.join("main.pdf"), b"%PDF-1.5").unwrap();
        fs::write(proj.join("images/fig1.png"), b"PNG").unwrap();
        fs::write(proj.join("images/diagram.pdf"), b"%PDF-1.5").unwrap();
        fs::write(proj.join("chapters/chap1.tex"), "\\section{Intro}\n").unwrap();
        fs::write(proj.join(".wathiqa/cache/ignored.png"), b"PNG").unwrap();
        fs::write(
            proj.join("refs.bib"),
            "@inproceedings{wathiqa2026,\n  author={Team Wathiqa},\n  title={RTL LaTeX},\n  year={2026}\n}\n",
        )
        .unwrap();

        let assets = scan_project_completion_assets(Some(&main_tex.display().to_string()));
        assert_eq!(assets.images, vec!["images/diagram.pdf", "images/fig1.png"]);
        assert_eq!(assets.tex_files, vec!["chapters/chap1.tex"]);
        assert_eq!(assets.bib_entries.len(), 1);
        assert_eq!(assets.bib_entries[0].key, "wathiqa2026");

        let _ = fs::remove_dir_all(&proj);
    }

    #[test]
    fn new_hidden_command_builds_command_with_program_and_args() {
        let mut cmd = new_hidden_command("echo");
        cmd.arg("wathiqa");
        assert_eq!(cmd.get_program(), "echo");
        let args: Vec<_> = cmd.get_args().collect();
        assert_eq!(args, vec!["wathiqa"]);
    }
}
