//! Export académique PDF/A-2b (T3.12) : compilation isolée via `pdfx` + `.xmpdata`
//! avec repli automatique Ghostscript (`-dPDFA=2`) sans jamais modifier le `.tex` source.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfAExportRequest {
    pub tex_source: String,
    pub xmpdata_content: String,
    pub engine: String,
    pub project_dir: Option<String>,
    pub fallback_pdf_path: Option<String>,
    pub custom_bin_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfAExportResult {
    pub success: bool,
    pub method: String,
    pub pdf_path: Option<String>,
    pub duration_ms: u64,
    pub error_summary: Option<String>,
}

fn resolve_engine_bin(engine: &str, custom_bin_dir: Option<&str>) -> PathBuf {
    let safe_engine = match engine {
        "lualatex" | "xelatex" | "pdflatex" => engine,
        _ => "pdflatex",
    };
    if let Some(dir) = custom_bin_dir {
        let trimmed = dir.trim();
        if !trimmed.is_empty() {
            let candidate = Path::new(trimmed).join(safe_engine);
            if candidate.exists() {
                return candidate;
            }
            #[cfg(target_os = "windows")]
            {
                let exe = Path::new(trimmed).join(format!("{safe_engine}.exe"));
                if exe.exists() {
                    return exe;
                }
            }
        }
    }
    PathBuf::from(safe_engine)
}

fn try_ghostscript_pdfa(input_pdf: &Path, output_pdf: &Path) -> Result<(), String> {
    let gs_bin = if cfg!(target_os = "windows") {
        "gswin64c"
    } else {
        "gs"
    };
    let output = crate::texenv::new_hidden_command(gs_bin)
        .args([
            "-dPDFA=2",
            "-dBATCH",
            "-dNOPAUSE",
            "-dNOOUTERSAVE",
            "-sProcessColorModel=DeviceRGB",
            "-sDEVICE=pdfwrite",
            "-dPDFACompatibilityPolicy=1",
        ])
        .arg(format!("-sOutputFile={}", output_pdf.display()))
        .arg(input_pdf)
        .output()
        .map_err(|e| format!("Ghostscript introuvable ({gs_bin}): {e}"))?;

    if output.status.success() && output_pdf.exists() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!("Ghostscript PDF/A a échoué: {}", stderr.trim()))
    }
}

pub fn export_pdfa(req: &PdfAExportRequest) -> PdfAExportResult {
    let started = Instant::now();
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let work_dir = std::env::temp_dir().join(format!("wathiqa-pdfa-{stamp}"));

    if let Err(e) = std::fs::create_dir_all(&work_dir) {
        return PdfAExportResult {
            success: false,
            method: "none".to_string(),
            pdf_path: None,
            duration_ms: started.elapsed().as_millis() as u64,
            error_summary: Some(format!("Impossible de créer le dossier temporaire PDF/A: {e}")),
        };
    }

    let tex_path = work_dir.join("archive.tex");
    let xmp_path = work_dir.join("archive.xmpdata");
    let pdf_path = work_dir.join("archive.pdf");

    if let Err(e) = std::fs::write(&xmp_path, &req.xmpdata_content)
        .and_then(|_| std::fs::write(&tex_path, &req.tex_source))
    {
        return PdfAExportResult {
            success: false,
            method: "none".to_string(),
            pdf_path: None,
            duration_ms: started.elapsed().as_millis() as u64,
            error_summary: Some(format!("Erreur d'écriture PDF/A temporaire: {e}")),
        };
    }

    let engine_bin = resolve_engine_bin(&req.engine, req.custom_bin_dir.as_deref());
    let mut cmd = crate::texenv::new_hidden_command(&engine_bin);
    cmd.current_dir(&work_dir)
        .args(["-interaction=nonstopmode", "-halt-on-error", "archive.tex"]);

    if let Some(proj) = &req.project_dir {
        let trimmed = proj.trim();
        if !trimmed.is_empty() {
            let sep = if cfg!(target_os = "windows") { ";" } else { ":" };
            let existing = std::env::var("TEXINPUTS").unwrap_or_default();
            cmd.env("TEXINPUTS", format!(".{sep}{trimmed}//{sep}{existing}"));
        }
    }

    let compile_err = match cmd.output() {
        Ok(out) if out.status.success() && pdf_path.exists() => {
            return PdfAExportResult {
                success: true,
                method: "pdfx".to_string(),
                pdf_path: Some(pdf_path.display().to_string()),
                duration_ms: started.elapsed().as_millis() as u64,
                error_summary: None,
            };
        }
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let tail: String = stdout
                .lines()
                .rev()
                .take(8)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join("\n");
            format!("Compilation pdfx échouée: {tail}")
        }
        Err(e) => format!("Impossible de lancer {}: {e}", engine_bin.display()),
    };

    // Repli Ghostscript -dPDFA=2 si un PDF compilé existe déjà
    if let Some(fallback) = &req.fallback_pdf_path {
        let fallback_path = Path::new(fallback);
        if fallback_path.exists() {
            let gs_out = work_dir.join("archive-gs-pdfa.pdf");
            if try_ghostscript_pdfa(fallback_path, &gs_out).is_ok() {
                return PdfAExportResult {
                    success: true,
                    method: "ghostscript".to_string(),
                    pdf_path: Some(gs_out.display().to_string()),
                    duration_ms: started.elapsed().as_millis() as u64,
                    error_summary: None,
                };
            }
        }
    }

    PdfAExportResult {
        success: false,
        method: "pdfx".to_string(),
        pdf_path: None,
        duration_ms: started.elapsed().as_millis() as u64,
        error_summary: Some(compile_err),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_real_pdfa_2b_with_pdfx_without_touching_workspace() {
        let req = PdfAExportRequest {
            tex_source: r"\documentclass[12pt]{article}
\usepackage[a-2b]{pdfx}
\begin{document}
Test archivage PDF/A-2b Wathiqa.
\end{document}
"
            .to_string(),
            xmpdata_content: "\\Title{Test PDF/A}\n\\Author{Wathiqa}\n\\Language{fr}\n".to_string(),
            engine: "pdflatex".to_string(),
            project_dir: None,
            fallback_pdf_path: None,
            custom_bin_dir: None,
        };

        let res = export_pdfa(&req);
        assert!(res.success, "Export PDF/A échoué: {:?}", res.error_summary);
        let pdf_path = res.pdf_path.expect("pdf_path manquant");
        let bytes = std::fs::read(&pdf_path).expect("lecture PDF/A");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("pdfaid:part"));
        if let Some(parent) = Path::new(&pdf_path).parent() {
            let _ = std::fs::remove_dir_all(parent);
        }
    }
}
