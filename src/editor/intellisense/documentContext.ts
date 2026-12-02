export interface LabelDefinition {
  name: string;
  line: number;
  context: string;
}

export interface BibItemDefinition {
  key: string;
  line: number;
}

export interface CustomCommandDefinition {
  name: string;
  arity: number;
  line: number;
}

export interface DocumentLatexContext {
  loadedPackages: Set<string>;
  labels: LabelDefinition[];
  bibitems: BibItemDefinition[];
  customCommands: CustomCommandDefinition[];
  customEnvironments: string[];
}

export type CompletionTriggerContext =
  | { kind: "usepackage"; from: number; query: string }
  | { kind: "documentclass"; from: number; query: string }
  | { kind: "environment"; tag: "begin" | "end"; from: number; query: string }
  | { kind: "ref"; from: number; query: string }
  | { kind: "cite"; from: number; query: string }
  | { kind: "includegraphics"; from: number; query: string }
  | { kind: "input"; from: number; query: string }
  | { kind: "command"; from: number; query: string };

function findUnescapedCommentIndex(line: string): number {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%") {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && line[j] === "\\") {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) {
        return i;
      }
    }
  }
  return -1;
}

export function stripUnescapedComment(line: string): string {
  const idx = findUnescapedCommentIndex(line);
  return idx === -1 ? line : line.slice(0, idx);
}

export function isInsideComment(lineBeforeCursor: string): boolean {
  return findUnescapedCommentIndex(lineBeforeCursor) !== -1;
}

/**
 * Analyse le document LaTeX ouvert pour en extraire paquets chargés,
 * `\label`, `\bibitem`, macros `\newcommand`/`\DeclareMathOperator` et
 * environnements personnalisés, en ignorant les commentaires `%`.
 */
export function extractDocumentLatexContext(source: string): DocumentLatexContext {
  const loadedPackages = new Set<string>();
  const labels: LabelDefinition[] = [];
  const seenLabels = new Set<string>();
  const bibitems: BibItemDefinition[] = [];
  const seenBibitems = new Set<string>();
  const customCommands: CustomCommandDefinition[] = [];
  const seenCommands = new Set<string>();
  const customEnvironments: string[] = [];
  const seenEnvs = new Set<string>();

  const lines = source.split(/\r?\n/);
  let currentHeadingOrCaption = "";

  const pkgRe = /\\(?:usepackage|RequirePackage)(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/g;
  const headingRe = /\\(?:chapter|section|subsection|subsubsection|caption)\*?(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/;
  const labelRe = /\\label\s*\{([^}\s]+)\}/g;
  const bibitemRe = /\\bibitem(?:\s*\[[^\]]*\])?\s*\{([^}\s]+)\}/g;
  const newCmdRe = /\\(?:(?:re)?newcommand|providecommand)\*?\s*(?:\{\\([A-Za-z@]+)\}|\\([A-Za-z@]+))\s*(?:\[(\d)\])?/g;
  const mathOpRe = /\\DeclareMathOperator\*?\s*\{\\([A-Za-z@]+)\}/g;
  const defRe = /\\def\s*\\([A-Za-z@]+)([^{]*)\{/g;
  const newEnvRe = /\\(?:(?:re)?newenvironment\*?|newtcolorbox(?:\s*\[[^\]]*\])?)\s*\{([^}\s]+)\}/g;

  for (let i = 0; i < lines.length; i++) {
    const code = stripUnescapedComment(lines[i]!);
    if (!code) {
      continue;
    }
    const lineNo = i + 1;

    const hMatch = headingRe.exec(code);
    if (hMatch?.[1]) {
      currentHeadingOrCaption = hMatch[1].trim().slice(0, 48);
    }

    pkgRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pkgRe.exec(code)) !== null) {
      for (const raw of m[1]!.split(",")) {
        const clean = raw.trim();
        if (clean) {
          loadedPackages.add(clean);
        }
      }
    }

    labelRe.lastIndex = 0;
    while ((m = labelRe.exec(code)) !== null) {
      const name = m[1]!.trim();
      if (name && !seenLabels.has(name)) {
        seenLabels.add(name);
        labels.push({
          name,
          line: lineNo,
          context: currentHeadingOrCaption,
        });
      }
    }

    bibitemRe.lastIndex = 0;
    while ((m = bibitemRe.exec(code)) !== null) {
      const key = m[1]!.trim();
      if (key && !seenBibitems.has(key)) {
        seenBibitems.add(key);
        bibitems.push({ key, line: lineNo });
      }
    }

    newCmdRe.lastIndex = 0;
    while ((m = newCmdRe.exec(code)) !== null) {
      const name = (m[1] ?? m[2] ?? "").trim();
      const arity = m[3] ? Number.parseInt(m[3], 10) : 0;
      if (name && !seenCommands.has(name)) {
        seenCommands.add(name);
        customCommands.push({
          name,
          arity: Number.isFinite(arity) ? arity : 0,
          line: lineNo,
        });
      }
    }

    mathOpRe.lastIndex = 0;
    while ((m = mathOpRe.exec(code)) !== null) {
      const name = m[1]!.trim();
      if (name && !seenCommands.has(name)) {
        seenCommands.add(name);
        customCommands.push({ name, arity: 0, line: lineNo });
      }
    }

    defRe.lastIndex = 0;
    while ((m = defRe.exec(code)) !== null) {
      const name = m[1]!.trim();
      const params = m[2] ?? "";
      let maxArg = 0;
      for (const digitMatch of params.matchAll(/#([1-9])/g)) {
        maxArg = Math.max(maxArg, Number.parseInt(digitMatch[1]!, 10));
      }
      if (name && !seenCommands.has(name)) {
        seenCommands.add(name);
        customCommands.push({ name, arity: maxArg, line: lineNo });
      }
    }

    newEnvRe.lastIndex = 0;
    while ((m = newEnvRe.exec(code)) !== null) {
      const envName = m[1]!.trim();
      if (envName && !seenEnvs.has(envName)) {
        seenEnvs.add(envName);
        customEnvironments.push(envName);
      }
    }
  }

  return {
    loadedPackages,
    labels,
    bibitems,
    customCommands,
    customEnvironments,
  };
}

/**
 * Retourne l'environnement ouvert le plus proche juste avant le curseur
 * (en privilégiant tout environnement interne avant `document`).
 */
export function findNearestUnclosedEnvironment(sourceBeforeCursor: string): string | null {
  const stack: string[] = [];
  const envRe = /\\(begin|end)\s*\{([^}\s]+)\}/g;

  for (const rawLine of sourceBeforeCursor.split(/\r?\n/)) {
    const code = stripUnescapedComment(rawLine);
    if (!code) {
      continue;
    }
    envRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = envRe.exec(code)) !== null) {
      const kind = m[1]!;
      const name = m[2]!.trim();
      if (!name) {
        continue;
      }
      if (kind === "begin") {
        stack.push(name);
      } else {
        const matchIdx = stack.lastIndexOf(name);
        if (matchIdx !== -1) {
          stack.splice(matchIdx, 1);
        }
      }
    }
  }

  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i] !== "document") {
      return stack[i]!;
    }
  }
  return stack.length > 0 ? stack[stack.length - 1]! : null;
}

/**
 * Identifie le contexte exact d'autocomplétion à partir du texte situé
 * entre le début de la ligne et la position du curseur.
 */
export function detectCompletionContext(
  lineTextBeforeCursor: string,
  lineStartOffset: number,
): CompletionTriggerContext | null {
  if (isInsideComment(lineTextBeforeCursor)) {
    return null;
  }

  const endOffset = lineStartOffset + lineTextBeforeCursor.length;

  const pkgMatch = /\\(?:usepackage|RequirePackage)(?:\s*\[[^\]]*\])?\s*\{(?:[^{}]*,\s*)?([A-Za-z0-9._-]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (pkgMatch) {
    const query = pkgMatch[1] ?? "";
    return { kind: "usepackage", from: endOffset - query.length, query };
  }

  const clsMatch = /\\documentclass(?:\s*\[[^\]]*\])?\s*\{\s*([A-Za-z0-9._-]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (clsMatch) {
    const query = clsMatch[1] ?? "";
    return { kind: "documentclass", from: endOffset - query.length, query };
  }

  const envMatch = /\\(begin|end)\s*\{\s*([A-Za-z0-9*._-]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (envMatch) {
    const tag = envMatch[1] as "begin" | "end";
    const query = envMatch[2] ?? "";
    return { kind: "environment", tag, from: endOffset - query.length, query };
  }

  const refMatch = /\\(?:eq|page|auto|v|f|c|C|name)?ref\*?\s*\{\s*([^}\s{]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (refMatch) {
    const query = refMatch[1] ?? "";
    return { kind: "ref", from: endOffset - query.length, query };
  }

  const citeMatch = /\\(?:paren|text|auto|foot|full|super)?cite[pt]?\*?(?:\s*\[[^\]]*\])*\s*\{(?:[^{}]*,\s*)?([^},\s{]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (citeMatch) {
    const query = citeMatch[1] ?? "";
    return { kind: "cite", from: endOffset - query.length, query };
  }

  const imgMatch = /\\includegraphics(?:\s*\[[^\]]*\])?\s*\{\s*([^}\s{]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (imgMatch) {
    const query = imgMatch[1] ?? "";
    return { kind: "includegraphics", from: endOffset - query.length, query };
  }

  const inputMatch = /\\(?:input|include)\s*\{\s*([^}\s{]*)$/.exec(
    lineTextBeforeCursor,
  );
  if (inputMatch) {
    const query = inputMatch[1] ?? "";
    return { kind: "input", from: endOffset - query.length, query };
  }

  const cmdMatch = /\\([A-Za-z@*]*)$/.exec(lineTextBeforeCursor);
  if (cmdMatch && cmdMatch.index !== undefined) {
    // Vérifier qu'il ne s'agit pas d'un saut de ligne `\\` échappé juste avant le `\`
    let backslashesBefore = 0;
    let j = cmdMatch.index - 1;
    while (j >= 0 && lineTextBeforeCursor[j] === "\\") {
      backslashesBefore++;
      j--;
    }
    if (backslashesBefore % 2 === 0) {
      const query = cmdMatch[1] ?? "";
      return {
        kind: "command",
        from: lineStartOffset + cmdMatch.index,
        query,
      };
    }
  }

  return null;
}
