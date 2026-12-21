//! Débogueur humain LaTeX (`T1.7` + traduction arabe `T2.6`) :
//! - Dépliage des lignes coupées à 79 colonnes des vrais journaux `.log` de TeX Live.
//! - Détection et traduction claire (FR / EN / AR) des **22 erreurs et
//!   avertissements LaTeX les plus fréquents**.
//! - Génération de correctifs chirurgicaux en 1 clic (`QuickFix`) et moteur d'application `apply_quick_fix`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum QuickFix {
    /// Ajoute `\usepackage{package}` juste avant `\begin{document}`.
    AddPackage {
        package: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
    /// Remplace la première occurrence de `find` par `replace` sur `line` (1-indexée).
    ReplaceOnLine {
        line: usize,
        find: String,
        replace: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
    /// Ajoute `suffix` à la fin de la ligne `line` (ex. fermer `}` ou `$`).
    AppendToLine {
        line: usize,
        suffix: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
    /// Insère une nouvelle ligne après `line` (1-indexée ; `0` = tout début du fichier).
    InsertLineAfter {
        line: usize,
        text: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
    /// Ajoute `% !TEX program = lualatex` en tête de document pour gérer Unicode / Arabe / fontspec.
    SetMagicEngine {
        engine: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
    /// Commande système à copier pour installer un paquet TeX Live manquant.
    InstallPackageHint {
        sty_name: String,
        command: String,
        label_fr: String,
        label_en: String,
        label_ar: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LatexDiagnostic {
    pub code: String,
    pub severity: DiagnosticSeverity,
    pub line: Option<usize>,
    pub raw_message: String,
    pub title_fr: String,
    pub explanation_fr: String,
    pub title_en: String,
    pub explanation_en: String,
    pub title_ar: String,
    pub explanation_ar: String,
    pub fix: Option<QuickFix>,
}

/// Dictionnaire des commandes connues -> paquet TeX Live requis.
fn package_for_command(cmd: &str) -> Option<&'static str> {
    match cmd {
        "includegraphics" | "graphicspath" | "rotatebox" | "scalebox" => Some("graphicx"),
        "toprule" | "midrule" | "bottomrule" | "cmidrule" => Some("booktabs"),
        "multirow" => Some("multirow"),
        "textcolor" | "colorbox" | "definecolor" | "colorlet" | "rowcolor" => Some("xcolor"),
        "mathbb" | "mathcal" | "mathfrak" | "leqslant" | "geqslant" | "varnothing" => {
            Some("amssymb")
        }
        "eqref" | "DeclareMathOperator" | "binom" | "tfrac" | "dfrac" | "text" => Some("amsmath"),
        "href" | "url" | "hyperref" => Some("hyperref"),
        "tikz" | "usetikzlibrary" => Some("tikz"),
        "newtcolorbox" | "tcbox" => Some("tcolorbox"),
        "subcaptionbox" => Some("subcaption"),
        "enquote" => Some("csquotes"),
        "SI" | "si" | "num" => Some("siunitx"),
        _ => None,
    }
}

/// Dictionnaire des environnements connus -> paquet TeX Live requis.
fn package_for_environment(env: &str) -> Option<&'static str> {
    match env {
        "align" | "align*" | "gather" | "gather*" | "multline" | "pmatrix" | "bmatrix"
        | "cases" => Some("amsmath"),
        "subfigure" | "subtable" => Some("subcaption"),
        "tabularx" => Some("tabularx"),
        "longtable" => Some("longtable"),
        "tikzpicture" => Some("tikz"),
        "tcolorbox" => Some("tcolorbox"),
        "proof" => Some("amsthm"),
        "landscape" => Some("pdflscape"),
        _ => None,
    }
}

/// Commandes LaTeX fréquentes pour corriger les fautes de frappe (`\sectoin` -> `\section`).
const COMMON_LATEX_COMMANDS: &[&str] = &[
    "documentclass",
    "usepackage",
    "begin",
    "end",
    "section",
    "subsection",
    "subsubsection",
    "chapter",
    "paragraph",
    "textbf",
    "textit",
    "emph",
    "texttt",
    "underline",
    "centering",
    "includegraphics",
    "caption",
    "label",
    "ref",
    "cite",
    "footnote",
    "item",
    "frac",
    "sqrt",
    "sum",
    "int",
    "alpha",
    "beta",
    "gamma",
    "lambda",
    "omega",
    "maketitle",
    "tableofcontents",
    "newpage",
    "noindent",
];

fn suggest_command_typo(unknown_cmd: &str) -> Option<&'static str> {
    if unknown_cmd.len() < 3 {
        return None;
    }
    let mut best: Option<(&'static str, usize)> = None;
    for &candidate in COMMON_LATEX_COMMANDS {
        let dist = levenshtein(unknown_cmd, candidate);
        let threshold = if unknown_cmd.len() >= 7 { 2 } else { 1 };
        if dist > 0 && dist <= threshold {
            if best.map(|(_, b)| dist < b).unwrap_or(true) {
                best = Some((candidate, dist));
            }
        }
    }
    best.map(|(c, _)| c)
}

fn levenshtein(a: &str, b: &str) -> usize {
    let av: Vec<char> = a.chars().collect();
    let bv: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=bv.len()).collect();
    let mut curr = vec![0usize; bv.len() + 1];

    for (i, &ca) in av.iter().enumerate() {
        curr[0] = i + 1;
        for (j, &cb) in bv.iter().enumerate() {
            let cost = usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[bv.len()]
}

/// Reconstitue les lignes coupées artificiellement à 79 caractères par TeX dans le `.log`.
pub fn unwrap_tex_log_lines(raw_log: &str) -> Vec<String> {
    let raw_lines: Vec<&str> = raw_log.lines().collect();
    let mut out: Vec<String> = Vec::with_capacity(raw_lines.len());
    let mut i = 0usize;

    while i < raw_lines.len() {
        let mut buf = raw_lines[i].to_string();
        // TeX coupe typiquement exactement à 79 octets/colonnes lorsqu'une phrase déborde
        while raw_lines[i].len() == 79 && i + 1 < raw_lines.len() {
            let next = raw_lines[i + 1];
            if next.starts_with('!')
                || next.starts_with("l.")
                || next.starts_with("Latexmk:")
                || contains_file_line_prefix(next).is_some()
            {
                break;
            }
            buf.push_str(next);
            i += 1;
        }
        out.push(buf);
        i += 1;
    }

    out
}

fn contains_file_line_prefix(line: &str) -> Option<(usize, &str)> {
    // Exemple `-file-line-error` : `./job.tex:42: Undefined control sequence.`
    let tex_idx = line.find(".tex:")?;
    let after_tex = &line[tex_idx + 5..];
    let digits: String = after_tex.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        return None;
    }
    let rest = after_tex.get(digits.len()..)?;
    let msg = rest.strip_prefix(": ")?;
    let line_num = digits.parse::<usize>().ok()?;
    Some((line_num, msg))
}

fn parse_classic_l_line(line: &str) -> Option<usize> {
    let rest = line.trim_start().strip_prefix("l.")?;
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<usize>().ok()
}

fn find_nearby_line_number(lines: &[String], idx: usize) -> Option<usize> {
    for look in idx..=(idx + 6).min(lines.len().saturating_sub(1)) {
        if let Some((ln, _)) = contains_file_line_prefix(&lines[look]) {
            return Some(ln);
        }
        if let Some(ln) = parse_classic_l_line(&lines[look]) {
            return Some(ln);
        }
        if let Some(pos) = lines[look].find("on input line ") {
            let after = &lines[look][pos + 14..];
            let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(ln) = digits.parse::<usize>() {
                return Some(ln);
            }
        }
    }
    None
}

/// Analyse un journal `.log` TeX Live et le code source `.tex` pour produire des diagnostics clairs + correctifs.
pub fn parse_latex_log(raw_log: &str, tex_source: &str) -> Vec<LatexDiagnostic> {
    let lines = unwrap_tex_log_lines(raw_log);
    let src_lines: Vec<&str> = tex_source.lines().collect();
    let mut diagnostics: Vec<LatexDiagnostic> = Vec::new();

    let mut i = 0usize;
    while i < lines.len() {
        let cur = &lines[i];

        // 1. Erreur formatée `-file-line-error` (`.../doc.tex:42: Message`) ou `! Message`
        let extracted_err: Option<(Option<usize>, String)> =
            if let Some((ln, msg)) = contains_file_line_prefix(cur) {
                Some((Some(ln), msg.trim().to_string()))
            } else if let Some(msg) = cur.strip_prefix("! ") {
                let ln = find_nearby_line_number(&lines, i);
                Some((ln, msg.trim().to_string()))
            } else if cur.starts_with("Runaway argument?") {
                let mut combined = cur.clone();
                if i + 1 < lines.len() {
                    combined.push(' ');
                    combined.push_str(&lines[i + 1]);
                }
                if i + 2 < lines.len() && lines[i + 2].starts_with("! ") {
                    combined.push(' ');
                    combined.push_str(&lines[i + 2]);
                }
                let ln = find_nearby_line_number(&lines, i);
                Some((ln, combined))
            } else {
                None
            };

        if let Some((line_opt, err_msg)) = extracted_err {
            // Ignorer les résumés finaux redondants de TeX (`==> Fatal error occurred`)
            if !err_msg.contains("Fatal error occurred")
                && !err_msg.starts_with("Emergency stop")
            {
                let context_window = lines[i..(i + 5).min(lines.len())].join("\n");
                if let Some(diag) =
                    classify_error(&err_msg, &context_window, line_opt, &src_lines)
                {
                    let duplicate = diagnostics
                        .iter()
                        .any(|d| d.code == diag.code && d.line == diag.line);
                    if !duplicate {
                        diagnostics.push(diag);
                    }
                }
            }
        } else if cur.starts_with("Overfull \\hbox") {
            let line_opt = extract_hbox_line(cur);
            let duplicate = diagnostics
                .iter()
                .any(|d| d.code == "OVERFULL_HBOX" && d.line == line_opt);
            if !duplicate {
                diagnostics.push(LatexDiagnostic {
                    code: "OVERFULL_HBOX".to_string(),
                    severity: DiagnosticSeverity::Warning,
                    line: line_opt,
                    raw_message: cur.clone(),
                    title_fr: "Débordement dans la marge droite (Overfull \\hbox)".to_string(),
                    explanation_fr: "Un élément (formule longue, tableau ou image) dépasse la largeur du texte. Réduisez sa largeur (ex. width=0.9\\textwidth) ou coupez la formule.".to_string(),
                    title_en: "Content overflows right margin (Overfull \\hbox)".to_string(),
                    explanation_en: "An element (wide formula, table, or image) exceeds the text width. Reduce its width or break the expression across lines.".to_string(),
                    title_ar: "تجاوز العرض المسموح في الهامش (Overfull \\hbox)".to_string(),
                    explanation_ar: "يتجاوز عنصر (معادلة طويلة أو جدول أو صورة) عرض النص. قلّل عرضه مثل `width=0.9\\textwidth` أو قسّم المعادلة.".to_string(),
                    fix: None,
                });
            }
        } else if cur.starts_with("Missing character: There is no ") {
            let duplicate = diagnostics
                .iter()
                .any(|d| d.code == "MISSING_GLYPH_IN_FONT");
            if !duplicate {
                let is_non_ascii_glyph = !cur.is_ascii();
                let fix = (!src_lines.is_empty() && !src_lines[0].contains("lualatex")).then(|| {
                    QuickFix::SetMagicEngine {
                        label_fr: "Basculer vers LuaLaTeX (% !TEX program = lualatex)".to_string(),
                        label_en: "Switch to LuaLaTeX (% !TEX program = lualatex)".to_string(),
                        label_ar: "التبديل إلى محرك LuaLaTeX (% !TEX program = lualatex)".to_string(),
                        engine: "lualatex".to_string(),
                    }
                });
                diagnostics.push(LatexDiagnostic {
                    code: "MISSING_GLYPH_IN_FONT".to_string(),
                    severity: DiagnosticSeverity::Warning,
                    line: find_nearby_line_number(&lines, i),
                    raw_message: cur.clone(),
                    title_fr: "Caractère absent de la police PDF active (Missing character)".to_string(),
                    explanation_fr: if is_non_ascii_glyph {
                        "Un ou plusieurs caractères (ex. texte arabe ou symbole Unicode) manquent dans la police actuelle et n'apparaîtront pas dans le PDF. Utilisez LuaLaTeX avec une police arabe (Amiri).".to_string()
                    } else {
                        "Un glyphe demandé est absent de la police PDF active et a été omis à l'affichage. Vérifiez la police configurée.".to_string()
                    },
                    title_en: "Character missing from active PDF font".to_string(),
                    explanation_en: "One or more characters (often Arabic script or Unicode symbols) are missing from the current PDF font and will be omitted. Switch to LuaLaTeX and select an Arabic font such as Amiri.".to_string(),
                    title_ar: "حرف مفقود في خط ملف PDF الحالي".to_string(),
                    explanation_ar: "يوجد حرف أو أكثر (غالباً نص عربي أو رمز يونيكود) غير متوفر في الخط الحالي ولن يظهر في ملف PDF. استخدم محرك LuaLaTeX واختر خطاً عربياً مثل Amiri.".to_string(),
                    fix,
                });
            }
        }

        i += 1;
    }

    diagnostics
}

fn extract_hbox_line(line: &str) -> Option<usize> {
    if let Some(pos) = line.find("at lines ") {
        let after = &line[pos + 9..];
        let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
        return digits.parse::<usize>().ok();
    }
    if let Some(pos) = line.find("at line ") {
        let after = &line[pos + 8..];
        let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
        return digits.parse::<usize>().ok();
    }
    None
}

fn source_line_at<'a>(src_lines: &'a [&'a str], line_1based: Option<usize>) -> Option<(usize, &'a str)> {
    let ln = line_1based?;
    if ln == 0 || ln > src_lines.len() {
        return None;
    }
    Some((ln, src_lines[ln - 1]))
}

fn classify_error(
    err_msg: &str,
    context: &str,
    line_opt: Option<usize>,
    src_lines: &[&str],
) -> Option<LatexDiagnostic> {
    // Règle 1 : Commande inconnue (`Undefined control sequence`)
    if err_msg.contains("Undefined control sequence") {
        let bad_cmd = extract_undefined_command(context);
        let fix = match (bad_cmd.as_deref(), line_opt) {
            (Some(cmd), _) if package_for_command(cmd).is_some() => {
                let pkg = package_for_command(cmd).unwrap();
                Some(QuickFix::AddPackage {
                    package: pkg.to_string(),
                    label_fr: format!("Ajouter \\usepackage{{{pkg}}}"),
                    label_en: format!("Add \\usepackage{{{pkg}}}"),
                    label_ar: format!("إضافة \\usepackage{{{pkg}}}"),
                })
            }
            (Some(cmd), Some(ln)) if suggest_command_typo(cmd).is_some() => {
                let suggested = suggest_command_typo(cmd).unwrap();
                Some(QuickFix::ReplaceOnLine {
                    line: ln,
                    find: format!("\\{cmd}"),
                    replace: format!("\\{suggested}"),
                    label_fr: format!("Corriger en \\{suggested}"),
                    label_en: format!("Replace with \\{suggested}"),
                    label_ar: format!("تصحيح إلى \\{suggested}"),
                })
            }
            _ => None,
        };
        let cmd_display = bad_cmd
            .as_deref()
            .map(|c| format!("`\\{c}`"))
            .unwrap_or_else(|| "cette commande".to_string());
        let cmd_display_ar = bad_cmd
            .as_deref()
            .map(|c| format!("`\\{c}`"))
            .unwrap_or_else(|| "هذا الأمر".to_string());

        return Some(LatexDiagnostic {
            code: "UNDEFINED_CONTROL_SEQUENCE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: format!("Commande LaTeX inconnue : {cmd_display}"),
            explanation_fr: "Vérifiez l'orthographe de la commande ou chargez le paquet qui la définit dans le préambule.".to_string(),
            title_en: format!("Unknown LaTeX command: {cmd_display}"),
            explanation_en: "Check the spelling of the command or load the package that defines it in the preamble.".to_string(),
            title_ar: format!("أمر LaTeX غير معروف: {cmd_display_ar}"),
            explanation_ar: "تحقّق من تهجئة الأمر أو أضف الحزمة التي تعرّفه في ديباجة المستند.".to_string(),
            fix,
        });
    }

    // Règle 1b : Exécution de code externe requise (`-shell-escape` : `minted`, `svg`, `gnuplot`)
    if (err_msg.contains("-shell-escape")
        || context.contains("-shell-escape")
        || err_msg.contains("shell escape"))
        && (err_msg.contains("must invoke")
            || context.contains("must invoke")
            || err_msg.contains("Package minted")
            || err_msg.contains("Package svg")
            || err_msg.contains("gnuplot")
            || err_msg.contains("shell escape"))
    {
        return Some(LatexDiagnostic {
            code: "SHELL_ESCAPE_REQUIRED".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Option `-shell-escape` requise pour ce paquet (`minted` / `svg`)".to_string(),
            explanation_fr: "Ce document utilise un paquet qui exécute un programme externe. Pour des raisons de sécurité, `-shell-escape` est désactivé par défaut : activez-le pour ce projet dans le panneau ⚙ TeX Live / MiKTeX.".to_string(),
            title_en: "`-shell-escape` option required by this package (`minted` / `svg`)".to_string(),
            explanation_en: "This document uses a package that invokes an external program. For security, `-shell-escape` is disabled by default: enable it for this project in the ⚙ TeX Live / MiKTeX settings panel.".to_string(),
            title_ar: "يتطلّب هذا المستند تفعيل خيار `-shell-escape` (`minted` / `svg`)".to_string(),
            explanation_ar: "تستخدم هذه الحزمة برنامجاً خارجياً. لأسباب أمنية يكون `-shell-escape` معطّلاً افتراضياً: يمكنك تفعيله لهذا المشروع من لوحة ⚙ TeX Live / MiKTeX.".to_string(),
            fix: None,
        });
    }

    // Règle 2 : Fichier `.sty` / `.cls` manquant (`File 'xxx.sty' not found`)
    if err_msg.contains("File `") && err_msg.contains("' not found")
        && (err_msg.contains(".sty'") || err_msg.contains(".cls'"))
    {
        let file_name = extract_between(err_msg, "File `", "' not found").unwrap_or("paquet.sty");
        let cmd = format!("sudo apt install texlive-latex-extra   # ou : tlmgr install {}", file_name.trim_end_matches(".sty").trim_end_matches(".cls"));
        return Some(LatexDiagnostic {
            code: "MISSING_PACKAGE_FILE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: format!("Paquet LaTeX manquant sur l'ordinateur : {file_name}"),
            explanation_fr: format!("Le fichier `{file_name}` n'est pas installé dans votre distribution TeX Live / MiKTeX."),
            title_en: format!("Missing LaTeX package on system: {file_name}"),
            explanation_en: format!("The package file `{file_name}` is not installed in your TeX Live / MiKTeX distribution."),
            title_ar: format!("حزمة LaTeX مفقودة على النظام: {file_name}"),
            explanation_ar: format!("الملف `{file_name}` غير مثبّت في توزيعة TeX Live / MiKTeX على جهازك."),
            fix: Some(QuickFix::InstallPackageHint {
                sty_name: file_name.to_string(),
                command: cmd,
                label_fr: "Copier la commande d'installation".to_string(),
                label_en: "Copy install command".to_string(),
                label_ar: "نسخ أمر التثبيت".to_string(),
            }),
        });
    }

    // Règle 3 : Fichier LaTeX ou image introuvable (`File 'X' not found` / `Unable to load picture`)
    if (err_msg.contains("pdftex.def Error: File") && err_msg.contains("not found"))
        || err_msg.contains("Unable to load picture or PDF file")
        || (err_msg.contains("LaTeX Error: File `") && err_msg.contains("' not found"))
    {
        let missing = extract_between(err_msg, "File `", "' not found")
            .or_else(|| extract_between(err_msg, "file '", "'"))
            .unwrap_or("fichier");
        let lower = missing.to_ascii_lowercase();
        let is_tex_file = [
            ".tex", ".sty", ".cls", ".bib", ".bst", ".def", ".cfg", ".clo", ".fd",
        ]
        .iter()
        .any(|ext| lower.ends_with(ext));
        if is_tex_file {
            return Some(LatexDiagnostic {
                code: "MISSING_TEX_FILE".to_string(),
                severity: DiagnosticSeverity::Error,
                line: line_opt,
                raw_message: err_msg.to_string(),
                title_fr: format!("Fichier LaTeX introuvable : {missing}"),
                explanation_fr: "Vérifiez que ce fichier existe à ce chemin relatif ou réappliquez le thème / la page de garde depuis Wathiqa.".to_string(),
                title_en: format!("LaTeX file not found: {missing}"),
                explanation_en: "Verify that this file exists at the relative path from your `.tex` document, or re-apply the theme / cover page in Wathiqa.".to_string(),
                title_ar: format!("ملف LaTeX غير موجود: {missing}"),
                explanation_ar: "تحقّق من وجود هذا الملف في المسار النسبي لمستند `.tex`، أو أعد تطبيق السمة / صفحة الغلاف من وثيقة.".to_string(),
                fix: None,
            });
        }
        return Some(LatexDiagnostic {
            code: "MISSING_IMAGE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: format!("Image introuvable : {missing}"),
            explanation_fr: "Vérifiez le chemin et l'extension du fichier image par rapport au dossier de votre document `.tex`.".to_string(),
            title_en: format!("Image file not found: {missing}"),
            explanation_en: "Verify that the image file exists at this relative path from your `.tex` document.".to_string(),
            title_ar: format!("ملف الصورة غير موجود: {missing}"),
            explanation_ar: "تحقّق من مسار ملف الصورة وامتداده بالنسبة لمجلد مستند `.tex`.".to_string(),
            fix: None,
        });
    }

    // Règle 4 : Environnement non fermé ou mal apparié (`\begin{X} ... ended by \end{Y}`)
    if err_msg.contains("\\begin{") && err_msg.contains("ended by \\end{") {
        let opened = extract_between(err_msg, "\\begin{", "}").unwrap_or("env");
        let open_line = extract_input_line_from_msg(err_msg);
        let target_ln = line_opt.unwrap_or(1);
        let fix = Some(QuickFix::InsertLineAfter {
            line: target_ln.saturating_sub(1),
            text: format!("\\end{{{opened}}}"),
            label_fr: format!("Insérer \\end{{{opened}}} avant cette ligne"),
            label_en: format!("Insert \\end{{{opened}}} before this line"),
            label_ar: format!("إدراج \\end{{{opened}}} قبل هذا السطر"),
        });
        return Some(LatexDiagnostic {
            code: "MISMATCHED_ENVIRONMENT".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt.or(open_line),
            raw_message: err_msg.to_string(),
            title_fr: format!("Environnement `\\begin{{{opened}}}` non fermé"),
            explanation_fr: format!("Vous avez ouvert `\\begin{{{opened}}}` sans son `\\end{{{opened}}}` correspondant."),
            title_en: format!("Unclosed environment `\\begin{{{opened}}}`"),
            explanation_en: format!("`\\begin{{{opened}}}` was opened without a matching `\\end{{{opened}}}`."),
            title_ar: format!("بيئة `\\begin{{{opened}}}` غير مغلقة"),
            explanation_ar: format!("تم فتح `\\begin{{{opened}}}` دون إغلاقها بالأمر المطابق `\\end{{{opened}}}`."),
            fix,
        });
    }

    // Règle 5 : Environnement inconnu (`Environment X undefined`)
    if err_msg.contains("Environment ") && err_msg.contains(" undefined") {
        let env_name = extract_between(err_msg, "Environment ", " undefined").unwrap_or("env");
        let fix = package_for_environment(env_name).map(|pkg| QuickFix::AddPackage {
            package: pkg.to_string(),
            label_fr: format!("Ajouter \\usepackage{{{pkg}}}"),
            label_en: format!("Add \\usepackage{{{pkg}}}"),
            label_ar: format!("إضافة \\usepackage{{{pkg}}}"),
        });
        return Some(LatexDiagnostic {
            code: "UNDEFINED_ENVIRONMENT".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: format!("Environnement inconnu : `{env_name}`"),
            explanation_fr: "Cet environnement nécessite un paquet dans le préambule ou contient une faute de frappe.".to_string(),
            title_en: format!("Undefined environment: `{env_name}`"),
            explanation_en: "This environment requires a package in your preamble or has a typo in its name.".to_string(),
            title_ar: format!("بيئة غير معرّفة: `{env_name}`"),
            explanation_ar: "تتطلّب هذه البيئة تحميل حزمة في الديباجة أو تحتوي على خطأ إملائي في اسمها.".to_string(),
            fix,
        });
    }

    // Règle 6 : Accolade fermante manquante (`Missing } inserted` ou `Runaway argument` / `File ended while scanning use of`)
    if err_msg.contains("Missing } inserted")
        || err_msg.contains("File ended while scanning use of")
        || err_msg.starts_with("Runaway argument?")
    {
        let fix = line_opt.map(|ln| QuickFix::AppendToLine {
            line: ln,
            suffix: "}".to_string(),
            label_fr: "Ajouter l'accolade fermante `}`".to_string(),
            label_en: "Append missing `}`".to_string(),
            label_ar: "إضافة القوس المغلق `}`".to_string(),
        });
        return Some(LatexDiagnostic {
            code: "MISSING_CLOSE_BRACE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Accolade fermante `}` manquante".to_string(),
            explanation_fr: "Une commande ou un groupe ouvert par `{` n'a pas été refermé par `}`.".to_string(),
            title_en: "Missing closing brace `}`".to_string(),
            explanation_en: "A command argument or group opened with `{` was never closed with `}`.".to_string(),
            title_ar: "قوس حاصرة مغلق `}` مفقود".to_string(),
            explanation_ar: "تم فتح مجموعة أو معامل أمر بالقوس `{` دون إغلاقه بالقوس `}`.".to_string(),
            fix,
        });
    }

    // Règle 7 : Accolade ouvrante manquante (`Missing { inserted`)
    if err_msg.contains("Missing { inserted") {
        return Some(LatexDiagnostic {
            code: "MISSING_OPEN_BRACE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Accolade ouvrante `{` manquante".to_string(),
            explanation_fr: "Une commande attend un argument entouré d'accolades `{...}`.".to_string(),
            title_en: "Missing opening brace `{`".to_string(),
            explanation_en: "A command expects its argument wrapped in `{...}`.".to_string(),
            title_ar: "قوس حاصرة مفتوح `{` مفقود".to_string(),
            explanation_ar: "ينتظر هذا الأمر معاملاً محاطاً بأقواس `{...}`.".to_string(),
            fix: None,
        });
    }

    // Règle 8 : Accolade `}` en trop (`Too many }'s` ou `Extra }, or forgotten $`)
    if err_msg.contains("Too many }'s") || err_msg.contains("Extra }, or forgotten $") {
        let fix = source_line_at(src_lines, line_opt).and_then(|(ln, text)| {
            let opens = text.chars().filter(|&c| c == '{').count();
            let closes = text.chars().filter(|&c| c == '}').count();
            if closes > opens {
                Some(QuickFix::ReplaceOnLine {
                    line: ln,
                    find: "}".to_string(),
                    replace: "".to_string(),
                    label_fr: "Supprimer une accolade `}` en trop".to_string(),
                    label_en: "Remove extra `}`".to_string(),
                    label_ar: "حذف القوس `}` الزائد".to_string(),
                })
            } else if text.chars().filter(|&c| c == '$').count() % 2 == 1 {
                Some(QuickFix::AppendToLine {
                    line: ln,
                    suffix: "$".to_string(),
                    label_fr: "Fermer la formule avec `$`".to_string(),
                    label_en: "Close math mode with `$`".to_string(),
                    label_ar: "إغلاق المعادلة برمز `$`".to_string(),
                })
            } else {
                None
            }
        });
        return Some(LatexDiagnostic {
            code: "EXTRA_CLOSE_BRACE".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Accolade `}` en trop ou `$` oublié".to_string(),
            explanation_fr: "Il y a une accolade fermante `}` sans `{` correspondant, ou un `$` mathématique non refermé.".to_string(),
            title_en: "Extra closing brace `}` or forgotten `$`".to_string(),
            explanation_en: "There is an unmatched `}` or an unclosed inline math `$`.".to_string(),
            title_ar: "قوس `}` زائد أو نسيان إغلاق `$`".to_string(),
            explanation_ar: "يوجد قوس إغلاق `}` دون قوس فتح `{` مقابل، أو علامة رياضيات `$` غير مغلقة.".to_string(),
            fix,
        });
    }

    // Règle 9 : Mode mathématique `$` manquant ou `_` / `^` hors maths (`Missing $ inserted`)
    if err_msg.contains("Missing $ inserted") {
        let fix = source_line_at(src_lines, line_opt).and_then(|(ln, text)| {
            let dollar_count = text.chars().filter(|&c| c == '$').count();
            if dollar_count % 2 == 1 {
                Some(QuickFix::AppendToLine {
                    line: ln,
                    suffix: "$".to_string(),
                    label_fr: "Fermer la formule avec `$` en fin de ligne".to_string(),
                    label_en: "Append closing `$` at end of line".to_string(),
                    label_ar: "إغلاق الصيغة برمز `$` في نهاية السطر".to_string(),
                })
            } else if dollar_count == 0 && text.contains('_') && !text.contains("\\_") {
                Some(QuickFix::ReplaceOnLine {
                    line: ln,
                    find: "_".to_string(),
                    replace: "\\_".to_string(),
                    label_fr: "Échapper `_` en `\\_` (texte hors maths)".to_string(),
                    label_en: "Escape `_` as `\\_` in text".to_string(),
                    label_ar: "تهريب `_` إلى `\\_` في النص العادي".to_string(),
                })
            } else {
                None
            }
        });
        return Some(LatexDiagnostic {
            code: "MISSING_MATH_DOLLAR".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Symbole mathématique hors d'une formule `$...$` (ou `$` non refermé)".to_string(),
            explanation_fr: "Les caractères `_`, `^` et commandes comme `\\alpha` ou `\\int` doivent être entre `$...$`, ou `_` doit être écrit `\\_` dans du texte.".to_string(),
            title_en: "Math symbol outside `$...$` (or unclosed `$`)".to_string(),
            explanation_en: "Characters like `_`, `^`, or math commands must be inside `$...$`, or escaped as `\\_` in normal text.".to_string(),
            title_ar: "رمز رياضي خارج صيغة `$...$` (أو `$` غير مغلقة)".to_string(),
            explanation_ar: "يجب وضع المحارف `_` و`^` والأوامر مثل `\\alpha` أو `\\int` داخل `$...$`، أو كتابة `\\_` في النص العادي.".to_string(),
            fix,
        });
    }

    // Règle 10 : Caractère `&` hors tableau (`Misplaced alignment tab character &`)
    if err_msg.contains("Misplaced alignment tab character &") {
        let fix = source_line_at(src_lines, line_opt).and_then(|(ln, text)| {
            text.contains('&').then(|| QuickFix::ReplaceOnLine {
                line: ln,
                find: "&".to_string(),
                replace: "\\&".to_string(),
                label_fr: "Échapper `&` en `\\&`".to_string(),
                label_en: "Escape `&` as `\\&`".to_string(),
                label_ar: "تهريب `&` إلى `\\&`".to_string(),
            })
        });
        return Some(LatexDiagnostic {
            code: "MISPLACED_AMPERSAND".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Caractère `&` utilisé dans du texte normal".to_string(),
            explanation_fr: "En LaTeX, `&` sert à séparer les colonnes d'un tableau. Pour afficher l'esperluette, écrivez `\\&`.".to_string(),
            title_en: "Unescaped `&` in normal text".to_string(),
            explanation_en: "In LaTeX, `&` separates table columns. Write `\\&` to print an ampersand.".to_string(),
            title_ar: "استخدام الرمز `&` في نص عادي".to_string(),
            explanation_ar: "يُستخدم `&` في LaTeX للفصل بين أعمدة الجداول. لطباعة الرمز حرفياً اكتب `\\&`.".to_string(),
            fix,
        });
    }

    // Règle 11 : Caractère `#` non échappé (`You can't use 'macro parameter character #'` / `Illegal parameter number`)
    if err_msg.contains("macro parameter character #")
        || err_msg.contains("Illegal parameter number in definition")
    {
        let fix = source_line_at(src_lines, line_opt).and_then(|(ln, text)| {
            (text.contains('#') && !text.contains("\\newcommand")).then(|| QuickFix::ReplaceOnLine {
                line: ln,
                find: "#".to_string(),
                replace: "\\#".to_string(),
                label_fr: "Échapper `#` en `\\#`".to_string(),
                label_en: "Escape `#` as `\\#`".to_string(),
                label_ar: "تهريب `#` إلى `\\#`".to_string(),
            })
        });
        return Some(LatexDiagnostic {
            code: "UNESCAPED_HASH".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Caractère `#` non échappé".to_string(),
            explanation_fr: "Pour afficher le symbole dièse `#` dans le document, écrivez `\\#`.".to_string(),
            title_en: "Unescaped `#` character".to_string(),
            explanation_en: "Write `\\#` to print a literal hash symbol in text.".to_string(),
            title_ar: "رمز `#` غير مسبوق بشرطة مائلة".to_string(),
            explanation_ar: "لطباعة علامة المربع `#` في المستند، اكتب `\\#`.".to_string(),
            fix,
        });
    }

    // Règle 12 : Trop de colonnes dans une ligne de tableau (`Extra alignment tab has been changed to \cr`)
    if err_msg.contains("Extra alignment tab has been changed to \\cr") {
        return Some(LatexDiagnostic {
            code: "EXTRA_TABLE_COLUMN".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Trop de colonnes (`&`) sur cette ligne du tableau".to_string(),
            explanation_fr: "Cette ligne contient plus de séparateurs `&` que le nombre de colonnes déclaré dans `\\begin{tabular}{...}` (ou il manque `\\\\` à la ligne précédente).".to_string(),
            title_en: "Too many `&` columns in table row".to_string(),
            explanation_en: "This row has more `&` separators than declared in `\\begin{tabular}{...}`, or the previous row is missing `\\\\`.".to_string(),
            title_ar: "عدد أعمدة `&` يتجاوز تعريف الجدول".to_string(),
            explanation_ar: "يحتوي هذا الصف على فواصل `&` أكثر مما صُرّح به في `\\begin{tabular}{...}`، أو ينقص `\\\\` في نهاية الصف السابق.".to_string(),
            fix: None,
        });
    }

    // Règle 13 : Saut de ligne `\\` invalide (`There's no line here to end`)
    if err_msg.contains("There's no line here to end") {
        let fix = source_line_at(src_lines, line_opt).and_then(|(ln, text)| {
            text.contains("\\\\").then(|| QuickFix::ReplaceOnLine {
                line: ln,
                find: "\\\\".to_string(),
                replace: "".to_string(),
                label_fr: "Supprimer le `\\\\` superflu".to_string(),
                label_en: "Remove invalid `\\\\`".to_string(),
                label_ar: "حذف `\\\\` الزائد".to_string(),
            })
        });
        return Some(LatexDiagnostic {
            code: "NO_LINE_TO_END".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Saut de ligne `\\\\` placé sur une ligne vide".to_string(),
            explanation_fr: "`\\\\` ne peut pas être utilisé hors d'un paragraphe. Utilisez `\\vspace{1em}` ou `\\medskip` pour espacer verticalement.".to_string(),
            title_en: "Invalid `\\\\` with no text line to break".to_string(),
            explanation_en: "`\\\\` cannot break an empty paragraph. Use `\\medskip` or `\\vspace{1em}` for vertical spacing.".to_string(),
            title_ar: "فاصل السطر `\\\\` موضوع على سطر فارغ".to_string(),
            explanation_ar: "لا يمكن استخدام `\\\\` خارج الفقرة. استخدم `\\medskip` أو `\\vspace{1em}` لإضافة مسافة عمودية.".to_string(),
            fix,
        });
    }

    // Règle 14 : `\begin{document}` manquant (`Missing \begin{document}`)
    if err_msg.contains("Missing \\begin{document}") {
        let fix = line_opt.map(|ln| QuickFix::InsertLineAfter {
            line: ln.saturating_sub(1),
            text: "\\begin{document}".to_string(),
            label_fr: "Insérer \\begin{document}".to_string(),
            label_en: "Insert \\begin{document}".to_string(),
            label_ar: "إدراج \\begin{document}".to_string(),
        });
        return Some(LatexDiagnostic {
            code: "MISSING_BEGIN_DOCUMENT".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Texte écrit avant `\\begin{document}`".to_string(),
            explanation_fr: "Aucun texte imprimable ne peut apparaître dans le préambule avant `\\begin{document}`.".to_string(),
            title_en: "Text placed before `\\begin{document}`".to_string(),
            explanation_en: "Printable text cannot appear in the preamble before `\\begin{document}`.".to_string(),
            title_ar: "نص مكتوب قبل `\\begin{document}`".to_string(),
            explanation_ar: "لا يجوز وضع أي نص للطباعة في الديباجة قبل الأمر `\\begin{document}`.".to_string(),
            fix,
        });
    }

    // Règle 15 : Délimiteur mathématique incohérent (`Bad math environment delimiter` / `Display math should end with $$`)
    if err_msg.contains("Bad math environment delimiter")
        || err_msg.contains("Display math should end with $$")
    {
        return Some(LatexDiagnostic {
            code: "BAD_MATH_DELIMITER".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Délimiteurs d'équation mal appariés (`\\[` et `\\]` ou `$$`)".to_string(),
            explanation_fr: "Vérifiez que chaque `\\[` est bien fermé par `\\]` et chaque `\\(` par `\\)`.".to_string(),
            title_en: "Mismatched math delimiters (`\\[` / `\\]` or `$$`)".to_string(),
            explanation_en: "Ensure every `\\[` closes with `\\]` and every `\\(` closes with `\\)`.".to_string(),
            title_ar: "محدّدات المعادلة غير متطابقة (`\\[` / `\\]` أو `$$`)".to_string(),
            explanation_ar: "تأكّد من إغلاق كل `\\[` بـ `\\]` وكل `\\(` بـ `\\)`.".to_string(),
            fix: None,
        });
    }

    // Règle 16 : Double exposant ou double indice (`Double superscript` / `Double subscript`)
    if err_msg.contains("Double superscript") || err_msg.contains("Double subscript") {
        return Some(LatexDiagnostic {
            code: "DOUBLE_SCRIPT".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Double exposant ou double indice ambigu (ex. `x^2^3`)".to_string(),
            explanation_fr: "Entourez le groupe d'accolades pour lever l'ambiguïté : écrivez `x^{2^3}` ou `{x^2}^3`.".to_string(),
            title_en: "Ambiguous double superscript or subscript".to_string(),
            explanation_en: "Use braces to disambuate, e.g. `x^{2^3}` or `{x^2}^3`.".to_string(),
            title_ar: "أسّ أو دليل مزدوج غامض (مثل `x^2^3`)".to_string(),
            explanation_ar: "أحِط المجموعة بأقواس لرفع اللبس: اكتب مثلاً `x^{2^3}` أو `{x^2}^3`.".to_string(),
            fix: None,
        });
    }

    // Règle 17 : Unité de mesure manquante (`Illegal unit of measure (pt inserted)`)
    if err_msg.contains("Illegal unit of measure") {
        return Some(LatexDiagnostic {
            code: "ILLEGAL_UNIT".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Unité de longueur manquante ou invalide".to_string(),
            explanation_fr: "Les dimensions LaTeX exigent une unité explicite : `cm`, `mm`, `pt`, `em` ou `\\textwidth` (ex. `width=6cm`).".to_string(),
            title_en: "Missing or invalid length unit".to_string(),
            explanation_en: "LaTeX lengths require a unit such as `cm`, `mm`, `pt`, `em`, or `\\textwidth` (e.g. `width=6cm`).".to_string(),
            title_ar: "وحدة قياس مفقودة أو غير صالحة".to_string(),
            explanation_ar: "تتطلّب الأبعاد في LaTeX وحدة صريحة مثل `cm` أو `mm` أو `pt` أو `\\textwidth` (مثال: `width=6cm`).".to_string(),
            fix: None,
        });
    }

    // Règle 18 : `\item` hors d'une liste (`Lonely \item--perhaps a missing list environment`)
    if err_msg.contains("Lonely \\item") {
        return Some(LatexDiagnostic {
            code: "LONELY_ITEM".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "`\\item` utilisé en dehors d'une liste".to_string(),
            explanation_fr: "Placez vos `\\item` à l'intérieur d'un environnement `\\begin{itemize}...\\end{itemize}` ou `\\begin{enumerate}...\\end{enumerate}`.".to_string(),
            title_en: "`\\item` used outside a list environment".to_string(),
            explanation_en: "Wrap `\\item` entries inside `\\begin{itemize}...\\end{itemize}` or `\\begin{enumerate}...\\end{enumerate}`.".to_string(),
            title_ar: "استخدام `\\item` خارج بيئة قائمة".to_string(),
            explanation_ar: "ضع عناصر `\\item` داخل `\\begin{itemize}...\\end{itemize}` أو `\\begin{enumerate}...\\end{enumerate}`.".to_string(),
            fix: None,
        });
    }

    // Règle 19 : Caractère Unicode / Arabe compilé sous `pdflatex` (`Unicode character ... not set up for use with LaTeX`)
    if err_msg.contains("Unicode character")
        && (err_msg.contains("not set up for use with LaTeX")
            || context.contains("not set up for use with LaTeX"))
    {
        return Some(LatexDiagnostic {
            code: "UNICODE_NEEDS_LUALATEX".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Caractère Unicode ou arabe incompatible avec `pdflatex`".to_string(),
            explanation_fr: "Passez au moteur moderne `LuaLaTeX` pour prendre en charge nativement l'arabe et tous les caractères Unicode.".to_string(),
            title_en: "Unicode / Arabic character requires `LuaLaTeX`".to_string(),
            explanation_en: "Switch to `LuaLaTeX` for native UTF-8, OpenType fonts, and Arabic support.".to_string(),
            title_ar: "محرف عربي أو يونيكود غير متوافق مع `pdflatex`".to_string(),
            explanation_ar: "انتقل إلى المحرّك الحديث `LuaLaTeX` لدعم اللغة العربية وخطوط OpenType ويونيكود بشكل أصلي.".to_string(),
            fix: Some(QuickFix::SetMagicEngine {
                engine: "lualatex".to_string(),
                label_fr: "Passer le document sous LuaLaTeX".to_string(),
                label_en: "Switch document to LuaLaTeX".to_string(),
                label_ar: "تحويل المستند إلى LuaLaTeX".to_string(),
            }),
        });
    }

    // Règle 20 : `fontspec` compilé sous `pdflatex` (`cannot-use-pdftex` / `fontspec requires either XeTeX or LuaTeX`)
    if err_msg.contains("cannot-use-pdftex")
        || context.contains("The fontspec package requires either XeTeX or LuaTeX")
    {
        return Some(LatexDiagnostic {
            code: "FONTSPEC_NEEDS_LUALATEX".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Le paquet `fontspec` nécessite `LuaLaTeX` ou `XeLaTeX`".to_string(),
            explanation_fr: "`pdflatex` ne gère pas les polices système `fontspec`. Basculez le moteur sur `LuaLaTeX`.".to_string(),
            title_en: "`fontspec` requires `LuaLaTeX` or `XeLaTeX`".to_string(),
            explanation_en: "`pdflatex` cannot load system OpenType fonts with `fontspec`. Switch to `LuaLaTeX`.".to_string(),
            title_ar: "حزمة `fontspec` تتطلّب `LuaLaTeX` أو `XeLaTeX`".to_string(),
            explanation_ar: "لا يدعم `pdflatex` خطوط النظام عبر `fontspec`. بدّل المحرّك إلى `LuaLaTeX`.".to_string(),
            fix: Some(QuickFix::SetMagicEngine {
                engine: "lualatex".to_string(),
                label_fr: "Configurer `% !TEX program = lualatex`".to_string(),
                label_en: "Set `% !TEX program = lualatex`".to_string(),
                label_ar: "ضبط `% !TEX program = lualatex`".to_string(),
            }),
        });
    }

    // Règle 21 : Police système introuvable (`Font ... not loadable` / `cannot be found`)
    if (err_msg.contains("Font ") && err_msg.contains("not loadable"))
        || err_msg.contains("The font \"") && err_msg.contains("cannot be found")
    {
        return Some(LatexDiagnostic {
            code: "FONT_NOT_FOUND".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Police de caractères introuvable sur le système".to_string(),
            explanation_fr: "Le nom de police demandé dans `\\setmainfont` ou `\\babelfont` n'est pas installé sur votre machine.".to_string(),
            title_en: "System font not found".to_string(),
            explanation_en: "The font family requested in `\\setmainfont` or `\\babelfont` is not installed on this computer.".to_string(),
            title_ar: "تعذّر العثور على الخط المطلوب في النظام".to_string(),
            explanation_ar: "عائلة الخط المحدّدة في `\\setmainfont` أو `\\babelfont` غير مثبّتة على جهازك.".to_string(),
            fix: None,
        });
    }

    // Règle 22 : Conflit d'options de paquet (`Option clash for package`)
    if err_msg.contains("Option clash for package") {
        return Some(LatexDiagnostic {
            code: "OPTION_CLASH".to_string(),
            severity: DiagnosticSeverity::Error,
            line: line_opt,
            raw_message: err_msg.to_string(),
            title_fr: "Conflit d'options sur un paquet déjà chargé".to_string(),
            explanation_fr: "Ce paquet est chargé deux fois avec des options différentes. Fusionnez les options dans un seul `\\usepackage[...]{...}` plus haut dans le préambule.".to_string(),
            title_en: "Package loaded twice with conflicting options".to_string(),
            explanation_en: "This package was already loaded earlier with different options. Merge options into the first `\\usepackage` call.".to_string(),
            title_ar: "تعارض خيارات لحزمة مُحمّلة مسبقاً".to_string(),
            explanation_ar: "تم تحميل هذه الحزمة مرتين بخيارات مختلفة. ادمج جميع الخيارات في أوّل استدعاء لـ `\\usepackage[...]{...}`.".to_string(),
            fix: None,
        });
    }

    // Repli générique lisible pour toute autre erreur TeX
    Some(LatexDiagnostic {
        code: "GENERIC_TEX_ERROR".to_string(),
        severity: DiagnosticSeverity::Error,
        line: line_opt,
        raw_message: err_msg.to_string(),
        title_fr: format!("Erreur LaTeX : {err_msg}"),
        explanation_fr: "Consultez la ligne indiquée pour vérifier la syntaxe de la commande ou de ses accolades.".to_string(),
        title_en: format!("LaTeX error: {err_msg}"),
        explanation_en: "Inspect the highlighted line to verify command syntax and braces.".to_string(),
        title_ar: format!("خطأ LaTeX: {err_msg}"),
        explanation_ar: "راجع السطر المشار إليه للتحقّق من صيغة الأمر وتوازن الأقواس.".to_string(),
        fix: None,
    })
}

fn extract_undefined_command(context: &str) -> Option<String> {
    // Dans le `.log` TeX, la commande fautive est le dernier `\mot` de la ligne `l.<N> ...\mot`
    for line in context.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("l.") {
            if let Some(bs_pos) = trimmed.rfind('\\') {
                let cmd: String = trimmed[bs_pos + 1..]
                    .chars()
                    .take_while(|c| c.is_ascii_alphabetic() || *c == '@')
                    .collect();
                if !cmd.is_empty() {
                    return Some(cmd);
                }
            }
        }
    }
    None
}

fn extract_between<'a>(text: &'a str, start_pat: &str, end_pat: &str) -> Option<&'a str> {
    let s = text.find(start_pat)? + start_pat.len();
    let rest = &text[s..];
    let e = rest.find(end_pat)?;
    Some(&rest[..e])
}

fn extract_input_line_from_msg(msg: &str) -> Option<usize> {
    let pos = msg.find("on input line ")?;
    let after = &msg[pos + 14..];
    let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<usize>().ok()
}

/// Applique chirurgicalement un `QuickFix` sur le texte `.tex` en ne modifiant que la ligne concernée.
pub fn apply_quick_fix(source: &str, fix: &QuickFix) -> String {
    let had_trailing_newline = source.ends_with('\n');
    let mut lines: Vec<String> = source.lines().map(str::to_string).collect();

    match fix {
        QuickFix::AddPackage { package, .. } => {
            let pkg_line = format!("\\usepackage{{{package}}}");
            if !lines.iter().any(|l| l.contains(&pkg_line)) {
                let insert_idx = lines
                    .iter()
                    .position(|l| l.contains("\\begin{document}"))
                    .unwrap_or(lines.len());
                lines.insert(insert_idx, pkg_line);
            }
        }
        QuickFix::ReplaceOnLine {
            line,
            find,
            replace,
            ..
        } => {
            if *line >= 1 && *line <= lines.len() {
                let current = &lines[*line - 1];
                lines[*line - 1] = current.replacen(find, replace, 1);
            }
        }
        QuickFix::AppendToLine { line, suffix, .. } => {
            if *line >= 1 && *line <= lines.len() {
                lines[*line - 1].push_str(suffix);
            }
        }
        QuickFix::InsertLineAfter { line, text, .. } => {
            let idx = (*line).min(lines.len());
            lines.insert(idx, text.clone());
        }
        QuickFix::SetMagicEngine { engine, .. } => {
            let directive = format!("% !TEX program = {engine}");
            if let Some(first) = lines.first_mut() {
                if first.trim_start().to_ascii_lowercase().contains("!tex")
                    && first.to_ascii_lowercase().contains("program")
                {
                    *first = directive;
                } else {
                    lines.insert(0, directive);
                }
            } else {
                lines.push(directive);
            }
        }
        QuickFix::InstallPackageHint { .. } => {}
    }

    let mut out = lines.join("\n");
    if had_trailing_newline && !out.ends_with('\n') {
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::compiler::{CompileMode, CompileRequest, CompileStatus, CompilerManager, EngineChoice};

    #[test]
    fn parses_real_tex_logs_and_one_click_fixes_compile_cleanly() {
        let manager = CompilerManager::new();

        // Cas 1 : vrai journal `.log` TeX Live sur commande `\toprule` sans `\usepackage{booktabs}`
        let broken_pkg = "\\documentclass{article}\n\\begin{document}\n\\begin{tabular}{ll}\n\\toprule\nA & B \\\\\n\\end{tabular}\n\\end{document}\n";
        let res1 = manager
            .compile(CompileRequest {
                path: None,
                content: broken_pkg.to_string(),
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res1.status, CompileStatus::Partial);
        assert!(res1.pdf_path.is_some());
        let log1 = std::fs::read_to_string(res1.log_path.unwrap()).unwrap();
        let diags1 = parse_latex_log(&log1, broken_pkg);
        assert!(!diags1.is_empty());
        assert_eq!(diags1[0].code, "UNDEFINED_CONTROL_SEQUENCE");
        let fix1 = diags1[0].fix.as_ref().expect("correctif AddPackage proposé");
        assert!(matches!(fix1, QuickFix::AddPackage { package, .. } if package == "booktabs"));

        // Appliquer le correctif 1-clic -> DOIT compiler sans erreur !
        let healed1 = apply_quick_fix(broken_pkg, fix1);
        let res1_fixed = manager
            .compile(CompileRequest {
                path: None,
                content: healed1,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res1_fixed.status, CompileStatus::Success);

        // Cas 2 : vrai journal `.log` TeX Live sur environnement `\begin{itemize}` non fermé
        let broken_env = "\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\item Premier point\n\\end{document}\n";
        let res2 = manager
            .compile(CompileRequest {
                path: None,
                content: broken_env.to_string(),
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        let log2 = std::fs::read_to_string(res2.log_path.unwrap()).unwrap();
        let diags2 = parse_latex_log(&log2, broken_env);
        let env_diag = diags2
            .iter()
            .find(|d| d.code == "MISMATCHED_ENVIRONMENT")
            .expect("erreur environnement non fermé détectée même si la ligne du .log est coupée à 79 col");
        let fix2 = env_diag.fix.as_ref().unwrap();
        let healed2 = apply_quick_fix(broken_env, fix2);
        let res2_fixed = manager
            .compile(CompileRequest {
                path: None,
                content: healed2,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res2_fixed.status, CompileStatus::Success);

        // Cas 3 : vrai journal `.log` sur `_` non échappé hors maths (`Missing $ inserted`)
        let broken_underscore = "\\documentclass{article}\n\\begin{document}\nLe fichier rapport_final est pret.\n\\end{document}\n";
        let res3 = manager
            .compile(CompileRequest {
                path: None,
                content: broken_underscore.to_string(),
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        let log3 = std::fs::read_to_string(res3.log_path.unwrap()).unwrap();
        let diags3 = parse_latex_log(&log3, broken_underscore);
        let math_diag = diags3
            .iter()
            .find(|d| d.code == "MISSING_MATH_DOLLAR")
            .expect("Missing $ détecté");
        let healed3 = apply_quick_fix(broken_underscore, math_diag.fix.as_ref().unwrap());
        let res3_fixed = manager
            .compile(CompileRequest {
                path: None,
                content: healed3,
                engine_choice: EngineChoice::PdfLatex,
                mode: CompileMode::Full,
                cursor_line: None,
                ephemeral_theme_tex: None,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res3_fixed.status, CompileStatus::Success);
    }

    #[test]
    fn covers_missing_package_sty_brace_ampersand_typo_and_unicode_diagnostics() {
        // Fichier .sty introuvable
        let sty_log = "! LaTeX Error: File `superpaquetinexistant.sty' not found.\n\nType X to quit or <RETURN> to proceed,\nl.4 \\usepackage{superpaquetinexistant}\n";
        let d_sty = parse_latex_log(sty_log, "\\documentclass{article}\n\n\n\\usepackage{superpaquetinexistant}\n");
        assert_eq!(d_sty[0].code, "MISSING_PACKAGE_FILE");
        assert_eq!(d_sty[0].line, Some(4));
        assert!(matches!(d_sty[0].fix, Some(QuickFix::InstallPackageHint { .. })));

        // Faute de frappe `\sectoin` -> suggère `\section`
        let typo_src = "\\documentclass{article}\n\\begin{document}\n\\sectoin{Intro}\n\\end{document}\n";
        let typo_log = "./job.tex:3: Undefined control sequence.\nl.3 \\sectoin\n            {Intro}\n";
        let d_typo = parse_latex_log(typo_log, typo_src);
        assert_eq!(d_typo[0].code, "UNDEFINED_CONTROL_SEQUENCE");
        let fixed_typo = apply_quick_fix(typo_src, d_typo[0].fix.as_ref().unwrap());
        assert!(fixed_typo.contains("\\section{Intro}"));

        // Esperluette `&` hors tableau + Unicode sous pdflatex + Image manquante + Accolade manquante
        let amp_src = "Recherche & Développement\n";
        let amp_log = "./job.tex:1: Misplaced alignment tab character &.\nl.1 Recherche &\n";
        let d_amp = parse_latex_log(amp_log, amp_src);
        assert_eq!(d_amp[0].code, "MISPLACED_AMPERSAND");
        assert_eq!(apply_quick_fix(amp_src, d_amp[0].fix.as_ref().unwrap()), "Recherche \\& Développement\n");

        let uni_log = "! Package inputenc Error: Unicode character م (U+0645)\n(inputenc)                not set up for use with LaTeX.\nl.5 مرحبا\n";
        let d_uni = parse_latex_log(uni_log, "\\documentclass{article}\n\\begin{document}\n\n\nمرحبا\n\\end{document}\n");
        assert_eq!(d_uni[0].code, "UNICODE_NEEDS_LUALATEX");

        let img_log = "./job.tex:8: LaTeX Error: File `logo_absent.png' not found.\n";
        let d_img = parse_latex_log(img_log, "");
        assert_eq!(d_img[0].code, "MISSING_IMAGE");
        assert_eq!(d_img[0].line, Some(8));
    }

    fn has_arabic_letters(s: &str) -> bool {
        s.chars().any(|c| ('\u{0600}'..='\u{06FF}').contains(&c))
    }

    #[test]
    fn all_22_diagnostic_rules_have_arabic_translations() {
        let samples: Vec<(&str, &str, &str)> = vec![
            (
                "UNDEFINED_CONTROL_SEQUENCE",
                "./job.tex:2: Undefined control sequence.\nl.2 \\toprule\n",
                "\\documentclass{article}\n\\toprule\n",
            ),
            (
                "MISSING_PACKAGE_FILE",
                "! LaTeX Error: File `foo.sty' not found.\n",
                "\\usepackage{foo}\n",
            ),
            (
                "MISSING_IMAGE",
                "! pdftex.def Error: File `photo.png' not found.\n",
                "",
            ),
            (
                "MISMATCHED_ENVIRONMENT",
                "! LaTeX Error: \\begin{itemize} on input line 3 ended by \\end{document}.\n",
                "",
            ),
            (
                "UNDEFINED_ENVIRONMENT",
                "! LaTeX Error: Environment tikzpicture undefined.\n",
                "",
            ),
            (
                "MISSING_CLOSE_BRACE",
                "./job.tex:4: Missing } inserted.\n",
                "",
            ),
            (
                "MISSING_OPEN_BRACE",
                "./job.tex:4: Missing { inserted.\n",
                "",
            ),
            (
                "EXTRA_CLOSE_BRACE",
                "./job.tex:1: Too many }'s.\n",
                "Bonjour}\n",
            ),
            (
                "MISSING_MATH_DOLLAR",
                "./job.tex:1: Missing $ inserted.\n",
                "rapport_final\n",
            ),
            (
                "MISPLACED_AMPERSAND",
                "./job.tex:1: Misplaced alignment tab character &.\n",
                "A & B\n",
            ),
            (
                "UNESCAPED_HASH",
                "./job.tex:1: You can't use 'macro parameter character #' in horizontal mode.\n",
                "Code #1\n",
            ),
            (
                "EXTRA_TABLE_COLUMN",
                "./job.tex:5: Extra alignment tab has been changed to \\cr.\n",
                "",
            ),
            (
                "NO_LINE_TO_END",
                "! LaTeX Error: There's no line here to end.\nl.1 \\\\\n",
                "\\\\\n",
            ),
            (
                "MISSING_BEGIN_DOCUMENT",
                "! LaTeX Error: Missing \\begin{document}.\n",
                "",
            ),
            (
                "BAD_MATH_DELIMITER",
                "! LaTeX Error: Bad math environment delimiter.\n",
                "",
            ),
            (
                "DOUBLE_SCRIPT",
                "! Double superscript.\nl.2 $x^2^3$\n",
                "",
            ),
            (
                "ILLEGAL_UNIT",
                "! Illegal unit of measure (pt inserted).\n",
                "",
            ),
            (
                "LONELY_ITEM",
                "! LaTeX Error: Lonely \\item--perhaps a missing list environment.\n",
                "",
            ),
            (
                "UNICODE_NEEDS_LUALATEX",
                "! Package inputenc Error: Unicode character م (U+0645)\n(inputenc) not set up for use with LaTeX.\n",
                "",
            ),
            (
                "FONTSPEC_NEEDS_LUALATEX",
                "! Fatal fontspec error: \"cannot-use-pdftex\"\n",
                "",
            ),
            (
                "FONT_NOT_FOUND",
                "! Font TU/Foo/m/n/10=Foo at 10pt not loadable: Metric (TFM) file not found.\n",
                "",
            ),
            (
                "OPTION_CLASH",
                "! LaTeX Error: Option clash for package xcolor.\n",
                "",
            ),
            (
                "OVERFULL_HBOX",
                "Overfull \\hbox (12.3pt too wide) in paragraph at lines 10--11\n",
                "",
            ),
            (
                "GENERIC_TEX_ERROR",
                "! Unknown internal breakdown.\n",
                "",
            ),
        ];

        for (expected_code, log, src) in samples {
            let diags = parse_latex_log(log, src);
            assert!(
                !diags.is_empty(),
                "Diagnostic manquant pour règle {expected_code}"
            );
            let d = &diags[0];
            assert_eq!(d.code, expected_code);
            assert!(
                !d.title_ar.trim().is_empty() && has_arabic_letters(&d.title_ar),
                "title_ar invalide pour {expected_code}: {}",
                d.title_ar
            );
            assert!(
                !d.explanation_ar.trim().is_empty() && has_arabic_letters(&d.explanation_ar),
                "explanation_ar invalide pour {expected_code}: {}",
                d.explanation_ar
            );
            if let Some(ref fix) = d.fix {
                let lbl_ar = match fix {
                    QuickFix::AddPackage { label_ar, .. }
                    | QuickFix::ReplaceOnLine { label_ar, .. }
                    | QuickFix::AppendToLine { label_ar, .. }
                    | QuickFix::InsertLineAfter { label_ar, .. }
                    | QuickFix::SetMagicEngine { label_ar, .. }
                    | QuickFix::InstallPackageHint { label_ar, .. } => label_ar,
                };
                assert!(
                    !lbl_ar.trim().is_empty() && has_arabic_letters(lbl_ar),
                    "label_ar invalide pour {expected_code}: {lbl_ar}"
                );
            }
        }
    }

    #[test]
    fn detects_shell_escape_required_diagnostic_in_minted_log() {
        let minted_log = "! Package minted Error: You must invoke LaTeX with the -shell-escape flag.\nl.6 \\begin{minted}{rust}\n";
        let diags = parse_latex_log(
            minted_log,
            "\\documentclass{article}\n\\usepackage{minted}\n\\begin{document}\n\n\n\\begin{minted}{rust}\nfn main() {}\n\\end{minted}\n\\end{document}\n",
        );
        assert_eq!(diags[0].code, "SHELL_ESCAPE_REQUIRED");
        assert!(diags[0].title_fr.contains("-shell-escape"));
        assert!(diags[0].title_en.contains("-shell-escape"));
        assert!(has_arabic_letters(&diags[0].title_ar));
        assert!(has_arabic_letters(&diags[0].explanation_ar));
    }

    #[test]
    fn detects_missing_character_glyph_warning() {
        let log_sample = "\
Missing character: There is no س (U+0633) in font [lmroman12-regular]:mapping=tex-text!
Missing character: There is no ش (U+0634) in font [lmroman12-regular]:mapping=tex-text!
";
        let diags = parse_latex_log(log_sample, "\\documentclass{article}\n\\begin{document}\nسش\n\\end{document}\n");
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].code, "MISSING_GLYPH_IN_FONT");
        assert_eq!(diags[0].severity, DiagnosticSeverity::Warning);
        assert!(diags[0].title_fr.contains("Caractère absent"));
        assert!(diags[0].title_en.contains("missing"));
        assert!(has_arabic_letters(&diags[0].title_ar));
        assert!(has_arabic_letters(&diags[0].explanation_ar));
        assert!(diags[0].fix.is_some());
    }

    #[test]
    fn distinguishes_missing_tex_file_from_missing_image() {
        let tex_log = "! LaTeX Error: File `document-pro/document-pro-theme.tex' not found.\nl.26 \\input{document-pro/document-pro-theme.tex}\n";
        let tex_diags = parse_latex_log(tex_log, "\\documentclass{report}\n\\input{document-pro/document-pro-theme.tex}\n");
        assert_eq!(tex_diags[0].code, "MISSING_TEX_FILE");
        assert!(tex_diags[0].title_en.contains("LaTeX file not found"));
        assert!(tex_diags[0].title_fr.contains("Fichier LaTeX introuvable"));
        assert!(has_arabic_letters(&tex_diags[0].title_ar));

        let img_log = "! LaTeX Error: File `logo.png' not found.\nl.5 \\includegraphics{logo.png}\n";
        let img_diags = parse_latex_log(img_log, "\\documentclass{article}\n\\includegraphics{logo.png}\n");
        assert_eq!(img_diags[0].code, "MISSING_IMAGE");
        assert!(img_diags[0].title_en.contains("Image file not found"));
    }
}
