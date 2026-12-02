export type DiagnosticSeverity = "error" | "warning";
export type DiagnosticUiLang = "fr" | "en" | "ar";

export type QuickFix =
  | {
      kind: "add_package";
      package: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    }
  | {
      kind: "replace_on_line";
      line: number;
      find: string;
      replace: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    }
  | {
      kind: "append_to_line";
      line: number;
      suffix: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    }
  | {
      kind: "insert_line_after";
      line: number;
      text: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    }
  | {
      kind: "set_magic_engine";
      engine: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    }
  | {
      kind: "install_package_hint";
      sty_name: string;
      command: string;
      label_fr: string;
      label_en: string;
      label_ar: string;
    };

export interface LatexDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  line: number | null;
  rawMessage: string;
  titleFr: string;
  explanationFr: string;
  titleEn: string;
  explanationEn: string;
  titleAr: string;
  explanationAr: string;
  fix: QuickFix | null;
}

export function getQuickFixLabel(fix: QuickFix, lang: DiagnosticUiLang): string {
  if (lang === "ar") {
    return fix.label_ar;
  }
  return lang === "fr" ? fix.label_fr : fix.label_en;
}

export function getDiagnosticTitle(
  diag: LatexDiagnostic,
  lang: DiagnosticUiLang,
): string {
  if (lang === "ar") {
    return diag.titleAr;
  }
  return lang === "fr" ? diag.titleFr : diag.titleEn;
}

export function getDiagnosticExplanation(
  diag: LatexDiagnostic,
  lang: DiagnosticUiLang,
): string {
  if (lang === "ar") {
    return diag.explanationAr;
  }
  return lang === "fr" ? diag.explanationFr : diag.explanationEn;
}

/**
 * Applique chirurgicalement un correctif automatique sur le code `.tex`
 * sans reformater aucune autre ligne du document.
 */
export function applyQuickFixToSource(source: string, fix: QuickFix): string {
  const hadTrailingNewline = source.endsWith("\n");
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  if (hadTrailingNewline && lines[lines.length - 1] === "") {
    lines.pop();
  }

  switch (fix.kind) {
    case "add_package": {
      const pkgStmt = `\\usepackage{${fix.package}}`;
      if (!lines.some((l) => l.includes(pkgStmt))) {
        const docIdx = lines.findIndex((l) => l.includes("\\begin{document}"));
        const insertAt = docIdx >= 0 ? docIdx : lines.length;
        lines.splice(insertAt, 0, pkgStmt);
      }
      break;
    }
    case "replace_on_line": {
      if (fix.line >= 1 && fix.line <= lines.length) {
        lines[fix.line - 1] = lines[fix.line - 1]!.replace(fix.find, fix.replace);
      }
      break;
    }
    case "append_to_line": {
      if (fix.line >= 1 && fix.line <= lines.length) {
        lines[fix.line - 1] = lines[fix.line - 1]! + fix.suffix;
      }
      break;
    }
    case "insert_line_after": {
      const clampedIdx = Math.max(0, Math.min(fix.line, lines.length));
      lines.splice(clampedIdx, 0, fix.text);
      break;
    }
    case "set_magic_engine": {
      const directive = `% !TEX program = ${fix.engine}`;
      if (
        lines.length > 0 &&
        /^\s*%\s*!tex\s+(?:ts-)?program\s*=/i.test(lines[0]!)
      ) {
        lines[0] = directive;
      } else {
        lines.unshift(directive);
      }
      break;
    }
    case "install_package_hint":
      return source;
  }

  const joined = lines.join("\n");
  return hadTrailingNewline ? `${joined}\n` : joined;
}
